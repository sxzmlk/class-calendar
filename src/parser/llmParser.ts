import {
  type CalendarEvent,
  type EventCategory,
  type EventPriority,
  type LlmConfig,
  type LlmProviderId,
  type ParseOutput,
  generateShortId,
} from '../types/event';
import { formatLocalDate, getWeekdayLabel } from '../utils/dateUtils';

export interface LlmProviderPreset {
  id: LlmProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
  hint: string;
}

export const LLM_PROVIDER_PRESETS: LlmProviderPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    hint: '性价比极高，中文长通知拆解精准',
  },
  {
    id: 'qwen',
    label: '通义千问 (阿里云)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    hint: '国内直连稳定，支持 OpenAI 兼容协议',
  },
  {
    id: 'kimi',
    label: 'Kimi (Moonshot)',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    hint: '擅长长文本提取',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    hint: 'OpenAI 官方接口',
  },
  {
    id: 'gemini',
    label: 'Google Gemini (兼容端点)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    hint: '使用 Gemini OpenAI 兼容端点',
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容接口',
    baseUrl: '',
    defaultModel: '',
    hint: '可填入 SiliconFlow / OpenRouter / 本地 Ollama 等兼容地址',
  },
];

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  enabled: false,
  provider: 'deepseek',
  baseUrl: LLM_PROVIDER_PRESETS[0].baseUrl,
  apiKey: '',
  model: LLM_PROVIDER_PRESETS[0].defaultModel,
};

interface RawLlmItem {
  title?: string;
  course?: string;
  category?: string;
  deadlineDate?: string;
  deadlineTime?: string;
  startDate?: string;
  startTime?: string;
  channel?: string;
  url?: string;
  target?: string;
  namingFormat?: string;
  requirements?: string[];
  priority?: string;
}

function normalizeCategory(value?: string): EventCategory {
  if (value === 'homework' || value === 'exam' || value === 'admin' || value === 'activity' || value === 'other') {
    return value;
  }
  return 'other';
}

function normalizePriority(value?: string): EventPriority {
  return value === 'high' ? 'high' : 'normal';
}

function extractJsonBlock(content: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(content);
  if (fenced) return fenced[1].trim();
  const start = content.indexOf('{');
  const arrStart = content.indexOf('[');
  if (arrStart !== -1 && (start === -1 || arrStart < start)) {
    const end = content.lastIndexOf(']');
    if (end > arrStart) return content.slice(arrStart, end + 1);
  }
  if (start !== -1) {
    const end = content.lastIndexOf('}');
    if (end > start) return content.slice(start, end + 1);
  }
  return content.trim();
}

export async function parseNoticeWithLlm(
  rawNotice: string,
  config: LlmConfig,
  referenceDate: Date = new Date()
): Promise<ParseOutput> {
  if (!config.apiKey.trim()) {
    throw new Error('请先在设置中填写大模型 API Key');
  }
  if (!config.baseUrl.trim() || !config.model.trim()) {
    throw new Error('请填写完整的接口地址（Base URL）与模型名称');
  }

  const todayStr = formatLocalDate(referenceDate);
  const weekday = getWeekdayLabel(todayStr);

  const systemPrompt = `你是一个专业的中文高校/班级事务通知结构化拆解助手。
今天是 ${todayStr}（${weekday}）。请严格根据今天的日期换算“明天、后天、本周五、下周三、月底”等相对时间。

拆解原则：
1. 如果一条通知包含多个独立截止时间或独立事务（一文多事），拆分成多条；如果编号只是同一项作业的格式/提交要求，合并为 1 条并放入 requirements。
2. 严禁篡改链接 URL、邮箱地址、提取码和文件命名格式，必须原样保留。
3. 只输出纯 JSON 对象，格式为 {"events": [...]}，不要附加任何解释或 Markdown。

每个 event 字段说明：
- title: string（简明事务标题，不超过 24 字）
- course: string（课程名或通知来源，如“数据结构”“辅导员”，无则留空字符串）
- category: "homework" | "exam" | "admin" | "activity" | "other"
- deadlineDate: "YYYY-MM-DD"（未提及截止日期则留空字符串）
- deadlineTime: "HH:mm"（24小时制，未提及具体时刻则留空字符串）
- startDate: "YYYY-MM-DD"（可选，仅在明确给出开始日期时填写）
- startTime: "HH:mm"（可选，如考试或会议的开始时间）
- channel: string（提交途径/方式，如“学习通”“问卷星”“腾讯文档”“邮箱提交”“线下现场”）
- url: string（完整提交链接，无则留空字符串）
- target: string（可复制的目标信息，如邮箱地址、教室地点、网盘提取码，无则留空字符串）
- namingFormat: string（文件或邮件命名格式，无则留空字符串）
- requirements: string[]（简明关键要求要点，每条 4-35 字，最多 6 条）
- priority: "high" | "normal"（考试/答辩/全员必填/紧急重要标为 "high"）`;

  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: config.model.trim(),
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `请拆解以下老师通知：\n\n${rawNotice.trim()}` },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`接口返回 ${response.status}${errBody ? `：${errBody.slice(0, 120)}` : ''}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('模型未返回有效文本内容');
    }

    const parsedJson = JSON.parse(extractJsonBlock(content)) as { events?: RawLlmItem[] } | RawLlmItem[];
    const items: RawLlmItem[] = Array.isArray(parsedJson)
      ? parsedJson
      : Array.isArray(parsedJson.events)
        ? parsedJson.events
        : [];

    if (items.length === 0) {
      throw new Error('模型未能识别出有效事务条目');
    }

    const nowTs = Date.now();
    const warnings: string[] = [];

    const events: CalendarEvent[] = items.map((item) => {
      const deadlineDate =
        typeof item.deadlineDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.deadlineDate.trim())
          ? item.deadlineDate.trim()
          : '';
      const deadlineTime =
        typeof item.deadlineTime === 'string' && /^\d{1,2}:\d{2}$/.test(item.deadlineTime.trim())
          ? item.deadlineTime.trim().padStart(5, '0')
          : undefined;
      const title = (item.title || '待办事务').trim();
      if (!deadlineDate) {
        warnings.push(`「${title}」未识别到明确截止日期，请手动核对`);
      }
      return {
        id: generateShortId(),
        title,
        course: item.course?.trim() || undefined,
        category: normalizeCategory(item.category),
        deadlineDate,
        deadlineTime,
        startDate:
          typeof item.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.startDate.trim())
            ? item.startDate.trim()
            : undefined,
        startTime:
          typeof item.startTime === 'string' && /^\d{1,2}:\d{2}$/.test(item.startTime.trim())
            ? item.startTime.trim().padStart(5, '0')
            : undefined,
        submission: {
          channel: item.channel?.trim() || '见通知原文',
          url: item.url?.trim() || undefined,
          target: item.target?.trim() || undefined,
        },
        namingFormat: item.namingFormat?.trim() || undefined,
        requirements: Array.isArray(item.requirements)
          ? item.requirements.map((r) => String(r).trim()).filter(Boolean).slice(0, 6)
          : [],
        priority: normalizePriority(item.priority),
        rawNotice: rawNotice.trim(),
        createdAt: nowTs,
        updatedAt: nowTs,
      };
    });

    return {
      events,
      engine: 'llm',
      warnings,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('大模型接口请求超时（30秒），可切换本地规则引擎继续拆解');
    }
    throw err instanceof Error ? err : new Error('调用大模型接口失败，请检查网络、跨域限制或 API Key');
  } finally {
    clearTimeout(timeout);
  }
}
