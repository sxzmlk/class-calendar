import {
  AlertTriangle,
  CalendarPlus,
  ClipboardPlus,
  Copy,
  EyeOff,
  Plus,
  Search,
  Settings2,
  Share2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EventDetailSheet } from './components/EventDetailSheet';
import { EventRow } from './components/EventRow';
import { MonthCalendar } from './components/MonthCalendar';
import { NoticeImporterSheet } from './components/NoticeImporterSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { ShareSheet } from './components/ShareSheet';
import {
  CATEGORY_LIST,
  type CalendarBundle,
  type CalendarEvent,
  type CalendarMeta,
  type EventCategory,
  type LlmConfig,
} from './types/event';
import {
  diffCalendarDays,
  formatLocalDate,
  formatReadableDate,
  formatUpdatedTime,
  parseEventDeadline,
  sortEventsByDeadline,
} from './utils/dateUtils';
import { buildIcsContent, triggerFileDownload } from './utils/icsExport';
import { decodeShareBundle, extractShareTokenFromHash } from './utils/share';
import {
  dismissDemoBanner,
  loadAdminBundle,
  loadDoneIds,
  loadLlmConfig,
  saveAdminBundle,
  saveDoneIds,
  saveLlmConfig,
  tryFetchStaticHostedBundle,
} from './utils/storage';

type ViewStatusFilter = 'todo' | 'all' | 'done';

interface EventGroup {
  id: string;
  label: string;
  tone?: 'danger' | 'warn' | 'muted';
  items: CalendarEvent[];
}

export default function App() {
  const initialHashToken =
    typeof window !== 'undefined' ? extractShareTokenFromHash(window.location.hash) : null;
  const initialSharedBundle = initialHashToken ? decodeShareBundle(initialHashToken) : null;

  const [adminState] = useState(() => loadAdminBundle());
  const [adminBundle, setAdminBundle] = useState<CalendarBundle>(adminState.bundle);
  const [showDemoBanner, setShowDemoBanner] = useState<boolean>(adminState.isFirstDemo);

  const [sharedBundle, setSharedBundle] = useState<CalendarBundle | null>(initialSharedBundle);
  const [shareLinkBroken, setShareLinkBroken] = useState<boolean>(
    Boolean(initialHashToken && !initialSharedBundle)
  );
  const [previewStudentMode, setPreviewStudentMode] = useState(false);

  const [doneIds, setDoneIds] = useState<Set<string>>(() => loadDoneIds());
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(() => loadLlmConfig());

  // Calendar navigation & filtering
  const nowInit = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState(nowInit.getFullYear());
  const [calMonth, setCalMonth] = useState(nowInit.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [calendarCollapsedMobile, setCalendarCollapsedMobile] = useState(false);

  const [statusFilter, setStatusFilter] = useState<ViewStatusFilter>('todo');
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Sheets & overlays
  const [detailState, setDetailState] = useState<{
    event: CalendarEvent | null;
    mode: 'view' | 'edit' | 'create';
  } | null>(null);
  const [importerOpen, setImporterOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  // Listen to hash changes (e.g. navigating between shared URLs)
  useEffect(() => {
    const onHashChange = () => {
      const token = extractShareTokenFromHash(window.location.hash);
      if (!token) {
        setSharedBundle(null);
        setShareLinkBroken(false);
        return;
      }
      const decoded = decodeShareBundle(token);
      setSharedBundle(decoded);
      setShareLinkBroken(!decoded);
      setPreviewStudentMode(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Optional static hosted data/events.json loader when no #s= hash is present
  useEffect(() => {
    if (initialHashToken) return;
    let active = true;
    void tryFetchStaticHostedBundle().then((hosted) => {
      if (active && hosted) {
        setSharedBundle(hosted);
      }
    });
    return () => {
      active = false;
    };
  }, [initialHashToken]);

  const isSharedView = Boolean(sharedBundle) || previewStudentMode;
  const activeBundle = sharedBundle ?? adminBundle;

  // Keep document title synchronized
  useEffect(() => {
    document.title = activeBundle.meta.title || '班级事务日历';
  }, [activeBundle.meta.title]);

  const persistAdminBundle = useCallback((next: CalendarBundle) => {
    setAdminBundle(next);
    saveAdminBundle(next);
  }, []);

  const handleCopy = useCallback(
    (text: string, label: string) => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => showToast(`已复制${label}`))
          .catch(() => {
            showToast(`复制失败，请手动长按复制${label}`);
          });
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          showToast(`已复制${label}`);
        } catch {
          showToast(`请手动复制${label}`);
        }
        document.body.removeChild(ta);
      }
    },
    [showToast]
  );

  const handleToggleDone = useCallback(
    (id: string) => {
      setDoneIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        saveDoneIds(next);
        return next;
      });
    },
    []
  );

  const handleCommitImportedEvents = useCallback(
    (newEvents: CalendarEvent[]) => {
      const nextBundle: CalendarBundle = {
        ...adminBundle,
        meta: {
          ...adminBundle.meta,
          updatedAt: Date.now(),
        },
        events: [...newEvents, ...adminBundle.events],
      };
      persistAdminBundle(nextBundle);
      if (showDemoBanner) {
        dismissDemoBanner();
        setShowDemoBanner(false);
      }
      setImporterOpen(false);
      setSelectedDate(null);
      setStatusFilter('todo');
      showToast(`已添加 ${newEvents.length} 项事务到日历`);
    },
    [adminBundle, persistAdminBundle, showDemoBanner, showToast]
  );

  const handleSaveSingleEvent = useCallback(
    (saved: CalendarEvent, isNew: boolean) => {
      const nextEvents = isNew
        ? [saved, ...adminBundle.events]
        : adminBundle.events.map((ev) => (ev.id === saved.id ? saved : ev));
      persistAdminBundle({
        ...adminBundle,
        meta: { ...adminBundle.meta, updatedAt: Date.now() },
        events: nextEvents,
      });
      if (showDemoBanner) {
        dismissDemoBanner();
        setShowDemoBanner(false);
      }
      setDetailState(null);
      showToast(isNew ? '已添加新事务' : '已保存修改');
    },
    [adminBundle, persistAdminBundle, showDemoBanner, showToast]
  );

  const handleDeleteEvent = useCallback(
    (id: string) => {
      persistAdminBundle({
        ...adminBundle,
        meta: { ...adminBundle.meta, updatedAt: Date.now() },
        events: adminBundle.events.filter((ev) => ev.id !== id),
      });
      setDetailState(null);
      showToast('已删除该事务');
    },
    [adminBundle, persistAdminBundle, showToast]
  );

  const handleSaveMeta = useCallback(
    (nextMeta: CalendarMeta) => {
      persistAdminBundle({ ...adminBundle, meta: nextMeta });
      showToast('日历设置已保存');
    },
    [adminBundle, persistAdminBundle, showToast]
  );

  const handleSaveLlmConfig = useCallback((nextConfig: LlmConfig) => {
    setLlmConfig(nextConfig);
    saveLlmConfig(nextConfig);
  }, []);

  const handleImportBundle = useCallback(
    (imported: CalendarBundle) => {
      persistAdminBundle({
        ...imported,
        meta: { ...imported.meta, updatedAt: Date.now() },
      });
      dismissDemoBanner();
      setShowDemoBanner(false);
      setSelectedDate(null);
      showToast(`已导入 ${imported.events.length} 项事务`);
    },
    [persistAdminBundle, showToast]
  );

  const handleClearAllEvents = useCallback(() => {
    persistAdminBundle({
      ...adminBundle,
      meta: { ...adminBundle.meta, updatedAt: Date.now() },
      events: [],
    });
    dismissDemoBanner();
    setShowDemoBanner(false);
    setSelectedDate(null);
    showToast('已清空全部事务');
  }, [adminBundle, persistAdminBundle, showToast]);

  const handleCloneSharedToLocal = useCallback(() => {
    if (!sharedBundle) return;
    persistAdminBundle({
      ...sharedBundle,
      meta: { ...sharedBundle.meta, updatedAt: Date.now() },
    });
    dismissDemoBanner();
    setShowDemoBanner(false);
    setSharedBundle(null);
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    showToast('已导入到本地管理端，现在可以自由编辑与添加通知');
  }, [sharedBundle, persistAdminBundle, showToast]);

  const handleExportAllIcs = useCallback(() => {
    const ics = buildIcsContent(activeBundle.events, activeBundle.meta.title);
    const filename = `${(activeBundle.meta.title || '班级事务日历').replace(/[\\/:*?"<>|]/g, '_')}_${formatLocalDate(new Date())}.ics`;
    triggerFileDownload(ics, filename, 'text/calendar;charset=utf-8');
    showToast('已导出手机日历 (.ics)');
  }, [activeBundle, showToast]);

  // Counts & Filtered Lists
  const totalCount = activeBundle.events.length;
  const doneCount = useMemo(
    () => activeBundle.events.filter((ev) => doneIds.has(ev.id)).length,
    [activeBundle.events, doneIds]
  );
  const todoCount = totalCount - doneCount;

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ev of activeBundle.events) {
      if (!doneIds.has(ev.id)) {
        map[ev.category] = (map[ev.category] ?? 0) + 1;
      }
    }
    return map;
  }, [activeBundle.events, doneIds]);

  const filteredEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const sorted = sortEventsByDeadline(activeBundle.events);

    return sorted.filter((ev) => {
      const isDone = doneIds.has(ev.id);
      if (selectedDate && ev.deadlineDate !== selectedDate) return false;
      if (statusFilter === 'todo' && isDone) return false;
      if (statusFilter === 'done' && !isDone) return false;
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;

      if (query) {
        const haystack = [
          ev.title,
          ev.course ?? '',
          ev.submission.channel,
          ev.submission.target ?? '',
          ev.namingFormat ?? '',
          ev.requirements.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [activeBundle.events, doneIds, selectedDate, statusFilter, categoryFilter, searchQuery]);

  const groupedEvents = useMemo<EventGroup[]>(() => {
    if (statusFilter === 'done') {
      return filteredEvents.length > 0
        ? [{ id: 'done', label: '我已完成', tone: 'muted', items: filteredEvents }]
        : [];
    }

    const now = new Date();
    const overdue: CalendarEvent[] = [];
    const today: CalendarEvent[] = [];
    const soon: CalendarEvent[] = [];
    const later: CalendarEvent[] = [];
    const noDate: CalendarEvent[] = [];
    const done: CalendarEvent[] = [];

    for (const ev of filteredEvents) {
      if (doneIds.has(ev.id)) {
        done.push(ev);
        continue;
      }
      const dl = parseEventDeadline(ev);
      if (!dl) {
        noDate.push(ev);
        continue;
      }
      if (dl.getTime() < now.getTime()) {
        overdue.push(ev);
        continue;
      }
      const dayDiff = diffCalendarDays(ev.deadlineDate, now) ?? 99;
      if (dayDiff === 0) today.push(ev);
      else if (dayDiff <= 3) soon.push(ev);
      else later.push(ev);
    }

    const groups: EventGroup[] = [];
    if (overdue.length > 0) groups.push({ id: 'overdue', label: '已逾期', tone: 'danger', items: overdue });
    if (today.length > 0) groups.push({ id: 'today', label: '今天截止', tone: 'danger', items: today });
    if (soon.length > 0) groups.push({ id: 'soon', label: '3 天内截止', tone: 'warn', items: soon });
    if (later.length > 0) groups.push({ id: 'later', label: '后续安排', items: later });
    if (noDate.length > 0) groups.push({ id: 'nodate', label: '待补充截止时间', tone: 'muted', items: noDate });
    if (done.length > 0) groups.push({ id: 'done', label: '我已完成', tone: 'muted', items: done });
    return groups;
  }, [filteredEvents, statusFilter, doneIds]);

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const t = new Date();
    setCalYear(t.getFullYear());
    setCalMonth(t.getMonth());
    setSelectedDate(null);
  };

  const hasActiveFilters = Boolean(selectedDate || categoryFilter !== 'all' || searchQuery.trim());

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#F7F6F3] text-[#1C1917]">
      {/* Preview mode exit strip */}
      {previewStudentMode && (
        <div className="bg-[#1C1917] px-4 py-2 text-xs text-white">
          <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3">
            <span>当前正在预览同学们点开分享链接后看到的只读视图</span>
            <button
              type="button"
              onClick={() => setPreviewStudentMode(false)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 font-medium text-white hover:bg-white/25"
            >
              <EyeOff className="h-3.5 w-3.5" />
              返回管理端
            </button>
          </div>
        </div>
      )}

      {/* Broken share link notice */}
      {shareLinkBroken && (
        <div className="border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
          <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              该分享链接不完整或已被截断，无法读取内容。请联系发布者重新发送链接。
            </span>
            <button
              type="button"
              onClick={() => {
                setShareLinkBroken(false);
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
              }}
              className="shrink-0 font-medium underline"
            >
              打开本地日历
            </button>
          </div>
        </div>
      )}

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-[#E7E5E0] bg-[#F7F6F3]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[17px] font-bold tracking-[-0.02em] text-[#1C1917] sm:text-[19px]">
                {activeBundle.meta.title}
              </h1>
              {isSharedView && (
                <span className="hidden shrink-0 rounded-full bg-[#ECEAE4] px-2 py-0.5 text-[11px] font-medium text-[#57534E] sm:inline-flex">
                  同学查看版
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-[#78716C] tabular-nums">
              {activeBundle.meta.subtitle ? `${activeBundle.meta.subtitle} · ` : ''}
              更新于 {formatUpdatedTime(activeBundle.meta.updatedAt)}
            </p>
          </div>

          {/* Actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!isSharedView ? (
              <>
                <button
                  type="button"
                  onClick={() => setImporterOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-2.5 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#1D4ED8] sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm"
                >
                  <ClipboardPlus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  <span>导入通知</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E7E5E0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] shadow-2xs transition-colors hover:bg-[#F5F4F0] sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm"
                >
                  <Share2 className="h-3.5 w-3.5 text-[#57534E] sm:h-4 sm:w-4" />
                  <span>分享</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDetailState({ event: null, mode: 'create' })}
                  aria-label="手动添加事务"
                  title="手动添加事务"
                  className="hidden h-9 w-9 items-center justify-center rounded-xl border border-[#E7E5E0] bg-white text-[#57534E] transition-colors hover:bg-[#F5F4F0] hover:text-[#1C1917] sm:inline-flex"
                >
                  <Plus className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="日历与解析设置"
                  title="日历与解析设置"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E7E5E0] bg-white text-[#57534E] transition-colors hover:bg-[#F5F4F0] hover:text-[#1C1917] sm:h-9 sm:w-9"
                >
                  <Settings2 className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleExportAllIcs}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#292524] sm:px-3.5 sm:text-sm"
                >
                  <CalendarPlus className="h-4 w-4" />
                  <span>导入手机日历</span>
                </button>
                {sharedBundle && !previewStudentMode && (
                  <button
                    type="button"
                    onClick={handleCloneSharedToLocal}
                    className="hidden items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-xs font-medium text-[#57534E] hover:bg-[#F5F4F0] hover:text-[#1C1917] sm:inline-flex"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制为我的日历
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1160px] px-4 py-4 pb-16 sm:px-6 sm:py-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-7">
          {/* Left Column: Month Calendar + Desktop Category Navigation */}
          <aside className="w-full lg:sticky lg:top-[76px] lg:w-[344px] lg:shrink-0">
            <MonthCalendar
              year={calYear}
              monthIndex={calMonth}
              selectedDate={selectedDate}
              events={activeBundle.events}
              doneIds={doneIds}
              collapsedOnMobile={calendarCollapsedMobile}
              onToggleCollapseMobile={() => setCalendarCollapsedMobile((v) => !v)}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onJumpToday={handleJumpToday}
              onSelectDate={setSelectedDate}
            />

            {/* Desktop Category Filter List */}
            <div className="mt-4 hidden rounded-2xl border border-[#E7E5E0] bg-white p-3.5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] lg:block">
              <div className="mb-2 flex items-center justify-between px-1.5">
                <h2 className="text-xs font-semibold text-[#57534E]">按分类筛选</h2>
                <span className="text-[11.5px] text-[#78716C] tabular-nums">
                  已完成 {doneCount}/{totalCount}
                </span>
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={[
                    'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition-colors',
                    categoryFilter === 'all'
                      ? 'bg-[#F2F0EB] text-[#1C1917]'
                      : 'text-[#57534E] hover:bg-[#FAF9F7]',
                  ].join(' ')}
                >
                  <span>全部分类</span>
                  <span className="tabular-nums text-[#78716C]">{todoCount}</span>
                </button>
                {CATEGORY_LIST.map((cat) => {
                  const active = categoryFilter === cat.id;
                  const count = categoryCounts[cat.id] ?? 0;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                      className={[
                        'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition-colors',
                        active
                          ? 'bg-[#F2F0EB] text-[#1C1917]'
                          : 'text-[#57534E] hover:bg-[#FAF9F7]',
                      ].join(' ')}
                    >
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: cat.dotColor }}
                        />
                        {cat.label}
                      </span>
                      <span className="tabular-nums text-[#78716C]">{count}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 border-t border-[#F1EFEA] px-1.5 pt-2.5 text-[11.5px] leading-relaxed text-[#78716C]">
                勾选“已完成”仅保存在你当前设备本地，不会影响其他同学查看。
              </p>
            </div>
          </aside>

          {/* Right Column: Controls + Grouped Agenda List */}
          <section className="w-full min-w-0 flex-1 space-y-4">
            {/* First-time demo hint (Admin only) */}
            {!isSharedView && showDemoBanner && activeBundle.events.length > 0 && (
              <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E7E5E0] bg-white px-4 py-3 text-xs text-[#57534E] sm:flex-row sm:items-center sm:justify-between">
                <span>
                  当前展示 3 条示例事务供预览。你可以直接粘贴老师通知体验自动拆解，或一键清空示例。
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImporterOpen(true)}
                    className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 font-medium text-[#1D4ED8] hover:bg-[#DBEAFE]"
                  >
                    去导入通知
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAllEvents}
                    className="rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1 font-medium text-[#57534E] hover:bg-[#F5F4F0]"
                  >
                    清空示例
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dismissDemoBanner();
                      setShowDemoBanner(false);
                    }}
                    aria-label="关闭提示"
                    className="rounded-md p-1 text-[#78716C] hover:bg-[#F1EFEA]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Status Tabs + Search Bar */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex w-full rounded-xl bg-[#ECEAE4] p-1 sm:w-auto">
                {[
                  { id: 'todo' as const, label: '待办', count: todoCount },
                  { id: 'all' as const, label: '全部', count: totalCount },
                  { id: 'done' as const, label: '已完成', count: doneCount },
                ].map((tab) => {
                  const active = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={[
                        'flex-1 rounded-lg px-3 py-1.5 text-xs font-medium tabular-nums transition-all sm:flex-initial',
                        active
                          ? 'bg-white text-[#1C1917] shadow-2xs'
                          : 'text-[#57534E] hover:text-[#1C1917]',
                      ].join(' ')}
                    >
                      {tab.label}
                      <span className={active ? 'ml-1 text-[#78716C]' : 'ml-1 opacity-70'}>
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative flex-1 sm:max-w-[260px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#78716C]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索事务、课程或途径..."
                  className="w-full rounded-xl border border-[#E7E5E0] bg-white py-1.5 pr-8 pl-8 text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2563EB] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="清除搜索"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-0.5 text-[#78716C] hover:bg-[#F1EFEA]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Mobile horizontal category pills */}
            <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={[
                  'shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  categoryFilter === 'all'
                    ? 'border-[#1C1917] bg-[#1C1917] text-white'
                    : 'border-[#E7E5E0] bg-white text-[#57534E]',
                ].join(' ')}
              >
                全部分类
              </button>
              {CATEGORY_LIST.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                    className={[
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-[#1C1917] bg-[#1C1917] text-white'
                        : 'border-[#E7E5E0] bg-white text-[#57534E]',
                    ].join(' ')}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: active ? '#FFFFFF' : cat.dotColor }}
                    />
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Active date filter pill */}
            {selectedDate && (
              <div className="flex items-center justify-between rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2 text-xs text-[#1D4ED8]">
                <span className="font-medium tabular-nums">
                  正在查看 {formatReadableDate(selectedDate)} 的截止事务
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                >
                  清除日期筛选
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Grouped Agenda List */}
            {groupedEvents.length > 0 ? (
              <div className="space-y-5">
                {groupedEvents.map((group) => (
                  <div key={group.id}>
                    <div className="mb-2 flex items-center justify-between px-1">
                      <h2
                        className={[
                          'text-xs font-semibold tracking-wide',
                          group.tone === 'danger'
                            ? 'text-[#DC2626]'
                            : group.tone === 'warn'
                              ? 'text-[#B45309]'
                              : 'text-[#57534E]',
                        ].join(' ')}
                      >
                        {group.label}
                        <span className="ml-1.5 font-normal text-[#78716C] tabular-nums">
                          {group.items.length}
                        </span>
                      </h2>
                    </div>

                    <div className="space-y-2.5">
                      {group.items.map((ev) => (
                        <EventRow
                          key={ev.id}
                          event={ev}
                          isDone={doneIds.has(ev.id)}
                          onToggleDone={handleToggleDone}
                          onSelect={(clicked) => setDetailState({ event: clicked, mode: 'view' })}
                          onCopy={handleCopy}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* Helpful Empty States */
              <div className="rounded-2xl border border-dashed border-[#D6D3CD] bg-white px-6 py-12 text-center">
                {activeBundle.events.length === 0 ? (
                  <div className="mx-auto max-w-sm">
                    <h3 className="text-base font-semibold text-[#1C1917]">日历里还没有事务</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#78716C]">
                      {isSharedView
                        ? '发布者暂未添加待办事务，请等待群里最新日历更新。'
                        : '把微信或 QQ 群里老师发的通知直接复制进来，网页会自动拆解出截止时间、提交途径链接和文件命名格式。'}
                    </p>
                    {!isSharedView && (
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setImporterOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                        >
                          <ClipboardPlus className="h-4 w-4" />
                          粘贴第一条通知
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailState({ event: null, mode: 'create' })}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-4 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                        >
                          <Plus className="h-4 w-4" />
                          手动添加
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mx-auto max-w-xs">
                    <h3 className="text-sm font-semibold text-[#1C1917]">当前条件下暂无事务</h3>
                    <p className="mt-1 text-xs text-[#78716C]">
                      {statusFilter === 'todo' && todoCount === 0 && totalCount > 0
                        ? '太棒了，当前列表中的所有事务你都已经标记完成。'
                        : '试试清除日期筛选、切换分类或修改搜索关键词。'}
                    </p>
                    {(hasActiveFilters || statusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(null);
                          setCategoryFilter('all');
                          setSearchQuery('');
                          if (statusFilter === 'todo' && todoCount === 0) {
                            setStatusFilter('all');
                          }
                        }}
                        className="mt-4 rounded-xl border border-[#E7E5E0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                      >
                        显示全部事务
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Mobile quiet footer note in shared view */}
            {isSharedView && sharedBundle && !previewStudentMode && (
              <div className="pt-4 text-center text-xs text-[#78716C] sm:hidden">
                <p>勾选完成进度仅保存在你的手机本地</p>
                <button
                  type="button"
                  onClick={handleCloneSharedToLocal}
                  className="mt-1.5 font-medium text-[#2563EB] underline underline-offset-2"
                >
                  复制到本地管理端自行编辑
                </button>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Modals / Slide-over Sheets */}
      {detailState && (
        <EventDetailSheet
          event={detailState.event}
          mode={detailState.mode}
          isAdmin={!isSharedView}
          isDone={detailState.event ? doneIds.has(detailState.event.id) : false}
          onClose={() => setDetailState(null)}
          onToggleDone={handleToggleDone}
          onSave={handleSaveSingleEvent}
          onDelete={handleDeleteEvent}
          onCopy={handleCopy}
        />
      )}

      {importerOpen && !isSharedView && (
        <NoticeImporterSheet
          llmConfig={llmConfig}
          onClose={() => setImporterOpen(false)}
          onOpenSettings={() => {
            setImporterOpen(false);
            setSettingsOpen(true);
          }}
          onCommitEvents={handleCommitImportedEvents}
        />
      )}

      {shareOpen && !isSharedView && (
        <ShareSheet
          bundle={adminBundle}
          onClose={() => setShareOpen(false)}
          onPreviewStudentView={() => {
            setShareOpen(false);
            setPreviewStudentMode(true);
          }}
          onCopy={handleCopy}
        />
      )}

      {settingsOpen && !isSharedView && (
        <SettingsSheet
          meta={adminBundle.meta}
          bundle={adminBundle}
          llmConfig={llmConfig}
          onClose={() => setSettingsOpen(false)}
          onSaveMeta={handleSaveMeta}
          onSaveLlmConfig={handleSaveLlmConfig}
          onImportBundle={handleImportBundle}
          onClearAllEvents={handleClearAllEvents}
        />
      )}

      {/* Floating Toast */}
      <div
        role="status"
        aria-live="polite"
        className={[
          'pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-[#1C1917] px-4 py-2 text-xs font-medium text-white shadow-lg transition-all duration-200',
          toastMsg ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
        ].join(' ')}
      >
        {toastMsg ?? ''}
      </div>
    </div>
  );
}
