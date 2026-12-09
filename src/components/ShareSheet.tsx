import {
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileJson,
  Info,
  Link2,
  Lock,
  MessageSquareText,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { BackendConfig } from '../config/backend';
import type { CalendarBundle } from '../types/event';
import { formatLocalDate } from '../utils/dateUtils';
import { buildIcsContent, triggerFileDownload } from '../utils/icsExport';
import { buildGroupBroadcastText, buildShareUrl } from '../utils/share';
import { buildStandaloneHtml } from '../utils/standaloneExport';

interface ShareSheetProps {
  bundle: CalendarBundle;
  backendConfig: BackendConfig;
  onClose: () => void;
  onPreviewStudentView: () => void;
  onCopy: (text: string, label: string) => void;
}

type ShareTab = 'link' | 'text' | 'files';

export function ShareSheet({
  bundle,
  backendConfig,
  onClose,
  onPreviewStudentView,
  onCopy,
}: ShareSheetProps) {
  const [tab, setTab] = useState<ShareTab>('link');
  const [includeRawNotice, setIncludeRawNotice] = useState(false);
  const [attachLinkInText, setAttachLinkInText] = useState(true);

  const isCloudConnected = backendConfig.source !== 'none';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const baseStudentUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://sxzmlk.github.io/class-calendar/';
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  const adminUrl = `${baseStudentUrl}#/admin`;

  const shareInfo = useMemo(
    () => buildShareUrl(bundle, { includeRawNotice }),
    [bundle, includeRawNotice]
  );

  const primaryStudentShareUrl = isCloudConnected ? baseStudentUrl : shareInfo.url;

  const broadcastText = useMemo(
    () =>
      buildGroupBroadcastText(bundle, {
        shareUrl: attachLinkInText && !shareInfo.isLocalPreview ? primaryStudentShareUrl : undefined,
      }),
    [bundle, attachLinkInText, shareInfo.isLocalPreview, primaryStudentShareUrl]
  );

  const todayStamp = formatLocalDate(new Date());

  const handleDownloadStandaloneHtml = () => {
    const html = buildStandaloneHtml(bundle);
    const filename = `${(bundle.meta.title || '班级事务日历').replace(/[\\/:*?"<>|]/g, '_')}_${todayStamp}.html`;
    triggerFileDownload(html, filename, 'text/html;charset=utf-8');
  };

  const handleDownloadAllIcs = () => {
    const ics = buildIcsContent(bundle.events, bundle.meta.title);
    const filename = `${(bundle.meta.title || '班级事务日历').replace(/[\\/:*?"<>|]/g, '_')}_${todayStamp}.ics`;
    triggerFileDownload(ics, filename, 'text/calendar;charset=utf-8');
  };

  const handleDownloadStaticJson = () => {
    const json = JSON.stringify(bundle, null, 2);
    triggerFileDownload(json, 'events.json', 'application/json;charset=utf-8');
  };

  const handleDownloadConfigJson = () => {
    if (!isCloudConnected) return;
    const json = JSON.stringify(
      {
        supabaseUrl: backendConfig.supabaseUrl,
        supabaseAnonKey: backendConfig.supabaseAnonKey,
      },
      null,
      2
    );
    triggerFileDownload(json, 'config.json', 'application/json;charset=utf-8');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/35 md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="分享日历到群聊"
      onClick={onClose}
    >
      <div
        className="animate-sheet-responsive flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl md:h-full md:max-h-none md:max-w-[540px] md:rounded-none md:rounded-l-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ECEAE4] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#1C1917]">分享给同学们</h2>
            <p className="mt-0.5 text-xs text-[#78716C]">
              {isCloudConnected
                ? '已连接云端数据库 · 同学访问固定短链接即可实时看到你发布的全部日程'
                : '当前为本地模式 · 支持压缩链接、群公告文案或离线单文件分享'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭分享窗口"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#57534E] hover:bg-[#F1EFEA] hover:text-[#1C1917]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b border-[#ECEAE4] bg-[#FAF9F7] px-5 py-2.5">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#ECEAE4] p-1">
            {[
              { id: 'link' as const, label: isCloudConnected ? '固定短链接' : '压缩分享链接', icon: Link2 },
              { id: 'text' as const, label: '群聊播报文案', icon: MessageSquareText },
              { id: 'files' as const, label: '离线网页/导出', icon: Download },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={[
                    'inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all',
                    active
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]',
                  ].join(' ')}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'link' && isCloudConnected && (
            <div className="space-y-4">
              {backendConfig.source === 'local-override' && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs leading-relaxed text-[#92400E]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-2">
                    <p>
                      当前 Supabase 配置仅保存在你的本机浏览器中。要让全班同学打开链接自动读取云端数据，请点击下方下载{' '}
                      <code className="rounded bg-[#FEF3C7] px-1">config.json</code> 并上传至仓库的{' '}
                      <code className="rounded bg-[#FEF3C7] px-1">docs/config.json</code>。
                    </p>
                    <button
                      type="button"
                      onClick={handleDownloadConfigJson}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-[#92400E] shadow-2xs hover:bg-[#FEF9C3]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      下载 config.json
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-[#DCFCE7] bg-[#F0FDF4] p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                  <CheckCircle2 className="h-4 w-4" />
                  同学端永久固定链接（发群置顶即可，后续更新无需重发链接）
                </div>
                <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[#BBF7D0] bg-white px-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-[#1C1917]">
                    {baseStudentUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(baseStudentUrl, '同学端固定链接')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#15803D] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#166534]"
                  >
                    <Copy className="h-3 w-3" />
                    复制
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F7] p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#57534E]">
                  <Lock className="h-3.5 w-3.5" />
                  管理员后台链接（仅自己或班委收藏，需输入密码登录）
                </div>
                <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#E7E5E0] bg-white px-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-[#57534E]">
                    {adminUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(adminUrl, '管理员后台链接')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                  >
                    <Copy className="h-3 w-3" />
                    复制
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onCopy(baseStudentUrl, '同学端固定链接')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  <Copy className="h-4 w-4" />
                  复制同学端链接发群里
                </button>
                <button
                  type="button"
                  onClick={onPreviewStudentView}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-4 py-2.5 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#F5F4F0]"
                >
                  <Eye className="h-4 w-4 text-[#57534E]" />
                  查看同学端
                </button>
              </div>
            </div>
          )}

          {tab === 'link' && !isCloudConnected && (
            <div className="space-y-4">
              {shareInfo.isLocalPreview && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs leading-relaxed text-[#92400E]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">当前处于本地离线预览模式</p>
                    <p className="mt-0.5">
                      在设置或管理登录页接入 Supabase 后，同学将直接通过极短固定链接实时同步；暂不接云端时也可直接复制下方群聊播报文案或导出离线单文件网页发群。
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-medium text-[#1C1917]">链接中包含老师原始通知全文</div>
                  <div className="mt-0.5 text-[11.5px] text-[#78716C]">
                    关闭可缩短约 50% 链接长度，事务较多时建议关闭
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeRawNotice}
                  onClick={() => setIncludeRawNotice((v) => !v)}
                  className={[
                    'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                    includeRawNotice ? 'bg-[#2563EB]' : 'bg-[#D6D3CD]',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-transform',
                      includeRawNotice ? 'translate-x-4' : 'translate-x-0',
                    ].join(' ')}
                  />
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#57534E]">当前共打包 {bundle.events.length} 项事务</span>
                  <span
                    className={[
                      'font-medium tabular-nums',
                      shareInfo.level === 'safe'
                        ? 'text-[#15803D]'
                        : shareInfo.level === 'medium'
                          ? 'text-[#B45309]'
                          : 'text-[#DC2626]',
                    ].join(' ')}
                  >
                    {shareInfo.charCount} 字符 ·{' '}
                    {shareInfo.level === 'safe'
                      ? '微信/QQ 安全畅通'
                      : shareInfo.level === 'medium'
                        ? '较长，建议关闭原文'
                        : '过长，建议改用云端同步或离线网页'}
                  </span>
                </div>

                <textarea
                  readOnly
                  rows={4}
                  value={shareInfo.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="mt-2 w-full rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 font-mono text-xs break-all text-[#44403C] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onCopy(shareInfo.url, '分享链接')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  <Copy className="h-4 w-4" />
                  复制分享链接
                </button>
                <button
                  type="button"
                  onClick={onPreviewStudentView}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-white px-4 py-2.5 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#F5F4F0]"
                >
                  <Eye className="h-4 w-4 text-[#57534E]" />
                  查看同学端
                </button>
              </div>
            </div>
          )}

          {tab === 'text' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#57534E]">可直接粘贴到微信群 / QQ 群公告或群消息</span>
                {!shareInfo.isLocalPreview && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[#1C1917]">
                    <input
                      type="checkbox"
                      checked={attachLinkInText}
                      onChange={(e) => setAttachLinkInText(e.target.checked)}
                      className="rounded border-[#C7C3BB] accent-[#2563EB]"
                    />
                    末尾附带日历链接
                  </label>
                )}
              </div>

              <textarea
                readOnly
                rows={13}
                value={broadcastText}
                className="w-full rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3.5 text-[13px] leading-relaxed text-[#1C1917] focus:border-[#2563EB] focus:outline-none"
              />

              <button
                type="button"
                onClick={() => onCopy(broadcastText, '群聊播报文案')}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#292524]"
              >
                <Copy className="h-4 w-4" />
                一键复制群聊播报文案
              </button>
            </div>
          )}

          {tab === 'files' && (
            <div className="divide-y divide-[#ECEAE4] rounded-2xl border border-[#E7E5E0] bg-white">
              <div className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
                    <FileCode2 className="h-4 w-4 text-[#2563EB]" />
                    导出离线单文件网页 (.html)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    把当前全部事务打包为单个独立 HTML 文件（约 25 KB），断网也能打开交互查看月历、一键复制命名格式并本地勾选完成进度。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadStandaloneHtml}
                  className="shrink-0 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                >
                  下载 HTML
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
                    <CalendarPlus className="h-4 w-4 text-[#0D9488]" />
                    导出手机系统日历 (.ics)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    标准 iCalendar 格式，自动附带截止前 1 天与 2 小时系统闹钟提醒，支持一键导入 iPhone 日历、安卓系统日历与 Outlook。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadAllIcs}
                  className="shrink-0 rounded-xl border border-[#E7E5E0] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  下载 ICS
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
                    <FileJson className="h-4 w-4 text-[#D97706]" />
                    导出数据备份 (events.json)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    导出当前全部日程用于本地留底或迁移，后续随时可在管理后台「设置 → 从 JSON 导入恢复」整库恢复。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadStaticJson}
                  className="shrink-0 rounded-xl border border-[#E7E5E0] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0]"
                >
                  下载 JSON
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
