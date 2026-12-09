export interface BackendConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  source: 'runtime-file' | 'build-env' | 'local-override' | 'none';
}

const LOCAL_BACKEND_CONFIG_KEY = 'class_calendar_supabase_config_v1';
const ADMIN_SESSION_TOKEN_KEY = 'class_calendar_admin_session_v1';

export function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '');
}

export function isValidBackendConfig(cfg: { supabaseUrl?: string; supabaseAnonKey?: string } | null): boolean {
  if (!cfg) return false;
  const url = normalizeSupabaseUrl(cfg.supabaseUrl ?? '');
  const key = (cfg.supabaseAnonKey ?? '').trim();
  return /^https:\/\/[a-z0-9.-]+/i.test(url) && key.length >= 20;
}

export function loadLocalBackendOverride(): { supabaseUrl: string; supabaseAnonKey: string } | null {
  try {
    const raw = localStorage.getItem(LOCAL_BACKEND_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { supabaseUrl?: string; supabaseAnonKey?: string };
    if (isValidBackendConfig(parsed)) {
      return {
        supabaseUrl: normalizeSupabaseUrl(parsed.supabaseUrl!),
        supabaseAnonKey: parsed.supabaseAnonKey!.trim(),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLocalBackendOverride(supabaseUrl: string, supabaseAnonKey: string): void {
  try {
    localStorage.setItem(
      LOCAL_BACKEND_CONFIG_KEY,
      JSON.stringify({
        supabaseUrl: normalizeSupabaseUrl(supabaseUrl),
        supabaseAnonKey: supabaseAnonKey.trim(),
      })
    );
  } catch {
    // ignore
  }
}

export function clearLocalBackendOverride(): void {
  try {
    localStorage.removeItem(LOCAL_BACKEND_CONFIG_KEY);
  } catch {
    // ignore
  }
}

export function loadAdminSessionToken(): string | null {
  try {
    const token = localStorage.getItem(ADMIN_SESSION_TOKEN_KEY);
    return token && token.length >= 16 ? token : null;
  } catch {
    return null;
  }
}

export function saveAdminSessionToken(token: string): void {
  try {
    localStorage.setItem(ADMIN_SESSION_TOKEN_KEY, token);
  } catch {
    // ignore
  }
}

export function clearAdminSessionToken(): void {
  try {
    localStorage.removeItem(ADMIN_SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

/**
 * Resolve Supabase backend configuration in priority order:
 * 1. Runtime static `./config.json` (on GitHub Pages / static host — zero rebuild needed!)
 * 2. Build-time Vite env (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`)
 * 3. Browser local override (set by admin in setup wizard for testing before publishing `config.json`)
 */
export async function resolveBackendConfig(): Promise<BackendConfig> {
  if (typeof window !== 'undefined' && window.location.protocol !== 'file:') {
    try {
      const res = await fetch('./config.json', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { supabaseUrl?: string; supabaseAnonKey?: string };
        if (isValidBackendConfig(data)) {
          return {
            supabaseUrl: normalizeSupabaseUrl(data.supabaseUrl!),
            supabaseAnonKey: data.supabaseAnonKey!.trim(),
            source: 'runtime-file',
          };
        }
      }
    } catch {
      // ignore missing config.json
    }
  }

  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (isValidBackendConfig({ supabaseUrl: envUrl, supabaseAnonKey: envKey })) {
    return {
      supabaseUrl: normalizeSupabaseUrl(envUrl!),
      supabaseAnonKey: envKey!.trim(),
      source: 'build-env',
    };
  }

  const localOverride = loadLocalBackendOverride();
  if (localOverride) {
    return {
      ...localOverride,
      source: 'local-override',
    };
  }

  return {
    supabaseUrl: '',
    supabaseAnonKey: '',
    source: 'none',
  };
}
