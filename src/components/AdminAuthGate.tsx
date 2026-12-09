import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import schemaSql from '../../supabase/schema.sql?raw';
import { adminLogin, fetchCloudCalendar } from '../api/supabaseClient';
import {
  type BackendConfig,
  isValidBackendConfig,
  normalizeSupabaseUrl,
  saveLocalBackendOverride,
} from '../config/backend';
import { triggerFileDownload } from '../utils/icsExport';

interface AdminAuthGateProps {
  backendConfig: BackendConfig;
  calendarTitle: string;
  onLoginSuccess: (token: string) => void;
  onBackendConfigured: (config: BackendConfig) => void;
  onEnterLocalPreview: () => void;
  onBackToStudent: () => void;
  onCopy: (text: string, label: string) => void;
}

export function AdminAuthGate({
  backendConfig,
  calendarTitle,
  onLoginSuccess,
  onBackendConfigured,
  onEnterLocalPreview,
  onBackToStudent,
  onCopy,
}: AdminAuthGateProps) {
  const isConnected = backendConfig.source !== 'none';
  const [showSetup, setShowSetup] = useState(!isConnected);

  // Login form state
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Setup wizard form state
  const [supabaseUrl, setSupabaseUrl] = useState(backendConfig.supabaseUrl || '');
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(backendConfig.supabaseAnonKey || '');
  const [testingConn, setTestingConn] = useState(false);
  const [connError, setConnError] = useState<string | null>(null);
  const [connSuccess, setConnSuccess] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setLoginError('请输入管理员密码');
      return;
    }
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await adminLogin(backendConfig, password);
      if (res.ok) {
        onLoginSuccess(res.token);
      } else {
        setLoginError(res.error);
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : '登录请求失败，请检查网络连接');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleTestAndSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUrl = normalizeSupabaseUrl(supabaseUrl);
    const cleanedKey = supabaseAnonKey.trim();

    if (!isValidBackendConfig({ supabaseUrl: cleanedUrl, supabaseAnonKey: cleanedKey })) {
      setConnError('请填写有效的 Supabase Project URL（以 https:// 开头）与 Anon Public Key');
      return;
    }

    setConnError(null);
    setConnSuccess(null);
    setTestingConn(true);
    try {
      const testBundle = await fetchCloudCalendar({
        supabaseUrl: cleanedUrl,
        supabaseAnonKey: cleanedKey,
      });
      saveLocalBackendOverride(cleanedUrl, cleanedKey);
      const nextCfg: BackendConfig = {
        supabaseUrl: cleanedUrl,
        supabaseAnonKey: cleanedKey,
        source: 'local-override',
      };
      setConnSuccess(`连接成功，已读取到「${testBundle.meta.title}」（${testBundle.events.length} 项事务）`);
      onBackendConfigured(nextCfg);
      setShowSetup(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连接失败';
      setConnError(
        `${msg}。请确认已在 Supabase SQL Editor 执行初始化脚本，且 URL 和 Anon Key 复制完整。`
      );
    } finally {
      setTestingConn(false);
    }
  };

  const handleDownloadConfigJson = () => {
    const cleanedUrl = normalizeSupabaseUrl(supabaseUrl);
    const cleanedKey = supabaseAnonKey.trim();
    if (!isValidBackendConfig({ supabaseUrl: cleanedUrl, supabaseAnonKey: cleanedKey })) {
      setConnError('请先填写有效的 Project URL 和 Anon Key 后再下载 config.json');
      return;
    }
    const payload = JSON.stringify(
      {
        supabaseUrl: cleanedUrl,
        supabaseAnonKey: cleanedKey,
      },
      null,
      2
    );
    triggerFileDownload(payload, 'config.json', 'application/json;charset=utf-8');
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F7F6F3] px-4 py-8 text-[#1C1917]">
      <div className="mx-auto w-full max-w-[460px]">
        <button
          type="button"
          onClick={onBackToStudent}
          className="mb-6 inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#57534E] transition-colors hover:bg-[#ECEAE4] hover:text-[#1C1917]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回同学端视图
        </button>

        {!showSetup && isConnected ? (
          /* Admin Password Login Card */
          <div className="rounded-2xl border border-[#E7E5E0] bg-white p-6 shadow-[0_2px_8px_rgba(28,25,23,0.04)] sm:p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F2F0EB] text-[#1C1917]">
              <Lock className="h-5 w-5" />
            </div>

            <h1 className="mt-4 text-xl font-bold tracking-[-0.02em] text-[#1C1917]">
              管理员登录
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
              登录「{calendarTitle}」后台，导入老师通知并实时同步到同学端固定链接。
            </p>

            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              {loginError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <label htmlFor="admin-password" className="block text-xs font-medium text-[#57534E]">
                  管理员密码
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setLoginError(null);
                      setPassword(e.target.value);
                    }}
                    placeholder="请输入管理员密码"
                    autoFocus
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-[#E7E5E0] bg-white py-2.5 pr-10 pl-3.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2563EB] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#78716C] hover:bg-[#F1EFEA]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#292524] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {loginLoading ? '正在验证密码...' : '进入管理后台'}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between border-t border-[#F1EFEA] pt-4 text-xs text-[#78716C]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#15803D]" />
                已连接 Supabase 云端
              </span>
              {backendConfig.source === 'local-override' && (
                <button
                  type="button"
                  onClick={() => setShowSetup(true)}
                  className="font-medium text-[#2563EB] hover:underline"
                >
                  修改云端配置
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Supabase Cloud Backend Setup Wizard */
          <div className="rounded-2xl border border-[#E7E5E0] bg-white p-6 shadow-[0_2px_8px_rgba(28,25,23,0.04)] sm:p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
              <Database className="h-5 w-5" />
            </div>

            <h1 className="mt-4 text-xl font-bold tracking-[-0.02em] text-[#1C1917]">
              接入免费 Supabase 云端后端
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
              仅需一次 2 分钟配置即可开启实时双端同步：你在管理员后台发布后，全班同学点开固定短网址立刻看到最新通知。
            </p>

            {/* Step 1 & 2 instructions */}
            <ol className="mt-5 space-y-3 rounded-xl border border-[#ECEAE4] bg-[#FAF9F7] p-4 text-xs leading-relaxed text-[#44403C]">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#1C1917] text-[11px] font-semibold text-white">
                  1
                </span>
                <span>
                  登录{' '}
                  <a
                    href="https://supabase.com/dashboard"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#2563EB] underline underline-offset-2"
                  >
                    supabase.com
                  </a>{' '}
                  免费新建项目（区域推荐选 <strong>Singapore</strong> 或 <strong>Northeast Asia</strong>，国内访问更快）。
                </span>
              </li>
              <li className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#1C1917] text-[11px] font-semibold text-white">
                    2
                  </span>
                  <span>
                    在项目左侧打开 <strong>SQL Editor</strong>，粘贴初始化脚本（默认管理密码 <code className="rounded bg-[#ECEAE4] px-1">admin123456</code>，可先改密码或登录后在设置里改）并点击 <strong>Run</strong>。
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onCopy(schemaSql, '初始化 SQL 脚本')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  <Copy className="h-3 w-3 text-[#57534E]" />
                  复制 SQL
                </button>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#1C1917] text-[11px] font-semibold text-white">
                  3
                </span>
                <span>
                  在 <strong>Project Settings → Data API / API Keys</strong> 复制 <strong>Project URL</strong> 和 <strong>Publishable / anon public key</strong> 填到下方测试连接。
                </span>
              </li>
            </ol>

            <form onSubmit={handleTestAndSaveConnection} className="mt-5 space-y-3.5">
              {connError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{connError}</span>
                </div>
              )}

              {connSuccess && (
                <div className="flex items-start gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#15803D]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{connSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#57534E]">
                  Supabase Project URL
                </label>
                <input
                  type="url"
                  value={supabaseUrl}
                  onChange={(e) => setSupabaseUrl(e.target.value)}
                  placeholder="https://xxxxxxxxxxxx.supabase.co"
                  className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-2 font-mono text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">
                  Anon Public Key（公开只读密钥，受数据库 RLS 保护）
                </label>
                <input
                  type="text"
                  value={supabaseAnonKey}
                  onChange={(e) => setSupabaseAnonKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                  className="mt-1 w-full rounded-xl border border-[#E7E5E0] px-3 py-2 font-mono text-xs text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  disabled={testingConn}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {testingConn ? '正在测试连接...' : '连接并进入登录'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadConfigJson}
                  title="下载后上传到仓库 docs/config.json 即可让全班同学自动连接"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-3.5 py-2.5 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  <Download className="h-3.5 w-3.5 text-[#57534E]" />
                  导出 config.json
                </button>
              </div>
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1EFEA] pt-4 text-xs">
              <button
                type="button"
                onClick={onEnterLocalPreview}
                className="inline-flex items-center gap-1 font-medium text-[#57534E] hover:text-[#1C1917]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                先在本地离线试用管理端
              </button>
              {isConnected && (
                <button
                  type="button"
                  onClick={() => setShowSetup(false)}
                  className="font-medium text-[#2563EB] hover:underline"
                >
                  返回密码登录
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
