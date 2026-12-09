import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BackendApiError,
  adminLogin,
  adminUpsertEvents,
  fetchCloudCalendar,
  mapDbRowToEvent,
} from '../supabaseClient';
import { createDemoBundle } from '../../utils/storage';

const CFG = {
  supabaseUrl: 'https://demo-project.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test_key_value',
};

describe('supabaseClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps database event row cleanly to CalendarEvent', () => {
    const ev = mapDbRowToEvent({
      id: 'abc12345',
      title: '实验三报告',
      course: '数据结构',
      category: 'homework',
      deadline_date: '2026-12-18',
      deadline_time: '23:59',
      start_date: null,
      start_time: null,
      channel: '学习通',
      url: 'https://mooc1.chaoxing.com/work/1',
      target: null,
      naming_format: '学号-姓名-实验三',
      requirements: ['PDF格式', '独立完成'],
      priority: 'high',
      raw_notice: '原通知',
      created_at: 1700000000000,
      updated_at: 1700000000500,
    });

    expect(ev.title).toBe('实验三报告');
    expect(ev.submission.channel).toBe('学习通');
    expect(ev.submission.url).toBe('https://mooc1.chaoxing.com/work/1');
    expect(ev.namingFormat).toBe('学号-姓名-实验三');
    expect(ev.requirements).toEqual(['PDF格式', '独立完成']);
    expect(ev.priority).toBe('high');
  });

  it('fetches calendar meta and events in parallel', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('calendar_meta')) {
        return new Response(
          JSON.stringify([{ id: 1, title: '计科2401事务日历', subtitle: '秋季学期', updated_at: 1700000000000 }]),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify([
          {
            id: 'e1',
            title: '填写问卷',
            course: '辅导员',
            category: 'admin',
            deadline_date: '2026-12-10',
            deadline_time: '20:00',
            start_date: null,
            start_time: null,
            channel: '问卷星',
            url: 'https://www.wjx.cn/vm/test.aspx',
            target: null,
            naming_format: null,
            requirements: ['不可漏填'],
            priority: 'high',
            raw_notice: null,
            created_at: 1700000000000,
            updated_at: 1700000000000,
          },
        ]),
        { status: 200 }
      );
    });

    const bundle = await fetchCloudCalendar(CFG);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bundle.meta.title).toBe('计科2401事务日历');
    expect(bundle.events).toHaveLength(1);
    expect(bundle.events[0].submission.channel).toBe('问卷星');
  });

  it('handles admin login success and unauthorized RPC errors cleanly', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, token: 'a'.repeat(48), expiresAt: 1800000000000 }), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ message: 'ADMIN_UNAUTHORIZED: 管理员会话已过期，请重新登录' }),
          { status: 400 }
        )
      );

    const loginRes = await adminLogin(CFG, 'secret123');
    expect(loginRes.ok).toBe(true);
    if (loginRes.ok) {
      expect(loginRes.token).toHaveLength(48);
    }

    const demo = createDemoBundle();
    await expect(adminUpsertEvents(CFG, 'expired-token-value', demo.events)).rejects.toSatisfy(
      (err: unknown) => err instanceof BackendApiError && err.unauthorized
    );
  });
});
