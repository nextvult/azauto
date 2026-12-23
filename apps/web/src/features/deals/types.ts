import type { BoardQuery, DealStatus, Segment } from '@azauto/shared';

// Backend javob turlari (apps/api/src/modules/deals). Shared'da javob sxemalari yo'q
// (docs/frontend-sorovlar.md №1), shuning uchun backend DTO'siga aynan mos holda shu yerda.

/** Doska filtri (URL'da saqlanadi): `boardQuery` (shared) bilan bir xil. */
export type BoardFilters = Partial<BoardQuery>;

/** «Yangi kelganlar» filtri (`unsortedQuery`: limit, cursor — kursorni `useInfiniteList` o'zi qo'yadi). */
export type UnsortedFilters = { limit?: number };

/** Kartochkadagi asosiy vazifa (board.service `card`): 3-modul ulanguncha `null`. */
export type CardPrimaryTask = { dueAt: string | null; isOverdue: boolean };

/** Doska kartochkasi (board.service `card()`): `GET /deals/board`, `/board/stages/:id`, `/unsorted`. */
export type DealCard = {
  dealId: string;
  number: number;
  clientId: string;
  clientName: string;
  /** Pul — satr (`"125000.00"`), number ga aylantirilmaydi (A.4.5). */
  amount: string | null;
  needsReply: boolean;
  lastInboundText: string | null;
  channel: string | null;
  lastInboundAt: string | null;
  lastActivityAt: string;
  primaryTask: CardPrimaryTask | null;
  version: number;
};

/** Ustun bloki (board.service `block()`): faqat oxirgi 30 kun soni va summasi + birinchi sahifa. */
export type BoardColumnBlock = {
  count: number;
  sumUzs: string;
  /** 30 kundan eski murojaatlar soni (`?old=true` bilan ochiladi). */
  oldCount: number;
  items: DealCard[];
  nextCursor: string | null;
};

export type BoardStageColumn = BoardColumnBlock & { stageId: string };

/** `GET /deals/board` javobi. `won`/`lost`/`closed` faqat `includeClosed=true` da. */
export type BoardResponse = {
  stages: BoardStageColumn[];
  unsortedCount: number;
  noTaskCount: number;
  won?: BoardColumnBlock;
  lost?: BoardColumnBlock;
  closed?: { wonCount: number; lostCount: number };
};

/** `GET /deals/board/stages/:stageId` va `GET /deals/unsorted` sahifasi. */
export type DealCardPage = { items: DealCard[]; nextCursor: string | null };

/** `deals.service` `dealView()` — `GET /deals/:id` va hamma amal javobi. */
export type Deal = {
  id: string;
  number: number;
  clientId: string;
  segment: Segment;
  status: DealStatus;
  stageId: string | null;
  vehicleId: string | null;
  amount: string | null;
  wonAmount: string | null;
  needsReply: boolean;
  note: string | null;
  lostReasonCode: string | null;
  lostComment: string | null;
  spamReason: 'AD_SPAM' | 'WRONG_CHAT' | null;
  closedAt: string | null;
  stageChangedAt: string | null;
  stageChangedManuallyAt: string | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  primaryTask: { id: string; dueAt: string | null; isOverdue: boolean } | null;
};

/** Yopilgan ustunlar (`includeClosed`) uchun maxsus `stageId` qiymatlari. */
export type ClosedColumnId = 'WON' | 'LOST';
