import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import {
  type CalendarBundle,
  type CalendarEvent,
  type EventCategory,
  type EventPriority,
  generateShortId,
} from '../types/event';
import { diffCalendarDays, formatReadableDate, sortEventsByDeadline } from './dateUtils';

const CATEGORY_TO_CODE: Record<EventCategory, number> = {
  homework: 0,
  exam: 1,
  admin: 2,
  activity: 3,
  other: 4,
};

const CODE_TO_CATEGORY: EventCategory[] = ['homework', 'exam', 'admin', 'activity', 'other'];

interface CompactEvent {
  i: string; // id
  t: string; // title
  co?: string; // course
  c: number; // category code
  d: string; // deadlineDate
  tm?: string; // deadlineTime
  sd?: string; // startDate
  st?: string; // startTime
  ch: string; // channel
  u?: string; // url
  tg?: string; // target
  nf?: string; // namingFormat
  rq?: string[]; // requirements
  p?: 1; // priority high
  rn?: string; // rawNotice
}

interface CompactPayload {
  v: 1;
  mt: string; // meta title
  ms?: string; // meta subtitle
  mu: number; // meta updatedAt
  e: CompactEvent[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeShareBundle(
  bundle: CalendarBundle,
  options: { includeRawNotice?: boolean } = {}
): string {
  const includeRawNotice = options.includeRawNotice ?? false;
  const payload: CompactPayload = {
    v: 1,
    mt: bundle.meta.title,
    ms: bundle.meta.subtitle || undefined,
    mu: bundle.meta.updatedAt,
    e: bundle.events.map((ev) => {
      const item: CompactEvent = {
        i: ev.id,
        t: ev.title,
        c: CATEGORY_TO_CODE[ev.category] ?? 4,
        d: ev.deadlineDate,
        ch: ev.submission.channel,
      };
      if (ev.course) item.co = ev.course;
      if (ev.deadlineTime) item.tm = ev.deadlineTime;
      if (ev.startDate) item.sd = ev.startDate;
      if (ev.startTime) item.st = ev.startTime;
      if (ev.submission.url) item.u = ev.submission.url;
      if (ev.submission.target) item.tg = ev.submission.target;
      if (ev.namingFormat) item.nf = ev.namingFormat;
      if (ev.requirements.length > 0) item.rq = ev.requirements;
      if (ev.priority === 'high') item.p = 1;
      if (includeRawNotice && ev.rawNotice) item.rn = ev.rawNotice;
      return item;
    }),
  };

  const jsonBytes = strToU8(JSON.stringify(payload));
  const compressed = zlibSync(jsonBytes, { level: 9 });
  return bytesToBase64Url(compressed);
}

export function decodeShareBundle(encoded: string): CalendarBundle | null {
  try {
    if (!encoded || encoded.length > 100_000) return null;
    const compressed = base64UrlToBytes(encoded.trim());
    const rawBytes = unzlibSync(compressed);
    const parsed = JSON.parse(strFromU8(rawBytes)) as Partial<CompactPayload>;
    if (parsed.v !== 1 || !Array.isArray(parsed.e)) return null;

    const nowTs = Date.now();
    const events: CalendarEvent[] = parsed.e.map((item) => {
      const category = CODE_TO_CATEGORY[item.c] ?? 'other';
      const priority: EventPriority = item.p === 1 ? 'high' : 'normal';
      return {
        id: typeof item.i === 'string' && item.i ? item.i : generateShortId(),
        title: typeof item.t === 'string' && item.t ? item.t : '待办事务',
        course: typeof item.co === 'string' && item.co ? item.co : undefined,
        category,
        deadlineDate: typeof item.d === 'string' ? item.d : '',
        deadlineTime: typeof item.tm === 'string' && item.tm ? item.tm : undefined,
        startDate: typeof item.sd === 'string' && item.sd ? item.sd : undefined,
        startTime: typeof item.st === 'string' && item.st ? item.st : undefined,
        submission: {
          channel: typeof item.ch === 'string' && item.ch ? item.ch : '见通知原文',
          url: typeof item.u === 'string' && item.u ? item.u : undefined,
          target: typeof item.tg === 'string' && item.tg ? item.tg : undefined,
        },
        namingFormat: typeof item.nf === 'string' && item.nf ? item.nf : undefined,
        requirements: Array.isArray(item.rq) ? item.rq.map(String).filter(Boolean) : [],
        priority,
        rawNotice: typeof item.rn === 'string' && item.rn ? item.rn : undefined,
        createdAt: typeof parsed.mu === 'number' ? parsed.mu : nowTs,
        updatedAt: typeof parsed.mu === 'number' ? parsed.mu : nowTs,
      };
    });

    return {
      version: 1,
      meta: {
        title: typeof parsed.mt === 'string' && parsed.mt ? parsed.mt : '班级事务日历',
        subtitle: typeof parsed.ms === 'string' ? parsed.ms : '',
        updatedAt: typeof parsed.mu === 'number' ? parsed.mu : nowTs,
      },
      events,
    };
  } catch {
    return null;
  }
}

export function extractShareTokenFromHash(hash: string): string | null {
  const match = /^#?s=([A-Za-z0-9\-_]+)$/.exec(hash.trim());
  return match ? match[1] : null;
}

export interface ShareUrlInfo {
  url: string;
  charCount: number;
  isLocalPreview: boolean;
  level: 'safe' | 'medium' | 'long';
}

export function buildShareUrl(
  bundle: CalendarBundle,
  options: { includeRawNotice?: boolean; baseUrl?: string } = {}
): ShareUrlInfo {
  const token = encodeShareBundle(bundle, { includeRawNotice: options.includeRawNotice });
  const rawBase =
    options.baseUrl ??
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://example.com/');

  const cleanBase = rawBase.split('#')[0];
  const url = `${cleanBase}#s=${token}`;
  const isLocalPreview =
    cleanBase.startsWith('file://') ||
    /\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i.test(cleanBase);

  const level: ShareUrlInfo['level'] =
    url.length <= 2200 ? 'safe' : url.length <= 4500 ? 'medium' : 'long';

  return {
    url,
    charCount: url.length,
    isLocalPreview,
    level,
  };
}

export function buildGroupBroadcastText(
  bundle: CalendarBundle,
  options: { shareUrl?: string; includeOverdue?: boolean; now?: Date } = {}
): string {
  const now = options.now ?? new Date();
  const sorted = sortEventsByDeadline(bundle.events, now);
  const urgent: CalendarEvent[] = [];
  const upcoming: CalendarEvent[] = [];

  for (const ev of sorted) {
    const diff = diffCalendarDays(ev.deadlineDate, now);
    if (diff !== null && diff < 0 && !options.includeOverdue) continue;
    if (diff !== null && diff <= 3) {
      urgent.push(ev);
    } else {
      upcoming.push(ev);
    }
  }

  const lines: string[] = [];
  lines.push(`【${bundle.meta.title}】最新事务汇总`);
  if (bundle.meta.subtitle) {
    lines.push(bundle.meta.subtitle);
  }
  lines.push('');

  const formatItem = (ev: CalendarEvent, index: number) => {
    const dateLabel = ev.deadlineDate
      ? `${formatReadableDate(ev.deadlineDate, now)}${ev.deadlineTime ? ` ${ev.deadlineTime}` : ''}`
      : '待确认截止时间';
    const coursePrefix = ev.course ? `[${ev.course}] ` : '';
    lines.push(`${index}. ${coursePrefix}${ev.title}`);
    lines.push(`   截止：${dateLabel}`);

    const submitParts = [ev.submission.channel];
    if (ev.submission.target) submitParts.push(ev.submission.target);
    lines.push(`   途径：${submitParts.join(' · ')}`);
    if (ev.submission.url) {
      lines.push(`   链接：${ev.submission.url}`);
    }
    if (ev.namingFormat) {
      lines.push(`   命名：${ev.namingFormat}`);
    }
    if (ev.requirements.length > 0) {
      lines.push(`   要点：${ev.requirements.slice(0, 2).join('；')}`);
    }
  };

  if (urgent.length > 0) {
    lines.push('>>> 近期紧急（3天内截止）');
    urgent.forEach((ev, idx) => formatItem(ev, idx + 1));
    lines.push('');
  }

  if (upcoming.length > 0) {
    lines.push('>>> 后续安排');
    upcoming.forEach((ev, idx) => formatItem(ev, idx + 1));
    lines.push('');
  }

  if (urgent.length === 0 && upcoming.length === 0) {
    lines.push('当前暂无待办事务。');
    lines.push('');
  }

  if (options.shareUrl) {
    lines.push(`完整互动日历（支持个人打钩 & 导出手机日历）：`);
    lines.push(options.shareUrl);
  }

  return lines.join('\n').trim();
}
