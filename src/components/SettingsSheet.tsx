import { Download, Eye, EyeOff, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CalendarBundle, CalendarMeta, LlmConfig, LlmProviderId } from '../types/event';
import { LLM_PROVIDER_PRESETS } from '../parser/llmParser';
import { triggerFileDownload } from '../utils/icsExport';
import { validateImportedJson } from '../utils/storage';

interface SettingsSheetProps {
  meta: CalendarMeta;
  bundle: CalendarBundle;
  llmConfig: LlmConfig;
  onClose: () => void;
  onSaveMeta: (meta: CalendarMeta) => void;
  onSaveLlmConfig: (config: LlmConfig) => void;
  onImportBundle: (bundle: CalendarBundle) => void;
  onClearAllEvents: () => void;
}

export function SettingsSheet({
  meta,
  bundle,
  llmConfig,
  onClose,
  onSaveMeta,
  onSaveLlmConfig,
  onImportBundle,
  onClearAllEvents,
}: SettingsSheetProps) {
  const [title, setTitle] = useState(meta.title);
  const [subtitle, setSubtitle] = useState(meta.subtitle);
  const [llm, setLlm] = useState<LlmConfig>(llmConfig);
  const [showKey, setShowKey] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSelectProvider = (providerId: LlmProviderId) => {
    const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === providerId);
    if (!preset) return;
    setLlm((prev) => ({
      ...prev,
      provider: providerId,
      baseUrl: preset.id === 'custom' ? prev.baseUrl : preset.baseUrl,
      model: preset.id === 'custom' ? prev.model : preset.defaultModel,
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveMeta({
      title: title.trim() || '班级事务日历',
      subtitle: subtitle.trim(),
      updatedAt: Date.now(),
    });
    onSaveLlmConfig({
      ...llm,
      enabled: Boolean(llm.apiKey.trim()) && llm.enabled,
    });
    onClose();
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = validateImportedJson(String(reader.result ?? ''));
      if (!parsed) {
        setImportError('文件格式不正确，请选择本工具导出的 events.json 备份文件。');
        return;
      }
      onImportBundle(parsed);
      onClose();
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const activePreset = LLM_PROVIDER_PRESETS.find((p) => p.id === llm.provider);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/35 md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="日历与大模型设置"
      onClick={onClose}
    >
      <div
        className="animate-sheet-responsive flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl md:h-full md:max-h-none md:max-w-[500px] md:rounded-none md:rounded-l-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ECEAE4] px-5 py-4">
          <h2 className="text-base font-semibold text-[#1C1917]">日历与解析设置</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#57534E] hover:bg-[#F1EFEA] hover:text-[#1C1917]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4 text-sm">
            {/* Calendar Meta */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-[#1C1917]">日历标题与班级信息</h3>
              <div>
                <label className="block text-xs text-[#57534E]">页面主标题</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例如：计科 2401 班事务日历"
                  className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-2 text-sm text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#57534E]">副标题 / 说明（选填）</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="例如：2026 秋季学期 · 作业与班委通知汇总"
                  className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-2 text-sm text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </section>

            {/* LLM API Configuration */}
            <section className="space-y-3 border-t border-[#ECEAE4] pt-5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#1C1917]">可选大模型增强解析</h3>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#57534E]">
                  <input
                    type="checkbox"
                    checked={llm.enabled}
                    onChange={(e) => setLlm({ ...llm, enabled: e.target.checked })}
                    className="rounded border-[#C7C3BB] accent-[#2563EB]"
                  />
                  默认优先使用大模型
                </label>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-[#DCFCE7] bg-[#F0FDF4] p-3 text-xs leading-relaxed text-[#166534]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  API Key 仅存储在你本机浏览器的 localStorage，绝不会写入分享链接、离线网页或 JSON 导出文件中。
                </span>
              </div>

              <div>
                <label className="block text-xs text-[#57534E]">服务商预设</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {LLM_PROVIDER_PRESETS.map((preset) => {
                    const active = llm.provider === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectProvider(preset.id)}
                        className={[
                          'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F7F6F3]',
                        ].join(' ')}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                {activePreset && (
                  <p className="mt-1.5 text-[11.5px] text-[#78716C]">{activePreset.hint}</p>
                )}
              </div>

              <div>
                <label className="block text-xs text-[#57534E]">API Key</label>
                <div className="relative mt-1">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={llm.apiKey}
                    onChange={(e) =>
                      setLlm({
                        ...llm,
                        apiKey: e.target.value,
                        enabled: e.target.value.trim().length > 0 ? true : llm.enabled,
                      })
                    }
                    placeholder="sk-..."
                    autoComplete="off"
                    className="w-full rounded-xl border border-[#E7E5E0] py-2 pr-10 pl-3 font-mono text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? '隐藏 Key' : '显示 Key'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-[#78716C] hover:bg-[#F1EFEA]"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-[#57534E]">接口地址 (Base URL)</label>
                  <input
                    type="url"
                    value={llm.baseUrl}
                    onChange={(e) => setLlm({ ...llm, baseUrl: e.target.value })}
                    placeholder="https://api.deepseek.com/v1"
                    className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-2 font-mono text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#57534E]">模型名称 (Model)</label>
                  <input
                    type="text"
                    value={llm.model}
                    onChange={(e) => setLlm({ ...llm, model: e.target.value })}
                    placeholder="deepseek-chat"
                    className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-2 font-mono text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Backup & Restore */}
            <section className="space-y-3 border-t border-[#ECEAE4] pt-5">
              <h3 className="text-xs font-semibold text-[#1C1917]">本地数据管理</h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    triggerFileDownload(
                      JSON.stringify(bundle, null, 2),
                      'events.json',
                      'application/json;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  <Download className="h-3.5 w-3.5 text-[#57534E]" />
                  导出 JSON 备份
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  <Upload className="h-3.5 w-3.5 text-[#57534E]" />
                  从 JSON 导入恢复
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileImport}
                  className="hidden"
                />

                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-white px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    清空全部事务
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="rounded-lg px-2.5 py-1.5 text-xs text-[#57534E] hover:bg-[#F1EFEA]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearAllEvents();
                        onClose();
                      }}
                      className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B91C1C]"
                    >
                      确认清空
                    </button>
                  </div>
                )}
              </div>
              {importError && (
                <p className="text-xs font-medium text-[#DC2626]">{importError}</p>
              )}
            </section>
          </div>

          <div className="safe-pb flex items-center justify-end gap-2 border-t border-[#ECEAE4] bg-[#FAF9F7] px-5 pt-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E7E5E0] bg-white px-4 py-2 text-sm font-medium text-[#57534E] hover:bg-[#F5F4F0]"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#1C1917] px-5 py-2 text-sm font-medium text-white hover:bg-[#292524]"
            >
              保存设置
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
