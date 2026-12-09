import type { CalendarEvent } from '../types/event';

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseLocalDate(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

export function parseEventDeadline(event: Pick<CalendarEvent, 'deadlineDate' | 'deadlineTime'>): Date | null {
  const base = parseLocalDate(event.deadlineDate);
  if (!base) return null;
  if (event.deadlineTime) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(event.deadlineTime.trim());
    if (m) {
      base.setHours(Number(m[1]), Number(m[2]), 0, 0);
      return base;
    }
  }
  base.setHours(23, 59, 59, 0);
  return base;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  next.setDate(next.getDate() + days);
  return next;
}

export function diffCalendarDays(targetDateStr: string, now: Date = new Date()): number | null {
  const target = parseLocalDate(targetDateStr);
  if (!target) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function getWeekdayLabel(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  if (!d) return '';
  return WEEKDAY_CN[d.getDay()];
}

export function formatReadableDate(dateStr: string, now: Date = new Date()): string {
  const d = parseLocalDate(dateStr);
  if (!d) return '待确认日期';
  const showYear = d.getFullYear() !== now.getFullYear();
  const base = showYear
    ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
    : `${d.getMonth() + 1}月${d.getDate()}日`;
  return `${base} ${WEEKDAY_CN[d.getDay()]}`;
}

export type UrgencyTone = 'overdue' | 'today' | 'soon' | 'upcoming' | 'nodate';

export interface DeadlineStatus {
  label: string;
  tone: UrgencyTone;
  isOverdue: boolean;
  sortKey: number;
}

export function getDeadlineStatus(
  event: Pick<CalendarEvent, 'deadlineDate' | 'deadlineTime'>,
  now: Date = new Date()
): DeadlineStatus {
  const deadline = parseEventDeadline(event);
  if (!deadline) {
    return {
      label: '待补充截止时间',
      tone: 'nodate',
      isOverdue: false,
      sortKey: Number.MAX_SAFE_INTEGER,
    };
  }

  const diffMs = deadline.getTime() - now.getTime();
  const dayDiff = diffCalendarDays(event.deadlineDate, now) ?? 0;

  if (diffMs < 0) {
    const absHours = Math.floor(Math.abs(diffMs) / 3_600_000);
    const absDays = Math.abs(dayDiff);
    if (absDays >= 1) {
      return {
        label: `已逾期 ${absDays} 天`,
        tone: 'overdue',
        isOverdue: true,
        sortKey: deadline.getTime(),
      };
    }
    if (absHours >= 1) {
      return {
        label: `已逾期 ${absHours} 小时`,
        tone: 'overdue',
        isOverdue: true,
        sortKey: deadline.getTime(),
      };
    }
    return {
      label: '刚刚截止',
      tone: 'overdue',
      isOverdue: true,
      sortKey: deadline.getTime(),
    };
  }

  if (dayDiff === 0) {
    const hours = Math.floor(diffMs / 3_600_000);
    const mins = Math.floor((diffMs % 3_600_000) / 60_000);
    if (!event.deadlineTime) {
      return {
        label: '今天截止',
        tone: 'today',
        isOverdue: false,
        sortKey: deadline.getTime(),
      };
    }
    if (hours >= 1) {
      return {
        label: `今天 · 剩 ${hours} 小时`,
        tone: 'today',
        isOverdue: false,
        sortKey: deadline.getTime(),
      };
    }
    return {
      label: `剩 ${Math.max(1, mins)} 分钟`,
      tone: 'today',
      isOverdue: false,
      sortKey: deadline.getTime(),
    };
  }

  if (dayDiff === 1) {
    return {
      label: event.deadlineTime ? `明天 ${event.deadlineTime}` : '明天截止',
      tone: 'soon',
      isOverdue: false,
      sortKey: deadline.getTime(),
    };
  }

  if (dayDiff === 2) {
    return {
      label: event.deadlineTime ? `后天 ${event.deadlineTime}` : '后天截止',
      tone: 'soon',
      isOverdue: false,
      sortKey: deadline.getTime(),
    };
  }

  if (dayDiff <= 3) {
    return {
      label: `还有 ${dayDiff} 天`,
      tone: 'soon',
      isOverdue: false,
      sortKey: deadline.getTime(),
    };
  }

  return {
    label: `还有 ${dayDiff} 天`,
    tone: 'upcoming',
    isOverdue: false,
    sortKey: deadline.getTime(),
  };
}

export function sortEventsByDeadline(events: CalendarEvent[], now: Date = new Date()): CalendarEvent[] {
  return [...events].sort((a, b) => {
    const sa = getDeadlineStatus(a, now).sortKey;
    const sb = getDeadlineStatus(b, now).sortKey;
    if (sa !== sb) return sa - sb;
    if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}

export function formatUpdatedTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function getMonthGridDays(year: number, monthIndex: number): Array<{ dateStr: string; day: number; inMonth: boolean }> {
  const firstDay = new Date(year, monthIndex, 1);
  // Monday-first grid: Monday = 0, Sunday = 6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: Array<{ dateStr: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, monthIndex, 1 - startOffset + i);
    cells.push({
      dateStr: formatLocalDate(cellDate),
      day: cellDate.getDate(),
      inMonth: cellDate.getMonth() === monthIndex,
    });
  }
  return cells;
}
