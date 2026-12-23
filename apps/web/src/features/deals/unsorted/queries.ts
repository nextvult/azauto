import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Segment } from '@azauto/shared';
import { errorMessage, isApiError, type ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useInfiniteList } from '@/lib/infinite';
import { toast } from '@/ui';
import { dealKeys } from '../keys';
import { acceptDeal, assignClients, listStaff, UNSORTED_PAGE_SIZE, UNSORTED_PATH } from './api';
import { removeDealFromUnsorted, unsortedKey } from './cache';
import { unsortedStaffKeys } from './keys';
import type { AcceptedDeal, AssignResult, DealCard, DealCardPage, StaffOption } from './types';
import type { AssignInput } from './api';

/** F.5.1: `deals/unsorted` — 15 s (socket bilan ham yangilanadi). */
const UNSORTED_STALE_MS = 15_000;
const STAFF_STALE_MS = 5 * 60_000;

/** Qator allaqachon navbatda yo'q bo'lgan xatolar: ro'yxat serverga moslanadi. */
const GONE_CODES: ReadonlySet<string> = new Set([
  'DEAL_ALREADY_TAKEN',
  'DEAL_NOT_FOUND',
  'DEAL_INVALID_STATUS',
]);

/** Sahifalarni tekislaydi (takroriy `dealId` — birinchisi qoladi). */
export function flattenCards(pages: readonly DealCardPage[] | undefined): DealCard[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: DealCard[] = [];
  for (const page of pages) {
    for (const card of page.items) {
      if (seen.has(card.dealId)) continue;
      seen.add(card.dealId);
      out.push(card);
    }
  }
  return out;
}

/** F.5.4: kursorli ro'yxat, `lastActivityAt asc` (eng uzoq kutgan tepada — server tartibi). */
export function useUnsortedList(segment: Segment) {
  const query = useInfiniteList<DealCard>({
    queryKey: dealKeys.unsorted(segment, {}),
    path: UNSORTED_PATH,
    limit: UNSORTED_PAGE_SIZE,
    staleTime: UNSORTED_STALE_MS,
  });
  const items = flattenCards(query.data?.pages);
  return { query, items };
}

/**
 * Qabul qilish (F.5.5: optimistic EMAS — poyga, server javobi kutiladi, tugma band).
 * Har qator uchun alohida «band» holati: bir necha qatorni ketma-ket bosish mumkin.
 * - muvaffaqiyat: qator keshdan olinadi, toast, doska ham yangilanadi (murojaat 1-bosqichga o'tdi);
 * - `DEAL_ALREADY_TAKEN` (va qator yo'qolgan boshqa kodlar): xato toast («Mijozni X oldi»),
 *   qator olinadi va ro'yxat serverga moslanadi.
 */
export function useAcceptDeal() {
  const { t } = useTranslation('dealsUnsorted');
  const qc = useQueryClient();
  const segment = useSegment();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const setBusy = useCallback((dealId: string, busy: boolean) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (busy) next.add(dealId);
      else next.delete(dealId);
      return next;
    });
  }, []);

  const mutation = useMutation<AcceptedDeal, ApiError, string>({
    mutationFn: acceptDeal,
    onMutate: (dealId) => setBusy(dealId, true),
    onSuccess: (_deal, dealId) => {
      removeDealFromUnsorted(qc, segment, dealId);
      toast.success(t('accept.success'));
      // Murojaat doskada 1-bosqichga tushdi; `unsortedCount` ham o'zgardi.
      void qc.invalidateQueries({ queryKey: dealKeys.all(segment) });
    },
    onError: (e, dealId) => {
      if (isApiError(e) && GONE_CODES.has(e.code)) {
        removeDealFromUnsorted(qc, segment, dealId);
        void qc.invalidateQueries({ queryKey: unsortedKey(segment) });
      }
      toast.error(errorMessage(e));
    },
    onSettled: (_d, _e, dealId) => setBusy(dealId, false),
  });

  const { mutate } = mutation;
  const accept = useCallback((dealId: string) => mutate(dealId), [mutate]);
  return { accept, pending };
}

/** `clients.assign`: server javobi kutiladi (F.5.5). Muvaffaqiyatda navbat va doska yangilanadi. */
export function useAssignClients() {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<AssignResult, ApiError, AssignInput>({
    mutationFn: assignClients,
    onSettled: () => qc.invalidateQueries({ queryKey: dealKeys.all(segment) }),
  });
}

/** Tayinlash oynasi ochilganda xodimlar (`users.read` yoki `users.readBasic`). */
export function useAssignableStaff(enabled: boolean) {
  return useQuery<StaffOption[], ApiError>({
    queryKey: unsortedStaffKeys.all,
    queryFn: ({ signal }) => listStaff(signal),
    staleTime: STAFF_STALE_MS,
    enabled,
  });
}
