import { randomUUID } from 'node:crypto';
import type { Role, Segment } from '@azauto/shared';
import type { Worker } from 'bullmq';
import { startSalesWorkers } from '../src/jobs/sales.js';
import { prisma } from '../src/lib/prisma.js';
import { ensureDefaultWarehouse } from '../src/modules/sales/catalog.service.js';
import { setRate } from '../src/modules/sales/fx.service.js';
import { createProduct } from '../src/modules/sales/products.service.js';
import { registerSales } from '../src/modules/sales/sales.listeners.js';
import { setProductStock } from '../src/modules/sales/stock.service.js';
import { updateSettings } from '../src/modules/settings/settings.service.js';
import type { ProductCreateBody } from '@azauto/shared';
import { actorFor } from './actor.js';
import { lead, seedCrm } from './crm.js';
import { api, bearer, createAndLogin, createUser } from './helpers.js';
import { startTaskTestWorkers } from './tasks.js';

/** 4-modul testlari uchun yordamchilar. */

export function startSalesTestWorkers(): Worker[] {
  registerSales();
  return [...startTaskTestWorkers(), ...startSalesWorkers()];
}

/** Har test `beforeEach`da: bosqichlar va standart ombor. */
export async function seedSales(): Promise<{ warehouseId: string }> {
  adminCache = null;
  await seedCrm();
  const w = await ensureDefaultWarehouse();
  return { warehouseId: w.id };
}

let adminCache: ReturnType<typeof actorFor> | null = null;
export async function adminActor(segment: Segment = 'RETAIL') {
  const u = await createUser({ role: 'ADMIN' });
  adminCache = actorFor(u, segment);
  return adminCache;
}

let codeSeq = 0;
/** Tovar (servis orqali) va ixtiyoriy qoldiq (standart omborda). */
export async function product(
  input: Partial<ProductCreateBody> & { stock?: string; warehouseId?: string } = {},
) {
  const admin = adminCache ?? (await adminActor());
  codeSeq += 1;
  const { stock, warehouseId, ...rest } = input;
  const p = await createProduct(
    { code: `P${codeSeq}`, name: `Tovar ${codeSeq}`, retailPrice: '100000', ...rest },
    admin,
  );
  if (stock !== undefined) {
    const wh =
      warehouseId ??
      (await prisma.warehouse.findFirstOrThrow({ where: { isDefaultRetail: true } })).id;
    await setProductStock(p.id, { items: [{ warehouseId: wh, quantity: stock }] }, admin);
  }
  return p;
}

/** Telefonli mijoz (murojaati bilan). `phone: false` — telefonsiz. */
export async function customer(
  o: {
    segment?: Segment;
    ownerId?: string | null;
    name?: string;
    phone?: boolean;
    vehicle?: string;
    open?: boolean;
  } = {},
) {
  const r = await lead({
    segment: o.segment ?? 'RETAIL',
    name: o.name ?? 'Mijoz',
    ...(o.vehicle ? { vehicle: { model: o.vehicle } } : {}),
    ...(o.open ? { targetStage: 'FIRST' } : {}),
  });
  if (o.ownerId !== undefined) {
    await prisma.client.update({ where: { id: r.client.id }, data: { ownerId: o.ownerId } });
  }
  if (o.phone === false) await prisma.clientPhone.deleteMany({ where: { clientId: r.client.id } });
  return r.client.id;
}

export async function staffLogin(role: Role) {
  return createAndLogin(role);
}

/** API orqali buyurtma (yangi `Idempotency-Key` bilan). */
export function postOrder(
  token: string,
  body: Record<string, unknown>,
  o: { key?: string; segment?: Segment } = {},
) {
  return api()
    .post('/api/v1/orders')
    .set(bearer(token))
    .set('Idempotency-Key', o.key ?? randomUUID())
    .set(o.segment ? { 'X-Segment': o.segment } : {})
    .send(body);
}

export async function rate(value: string) {
  const admin = adminCache ?? (await adminActor());
  await setRate({ rate: value, source: 'MANUAL' }, admin);
}

export async function settings(
  items: Record<string, unknown>,
  scope: 'GLOBAL' | Segment = 'GLOBAL',
) {
  await updateSettings(
    Object.entries(items).map(([key, value]) => ({ key, value, scope })),
    { actorId: null },
  );
}

export const order = (id: string) =>
  prisma.order.findUniqueOrThrow({
    where: { id },
    include: { payments: { orderBy: { createdAt: 'asc' } }, items: true },
  });

export const stockOf = (productId: string, warehouseId: string) =>
  prisma.productStock.findUnique({ where: { productId_warehouseId: { productId, warehouseId } } });

export function resetSalesCaches() {
  adminCache = null;
}
