/**
 * Brauzer xotirasining YAGONA joyi (F.2.2). Boshqa joyda `localStorage`/`sessionStorage` taqiqlangan (ESLint).
 * Token bu yerga yozilmaydi (A.6, F.4.2) — kalitlar ro'yxatida token yo'q.
 * Xotira yo'q yoki taqiqlangan brauzerda (Safari private, iframe) xatosiz ishlaydi: o'qish `null`, yozish jim.
 */
import { LOCALES, SEGMENTS, type Locale, type Segment } from '@azauto/shared';
import { z } from 'zod';

export const THEMES = ['dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];

export interface LocalValues {
  locale: Locale;
  theme: Theme;
  sound: boolean;
  menuCollapsed: boolean;
  segment: Segment;
  /** Web Push taklifiga «Keyin» bosilgan vaqt, ms (F.13.5). */
  pushAskedAt: number;
}
export type LocalKey = keyof LocalValues;

/** Saqlangan qiymat buzilgan bo'lsa (qo'lda o'zgartirilgan, eski versiya) — `null`. */
const localSchemas: { [K in LocalKey]: z.ZodType<LocalValues[K]> } = {
  locale: z.enum(LOCALES),
  theme: z.enum(THEMES),
  sound: z.boolean(),
  menuCollapsed: z.boolean(),
  segment: z.enum(SEGMENTS),
  pushAskedAt: z.number().int().nonnegative(),
};

/** F.11.4: sessiya majburan yopilganda saqlanmay qolgan o'zgarish (parolsiz, faqat maydonlar). */
export type PendingChange = { entity: string; id: string; fields: Record<string, unknown> };
const pendingChangesSchema = z.array(
  z.object({ entity: z.string(), id: z.string(), fields: z.record(z.string(), z.unknown()) }),
);

const PREFIX = 'azauto.';

function area(kind: 'local' | 'session'): Storage | null {
  try {
    const s = kind === 'local' ? window.localStorage : window.sessionStorage;
    // Ba'zi brauzerlarda obyekt bor, lekin yozish taqiqlangan — bir marta sinab ko'ramiz.
    const probe = `${PREFIX}__probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

function read<T>(kind: 'local' | 'session', key: string, schema: z.ZodType<T>): T | null {
  const s = area(kind);
  if (!s) return null;
  try {
    const raw = s.getItem(PREFIX + key);
    if (raw === null) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function write(kind: 'local' | 'session', key: string, value: unknown): void {
  const s = area(kind);
  if (!s) return;
  try {
    s.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Kvota tugagan — sozlama saqlanmaydi, ilova ishlashda davom etadi.
  }
}

function remove(kind: 'local' | 'session', key: string): void {
  const s = area(kind);
  if (!s) return;
  try {
    s.removeItem(PREFIX + key);
  } catch {
    // e'tiborsiz
  }
}

export const storage = {
  get<K extends LocalKey>(key: K): LocalValues[K] | null {
    return read('local', key, localSchemas[key]);
  },
  set<K extends LocalKey>(key: K, value: LocalValues[K]): void {
    write('local', key, value);
  },
  remove(key: LocalKey): void {
    remove('local', key);
  },
};

/** sessionStorage — faqat F.11.4 (kiritilmay qolgan o'zgarishlar) uchun. */
export const sessionStore = {
  getPendingChanges(): PendingChange[] {
    return read('session', 'pendingChanges', pendingChangesSchema) ?? [];
  },
  setPendingChanges(v: PendingChange[]): void {
    write('session', 'pendingChanges', v);
  },
  clearPendingChanges(): void {
    remove('session', 'pendingChanges');
  },
};

/** Test uchun: ilova kalitlarini tozalash (`resetAppState`). */
export function clearAppStorage(): void {
  for (const kind of ['local', 'session'] as const) {
    const s = area(kind);
    if (!s) continue;
    for (const k of Object.keys(s)) if (k.startsWith(PREFIX)) s.removeItem(k);
  }
}
