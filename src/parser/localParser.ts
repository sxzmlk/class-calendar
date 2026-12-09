import {
  type CalendarEvent,
  type EventCategory,
  type EventPriority,
  type ParseOutput,
  type SubmissionInfo,
  generateShortId,
} from '../types/event';
import { extractChineseDateTime } from './chineseDate';

const PLATFORM_RULES: Array<{ name: string; domainRe?: RegExp; textRe: RegExp }> = [
  { name: '问卷星', domainRe: /wjx\.(cn|top)/i, textRe: /问卷星/ },
  { name: '腾讯问卷', domainRe: /wj\.qq\.com/i, textRe: /腾讯问卷/ },
  { name: '腾讯文档', domainRe: /docs\.qq\.com/i, textRe: /腾讯文档/ },
  { name: 'WPS表单/金山文档', domainRe: /(f\.wps\.cn|kdocs\.cn)/i, textRe: /(WPS表单|金山文档|金山表单)/i },
  { name: '金数据', domainRe: /jinshuju\.(net|com)/i, textRe: /金数据/ },
  { name: '学习通', domainRe: /chaoxing\.com/i, textRe: /(学习通|超星)/ },
  { name: '雨课堂', domainRe: /yuketang\.cn/i, textRe: /雨课堂/ },
  { name: '中国大学MOOC', domainRe: /icourse163\.org/i, textRe: /(中国大学MOOC|慕课)/i },
  { name: 'PTA', domainRe: /pintia\.cn/i, textRe: /\bPTA\b/i },
  { name: '头歌', domainRe: /educoder\.net/i, textRe: /头歌/ },
  { name: 'GitHub', domainRe: /github\.com/i, textRe: /\bGitHub\b/i },
  { name: 'Gitee', domainRe: /gitee\.com/i, textRe: /\bGitee\b/i },
  { name: '百度网盘', domainRe: /pan\.baidu\.com/i, textRe: /百度网盘/ },
  { name: '夸克网盘', domainRe: /pan\.quark\.cn/i, textRe: /夸克网盘/ },
  { name: '云班课', textRe: /(云班课|蓝墨云)/ },
  { name: '教务系统', textRe: /(教务系统|教务网|教务处网站)/ },
  { name: 'QQ群作业', textRe: /(QQ群作业|群作业|QQ群文件|群文件夹)/i },
  { name: '微信群接龙', textRe: /(群接龙|微信群接龙|接龙)/ },
  { name: '班委/学委收集', textRe: /(发给学委|交给学委|交学委|发给班长|班委统一|学习委员)/ },
  { name: '邮箱提交', textRe: /(邮箱|邮件|发至|发送至|发到).{0,25}@|发送.{0,12}邮件|发邮件/ },
];

const BOILERPLATE_HEADER_RE =
  /^(?:重要通知|紧急通知|温馨提示|通知|转发|提醒|公告|各位同学(?:大家)?好?|同学们好?|大家好|@所有人|全体同学)[：:，,！!\s]*/;

function sanitizeUrl(raw: string): string {
  const cleaned = raw.replace(/[，。；、）】》'".,;:!?\]>]+$/g, '').trim();
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `https://${cleaned}`;
}

function extractUrl(text: string): string | undefined {
  const fullRe = /https?:\/\/[^\s，。；、）】》'"\u4e00-\u9fa5]+/i;
  const fullMatch = fullRe.exec(text);
  if (fullMatch) return sanitizeUrl(fullMatch[0]);

  const bareRe =
    /(?:www\.)?(?:wjx\.(?:cn|top)|docs\.qq\.com|wj\.qq\.com|f\.wps\.cn|kdocs\.cn|wenjuan\.com|jinshuju\.(?:net|com)|mooc1\.chaoxing\.com|chaoxing\.com|yuketang\.cn|pan\.baidu\.com|pan\.quark\.cn|github\.com|gitee\.com)\/[^\s，。；、）】》'"\u4e00-\u9fa5]+/i;
  const bareMatch = bareRe.exec(text);
  if (bareMatch) return sanitizeUrl(bareMatch[0]);

  return undefined;
}

function extractEmail(text: string): string | undefined {
  const m = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(text);
  return m ? m[0] : undefined;
}

function extractLocation(text: string): string | undefined {
  const patterns = [
    /(?:地点|位置|教室|考场|会议室)\s*(?:为|是|在|[:：])?\s*([\u4e00-\u9fa5A-Za-z0-9-]{2,18}(?:室|厅|楼|馆|房|办|中心|\d{2,4}))/,
    /(?:在|前往|到|交至|送至)\s*([\u4e00-\u9fa5]{1,6}(?:楼|教|馆|院|中心|实训|综合|行政)[A-Za-z]?-?\d{2,4}室?|教[一二三四五六七八九十\d]+-\d{2,4}|[\u4e00-\u9fa5]{1,6}(?:报告厅|礼堂|会议室|办公室|实验室|机房|教室))/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && m[1]) {
      return m[1].replace(/[，。；、）】]+$/g, '').trim();
    }
  }
  return undefined;
}

function extractSubmission(text: string): SubmissionInfo {
  const url = extractUrl(text);
  const email = extractEmail(text);
  const location = extractLocation(text);

  let channel = '';
  if (url) {
    for (const rule of PLATFORM_RULES) {
      if (rule.domainRe && rule.domainRe.test(url)) {
        channel = rule.name;
        break;
      }
    }
  }

  if (!channel) {
    for (const rule of PLATFORM_RULES) {
      if (rule.textRe.test(text)) {
        channel = rule.name;
        break;
      }
    }
  }

  if (!channel && email) {
    channel = '邮箱提交';
  }
  if (!channel && location) {
    channel = /(班会|答辩|考试|讲座|宣讲|签到|召开|举行|面试|宣讲会)/.test(text) ? '线下现场' : '线下提交';
  }
  if (!channel && url) {
    channel = '在线链接';
  }
  if (!channel) {
    channel = /(纸质|打印|签字|手写)/.test(text) ? '线下纸质提交' : '见通知原文';
  }

  const targetParts: string[] = [];
  if (email) targetParts.push(email);
  if (location) targetParts.push(location);

  const codeMatch = /(?:提取码|访问码|密码|邀请码)\s*[:：为是]?\s*([A-Za-z0-9]{4,8})/.exec(text);
  if (codeMatch) {
    targetParts.push(`提取码 ${codeMatch[1]}`);
  }

  return {
    channel,
    url,
    target: targetParts.length > 0 ? targetParts.join(' · ') : undefined,
  };
}

function extractNamingFormat(text: string): string | undefined {
  const patterns = [
    /(?:(?:邮件主题(?:和|及|与)?(?:文件)?|附件|文件|压缩包|作业|报告|材料)?)命名(?:格式|方式|规则)?\s*(?:为|是|[:：])\s*[“"「『]?([^”"」』。\n；;，,]+)[”"」』]?/,
    /(?:格式(?:要求)?(?:为|是)|统一命名为|命名为)\s*[“"「『]([^”"」』\n]+)[”"」』]/,
    /(?:邮件主题|标题格式)\s*(?:为|是|[:：])\s*[“"「『]?([^”"」』。\n；;，,]+)[”"」』]?/,
  ];

  for (const re of patterns) {
    const m = re.exec(text);
    if (m && m[1]) {
      const cleaned = m[1].trim().replace(/[。；，,]+$/, '');
      if (cleaned.length >= 3 && cleaned.length <= 60) {
        return cleaned;
      }
    }
  }
  return undefined;
}

function extractCourseOrSource(text: string): string | undefined {
  // Match 【数据结构】, [辅导员通知], 【2026–2027学年第1学期四史课程解锁复习暨期末考试通知】
  const bracketRe = /[【\[]([^】\]]{2,48})[】\]]/g;
  for (const m of text.matchAll(bracketRe)) {
    const raw = m[1].trim();
    const stripped = raw
      .replace(/^关于/, '')
      .replace(/^20\d{2}\s*[-–—~～]\s*20\d{2}\s*学年(?:第[12一二]学期|[上下春夏秋冬]季?学期)?\s*/, '')
      .replace(/^20\d{2}年?(?:春|夏|秋|冬|上|下)季?学期\s*/, '')
      .replace(/(?:解锁复习暨|复习暨|重修暨)?(?:期末|期中)?(?:考试|考查|补考|作业|实验|重要|紧急|最新)?(?:通知|提醒|公告|安排|事项)$/g, '')
      .trim();
    if (stripped.length >= 2 && stripped.length <= 18) {
      return stripped;
    }
  }

  // Match single 《软件工程》 (skip lists of multiple book titles like 《党史》、《新中国史》)
  const allBooks = [...text.matchAll(/《([^》]{2,18})》/g)];
  if (allBooks.length === 1 && !/(实验|报告|表格|通知|申请表|指南|手册)/.test(allBooks[0][1])) {
    return allBooks[0][1].trim();
  }

  // Recognize common university course/exam names in short notices
  const commonCourseRe =
    /(C\+\+|C语言|Java|Python|高等数学|高数|线性代数|线代|大学物理|大物|概率论|离散数学|数据结构|操作系统|计算机网络|软件工程|数据库|英语四级|英语六级|四六级|大学英语|体育课|体育|四史课程|四史|马原|毛概|习概|近代史|思政)/i;
  const courseMatch = commonCourseRe.exec(text);
  if (courseMatch) {
    const matched = courseMatch[1];
    if (/^c语言$/i.test(matched)) return 'C语言';
    if (/^c\+\+$/i.test(matched)) return 'C++';
    return matched;
  }

  // Fallback: match "XX老师" / "辅导员" / "教务处" / "班委"
  const roleRe = /(辅导员|教务处|学工办|团委|院办|班主任|[\u4e00-\u9fa5]{1,3}老师)/;
  const roleMatch = roleRe.exec(text);
  if (roleMatch) return roleMatch[1];

  return undefined;
}

function inferCategory(text: string): EventCategory {
  // Review / online course task-point progress belongs to homework/study even when mentioning 考试资格
  if (/(?:^|\n|\s)(?:[（(]?\d{1,2}[）).、]\s*)?复习/.test(text) || (/任务点|刷课|章节解锁/.test(text) && !/考试时间|笔试|机考/.test(text))) {
    return 'homework';
  }
  if (/(考试|期中|期末考|随堂测|测验|答辩|补考|缓考|四六级|四级|六级|机考|笔试|抽查|开卷|闭卷|体测)/.test(text)) {
    return 'exam';
  }
  if (/(实验|作业|报告|论文|课程设计|大作业|代码|源码|PPT|ppt|习题|实验箱|实习报告|读书笔记|小论文)/.test(text)) {
    return 'homework';
  }
  if (/(跑操|晨跑|体锻|比赛|竞赛|讲座|沙龙|志愿|社会实践|招新|社团|晚会|运动会|打卡|报名参加|活动报名|宣讲会)/.test(text)) {
    return 'activity';
  }
  if (/(问卷|统计|收集表|评优|奖学金|助学金|医保|签字|班会|团日|党员|入党|离校|返校|去向|学籍|核对|信息采集|辅导员)/.test(text)) {
    return 'admin';
  }
  return 'other';
}

function inferPriority(text: string, category: EventCategory): EventPriority {
  if (category === 'exam') return 'high';
  if (/(重要|紧急|务必|必须|不可漏填|全员|全体|逾期不|严禁|奖学金|评优|挂科|否则无法|无考试资格|无法进入)/.test(text)) {
    return 'high';
  }
  return 'normal';
}

function extractRequirements(text: string, namingFormat?: string, alternativeNote?: string): string[] {
  const reqs: string[] = [];
  const pushUnique = (item: string) => {
    const cleaned = item.trim().replace(/^[•·\-—\d.、()（）]+\s*/, '').replace(/[；;。]+$/, '').trim();
    if (!cleaned || cleaned.length < 3) return;
    if (namingFormat && cleaned === namingFormat) return;
    if (!reqs.some((existing) => existing.includes(cleaned) || cleaned.includes(existing))) {
      reqs.push(cleaned);
    }
  };

  if (alternativeNote) {
    pushUnique(`待定/可选日期：${alternativeNote}（已按较早日期提醒）`);
  }

  // 1. Check explicit requirement section ("提交要求：" followed by numbered bullets)
  const reqSectionRe = /(?:提交要求|具体要求|注意事项|要求如下|格式要求|说明)\s*[:：]\s*([\s\S]+)$/;
  const reqSectionMatch = reqSectionRe.exec(text);
  if (reqSectionMatch) {
    const lines = reqSectionMatch[1]
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      // Skip if this line only repeats naming format without additional detail
      if (namingFormat && line.includes(namingFormat) && line.length - namingFormat.length < 16) {
        continue;
      }
      pushUnique(line);
    }
  }

  // 2. Parenthesized concise constraints like （请认真完成课程任务点安排，低于90%无考试资格...）
  const parenRe = /[（(]([^）)\n]{4,72})[）)]/g;
  for (const m of text.matchAll(parenRe)) {
    const content = m[1].trim();
    if (/^https?:\/\//i.test(content)) continue;
    if (/^(?:周|星期|礼拜)[一二三四五六日天]$/.test(content)) continue;
    if (
      /(每组|组长|格式|字数|提前|独立|纸质|PDF|zip|压缩|抄袭|逾期|仅|只需|注意|含|带|任务点|资格|考试系统|学习通|APP|解锁|低于|不得)/i.test(
        content
      )
    ) {
      pushUnique(content);
    }
  }

  // 2.5 Multiple book-title subjects (e.g., 《改革开放史》、《社会主义发展史》...)
  const bookMatches = [...text.matchAll(/《[^》]{2,20}》/g)].map((m) => m[0]);
  if (bookMatches.length >= 2) {
    pushUnique(`考试/涉及科目：${bookMatches.join('、')}`);
  }

  // 3. Key requirement clauses anywhere in the segment
  const clauses = text.split(/[。；;\n]+/).map((c) => c.trim()).filter(Boolean);
  for (const clause of clauses) {
    // Extract concise tail rules like "不可漏填", "逾期不予受理", "提前10分钟到场签到"
    const subClauses = clause.split(/[，,]+/).map((s) => s.trim());
    for (const sub of subClauses) {
      if (sub.length < 4 || sub.length > 42) continue;
      if (/https?:\/\//i.test(sub)) continue;
      if (namingFormat && sub.includes(namingFormat)) continue;
      if (
        /(不可漏填|逾期不|严禁抄袭|独立完成|组长|PDF格式|Word格式|压缩包|zip|提前\d+分钟|到场签到|不少于\d+字|纸质版|签字|打印|携带|带好)/i.test(
          sub
        )
      ) {
        pushUnique(sub);
      }
    }
  }

  return reqs.slice(0, 6);
}

function buildTitle(
  chunk: string,
  course: string | undefined,
  category: EventCategory,
  submission: SubmissionInfo,
  contextHeader?: string
): string {
  // Remove leading numbering like "1. " / "（2）" / "①" / "一、"
  const cleaned = chunk
    .trim()
    .replace(/^(?:[（(]?\d{1,2}[）).、]|[①②③④⑤⑥⑦⑧⑨⑩]|[一二三四五六七八九十]+[、.])\s*/, '')
    .replace(/^(?:另外|此外|同时|还有|顺便)[，,：:\s]*/, '')
    .trim();

  // Check if chunk starts with an explicit topic label before a colon: "寒假离校去向统计：请全体同学..."
  const colonMatch = /^([^：:\n，,。；;]{2,26})[：:]/.exec(cleaned);
  if (colonMatch) {
    const candidate = colonMatch[1]
      .replace(/[【\[][^】\]]+[】\]]/g, '')
      .replace(BOILERPLATE_HEADER_RE, '')
      .trim();
    if (
      candidate.length >= 2 &&
      !/^(提交要求|具体要求|注意事项|要求如下|地点|时间|链接|网址|备注|说明|命名格式|文件命名格式)$/.test(
        candidate
      )
    ) {
      // Refine generic time labels like "复习时间" / "考试时间、考试科目" with scoped course context
      if (/^(?:复习时间|复习安排)$/.test(candidate)) {
        const suffix = /任务点/.test(chunk) ? '复习与任务点截止' : '复习截止';
        return course ? `${course} · ${suffix}` : suffix;
      }
      if (/^考试时间(?:[、/及与]考试科目)?$/.test(candidate)) {
        const suffix = /期末/.test(`${contextHeader ?? ''} ${chunk}`) ? '期末考试' : '考试';
        return course ? `${course} · ${suffix}` : suffix;
      }
      if (course && !candidate.includes(course) && candidate.length <= 8 && /(时间|安排|截止|答辩|考试|提交)$/.test(candidate)) {
        return `${course} · ${candidate}`;
      }
      return candidate;
    }
  }

  // Strip bracket tags and greetings from the first sentence
  const firstSentence = cleaned.split(/[\n。；;]/)[0] ?? cleaned;
  let core = firstSentence
    .replace(/[【\[][^】\]]+[】\]]/g, '')
    .replace(BOILERPLATE_HEADER_RE, '')
    .replace(/https?:\/\/[^\s，。；、）】》]+/gi, '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim();

  // Try to capture explicit "实验三《二叉树...》报告" or "XX分组名单与选题" or "上传XX"
  const labMatch = /(实验[一二三四五六七八九十\d]+(?:《[^》]+》)?(?:报告|作业)?|第[一二三四五六七八九十\d]+次(?:作业|实验|测验)|期末[^\s，,。]{1,12}|期中[^\s，,。]{1,12})/.exec(
    core
  );
  if (labMatch && labMatch[1].length >= 4 && labMatch[1].length <= 28) {
    const label = labMatch[1].replace(/已发布|如下|通知/g, '').trim();
    if (label.length >= 3) {
      if (/(上传|提交|填写|报名|答辩|考试|报告|作业|PPT|源码|分组)/.test(label)) {
        return course && !label.includes(course) && label.length <= 14 ? `${course} · ${label}` : label;
      }
    }
  }

  // Try extracting the core action + object phrase
  const actionObjRe =
    /(填写|填报|提交|上交|上传|发送|完成|参加|召开|报名|核对|领取|确认|下载|打印)([^，,。；;\n]{2,24})/;
  const actionMatch = actionObjRe.exec(core);
  if (actionMatch) {
    const obj = actionMatch[2]
      .replace(/^(?:至|到|到指定|在|一下|好|完毕)/, '')
      .replace(/(?:至|到)(?:学习通|雨课堂|腾讯文档|问卷星|邮箱|教务系统|群作业).*$/, '')
      .replace(/(?:课程作业区|指定邮箱|系统中).*$/, '')
      .trim();
    if (obj.length >= 2) {
      const candidate = `${actionMatch[1]}${obj}`.slice(0, 26);
      return course && !candidate.includes(course) && candidate.length <= 14
        ? `${course} · ${candidate}`
        : candidate;
    }
  }

  // Handle "答辩时间为..." / "考试时间为..."
  const eventTopicRe = /^([\u4e00-\u9fa5A-Za-z0-9《》]{2,16}?)(?:时间|安排|截止时间)(?:为|是|定于|调整为)/;
  const topicMatch = eventTopicRe.exec(core);
  if (topicMatch) {
    const topic = topicMatch[1].trim();
    return course && !topic.includes(course) ? `${course} · ${topic}` : topic;
  }

  // Fallback: remove temporal expressions cleanly while preserving concise subject/event labels
  const dateToken =
    '(?:20\\d{2}年)?(?:\\d{1,2}月\\d{1,2}(?:[日号]|(?![\\d年]))|今天|明天|后天|大后天|今晚|明晚|(?:下下|下|本|这)?(?:周|星期|礼拜)[一二三四五六日天])';
  const timeToken =
    '(?:\\s*(?:凌晨|早上|上午|中午|下午|晚上|晚)?\\s*(?:\\d{1,2}[:：]\\d{2}|\\d{1,2}点半?|\\d{1,2}点\\d{1,2}分?))?';
  const temporalRe = new RegExp(
    `(?:请)?(?:各位|全体|各组|各班)?(?:同学们?|组长|班委|大家)?(?:务必)?(?:于|在)?${dateToken}${timeToken}(?:\\s*(?:或|或者|至|到|[-~～—–]{1,3})\\s*${dateToken}${timeToken})?(?:\\s*(?:前|之前|召开|举行))?`,
    'g'
  );

  const compact = core
    .replace(temporalRe, '')
    .replace(/^[，,：:\s的与和在至到]+/, '')
    .replace(/^c语言/i, 'C语言')
    .trim();

  if (compact.length >= 2) {
    const trimmed = compact.split(/[，,：:]/)[0].trim().slice(0, 24);
    if (trimmed.length >= 2) {
      if (course && !trimmed.toLowerCase().includes(course.toLowerCase()) && trimmed.length <= 10) {
        return `${course} · ${trimmed}`;
      }
      return trimmed;
    }
  }

  if (course) {
    const suffix =
      category === 'exam'
        ? '考试/答辩'
        : category === 'homework'
          ? '作业提交'
          : submission.channel !== '见通知原文'
            ? `${submission.channel}事项`
            : '通知事项';
    return `${course} · ${suffix}`;
  }

  return '待办事务';
}

function isRequirementHeaderLine(line: string): boolean {
  return /(?:提交要求|具体要求|注意事项|要求如下|格式要求|评分标准|作业要求|填报说明|说明如下)\s*[:：]?\s*$/.test(
    line.trim()
  );
}

function isTrailingFooterLine(line: string): boolean {
  return /^(?:详细内容见附件|详情见附件|详见附件|具体见附件|见附件|特此通知|请互相转告|收到请回复)[。！!]*$/.test(
    line.trim()
  );
}

/**
 * Split text on top-level commas / semicolons while respecting (), （）, 【】, [], 《》 nesting.
 */
function splitTopLevelCommas(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('(（【[《'.includes(ch)) {
      depth++;
      current += ch;
    } else if (')）】]》'.includes(ch)) {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (depth === 0 && (ch === '，' || ch === ',' || ch === '；' || ch === ';')) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function splitSentenceIfCommaMultiDated(sentence: string, referenceDate: Date): string[] {
  const parts = splitTopLevelCommas(sentence);
  if (parts.length < 2) return [sentence];

  const datedCount = parts.filter((p) => Boolean(extractChineseDateTime(p, referenceDate))).length;
  if (datedCount < 2) return [sentence];

  // Merge any undated short trailing clause onto the preceding dated item
  // EXCEPT standalone bracketed headers like 【...通知】 which are preserved separately.
  const merged: string[] = [];
  for (const part of parts) {
    const hasDate = Boolean(extractChineseDateTime(part, referenceDate));
    const isBracketHeader = /^[【\[][^】\]]+[】\]]$/.test(part);
    if (hasDate || isBracketHeader || merged.length === 0) {
      merged.push(part);
    } else {
      merged[merged.length - 1] = `${merged[merged.length - 1]}，${part}`;
    }
  }
  return merged;
}

interface SegmentedChunk {
  text: string;
  headerContext: string;
}

/**
 * Split a raw teacher notification into 1 or more scoped task chunks while keeping
 * header context scoped strictly to the block it introduces and avoiding splitting
 * single-task numbered requirements.
 */
function segmentNotice(rawText: string, referenceDate: Date): SegmentedChunk[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  const rawLines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);

  // Drop pure trailing attachment/footer notes like "详细内容见附件"
  while (rawLines.length > 1 && isTrailingFooterLine(rawLines[rawLines.length - 1])) {
    rawLines.pop();
  }

  const lines = rawLines;
  if (lines.length === 0) return [];

  // 1. Check for top-level numbered items (e.g. "1. ...", "2. ...", "1、...", "一、...", "（1）...")
  const itemStartRe = /^(?:[（(]?\d{1,2}[）).、]|[①②③④⑤⑥⑦⑧⑨⑩]|[一二三四五六七八九十]+[、.])\s*/;

  let firstNumberedIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (itemStartRe.test(lines[i])) {
      firstNumberedIdx = i;
      break;
    }
  }

  if (firstNumberedIdx !== -1) {
    const precedingLines = lines.slice(0, firstNumberedIdx);
    const precedingText = precedingLines.join('\n');
    const lastPrecedingLine = precedingLines[precedingLines.length - 1] ?? '';

    // Group numbered items with any continuation lines
    const numberedBlocks: string[] = [];
    let current = '';
    for (let i = firstNumberedIdx; i < lines.length; i++) {
      if (itemStartRe.test(lines[i])) {
        if (current) numberedBlocks.push(current);
        current = lines[i];
      } else {
        current = current ? `${current}\n${lines[i]}` : lines[i];
      }
    }
    if (current) numberedBlocks.push(current);

    // Decide whether numberedBlocks are SEPARATE TASKS or SINGLE-TASK REQUIREMENTS
    if (numberedBlocks.length >= 2 && !isRequirementHeaderLine(lastPrecedingLine)) {
      const blocksWithSignals = numberedBlocks.filter((block) => {
        const hasDate = Boolean(extractChineseDateTime(block, referenceDate));
        const hasUrlOrEmail = Boolean(extractUrl(block) || extractEmail(block));
        const hasTitledHeader = /^.{0,4}[^：:\n，,。]{2,20}[：:]/.test(block.replace(itemStartRe, ''));
        return hasDate || hasUrlOrEmail || hasTitledHeader;
      });

      const precedingHasDate = Boolean(extractChineseDateTime(precedingText, referenceDate));
      const numberedHaveDates = numberedBlocks.some((b) => Boolean(extractChineseDateTime(b, referenceDate)));

      if (blocksWithSignals.length >= 2 && !(precedingHasDate && !numberedHaveDates)) {
        // Hybrid check: preceding text may contain standalone dated items BEFORE a trailing header
        // e.g. "c语言机考12月11日12点，12月12日英语四级考试，...，【四史课程通知】"
        const leadingChunks: SegmentedChunk[] = [];
        let numberedHeaderContext = precedingText;

        if (precedingHasDate) {
          const preParts = precedingLines.flatMap((line) => splitSentenceIfCommaMultiDated(line, referenceDate));
          const trailingHeaders: string[] = [];
          // Walk backwards to peel off trailing undated header(s) belonging to the numbered list
          while (
            preParts.length > 0 &&
            !extractChineseDateTime(preParts[preParts.length - 1], referenceDate)
          ) {
            trailingHeaders.unshift(preParts.pop()!);
          }
          for (const part of preParts) {
            leadingChunks.push({ text: part, headerContext: '' });
          }
          numberedHeaderContext = trailingHeaders.join('\n');
        }

        return [
          ...leadingChunks,
          ...numberedBlocks.map((block) => ({
            text: block,
            headerContext: numberedHeaderContext,
          })),
        ];
      }
    }

    // Otherwise the whole notice is a single task with numbered requirements
    return [{ text: lines.join('\n'), headerContext: '' }];
  }

  // 2. Non-numbered notice: check paragraph/sentence/comma-level splits
  const headerLines: string[] = [];
  const bodyLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isIntroLine =
      i === 0 &&
      lines.length > 1 &&
      !extractChineseDateTime(line, referenceDate) &&
      !extractUrl(line) &&
      !extractEmail(line) &&
      /(?:通知如下|安排如下|事项如下|各位同学|同学们|通知[:：]?$)/.test(line);

    if (isIntroLine) {
      headerLines.push(line);
    } else {
      bodyLines.push(line);
    }
  }

  const headerContext = headerLines.join('\n');
  const bodyText = bodyLines.join('\n');

  // Split body into sentences, and expand comma-separated multi-dated lists
  const sentences: string[] = [];
  const rawParagraphs = bodyText.split(/\n+/).filter(Boolean);
  for (const para of rawParagraphs) {
    const parts = para
      .split(/(?<=[。！!；;])\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      sentences.push(...splitSentenceIfCommaMultiDated(part, referenceDate));
    }
  }

  // Group sentences into chunks: start a new chunk when a sentence introduces a new dated task
  const chunks: string[] = [];
  for (const sentence of sentences) {
    const hasDate = Boolean(extractChineseDateTime(sentence, referenceDate));
    const hasTransition = /^(?:另外|此外|同时|还有|顺便)[，,：:\s]?/.test(sentence);

    if (chunks.length === 0) {
      chunks.push(sentence);
      continue;
    }

    const prevChunk = chunks[chunks.length - 1];
    const prevHasDate = Boolean(extractChineseDateTime(prevChunk, referenceDate));

    if (hasDate && (prevHasDate || hasTransition)) {
      chunks.push(sentence);
    } else {
      chunks[chunks.length - 1] = `${prevChunk}\n${sentence}`;
    }
  }

  const finalChunks = chunks.length > 0 ? chunks : [lines.join('\n')];
  return finalChunks.map((text) => ({ text, headerContext }));
}

export function parseNoticeLocally(rawNotice: string, referenceDate: Date = new Date()): ParseOutput {
  const trimmed = rawNotice.trim();
  if (!trimmed) {
    return { events: [], engine: 'local', warnings: ['请输入或粘贴老师通知内容'] };
  }

  const segmented = segmentNotice(trimmed, referenceDate);
  const warnings: string[] = [];
  const nowTs = Date.now();

  const events: CalendarEvent[] = segmented.map(({ text: chunk, headerContext }) => {
    const dt = extractChineseDateTime(chunk, referenceDate);
    const scopedCourse = headerContext ? extractCourseOrSource(headerContext) : undefined;
    const localCourse = extractCourseOrSource(chunk) ?? scopedCourse;
    const submission = extractSubmission(chunk);
    const namingFormat = extractNamingFormat(chunk);
    const category = inferCategory(chunk);
    const priority = inferPriority(`${headerContext} ${chunk}`, category);
    const requirements = extractRequirements(chunk, namingFormat, dt?.alternativeNote);
    const title = buildTitle(chunk, localCourse, category, submission, headerContext);

    if (!dt) {
      warnings.push(`「${title}」未识别到明确截止日期，请在下方手动补充`);
    }

    return {
      id: generateShortId(),
      title,
      course: localCourse,
      category,
      deadlineDate: dt?.deadlineDate ?? '',
      deadlineTime: dt?.deadlineTime,
      startDate: dt?.startDate,
      startTime: dt?.startTime,
      submission,
      namingFormat,
      requirements,
      priority,
      rawNotice: trimmed,
      createdAt: nowTs,
      updatedAt: nowTs,
    };
  });

  return {
    events,
    engine: 'local',
    warnings,
  };
}
