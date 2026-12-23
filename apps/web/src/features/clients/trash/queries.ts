import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useFlatItems, useInfiniteList } from '@/lib/infinite';
import { clientKeys } from '../keys';
import type { ClientCard, TrashedClient } from '../types';

/** A.5.2 standarti (`paginationQuery`): 50. */
export const TRASH_PAGE_SIZE = 50;
const TRASH_STALE_MS = 15_000;

/** 1.13.5: `GET /clients/trash` — oxirgi 30 kunda o'chirilganlar (`clients.trash`). */
export function useTrashList() {
  const segment = useSegment();
  const query = useInfiniteList<TrashedClient>({
    queryKey: clientKeys.trash(segment, {}),
    path: '/clients/trash',
    limit: TRASH_PAGE_SIZE,
    staleTime: TRASH_STALE_MS,
  });
  const items = useFlatItems(query.data);
  return { query, items };
}

/** `POST /clients/:id/restore` — javob tiklangan karta. F.5.5: optimistic EMAS. */
export function useRestoreClient() {
  const queryClient = useQueryClient();
  const segment = useSegment();
  return useMutation<ClientCard, ApiError, string>({
    mutationFn: (id) => api.post<ClientCard>(`/clients/${id}/restore`),
    onSuccess: (card) => queryClient.setQueryData(clientKeys.detail(card.id), card),
    onSettled: () => queryClient.invalidateQueries({ queryKey: clientKeys.all(segment) }),
  });
}
