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

export { isMeaningfulSearch, toApiSearch } from '@/lib/searchTerm';
