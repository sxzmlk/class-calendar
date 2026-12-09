export type EventCategory = 'homework' | 'exam' | 'admin' | 'activity' | 'other';

export type EventPriority = 'high' | 'normal';

export interface SubmissionInfo {
  channel: string;
  url?: string;
  target?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  course?: string;
  category: EventCategory;
  deadlineDate: string; // YYYY-MM-DD (local date)
  deadlineTime?: string; // HH:mm (24h local time)
  startDate?: string; // YYYY-MM-DD (optional, e.g., exam or event start)
  startTime?: string; // HH:mm
  submission: SubmissionInfo;
  namingFormat?: string;
  requirements: string[];
  priority: EventPriority;
  rawNotice?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CalendarMeta {
  title: string;
  subtitle: string;
  updatedAt: number;
}

export interface CalendarBundle {
  version: 1;
  meta: CalendarMeta;
  events: CalendarEvent[];
}

export type LlmProviderId = 'deepseek' | 'qwen' | 'kimi' | 'openai' | 'gemini' | 'custom';

export interface LlmConfig {
  enabled: boolean;
  provider: LlmProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ParseOutput {
  events: CalendarEvent[];
  engine: 'local' | 'llm';
  warnings: string[];
}

export interface CategoryMeta {
  id: EventCategory;
  label: string;
  dotColor: string;
  badgeBg: string;
  badgeText: string;
  borderColor: string;
}

export const CATEGORY_LIST: CategoryMeta[] = [
  {
    id: 'homework',
    label: '作业实验',
    dotColor: '#2563EB',
    badgeBg: '#EFF6FF',
    badgeText: '#1D4ED8',
    borderColor: '#BFDBFE',
  },
  {
    id: 'exam',
    label: '考试答辩',
    dotColor: '#DC2626',
    badgeBg: '#FEF2F2',
    badgeText: '#B91C1C',
    borderColor: '#FECACA',
  },
  {
    id: 'admin',
    label: '班级事务',
    dotColor: '#D97706',
    badgeBg: '#FFFBEB',
    badgeText: '#B45309',
    borderColor: '#FDE68A',
  },
  {
    id: 'activity',
    label: '活动报名',
    dotColor: '#0D9488',
    badgeBg: '#F0FDFA',
    badgeText: '#0F766E',
    borderColor: '#99F6E4',
  },
  {
    id: 'other',
    label: '其他事项',
    dotColor: '#64748B',
    badgeBg: '#F8FAFC',
    badgeText: '#475569',
    borderColor: '#E2E8F0',
  },
];

export const CATEGORY_MAP: Record<EventCategory, CategoryMeta> = Object.fromEntries(
  CATEGORY_LIST.map((item) => [item.id, item])
) as Record<EventCategory, CategoryMeta>;

export function generateShortId(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let result = '';
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      result += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 8; i++) {
      result += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return result;
}
