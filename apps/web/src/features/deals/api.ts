import type { ClientCreateBody, SPAM_REASONS } from '@azauto/shared';
import { api } from '@/api/client';
import { cleanParams } from '@/api/keys';
import type { BoardFilters, BoardResponse, Deal, DealCardPage } from './types';

// Murojaat (deal) API chaqiruvlari (apps/api/src/modules/deals/deals.routes.ts). Komponentlar
// bularni to'g'ridan-to'g'ri emas, faqat hook'lar orqali chaqiradi (F.5.3).
// `X-Segment` ni client o'zi qo'yadi (F.9.3) — segment bu yerda yuborilmaydi.

/** Filtrdagi `false` yuborilmaydi: backend uchun «yo'q» bilan bir xil, URL ham qisqa. */
function boardQuery(f: BoardFilters): Record<string, unknown> {
  return cleanParams({
    ownerId: f.ownerId,
    q: f.q,
    noTask: f.noTask ? true : undefined,
    includeClosed: f.includeClosed ? true : undefined,
  });
}

export function fetchBoard(filters: BoardFilters, signal?: AbortSignal): Promise<BoardResponse> {
  return api.get<BoardResponse>('/deals/board', { query: boardQuery(filters), signal });
}

/** 1.6.3: bitta ustun (stageId yoki `WON`/`LOST`), sahifa 20 ta (backend `BOARD_PAGE`). */
export function fetchBoardColumn(
  stageId: string,
  params: BoardFilters & { old?: boolean; cursor?: string | undefined },
  signal?: AbortSignal,
): Promise<DealCardPage> {
  return api.get<DealCardPage>(`/deals/board/stages/${encodeURIComponent(stageId)}`, {
    query: { ...boardQuery(params), old: params.old ? true : undefined, cursor: params.cursor },
    signal,
  });
}

const dealPath = (id: string, action?: string) =>
  `/deals/${encodeURIComponent(id)}${action ? `/${action}` : ''}`;

/** `GET /deals/:id` (vazifa/chatdan yopish oynasi uchun: `version` kerak). */
export function fetchDeal(id: string, signal?: AbortSignal): Promise<Deal> {
  return api.get<Deal>(dealPath(id), { signal });
}

export function changeDealStage(id: string, body: { stageId: string; version: number }) {
  return api.patch<Deal>(dealPath(id, 'stage'), { body });
}

export function winDeal(id: string, body: { amount?: string; version: number }) {
  return api.post<Deal>(dealPath(id, 'win'), { body });
}

export type LoseBody = {
  reasonCode: string;
  comment?: string;
  productText?: string;
  version: number;
};
export function loseDeal(id: string, body: LoseBody) {
  return api.post<Deal>(dealPath(id, 'lose'), { body });
}

export type SpamReason = (typeof SPAM_REASONS)[number];
export function spamDeal(
  id: string,
  body: { reason: SpamReason; comment?: string; version: number },
) {
  return api.post<Deal>(dealPath(id, 'spam'), { body });
}

export function reopenDeal(id: string, body: { reason: string; version: number }) {
  return api.post<Deal>(dealPath(id, 'reopen'), { body });
}

/** 1.7.7: tana yo'q (`dealIdRequest`). */
export function markDealUnread(id: string) {
  return api.post<Deal>(dealPath(id, 'mark-unread'));
}

export function patchDeal(
  id: string,
  body: { amount?: string | null; vehicleId?: string | null; version: number },
) {
  return api.patch<Deal>(dealPath(id), { body });
}

/** 1.13.3: javob — mijoz kartasi; bizga faqat `id` kerak. */
export function createClient(body: ClientCreateBody) {
  return api.post<{ id: string }>('/clients', { body });
}

/** `GET /users` (`users.readBasic`): `userBasicSelect` shakli. */
export type OwnerOption = { id: string; name: string; isActive: boolean };
const OWNERS_PAGE = 100;
const OWNERS_MAX_PAGES = 20;

export async function fetchOwners(signal?: AbortSignal): Promise<OwnerOption[]> {
  const out: OwnerOption[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < OWNERS_MAX_PAGES; i++) {
    const page = await api.get<{ items: OwnerOption[]; nextCursor: string | null }>('/users', {
      query: { isActive: true, limit: OWNERS_PAGE, cursor },
      signal,
    });
    out.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return out;
}
