// F.6.2 (tz/12): `shop.order_*` (8-modul) → do'kon buyurtmalari ro'yxati va ochiq buyurtma bekor.
// Payload'da segment yo'q — `['shop']` prefiksi (faqat faol so'rovlar qayta olinadi).
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { shopKeys } from './keys';

const invalidate = (_p: unknown, ctx: RealtimeContext) => ctx.invalidate(shopKeys.root);

export function registerShopRealtime(): () => void {
  return registerRealtimeHandlers({
    'shop.order_created': invalidate,
    'shop.order_status_changed': invalidate,
    'shop.order_cancelled': invalidate,
  });
}
