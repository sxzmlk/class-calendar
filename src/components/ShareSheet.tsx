import {
  CalendarPlus,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileJson,
  Info,
  Link2,
  MessageSquareText,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CalendarBundle } from '../types/event';
import { formatLocalDate } from '../utils/dateUtils';
import { buildIcsContent, triggerFileDownload } from '../utils/icsExport';
import { buildGroupBroadcastText, buildShareUrl } from '../utils/share';
import { buildStandaloneHtml } from '../utils/standaloneExport';

interface ShareSheetProps {
  bundle: CalendarBundle;
  onClose: () => void;
  onPreviewStudentView: () => void;
  onCopy: (text: string, label: string) => void;
}

type ShareTab = 'link' | 'text' | 'files';

export function ShareSheet({ bundle, onClose, onPreviewStudentView, onCopy }: ShareSheetProps) {
  const [tab, setTab] = useState<ShareTab>('link');
  const [includeRawNotice, setIncludeRawNotice] = useState(false);
  const [attachLinkInText, setAttachLinkInText] = useState(true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const shareInfo = useMemo(
    () => buildShareUrl(bundle, { includeRawNotice }),
    [bundle, includeRawNotice]
  );

  const broadcastText = useMemo(
    () =>
      buildGroupBroadcastText(bundle, {
        shareUrl: attachLinkInText && !shareInfo.isLocalPreview ? shareInfo.url : undefined,
      }),
    [bundle, attachLinkInText, shareInfo]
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
              纯前端零服务器方案 · 同学打开后进入清爽只读视图，可勾选各自完成进度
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
              { id: 'link' as const, label: '压缩分享链接', icon: Link2 },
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
          {tab === 'link' && (
            <div className="space-y-4">
              {shareInfo.isLocalPreview && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs leading-relaxed text-[#92400E]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">当前处于本地预览地址</p>
                    <p className="mt-0.5">
                      本地链接仅当前电脑可打开。将本项目静态文件免费托管到 Vercel / Cloudflare Pages / GitHub Pages
                      后，这里的分享链接即可直接发到微信和 QQ 群；现在也可直接切到「群聊播报文案」或「离线网页/导出」发送给同学。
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
                        : '过长，建议改用离线网页或 events.json'}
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
                  预览同学视角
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
                    把当前全部事务打包为一个独立 HTML 文件（约 25 KB），无需服务器。发到 QQ 群或微信文件后，同学双击打开即可交互查看月历、一键复制命名格式并本地勾选完成进度。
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
                    标准 iCalendar 格式，自动附带截止前 1 天与 2 小时系统闹钟提醒，支持一键导入 iPhone 日历、华为/小米日历与 Outlook。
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
                    导出静态托管数据 (events.json)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    用于本地备份，或直接上传到静态托管仓库的 <code className="rounded bg-[#F2F0EB] px-1">public/data/events.json</code>，即可让同学们永远通过同一个极短的固定网址访问最新日历。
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
