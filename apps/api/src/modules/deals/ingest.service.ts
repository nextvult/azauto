import {
  ROLE_PERMISSIONS,
  ROLE_SEGMENT,
  type Channel,
  type NormalizedPhone,
  type Segment,
} from '@azauto/shared';
import type { Actor, ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, transaction, withTx, type Tx } from '../../lib/prisma.js';
import {
  findPhoneHolder,
  identityLockKey,
  lockKeys,
  parsePhoneList,
  phoneLockKey,
  refreshSearchText,
} from '../clients/clientData.js';
import {
  addVehicleTx,
  attachIdentityTx,
  bumpVersion,
  insertPhones,
  vis,
  type IdentityInput,
} from '../clients/clients.service.js';
import { publish, toActorRef, writeClientEvent, type AssignVia } from '../clients/crm.events.js';
import { mergeCustomFields, validateCustomFields } from '../clients/customFields.service.js';
import { getFirstStage } from '../pipeline/pipeline.service.js';
import { getSetting } from '../settings/settings.service.js';
import { getBasicUsers } from '../users/users.service.js';
import {
  ACTIVE,
  createDeal,
  dealSelect,
  openUnsorted,
  type DealRow,
  type Opts,
} from './deals.service.js';

/** Lid qabul qilish yo'li (1.8), qabul qilish (1.9.2) va birinchi javob (1.9.3). */

export interface IngestLeadInput {
  segment: Segment;
  leadSourceId?: string | null;
  channel: Channel;
  identity?: IdentityInput;
  phones?: string[];
  name?: string | null;
  region?: string | null;
  vehicle?: { model: string; year?: number | null } | null;
  customFields?: Record<string, unknown>;
  note?: string | null;
  /** Telefon qo'ng'irog'i: murojaat darhol 1-bosqichga. */
  forceStage?: 'FIRST';
  defaultOwnerId?: string | null;
  /** `UNSORTED` | `FIRST` | bosqich ID. Berilmasa `leads.unsortedEnabled` bo'yicha. */
  targetStage?: string | null;
  /** `false` — chiquvchi (echo): 4-qadam bajarilmaydi (S.3.2). */
  inbound?: boolean;
  /** `true` — murojaat ochilmaydi (chiquvchi qo'ng'iroq, S.3.2). */
  noDeal?: boolean;
  /** Mijoz ismi bo'lmasa ishlatiladigan manba nomi (`"Ariza (manba nomi)"`). */
  sourceName?: string | null;
  actor?: ServiceActor;
}

export interface IngestLeadResult {
  client: { id: string; number: number; name: string; segment: Segment; ownerId: string | null };
  deal: DealRow | null;
  isNewClient: boolean;
  isNewDeal: boolean;
}

const clientSelect = { id: true, number: true, name: true, segment: true, ownerId: true } as const;

function pickName(input: IngestLeadInput, phones: NormalizedPhone[]): string {
  const name = input.name?.trim();
  if (name) return name.slice(0, 150);
  const profile = input.identity?.displayName?.trim() || input.identity?.username?.trim();
  if (profile) return profile.slice(0, 150);
  if (phones[0]) return phones[0].e164;
  return `Ariza (${input.sourceName ?? input.channel})`.slice(0, 150);
}

/**
 * `ingestLead` (1.8, S.3.2). Hammasi bitta tranzaksiyada. Poyga himoyasi: telefon kalitlari va
 * identity bo'yicha tranzaksiya qulfi (advisory lock) olinadi, keyin qidiriladi — parallel
 * so'rovlar ketma-ket bajariladi va ikkinchi mijoz yaratilmaydi. Noyob indekslar oxirgi to'siq.
 */
export async function ingestLead(
  input: IngestLeadInput,
  opts: Opts = {},
): Promise<IngestLeadResult> {
  const phones = await parsePhoneList(input.phones ?? [], { strict: false });
  const run = (tx: Tx) => ingestTx(tx, input, phones);
  if (opts.tx) return run(opts.tx);
  try {
    return await transaction(run);
  } catch (err) {
    // Qulfsiz yo'l bilan (masalan qo'lda tahrir) to'qnashsa — bir marta qayta urinish.
    if (isUniqueViolation(err)) return transaction(run);
    throw err;
  }
}

async function ingestTx(
  tx: Tx,
  input: IngestLeadInput,
  phones: NormalizedPhone[],
): Promise<IngestLeadResult> {
  const { segment } = input;
  const actor: ServiceActor = input.actor ?? { type: 'SYSTEM' };
  const inbound = input.inbound ?? true;
  const duplicateControl = await getSetting('leads.duplicateControl', segment);

  const keys = phones.map((p) => phoneLockKey(segment, p.key));
  if (input.identity) {
    const i = input.identity;
    keys.push(identityLockKey(i.channel, i.accountId, i.externalId));
  }
  await lockKeys(tx, keys);

  // 1. Mijozni topish: avval identity, keyin telefon.
  let clientId: string | null = null;
  if (input.identity) {
    const i = input.identity;
    const row = await tx.clientIdentity.findUnique({
      where: {
        channel_accountId_externalId: {
          channel: i.channel,
          accountId: i.accountId,
          externalId: i.externalId,
        },
      },
      select: { client: { select: { id: true, segment: true, deletedAt: true } } },
    });
    if (row && !row.client.deletedAt) clientId = row.client.id;
  }
  if (!clientId && duplicateControl) {
    for (const p of phones) {
      const holder = await findPhoneHolder(tx, segment, p.key);
      if (holder) {
        clientId = holder.clientId;
        break;
      }
    }
  }

  let isNewClient = false;
  let client: IngestLeadResult['client'];
  if (!clientId) {
    isNewClient = true;
    const ownerId = input.defaultOwnerId ?? null;
    // Dublikat nazorati o'chiq bo'lsa ham bitta raqam bitta segmentda bitta kartada (1.4.2).
    const free: NormalizedPhone[] = [];
    for (const p of phones) if (!(await findPhoneHolder(tx, segment, p.key))) free.push(p);
    client = await tx.client.create({
      data: {
        segment,
        name: pickName(input, phones),
        ownerId,
        region: input.region ?? null,
        leadSourceId: input.leadSourceId ?? null,
        avatarUrl: input.identity?.avatarUrl ?? null,
      },
      select: clientSelect,
    });
    await insertPhones(tx, client.id, segment, free, { hasPrimary: false });
    if (input.identity) await attachIdentityTx(tx, client.id, input.identity);
    if (input.customFields) {
      const cf = await validateCustomFields(input.customFields, segment, { strict: false, db: tx });
      if (Object.keys(cf.set).length) {
        await tx.client.update({
          where: { id: client.id },
          data: { customFields: cf.set as never },
        });
      }
    }
    await writeClientEvent(tx, {
      clientId: client.id,
      actor,
      type: 'client.created',
      data: { via: 'LEAD', channel: input.channel, leadSourceId: input.leadSourceId ?? null },
    });
    await publish(
      tx,
      'client.created',
      { clientId: client.id, segment, leadSourceId: input.leadSourceId ?? null },
      { to: vis(client) },
    );
    if (input.vehicle?.model) await addVehicleTx(tx, client, input.vehicle, actor);
  } else {
    // 2. Mavjud mijozni boyitish.
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
    const cur = await tx.client.findUniqueOrThrow({
      where: { id: clientId },
      select: {
        ...clientSelect,
        region: true,
        customFields: true,
        phones: { select: { key: true } },
        vehicles: { select: { model: true } },
      },
    });
    client = {
      id: cur.id,
      number: cur.number,
      name: cur.name,
      segment: cur.segment,
      ownerId: cur.ownerId,
    };
    const fields: string[] = [];
    const data: Record<string, unknown> = {};
    if (!cur.region && input.region) {
      data.region = input.region;
      fields.push('region');
    }
    if (input.customFields) {
      const cf = await validateCustomFields(input.customFields, cur.segment, {
        strict: false,
        db: tx,
      });
      if (Object.keys(cf.set).length) {
        data.customFields = mergeCustomFields(cur.customFields, { set: cf.set, remove: [] });
        fields.push('customFields');
      }
    }
    const own = new Set(cur.phones.map((p) => p.key));
    const newPhones: NormalizedPhone[] = [];
    for (const p of phones) {
      if (own.has(p.key)) continue;
      if (await findPhoneHolder(tx, cur.segment, p.key, cur.id)) continue;
      newPhones.push(p);
    }
    if (newPhones.length) {
      await insertPhones(tx, cur.id, cur.segment, newPhones, { hasPrimary: own.size > 0 });
      fields.push('phones');
      for (const p of newPhones) {
        await writeClientEvent(tx, {
          clientId: cur.id,
          actor,
          type: 'client.phone_added',
          data: { e164: p.e164, source: 'LEAD' },
        });
        await publish(tx, 'client.phone_added', { clientId: cur.id, e164: p.e164, source: 'LEAD' });
      }
    }
    if (input.identity) {
      const r = await attachIdentityTx(tx, cur.id, input.identity);
      if (r.attached) fields.push('identities');
    }
    const model = input.vehicle?.model?.trim();
    if (model && !cur.vehicles.some((v) => v.model.toLowerCase() === model.toLowerCase())) {
      await addVehicleTx(tx, client, { model, year: input.vehicle?.year ?? null }, actor);
      fields.push('vehicles');
    }
    if (fields.length) {
      await bumpVersion(tx, cur.id, data);
      await writeClientEvent(tx, {
        clientId: cur.id,
        actor,
        type: 'client.enriched',
        data: { fields, channel: input.channel },
      });
      await publish(tx, 'client.updated', { clientId: cur.id, fields }, { to: vis(client) });
    }
  }
  await refreshSearchText(tx, client.id);

  // 3. Murojaat.
  let deal: DealRow | null = await tx.deal.findFirst({
    where: { clientId: client.id, status: { in: ACTIVE } },
    select: dealSelect,
  });
  let isNewDeal = false;
  if (deal) {
    if (input.forceStage === 'FIRST' && deal.status === 'UNSORTED') {
      deal = (await openUnsorted(tx, deal, actor, vis(client))) ?? deal;
    }
  } else if (!input.noDeal) {
    const first = await getFirstStage(segment, tx);
    let status: 'UNSORTED' | 'OPEN' = 'OPEN';
    let stageId: string | null = first.id;
    if (input.forceStage !== 'FIRST' && !client.ownerId) {
      const target =
        input.targetStage ??
        ((await getSetting('leads.unsortedEnabled', segment)) ? 'UNSORTED' : 'FIRST');
      if (target === 'UNSORTED') {
        status = 'UNSORTED';
        stageId = null;
      } else if (target !== 'FIRST') {
        const s = await tx.pipelineStage.findFirst({
          where: { id: target, segment, isDeleted: false },
          select: { id: true },
        });
        if (s) stageId = s.id;
      }
    }
    deal = await createDeal(tx, {
      clientId: client.id,
      segment,
      status,
      stageId,
      actor,
      ownerId: client.ownerId,
      note: input.note ?? null,
      leadSourceId: input.leadSourceId ?? null,
    });
    isNewDeal = true;
  }

  // 4. Kiruvchi faollik.
  if (inbound) {
    const now = new Date();
    await tx.client.update({
      where: { id: client.id },
      data: { lastInboundAt: now, lastMessageAt: now, lastInboundChannel: input.channel },
    });
    if (deal) {
      deal = await tx.deal.update({
        where: { id: deal.id },
        data: { needsReply: true, lastActivityAt: now, version: { increment: 1 } },
        select: dealSelect,
      });
    }
  }
  return { client, deal, isNewClient, isNewDeal };
}

// --- Mas'ulni shartli o'rnatish (1.9.2 SQL) ---

/** Poygaga chidamli: faqat mas'ulsiz (yoki o'zi mas'ul) bo'lsa. Yangilangan qatorlar soni. */
export async function claimOwner(tx: Tx, clientId: string, userId: string): Promise<number> {
  return tx.$executeRaw`
    UPDATE "Client" SET "ownerId" = ${userId}::uuid, version = version + 1,
      "firstContactUserId" = COALESCE("firstContactUserId", ${userId}::uuid), "updatedAt" = now()
    WHERE id = ${clientId}::uuid AND ("ownerId" IS NULL OR "ownerId" = ${userId}::uuid)
      AND "deletedAt" IS NULL`;
}

async function ownerInfo(tx: Tx, clientId: string) {
  const c = await tx.client.findUnique({ where: { id: clientId }, select: { ownerId: true } });
  const ownerId = c?.ownerId ?? null;
  const ownerName = ownerId ? ((await getBasicUsers([ownerId], tx))[0]?.name ?? null) : null;
  return { ownerId, ownerName };
}

export async function recordAssigned(
  tx: Tx,
  input: {
    client: { id: string; segment: Segment };
    from: string | null;
    to: string;
    via: AssignVia;
    actor: ServiceActor;
    dealId?: string | null;
  },
) {
  await writeClientEvent(tx, {
    clientId: input.client.id,
    dealId: input.dealId ?? null,
    actor: input.actor,
    type: 'client.owner_changed',
    data: { from: input.from, to: input.to, via: input.via },
  });
  await publish(
    tx,
    'client.assigned',
    {
      clientIds: [input.client.id],
      from: input.from,
      to: input.to,
      via: input.via,
      actorId: toActorRef(input.actor).userId ?? null,
    },
    { to: { segment: input.client.segment, ownerId: input.to } },
  );
}

// --- 1.9.2 Qabul qilish ---

export async function acceptDeal(actor: Actor, dealId: string) {
  const segment = actor.segment;
  // Usta va kuryer qabul qila olmaydi (1.9.2); rol nomi emas, segment xaritasi tekshiriladi.
  if (ROLE_SEGMENT[actor.role] !== segment && !actor.permissions.has('clients.readAll')) {
    throw new AppError('FORBIDDEN');
  }
  return transaction(async (tx) => {
    const deal = await tx.deal.findFirst({
      where: { id: dealId, segment, client: { deletedAt: null } },
      select: { ...dealSelect, client: { select: { ownerId: true } } },
    });
    if (!deal) throw new AppError('DEAL_NOT_FOUND');
    if (!ACTIVE.includes(deal.status)) {
      throw new AppError('DEAL_INVALID_STATUS', { details: { status: deal.status } });
    }
    const before = deal.client.ownerId;
    const n = await claimOwner(tx, deal.clientId, actor.userId);
    if (n !== 1) {
      throw new AppError('DEAL_ALREADY_TAKEN', { details: await ownerInfo(tx, deal.clientId) });
    }
    const client = { id: deal.clientId, segment };
    const v = { segment, ownerId: actor.userId };
    const { client: _c, ...row } = deal;
    if (deal.status === 'UNSORTED') await openUnsorted(tx, row, actor, v);
    const updated = await tx.deal.update({
      where: { id: deal.id },
      data: { needsReply: false, version: { increment: 1 } },
      select: dealSelect,
    });
    await writeClientEvent(tx, {
      clientId: deal.clientId,
      dealId: deal.id,
      actor,
      type: 'deal.accepted',
      data: { userId: actor.userId },
    });
    // Hammaga: boshqalar ekranidan navbatdagi qator yo'qoladi.
    await publish(
      tx,
      'deal.accepted',
      { dealId: deal.id, clientId: deal.clientId, userId: actor.userId },
      { to: { segment, ownerId: null }, extra: { version: updated.version } },
    );
    if (before !== actor.userId) {
      await recordAssigned(tx, {
        client,
        from: before,
        to: actor.userId,
        via: 'ACCEPT',
        actor,
        dealId: deal.id,
      });
    }
    return updated;
  });
}

// --- 1.9.3 Birinchi javob ---

/**
 * `claimOnFirstReply` (S.3.2): 2-modul xodim xabar yuborganda, telefoniya xodim gaplashganda
 * chaqiradi. `TAKEN` bo'lsa 2-modul xabarni yubormaydi.
 */
export async function claimOnFirstReply(
  clientId: string,
  userId: string,
  opts: Opts = {},
): Promise<{
  result: 'CLAIMED' | 'NOT_CLAIMED' | 'TAKEN';
  ownerId: string | null;
  ownerName: string | null;
}> {
  return withTx(opts.tx, async (tx) => {
    const c = await tx.client.findFirst({
      where: { id: clientId, deletedAt: null },
      select: { id: true, segment: true, ownerId: true },
    });
    if (!c) throw new AppError('CLIENT_NOT_FOUND');
    const user = (await getBasicUsers([userId], tx))[0];
    if (!user) throw new AppError('NOT_FOUND');
    const actor: ServiceActor = { type: 'SYSTEM', userId, reasonCode: 'FIRST_REPLY' };
    const deal = await tx.deal.findFirst({
      where: { clientId, status: 'UNSORTED' },
      select: dealSelect,
    });

    if (c.ownerId && c.ownerId !== userId) {
      return { result: 'TAKEN', ...(await ownerInfo(tx, clientId)) };
    }
    if (c.ownerId === userId) {
      if (deal) await openUnsorted(tx, deal, actor, vis(c));
      return { result: 'NOT_CLAIMED', ownerId: userId, ownerName: user.name };
    }
    // Mas'ulsiz. Admin va optom xodimi mas'ul qilinmaydi, lekin murojaat voronkaga o'tadi.
    const isAdmin = ROLE_PERMISSIONS[user.role].has('clients.readAll');
    if (isAdmin || ROLE_SEGMENT[user.role] === 'WHOLESALE') {
      if (deal) await openUnsorted(tx, deal, actor, vis(c));
      await tx.client.updateMany({
        where: { id: clientId, firstContactUserId: null },
        data: { firstContactUserId: userId },
      });
      return { result: 'NOT_CLAIMED', ownerId: null, ownerName: null };
    }
    const n = await claimOwner(tx, clientId, userId);
    if (n !== 1) return { result: 'TAKEN', ...(await ownerInfo(tx, clientId)) };
    if (deal) await openUnsorted(tx, deal, actor, { segment: c.segment, ownerId: userId });
    await recordAssigned(tx, {
      client: c,
      from: null,
      to: userId,
      via: 'FIRST_REPLY',
      actor,
      dealId: deal?.id ?? null,
    });
    return { result: 'CLAIMED', ownerId: userId, ownerName: user.name };
  });
}
