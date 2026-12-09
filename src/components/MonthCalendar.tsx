import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { useMemo } from 'react';
import { CATEGORY_MAP, type CalendarEvent } from '../types/event';
import { formatLocalDate, getMonthGridDays } from '../utils/dateUtils';

interface MonthCalendarProps {
  year: number;
  monthIndex: number;
  selectedDate: string | null;
  events: CalendarEvent[];
  doneIds: Set<string>;
  collapsedOnMobile: boolean;
  onToggleCollapseMobile: () => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onJumpToday: () => void;
  onSelectDate: (dateStr: string | null) => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export function MonthCalendar({
  year,
  monthIndex,
  selectedDate,
  events,
  doneIds,
  collapsedOnMobile,
  onToggleCollapseMobile,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
  onSelectDate,
}: MonthCalendarProps) {
  const todayStr = formatLocalDate(new Date());

  const cells = useMemo(() => getMonthGridDays(year, monthIndex), [year, monthIndex]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      if (!ev.deadlineDate) continue;
      const list = map.get(ev.deadlineDate);
      if (list) {
        list.push(ev);
      } else {
        map.set(ev.deadlineDate, [ev]);
      }
    }
    return map;
  }, [events]);

  const monthPendingCount = useMemo(() => {
    const prefix = `${year}-${monthIndex + 1 < 10 ? `0${monthIndex + 1}` : monthIndex + 1}-`;
    return events.filter((ev) => ev.deadlineDate.startsWith(prefix) && !doneIds.has(ev.id)).length;
  }, [events, doneIds, year, monthIndex]);

  return (
    <section
      aria-label="月历视图"
      className="rounded-2xl border border-[#E7E5E0] bg-white p-3.5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#1C1917] tabular-nums">
            {year}年{monthIndex + 1}月
          </h2>
          <span className="text-xs text-[#78716C] tabular-nums">
            {monthPendingCount > 0 ? `${monthPendingCount} 项待办` : '本月无待办'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onJumpToday}
            className="rounded-lg px-2 py-1 text-xs font-medium text-[#57534E] transition-colors hover:bg-[#F1EFEA] hover:text-[#1C1917]"
          >
            今天
          </button>
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="上一个月"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-[#F1EFEA] hover:text-[#1C1917]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="下一个月"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-[#F1EFEA] hover:text-[#1C1917]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapseMobile}
            aria-label={collapsedOnMobile ? '展开月历' : '收起月历'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-[#F1EFEA] hover:text-[#1C1917] lg:hidden"
          >
            {collapsedOnMobile ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className={collapsedOnMobile ? 'hidden lg:block' : 'block'}>
        <div className="mt-3 grid grid-cols-7 text-center">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="pb-1.5 text-[11.5px] font-medium text-[#78716C]">
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
          {cells.map((cell) => {
            const dayEvents = eventsByDate.get(cell.dateStr) ?? [];
            const pendingDayEvents = dayEvents.filter((ev) => !doneIds.has(ev.id));
            const allDoneForDay = dayEvents.length > 0 && pendingDayEvents.length === 0;
            const isToday = cell.dateStr === todayStr;
            const isSelected = cell.dateStr === selectedDate;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => onSelectDate(isSelected ? null : cell.dateStr)}
                aria-pressed={isSelected}
                aria-label={`${cell.dateStr}${dayEvents.length > 0 ? `，共 ${dayEvents.length} 项事务` : ''}`}
                className={[
                  'group relative flex min-h-[42px] flex-col items-center justify-start rounded-xl px-1 pt-1.5 pb-1 transition-colors',
                  isSelected
                    ? 'bg-[#EFF6FF] ring-1 ring-[#2563EB]'
                    : 'hover:bg-[#F5F4F0]',
                ].join(' ')}
              >
                <span
                  className={[
                    'flex h-6 w-6 items-center justify-center rounded-full text-[13px] tabular-nums transition-colors',
                    isToday
                      ? 'bg-[#DC2626] font-semibold text-white'
                      : isSelected
                        ? 'font-semibold text-[#1D4ED8]'
                        : cell.inMonth
                          ? 'font-medium text-[#1C1917]'
                          : 'text-[#C2BEB6]',
                  ].join(' ')}
                >
                  {cell.day}
                </span>

                <span className="mt-1 flex h-1.5 items-center justify-center gap-0.5">
                  {pendingDayEvents.slice(0, 3).map((ev) => (
                    <span
                      key={ev.id}
                      className="h-[4.5px] w-[4.5px] rounded-full"
                      style={{ backgroundColor: CATEGORY_MAP[ev.category].dotColor }}
                    />
                  ))}
                  {pendingDayEvents.length === 0 && allDoneForDay && (
                    <span className="h-[4.5px] w-[4.5px] rounded-full bg-[#A8A29E]" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {selectedDate && (
          <div className="mt-3 flex items-center justify-between border-t border-[#F1EFEA] pt-2.5 text-xs">
            <span className="text-[#57534E] tabular-nums">已筛选：{selectedDate}</span>
            <button
              type="button"
              onClick={() => onSelectDate(null)}
              className="font-medium text-[#2563EB] hover:underline"
            >
              查看全部日期
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
