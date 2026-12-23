// F.6.2: 4-modul hodisalari (tz/06 4.18) → buyurtmalar keshi. Hodisa `admins`, `segment:WHOLESALE`
// va `user:{sellerId}` xonalariga keladi (4.3); payload'da segment bo'lmasa ikkala segment bekor.
// «Tegishli ro'yxat va ochiq buyurtma bekor» (F.6.2 jadvali): ro'yxat, sanoq, optom doskasi va shu
// buyurtma tafsiloti, mijoz kartasidagi «Xaridlar». Tovar qidiruvi va mijoz keshlari buyurtma hodisasida qayta olinmaydi.
import { SEGMENTS, type Segment } from '@azauto/shared';
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { orderKeys } from './keys';

function segmentsOf(p: Record<string, unknown>): readonly Segment[] {
  return p.segment === 'RETAIL' || p.segment === 'WHOLESALE' ? [p.segment] : SEGMENTS;
}

function invalidateOrders(ctx: RealtimeContext, p: Record<string, unknown>): void {
  const id = typeof p.orderId === 'string' ? p.orderId : null;
  for (const s of segmentsOf(p)) {
    ctx.invalidate(orderKeys.lists(s));
    ctx.invalidate(orderKeys.countsAll(s));
    ctx.invalidate(orderKeys.boards(s));
    ctx.invalidate(orderKeys.purchasesAll(s));
    if (id) {
      ctx.invalidate(orderKeys.detail(s, id));
      ctx.invalidate(orderKeys.readyMessage(s, id));
    }
  }
}

const onOrder = (p: Record<string, unknown>, ctx: RealtimeContext) => invalidateOrders(ctx, p);

export function registerOrdersRealtime(): () => void {
  return registerRealtimeHandlers({
    'order.created': onOrder,
    'order.updated': onOrder,
    'order.delivered': onOrder,
    'order.cancelled': onOrder,
    'order.payment_changed': onOrder,
    'order.wholesale_stage_changed': onOrder,
    'invoice.created': onOrder,
    'invoice.paid': onOrder,
    'invoice.refunded': onOrder,
    // Tovar narxi/qoldig'i va kurs — yangi buyurtma oynasidagi qidiruv va kurs.
    'stock.changed': (_p, ctx) => {
      for (const s of SEGMENTS) ctx.invalidate(orderKeys.productsAll(s));
    },
    'product.changed': (_p, ctx) => {
      for (const s of SEGMENTS) ctx.invalidate(orderKeys.productsAll(s));
    },
    'exchange_rate.changed': (_p, ctx) => ctx.invalidate(orderKeys.rate),
  });
}
