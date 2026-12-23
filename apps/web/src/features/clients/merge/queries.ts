import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { clientKeys } from '../keys';
import type { ClientCard } from '../types';

export type MergeInput = { primaryId: string; secondaryId: string };

/**
 * 1.15.1: `POST /clients/merge` (`clients.merge`), javob — asosiy kartaning to'liq ko'rinishi.
 * F.5.5: optimistic EMAS. Ikkinchi karta keshi o'chiriladi (u endi savatda), asosiysi javob bilan
 * yangilanadi (F.6.2 `client.merged` qoidasi bilan bir xil), ro'yxatlar bekor qilinadi.
 */
export function useMergeClients() {
  const queryClient = useQueryClient();
  const segment = useSegment();
  return useMutation<ClientCard, ApiError, MergeInput>({
    mutationFn: (body) => api.post<ClientCard>('/clients/merge', { body }),
    onSuccess: (card, input) => {
      queryClient.removeQueries({ queryKey: clientKeys.detail(input.secondaryId) });
      queryClient.setQueryData(clientKeys.detail(card.id), card);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: clientKeys.all(segment) }),
  });
}
