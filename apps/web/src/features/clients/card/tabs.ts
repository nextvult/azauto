/**
 * Kartaning ichki sahifalari (tablar) URL'da: `/clients/:id` — «Mijoz» (asosiy), qolganlari
 * `/clients/:id/<slug>`. F5 va «orqaga» o'sha tabni ochadi. Oyna rejimida (`ClientCardDialog`) tab
 * mahalliy holatda qoladi.
 */
export type CardTab =
  'main' | 'vehicles' | 'shop' | 'purchases' | 'complaints' | 'requests' | 'history' | 'extra';

const SLUGS: Record<Exclude<CardTab, 'main'>, string> = {
  vehicles: 'cars',
  shop: 'shop',
  purchases: 'purchases',
  complaints: 'complaints',
  requests: 'requests',
  history: 'history',
  extra: 'extra',
};

const BY_SLUG = new Map<string, CardTab>(
  Object.entries(SLUGS).map(([tab, slug]) => [slug, tab as CardTab]),
);

/** URL bo'lagi → tab; bo'lak yo'q — «main», noma'lum — `null`. */
export function tabFromSlug(slug: string | undefined): CardTab | null {
  if (!slug) return 'main';
  return BY_SLUG.get(slug) ?? null;
}

/** Tab yo'li: `/clients/<id>` yoki `/clients/<id>/<slug>`. */
export function cardTabPath(clientId: string, tab: CardTab): string {
  return tab === 'main' ? `/clients/${clientId}` : `/clients/${clientId}/${SLUGS[tab]}`;
}

/** `?open=chat` — telefonda chat ustuni ochiladi (bildirishnomalar shu bilan havola yasaydi, B-11). */
export const opensChat = (search: string): boolean =>
  new URLSearchParams(search).get('open') === 'chat';
