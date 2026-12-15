import type { Segment } from '@azauto/shared';
import { uuid } from '@/lib/uuid';
import type { BoardColumnBlock, BoardResponse, BoardStageColumn, Deal, DealCard } from '../types';

// Test fabrikalari: shakl backend DTO'siga aynan mos (board.service `card()`, deals.service `dealView()`).

let seq = 0;
const next = () => ++seq;

/** Har chaqiruvda biroz eskiroq vaqt: ro'yxat tartibi (`lastActivityAt desc`) bilan mos. */
const BASE_TIME = Date.parse('2026-12-10T12:00:00.000Z');

export function makeDealCard(over: Partial<DealCard> = {}): DealCard {
  const n = next();
  return {
    dealId: uuid(),
    number: 1000 + n,
    clientId: uuid(),
    clientName: `Mijoz ${n}`,
    amount: null,
    needsReply: false,
    lastInboundText: null,
    channel: null,
    lastInboundAt: null,
    lastActivityAt: new Date(BASE_TIME - n * 60_000).toISOString(),
    primaryTask: null,
    version: 1,
    ...over,
  };
}

export function makeBlock(items: DealCard[] = [], over: Partial<BoardColumnBlock> = {}) {
  return {
    count: items.length,
    sumUzs: '0.00',
    oldCount: 0,
    items,
    nextCursor: null,
    ...over,
  } satisfies BoardColumnBlock;
}

export function makeStageColumn(
  stageId: string,
  items: DealCard[] = [],
  over: Partial<BoardColumnBlock> = {},
): BoardStageColumn {
  return { stageId, ...makeBlock(items, over) };
}

export function makeBoard(
  stages: BoardStageColumn[],
  over: Partial<BoardResponse> = {},
): BoardResponse {
  return { stages, unsortedCount: 0, noTaskCount: 0, ...over };
}

export function makeDeal(over: Partial<Deal> & { segment?: Segment } = {}): Deal {
  const now = new Date(BASE_TIME).toISOString();
  return {
    id: uuid(),
    number: 1000 + next(),
    clientId: uuid(),
    segment: 'RETAIL',
    status: 'OPEN',
    stageId: null,
    vehicleId: null,
    amount: null,
    wonAmount: null,
    needsReply: false,
    note: null,
    lostReasonCode: null,
    lostComment: null,
    spamReason: null,
    closedAt: null,
    stageChangedAt: now,
    stageChangedManuallyAt: null,
    lastActivityAt: now,
    createdAt: now,
    updatedAt: now,
    version: 2,
    primaryTask: null,
    ...over,
  };
}
