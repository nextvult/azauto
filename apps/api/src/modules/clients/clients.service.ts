import {
  haversineMeters,
  normalizePhone,
  normalizeTelegramUsername,
  ROLE_PERMISSIONS,
  ROLE_SEGMENT,
  toSearchText,
  type Channel,
  type ClientCreateBody,
  type ClientPatchBody,
  type NormalizedPhone,
  type PhoneSource,
  type Role,
  type Segment,
  type VehicleInput,
} from '@azauto/shared';
import { isUserActor, type Actor, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import {
  advisoryLock,
  prisma,
  transaction,
  withTx,
  type Db,
  type Prisma,
  type Tx,
} from '../../lib/prisma.js';
import { createDeal, dealSelect, dealView, type Opts } from '../deals/deals.service.js';
import { getFirstStage } from '../pipeline/pipeline.service.js';
import { getSetting } from '../settings/settings.service.js';
import { getBasicUsers } from '../users/users.service.js';
import {
  findPhoneHolder,
  identityLockKey,
  lockKeys,
  parsePhoneList,
  phoneLockKey,
  phoneTaken,
  refreshSearchText,
} from './clientData.js';
import { publish, writeClientEvent, type ClientEventInput, type Visibility } from './crm.events.js';
import {
  listFieldDefs,
  mergeCustomFields,
  validateCustomFields,
  visibleCustomFields,
} from './customFields.service.js';

/** Mijoz kartasi (1.4, 1.13.3, 1.14) va boshqa modullarga beriladigan mijoz servislari (S.3.2). */

export const MAX_ADDRESSES = 8;
export const ADDRESS_MIN_DISTANCE_M = 40;

export const vis = (c: { segment: Segment; ownerId: string | null }): Visibility => ({
  segment: c.segment,
  ownerId: c.ownerId,
});

/** «Admin» — hamma mijozni ko'radigan xodim (rol nomi solishtirilmaydi). */
export const seesAll = (a: Actor) => a.permissions.has('clients.readAll');

/** Rol shu segment mijozlariga mas'ul bo'la oladimi (segment xodimi yoki admin, 1.9.7). */
export function roleCanOwn(role: Role, segment: Segment): boolean {
  return ROLE_SEGMENT[role] === segment || ROLE_PERMISSIONS[role].has('clients.readAll');
}

export async function assertOwnerValid(db: Db, ownerId: string, segment: Segment): Promise<void> {
  const u = await db.user.findFirst({
    where: { id: ownerId, isActive: true, deletedAt: null },
    select: { role: true },
  });
  if (!u || !roleCanOwn(u.role, segment)) {
    throw new AppError('CLIENT_OWNER_INVALID', { details: { ownerId } });
  }
}

/** Joriy segmentdagi o'chirilmagan mijoz (xodim uchun), aks holda `404 CLIENT_NOT_FOUND`. */
export async function requireClient(db: Db, clientId: string, actor: ServiceActor) {
  const c = await db.client.findFirst({
    where: {
      id: clientId,
      deletedAt: null,
      ...(isUserActor(actor) ? { segment: actor.segment } : {}),
    },
    select: { id: true, segment: true, ownerId: true, version: true, name: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

/** Yozishdan oldin qulf (`FOR UPDATE`) va `version` tekshiruvi (A.5.4). */
export async function lockClient(tx: Tx, clientId: string, actor: ServiceActor, version?: number) {
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
  const c = await requireClient(tx, clientId, actor);
  if (version !== undefined && version !== c.version) {
    throw new AppError('CONFLICT', { details: { version: c.version } });
  }
  return c;
}

export async function bumpVersion(tx: Tx, clientId: string, data: Prisma.ClientUpdateInput = {}) {
  await tx.client.update({ where: { id: clientId }, data: { ...data, version: { increment: 1 } } });
}

// --- Telefonlar ---

/** Telefonlarni qo'shish (kalit band emasligi oldindan tekshirilgan, qulf olingan). */
export async function insertPhones(
  tx: Tx,
  clientId: string,
  segment: Segment,
  phones: NormalizedPhone[],
  opts: { hasPrimary: boolean },
): Promise<void> {
  if (!phones.length) return;
  const last = await tx.clientPhone.aggregate({ where: { clientId }, _max: { position: true } });
  let pos = (last._max.position ?? -1) + 1;
  await tx.clientPhone.createMany({
    data: phones.map((p, i) => ({
      clientId,
      segment,
      raw: p.raw,
      e164: p.e164,
      key: p.key,
      isPrimary: !opts.hasPrimary && i === 0,
      position: pos++,
    })),
  });
}

/** `addClientPhone` (S.3.2). Band raqam → `409 CLIENT_PHONE_TAKEN`; o'zida bor → `added: false`. */
export async function addClientPhone(
  clientId: string,
  phone: string,
  input: { source: PhoneSource },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ added: boolean; e164: string }> {
  const [p] = await parsePhoneList([phone], { strict: true });
  if (!p) throw new AppError('CLIENT_PHONE_INVALID', { details: { phone } });
  return withTx(opts.tx, async (tx) => {
    const c = await requireClient(tx, clientId, actor);
    await lockKeys(tx, [phoneLockKey(c.segment, p.key)]);
    const own = await tx.clientPhone.findFirst({ where: { clientId, key: p.key } });
    if (own) return { added: false, e164: own.e164 };
    const holder = await findPhoneHolder(tx, c.segment, p.key, clientId);
    if (holder) throw phoneTaken(holder);
    const hasPrimary = (await tx.clientPhone.count({ where: { clientId } })) > 0;
    await insertPhones(tx, clientId, c.segment, [p], { hasPrimary });
    await bumpVersion(tx, clientId);
    await refreshSearchText(tx, clientId);
    await writeClientEvent(tx, {
      clientId,
      actor,
      type: 'client.phone_added',
      data: { e164: p.e164, source: input.source },
    });
    await publish(tx, 'client.phone_added', { clientId, e164: p.e164, source: input.source });
    await publish(tx, 'client.updated', { clientId, fields: ['phones'] }, { to: vis(c) });
    return { added: true, e164: p.e164 };
  });
}

/** `replaceClientPhones` (S.3.2, 1.14.2): ro'yxat to'liq almashtiriladi, birinchisi asosiy. */
export async function replaceClientPhones(
  clientId: string,
  phones: string[],
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ changed: boolean }> {
  const list = await parsePhoneList(phones, { strict: true });
  if (!list.length) throw validationError({ phones: ['REQUIRED'] });
  return withTx(opts.tx, async (tx) => {
    const c = await requireClient(tx, clientId, actor);
    await lockKeys(
      tx,
      list.map((p) => phoneLockKey(c.segment, p.key)),
    );
    for (const p of list) {
      const holder = await findPhoneHolder(tx, c.segment, p.key, clientId);
      if (holder) throw phoneTaken(holder);
    }
    const before = await tx.clientPhone.findMany({
      where: { clientId },
      orderBy: { position: 'asc' },
      select: { e164: true },
    });
    if (before.map((p) => p.e164).join() === list.map((p) => p.e164).join()) {
      return { changed: false };
    }
    await tx.clientPhone.deleteMany({ where: { clientId } });
    await insertPhones(tx, clientId, c.segment, list, { hasPrimary: false });
    await refreshSearchText(tx, clientId);
    await writeClientEvent(tx, {
      clientId,
      actor,
      type: 'client.updated',
      data: {
        changes: {
          phones: { before: before.map((p) => p.e164), after: list.map((p) => p.e164) },
        },
      },
    });
    const added = list.filter((p) => !before.some((b) => b.e164 === p.e164));
    for (const p of added) {
      await publish(tx, 'client.phone_added', { clientId, e164: p.e164, source: 'USER' });
    }
    return { changed: true };
  });
}

// --- Yangi mijoz (1.13.3) ---

export async function createClient(actor: Actor, body: ClientCreateBody) {
  const [phone] = await parsePhoneList([body.phone], { strict: true });
  if (!phone) throw new AppError('CLIENT_PHONE_INVALID', { details: { phone: body.phone } });
  const segment = actor.segment;
  const clientId = await transaction(async (tx) => {
    await lockKeys(tx, [phoneLockKey(segment, phone.key)]);
    const holder = await findPhoneHolder(tx, segment, phone.key);
    if (holder) throw new AppError('CLIENT_EXISTS', { details: { clientId: holder.clientId } });
    const ownerId = seesAll(actor) ? null : actor.userId;
    const client = await tx.client.create({
      data: {
        segment,
        name: body.name,
        ownerId,
        sourceCode: 'PHONE',
        firstContactUserId: actor.userId,
      },
      select: { id: true },
    });
    await insertPhones(tx, client.id, segment, [phone], { hasPrimary: false });
    await writeClientEvent(tx, {
      clientId: client.id,
      actor,
      type: 'client.created',
      data: { via: 'MANUAL' },
    });
    await publish(
      tx,
      'client.created',
      { clientId: client.id, segment, leadSourceId: null },
      { to: { segment, ownerId } },
    );
    let vehicleId: string | null = null;
    if (body.vehicle) {
      vehicleId = (await addVehicleTx(tx, { id: client.id, segment, ownerId }, body.vehicle, actor))
        .id;
    }
    await refreshSearchText(tx, client.id);
    const first = await getFirstStage(segment, tx);
    await createDeal(tx, {
      clientId: client.id,
      segment,
      status: 'OPEN',
      stageId: first.id,
      actor,
      ownerId,
      vehicleId,
    });
    return client.id;
  });
  return getClientCard(actor, clientId);
}

/** `GET /clients/:id/vehicles` (F.8.1): mijoz avtomobillari. */
export async function listClientVehicles(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, segment: actor.segment, deletedAt: null },
    select: { id: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  const items = await prisma.clientVehicle.findMany({
    where: { clientId },
    orderBy: { createdAt: 'asc' },
  });
  return { items };
}

// --- Karta (1.14.1) ---

export async function getClientCard(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, segment: actor.segment, deletedAt: null },
    include: {
      phones: {
        orderBy: { position: 'asc' },
        select: { id: true, e164: true, raw: true, isPrimary: true },
      },
      identities: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          channel: true,
          accountId: true,
          externalId: true,
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
      vehicles: { orderBy: { createdAt: 'asc' } },
      addresses: { orderBy: { createdAt: 'asc' }, take: MAX_ADDRESSES },
      wholesaleProfile: true,
      stars: { where: { userId: actor.userId }, select: { userId: true } },
      // Faol murojaat (bittadan ko'p bo'lmaydi) va oxirgi 20 ta yopilgani.
      deals: {
        where: { status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
        take: 1,
        select: { ...dealSelect, stage: { select: { nameUz: true, nameRu: true, role: true } } },
      },
    },
  });
  if (!c) {
    // Birlashtirilgan karta: frontend asosiy kartaga yo'naltiradi.
    const merged = await prisma.client.findFirst({
      where: { id: clientId, segment: actor.segment, mergedIntoId: { not: null } },
      select: { mergedIntoId: true },
    });
    throw new AppError(
      'CLIENT_NOT_FOUND',
      merged?.mergedIntoId ? { details: { mergedIntoId: merged.mergedIntoId } } : {},
    );
  }
  const [defs, owner, closed, complaints, requests] = await Promise.all([
    listFieldDefs(c.segment),
    c.ownerId ? getBasicUsers([c.ownerId]) : Promise.resolve([]),
    prisma.deal.findMany({
      where: { clientId, status: { in: ['WON', 'LOST'] } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { ...dealSelect, stage: { select: { nameUz: true, nameRu: true, role: true } } },
    }),
    prisma.complaint.count({ where: { clientId, status: 'OPEN' } }),
    prisma.productRequest.count({ where: { clientId, status: 'PENDING' } }),
  ]);
  const active = c.deals[0];
  const view = (d: (typeof c.deals)[number]) => {
    const { stage, ...rest } = d;
    return { ...dealView(rest), stage };
  };
  const {
    phones,
    identities,
    vehicles,
    addresses,
    wholesaleProfile,
    stars,
    deals: _d,
    ...fields
  } = c;
  return {
    ...fields,
    customFields: visibleCustomFields(c.customFields, defs),
    phones,
    identities,
    vehicles,
    addresses,
    wholesaleProfile,
    owner: owner[0] ? { id: owner[0].id, name: owner[0].name } : null,
    starred: stars.length > 0,
    activeDeal: active ? view(active) : null,
    closedDeals: closed.map(view),
    counts: {
      purchases: c.purchasesCount,
      openComplaints: complaints,
      pendingRequests: requests,
    },
  };
}

// --- Tahrirlash (1.14.2) ---

type ClientPatch = Omit<ClientPatchBody, 'version'> & { version?: number };

/** `updateClient` (S.3.2). `isBlocked` — faqat `clients.block` ruxsati bilan (S.10, 20). */
export async function updateClient(
  clientId: string,
  patch: ClientPatch,
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ fields: string[] }> {
  if (
    patch.isBlocked !== undefined &&
    isUserActor(actor) &&
    !actor.permissions.has('clients.block')
  ) {
    throw new AppError('FORBIDDEN', { details: { required: ['clients.block'] } });
  }
  return withTx(opts.tx, async (tx) => {
    const locked = await lockClient(tx, clientId, actor, patch.version);
    const cur = await tx.client.findUniqueOrThrow({
      where: { id: clientId },
      include: { wholesaleProfile: true },
    });
    const data: Prisma.ClientUpdateInput = {};
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    const set = <K extends keyof typeof cur>(k: K, after: unknown) => {
      if (JSON.stringify(cur[k] ?? null) === JSON.stringify(after ?? null)) return;
      changes[k as string] = { before: cur[k] ?? null, after: after ?? null };
      (data as Record<string, unknown>)[k as string] = after;
    };

    if (patch.name !== undefined) set('name', patch.name);
    if (patch.locale !== undefined) set('locale', patch.locale);
    if (patch.isBlocked !== undefined) set('isBlocked', patch.isBlocked);
    if (patch.telegramUsername !== undefined) {
      let tg: string | null = null;
      if (patch.telegramUsername) {
        tg = normalizeTelegramUsername(patch.telegramUsername);
        if (!tg) throw validationError({ telegramUsername: ['FORMAT'] });
      }
      set('telegramUsername', tg);
    }
    if (patch.region !== undefined) {
      if (patch.region && !(await getSetting('clients.regions')).includes(patch.region)) {
        throw validationError({ region: ['UNKNOWN'] });
      }
      set('region', patch.region || null);
    }
    if (patch.sourceCode !== undefined) {
      const sources = await getSetting('clients.sources');
      if (patch.sourceCode && !sources.some((s) => s.code === patch.sourceCode)) {
        throw validationError({ sourceCode: ['UNKNOWN'] });
      }
      set('sourceCode', patch.sourceCode || null);
    }
    if (patch.customFields !== undefined) {
      const cf = await validateCustomFields(patch.customFields, locked.segment, {
        strict: true,
        db: tx,
      });
      const next = mergeCustomFields(cur.customFields, cf);
      set('customFields', next);
    }
    if (patch.wholesaleProfile !== undefined) {
      const before = cur.wholesaleProfile
        ? {
            shopName: cur.wholesaleProfile.shopName,
            priceType: cur.wholesaleProfile.priceType,
            market: cur.wholesaleProfile.market,
            forVehicles: cur.wholesaleProfile.forVehicles,
            monthlyVolume: cur.wholesaleProfile.monthlyVolume,
          }
        : null;
      if (patch.wholesaleProfile?.priceType) {
        const types = await getSetting('wholesale.priceTypes');
        if (!types.some((t) => t.code === patch.wholesaleProfile!.priceType)) {
          throw validationError({ 'wholesaleProfile.priceType': ['UNKNOWN'] });
        }
      }
      if (patch.wholesaleProfile === null) {
        if (cur.wholesaleProfile) {
          await tx.clientWholesaleProfile.delete({ where: { clientId } });
          changes.wholesaleProfile = { before, after: null };
        }
      } else {
        const after = { ...(before ?? {}), ...patch.wholesaleProfile };
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          await tx.clientWholesaleProfile.upsert({
            where: { clientId },
            create: { clientId, ...after },
            update: patch.wholesaleProfile,
          });
          changes.wholesaleProfile = { before, after };
        }
      }
    }
    if (patch.phones !== undefined) {
      const before = (
        await tx.clientPhone.findMany({ where: { clientId }, orderBy: { position: 'asc' } })
      ).map((p) => p.e164);
      const r = await replaceClientPhones(clientId, patch.phones, actor, { tx });
      if (r.changed) {
        const after = (
          await tx.clientPhone.findMany({ where: { clientId }, orderBy: { position: 'asc' } })
        ).map((p) => p.e164);
        changes.phones = { before, after };
      }
    }

    const fields = Object.keys(changes);
    if (!fields.length) return { fields };
    await bumpVersion(tx, clientId, data);
    if ('name' in changes || 'telegramUsername' in changes) await refreshSearchText(tx, clientId);
    // Telefonlar tarixi `replaceClientPhones` ichida yozilgan.
    const rest = Object.fromEntries(Object.entries(changes).filter(([k]) => k !== 'phones'));
    if (Object.keys(rest).length) {
      await writeClientEvent(tx, {
        clientId,
        actor,
        type: 'client.updated',
        data: { changes: rest },
      });
    }
    await publish(tx, 'client.updated', { clientId, fields }, { to: vis(locked) });
    return { fields };
  });
}

// --- Mijoz tarixi: boshqa modullar uchun ochiq servis (S.3.2) ---

/**
 * `recordClientEvent` (S.3.2): boshqa modullar (3, 4, 6, 8, 9) mijoz tarixiga yozuv qo'shadi.
 * `opts.tx` berilsa chaqiruvchining tranzaksiyasida, aks holda o'z tranzaksiyasida yoziladi.
 */
export async function recordClientEvent(input: ClientEventInput, opts: Opts = {}): Promise<void> {
  await withTx(opts.tx, (tx) => writeClientEvent(tx, input));
}

// --- Mashinalar (1.4.4, 1.14.3) ---

/** `resolveVehicleModel` (S.3.2): matndan ma'lumotnoma modeli. */
export async function resolveVehicleModel(
  text: string,
  input: { create: boolean },
  opts: Opts = {},
): Promise<{ vehicleModelId: string } | null> {
  const db = opts.tx ?? prisma;
  const name = text.trim().replace(/\s+/g, ' ');
  if (!name) return null;
  const key = toSearchText(name);
  const found =
    (await db.vehicleModel.findFirst({ where: { key }, select: { id: true } })) ??
    (await db.vehicleModel.findFirst({
      where: { searchText: key, isActive: true },
      select: { id: true },
    }));
  if (found) return { vehicleModelId: found.id };
  if (!input.create) return null;
  const [make, ...rest] = name.split(' ');
  const row = await db.vehicleModel.upsert({
    where: { key },
    create: { make: make!, model: rest.join(' '), name, key, searchText: key },
    update: {},
    select: { id: true },
  });
  return { vehicleModelId: row.id };
}

/** `upsertVehicleModels` (S.3.2, 9-modul 1C). */
export async function upsertVehicleModels(
  items: Array<{ make: string; model: string; imageUrl?: string; externalId?: string }>,
  opts: Opts = {},
): Promise<{ created: number; updated: number }> {
  return withTx(opts.tx, async (tx) => {
    let created = 0;
    let updated = 0;
    for (const it of items) {
      const name = `${it.make} ${it.model}`.trim();
      const key = toSearchText(it.make, '|', it.model) || toSearchText(name);
      const exists = await tx.vehicleModel.findUnique({ where: { key }, select: { id: true } });
      const data = {
        make: it.make,
        model: it.model,
        name,
        searchText: toSearchText(name),
        isActive: true,
        ...(it.imageUrl !== undefined ? { imageUrl: it.imageUrl } : {}),
        ...(it.externalId !== undefined ? { externalId: it.externalId } : {}),
      };
      if (exists) {
        await tx.vehicleModel.update({ where: { key }, data });
        updated++;
      } else {
        await tx.vehicleModel.create({ data: { ...data, key } });
        created++;
      }
    }
    return { created, updated };
  });
}

export async function searchVehicleModels(q: string | undefined) {
  const text = q ? toSearchText(q) : '';
  const items = await prisma.vehicleModel.findMany({
    where: { isActive: true, ...(text ? { searchText: { contains: text } } : {}) },
    orderBy: { name: 'asc' },
    take: 20,
    select: { id: true, make: true, model: true, name: true, imageUrl: true },
  });
  return { items };
}

function checkVehicleType(code: string | null | undefined, types: Array<{ code: string }>) {
  if (code && !types.some((t) => t.code === code)) {
    throw validationError({ vehicleTypeCode: ['UNKNOWN'] });
  }
}

export async function addVehicleTx(
  tx: Tx,
  client: { id: string; segment: Segment; ownerId: string | null },
  input: Partial<VehicleInput> & { model: string },
  actor: ServiceActor,
) {
  checkVehicleType(input.vehicleTypeCode, await getSetting('vehicles.types'));
  const model = await resolveVehicleModel(input.model, { create: false }, { tx });
  const v = await tx.clientVehicle.create({
    data: {
      clientId: client.id,
      model: input.model,
      vehicleModelId: model?.vehicleModelId ?? null,
      year: input.year ?? null,
      vehicleTypeCode: input.vehicleTypeCode ?? null,
      mileageKm: input.mileageKm ?? null,
      vin: input.vin ?? null,
      plateNumber: input.plateNumber ?? null,
    },
  });
  await writeClientEvent(tx, {
    clientId: client.id,
    actor,
    type: 'client.vehicle_added',
    data: { vehicleId: v.id, model: v.model, year: v.year },
  });
  await publish(tx, 'client.vehicle_added', {
    clientId: client.id,
    vehicleId: v.id,
    model: v.model,
  });
  return v;
}

/** `addClientVehicle` (S.3.2) va `POST /clients/:id/vehicles`. */
export async function addClientVehicle(
  clientId: string,
  input: Partial<VehicleInput> & { model: string },
  actor: ServiceActor,
  opts: Opts = {},
) {
  return withTx(opts.tx, async (tx) => {
    const c = await lockClient(tx, clientId, actor);
    const v = await addVehicleTx(tx, c, input, actor);
    await bumpVersion(tx, clientId);
    await refreshSearchText(tx, clientId);
    await publish(tx, 'client.updated', { clientId, fields: ['vehicles'] }, { to: vis(c) });
    return v;
  });
}

async function requireVehicle(tx: Tx, vehicleId: string, actor: ServiceActor) {
  const v = await tx.clientVehicle.findUnique({ where: { id: vehicleId } });
  if (!v) throw new AppError('NOT_FOUND');
  const c = await lockClient(tx, v.clientId, actor);
  return { v, c };
}

export async function updateVehicle(
  vehicleId: string,
  input: Partial<VehicleInput>,
  actor: ServiceActor,
) {
  return transaction(async (tx) => {
    const { v, c } = await requireVehicle(tx, vehicleId, actor);
    checkVehicleType(input.vehicleTypeCode, await getSetting('vehicles.types'));
    const data: Prisma.ClientVehicleUpdateInput = {};
    for (const k of [
      'model',
      'year',
      'vehicleTypeCode',
      'mileageKm',
      'vin',
      'plateNumber',
    ] as const) {
      if (input[k] !== undefined) (data as Record<string, unknown>)[k] = input[k];
    }
    if (input.model) {
      data.vehicleModelId =
        (await resolveVehicleModel(input.model, { create: false }, { tx }))?.vehicleModelId ?? null;
    }
    const updated = await tx.clientVehicle.update({ where: { id: vehicleId }, data });
    await bumpVersion(tx, c.id);
    await refreshSearchText(tx, c.id);
    await writeClientEvent(tx, {
      clientId: c.id,
      actor,
      type: 'client.vehicle_updated',
      data: { vehicleId, before: { model: v.model, year: v.year }, after: input },
    });
    await publish(tx, 'client.updated', { clientId: c.id, fields: ['vehicles'] }, { to: vis(c) });
    return updated;
  });
}

export async function deleteVehicle(vehicleId: string, actor: ServiceActor): Promise<void> {
  await transaction(async (tx) => {
    const { v, c } = await requireVehicle(tx, vehicleId, actor);
    await tx.deal.updateMany({ where: { vehicleId }, data: { vehicleId: null } });
    await tx.clientVehicle.delete({ where: { id: vehicleId } });
    await bumpVersion(tx, c.id);
    await refreshSearchText(tx, c.id);
    await writeClientEvent(tx, {
      clientId: c.id,
      actor,
      type: 'client.vehicle_deleted',
      data: { vehicleId, model: v.model },
    });
    await publish(tx, 'client.updated', { clientId: c.id, fields: ['vehicles'] }, { to: vis(c) });
  });
}

// --- Manzillar (1.4.5) ---

/** `addAddress` (S.3.2): 40 m ichida bor bo'lsa yoki 8 tadan ko'p bo'lsa qo'shilmaydi. */
export async function addAddress(
  clientId: string,
  input: { lat: number; lng: number; label?: string | null },
  opts: Opts = {},
): Promise<{ added: boolean }> {
  return withTx(opts.tx, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
    const list = await tx.clientAddress.findMany({
      where: { clientId },
      select: { lat: true, lng: true },
    });
    if (list.length >= MAX_ADDRESSES) return { added: false };
    if (list.some((a) => haversineMeters(a, input) <= ADDRESS_MIN_DISTANCE_M))
      return { added: false };
    await tx.clientAddress.create({
      data: { clientId, lat: input.lat, lng: input.lng, label: input.label ?? null },
    });
    return { added: true };
  });
}

// --- Kanal profillari (1.4.3) ---

export interface IdentityInput {
  channel: Channel;
  accountId: string;
  externalId: string;
  username?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
}

/** Ichki: profilni biriktirish. Savatdagi kartada qolgan profil yangi kartaga o'tkaziladi. */
export async function attachIdentityTx(tx: Tx, clientId: string, identity: IdentityInput) {
  const existing = await tx.clientIdentity.findUnique({
    where: {
      channel_accountId_externalId: {
        channel: identity.channel,
        accountId: identity.accountId,
        externalId: identity.externalId,
      },
    },
    select: { id: true, clientId: true, client: { select: { deletedAt: true } } },
  });
  const data = {
    username: identity.username ?? null,
    displayName: identity.displayName ?? null,
    avatarUrl: identity.avatarUrl ?? null,
  };
  if (existing) {
    if (existing.clientId !== clientId && !existing.client.deletedAt) {
      throw new AppError('CONFLICT', { details: { clientId: existing.clientId } });
    }
    await tx.clientIdentity.update({ where: { id: existing.id }, data: { ...data, clientId } });
    return { attached: existing.clientId !== clientId };
  }
  await tx.clientIdentity.create({
    data: {
      clientId,
      channel: identity.channel,
      accountId: identity.accountId,
      externalId: identity.externalId,
      ...data,
    },
  });
  return { attached: true };
}

/** `attachIdentity` (S.3.2, 9-modul). */
export async function attachIdentity(clientId: string, identity: IdentityInput, opts: Opts = {}) {
  return withTx(opts.tx, async (tx) => {
    await lockKeys(tx, [
      identityLockKey(identity.channel, identity.accountId, identity.externalId),
    ]);
    const r = await attachIdentityTx(tx, clientId, identity);
    await refreshSearchText(tx, clientId);
    return r;
  });
}

// --- Qisqa ma'lumot va qidiruv (S.3.2) ---

/** `getClientBrief`: boshqa modullar uchun mijozning qisqa ko'rinishi. */
export async function getClientBrief(clientId: string, opts: Opts = {}) {
  const db = opts.tx ?? prisma;
  const c = await db.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      number: true,
      name: true,
      segment: true,
      ownerId: true,
      locale: true,
      isBlocked: true,
      isHiddenNumberBucket: true,
      deletedAt: true,
      pausedUntil: true,
      phones: { orderBy: { position: 'asc' }, select: { e164: true, isPrimary: true } },
      vehicles: {
        orderBy: { createdAt: 'asc' },
        select: { id: true, model: true, year: true, vehicleTypeCode: true },
      },
    },
  });
  if (!c) return null;
  const owner = c.ownerId ? (await getBasicUsers([c.ownerId], db))[0] : undefined;
  return { ...c, ownerName: owner?.name ?? null };
}

/** `findClientByPhone` (S.3.2). */
export async function findClientByPhone(segment: Segment, phone: string) {
  const p = normalizePhone(phone);
  if (!p) return null;
  const holder = await findPhoneHolder(prisma, segment, p.key);
  if (!holder) return null;
  return prisma.client.findUnique({ where: { id: holder.clientId } });
}

/** `getHiddenNumberBucket` (S.3.2): «Yashirin / noma'lum raqamlar» umumiy kartasi. */
export async function getHiddenNumberBucket(segment: Segment, opts: Opts = {}) {
  return withTx(opts.tx, async (tx) => {
    await advisoryLock(tx, `crm:hidden-bucket:${segment}`);
    const found = await tx.client.findFirst({
      where: { segment, isHiddenNumberBucket: true, deletedAt: null },
    });
    if (found) return found;
    const c = await tx.client.create({
      data: { segment, name: "Yashirin / noma'lum raqamlar", isHiddenNumberBucket: true },
    });
    await refreshSearchText(tx, c.id);
    return c;
  });
}

/** `setClientPause` (S.3.2, 3-modul): «Kelishilgan aloqa sanasi». */
export async function setClientPause(
  clientId: string,
  until: Date | null,
  reason: string,
  opts: Opts = {},
): Promise<void> {
  await withTx(opts.tx, async (tx) => {
    const c = await tx.client.update({
      where: { id: clientId },
      data: { pausedUntil: until, version: { increment: 1 } },
      select: { segment: true, ownerId: true },
    });
    await writeClientEvent(tx, {
      clientId,
      actor: { type: 'SYSTEM' },
      type: 'client.paused',
      data: { until: until?.toISOString() ?? null, reason },
    });
    await publish(tx, 'client.updated', { clientId, fields: ['pausedUntil'] }, { to: vis(c) });
  });
}

/** `setPurchaseStats` (S.3.2, 4-modul): `BOUGHT`/`NOT_BOUGHT` tablari va karta uchun. */
export async function setPurchaseStats(
  clientId: string,
  input: { count: number; sumUzs: string | Prisma.Decimal },
  opts: Opts = {},
): Promise<void> {
  await withTx(opts.tx, async (tx) => {
    await tx.client.update({
      where: { id: clientId },
      data: { purchasesCount: input.count, purchasesSumUzs: input.sumUzs },
    });
  });
}

/**
 * `touchClientMessageTimes` (S.3.2, 2-modul). `lastInboundAt` bo'lsa faol murojaatning
 * `lastActivityAt` ham yangilanadi (1.6.2, S.10 28-qaror).
 */
export async function touchClientMessageTimes(
  clientId: string,
  input: {
    lastInboundAt?: Date;
    lastOutboundAt?: Date;
    lastMessageAt: Date;
    lastInboundPreview?: string | null;
    lastInboundChannel?: Channel | null;
  },
  opts: Opts = {},
): Promise<void> {
  await withTx(opts.tx, async (tx) => {
    await tx.client.update({
      where: { id: clientId },
      data: {
        lastMessageAt: input.lastMessageAt,
        ...(input.lastInboundAt ? { lastInboundAt: input.lastInboundAt } : {}),
        ...(input.lastOutboundAt ? { lastOutboundAt: input.lastOutboundAt } : {}),
        ...(input.lastInboundPreview !== undefined
          ? { lastInboundPreview: input.lastInboundPreview?.slice(0, 120) ?? null }
          : {}),
        ...(input.lastInboundChannel !== undefined
          ? { lastInboundChannel: input.lastInboundChannel }
          : {}),
      },
    });
    if (input.lastInboundAt) {
      await tx.deal.updateMany({
        where: { clientId, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
        data: { lastActivityAt: input.lastInboundAt },
      });
    }
  });
}

// --- Muhim belgisi (1.4.7) ---

export async function setStar(actor: Actor, clientId: string, on: boolean): Promise<void> {
  await requireClient(prisma, clientId, actor);
  if (on) {
    await prisma.clientStar.upsert({
      where: { userId_clientId: { userId: actor.userId, clientId } },
      create: { userId: actor.userId, clientId },
      update: {},
    });
  } else {
    await prisma.clientStar.deleteMany({ where: { userId: actor.userId, clientId } });
  }
}

// --- Tarix (1.14.6) ---

export async function listClientEvents(
  actor: Actor,
  clientId: string,
  q: { limit: number; cursor?: string | undefined },
) {
  await requireClient(prisma, clientId, actor);
  const rows = await prisma.clientEvent.findMany({
    where: { clientId, ...(q.cursor ? { id: { lt: q.cursor } } : {}) },
    orderBy: { id: 'desc' },
    take: q.limit + 1,
    select: {
      id: true,
      dealId: true,
      actorType: true,
      actorId: true,
      type: true,
      data: true,
      createdAt: true,
    },
  });
  const items = rows.slice(0, q.limit);
  return { items, nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null };
}
