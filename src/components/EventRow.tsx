import { Check, ChevronRight, Clock, Copy, ExternalLink, FileText, MapPin } from 'lucide-react';
import { CATEGORY_MAP, type CalendarEvent } from '../types/event';
import { formatReadableDate, getDeadlineStatus } from '../utils/dateUtils';

interface EventRowProps {
  event: CalendarEvent;
  isDone: boolean;
  onToggleDone: (id: string) => void;
  onSelect: (event: CalendarEvent) => void;
  onCopy: (text: string, label: string) => void;
}

export function EventRow({ event, isDone, onToggleDone, onSelect, onCopy }: EventRowProps) {
  const cat = CATEGORY_MAP[event.category];
  const status = getDeadlineStatus(event);

  const badgeStyle = isDone
    ? 'bg-[#F0FDF4] text-[#15803D]'
    : status.tone === 'overdue' || status.tone === 'today'
      ? 'bg-[#FEF2F2] text-[#DC2626]'
      : status.tone === 'soon'
        ? 'bg-[#FFFBEB] text-[#B45309]'
        : 'bg-[#F3F2EE] text-[#57534E]';

  const isSameDayRange = Boolean(
    event.startTime &&
      event.deadlineTime &&
      (!event.startDate || event.startDate === event.deadlineDate) &&
      event.startTime !== event.deadlineTime
  );

  const dateLine = event.deadlineDate
    ? `${formatReadableDate(event.deadlineDate)}${
        isSameDayRange
          ? ` ${event.startTime}–${event.deadlineTime}`
          : event.deadlineTime
            ? ` ${event.deadlineTime}`
            : ''
      }`
    : '待补充截止时间';

  return (
    <article
      className={[
        'group rounded-2xl border bg-white transition-all duration-150',
        isDone
          ? 'border-[#ECEAE4] bg-[#FCFBF9]'
          : 'border-[#E7E5E0] shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-[#D4D0C8]',
      ].join(' ')}
    >
      <div className="flex items-start gap-2.5 p-3.5 sm:gap-3 sm:p-4">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleDone(event.id);
          }}
          aria-pressed={isDone}
          aria-label={isDone ? `取消完成：${event.title}` : `标记完成：${event.title}`}
          className="-m-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#F1EFEA]"
        >
          <span
            className={[
              'flex h-5 w-5 items-center justify-center rounded-full border transition-colors',
              isDone
                ? 'border-[#15803D] bg-[#15803D] text-white'
                : 'border-[#C7C3BB] bg-white group-hover:border-[#78716C]',
            ].join(' ')}
          >
            {isDone && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
          </span>
        </button>

        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(event)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(event);
            }
          }}
          className="min-w-0 flex-1 cursor-pointer text-left focus-visible:rounded-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium"
                  style={{ backgroundColor: cat.badgeBg, color: cat.badgeText }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cat.dotColor }} />
                  {cat.label}
                </span>

                {event.course && (
                  <span className="rounded-md bg-[#F2F0EB] px-1.5 py-0.5 text-[11.5px] font-medium text-[#57534E]">
                    {event.course}
                  </span>
                )}

                {event.priority === 'high' && !isDone && (
                  <span className="rounded-md bg-[#FEF2F2] px-1.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
                    重要
                  </span>
                )}
              </div>

              <h3
                className={[
                  'mt-1.5 text-[15px] leading-snug font-semibold break-words',
                  isDone ? 'text-[#78716C] line-through' : 'text-[#1C1917]',
                ].join(' ')}
              >
                {event.title}
              </h3>
            </div>

            <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#B8B4AC] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#57534E]" />
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[#57534E] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-[#78716C]" />
              {dateLine}
            </span>
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium ${badgeStyle}`}>
              {isDone ? '我已完成' : status.label}
            </span>
          </div>

          <div
            className="mt-2.5 flex flex-wrap items-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            {event.submission.url ? (
              <a
                href={event.submission.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
              >
                <span>打开{event.submission.channel === '在线链接' ? '提交链接' : event.submission.channel}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-[#F7F6F3] px-2 py-1 text-xs font-medium text-[#57534E]">
                <MapPin className="h-3 w-3 text-[#78716C]" />
                {event.submission.channel}
              </span>
            )}

            {event.submission.target && (
              <button
                type="button"
                onClick={() => onCopy(event.submission.target!, '提交目标')}
                className="inline-flex max-w-full items-center gap-1 rounded-lg border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#F5F4F0]"
              >
                <Copy className="h-3 w-3 shrink-0 text-[#78716C]" />
                <span className="truncate max-w-[210px]">{event.submission.target}</span>
              </button>
            )}

            {event.namingFormat && (
              <button
                type="button"
                onClick={() => onCopy(event.namingFormat!, '命名格式')}
                className="inline-flex max-w-full items-center gap-1 rounded-lg border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#F5F4F0]"
              >
                <FileText className="h-3 w-3 shrink-0 text-[#78716C]" />
                <span className="truncate max-w-[210px]">命名：{event.namingFormat}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
