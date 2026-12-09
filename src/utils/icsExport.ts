import type { CalendarEvent } from '../types/event';
import { addDays, formatLocalDate, pad2, parseLocalDate } from './dateUtils';

function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldIcsLine(line: string): string {
  const maxLen = 70;
  if (line.length <= maxLen) return line;
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const sliceLen = cursor === 0 ? maxLen : maxLen - 1;
    parts.push((cursor === 0 ? '' : ' ') + line.slice(cursor, cursor + sliceLen));
    cursor += sliceLen;
  }
  return parts.join('\r\n');
}

function formatUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function formatLocalIcsDateTime(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split('-');
  const [hh, mm] = timeStr.split(':');
  return `${y}${m}${d}T${pad2(Number(hh))}${pad2(Number(mm))}00`;
}

function formatAllDayIcsDate(dateStr: string): string {
  return dateStr.replace(/-/g, '');
}

function subtractMinutes(dateStr: string, timeStr: string, minutes: number): string {
  const base = parseLocalDate(dateStr);
  if (!base) return formatLocalIcsDateTime(dateStr, timeStr);
  const [hh, mm] = timeStr.split(':').map(Number);
  base.setHours(hh, mm, 0, 0);
  base.setMinutes(base.getMinutes() - minutes);
  return `${formatLocalDate(base).replace(/-/g, '')}T${pad2(base.getHours())}${pad2(base.getMinutes())}00`;
}

export function buildIcsContent(events: CalendarEvent[], calendarName = '班级事务日历'): string {
  const validEvents = events.filter((ev) => Boolean(parseLocalDate(ev.deadlineDate)));
  const nowStamp = formatUtcStamp(new Date());

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ClassTaskCalendar//NoticeCalendar 1.0//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Shanghai',
  ];

  for (const ev of validEvents) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@class-task-calendar`);
    lines.push(`DTSTAMP:${nowStamp}`);

    const summary = ev.course ? `[${ev.course}] ${ev.title}` : ev.title;
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);

    if (ev.deadlineTime) {
      const startDt =
        ev.startDate && ev.startTime
          ? formatLocalIcsDateTime(ev.startDate, ev.startTime)
          : ev.startTime
            ? formatLocalIcsDateTime(ev.deadlineDate, ev.startTime)
            : subtractMinutes(ev.deadlineDate, ev.deadlineTime, 30);
      const endDt = formatLocalIcsDateTime(ev.deadlineDate, ev.deadlineTime);
      lines.push(`DTSTART:${startDt}`);
      lines.push(`DTEND:${endDt}`);
    } else {
      const baseDate = parseLocalDate(ev.deadlineDate)!;
      const nextDateStr = formatLocalDate(addDays(baseDate, 1));
      lines.push(`DTSTART;VALUE=DATE:${formatAllDayIcsDate(ev.deadlineDate)}`);
      lines.push(`DTEND;VALUE=DATE:${formatAllDayIcsDate(nextDateStr)}`);
    }

    const descParts: string[] = [];
    descParts.push(`提交途径：${ev.submission.channel}`);
    if (ev.submission.target) descParts.push(`提交目标/地点：${ev.submission.target}`);
    if (ev.submission.url) descParts.push(`提交链接：${ev.submission.url}`);
    if (ev.namingFormat) descParts.push(`命名格式：${ev.namingFormat}`);
    if (ev.requirements.length > 0) {
      descParts.push(`关键要求：\n- ${ev.requirements.join('\n- ')}`);
    }

    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    if (ev.submission.target) {
      lines.push(`LOCATION:${escapeIcsText(ev.submission.target)}`);
    }
    if (ev.submission.url) {
      lines.push(`URL:${ev.submission.url}`);
    }

    // 24-hour reminder
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcsText(`还有1天截止：${summary}`)}`);
    lines.push('TRIGGER:-P1D');
    lines.push('END:VALARM');

    // 2-hour reminder for timed deadlines
    if (ev.deadlineTime) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(`2小时后截止：${summary}`)}`);
      lines.push('TRIGGER:-PT2H');
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
