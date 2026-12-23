// F.6.2 (tz/12 jadvali): `receipt.*` va `order.*` → «To'lovlar» keshi bekor. Payload'da segment yo'q,
// shuning uchun `['payments']` prefiksi (faqat faol so'rovlar qayta olinadi).
// `order.*`: yangi buyurtma bog'lanmagan cheklarni qayta solishtiradi (4.11.3), bekor qilingan
// buyurtma esa bog'lash tanlovidan chiqadi.
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { paymentsKeys } from './keys';

const invalidate = (_p: unknown, ctx: RealtimeContext) => ctx.invalidate(paymentsKeys.root);

export function registerPaymentsRealtime(): () => void {
  return registerRealtimeHandlers({
    'receipt.created': invalidate,
    'receipt.confirmed': invalidate,
    'receipt.updated': invalidate,
    'order.created': invalidate,
    'order.updated': invalidate,
    'order.delivered': invalidate,
    'order.cancelled': invalidate,
    'order.payment_changed': invalidate,
    'order.wholesale_stage_changed': invalidate,
  });
}
