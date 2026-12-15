import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { clientKeys } from '../keys';

// F.6.2: hodisa → mijoz kartasi keshi. Standart — bekor qilish: `detail(id)` prefiksi kartani,
// tarixni, shikoyat va so'rovlarni birga qamraydi; faqat ekranda ochiq bo'lganlari qayta so'raladi
// (F.6.2.4), 300 ms ichida birlashtiriladi (F.6.2.1). Tahrirlanayotgan maydon ustidan yozilmasligini
// karta o'zi ta'minlaydi (forma `draft`, F.6.2.6). Ro'yxat/doska qoidalari — F4-Royxat va deals.
// Ulanishi: app qatlamida `registerClientCardRealtime()` (asosiy sessiya).

const invalidateCard = (ctx: RealtimeContext, clientId: string) =>
  ctx.invalidate(clientKeys.detail(clientId));

export function registerClientCardRealtime(): () => void {
  return registerRealtimeHandlers({
    'client.updated': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'client.assigned': ({ clientIds }, ctx) => {
      for (const id of clientIds) invalidateCard(ctx, id);
    },
    'client.segment_moved': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'client.merged': ({ primaryId, secondaryId }, ctx) => {
      // Ikkinchi karta endi yo'q: keshdan olib tashlanadi; ochiq bo'lsa karta asosiysiga o'tadi.
      ctx.queryClient.removeQueries({ queryKey: clientKeys.detail(secondaryId) });
      invalidateCard(ctx, primaryId);
    },
    'client.trashed': ({ clientIds }, ctx) => {
      for (const id of clientIds) invalidateCard(ctx, id);
    },
    'client.restored': ({ clientIds }, ctx) => {
      for (const id of clientIds) invalidateCard(ctx, id);
    },
    // Faol murojaat va yopilganlar bloki (F.6.2: «ochiq karta bo'lsa detail bekor»).
    'deal.created': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'deal.stage_changed': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'deal.accepted': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'deal.closed': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'deal.reopened': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'deal.primary_task_changed': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
    'form.submitted': ({ clientId }, ctx) => invalidateCard(ctx, clientId),
  });
}
