import {
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { adminChangePassword } from '../api/supabaseClient';
import type { BackendConfig } from '../config/backend';
import { LLM_PROVIDER_PRESETS } from '../parser/llmParser';
import type { CalendarBundle, CalendarMeta, LlmConfig, LlmProviderId } from '../types/event';
import { triggerFileDownload } from '../utils/icsExport';
import { validateImportedJson } from '../utils/storage';

interface SettingsSheetProps {
  meta: CalendarMeta;
  bundle: CalendarBundle;
  llmConfig: LlmConfig;
  backendConfig: BackendConfig;
  adminToken: string | null;
  onClose: () => void;
  onSaveMeta: (meta: CalendarMeta) => Promise<void> | void;
  onSaveLlmConfig: (config: LlmConfig) => void;
  onImportBundle: (bundle: CalendarBundle) => Promise<void> | void;
  onClearAllEvents: () => Promise<void> | void;
  onOpenCloudSetup: () => void;
  onDisconnectLocalCloud: () => void;
}

export function SettingsSheet({
  meta,
  bundle,
  llmConfig,
  backendConfig,
  adminToken,
  onClose,
  onSaveMeta,
  onSaveLlmConfig,
  onImportBundle,
  onClearAllEvents,
  onOpenCloudSetup,
  onDisconnectLocalCloud,
}: SettingsSheetProps) {
  const [title, setTitle] = useState(meta.title);
  const [subtitle, setSubtitle] = useState(meta.subtitle);
  const [llm, setLlm] = useState<LlmConfig>(llmConfig);
  const [showKey, setShowKey] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);

  // Admin password change state (cloud mode)
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMessage, setPwdMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isCloudConnected = backendConfig.source !== 'none';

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    try {
      await onSaveMeta({
        title: title.trim() || '班级事务日历',
        subtitle: subtitle.trim(),
        updatedAt: Date.now(),
      });
      onSaveLlmConfig({
        ...llm,
        enabled: Boolean(llm.apiKey.trim()) && llm.enabled,
      });
      onClose();
    } finally {
      setSavingMeta(false);
    }
  };

  const handleChangePassword = async () => {
    if (!isCloudConnected || !adminToken) return;
    setPwdMessage(null);
    if (!oldPwd.trim()) {
      setPwdMessage({ ok: false, text: '请输入当前管理员密码' });
      return;
    }
    if (newPwd.trim().length < 6) {
      setPwdMessage({ ok: false, text: '新密码长度至少需要 6 位' });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMessage({ ok: false, text: '两次输入的新密码不一致' });
      return;
    }

    setPwdBusy(true);
    try {
      const res = await adminChangePassword(backendConfig, adminToken, oldPwd, newPwd);
      if (res.ok) {
        setPwdMessage({ ok: true, text: '管理员密码已更新，其他设备登录将自动失效' });
        setOldPwd('');
        setNewPwd('');
        setConfirmPwd('');
      } else {
        setPwdMessage({ ok: false, text: res.error || '修改密码失败' });
      }
    } catch (err) {
      setPwdMessage({ ok: false, text: err instanceof Error ? err.message : '修改密码失败' });
    } finally {
      setPwdBusy(false);
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const parsed = validateImportedJson(String(reader.result ?? ''));
      if (!parsed) {
        setImportError('文件格式不正确，请选择本工具导出的 events.json 备份文件。');
        return;
      }
      await onImportBundle(parsed);
      onClose();
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleDownloadConfigJson = () => {
    if (!isCloudConnected) return;
    triggerFileDownload(
      JSON.stringify(
        {
          supabaseUrl: backendConfig.supabaseUrl,
          supabaseAnonKey: backendConfig.supabaseAnonKey,
        },
        null,
        2
      ),
      'config.json',
      'application/json;charset=utf-8'
    );
  };

  const activePreset = LLM_PROVIDER_PRESETS.find((p) => p.id === llm.provider);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/35 md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="日历与后台设置"
      onClick={onClose}
    >
      <div
        className="animate-sheet-responsive flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl md:h-full md:max-h-none md:max-w-[520px] md:rounded-none md:rounded-l-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ECEAE4] px-5 py-4">
          <h2 className="text-base font-semibold text-[#1C1917]">后台与解析设置</h2>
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
            {/* Cloud Backend Status */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#1C1917]">云端数据库状态</h3>
              {isCloudConnected ? (
                <div className="rounded-xl border border-[#DCFCE7] bg-[#F0FDF4] p-3.5 text-xs text-[#166534]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-4 w-4" />
                      已连接 Supabase 云端后端
                    </span>
                    <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[11px] font-medium">
                      {backendConfig.source === 'runtime-file'
                        ? '全员公开生效'
                        : backendConfig.source === 'build-env'
                          ? '构建内嵌配置'
                          : '仅本机测试配置'}
                    </span>
                  </div>
                  <p className="mt-1.5 truncate font-mono text-[11.5px] opacity-85">
                    {backendConfig.supabaseUrl}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadConfigJson}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#166534] hover:bg-[#DCFCE7]"
                    >
                      <Download className="h-3 w-3" />
                      下载 config.json
                    </button>
                    {backendConfig.source === 'local-override' && (
                      <button
                        type="button"
                        onClick={() => {
                          onDisconnectLocalCloud();
                          onClose();
                        }}
                        className="rounded-lg px-2 py-1 text-[11.5px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        断开本机配置
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3.5 text-xs">
                  <div className="flex items-start gap-2 text-[#57534E]">
                    <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#78716C]" />
                    <span>尚未连接 Supabase，当前修改仅保存在本机浏览器本地。</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCloudSetup();
                    }}
                    className="shrink-0 rounded-lg bg-[#2563EB] px-3 py-1.5 font-medium text-white hover:bg-[#1D4ED8]"
                  >
                    立即接入
                  </button>
                </div>
              )}
            </section>

            {/* Calendar Meta */}
            <section className="space-y-3 border-t border-[#ECEAE4] pt-5">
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

            {/* Change Admin Password (Cloud mode) */}
            {isCloudConnected && adminToken && (
              <section className="space-y-3 border-t border-[#ECEAE4] pt-5">
                <div className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-[#57534E]" />
                  <h3 className="text-xs font-semibold text-[#1C1917]">修改管理员密码</h3>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="password"
                    value={oldPwd}
                    onChange={(e) => setOldPwd(e.target.value)}
                    placeholder="原密码"
                    autoComplete="current-password"
                    className="rounded-xl border border-[#E7E5E0] px-3 py-2 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                  />
                  <input
                    type="password"
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    placeholder="新密码（至少6位）"
                    autoComplete="new-password"
                    className="rounded-xl border border-[#E7E5E0] px-3 py-2 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                  />
                  <input
                    type="password"
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    placeholder="确认新密码"
                    autoComplete="new-password"
                    className="rounded-xl border border-[#E7E5E0] px-3 py-2 text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {pwdMessage ? (
                    <span
                      className={`text-xs font-medium ${pwdMessage.ok ? 'text-[#15803D]' : 'text-[#DC2626]'}`}
                    >
                      {pwdMessage.text}
                    </span>
                  ) : (
                    <span className="text-[11.5px] text-[#78716C]">
                      密码采用 bcrypt 哈希存在数据库服务端
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={pwdBusy}
                    onClick={() => void handleChangePassword()}
                    className="rounded-xl border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0] disabled:opacity-50"
                  >
                    {pwdBusy ? '正在更新...' : '更新密码'}
                  </button>
                </div>
              </section>
            )}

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

              <div className="flex items-start gap-2 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 text-xs leading-relaxed text-[#57534E]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                <span>
                  API Key 仅存储在你本机浏览器本地，绝不会上传到数据库、分享链接或任何导出文件中。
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
              <h3 className="text-xs font-semibold text-[#1C1917]">
                {isCloudConnected ? '云端数据备份与清空' : '本地数据管理'}
              </h3>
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
                        void onClearAllEvents();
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
              disabled={savingMeta}
              className="rounded-xl bg-[#1C1917] px-5 py-2 text-sm font-medium text-white hover:bg-[#292524] disabled:opacity-50"
            >
              {savingMeta ? '正在保存...' : '保存设置'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
