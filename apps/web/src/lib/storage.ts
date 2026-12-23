/**
 * Brauzer xotirasining YAGONA joyi (F.2.2). Boshqa joyda `localStorage`/`sessionStorage` taqiqlangan (ESLint).
 * Token bu yerga yozilmaydi (A.6, F.4.2) — kalitlar ro'yxatida token yo'q.
 * Xotira yo'q yoki taqiqlangan brauzerda (Safari private, iframe) xatosiz ishlaydi: o'qish `null`, yozish jim.
 */
import { LOCALES, SEGMENTS, type Locale, type Segment } from '@azauto/shared';

/** `system` — operatsion tizim sozlamasi (`prefers-color-scheme`) bo'yicha. */
export const THEMES = ['dark', 'light', 'system'] as const;
export type Theme = (typeof THEMES)[number];

export interface LocalValues {
  locale: Locale;
  theme: Theme;
  sound: boolean;
  menuCollapsed: boolean;
  segment: Segment;
  /** Web Push taklifiga «Keyin» bosilgan vaqt, ms (F.13.5). */
  pushAskedAt: number;
  /**
   * Davomat (namuna rejim, D-01): backend API yo'q — F5 dan keyin ham shu kun saqlansin. Xodimga
   * bog'langan (`userId`), chiqishda o'chiriladi (audit X-4); boshqa kun yoki boshqa xodim — e'tiborsiz.
   */
  attendance: AttendanceRecord;
  /** Mijozlar do'koni (8.3.4): mehmon savatchasi qurilmada; kirgach serverga qo'shiladi. */
  shopCart: ShopCartLine[];
  /** Do'kon OTP limiti uchun qurilma belgisi (8.3.2, `deviceId`). */
  shopDeviceId: string;
}
export type ShopCartLine = { productId: string; qty: number };
export type AttendanceRecord = {
  userId: string;
  /** Mahalliy sana `YYYY-MM-DD`. */
  day: string;
  status: 'in' | 'left';
  /** «09:12». */
  since: string;
};
export type LocalKey = keyof LocalValues;

/**
 * Saqlangan qiymat buzilgan bo'lsa (qo'lda o'zgartirilgan, eski versiya) — `null`.
 * Tekshiruv qo'lda (zod'siz): bu modul boshlang'ich yuklanishda, zod esa ~25 KB gzip (F.16.9).
 */
type Guard<T> = (v: unknown) => v is T;
const oneOf =
  <T extends string>(list: readonly T[]): Guard<T> =>
  (v): v is T =>
    typeof v === 'string' && (list as readonly string[]).includes(v);
const isBoolean: Guard<boolean> = (v): v is boolean => typeof v === 'boolean';
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const localGuards: { [K in LocalKey]: Guard<LocalValues[K]> } = {
  locale: oneOf(LOCALES),
  theme: oneOf(THEMES),
  sound: isBoolean,
  menuCollapsed: isBoolean,
  segment: oneOf(SEGMENTS),
  pushAskedAt: (v): v is number => Number.isInteger(v) && (v as number) >= 0,
  attendance: (v): v is AttendanceRecord =>
    isObject(v) &&
    typeof v.userId === 'string' &&
    typeof v.day === 'string' &&
    (v.status === 'in' || v.status === 'left') &&
    typeof v.since === 'string' &&
    /^\d{2}:\d{2}$/.test(v.since),
  shopCart: (v): v is ShopCartLine[] =>
    Array.isArray(v) &&
    v.length <= 100 &&
    v.every(
      (l) =>
        isObject(l) &&
        typeof l.productId === 'string' &&
        Number.isInteger(l.qty) &&
        (l.qty as number) >= 1 &&
        (l.qty as number) <= 999,
    ),
  shopDeviceId: (v): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100,
};

/** F.11.4: sessiya majburan yopilganda saqlanmay qolgan o'zgarish (parolsiz, faqat maydonlar). */
export type PendingChange = { entity: string; id: string; fields: Record<string, unknown> };
const isPendingChanges: Guard<PendingChange[]> = (v): v is PendingChange[] =>
  Array.isArray(v) &&
  v.every(
    (c) =>
      isObject(c) && typeof c.entity === 'string' && typeof c.id === 'string' && isObject(c.fields),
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

function read<T>(kind: 'local' | 'session', key: string, guard: Guard<T>): T | null {
  const s = area(kind);
  if (!s) return null;
  try {
    const raw = s.getItem(PREFIX + key);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    return guard(value) ? value : null;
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
    return read('local', key, localGuards[key]);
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
    return read('session', 'pendingChanges', isPendingChanges) ?? [];
  },
  setPendingChanges(v: PendingChange[]): void {
    write('session', 'pendingChanges', v);
  },
  clearPendingChanges(): void {
    remove('session', 'pendingChanges');
    remove('session', 'pendingOwner');
  },
  /** Yozuvlar kimniki (xodim id): shu tabda boshqa xodim kirsa ular unga ko'rsatilmaydi. */
  getPendingOwner(): string | null {
    return read('session', 'pendingOwner', (v): v is string => typeof v === 'string' && v !== '');
  },
  setPendingOwner(userId: string): void {
    write('session', 'pendingOwner', userId);
  },
  /**
   * «Yangi buyurtma» qoralamasi (faqat forma maydonlari; token/parol emas) — bosqichlar orasida va
   * F5 da yo'qolmasin. Xodimga bog'langan: boshqa xodim o'qisa `null` va qoralama o'chiriladi.
   * Shaklni chaqiruvchi tekshiradi (`features/orders/draft.ts`).
   */
  getOrderDraft(userId: string): unknown {
    const rec = read('session', 'orderDraft', isObject);
    if (!rec) return null;
    if (rec.owner !== userId) {
      remove('session', 'orderDraft');
      return null;
    }
    return rec.value ?? null;
  },
  setOrderDraft(userId: string, value: unknown): void {
    write('session', 'orderDraft', { owner: userId, value });
  },
  clearOrderDraft(): void {
    remove('session', 'orderDraft');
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
