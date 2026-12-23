import type { Segment } from '@azauto/shared';
import { getCurrentSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { removeDealFromUnsorted, unsortedKey } from './cache';

/** Hodisadagi segment (server qo'shadi); bo'lmasa — joriy segment (admin tanlagani yoki xodimniki). */
function segmentOf(payload: { segment?: Segment } | undefined): Segment | undefined {
  return payload?.segment ?? getCurrentSegment() ?? useAuthStore.getState().user?.segment;
}

function refresh(ctx: RealtimeContext, payload?: { segment?: Segment }): void {
  const segment = segmentOf(payload);
  if (segment) ctx.invalidate(unsortedKey(segment));
}

/**
 * F.6.2: «Yangi kelganlar» uchun hodisa → kesh qoidalari. Asosiy sessiya `realtime/handlers` da
 * chaqiradi (socket ulanganda); qaytgan funksiya hammasini o'chiradi.
 *
 * - `deal.accepted`: qator keshdan olinadi (boshqa xodim olgan bo'lsa ham — jimgina yo'qoladi);
 *   `unsortedCount` (doska keshi, menyu sanog'i) — doska/badge qatlamining ishi, bu yerda tegilmaydi.
 * - yangi murojaat / mas'ul o'zgarishi / yopilish / qayta ochilish / forma: bekor qilish
 *   (coalesce 300 ms — ketma-ket hodisalar bitta so'rov bo'ladi).
 */
export function registerUnsortedRealtime(): () => void {
  return registerRealtimeHandlers({
    'deal.created': (p, ctx) => {
      // Faqat navbatga tushadigan murojaat (`UNSORTED`); holat kelmasa ehtiyot uchun bekor qilinadi.
      if (p.status === undefined || p.status === 'UNSORTED') refresh(ctx, p);
    },
    'deal.accepted': (p, ctx) => {
      const segment = segmentOf(p);
      if (segment) removeDealFromUnsorted(ctx.queryClient, segment, p.dealId);
    },
    'deal.closed': (p, ctx) => refresh(ctx, p),
    'deal.reopened': (p, ctx) => refresh(ctx, p),
    'form.submitted': (p, ctx) => refresh(ctx, p),
    'client.assigned': (p, ctx) => refresh(ctx, p),
    'client.trashed': (p, ctx) => refresh(ctx, p),
    'client.restored': (p, ctx) => refresh(ctx, p),
    'client.merged': (_p, ctx) => refresh(ctx),
    'client.segment_moved': (p, ctx) => {
      // Mijoz ikki segment orasida: ikkalasining navbati o'zgaradi.
      for (const segment of [p.from, p.to]) ctx.invalidate(unsortedKey(segment));
    },
  });
}
