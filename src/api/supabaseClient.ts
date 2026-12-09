import type {
  CalendarBundle,
  CalendarEvent,
  CalendarMeta,
  EventCategory,
  EventPriority,
} from '../types/event';
import type { BackendConfig } from '../config/backend';

interface DbMetaRow {
  id: number;
  title: string;
  subtitle: string;
  updated_at: number | string;
}

interface DbEventRow {
  id: string;
  title: string;
  course: string | null;
  category: string;
  deadline_date: string;
  deadline_time: string | null;
  start_date: string | null;
  start_time: string | null;
  channel: string;
  url: string | null;
  target: string | null;
  naming_format: string | null;
  requirements: unknown;
  priority: string;
  raw_notice: string | null;
  created_at: number | string;
  updated_at: number | string;
}

export class BackendApiError extends Error {
  status: number;
  unauthorized: boolean;

  constructor(message: string, status: number, unauthorized = false) {
    super(message);
    this.name = 'BackendApiError';
    this.status = status;
    this.unauthorized = unauthorized;
  }
}

function mapCategory(raw: string): EventCategory {
  if (raw === 'homework' || raw === 'exam' || raw === 'admin' || raw === 'activity' || raw === 'other') {
    return raw;
  }
  return 'other';
}

function mapPriority(raw: string): EventPriority {
  return raw === 'high' ? 'high' : 'normal';
}

export function mapDbRowToEvent(row: DbEventRow): CalendarEvent {
  return {
    id: row.id,
    title: row.title,
    course: row.course ?? undefined,
    category: mapCategory(row.category),
    deadlineDate: row.deadline_date ?? '',
    deadlineTime: row.deadline_time ?? undefined,
    startDate: row.start_date ?? undefined,
    startTime: row.start_time ?? undefined,
    submission: {
      channel: row.channel || '见通知原文',
      url: row.url ?? undefined,
      target: row.target ?? undefined,
    },
    namingFormat: row.naming_format ?? undefined,
    requirements: Array.isArray(row.requirements)
      ? row.requirements.map(String).filter(Boolean)
      : [],
    priority: mapPriority(row.priority),
    rawNotice: row.raw_notice ?? undefined,
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

function makeHeaders(cfg: Pick<BackendConfig, 'supabaseAnonKey'>): Record<string, string> {
  const key = cfg.supabaseAnonKey.trim();
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  // Legacy anon keys are JWTs (3 dot-separated segments); new sb_publishable_ keys only need `apikey`
  if (key.split('.').length === 3) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new BackendApiError('连接云端后端超时，请检查网络后重试', 408);
    }
    throw new BackendApiError('无法连接云端数据库，请检查网络或后端地址配置', 0);
  } finally {
    clearTimeout(timer);
  }
}

async function parseErrorResponse(res: Response): Promise<BackendApiError> {
  let message = `后端请求失败 (${res.status})`;
  let unauthorized = res.status === 401;
  try {
    const body = (await res.json()) as { code?: string; message?: string; error?: string; hint?: string };
    const rawMsg = body.message || body.error || '';
    if (body.code === 'PGRST205' || rawMsg.includes('Could not find the table')) {
      message = '云端数据库表尚未初始化，请先在 Supabase SQL Editor 执行 schema.sql 脚本';
    } else if (rawMsg.includes('ADMIN_UNAUTHORIZED')) {
      unauthorized = true;
      message = rawMsg.replace(/^.*ADMIN_UNAUTHORIZED:\s*/, '').trim() || '管理员登录已过期，请重新登录';
    } else if (rawMsg) {
      message = rawMsg;
    }
  } catch {
    // ignore non-json error body
  }
  return new BackendApiError(message, res.status, unauthorized);
}

async function callRpc<T>(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  fnName: string,
  body: Record<string, unknown>
): Promise<T> {
  const res = await fetchWithTimeout(`${cfg.supabaseUrl}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: makeHeaders(cfg),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

/**
 * Public read-only fetch for both Student View and Admin Dashboard.
 */
export async function fetchCloudCalendar(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>
): Promise<CalendarBundle> {
  const headers = makeHeaders(cfg);
  const [metaRes, eventsRes] = await Promise.all([
    fetchWithTimeout(`${cfg.supabaseUrl}/rest/v1/calendar_meta?id=eq.1&select=*`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    }),
    fetchWithTimeout(
      `${cfg.supabaseUrl}/rest/v1/calendar_events?select=*&order=deadline_date.asc,deadline_time.asc`,
      {
        method: 'GET',
        headers,
        cache: 'no-store',
      }
    ),
  ]);

  if (!metaRes.ok) throw await parseErrorResponse(metaRes);
  if (!eventsRes.ok) throw await parseErrorResponse(eventsRes);

  const metaRows = (await metaRes.json()) as DbMetaRow[];
  const eventRows = (await eventsRes.json()) as DbEventRow[];

  const metaRow = metaRows[0];
  const meta: CalendarMeta = {
    title: metaRow?.title || '班级事务日历',
    subtitle: metaRow?.subtitle ?? '',
    updatedAt: Number(metaRow?.updated_at) || Date.now(),
  };

  return {
    version: 1,
    meta,
    events: eventRows.map(mapDbRowToEvent),
  };
}

export async function adminLogin(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  password: string
): Promise<{ ok: true; token: string; expiresAt: number } | { ok: false; error: string }> {
  const data = await callRpc<{ ok?: boolean; token?: string; expiresAt?: number; error?: string }>(
    cfg,
    'admin_login',
    { p_password: password }
  );
  if (data?.ok && data.token) {
    return {
      ok: true,
      token: data.token,
      expiresAt: Number(data.expiresAt) || Date.now() + 7 * 86_400_000,
    };
  }
  return { ok: false, error: data?.error || '密码错误，请重试' };
}

export async function adminCheckSession(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string
): Promise<boolean> {
  try {
    const valid = await callRpc<boolean>(cfg, 'admin_check_session', { p_token: token });
    return Boolean(valid);
  } catch {
    return false;
  }
}

export async function adminLogout(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string
): Promise<void> {
  try {
    await callRpc<void>(cfg, 'admin_logout', { p_token: token });
  } catch {
    // ignore network failure during logout
  }
}

export async function adminChangePassword(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string,
  oldPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  return callRpc<{ ok: boolean; error?: string }>(cfg, 'admin_change_password', {
    p_token: token,
    p_old_password: oldPassword,
    p_new_password: newPassword,
  });
}

export async function adminUpsertEvents(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string,
  events: CalendarEvent[]
): Promise<number> {
  const updatedAt = await callRpc<number>(cfg, 'admin_upsert_events', {
    p_token: token,
    p_events: events,
  });
  return Number(updatedAt) || Date.now();
}

export async function adminDeleteEvent(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string,
  eventId: string
): Promise<number> {
  const updatedAt = await callRpc<number>(cfg, 'admin_delete_event', {
    p_token: token,
    p_event_id: eventId,
  });
  return Number(updatedAt) || Date.now();
}

export async function adminClearEvents(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string
): Promise<number> {
  const updatedAt = await callRpc<number>(cfg, 'admin_clear_events', {
    p_token: token,
  });
  return Number(updatedAt) || Date.now();
}

export async function adminUpdateMeta(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string,
  meta: Pick<CalendarMeta, 'title' | 'subtitle'>
): Promise<number> {
  const updatedAt = await callRpc<number>(cfg, 'admin_update_meta', {
    p_token: token,
    p_title: meta.title,
    p_subtitle: meta.subtitle,
  });
  return Number(updatedAt) || Date.now();
}

export async function adminReplaceAll(
  cfg: Pick<BackendConfig, 'supabaseUrl' | 'supabaseAnonKey'>,
  token: string,
  bundle: CalendarBundle
): Promise<number> {
  const updatedAt = await callRpc<number>(cfg, 'admin_replace_all', {
    p_token: token,
    p_title: bundle.meta.title,
    p_subtitle: bundle.meta.subtitle,
    p_events: bundle.events,
  });
  return Number(updatedAt) || Date.now();
}
