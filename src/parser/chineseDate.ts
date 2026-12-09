import { addDays, formatLocalDate, pad2 } from '../utils/dateUtils';

export interface ExtractedDateTime {
  deadlineDate: string; // YYYY-MM-DD
  deadlineTime?: string; // HH:mm
  startDate?: string;
  startTime?: string;
  matchedText: string;
  alternativeNote?: string;
}

interface ParsedCandidate {
  date: Date;
  time?: string;
  index: number;
  endIndex: number;
  raw: string;
  isRangeEnd?: boolean;
  startDate?: Date;
  startTime?: string;
  deadlineScore: number;
}

const WEEKDAY_CHAR_MAP: Record<string, number> = {
  '一': 1,
  '二': 2,
  '三': 3,
  '四': 4,
  '五': 5,
  '六': 6,
  '日': 0,
  '天': 0,
  '末': 0,
};

const CN_DIGIT_MAP: Record<string, number> = {
  '零': 0,
  '〇': 0,
  '一': 1,
  '二': 2,
  '两': 2,
  '三': 3,
  '四': 4,
  '五': 5,
  '六': 6,
  '七': 7,
  '八': 8,
  '九': 9,
  '十': 10,
};

function parseChineseSmallNumber(raw: string): number | null {
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw.length === 1 && raw in CN_DIGIT_MAP) return CN_DIGIT_MAP[raw];
  if (raw === '十一') return 11;
  if (raw === '十二') return 12;
  if (raw.startsWith('十') && raw.length === 2 && raw[1] in CN_DIGIT_MAP) {
    return 10 + CN_DIGIT_MAP[raw[1]];
  }
  if (raw.startsWith('二十')) {
    if (raw.length === 2) return 20;
    if (raw.length === 3 && raw[2] in CN_DIGIT_MAP) return 20 + CN_DIGIT_MAP[raw[2]];
  }
  return null;
}

function normalizeTime(period: string | undefined, hourRaw: string, minuteRaw: string | undefined, halfFlag: boolean): string | undefined {
  const hourParsed = parseChineseSmallNumber(hourRaw);
  if (hourParsed === null) return undefined;
  let hour = hourParsed;
  let minute = 0;

  if (halfFlag) {
    minute = 30;
  } else if (minuteRaw) {
    const minParsed = parseChineseSmallNumber(minuteRaw);
    if (minParsed !== null && minParsed >= 0 && minParsed <= 59) {
      minute = minParsed;
    }
  }

  // Handle 24:00 -> 23:59 on the same day
  if (hour === 24 && minute === 0) {
    return '23:59';
  }

  const p = period?.trim() ?? '';
  if (['下午', '午后', '傍晚', '晚上', '晚间', '晚', '今晚', '明晚', '夜里'].includes(p)) {
    if (hour >= 1 && hour <= 11) {
      hour += 12;
    }
  } else if (['中午'].includes(p)) {
    if (hour >= 1 && hour <= 5) {
      hour += 12;
    }
  } else if (['凌晨', '半夜'].includes(p)) {
    if (hour === 12) hour = 0;
  } else if (['上午', '早上', '早晨', '早', '今早', '明早'].includes(p)) {
    if (hour === 12) hour = 0;
  }

  if (hour < 0 || hour > 23) return undefined;
  return `${pad2(hour)}:${pad2(minute)}`;
}

/**
 * Resolve a weekday relative to refDate.
 * weekOffset: 0 = this week / upcoming, 1 = next week, 2 = week after next.
 */
function resolveWeekday(refDate: Date, targetJsDay: number, qualifier: string): Date {
  // Convert JS day (Sun=0..Sat=6) to ISO Monday-based index (Mon=0..Sun=6)
  const refIso = (refDate.getDay() + 6) % 7;
  const targetIso = (targetJsDay + 6) % 7;
  const mondayOfThisWeek = addDays(refDate, -refIso);

  if (qualifier.startsWith('下下')) {
    return addDays(mondayOfThisWeek, 14 + targetIso);
  }
  if (qualifier.startsWith('下')) {
    return addDays(mondayOfThisWeek, 7 + targetIso);
  }
  if (qualifier.startsWith('本') || qualifier.startsWith('这')) {
    return addDays(mondayOfThisWeek, targetIso);
  }

  // Bare "周三" / "星期五": pick the nearest upcoming weekday (including today if same weekday)
  let delta = targetIso - refIso;
  if (delta < 0) {
    delta += 7;
  }
  return addDays(refDate, delta);
}

function resolveYearForMonthDay(month: number, day: number, refDate: Date, explicitYear?: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  let year = explicitYear ?? refDate.getFullYear();
  if (!explicitYear) {
    const sameYear = new Date(year, month - 1, day);
    // If more than 60 days in the past, assume next year (e.g., Dec notice citing Jan 5)
    const diffDays = (sameYear.getTime() - refDate.getTime()) / 86_400_000;
    if (diffDays < -60) {
      year += 1;
    }
  }

  const resolved = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (resolved.getFullYear() !== year || resolved.getMonth() !== month - 1 || resolved.getDate() !== day) {
    return null;
  }
  return resolved;
}

const TIME_FRAGMENT =
  '(?:\\s*(?:的)?\\s*(凌晨|早上|早晨|今早|明早|上午|中午|下午|午后|傍晚|晚上|晚间|晚|今晚|明晚)?\\s*(?:(\\d{1,2})[:：](\\d{2})|(\\d{1,2}|[一二两三四五六七八九十]{1,3})(?:点|时)(?:(半)|(\\d{1,2})分?)?))?';

function extractTrailingTime(tail: string, implicitPeriod?: string): { time?: string; consumed: number } {
  // Handle explicit time range like "14:00-16:00", "12:40—13:40", "9:00至11:30" right after a date
  const rangeMatch = /^\s*(?:的)?\s*(凌晨|早上|早晨|上午|中午|下午|晚上|晚)?\s*(\d{1,2})[:：](\d{2})\s*(?:[-~～—–]{1,3}|至|到)\s*(凌晨|早上|早晨|上午|中午|下午|晚上|晚)?\s*(\d{1,2})[:：](\d{2})/.exec(
    tail
  );
  if (rangeMatch) {
    const startPeriod = rangeMatch[1] || implicitPeriod;
    const endPeriod = rangeMatch[4] || startPeriod;
    const endTime = normalizeTime(endPeriod, rangeMatch[5], rangeMatch[6], false);
    if (endTime) {
      return { time: endTime, consumed: rangeMatch[0].length };
    }
  }

  // Handle "零点/0点/24点/午夜/下班前/放学前/课前"
  const specialMatch = /^\s*(?:的)?\s*(晚上|晚|今晚|明晚|下午|上午|早上)?\s*(24|0|零)(?:点|时)/.exec(tail);
  if (specialMatch) {
    return { time: '23:59', consumed: specialMatch[0].length };
  }

  const re = new RegExp(`^${TIME_FRAGMENT}`);
  const m = re.exec(tail);
  if (m && m[0].trim().length > 0 && (m[2] || m[4])) {
    const period = m[1] || implicitPeriod;
    const time = m[2]
      ? normalizeTime(period, m[2], m[3], false)
      : normalizeTime(period, m[4], m[6], Boolean(m[5]));
    if (time) {
      return { time, consumed: m[0].length };
    }
  }

  // Check implicit keywords like "下班前" -> 17:30, "中午前" -> 12:00, "今晚" -> 23:59
  const softMatch = /^\s*(下班前|中午前|午饭前)/.exec(tail);
  if (softMatch) {
    if (softMatch[1] === '下班前') return { time: '17:30', consumed: softMatch[0].length };
    return { time: '12:00', consumed: softMatch[0].length };
  }

  if (implicitPeriod === '今晚' || implicitPeriod === '明晚') {
    return { time: '23:59', consumed: 0 };
  }
  if (implicitPeriod === '明早' || implicitPeriod === '今早') {
    return { time: '09:00', consumed: 0 };
  }

  return { time: undefined, consumed: 0 };
}

function computeDeadlineScore(text: string, start: number, end: number): number {
  const before = text.slice(Math.max(0, start - 16), start);
  const after = text.slice(end, Math.min(text.length, end + 16));
  let score = 0;

  // Strong deadline cues
  if (/(截止|截至|最晚|最迟|限于|之前|以前|前完成|前提交|前上交|前发送|前填写|前报名|前上传|过期|逾期|DDL|ddl)/i.test(before)) {
    score += 5;
  }
  if (/^\s*(?:前|之前|以前|为止|截止|截至|准时|前提交|前交|前完成|前发|前填|前报|前上传)/.test(after)) {
    score += 6;
  }
  if (/(?:至|到|[-~～—–]{1,3})\s*$/.test(before)) {
    score += 4;
  }
  // Weak / non-deadline cues (e.g., notice publish date or starting date)
  if (/(发布于|通知时间|即日起|自|从)\s*$/.test(before)) {
    score -= 4;
  }
  if (/^\s*(?:起|开始|至|到|[-~～—–]{1,3})/.test(after)) {
    score -= 2;
  }
  return score;
}

/**
 * Extract the best deadline date/time (and optional start date/time if a range is found)
 * from a Chinese teacher notice segment.
 */
export function extractChineseDateTime(text: string, referenceDate: Date = new Date()): ExtractedDateTime | null {
  const ref = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  );

  // Strip URLs so numbers in URLs (e.g. /2026/12/15/ or ?id=12.15) aren't parsed as dates
  const maskedText = text.replace(/https?:\/\/[^\s，。；、）】>]+/gi, (m) => ' '.repeat(m.length));

  const candidates: ParsedCandidate[] = [];

  const pushCandidate = (
    date: Date | null,
    index: number,
    baseEnd: number,
    implicitPeriod?: string
  ) => {
    if (!date) return;
    // Skip if overlapping an already matched higher-specificity token (e.g., YYYY-MM-DD vs MM-DD)
    const overlaps = candidates.some((c) => index >= c.index && index < c.endIndex);
    if (overlaps) return;

    const tail = maskedText.slice(baseEnd, baseEnd + 32);
    // Optional weekday suffix in parentheses or inline: e.g. "12月15日（周二）20:00" or "12月15日周二晚8点"
    const weekdaySuffix = /^\s*(?:[（(]\s*(?:周|星期|礼拜)[一二三四五六日天]\s*[）)]|(?:周|星期|礼拜)[一二三四五六日天])/.exec(
      tail
    );
    const afterWeekdayOffset = weekdaySuffix ? weekdaySuffix[0].length : 0;
    const timeTail = maskedText.slice(baseEnd + afterWeekdayOffset, baseEnd + afterWeekdayOffset + 32);
    const { time, consumed } = extractTrailingTime(timeTail, implicitPeriod);

    const endIndex = baseEnd + afterWeekdayOffset + consumed;
    const raw = text.slice(index, endIndex).trim();

    // Check if preceded by a time range on the same date like "12月18日 14:00-16:00" or "12月16日中午12:40—13:40"
    let startTime: string | undefined;
    const sameDayRange =
      /(凌晨|早上|早晨|上午|中午|下午|晚上|晚)?\s*(\d{1,2})[:：](\d{2})\s*(?:[-~～—–]{1,3}|至|到)\s*(?:凌晨|早上|早晨|上午|中午|下午|晚上|晚)?\s*(\d{1,2})[:：](\d{2})/.exec(
        raw
      );
    if (sameDayRange) {
      startTime = normalizeTime(sameDayRange[1], sameDayRange[2], sameDayRange[3], false);
    }

    candidates.push({
      date,
      time,
      startTime,
      index,
      endIndex,
      raw,
      deadlineScore: computeDeadlineScore(maskedText, index, endIndex),
    });
  };

  // 1. Full YYYY年MM月DD日 or YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  const fullDateRe = /(20\d{2})\s*(?:年|[-/.])\s*(\d{1,2})\s*(?:月|[-/.])\s*(\d{1,2})\s*(?:日|号)?/g;
  for (const m of maskedText.matchAll(fullDateRe)) {
    const date = resolveYearForMonthDay(Number(m[2]), Number(m[3]), ref, Number(m[1]));
    pushCandidate(date, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }

  // 2. MM月DD日 / MM月DD号 / MM月DD (omitted 日/号 like "12月16或12月19")
  const cnMonthDayRe = /(?<!个)(\d{1,2})\s*月\s*(\d{1,2})(?:\s*(?:日|号)|(?![\d年]))/g;
  for (const m of maskedText.matchAll(cnMonthDayRe)) {
    const date = resolveYearForMonthDay(Number(m[1]), Number(m[2]), ref);
    pushCandidate(date, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }

  // 3. Numeric MM.DD or MM/DD (guarded against decimals like 3.5分, 2.0版本, 10.5MB)
  const shortNumDateRe = /(?<![\d.])(\d{1,2})\s*[./]\s*(\d{1,2})(?![\d.%分版本GKM万千百元小时次])/g;
  for (const m of maskedText.matchAll(shortNumDateRe)) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    // Avoid matching version numbers or ratios like 1.2 unless month/day look like valid calendar dates with context
    const idx = m.index ?? 0;
    const around = maskedText.slice(Math.max(0, idx - 8), Math.min(maskedText.length, idx + m[0].length + 8));
    const looksLikeDate =
      /(截止|截至|前|至|到|日期|时间|周|星期|点|[:：]|考试|答辩|提交|上交|报名|发|交)/.test(around) ||
      month >= 1 && month <= 12 && day >= 1 && day <= 31 && m[0].includes('/');
    if (!looksLikeDate) continue;
    const date = resolveYearForMonthDay(month, day, ref);
    pushCandidate(date, idx, idx + m[0].length);
  }

  // 4. Relative days: 今天/今晚/明天/明晚/后天/大后天
  const relDayRe = /(大后天|后天|后日|明天|明日|明晚|明早|今天|今日|今晚|今早|当天)/g;
  for (const m of maskedText.matchAll(relDayRe)) {
    const word = m[1];
    let offset = 0;
    let implicitPeriod: string | undefined;
    if (word === '大后天') offset = 3;
    else if (word === '后天' || word === '后日') offset = 2;
    else if (word === '明天' || word === '明日') offset = 1;
    else if (word === '明晚') {
      offset = 1;
      implicitPeriod = '明晚';
    } else if (word === '明早') {
      offset = 1;
      implicitPeriod = '明早';
    } else if (word === '今晚') {
      offset = 0;
      implicitPeriod = '今晚';
    } else if (word === '今早') {
      offset = 0;
      implicitPeriod = '今早';
    }
    pushCandidate(addDays(ref, offset), m.index ?? 0, (m.index ?? 0) + m[0].length, implicitPeriod);
  }

  // 5. Weekdays: 本周五 / 这周日 / 下周三 / 下下周一 / 周四 / 星期五 / 礼拜天
  const weekdayRe = /(下下|下|本|这)?(?:周|星期|礼拜)([一二三四五六日天末])/g;
  for (const m of maskedText.matchAll(weekdayRe)) {
    const qualifier = m[1] ?? '';
    const jsDay = WEEKDAY_CHAR_MAP[m[2]];
    if (jsDay === undefined) continue;
    const date = resolveWeekday(ref, jsDay, qualifier);
    pushCandidate(date, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }

  // 6. Month-relative: 本月底 / 月底 / 下个月X号
  const monthEndRe = /(下个?月|本月|这个?月)?\s*(月底|月末)/g;
  for (const m of maskedText.matchAll(monthEndRe)) {
    const isNextMonth = m[1]?.startsWith('下');
    const targetMonthEnd = new Date(ref.getFullYear(), ref.getMonth() + (isNextMonth ? 2 : 1), 0);
    pushCandidate(targetMonthEnd, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }

  const nextMonthDayRe = /下个?月\s*(\d{1,2})\s*(?:日|号)/g;
  for (const m of maskedText.matchAll(nextMonthDayRe)) {
    const target = new Date(ref.getFullYear(), ref.getMonth() + 1, Number(m[1]));
    if (target.getDate() === Number(m[1])) {
      pushCandidate(target, m.index ?? 0, (m.index ?? 0) + m[0].length);
    }
  }

  if (candidates.length === 0) return null;

  // Sort candidates by textual position to detect explicit date ranges like "12月10日 至 12月15日"
  candidates.sort((a, b) => a.index - b.index);

  // Merge adjacent date ranges (A 至/到/--/——/~ B) and detect alternative dates (A 或 B)
  let alternativeNote: string | undefined;
  for (let i = 0; i < candidates.length - 1; i++) {
    const first = candidates[i];
    const second = candidates[i + 1];
    const between = maskedText.slice(first.endIndex, second.index).trim();
    if (/^(?:至|到|起至|起到|[-~～—–]{1,3})$/.test(between) && second.date.getTime() >= first.date.getTime()) {
      second.isRangeEnd = true;
      second.startDate = first.date;
      second.startTime = first.time;
      second.deadlineScore += 6;
      first.deadlineScore -= 5;
    } else if (/^(?:或|或者|\/|、)$/.test(between)) {
      // Alternative exam/event dates: alert on the earlier date so nobody misses it
      first.deadlineScore += 4;
      alternativeNote = `${first.raw}${between}${second.raw}`;
    }
  }

  // Pick the best candidate: highest deadlineScore, tie-break by having an explicit time, then later date
  const best = [...candidates].sort((a, b) => {
    if (b.deadlineScore !== a.deadlineScore) return b.deadlineScore - a.deadlineScore;
    if (Boolean(b.time) !== Boolean(a.time)) return b.time ? 1 : -1;
    return b.date.getTime() - a.date.getTime();
  })[0];

  return {
    deadlineDate: formatLocalDate(best.date),
    deadlineTime: best.time,
    startDate: best.startDate ? formatLocalDate(best.startDate) : undefined,
    startTime: best.startTime,
    matchedText: best.raw,
    alternativeNote,
  };
}
