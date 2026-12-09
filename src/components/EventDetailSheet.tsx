import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CATEGORY_LIST,
  CATEGORY_MAP,
  type CalendarEvent,
  type EventCategory,
  type EventPriority,
  generateShortId,
} from '../types/event';
import { formatLocalDate, formatReadableDate, getDeadlineStatus } from '../utils/dateUtils';
import { buildIcsContent, triggerFileDownload } from '../utils/icsExport';

interface EventDetailSheetProps {
  event: CalendarEvent | null;
  mode: 'view' | 'edit' | 'create';
  isAdmin: boolean;
  isDone: boolean;
  onClose: () => void;
  onToggleDone: (id: string) => void;
  onSave: (event: CalendarEvent, isNew: boolean) => void;
  onDelete: (id: string) => void;
  onCopy: (text: string, label: string) => void;
}

function createEmptyDraft(): CalendarEvent {
  const now = Date.now();
  return {
    id: generateShortId(),
    title: '',
    course: '',
    category: 'homework',
    deadlineDate: formatLocalDate(new Date()),
    deadlineTime: '23:59',
    submission: {
      channel: '学习通',
      url: '',
      target: '',
    },
    namingFormat: '',
    requirements: [],
    priority: 'normal',
    rawNotice: '',
    createdAt: now,
    updatedAt: now,
  };
}

export function EventDetailSheet({
  event,
  mode: initialMode,
  isAdmin,
  isDone,
  onClose,
  onToggleDone,
  onSave,
  onDelete,
  onCopy,
}: EventDetailSheetProps) {
  const [mode, setMode] = useState<'view' | 'edit' | 'create'>(initialMode);
  const [draft, setDraft] = useState<CalendarEvent>(() => event ?? createEmptyDraft());
  const [reqText, setReqText] = useState<string>(() => (event?.requirements ?? []).join('\n'));
  const [showRaw, setShowRaw] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    const next = event ?? createEmptyDraft();
    setDraft(next);
    setReqText(next.requirements.join('\n'));
    setShowRaw(false);
    setConfirmDelete(false);
    setFormError(null);
  }, [event, initialMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleExportSingleIcs = () => {
    if (!event) return;
    const ics = buildIcsContent([event], event.title);
    triggerFileDownload(ics, `${event.title.replace(/[\\/:*?"<>|]/g, '_')}.ics`, 'text/calendar;charset=utf-8');
  };

  const handleCopySingleSummary = () => {
    if (!event) return;
    const lines = [
      `${event.course ? `[${event.course}] ` : ''}${event.title}`,
      `截止：${event.deadlineDate ? formatReadableDate(event.deadlineDate) : '待定'}${event.deadlineTime ? ` ${event.deadlineTime}` : ''}`,
      `途径：${event.submission.channel}${event.submission.target ? `（${event.submission.target}）` : ''}`,
    ];
    if (event.submission.url) lines.push(`链接：${event.submission.url}`);
    if (event.namingFormat) lines.push(`命名格式：${event.namingFormat}`);
    if (event.requirements.length > 0) {
      lines.push(`要求：${event.requirements.join('；')}`);
    }
    onCopy(lines.join('\n'), '事务提醒');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      setFormError('请填写事务名称');
      return;
    }
    let cleanUrl = draft.submission.url?.trim() || undefined;
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = `https://${cleanUrl}`;
    }

    const updated: CalendarEvent = {
      ...draft,
      title: draft.title.trim(),
      course: draft.course?.trim() || undefined,
      deadlineDate: draft.deadlineDate.trim(),
      deadlineTime: draft.deadlineTime?.trim() || undefined,
      startTime: draft.startTime?.trim() || undefined,
      submission: {
        channel: draft.submission.channel.trim() || '见通知原文',
        url: cleanUrl,
        target: draft.submission.target?.trim() || undefined,
      },
      namingFormat: draft.namingFormat?.trim() || undefined,
      requirements: reqText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      rawNotice: draft.rawNotice?.trim() || undefined,
      updatedAt: Date.now(),
    };

    onSave(updated, mode === 'create');
  };

  const activeEvent = event ?? draft;
  const cat = CATEGORY_MAP[activeEvent.category];
  const status = getDeadlineStatus(activeEvent);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/35 md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'view' ? activeEvent.title : mode === 'create' ? '新建事务' : '编辑事务'}
      onClick={onClose}
    >
      <div
        className="animate-sheet-responsive flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl md:h-full md:max-h-none md:max-w-[500px] md:rounded-none md:rounded-l-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#ECEAE4] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2">
            {mode === 'view' ? (
              <>
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium"
                  style={{ backgroundColor: cat.badgeBg, color: cat.badgeText }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cat.dotColor }} />
                  {cat.label}
                </span>
                {activeEvent.course && (
                  <span className="truncate rounded-md bg-[#F2F0EB] px-2 py-0.5 text-xs font-medium text-[#57534E]">
                    {activeEvent.course}
                  </span>
                )}
              </>
            ) : (
              <h2 className="text-base font-semibold text-[#1C1917]">
                {mode === 'create' ? '手动添加事务' : '编辑事务详情'}
              </h2>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-[#F1EFEA] hover:text-[#1C1917]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Body */}
        {mode === 'view' && event ? (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <h2 className="text-[19px] leading-snug font-semibold tracking-[-0.015em] text-[#1C1917]">
                {event.title}
              </h2>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[#57534E] tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1917]">
                  <Clock className="h-4 w-4 text-[#78716C]" />
                  {event.deadlineDate ? formatReadableDate(event.deadlineDate) : '待补充截止日期'}
                  {event.startTime &&
                  event.deadlineTime &&
                  (!event.startDate || event.startDate === event.deadlineDate) &&
                  event.startTime !== event.deadlineTime
                    ? ` ${event.startTime}–${event.deadlineTime}`
                    : event.deadlineTime
                      ? ` ${event.deadlineTime}`
                      : ''}
                </span>
                <span
                  className={[
                    'rounded-full px-2.5 py-0.5 text-xs font-medium',
                    isDone
                      ? 'bg-[#F0FDF4] text-[#15803D]'
                      : status.tone === 'overdue' || status.tone === 'today'
                        ? 'bg-[#FEF2F2] text-[#DC2626]'
                        : status.tone === 'soon'
                          ? 'bg-[#FFFBEB] text-[#B45309]'
                          : 'bg-[#F2F0EB] text-[#57534E]',
                  ].join(' ')}
                >
                  {isDone ? '我已完成' : status.label}
                </span>
              </div>

              {/* Structured Details List */}
              <dl className="mt-5 divide-y divide-[#F1EFEA] border-y border-[#ECEAE4] text-sm">
                <div className="flex items-start justify-between gap-4 py-3">
                  <dt className="shrink-0 text-[#78716C]">提交途径</dt>
                  <dd className="text-right font-medium text-[#1C1917]">{event.submission.channel}</dd>
                </div>

                {event.submission.url && (
                  <div className="flex flex-col gap-2 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#78716C]">提交链接</dt>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onCopy(event.submission.url!, '提交链接')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] px-2 py-1 text-xs font-medium text-[#57534E] hover:bg-[#F5F4F0]"
                        >
                          <Copy className="h-3 w-3" />
                          复制链接
                        </button>
                        <a
                          href={event.submission.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                        >
                          立即前往
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                    <dd className="break-all rounded-lg bg-[#F7F6F3] px-3 py-2 text-xs text-[#57534E]">
                      {event.submission.url}
                    </dd>
                  </div>
                )}

                {event.submission.target && (
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="shrink-0 text-[#78716C]">邮箱 / 地点</dt>
                    <dd className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-[#1C1917]">{event.submission.target}</span>
                      <button
                        type="button"
                        onClick={() => onCopy(event.submission.target!, '提交目标')}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E7E5E0] px-2 py-1 text-xs font-medium text-[#57534E] hover:bg-[#F5F4F0]"
                      >
                        <Copy className="h-3 w-3" />
                        复制
                      </button>
                    </dd>
                  </div>
                )}

                {event.namingFormat && (
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="shrink-0 text-[#78716C]">命名格式</dt>
                    <dd className="flex min-w-0 items-center gap-2">
                      <code className="truncate rounded-md bg-[#F7F6F3] px-2 py-1 text-xs font-medium text-[#1C1917]">
                        {event.namingFormat}
                      </code>
                      <button
                        type="button"
                        onClick={() => onCopy(event.namingFormat!, '命名格式')}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E7E5E0] px-2 py-1 text-xs font-medium text-[#57534E] hover:bg-[#F5F4F0]"
                      >
                        <Copy className="h-3 w-3" />
                        复制
                      </button>
                    </dd>
                  </div>
                )}
              </dl>

              {/* Requirements */}
              {event.requirements.length > 0 && (
                <div className="mt-5">
                  <h3 className="text-xs font-semibold text-[#57534E]">注意事项与提交要求</h3>
                  <ul className="mt-2 space-y-1.5">
                    {event.requirements.map((req, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-sm leading-relaxed text-[#1C1917]">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A8A29E]" />
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Original teacher notice collapsible */}
              {event.rawNotice && (
                <div className="mt-5 border-t border-[#ECEAE4] pt-4">
                  <button
                    type="button"
                    onClick={() => setShowRaw((prev) => !prev)}
                    className="flex w-full items-center justify-between rounded-xl bg-[#F7F6F3] px-3.5 py-2.5 text-left text-xs font-medium text-[#57534E] transition-colors hover:bg-[#EFECE6]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" />
                      老师原始通知全文
                    </span>
                    {showRaw ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showRaw && (
                    <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-[#ECEAE4] bg-[#FCFBF9] p-3.5 font-sans text-[13px] leading-relaxed text-[#44403C]">
                      {event.rawNotice}
                    </pre>
                  )}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="safe-pb border-t border-[#ECEAE4] bg-[#FAF9F7] px-5 pt-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleDone(event.id)}
                  className={[
                    'inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                    isDone
                      ? 'border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]'
                      : 'bg-[#1C1917] text-white hover:bg-[#292524]',
                  ].join(' ')}
                >
                  <Check className="h-4 w-4" />
                  {isDone ? '已完成（仅本地记录）' : '标记为我已完成'}
                </button>

                <button
                  type="button"
                  onClick={handleExportSingleIcs}
                  title="导入手机日历"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-3 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  <CalendarPlus className="h-4 w-4 text-[#57534E]" />
                  <span className="hidden sm:inline">存日历</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopySingleSummary}
                  title="复制单条事务提醒"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-3 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  <Copy className="h-4 w-4 text-[#57534E]" />
                  <span className="hidden sm:inline">复制提醒</span>
                </button>
              </div>

              {isAdmin && (
                <div className="mt-2.5 flex items-center justify-between border-t border-[#ECEAE4] pt-2.5">
                  <button
                    type="button"
                    onClick={() => setMode('edit')}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:bg-[#ECEAE4] hover:text-[#1C1917]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    编辑此条事务
                  </button>

                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-lg px-2.5 py-1 text-xs text-[#57534E] hover:bg-[#ECEAE4]"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(event.id)}
                        className="rounded-lg bg-[#DC2626] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#B91C1C]"
                      >
                        确认删除
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Edit / Create form */
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
              {formError && (
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#57534E]">事务名称 *</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => {
                    setFormError(null);
                    setDraft({ ...draft, title: e.target.value });
                  }}
                  placeholder="例如：数据结构实验三报告提交"
                  className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">课程 / 来源</label>
                  <input
                    type="text"
                    value={draft.course ?? ''}
                    onChange={(e) => setDraft({ ...draft, course: e.target.value })}
                    placeholder="如：数据结构、辅导员"
                    className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">重要程度</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {(['normal', 'high'] as EventPriority[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setDraft({ ...draft, priority: p })}
                        className={[
                          'rounded-xl border py-2 text-xs font-medium transition-colors',
                          draft.priority === p
                            ? p === 'high'
                              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                              : 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F7F6F3]',
                        ].join(' ')}
                      >
                        {p === 'high' ? '重要紧急' : '常规事务'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">分类标签</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {CATEGORY_LIST.map((item) => {
                    const active = draft.category === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDraft({ ...draft, category: item.id as EventCategory })}
                        className={[
                          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F7F6F3]',
                        ].join(' ')}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: active ? '#FFFFFF' : item.dotColor }}
                        />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">截止日期</label>
                  <input
                    type="date"
                    value={draft.deadlineDate}
                    onChange={(e) => setDraft({ ...draft, deadlineDate: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">截止时间（选填）</label>
                  <input
                    type="time"
                    value={draft.deadlineTime ?? ''}
                    onChange={(e) => setDraft({ ...draft, deadlineTime: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">提交途径 / 平台</label>
                  <input
                    type="text"
                    value={draft.submission.channel}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        submission: { ...draft.submission, channel: e.target.value },
                      })
                    }
                    placeholder="如：学习通、问卷星、邮箱"
                    className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">邮箱 / 地点 / 提取码</label>
                  <input
                    type="text"
                    value={draft.submission.target ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        submission: { ...draft.submission, target: e.target.value },
                      })
                    }
                    placeholder="如：教三-201 或邮箱地址"
                    className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">提交链接 URL（选填）</label>
                <input
                  type="url"
                  value={draft.submission.url ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      submission: { ...draft.submission, url: e.target.value },
                    })
                  }
                  placeholder="https://..."
                  className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">文件 / 邮件命名格式（同学可一键复制）</label>
                <input
                  type="text"
                  value={draft.namingFormat ?? ''}
                  onChange={(e) => setDraft({ ...draft, namingFormat: e.target.value })}
                  placeholder="如：学号-姓名-实验三报告"
                  className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">注意事项（每行一条）</label>
                <textarea
                  rows={3}
                  value={reqText}
                  onChange={(e) => setReqText(e.target.value)}
                  placeholder="例如：&#10;导出为 PDF 格式上传&#10;组长统一提交一份即可"
                  className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm leading-relaxed focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">原始通知全文（选填，供同学核对）</label>
                <textarea
                  rows={3}
                  value={draft.rawNotice ?? ''}
                  onChange={(e) => setDraft({ ...draft, rawNotice: e.target.value })}
                  placeholder="可保留老师原话..."
                  className="mt-1.5 w-full rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm leading-relaxed focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <div className="safe-pb flex items-center justify-end gap-2 border-t border-[#ECEAE4] bg-[#FAF9F7] px-5 pt-3.5">
              <button
                type="button"
                onClick={() => {
                  if (mode === 'edit' && event) {
                    setMode('view');
                  } else {
                    onClose();
                  }
                }}
                className="rounded-xl border border-[#E7E5E0] bg-white px-4 py-2 text-sm font-medium text-[#57534E] hover:bg-[#F5F4F0]"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
              >
                {mode === 'create' ? '加入日历' : '保存修改'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
