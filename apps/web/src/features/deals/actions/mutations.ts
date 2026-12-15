import type { ClientCreateBody } from '@azauto/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSegment } from '@/app/segmentStore';
import { isApiError, type ApiError } from '@/api/errors';
import {
  createClient,
  loseDeal,
  markDealUnread,
  patchDeal,
  reopenDeal,
  spamDeal,
  winDeal,
  type LoseBody,
  type SpamReason,
} from '../api';
import { findCard, invalidateBoard, patchCard, restoreBoard, snapshotBoard } from '../board/cache';
import { dealKeys } from '../keys';
import type { Deal } from '../types';

// Yopish amallari (`win`, `lose`, `spam`, `reopen`) va yaratish OPTIMISTIC EMAS (F.5.5): tugma band,
// server javobi kutiladi. `version` yuborish paytida keshdagi kartochkadan olinadi: 409 `CONFLICT`
// dan keyin doska qayta yuklangach, oynadagi qayta urinish yangi `version` bilan ketadi.

/** Kartochka keshda yo'q bo'lsa (masalan doska yangilanib ketgan) — chaqiruvchi bergan qiymat. */
function useVersionOf() {
  const qc = useQueryClient();
  const segment = useSegment();
  return (dealId: string, fallback: number) =>
    findCard(qc, segment, dealId)?.card.version ?? fallback;
}

/** Amal tugagach (xato bo'lsa ham) doska, ustunlar, navbat va karta qayta olinadi. */
function useAfterAction() {
  const qc = useQueryClient();
  const segment = useSegment();
  return async (dealId: string) => {
    await Promise.all([
      invalidateBoard(qc, segment),
      qc.invalidateQueries({ queryKey: dealKeys.unsortedAll(segment) }),
      qc.invalidateQueries({ queryKey: dealKeys.detail(segment, dealId) }),
    ]);
  };
}

type Target = { dealId: string; version: number };

function useDealMutation<V extends Target>(fn: (v: V & { version: number }) => Promise<Deal>) {
  const versionOf = useVersionOf();
  const after = useAfterAction();
  return useMutation<Deal, ApiError, V>({
    meta: { silent: true },
    mutationFn: (v) => fn({ ...v, version: versionOf(v.dealId, v.version) }),
    onSettled: (_d, _e, v) => after(v.dealId),
  });
}

export function useWinDeal() {
  return useDealMutation<Target & { amount?: string }>(({ dealId, version, amount }) =>
    winDeal(dealId, { version, ...(amount ? { amount } : {}) }),
  );
}

export function useLoseDeal() {
  return useDealMutation<Target & Omit<LoseBody, 'version'>>(({ dealId, ...body }) =>
    loseDeal(dealId, body),
  );
}

export function useSpamDeal() {
  return useDealMutation<Target & { reason: SpamReason; comment?: string }>(({ dealId, ...body }) =>
    spamDeal(dealId, body),
  );
}

export function useReopenDeal() {
  return useDealMutation<Target & { reason: string }>(({ dealId, ...body }) =>
    reopenDeal(dealId, body),
  );
}

/** 1.7.6: summa (`PATCH /deals/:id`). Oynadan — server javobi kutiladi. */
export function usePatchDealAmount() {
  return useDealMutation<Target & { amount: string | null }>(({ dealId, version, amount }) =>
    patchDeal(dealId, { amount, version }),
  );
}

/**
 * 1.7.7 «Javob kerak» — OPTIMISTIC (F.5.5). Kichik mustaqil belgi: 409 `CONFLICT` bo'lsa keshdagi
 * yozuv yangilangach BIR MARTA avtomatik qayta yuboriladi (F.5.5, 4-band).
 */
export function useMarkUnread() {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<
    Deal,
    ApiError,
    { dealId: string },
    { previous: ReturnType<typeof snapshotBoard> }
  >({
    meta: { silent: true },
    mutationFn: async ({ dealId }) => {
      try {
        return await markDealUnread(dealId);
      } catch (e) {
        if (!isApiError(e) || e.code !== 'CONFLICT') throw e;
        await invalidateBoard(qc, segment);
        return markDealUnread(dealId);
      }
    },
    onMutate: async ({ dealId }) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: dealKeys.boards(segment) }),
        qc.cancelQueries({ queryKey: dealKeys.stages(segment) }),
      ]);
      const previous = snapshotBoard(qc, segment);
      patchCard(qc, segment, dealId, { needsReply: true });
      return { previous };
    },
    onSuccess: (deal) => {
      patchCard(qc, segment, deal.id, { needsReply: deal.needsReply, version: deal.version });
    },
    onError: (_e, _v, ctx) => {
      if (ctx) restoreBoard(qc, ctx.previous);
    },
    onSettled: () => invalidateBoard(qc, segment),
  });
}

/** 1.13.3: yangi mijoz va murojaat (`OPEN`, 1-bosqich). */
export function useCreateClient() {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<{ id: string }, ApiError, ClientCreateBody>({
    meta: { silent: true },
    mutationFn: (body) => createClient(body),
    onSuccess: () => invalidateBoard(qc, segment),
  });
}
