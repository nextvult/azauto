// Service worker mantiqi — SOF funksiyalar (F.13.2, F.13.5): `sw.ts` ularni chaqiradi, birlik testlari
// shu faylni brauzersiz tekshiradi (T30). Bu fayl SW ichida ham yig'iladi, shuning uchun `@/` importi yo'q.

/** `vite-plugin-pwa` (`injectManifest`) `self.__WB_MANIFEST` o'rniga qo'yadigan yozuv. */
export type PrecacheEntry = string | { url: string; revision?: string | null };

/** F.10.3: navigatsiya yiqilsa beriladigan statik sahifa (`public/offline.html`). */
export const OFFLINE_URL = '/offline.html';
export const CACHE_PREFIX = 'azauto-precache';

/** Precache yozuvi: `path` — so'rov yo'li, `key` — keshdagi kalit (revision bilan, yangilansa almashadi). */
export type PrecacheItem = { path: string; key: string };

/** Fayl nomida xeshi yo'q (revision bor) yozuvlar keshda `?__rev=` bilan saqlanadi. */
function keyFor(path: string, revision: string | null | undefined): string {
  return revision ? `${path}?__rev=${encodeURIComponent(revision)}` : path;
}

/**
 * Manifestdan precache ro'yxati. Oflayn sahifa manifestda bo'lmasa ham qo'shiladi (F.10.3 — u
 * har doim precache'da bo'lishi shart). Takroriy yo'l — birinchisi qoladi.
 */
export function buildPrecacheList(
  manifest: readonly PrecacheEntry[],
  origin: string,
): PrecacheItem[] {
  const seen = new Set<string>();
  const out: PrecacheItem[] = [];
  for (const e of manifest) {
    const url = typeof e === 'string' ? e : e.url;
    const revision = typeof e === 'string' ? null : (e.revision ?? null);
    const u = new URL(url, `${origin}/`);
    if (u.origin !== origin || seen.has(u.pathname)) continue;
    seen.add(u.pathname);
    out.push({ path: u.pathname, key: keyFor(u.pathname, revision) });
  }
  if (!seen.has(OFFLINE_URL)) out.push({ path: OFFLINE_URL, key: OFFLINE_URL });
  return out;
}

/** Kesh nomi manifest mazmunidan: deploy o'zgarsa yangi nom, eskisi `activate` da o'chiriladi. */
export function cacheNameFor(items: readonly PrecacheItem[]): string {
  let h = 0x811c9dc5;
  for (const ch of items.map((i) => i.key).join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${CACHE_PREFIX}-${h.toString(36)}`;
}

/** Eski precache keshlari (o'chiriladi). Boshqa keshlarga tegilmaydi. */
export function staleCaches(names: readonly string[], current: string): string[] {
  return names.filter((n) => n.startsWith(`${CACHE_PREFIX}-`) && n !== current);
}

/**
 * - `bypass` — SW aralashmaydi (`respondWith` yo'q): API, Socket.IO, boshqa sayt, GET bo'lmagan,
 *   precache'da yo'q fayl. Shu sabab API javoblari hech qachon SW keshiga tushmaydi (F.13.2).
 * - `navigate` — tarmoq, yiqilsa oflayn sahifa.
 * - `precache` — keshdan (yo'q bo'lsa tarmoq).
 */
export type RouteDecision = 'bypass' | 'navigate' | 'precache';

export type RequestLike = { url: string; method: string; mode: string };

/** F.13.2: `/api/*` va `/socket.io/*` SW `fetch` ushlagichidan istisno. */
export function isExcludedPath(pathname: string): boolean {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/socket.io' ||
    pathname.startsWith('/socket.io/')
  );
}

export function classifyRequest(
  req: RequestLike,
  origin: string,
  precached: ReadonlyMap<string, string>,
): RouteDecision {
  if (req.method !== 'GET') return 'bypass';
  let u: URL;
  try {
    u = new URL(req.url);
  } catch {
    return 'bypass';
  }
  if (u.origin !== origin || isExcludedPath(u.pathname)) return 'bypass';
  if (req.mode === 'navigate') return 'navigate';
  return precached.has(u.pathname) ? 'precache' : 'bypass';
}

/**
 * Bildirishnoma bosilganda ochiladigan yo'l: faqat shu saytdagi yo'l (ochiq yo'naltirish bo'lmasin).
 * Noto'g'ri bo'lsa — `/`.
 */
export function safePath(url: unknown, origin: string): string {
  if (typeof url !== 'string' || !url) return '/';
  try {
    const u = new URL(url, `${origin}/`);
    if (u.origin !== origin) return '/';
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return '/';
  }
}

export type PushNotice = {
  title: string;
  options: { body: string; tag?: string; data: { url: string } };
};

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

/**
 * Push payloadi → bildirishnoma. Backend (3.17.5): `{ title, body, url, tag, ts }`; F.13.5 shakli
 * `{ title, body, tag, data: { clientId, url } }` ham qabul qilinadi. `title` yo'q bo'lsa — `null`.
 */
export function pushToNotice(payload: unknown, origin: string): PushNotice | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  const title = str(p.title);
  if (!title) return null;
  const data = p.data && typeof p.data === 'object' ? (p.data as Record<string, unknown>) : {};
  const tag = str(p.tag);
  return {
    title,
    options: {
      body: str(p.body) ?? '',
      ...(tag ? { tag } : {}),
      data: { url: safePath(str(p.url) ?? data.url, origin) },
    },
  };
}

export type WindowClientLike = { visibilityState?: string; focused?: boolean };

/** F.13.5: CRM oynasi ochiq va ko'rinib turgan bo'lsa push ko'rsatilmaydi (ovoz/belgi yetarli). */
export function hasVisibleClient(clients: readonly WindowClientLike[]): boolean {
  return clients.some((c) => c.visibilityState === 'visible');
}

/** `notificationclick`: fokusdagi, bo'lmasa ko'rinib turgan, bo'lmasa birinchi oyna. */
export function pickWindowClient<T extends WindowClientLike>(clients: readonly T[]): T | undefined {
  return (
    clients.find((c) => c.focused) ??
    clients.find((c) => c.visibilityState === 'visible') ??
    clients[0]
  );
}

/** Sahifa ↔ SW xabarlari. */
export const SW_MESSAGES = { skipWaiting: 'SKIP_WAITING', navigate: 'NAVIGATE' } as const;

export function isSkipWaitingMessage(data: unknown): boolean {
  return (
    !!data &&
    typeof data === 'object' &&
    (data as { type?: unknown }).type === SW_MESSAGES.skipWaiting
  );
}
