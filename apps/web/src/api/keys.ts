import type { AuditListQuery, Segment, UserListQuery } from '@azauto/shared';

// F.5.2: query key'lar FAQAT shu fabrikalardan olinadi (qo'lda massiv yozilmaydi).
// Qoida: [modul, (segment), tur, ...parametrlar]. Segmentga bog'liq hamma key'da `segment` bor,
// shunda admin segmentni almashtirganda eski keshdan noto'g'ri ma'lumot ko'rinmaydi (F.9.5).
// `dealKeys` va `clientKeys` feature'larda (features/deals, features/clients) yoziladi.

/** `undefined` maydonlarni olib tashlaydi: `{ q: undefined }` va `{}` bir xil key beradi (F.5.2). */
export function cleanParams<T extends object>(p: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(p) as Array<keyof T>) {
    if (p[k] !== undefined) out[k] = p[k];
  }
  return out;
}

export const authKeys = {
  me: ['auth', 'me'] as const,
  sessions: ['auth', 'sessions'] as const,
};

export const settingsKeys = {
  all: ['settings'] as const,
  public: ['settings', 'public'] as const,
};

export type UserListFilters = Partial<UserListQuery>;
export const userKeys = {
  all: ['users'] as const,
  list: (f: UserListFilters) => ['users', 'list', cleanParams(f)] as const,
  detail: (id: string) => ['users', 'detail', id] as const,
  sessions: (id: string) => ['users', 'detail', id, 'sessions'] as const,
};

export const pipelineKeys = {
  all: (s: Segment) => ['pipeline', s] as const,
  stages: (s: Segment) => ['pipeline', s, 'stages'] as const,
};

// Qo'shimcha maydonlar segmentdan mustaqil: `?all=true` bilan hammasi olinadi, har birida
// `segment` maydoni bor (F.4.4.3 / bootQueries). Shuning uchun key'da segment yo'q.
export const customFieldKeys = {
  all: ['custom-fields'] as const,
};

export type AuditListFilters = Partial<AuditListQuery>;
export const auditKeys = {
  all: ['audit'] as const,
  list: (f: AuditListFilters) => ['audit', 'list', cleanParams(f)] as const,
};
