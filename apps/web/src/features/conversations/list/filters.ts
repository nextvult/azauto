import { CHANNELS, INBOX_FILTERS, type Channel, type InboxFilter } from '@azauto/shared';
import type { InboxFilters } from '../types';

// Filtr holati URL query'sida (havolani ulashsa bo'ladi, F.8.5 naqshi): `?filter=MINE&q=ali&owner=none&channel=TELEGRAM`.

export type InboxFilterState = {
  filter: InboxFilter;
  q: string;
  /** Faqat `clients.readAll`: uuid yoki `none`. */
  owner: string | null;
  channel: Channel | null;
};

export const DEFAULT_FILTER: InboxFilter = 'ALL';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseFilters(params: URLSearchParams): InboxFilterState {
  const filter = params.get('filter');
  const channel = params.get('channel');
  const owner = params.get('owner');
  return {
    filter: INBOX_FILTERS.find((f) => f === filter) ?? DEFAULT_FILTER,
    q: params.get('q') ?? '',
    owner: owner === 'none' || (owner && UUID_RE.test(owner)) ? owner : null,
    channel: CHANNELS.find((c) => c === channel) ?? null,
  };
}

export function serializeFilters(s: InboxFilterState): URLSearchParams {
  const p = new URLSearchParams();
  if (s.filter !== DEFAULT_FILTER) p.set('filter', s.filter);
  if (s.q) p.set('q', s.q);
  if (s.owner) p.set('owner', s.owner);
  if (s.channel) p.set('channel', s.channel);
  return p;
}

/**
 * So'rov filtrlari. `q` faqat qidiruv faol bo'lganda (kamida 2 belgi, F.5.3); `ownerId` faqat admin
 * uchun (operatorda server e'tiborsiz qoldiradi, lekin keshga ham kirmasin).
 */
export function toRequestFilters(
  s: InboxFilterState,
  o: { term: string; searchEnabled: boolean; canFilterOwner: boolean },
): InboxFilters {
  return {
    ...(s.filter !== DEFAULT_FILTER ? { filter: s.filter } : {}),
    ...(o.searchEnabled ? { q: o.term } : {}),
    ...(o.canFilterOwner && s.owner ? { ownerId: s.owner } : {}),
    ...(s.channel ? { channel: s.channel } : {}),
  };
}

export function hasActiveFilters(s: InboxFilterState): boolean {
  return s.filter !== DEFAULT_FILTER || !!s.q || !!s.owner || !!s.channel;
}
