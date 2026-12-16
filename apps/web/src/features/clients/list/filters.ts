import { CLIENT_TABS, type ClientTab } from '@azauto/shared';

// F.8.7 / F.8.5: ro'yxat holati URL query'sida (`?tab=BOUGHT&q=ali&owner=<id>`), havolani
// ulashsa yoki sahifani yangilasa o'sha ko'rinish ochiladi. Saralash backendda qat'iy
// (`lastMessageAt desc nulls last, id`, 1.13.1) — URL'da saralash parametri yo'q.

export type ClientsUrlState = {
  tab: ClientTab;
  /** Qidiruv matni (xom; so'rovga faqat ≥ 2 belgi ketadi, F.5.3). */
  q: string;
  /** Mas'ul filtri (faqat `clients.readAll`, 1.5). */
  ownerId?: string | undefined;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isClientTab(v: string | null): v is ClientTab {
  return v !== null && (CLIENT_TABS as readonly string[]).includes(v);
}

/** Noto'g'ri qiymatlar jimgina tashlanadi (eski/buzuq havola 400 bermasin). */
export function parseClientsUrl(sp: URLSearchParams): ClientsUrlState {
  const tab = sp.get('tab');
  const owner = sp.get('owner');
  return {
    tab: isClientTab(tab) ? tab : 'ALL',
    q: (sp.get('q') ?? '').slice(0, 100),
    ownerId: owner && UUID_RE.test(owner) ? owner : undefined,
  };
}

/** Standart qiymatlar URL'ga yozilmaydi (`ALL`, bo'sh qidiruv). */
export function serializeClientsUrl(s: ClientsUrlState): URLSearchParams {
  const out = new URLSearchParams();
  if (s.tab !== 'ALL') out.set('tab', s.tab);
  if (s.q.trim()) out.set('q', s.q.trim());
  if (s.ownerId) out.set('owner', s.ownerId);
  return out;
}

/** Telefon bo'lagiga o'xshash qidiruv: faqat raqam, bo'shliq, `+`, `-`, qavs (kamida bitta raqam). */
const PHONE_LIKE_RE = /^[\d\s+()-]+$/;
const MIN_MEANINGFUL = 2;

/** B-13: kamida 2 ta harf yoki raqam bormi (`%`, `__`, `<b>` kabi faqat belgilar — yo'q). */
export function isMeaningfulSearch(term: string): boolean {
  return (term.match(/[\p{L}\p{N}]/gu) ?? []).length >= MIN_MEANINGFUL;
}

/**
 * B-01: ro'yxatdagi «+998 90 12…» ko'rinishini nusxalab qidirsa ham topilsin — telefonga o'xshash
 * matndan bo'shliq va belgilar olib tashlanadi (`+998 90 12` → `9989012`). Ism/mashina qidiruvi
 * o'zgarmaydi. Ma'nosiz matn (B-13) — `undefined` (filtr qo'llanmaydi, maydonda ishora chiqadi).
 */
export function toApiSearch(term: string): string | undefined {
  const v = term.trim();
  if (!isMeaningfulSearch(v)) return undefined;
  if (PHONE_LIKE_RE.test(v)) return v.replace(/\D/g, '');
  return v;
}
