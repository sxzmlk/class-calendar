import { describe, expect, it } from 'vitest';
import { buildIcsContent } from '../icsExport';
import {
  buildGroupBroadcastText,
  buildShareUrl,
  decodeShareBundle,
  encodeShareBundle,
  extractShareTokenFromHash,
} from '../share';
import { buildStandaloneHtml } from '../standaloneExport';
import { createDemoBundle } from '../storage';

const REF_DATE = new Date(2026, 11, 9, 10, 0, 0);

describe('share compression & serialization', () => {
  it('round-trips a calendar bundle losslessly with and without rawNotice', () => {
    const bundle = createDemoBundle(REF_DATE);

    const tokenCompact = encodeShareBundle(bundle, { includeRawNotice: false });
    const decodedCompact = decodeShareBundle(tokenCompact);
    expect(decodedCompact).not.toBeNull();
    expect(decodedCompact?.meta.title).toBe(bundle.meta.title);
    expect(decodedCompact?.events).toHaveLength(3);
    expect(decodedCompact?.events[0].submission.url).toBe('https://www.wjx.cn/vm/demo2026.aspx');
    expect(decodedCompact?.events[0].rawNotice).toBeUndefined();

    const tokenFull = encodeShareBundle(bundle, { includeRawNotice: true });
    const decodedFull = decodeShareBundle(tokenFull);
    expect(decodedFull?.events[0].rawNotice).toContain('寒假离校去向统计表');
    expect(tokenCompact.length).toBeLessThan(tokenFull.length);
  });

  it('builds share URL and extracts token safely from hash', () => {
    const bundle = createDemoBundle(REF_DATE);
    const info = buildShareUrl(bundle, {
      includeRawNotice: false,
      baseUrl: 'https://class-cal.example.com/',
    });
    expect(info.isLocalPreview).toBe(false);
    expect(info.level).toBe('safe');
    const hash = info.url.slice(info.url.indexOf('#'));
    const token = extractShareTokenFromHash(hash);
    expect(token).not.toBeNull();
    expect(decodeShareBundle(token!)?.events).toHaveLength(3);
  });

  it('returns null gracefully on corrupted share payloads', () => {
    expect(decodeShareBundle('not-valid-zlib-data')).toBeNull();
    expect(extractShareTokenFromHash('#other=123')).toBeNull();
  });

  it('formats readable WeChat/QQ group broadcast text', () => {
    const bundle = createDemoBundle(REF_DATE);
    const text = buildGroupBroadcastText(bundle, {
      shareUrl: 'https://class-cal.example.com/#s=abc',
      now: REF_DATE,
    });
    expect(text).toContain('【班级事务日历】最新事务汇总');
    expect(text).toContain('寒假离校去向统计表填写');
    expect(text).toContain('学号-姓名-实验三报告');
    expect(text).toContain('https://class-cal.example.com/#s=abc');
  });
});

describe('ICS & Standalone HTML export', () => {
  it('generates RFC 5545 VCALENDAR with events and alarms', () => {
    const bundle = createDemoBundle(REF_DATE);
    const ics = buildIcsContent(bundle.events, bundle.meta.title);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('SUMMARY:[辅导员] 寒假离校去向统计表填写');
    expect(ics).toContain('TRIGGER:-P1D');
    expect(ics).toContain('URL:https://www.wjx.cn/vm/demo2026.aspx');
  });

  it('builds a self-contained offline HTML snapshot containing embedded events', () => {
    const bundle = createDemoBundle(REF_DATE);
    const html = buildStandaloneHtml(bundle);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('寒假离校去向统计表填写');
    expect(html).toContain('https://www.wjx.cn/vm/demo2026.aspx');
  });
});
