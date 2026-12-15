import {
  templateCreateBody,
  templateOrderBody,
  templatePatchBody,
  type TemplateCreateBody,
  type TemplatePatchBody,
} from '@azauto/shared';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { conversationKeys } from '../keys';
import type { QuickReply, QuickRepliesResponse, RenderedQuickReply } from '../types';

// F.3 / F.5.3: sof API funksiyalari va hook'lar. Yo'llar: apps/api/src/modules/conversations/conversations.routes.ts
// (`/templates`). Tana yuborishdan oldin shared sxema bilan `parse` qilinadi (F.4.6).

export const TEMPLATES_PATH = '/templates';
/** Ro'yxat kichik, serverda keshlanadi; `/` menyusi uchun F5-Chat ham shu hook'ni ishlatadi. */
const QUICK_REPLIES_STALE_MS = 60_000;

/**
 * Tayyor javoblar (joriy segment uchun: `segment = joriy` yoki ikkalasi), `position` tartibida.
 * Hamma CRM rollari o'qiy oladi; tahrir `templates.manage`.
 */
export function useQuickRepliesQuery(enabled = true): UseQueryResult<QuickReply[], ApiError> {
  const segment = useSegment();
  return useQuery<QuickReply[], ApiError>({
    queryKey: conversationKeys.quickReplies(segment),
    queryFn: async ({ signal }) =>
      (await api.get<QuickRepliesResponse>(TEMPLATES_PATH, { signal })).items,
    staleTime: QUICK_REPLIES_STALE_MS,
    enabled,
  });
}

/** F.5.3: mutatsiya `onSettled` da ro'yxatni bekor qiladi; toast chaqiruvchida. */
function useInvalidateQuickReplies() {
  const qc = useQueryClient();
  const segment = useSegment();
  return () => qc.invalidateQueries({ queryKey: conversationKeys.quickReplies(segment) });
}

export function useCreateQuickReply() {
  const invalidate = useInvalidateQuickReplies();
  return useMutation<QuickReply, ApiError, TemplateCreateBody>({
    mutationFn: (input) =>
      api.post<QuickReply>(TEMPLATES_PATH, { body: templateCreateBody.parse(input) }),
    onSettled: invalidate,
  });
}

export function useUpdateQuickReply() {
  const invalidate = useInvalidateQuickReplies();
  return useMutation<QuickReply, ApiError, { id: string; patch: TemplatePatchBody }>({
    mutationFn: ({ id, patch }) =>
      api.patch<QuickReply>(`${TEMPLATES_PATH}/${id}`, { body: templatePatchBody.parse(patch) }),
    onSettled: invalidate,
  });
}

export function useDeleteQuickReply() {
  const invalidate = useInvalidateQuickReplies();
  return useMutation<void, ApiError, string>({
    mutationFn: (id) => api.delete<void>(`${TEMPLATES_PATH}/${id}`),
    onSettled: invalidate,
  });
}

/** `PUT /templates/order` — to'liq tartib (id'lar ro'yxati). */
export function useReorderQuickReplies() {
  const invalidate = useInvalidateQuickReplies();
  return useMutation<void, ApiError, string[]>({
    mutationFn: (ids) =>
      api.put<void>(`${TEMPLATES_PATH}/order`, { body: templateOrderBody.parse({ ids }) }),
    onSettled: invalidate,
  });
}

/**
 * `POST /templates/:id/render` (2.12.5): o'zgaruvchilar mijoz ma'lumoti bilan to'ldiriladi.
 * Natija chat yozish maydoniga qo'yiladi (F5-Chat).
 */
export function useRenderQuickReply() {
  return useMutation<RenderedQuickReply, ApiError, { id: string; clientId: string }>({
    mutationFn: ({ id, clientId }) =>
      api.post<RenderedQuickReply>(`${TEMPLATES_PATH}/${id}/render`, { body: { clientId } }),
  });
}
