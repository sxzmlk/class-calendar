import {
  AlertTriangle,
  CalendarPlus,
  ClipboardPlus,
  Database,
  Eye,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Share2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackendApiError,
  adminCheckSession,
  adminClearEvents,
  adminDeleteEvent,
  adminLogout,
  adminReplaceAll,
  adminUpdateMeta,
  adminUpsertEvents,
  fetchCloudCalendar,
} from './api/supabaseClient';
import { AdminAuthGate } from './components/AdminAuthGate';
import { EventDetailSheet } from './components/EventDetailSheet';
import { EventRow } from './components/EventRow';
import { MonthCalendar } from './components/MonthCalendar';
import { NoticeImporterSheet } from './components/NoticeImporterSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { ShareSheet } from './components/ShareSheet';
import {
  type BackendConfig,
  clearAdminSessionToken,
  clearLocalBackendOverride,
  loadAdminSessionToken,
  resolveBackendConfig,
  saveAdminSessionToken,
} from './config/backend';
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
type AppRoute = 'student' | 'admin' | 'shared-hash';

interface EventGroup {
  id: string;
  label: string;
  tone?: 'danger' | 'warn' | 'muted';
  items: CalendarEvent[];
}

function parseRouteFromHash(hash: string): { route: AppRoute; shareToken: string | null } {
  const clean = hash.trim();
  if (/^#\/?admin(?:\/|$|\?)/i.test(clean)) {
    return { route: 'admin', shareToken: null };
  }
  const shareToken = extractShareTokenFromHash(clean);
  if (shareToken) {
    return { route: 'shared-hash', shareToken };
  }
  return { route: 'student', shareToken: null };
}

export default function App() {
  const initialRouteInfo = useMemo(
    () => parseRouteFromHash(typeof window !== 'undefined' ? window.location.hash : ''),
    []
  );

  const [route, setRoute] = useState<AppRoute>(initialRouteInfo.route);
  const [hashSharedBundle, setHashSharedBundle] = useState<CalendarBundle | null>(() =>
    initialRouteInfo.shareToken ? decodeShareBundle(initialRouteInfo.shareToken) : null
  );
  const [shareLinkBroken, setShareLinkBroken] = useState<boolean>(
    Boolean(initialRouteInfo.shareToken && !decodeShareBundle(initialRouteInfo.shareToken))
  );

  // Local workspace fallback (used before connecting Supabase or as offline cache)
  const [localInitial] = useState(() => loadAdminBundle());
  const [localBundle, setLocalBundle] = useState<CalendarBundle>(localInitial.bundle);
  const [showDemoBanner, setShowDemoBanner] = useState<boolean>(localInitial.isFirstDemo);

  // Cloud backend state
  const [backendConfig, setBackendConfig] = useState<BackendConfig>({
    supabaseUrl: '',
    supabaseAnonKey: '',
    source: 'none',
  });
  const [backendBootstrapped, setBackendBootstrapped] = useState(false);
  const [cloudBundle, setCloudBundle] = useState<CalendarBundle | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSaving, setCloudSaving] = useState(false);

  // Admin authentication & local preview toggle
  const [adminToken, setAdminToken] = useState<string | null>(() => loadAdminSessionToken());
  const [sessionChecked, setSessionChecked] = useState(false);
  const [adminLocalPreview, setAdminLocalPreview] = useState(false);

  // Personal student progress & local LLM settings
  const [doneIds, setDoneIds] = useState<Set<string>>(() => loadDoneIds());
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(() => loadLlmConfig());

  // Calendar navigation & filters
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

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const lastRefreshRef = useRef<number>(0);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const navigateHash = useCallback((targetHash: string) => {
    if (typeof window === 'undefined') return;
    if (targetHash === '' || targetHash === '#/') {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
      setRoute('student');
      setHashSharedBundle(null);
      setShareLinkBroken(false);
      return;
    }
    window.location.hash = targetHash;
  }, []);

  // Listen to browser hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const info = parseRouteFromHash(window.location.hash);
      setRoute(info.route);
      if (info.route === 'shared-hash' && info.shareToken) {
        const decoded = decodeShareBundle(info.shareToken);
        setHashSharedBundle(decoded);
        setShareLinkBroken(!decoded);
      } else {
        setHashSharedBundle(null);
        setShareLinkBroken(false);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshCloudData = useCallback(
    async (cfg: BackendConfig, silent = false) => {
      if (cfg.source === 'none') return;
      if (!silent) setCloudLoading(true);
      setCloudError(null);
      try {
        const remote = await fetchCloudCalendar(cfg);
        setCloudBundle(remote);
        lastRefreshRef.current = Date.now();
      } catch (err) {
        setCloudError(err instanceof Error ? err.message : '拉取云端日程失败');
      } finally {
        if (!silent) setCloudLoading(false);
      }
    },
    []
  );

  // Bootstrap backend config & optional static fallback
  useEffect(() => {
    let active = true;
    void resolveBackendConfig().then(async (cfg) => {
      if (!active) return;
      setBackendConfig(cfg);
      setBackendBootstrapped(true);

      if (cfg.source !== 'none') {
        await refreshCloudData(cfg, false);
        if (!active) return;
        const savedToken = loadAdminSessionToken();
        if (savedToken) {
          const valid = await adminCheckSession(cfg, savedToken);
          if (!active) return;
          if (!valid) {
            clearAdminSessionToken();
            setAdminToken(null);
          }
        }
        setSessionChecked(true);
      } else {
        setSessionChecked(true);
        const staticHosted = await tryFetchStaticHostedBundle();
        if (active && staticHosted) {
          setCloudBundle(staticHosted);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [refreshCloudData]);

  // Auto-refresh student view when returning to the WeChat/browser tab (throttled 15s)
  useEffect(() => {
    if (backendConfig.source === 'none') return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefreshRef.current > 15_000) {
        void refreshCloudData(backendConfig, true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [backendConfig, refreshCloudData]);

  const isCloudConnected = backendConfig.source !== 'none';
  const isAdminAuthenticated = isCloudConnected ? Boolean(adminToken) : adminLocalPreview;
  const isAdminMode = route === 'admin' && isAdminAuthenticated;

  const activeBundle: CalendarBundle = useMemo(() => {
    if (route === 'shared-hash' && hashSharedBundle) {
      return hashSharedBundle;
    }
    if (isCloudConnected) {
      return cloudBundle ?? { version: 1, meta: { title: '班级事务日历', subtitle: '', updatedAt: Date.now() }, events: [] };
    }
    if (cloudBundle && route === 'student') {
      return cloudBundle;
    }
    return localBundle;
  }, [route, hashSharedBundle, isCloudConnected, cloudBundle, localBundle]);

  useEffect(() => {
    document.title = isAdminMode
      ? `管理后台 · ${activeBundle.meta.title}`
      : activeBundle.meta.title || '班级事务日历';
  }, [activeBundle.meta.title, isAdminMode]);

  const persistLocalBundle = useCallback((next: CalendarBundle) => {
    setLocalBundle(next);
    saveAdminBundle(next);
  }, []);

  const handleCloudMutationError = useCallback(
    (err: unknown) => {
      if (err instanceof BackendApiError && err.unauthorized) {
        clearAdminSessionToken();
        setAdminToken(null);
        showToast('管理员会话已过期，请重新登录');
        return;
      }
      showToast(err instanceof Error ? err.message : '云端保存失败，请重试');
    },
    [showToast]
  );

  const handleCopy = useCallback(
    (text: string, label: string) => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => showToast(`已复制${label}`))
          .catch(() => showToast(`复制失败，请手动长按复制${label}`));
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

  const handleToggleDone = useCallback((id: string) => {
    setDoneIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveDoneIds(next);
      return next;
    });
  }, []);

  // Admin mutations (automatically route to Supabase cloud OR local fallback)
  const handleCommitImportedEvents = useCallback(
    async (newEvents: CalendarEvent[]) => {
      if (isCloudConnected && adminToken) {
        setCloudSaving(true);
        try {
          const updatedAt = await adminUpsertEvents(backendConfig, adminToken, newEvents);
          setCloudBundle((prev) => ({
            version: 1,
            meta: {
              title: prev?.meta.title || '班级事务日历',
              subtitle: prev?.meta.subtitle || '',
              updatedAt,
            },
            events: [...newEvents, ...(prev?.events ?? [])],
          }));
          setImporterOpen(false);
          setSelectedDate(null);
          setStatusFilter('todo');
          showToast(`已发布 ${newEvents.length} 项事务，同学端刷新即可看到`);
        } catch (err) {
          handleCloudMutationError(err);
        } finally {
          setCloudSaving(false);
        }
        return;
      }

      const nextBundle: CalendarBundle = {
        ...localBundle,
        meta: { ...localBundle.meta, updatedAt: Date.now() },
        events: [...newEvents, ...localBundle.events],
      };
      persistLocalBundle(nextBundle);
      if (showDemoBanner) {
        dismissDemoBanner();
        setShowDemoBanner(false);
      }
      setImporterOpen(false);
      setSelectedDate(null);
      setStatusFilter('todo');
      showToast(`已添加 ${newEvents.length} 项事务到本地日历`);
    },
    [
      isCloudConnected,
      adminToken,
      backendConfig,
      localBundle,
      persistLocalBundle,
      showDemoBanner,
      showToast,
      handleCloudMutationError,
    ]
  );

  const handleSaveSingleEvent = useCallback(
    async (saved: CalendarEvent, isNew: boolean) => {
      if (isCloudConnected && adminToken) {
        setCloudSaving(true);
        try {
          const updatedAt = await adminUpsertEvents(backendConfig, adminToken, [saved]);
          setCloudBundle((prev) => {
            const currentEvents = prev?.events ?? [];
            const nextEvents = isNew
              ? [saved, ...currentEvents]
              : currentEvents.map((ev) => (ev.id === saved.id ? saved : ev));
            return {
              version: 1,
              meta: {
                title: prev?.meta.title || '班级事务日历',
                subtitle: prev?.meta.subtitle || '',
                updatedAt,
              },
              events: nextEvents,
            };
          });
          setDetailState(null);
          showToast(isNew ? '已发布新事务到云端' : '修改已同步到云端');
        } catch (err) {
          handleCloudMutationError(err);
        } finally {
          setCloudSaving(false);
        }
        return;
      }

      const nextEvents = isNew
        ? [saved, ...localBundle.events]
        : localBundle.events.map((ev) => (ev.id === saved.id ? saved : ev));
      persistLocalBundle({
        ...localBundle,
        meta: { ...localBundle.meta, updatedAt: Date.now() },
        events: nextEvents,
      });
      if (showDemoBanner) {
        dismissDemoBanner();
        setShowDemoBanner(false);
      }
      setDetailState(null);
      showToast(isNew ? '已添加新事务' : '已保存修改');
    },
    [
      isCloudConnected,
      adminToken,
      backendConfig,
      localBundle,
      persistLocalBundle,
      showDemoBanner,
      showToast,
      handleCloudMutationError,
    ]
  );

  const handleDeleteEvent = useCallback(
    async (id: string) => {
      if (isCloudConnected && adminToken) {
        setCloudSaving(true);
        try {
          const updatedAt = await adminDeleteEvent(backendConfig, adminToken, id);
          setCloudBundle((prev) =>
            prev
              ? {
                  ...prev,
                  meta: { ...prev.meta, updatedAt },
                  events: prev.events.filter((ev) => ev.id !== id),
                }
              : prev
          );
          setDetailState(null);
          showToast('已从云端删除该事务');
        } catch (err) {
          handleCloudMutationError(err);
        } finally {
          setCloudSaving(false);
        }
        return;
      }

      persistLocalBundle({
        ...localBundle,
        meta: { ...localBundle.meta, updatedAt: Date.now() },
        events: localBundle.events.filter((ev) => ev.id !== id),
      });
      setDetailState(null);
      showToast('已删除该事务');
    },
    [
      isCloudConnected,
      adminToken,
      backendConfig,
      localBundle,
      persistLocalBundle,
      showToast,
      handleCloudMutationError,
    ]
  );

  const handleSaveMeta = useCallback(
    async (nextMeta: CalendarMeta) => {
      if (isCloudConnected && adminToken) {
        setCloudSaving(true);
        try {
          const updatedAt = await adminUpdateMeta(backendConfig, adminToken, nextMeta);
          setCloudBundle((prev) => ({
            version: 1,
            meta: { ...nextMeta, updatedAt },
            events: prev?.events ?? [],
          }));
          showToast('日历信息已同步到云端');
        } catch (err) {
          handleCloudMutationError(err);
        } finally {
          setCloudSaving(false);
        }
        return;
      }
      persistLocalBundle({ ...localBundle, meta: nextMeta });
      showToast('日历设置已保存');
    },
    [
      isCloudConnected,
      adminToken,
      backendConfig,
      localBundle,
      persistLocalBundle,
      showToast,
      handleCloudMutationError,
    ]
  );

  const handleImportBundle = useCallback(
    async (imported: CalendarBundle) => {
      if (isCloudConnected && adminToken) {
        setCloudSaving(true);
        try {
          const updatedAt = await adminReplaceAll(backendConfig, adminToken, imported);
          setCloudBundle({
            ...imported,
            meta: { ...imported.meta, updatedAt },
          });
          setSelectedDate(null);
          showToast(`已导入并同步 ${imported.events.length} 项事务到云端`);
        } catch (err) {
          handleCloudMutationError(err);
        } finally {
          setCloudSaving(false);
        }
        return;
      }

      persistLocalBundle({
        ...imported,
        meta: { ...imported.meta, updatedAt: Date.now() },
      });
      dismissDemoBanner();
      setShowDemoBanner(false);
      setSelectedDate(null);
      showToast(`已导入 ${imported.events.length} 项事务`);
    },
    [
      isCloudConnected,
      adminToken,
      backendConfig,
      persistLocalBundle,
      showToast,
      handleCloudMutationError,
    ]
  );

  const handleClearAllEvents = useCallback(async () => {
    if (isCloudConnected && adminToken) {
      setCloudSaving(true);
      try {
        const updatedAt = await adminClearEvents(backendConfig, adminToken);
        setCloudBundle((prev) =>
          prev ? { ...prev, meta: { ...prev.meta, updatedAt }, events: [] } : prev
        );
        setSelectedDate(null);
        showToast('已清空云端全部事务');
      } catch (err) {
        handleCloudMutationError(err);
      } finally {
        setCloudSaving(false);
      }
      return;
    }

    persistLocalBundle({
      ...localBundle,
      meta: { ...localBundle.meta, updatedAt: Date.now() },
      events: [],
    });
    dismissDemoBanner();
    setShowDemoBanner(false);
    setSelectedDate(null);
    showToast('已清空全部事务');
  }, [
    isCloudConnected,
    adminToken,
    backendConfig,
    localBundle,
    persistLocalBundle,
    showToast,
    handleCloudMutationError,
  ]);

  const handleSaveLlmConfig = useCallback((nextConfig: LlmConfig) => {
    setLlmConfig(nextConfig);
    saveLlmConfig(nextConfig);
  }, []);

  const handleAdminLogout = useCallback(async () => {
    if (isCloudConnected && adminToken) {
      await adminLogout(backendConfig, adminToken);
    }
    clearAdminSessionToken();
    setAdminToken(null);
    setAdminLocalPreview(false);
    showToast('已退出管理员登录');
  }, [isCloudConnected, adminToken, backendConfig, showToast]);

  const handleExportAllIcs = useCallback(() => {
    const ics = buildIcsContent(activeBundle.events, activeBundle.meta.title);
    const filename = `${(activeBundle.meta.title || '班级事务日历').replace(/[\\/:*?"<>|]/g, '_')}_${formatLocalDate(new Date())}.ics`;
    triggerFileDownload(ics, filename, 'text/calendar;charset=utf-8');
    showToast('已导出手机日历 (.ics)');
  }, [activeBundle, showToast]);

  // Filtering & Grouping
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

  // Render Admin Auth Gate when visiting #/admin without valid session
  if (route === 'admin' && !isAdminAuthenticated) {
    if (!backendBootstrapped || !sessionChecked) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[#F7F6F3] px-4">
          <div className="w-full max-w-[400px] space-y-3 rounded-2xl border border-[#E7E5E0] bg-white p-6">
            <div className="h-5 w-32 animate-pulse rounded bg-[#ECEAE4]" />
            <div className="h-10 animate-pulse rounded-xl bg-[#F3F2EE]" />
            <div className="h-10 animate-pulse rounded-xl bg-[#F3F2EE]" />
          </div>
        </div>
      );
    }

    return (
      <>
        <AdminAuthGate
          backendConfig={backendConfig}
          calendarTitle={activeBundle.meta.title}
          onLoginSuccess={(token) => {
            saveAdminSessionToken(token);
            setAdminToken(token);
            void refreshCloudData(backendConfig, true);
            showToast('登录成功，欢迎进入管理后台');
          }}
          onBackendConfigured={(nextCfg) => {
            setBackendConfig(nextCfg);
            void refreshCloudData(nextCfg, false);
          }}
          onEnterLocalPreview={() => {
            setAdminLocalPreview(true);
            showToast('已进入本地离线试用模式');
          }}
          onBackToStudent={() => navigateHash('#/')}
          onCopy={handleCopy}
        />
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
      </>
    );
  }

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#F7F6F3] text-[#1C1917]">
      {/* Admin status bar (only visible in authenticated Admin Mode) */}
      {isAdminMode && (
        <div className="bg-[#1C1917] px-4 py-2 text-xs text-white">
          <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${isCloudConnected ? 'bg-[#4ADE80]' : 'bg-[#FBBF24]'}`}
              />
              <span className="font-medium">
                {isCloudConnected
                  ? cloudSaving
                    ? '管理员后台 · 正在同步到云端...'
                    : '管理员后台 · 云端实时同步中'
                  : '管理员后台 · 本地预览模式（未接云端）'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {!isCloudConnected && (
                <button
                  type="button"
                  onClick={() => setAdminLocalPreview(false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1 font-medium text-white hover:bg-[#1D4ED8]"
                >
                  <Database className="h-3 w-3" />
                  接入 Supabase 云端
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateHash('#/')}
                className="inline-flex items-center gap-1 rounded-lg bg-white/12 px-2.5 py-1 font-medium text-white hover:bg-white/22"
              >
                <Eye className="h-3 w-3" />
                查看同学端
              </button>
              <button
                type="button"
                onClick={() => void handleAdminLogout()}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-white/75 hover:bg-white/12 hover:text-white"
              >
                <LogOut className="h-3 w-3" />
                退出
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Broken offline share link banner */}
      {shareLinkBroken && (
        <div className="border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
          <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              该分享链接不完整或已被截断，无法读取内容。
            </span>
            <button
              type="button"
              onClick={() => navigateHash('#/')}
              className="shrink-0 font-medium underline"
            >
              返回首页
            </button>
          </div>
        </div>
      )}

      {/* Cloud fetch error banner */}
      {cloudError && isCloudConnected && (
        <div className="border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
          <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {cloudError}
            </span>
            <button
              type="button"
              onClick={() => void refreshCloudData(backendConfig, false)}
              className="shrink-0 rounded-lg bg-white px-2.5 py-1 font-medium text-[#991B1B] shadow-2xs hover:bg-[#FEE2E2]"
            >
              重试拉取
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
              {!isAdminMode && isCloudConnected && (
                <span className="hidden shrink-0 items-center gap-1 rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-medium text-[#15803D] sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
                  实时同步
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-[#78716C] tabular-nums">
              {activeBundle.meta.subtitle ? `${activeBundle.meta.subtitle} · ` : ''}
              更新于 {formatUpdatedTime(activeBundle.meta.updatedAt)}
            </p>
          </div>

          {/* Right Action Controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isAdminMode ? (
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
                  aria-label="后台与解析设置"
                  title="后台与解析设置"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E7E5E0] bg-white text-[#57534E] transition-colors hover:bg-[#F5F4F0] hover:text-[#1C1917] sm:h-9 sm:w-9"
                >
                  <Settings2 className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                {isCloudConnected && (
                  <button
                    type="button"
                    onClick={() => void refreshCloudData(backendConfig, false)}
                    aria-label="刷新最新日程"
                    title="刷新最新日程"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E7E5E0] bg-white text-[#57534E] transition-colors hover:bg-[#F5F4F0] hover:text-[#1C1917] sm:h-9 sm:w-9"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${cloudLoading ? 'animate-spin' : ''}`} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportAllIcs}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#292524] sm:px-3.5 sm:py-2 sm:text-sm"
                >
                  <CalendarPlus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  <span>导入手机日历</span>
                </button>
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
            {/* Local preview demo hint (only in Admin local preview mode) */}
            {isAdminMode && !isCloudConnected && showDemoBanner && activeBundle.events.length > 0 && (
              <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E7E5E0] bg-white px-4 py-3 text-xs text-[#57534E] sm:flex-row sm:items-center sm:justify-between">
                <span>
                  当前展示 3 条本地示例事务。连接 Supabase 后，你在此发布的通知将实时同步给所有同学。
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAdminLocalPreview(false)}
                    className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 font-medium text-[#1D4ED8] hover:bg-[#DBEAFE]"
                  >
                    接入云端
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearAllEvents()}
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

            {/* Skeleton loading state during initial cloud fetch */}
            {cloudLoading && isCloudConnected && !cloudBundle ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-[#E7E5E0] bg-white p-4 space-y-2.5"
                  >
                    <div className="h-4 w-28 animate-pulse rounded bg-[#ECEAE4]" />
                    <div className="h-5 w-3/4 animate-pulse rounded bg-[#F2F0EB]" />
                    <div className="h-7 w-32 animate-pulse rounded-lg bg-[#F5F4F0]" />
                  </div>
                ))}
              </div>
            ) : groupedEvents.length > 0 ? (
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
                      {isAdminMode
                        ? '把微信或 QQ 群里老师发的通知直接复制进来，自动拆解出截止日期、提交途径链接和文件命名格式。'
                        : '班委暂未发布新的待办事务，有新通知时此处会自动更新。'}
                    </p>
                    {isAdminMode && (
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

            {/* Quiet footer on Student View with discreet Admin Entry */}
            {!isAdminMode && (
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEAE4] pt-4 text-xs text-[#78716C]">
                <span>勾选“已完成”仅保存在当前设备本地，不影响他人</span>
                <button
                  type="button"
                  onClick={() => navigateHash('#/admin')}
                  className="inline-flex items-center gap-1 font-medium text-[#78716C] transition-colors hover:text-[#1C1917]"
                >
                  <Lock className="h-3 w-3" />
                  管理员入口
                </button>
              </footer>
            )}
          </section>
        </div>
      </main>

      {/* Modals / Slide-over Sheets */}
      {detailState && (
        <EventDetailSheet
          event={detailState.event}
          mode={detailState.mode}
          isAdmin={isAdminMode}
          isDone={detailState.event ? doneIds.has(detailState.event.id) : false}
          onClose={() => setDetailState(null)}
          onToggleDone={handleToggleDone}
          onSave={(saved, isNew) => void handleSaveSingleEvent(saved, isNew)}
          onDelete={(id) => void handleDeleteEvent(id)}
          onCopy={handleCopy}
        />
      )}

      {importerOpen && isAdminMode && (
        <NoticeImporterSheet
          llmConfig={llmConfig}
          onClose={() => setImporterOpen(false)}
          onOpenSettings={() => {
            setImporterOpen(false);
            setSettingsOpen(true);
          }}
          onCommitEvents={(items) => void handleCommitImportedEvents(items)}
        />
      )}

      {shareOpen && isAdminMode && (
        <ShareSheet
          bundle={activeBundle}
          backendConfig={backendConfig}
          onClose={() => setShareOpen(false)}
          onPreviewStudentView={() => {
            setShareOpen(false);
            navigateHash('#/');
          }}
          onCopy={handleCopy}
        />
      )}

      {settingsOpen && isAdminMode && (
        <SettingsSheet
          meta={activeBundle.meta}
          bundle={activeBundle}
          llmConfig={llmConfig}
          backendConfig={backendConfig}
          adminToken={adminToken}
          onClose={() => setSettingsOpen(false)}
          onSaveMeta={handleSaveMeta}
          onSaveLlmConfig={handleSaveLlmConfig}
          onImportBundle={handleImportBundle}
          onClearAllEvents={handleClearAllEvents}
          onOpenCloudSetup={() => setAdminLocalPreview(false)}
          onDisconnectLocalCloud={() => {
            clearLocalBackendOverride();
            clearAdminSessionToken();
            setAdminToken(null);
            setCloudBundle(null);
            setBackendConfig({ supabaseUrl: '', supabaseAnonKey: '', source: 'none' });
            showToast('已断开本机测试云端配置');
          }}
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
