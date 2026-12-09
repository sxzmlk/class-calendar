import {
  type CalendarBundle,
  type CalendarEvent,
  type LlmConfig,
  generateShortId,
} from '../types/event';
import { DEFAULT_LLM_CONFIG } from '../parser/llmParser';
import { addDays, formatLocalDate } from './dateUtils';

const ADMIN_BUNDLE_KEY = 'class_calendar_admin_bundle_v1';
const DONE_IDS_KEY = 'class_calendar_done_ids_v1';
const LLM_CONFIG_KEY = 'class_calendar_llm_config_v1';
const DEMO_BANNER_KEY = 'class_calendar_demo_banner_v1';

export function createDemoBundle(now: Date = new Date()): CalendarBundle {
  const ts = now.getTime();
  const d1 = formatLocalDate(addDays(now, 1));
  const d2 = formatLocalDate(addDays(now, 2));
  const d5 = formatLocalDate(addDays(now, 5));

  const events: CalendarEvent[] = [
    {
      id: 'demo0001',
      title: '寒假离校去向统计表填写',
      course: '辅导员',
      category: 'admin',
      deadlineDate: d1,
      deadlineTime: '20:00',
      submission: {
        channel: '问卷星',
        url: 'https://www.wjx.cn/vm/demo2026.aspx',
      },
      requirements: ['全员必填，不可漏填', '需准确填写返乡车次与预计离校日期'],
      priority: 'high',
      rawNotice:
        '【辅导员重要通知】请全体同学于明天晚上20:00前完成寒假离校去向统计表填写（https://www.wjx.cn/vm/demo2026.aspx），全员必填，不可漏填。',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'demo0002',
      title: '实验三《二叉树与哈夫曼编码》报告',
      course: '数据结构',
      category: 'homework',
      deadlineDate: d2,
      deadlineTime: '23:59',
      submission: {
        channel: '学习通',
        url: 'https://mooc1.chaoxing.com/work/demo123',
      },
      namingFormat: '学号-姓名-实验三报告',
      requirements: ['导出为 PDF 格式上传', '源代码需打包为 zip 随附件一并提交', '独立完成，严禁抄袭'],
      priority: 'normal',
      rawNotice:
        '【数据结构】实验三《二叉树与哈夫曼编码》报告已发布，请于后天23:59前提交至学习通（https://mooc1.chaoxing.com/work/demo123）。文件命名为“学号-姓名-实验三报告”，导出PDF格式，源码zip一并上传。',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'demo0003',
      title: '期末项目汇报答辩',
      course: '软件工程',
      category: 'exam',
      deadlineDate: d5,
      startTime: '14:00',
      deadlineTime: '17:30',
      submission: {
        channel: '线下现场',
        target: '理科楼A305',
      },
      namingFormat: '第X组+组长姓名+项目名',
      requirements: ['答辩前一天需在雨课堂上传PPT', '每组展示8分钟，提问3分钟', '全组成员均需到场'],
      priority: 'high',
      rawNotice:
        '《软件工程》期末项目汇报答辩定于5天后14:00-17:30在理科楼A305举行，请提前将PPT按“第X组+组长姓名+项目名”格式上传至雨课堂。',
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  return {
    version: 1,
    meta: {
      title: '班级事务日历',
      subtitle: '通知截止日期与提交途径汇总',
      updatedAt: ts,
    },
    events,
  };
}

export function loadAdminBundle(): { bundle: CalendarBundle; isFirstDemo: boolean } {
  try {
    const raw = localStorage.getItem(ADMIN_BUNDLE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CalendarBundle;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.events) && parsed.meta) {
        const bannerState = localStorage.getItem(DEMO_BANNER_KEY);
        return { bundle: parsed, isFirstDemo: bannerState === 'active' };
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const demo = createDemoBundle();
  saveAdminBundle(demo);
  try {
    localStorage.setItem(DEMO_BANNER_KEY, 'active');
  } catch {
    // ignore
  }
  return { bundle: demo, isFirstDemo: true };
}

export function saveAdminBundle(bundle: CalendarBundle): void {
  try {
    localStorage.setItem(ADMIN_BUNDLE_KEY, JSON.stringify(bundle));
  } catch {
    // storage quota exceeded or private mode
  }
}

export function dismissDemoBanner(): void {
  try {
    localStorage.setItem(DEMO_BANNER_KEY, 'dismissed');
  } catch {
    // ignore
  }
}

export function loadDoneIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DONE_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.map(String));
      }
    }
  } catch {
    // ignore
  }
  return new Set();
}

export function saveDoneIds(ids: Set<string>): void {
  try {
    localStorage.setItem(DONE_IDS_KEY, JSON.stringify([...ids]));
  } catch {
    // ignore
  }
}

export function loadLlmConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(LLM_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LlmConfig>;
      return {
        ...DEFAULT_LLM_CONFIG,
        ...parsed,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_LLM_CONFIG };
}

export function saveLlmConfig(config: LlmConfig): void {
  try {
    localStorage.setItem(LLM_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function validateImportedJson(rawText: string): CalendarBundle | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<CalendarBundle>;
    if (!parsed || !Array.isArray(parsed.events)) return null;
    const nowTs = Date.now();
    const events: CalendarEvent[] = parsed.events.map((ev) => ({
      id: typeof ev.id === 'string' && ev.id ? ev.id : generateShortId(),
      title: typeof ev.title === 'string' && ev.title ? ev.title : '未命名事务',
      course: typeof ev.course === 'string' && ev.course ? ev.course : undefined,
      category:
        ev.category === 'homework' ||
        ev.category === 'exam' ||
        ev.category === 'admin' ||
        ev.category === 'activity' ||
        ev.category === 'other'
          ? ev.category
          : 'other',
      deadlineDate: typeof ev.deadlineDate === 'string' ? ev.deadlineDate : '',
      deadlineTime: typeof ev.deadlineTime === 'string' && ev.deadlineTime ? ev.deadlineTime : undefined,
      startDate: typeof ev.startDate === 'string' && ev.startDate ? ev.startDate : undefined,
      startTime: typeof ev.startTime === 'string' && ev.startTime ? ev.startTime : undefined,
      submission: {
        channel: typeof ev.submission?.channel === 'string' && ev.submission.channel ? ev.submission.channel : '见通知原文',
        url: typeof ev.submission?.url === 'string' && ev.submission.url ? ev.submission.url : undefined,
        target: typeof ev.submission?.target === 'string' && ev.submission.target ? ev.submission.target : undefined,
      },
      namingFormat: typeof ev.namingFormat === 'string' && ev.namingFormat ? ev.namingFormat : undefined,
      requirements: Array.isArray(ev.requirements) ? ev.requirements.map(String).filter(Boolean) : [],
      priority: ev.priority === 'high' ? 'high' : 'normal',
      rawNotice: typeof ev.rawNotice === 'string' && ev.rawNotice ? ev.rawNotice : undefined,
      createdAt: typeof ev.createdAt === 'number' ? ev.createdAt : nowTs,
      updatedAt: typeof ev.updatedAt === 'number' ? ev.updatedAt : nowTs,
    }));

    return {
      version: 1,
      meta: {
        title: typeof parsed.meta?.title === 'string' && parsed.meta.title ? parsed.meta.title : '班级事务日历',
        subtitle: typeof parsed.meta?.subtitle === 'string' ? parsed.meta.subtitle : '',
        updatedAt: typeof parsed.meta?.updatedAt === 'number' ? parsed.meta.updatedAt : nowTs,
      },
      events,
    };
  } catch {
    return null;
  }
}

export async function tryFetchStaticHostedBundle(): Promise<CalendarBundle | null> {
  if (typeof window === 'undefined' || window.location.protocol === 'file:') {
    return null;
  }
  try {
    const res = await fetch('./data/events.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const text = await res.text();
    return validateImportedJson(text);
  } catch {
    return null;
  }
}
