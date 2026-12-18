import { env } from '../../config/env.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { registerClientMergeHook, type ClientMergeContext } from '../clients/merge.service.js';
import { registerPaymentProvider, testPaymentProvider } from './invoices.service.js';
import { recalcClientPurchases } from './orders.core.js';
import { createManualFromDeal } from './orders.lifecycle.js';
import './pricelists.service.js';
import { registerProductImport } from './products.import.js';
import { VEHICLE_TREE_KEY } from './products.service.js';

/** 4-modul tinglovchilari (4.18): `deal.won`, `client.trashed/restored`, merge hook (4.17.3). */

/** Merge hook (4.17.3): ikkinchi kartaning sotuv yozuvlari asosiyga o'tadi. */
export async function mergeSalesHook({
  tx,
  primaryId,
  secondaryId,
  dealMoves,
}: ClientMergeContext): Promise<void> {
  const move = { where: { clientId: secondaryId }, data: { clientId: primaryId } };
  await tx.order.updateMany(move);
  await tx.quote.updateMany(move);
  await tx.invoice.updateMany(move);
  await tx.paymentReceipt.updateMany(move);
  await tx.priceListFile.updateMany(move);
  await tx.crossSellOffer.updateMany(move);
  for (const m of dealMoves) {
    await tx.order.updateMany({ where: { dealId: m.fromDealId }, data: { dealId: m.toDealId } });
  }
  // 1C qarz snapshot'i: asosiy kartada bo'lmasa ko'chiriladi, aks holda ikkinchisi o'chiriladi.
  const sec = await tx.clientExternalBalance.findUnique({ where: { clientId: secondaryId } });
  if (sec) {
    const prim = await tx.clientExternalBalance.findUnique({ where: { clientId: primaryId } });
    await tx.clientExternalBalance.delete({ where: { clientId: secondaryId } });
    if (!prim) await tx.clientExternalBalance.create({ data: { ...sec, clientId: primaryId } });
  }
  await tx.order.updateMany({ where: { clientId: primaryId }, data: { clientHidden: false } });
  await recalcClientPurchases(tx, primaryId);
  await recalcClientPurchases(tx, secondaryId);
}

let registered = false;

export function registerSales(): void {
  if (registered) return;
  registered = true;
  if (env.NODE_ENV !== 'production') registerPaymentProvider(testPaymentProvider);
  registerProductImport();
  registerClientMergeHook('4.sales', mergeSalesHook);

  // 4.16.4: savatdagi mijoz buyurtmalari ro'yxatdan yashiriladi (shu tranzaksiyada).
  domainEvents.on(
    'client.trashed',
    async (p, ctx) => {
      await (ctx.tx ?? prisma).order.updateMany({
        where: { clientId: { in: p.clientIds } },
        data: { clientHidden: true },
      });
    },
    { id: '4.orders.client_trashed', mode: 'sync' },
  );
  domainEvents.on(
    'client.restored',
    async (p, ctx) => {
      await (ctx.tx ?? prisma).order.updateMany({
        where: { clientId: { in: p.clientIds } },
        data: { clientHidden: false },
      });
    },
    { id: '4.orders.client_restored', mode: 'sync' },
  );
  // 4.17.1: qo'lda «Sotildi» → `MANUAL` buyurtma (asinxron, idempotent).
  domainEvents.on(
    'deal.won',
    async (p) => {
      await createManualFromDeal({
        dealId: p.dealId,
        clientId: p.clientId,
        amount: p.amount ?? null,
        manual: p.manual,
        closedAt: p.closedAt,
      });
    },
    { id: '4.orders.manual_won', mode: 'async' },
  );
  // 4.5.5.3: «Marka → Model» keshi tovar o'zgarganda bekor qilinadi.
  domainEvents.on(
    'product.changed',
    async () => {
      await redis.del(VEHICLE_TREE_KEY);
    },
    { id: '4.products.vehicle_tree', mode: 'afterCommit' },
  );
}
