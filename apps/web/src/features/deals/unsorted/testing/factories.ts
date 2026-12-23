import { uuid } from '@/lib/uuid';
import type { DealCard } from '../types';

let seq = 0;

/** Navbat qatori (`GET /deals/unsorted` elementi, board.service `card()` shakli). */
export function makeUnsortedCard(over: Partial<DealCard> = {}): DealCard {
  seq += 1;
  return {
    dealId: uuid(),
    number: seq,
    clientId: uuid(),
    clientName: `Mijoz ${seq}`,
    amount: null,
    needsReply: true,
    lastInboundText: `Salom, savol ${seq}`,
    channel: 'TELEGRAM',
    lastInboundAt: '2026-12-01T10:00:00.000Z',
    lastActivityAt: '2026-12-01T10:00:00.000Z',
    primaryTask: null,
    version: 1,
    ...over,
  };
}

/** `nextCursor` shu qiymatdan boshlanadi: `n` ta qatorni `limit` bo'laklarga bo'ladi (test uchun). */
export function pageOf(cards: DealCard[], cursor: string | null, limit: number) {
  const start = cursor ? Number(cursor) : 0;
  const end = start + limit;
  return {
    items: cards.slice(start, end),
    nextCursor: end < cards.length ? String(end) : null,
  };
}
