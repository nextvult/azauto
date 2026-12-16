import { toSearchText, type Permission } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { logger } from '../../lib/logger.js';
import {
  clientByNumber,
  clientExtras,
  clientsByPhoneKey,
  clientsByText,
  type ClientHit,
} from '../analytics/sources/clients.js';
import { searchOrdersByNumberPrefix } from '../analytics/sources/orders.js';
import { listGlobalSearchProviders } from './search.registry.js';

/** `GET /api/v1/search?q=` (7.6): mijozlar (8 tagacha) va buyurtmalar (4 tagacha). */

export const CLIENT_LIMIT = 8;
export const ORDER_LIMIT = 4;
const TEXT_CANDIDATES = 50;
const ORDER_RE = /^[a-zа-яё]{0,2}\s*#?\s*(\d{1,9})$/i;

type Matched = 'NUMBER' | 'PHONE' | 'TEXT';

export async function globalSearch(actor: Actor, q: string) {
  const trimmed = q.trim();
  const qn = toSearchText(trimmed);
  if (qn.length < 2 && !/^\d{2,}$/.test(trimmed)) {
    return { tooShort: true, clients: [], orders: [] };
  }
  const segment = actor.segment;
  const found = new Map<string, { hit: ClientHit; matchedBy: Matched }>();
  const add = (hits: ClientHit[], matchedBy: Matched) => {
    for (const hit of hits) if (!found.has(hit.id)) found.set(hit.id, { hit, matchedBy });
  };
  const digits = trimmed.replace(/[\s()+-]/g, '');
  const orderM = ORDER_RE.exec(trimmed);
  const [byNumber, byPhone, byText, orders, extra] = await Promise.all([
    /^\d{1,9}$/.test(trimmed) ? clientByNumber(segment, Number(trimmed)) : Promise.resolve([]),
    /^[\d\s()+-]+$/.test(trimmed) && /^\d{9,}$/.test(digits)
      ? clientsByPhoneKey(segment, digits.slice(-9))
      : Promise.resolve([]),
    qn.length >= 2 ? clientsByText(segment, qn, TEXT_CANDIDATES) : Promise.resolve([]),
    orderM
      ? searchOrdersByNumberPrefix(
          segment,
          orderM[1]!,
          actor.permissions.has('orders.readAll') ? null : actor.userId,
          ORDER_LIMIT,
        )
      : Promise.resolve([]),
    runProviders(actor, trimmed, qn),
  ]);
  add(byNumber, 'NUMBER');
  add(byPhone, 'PHONE');
  // Matn nomzodlari: ism `qn` bilan boshlansa oldin, keyin telefoni shu raqamlar bilan tugasa.
  const qDigits = /^\d+$/.test(qn.replace(/ /g, '')) ? qn.replace(/ /g, '') : null;
  const rank = (h: ClientHit) => {
    if (toSearchText(h.name).startsWith(qn)) return 0;
    if (qDigits && h.searchText.split(' ').some((t) => /^\d+$/.test(t) && t.endsWith(qDigits)))
      return 1;
    return 2;
  };
  add(
    byText
      .map((h, i) => ({ h, i, r: rank(h) }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .map((x) => x.h),
    'TEXT',
  );
  const top = [...found.values()].slice(0, CLIENT_LIMIT);
  const ex = await clientExtras(
    top.map((x) => x.hit.id),
    [...new Set(top.flatMap((x) => (x.hit.ownerId ? [x.hit.ownerId] : [])))],
  );
  return {
    tooShort: false,
    clients: top.map(({ hit, matchedBy }) => ({
      id: hit.id,
      number: hit.number,
      name: hit.name,
      avatarUrl: hit.avatarUrl,
      primaryPhone: ex.phones.get(hit.id) ?? null,
      ownerName: hit.ownerId ? (ex.owners.get(hit.ownerId) ?? null) : null,
      matchedBy,
    })),
    orders: orders.map((o) => ({ ...o })),
    ...extra,
  };
}

async function runProviders(
  actor: Actor,
  q: string,
  qn: string,
): Promise<Record<string, unknown[]>> {
  const list = listGlobalSearchProviders().filter(
    (p) => !p.permission || actor.permissions.has(p.permission as Permission),
  );
  const res = await Promise.allSettled(list.map((p) => p.search({ q, qn, actor })));
  const out: Record<string, unknown[]> = {};
  res.forEach((r, i) => {
    const key = list[i]!.key;
    if (r.status === 'fulfilled') out[key] = r.value;
    else {
      logger.error({ err: r.reason, key }, 'qidiruv provayderi xato');
      out[key] = [];
    }
  });
  return out;
}
