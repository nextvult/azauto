import {
  SHOP_ORDER_TRANSITIONS,
  normalizeLogin,
  type ShopAccountPutBody,
  type ShopOrderStatusCode,
} from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import {
  type Prisma,
  isUniqueViolation,
  prisma,
  transaction,
  uniqueViolationTarget,
} from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { cancelLinkedOrder, decodeCursor, encodeCursor } from './common.js';
import { publish8, segmentRooms } from './shop.events.js';
import { bufferStream, createFileFromStream, publicFileUrl } from '../files/files.service.js';
import { money } from '../sales/money.js';
import { getSetting } from '../settings/settings.service.js';
import { dropAccountState, revokeAllSessions } from './shop.auth.js';

/** Do'kon — xodim tomoni (8.3.1, 8.3.3, 8.3.7). */

const meta = (a: Actor) => ({ actorId: a.userId, ip: a.ip, requestId: a.requestId });

// --- Buyurtmalar ---

function adminView(
  o: Awaited<ReturnType<typeof prisma.shopOrder.findFirstOrThrow>>,
  prefix: string,
  clientName?: string,
) {
  return {
    id: o.id,
    number: `${prefix}${o.number}`,
    client: { id: o.clientId, name: clientName ?? null },
    totalUzs: money(o.totalUzs),
    totalUsd: o.totalUsd ? money(o.totalUsd) : null,
    deliveryMethod: o.deliveryMethod,
    address: o.address,
    comment: o.comment,
    status: o.status,
    isTest: o.isTest,
    orderId: o.orderId,
    items: o.items,
    createdAt: o.createdAt,
    version: o.version,
  };
}

export async function listOrders(
  actor: Actor,
  q: {
    status?: ShopOrderStatusCode | undefined;
    q?: string | undefined;
    cursor?: string | undefined;
    limit: number;
  },
) {
  const prefix = await getSetting('shop.orderPrefix');
  const c = decodeCursor(q.cursor);
  // `S12`, `s12` va `12` bir xil topiladi; prefiks sozlamadan, shuning uchun RegExp emas.
  const raw = q.q?.trim() ?? '';
  const digits =
    prefix && raw.toLowerCase().startsWith(prefix.toLowerCase()) ? raw.slice(prefix.length) : raw;
  const num = /^\d{1,9}$/.test(digits) ? Number(digits) : NaN;
  const and: Prisma.ShopOrderWhereInput[] = [];
  if (q.q) {
    const clientIds = (
      await prisma.client.findMany({
        where: { name: { contains: q.q, mode: 'insensitive' }, segment: actor.segment },
        select: { id: true },
        take: 200,
      })
    ).map((x) => x.id);
    and.push({
      OR: [
        ...(Number.isInteger(num) && num > 0 ? [{ number: num }] : []),
        { clientId: { in: clientIds } },
      ],
    });
  }
  // Qidiruv va kursor ikkalasi ham `OR` — ustma-ust yozilmasligi uchun `AND` ichida.
  if (c) and.push({ OR: [{ createdAt: { lt: c.at } }, { createdAt: c.at, id: { lt: c.id } }] });
  const rows = await prisma.shopOrder.findMany({
    where: {
      segment: actor.segment,
      ...(q.status ? { status: q.status } : {}),
      ...(and.length ? { AND: and } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
  });
  const page = rows.slice(0, q.limit);
  const names = new Map(
    (
      await prisma.client.findMany({
        where: { id: { in: page.map((r) => r.clientId) } },
        select: { id: true, name: true },
      })
    ).map((x) => [x.id, x.name]),
  );
  const last = page.at(-1);
  return {
    items: page.map((r) => adminView(r, prefix, names.get(r.clientId))),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}

export async function getOrder(actor: Actor, id: string) {
  const o = await prisma.shopOrder.findFirst({ where: { id, segment: actor.segment } });
  if (!o) throw new AppError('NOT_FOUND');
  const c = await prisma.client.findUnique({ where: { id: o.clientId }, select: { name: true } });
  return adminView(o, await getSetting('shop.orderPrefix'), c?.name);
}

export async function setOrderStatus(
  actor: Actor,
  id: string,
  body: { status: ShopOrderStatusCode; version: number },
) {
  const o = await prisma.shopOrder.findFirst({ where: { id, segment: actor.segment } });
  if (!o) throw new AppError('NOT_FOUND');
  if (o.version !== body.version) throw new AppError('CONFLICT');
  if (!SHOP_ORDER_TRANSITIONS[o.status].includes(body.status)) {
    throw new AppError('SHOP_ORDER_INVALID_TRANSITION', {
      details: { from: o.status, to: body.status },
    });
  }
  await transaction(async (tx) => {
    // Qulf tartibi: 4-modul buyurtmasi (Client → Deal → Order), keyin o'z qatori.
    // 4-modulda «Mijozga berildi» bo'lsa bekor qilib bo'lmaydi (`order.delivered` uni `COMPLETED`
    // qiladi) — aks holda do'kon «Bekor», 4-modul «Berildi» bo'lib qolardi.
    if (body.status === 'CANCELLED') {
      await cancelLinkedOrder(
        o.orderId,
        'SHOP_STAFF',
        actor,
        tx,
        () =>
          new AppError('SHOP_ORDER_INVALID_TRANSITION', {
            details: { from: o.status, to: body.status },
          }),
      );
    }
    const r = await tx.shopOrder.updateMany({
      where: { id, version: body.version, status: o.status },
      data: { status: body.status, version: { increment: 1 } },
    });
    if (!r.count) throw new AppError('CONFLICT');
    await writeAudit(tx, meta(actor), {
      action: 'shop_order.status',
      entityType: 'ShopOrder',
      entityId: id,
      before: { status: o.status },
      after: { status: body.status },
    });
    await publish8(
      tx,
      'shop.order_status_changed',
      { shopOrderId: id, from: o.status, to: body.status },
      segmentRooms(o.segment),
    );
    if (body.status === 'CANCELLED') {
      await publish8(
        tx,
        'shop.order_cancelled',
        { shopOrderId: id, by: 'STAFF' },
        segmentRooms(o.segment),
      );
    }
  });
  return getOrder(actor, id);
}

/** 4-modul hodisalari: `order.delivered` → `COMPLETED`, `order.cancelled` → `CANCELLED` (8.3.5). */
export async function syncFromOrder(orderId: string, to: 'COMPLETED' | 'CANCELLED'): Promise<void> {
  await transaction(async (tx) => {
    const o = await tx.shopOrder.findUnique({ where: { orderId } });
    if (!o || o.status === 'COMPLETED' || o.status === 'CANCELLED') return;
    const r = await tx.shopOrder.updateMany({
      where: { id: o.id, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      data: { status: to, version: { increment: 1 } },
    });
    if (!r.count) return;
    await writeAudit(
      tx,
      { actorId: null },
      {
        action: 'shop_order.status',
        entityType: 'ShopOrder',
        entityId: o.id,
        before: { status: o.status },
        after: { status: to },
      },
    );
    await publish8(
      tx,
      'shop.order_status_changed',
      { shopOrderId: o.id, from: o.status, to },
      segmentRooms(o.segment),
    );
    // CRM'da (4-modulda) bekor qilingan — xodim tomoni (8.4).
    if (to === 'CANCELLED') {
      await publish8(
        tx,
        'shop.order_cancelled',
        { shopOrderId: o.id, by: 'STAFF' },
        segmentRooms(o.segment),
      );
    }
  });
}

// --- Bannerlar ---

const BANNER_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

function bannerView(b: {
  id: string;
  imageFileId: string;
  title: string | null;
  query: string | null;
  position: number;
  isActive: boolean;
}) {
  return { ...b, imageUrl: publicFileUrl(b.imageFileId) };
}

export async function listBanners() {
  return {
    items: (
      await prisma.shopBanner.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] })
    ).map(bannerView),
  };
}

export async function uploadBannerImage(actor: Actor, f: { buffer: Buffer; filename: string }) {
  const file = await createFileFromStream({
    stream: bufferStream(f.buffer),
    name: f.filename,
    purpose: 'SHOP_BANNER',
    visibility: 'PUBLIC',
    maxBytes: 3 * 1024 * 1024,
    allowedMimes: BANNER_MIMES,
    actor,
  });
  return { fileId: file.id, url: publicFileUrl(file.id) };
}

async function assertBannerFile(id: string) {
  const f = await prisma.file.findFirst({
    where: { id, purpose: 'SHOP_BANNER', visibility: 'PUBLIC', deletedAt: null },
    select: { id: true },
  });
  if (!f) throw new AppError('FILE_NOT_FOUND');
}

export async function createBanner(
  actor: Actor,
  body: {
    imageFileId: string;
    title?: string | null | undefined;
    query?: string | null | undefined;
    position?: number | undefined;
    isActive?: boolean | undefined;
  },
) {
  await assertBannerFile(body.imageFileId);
  const b = await prisma.shopBanner.create({
    data: {
      imageFileId: body.imageFileId,
      title: body.title ?? null,
      query: body.query ?? null,
      position: body.position ?? 0,
      isActive: body.isActive ?? true,
    },
  });
  await writeAudit(prisma, meta(actor), {
    action: 'shop_banner.create',
    entityType: 'ShopBanner',
    entityId: b.id,
    after: { title: b.title },
  });
  return bannerView(b);
}

export async function patchBanner(
  actor: Actor,
  id: string,
  body: Partial<{
    imageFileId: string;
    title: string | null;
    query: string | null;
    position: number;
    isActive: boolean;
  }>,
) {
  const b = await prisma.shopBanner.findUnique({ where: { id } });
  if (!b) throw new AppError('NOT_FOUND');
  if (body.imageFileId) await assertBannerFile(body.imageFileId);
  const data = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
  const n = await prisma.shopBanner.update({ where: { id }, data });
  await writeAudit(prisma, meta(actor), {
    action: 'shop_banner.update',
    entityType: 'ShopBanner',
    entityId: id,
    before: b,
    after: n,
  });
  return bannerView(n);
}

export async function deleteBanner(actor: Actor, id: string) {
  const r = await prisma.shopBanner.deleteMany({ where: { id } });
  if (!r.count) throw new AppError('NOT_FOUND');
  await writeAudit(prisma, meta(actor), {
    action: 'shop_banner.delete',
    entityType: 'ShopBanner',
    entityId: id,
  });
}

// --- Optom hisob (8.3.1) ---

async function clientInSegment(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, deletedAt: null },
    select: { id: true, segment: true },
  });
  if (!c || c.segment !== actor.segment) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

export async function getShopAccount(actor: Actor, clientId: string) {
  await clientInSegment(actor, clientId);
  const a = await prisma.shopAccount.findUnique({ where: { clientId } });
  if (!a) throw new AppError('NOT_FOUND');
  return { login: a.login, isBlocked: a.isBlocked, lastLoginAt: a.lastLoginAt };
}

export async function putShopAccount(actor: Actor, clientId: string, body: ShopAccountPutBody) {
  const c = await clientInSegment(actor, clientId);
  if (c.segment !== 'WHOLESALE') throw new AppError('SHOP_ACCOUNT_SEGMENT_INVALID');
  const login = normalizeLogin(body.login);
  const passwordHash = body.password ? await hashPassword(body.password) : undefined;
  const before = await prisma.shopAccount.findUnique({ where: { clientId } });
  // Optom hisob parolsiz yaratilmaydi (kirib bo'lmaydigan hisob bo'lardi).
  if (!before?.passwordHash && !passwordHash) throw validationError({ password: ['REQUIRED'] });
  let a;
  try {
    a = await prisma.shopAccount.upsert({
      where: { clientId },
      create: {
        clientId,
        kind: 'WHOLESALE',
        login,
        passwordHash: passwordHash ?? null,
        isBlocked: body.isBlocked ?? false,
      },
      update: {
        // Mijoz dona segmentidan optomga o'tgan bo'lsa, eski dona hisob optom hisobga aylanadi.
        kind: 'WHOLESALE',
        login,
        ...(passwordHash ? { passwordHash } : {}),
        ...(body.isBlocked !== undefined ? { isBlocked: body.isBlocked } : {}),
      },
    });
  } catch (err) {
    if (isUniqueViolation(err) && uniqueViolationTarget(err).includes('login'))
      throw new AppError('SHOP_LOGIN_TAKEN');
    if (isUniqueViolation(err)) throw new AppError('CONFLICT');
    throw err;
  }
  if (
    before &&
    (passwordHash || (body.isBlocked && !before.isBlocked) || before.kind !== 'WHOLESALE')
  )
    await revokeAllSessions(a.id);
  else await dropAccountState(a.id);
  await writeAudit(prisma, meta(actor), {
    action: 'shop_account.upsert',
    entityType: 'ShopAccount',
    entityId: a.id,
    ...(before ? { before: { login: before.login, isBlocked: before.isBlocked } } : {}),
    after: {
      login: a.login,
      isBlocked: a.isBlocked,
      ...(passwordHash ? { password: 'changed' } : {}),
    },
  });
  return { login: a.login, isBlocked: a.isBlocked, lastLoginAt: a.lastLoginAt };
}

export async function deleteShopAccount(actor: Actor, clientId: string) {
  await clientInSegment(actor, clientId);
  const a = await prisma.shopAccount.findUnique({ where: { clientId } });
  if (!a) throw new AppError('NOT_FOUND');
  const used = await prisma.shopOrder.count({ where: { accountId: a.id } });
  if (used) {
    // Buyurtmalari bor hisob o'chmaydi (tarix saqlanadi) — bloklanadi va login bo'shatiladi.
    await prisma.shopAccount.update({
      where: { id: a.id },
      data: { isBlocked: true, login: null, passwordHash: null },
    });
    await revokeAllSessions(a.id);
  } else {
    await prisma.shopAccount.delete({ where: { id: a.id } });
    await dropAccountState(a.id);
  }
  await writeAudit(prisma, meta(actor), {
    action: 'shop_account.delete',
    entityType: 'ShopAccount',
    entityId: a.id,
    before: { login: a.login },
  });
}
