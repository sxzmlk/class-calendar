import {
  AlertCircle,
  Check,
  Cpu,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CATEGORY_LIST,
  type CalendarEvent,
  type EventCategory,
  type LlmConfig,
  generateShortId,
} from '../types/event';
import { parseNoticeWithLlm } from '../parser/llmParser';
import { parseNoticeLocally } from '../parser/localParser';
import { SAMPLE_NOTICES } from '../parser/sampleNotices';
import { formatLocalDate } from '../utils/dateUtils';

interface NoticeImporterSheetProps {
  llmConfig: LlmConfig;
  onClose: () => void;
  onOpenSettings: () => void;
  onCommitEvents: (events: CalendarEvent[]) => void;
}

export function NoticeImporterSheet({
  llmConfig,
  onClose,
  onOpenSettings,
  onCommitEvents,
}: NoticeImporterSheetProps) {
  const [rawText, setRawText] = useState('');
  const [engine, setEngine] = useState<'local' | 'llm'>(
    llmConfig.enabled && llmConfig.apiKey.trim() ? 'llm' : 'local'
  );
  const [parsing, setParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<CalendarEvent[]>([]);
  const [lastUsedEngine, setLastUsedEngine] = useState<'local' | 'llm' | null>(null);

  const hasLlmKey = Boolean(llmConfig.apiKey.trim() && llmConfig.baseUrl.trim());

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const runParse = async (targetEngine: 'local' | 'llm', inputText: string = rawText) => {
    const cleaned = inputText.trim();
    if (!cleaned) {
      setErrorMsg('请先粘贴老师发的通知文本，或点击下方示例体验自动拆解。');
      return;
    }

    setErrorMsg(null);
    setWarnings([]);

    if (targetEngine === 'local') {
      const output = parseNoticeLocally(cleaned, new Date());
      setDrafts(output.events);
      setWarnings(output.warnings);
      setLastUsedEngine('local');
      return;
    }

    setParsing(true);
    try {
      const output = await parseNoticeWithLlm(cleaned, llmConfig, new Date());
      setDrafts(output.events);
      setWarnings(output.warnings);
      setLastUsedEngine('llm');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '大模型解析失败，可改用本地规则拆解');
    } finally {
      setParsing(false);
    }
  };

  const updateDraft = (index: number, patch: Partial<CalendarEvent>) => {
    setDrafts((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const updateDraftSubmission = (
    index: number,
    patch: Partial<CalendarEvent['submission']>
  ) => {
    setDrafts((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, submission: { ...item.submission, ...patch } } : item
      )
    );
  };

  const removeDraft = (index: number) => {
    setDrafts((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addBlankDraft = () => {
    const now = Date.now();
    setDrafts((prev) => [
      ...prev,
      {
        id: generateShortId(),
        title: '',
        category: 'other',
        deadlineDate: formatLocalDate(new Date()),
        deadlineTime: '23:59',
        submission: { channel: '见通知原文' },
        requirements: [],
        priority: 'normal',
        rawNotice: rawText.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      },
    ]);
  };

  const handleConfirm = () => {
    const valid = drafts
      .map((item) => ({
        ...item,
        title: item.title.trim() || '未命名事务',
        course: item.course?.trim() || undefined,
        submission: {
          channel: item.submission.channel.trim() || '见通知原文',
          url: item.submission.url?.trim() || undefined,
          target: item.submission.target?.trim() || undefined,
        },
        namingFormat: item.namingFormat?.trim() || undefined,
        requirements: item.requirements.map((r) => r.trim()).filter(Boolean),
      }));
    if (valid.length === 0) return;
    onCommitEvents(valid);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/35 md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="导入并拆解老师通知"
      onClick={onClose}
    >
      <div
        className="animate-sheet-responsive flex max-h-[94dvh] w-full flex-col rounded-t-3xl bg-[#F7F6F3] shadow-2xl md:h-full md:max-h-none md:max-w-[760px] md:rounded-none md:rounded-l-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#E7E5E0] bg-white px-5 py-4 md:rounded-tl-2xl">
          <div>
            <h2 className="text-base font-semibold text-[#1C1917]">导入老师通知 · 自动拆解</h2>
            <p className="mt-0.5 text-xs text-[#78716C]">
              粘贴微信 / QQ 群消息，自动提取截止时间、提交链接、邮箱地点、命名格式与多条事务
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导入窗口"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#57534E] hover:bg-[#F1EFEA] hover:text-[#1C1917]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Input box */}
          <div className="rounded-2xl border border-[#E7E5E0] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="raw-notice-input" className="text-xs font-semibold text-[#1C1917]">
                原始通知文本
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] text-[#78716C]">填入示例：</span>
                {SAMPLE_NOTICES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setRawText(sample.text);
                      void runParse(engine, sample.text);
                    }}
                    className="rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-1 text-[11.5px] font-medium text-[#57534E] transition-colors hover:border-[#D4D0C8] hover:bg-[#F1EFEA] hover:text-[#1C1917]"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              id="raw-notice-input"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="直接从微信/QQ群复制老师通知粘贴在此处...&#10;&#10;支持识别：明天/下周五/12月20日18:00 等时间表达、学习通/问卷星/腾讯文档链接、邮箱、教室地点、文件命名格式，以及一文多事自动拆分。"
              className="mt-2.5 w-full resize-y rounded-xl border border-[#E7E5E0] bg-[#FCFBF9] p-3 text-sm leading-relaxed text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />

            {/* Engine selection + parse button */}
            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEngine('local')}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                    engine === 'local'
                      ? 'border-[#1C1917] bg-[#1C1917] text-white'
                      : 'border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F5F4F0]',
                  ].join(' ')}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  本地规则（免 Key）
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!hasLlmKey) {
                      onOpenSettings();
                    } else {
                      setEngine('llm');
                    }
                  }}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                    engine === 'llm'
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F5F4F0]',
                  ].join(' ')}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {hasLlmKey ? `大模型 (${llmConfig.model})` : '接入大模型 API'}
                </button>

                {hasLlmKey && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    aria-label="配置大模型 API"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#78716C] hover:bg-[#F1EFEA] hover:text-[#1C1917]"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={parsing}
                onClick={() => void runParse(engine)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Wand2 className="h-4 w-4" />
                {parsing ? '正在智能拆解...' : '智能拆解通知'}
              </button>
            </div>
          </div>

          {/* Loading skeleton for LLM */}
          {parsing && (
            <div className="space-y-3 rounded-2xl border border-[#E7E5E0] bg-white p-4">
              <div className="h-4 w-40 animate-pulse rounded bg-[#ECEAE4]" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-9 animate-pulse rounded-xl bg-[#F3F2EE]" />
                <div className="h-9 animate-pulse rounded-xl bg-[#F3F2EE]" />
              </div>
              <div className="h-9 animate-pulse rounded-xl bg-[#F3F2EE]" />
            </div>
          )}

          {/* Error state with recovery */}
          {errorMsg && (
            <div className="flex flex-col gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {engine === 'llm' && rawText.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setEngine('local');
                    void runParse('local');
                  }}
                  className="shrink-0 rounded-lg bg-white px-3 py-1.5 font-medium text-[#1C1917] shadow-xs hover:bg-[#FAF9F7]"
                >
                  改用本地规则拆解
                </button>
              )}
            </div>
          )}

          {/* Warnings */}
          {warnings.length > 0 && (
            <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
              {warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          {/* Parsed drafts review */}
          {!parsing && drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#1C1917]">
                    拆解结果（共 {drafts.length} 项）
                  </span>
                  <span className="rounded-full bg-[#ECEAE4] px-2 py-0.5 text-[11px] font-medium text-[#57534E]">
                    {lastUsedEngine === 'llm' ? '大模型解析' : '本地规则解析'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addBlankDraft}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  补充一条
                </button>
              </div>

              {drafts.map((draft, idx) => (
                <div
                  key={draft.id}
                  className="rounded-2xl border border-[#E7E5E0] bg-white p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#78716C] tabular-nums">
                      第 {idx + 1} 项事务
                    </span>
                    <button
                      type="button"
                      onClick={() => removeDraft(idx)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#78716C] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      移除
                    </button>
                  </div>

                  <div className="space-y-3 text-sm">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11.5px] font-medium text-[#78716C]">事务名称</label>
                        <input
                          type="text"
                          value={draft.title}
                          onChange={(e) => updateDraft(idx, { title: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-1.5 text-sm font-medium text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">课程 / 来源</label>
                        <input
                          type="text"
                          value={draft.course ?? ''}
                          onChange={(e) => updateDraft(idx, { course: e.target.value })}
                          placeholder="选填"
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">截止日期</label>
                        <input
                          type="date"
                          value={draft.deadlineDate}
                          onChange={(e) => updateDraft(idx, { deadlineDate: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-2.5 py-1.5 text-xs tabular-nums focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">截止时间</label>
                        <input
                          type="time"
                          value={draft.deadlineTime ?? ''}
                          onChange={(e) => updateDraft(idx, { deadlineTime: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-2.5 py-1.5 text-xs tabular-nums focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">分类</label>
                        <select
                          value={draft.category}
                          onChange={(e) =>
                            updateDraft(idx, { category: e.target.value as EventCategory })
                          }
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        >
                          {CATEGORY_LIST.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">提交途径</label>
                        <input
                          type="text"
                          value={draft.submission.channel}
                          onChange={(e) => updateDraftSubmission(idx, { channel: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">提交链接 URL</label>
                        <input
                          type="text"
                          value={draft.submission.url ?? ''}
                          onChange={(e) => updateDraftSubmission(idx, { url: e.target.value })}
                          placeholder="无链接可留空"
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-1.5 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">邮箱 / 地点 / 提取码</label>
                        <input
                          type="text"
                          value={draft.submission.target ?? ''}
                          onChange={(e) => updateDraftSubmission(idx, { target: e.target.value })}
                          placeholder="无目标信息可留空"
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-1.5 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">文件 / 邮件命名格式</label>
                        <input
                          type="text"
                          value={draft.namingFormat ?? ''}
                          onChange={(e) => updateDraft(idx, { namingFormat: e.target.value })}
                          placeholder="如：学号+姓名+作业名"
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-1.5 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#78716C]">关键要求（用分号分隔）</label>
                        <input
                          type="text"
                          value={draft.requirements.join('；')}
                          onChange={(e) =>
                            updateDraft(idx, {
                              requirements: e.target.value
                                .split(/[；;\n]+/)
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="例如：PDF格式；组长提交"
                          className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-1.5 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="safe-pb flex items-center justify-between gap-3 border-t border-[#E7E5E0] bg-white px-5 pt-3.5">
          <span className="text-xs text-[#78716C]">
            {drafts.length > 0 ? `核对后将添加 ${drafts.length} 项事务到日历` : '粘贴通知后点击「智能拆解通知」'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E7E5E0] bg-white px-4 py-2 text-sm font-medium text-[#57534E] hover:bg-[#F5F4F0]"
            >
              取消
            </button>
            <button
              type="button"
              disabled={drafts.length === 0}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#292524] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
              确认加入日历{drafts.length > 0 ? ` (${drafts.length})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
