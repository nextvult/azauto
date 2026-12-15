import {
  SEGMENTS,
  type ChannelAccountCreateBody,
  type ChannelAccountPatchBody,
} from '@azauto/shared';
import { metaOfAny, type Actor, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { Prisma, transaction, type Tx } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { getSetting } from '../settings/settings.service.js';
import { getAdapter, loadAccount, loadAccounts, type ChannelAccountView } from './channels.js';

/** Kanal akkauntlari (2.10.1). Haqiqiy kanallarni 9-modul ulash oqimi bilan yaratadi. */

function publicView(a: ChannelAccountView) {
  return {
    id: a.id,
    channel: a.channel,
    name: a.name,
    externalAccountId: a.externalAccountId,
    leadSourceId: a.leadSourceId,
    segment: a.segment,
    isDefault: a.isDefault,
    isActive: a.isActive,
    config: a.config,
    adapterConnected: !!getAdapter(a.channel),
  };
}

export async function listChannelAccounts() {
  return { items: (await loadAccounts()).map(publicView) };
}

async function checkLeadSource(tx: Tx, leadSourceId: string | null | undefined) {
  if (!leadSourceId) return null;
  const ls = await tx.leadSource.findFirst({
    where: { id: leadSourceId, deletedAt: null, type: 'CHANNEL' },
    select: { id: true, segment: true },
  });
  if (!ls) throw validationError({ leadSourceId: ['NOT_FOUND'] });
  return ls;
}

/** `isDefault`: shu kanal va segmentda bitta. */
async function unsetOtherDefaults(
  tx: Tx,
  a: { id: string; channel: string; leadSourceId: string | null },
) {
  const seg = a.leadSourceId
    ? (await tx.leadSource.findUnique({ where: { id: a.leadSourceId }, select: { segment: true } }))
        ?.segment
    : null;
  const others = await loadAccounts(tx, { channel: a.channel as never });
  for (const o of others) {
    if (o.id !== a.id && o.isDefault && o.segment === (seg ?? null)) {
      await tx.channelAccount.update({ where: { id: o.id }, data: { isDefault: false } });
    }
  }
}

export async function createChannelAccount(actor: Actor, body: ChannelAccountCreateBody) {
  const id = await transaction(async (tx) => {
    await checkLeadSource(tx, body.leadSourceId);
    let row;
    try {
      row = await tx.channelAccount.create({
        data: {
          channel: body.channel,
          name: body.name,
          externalAccountId: body.externalAccountId ?? null,
          leadSourceId: body.leadSourceId ?? null,
          isDefault: body.isDefault,
          isActive: body.isActive,
          config: body.config as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError('CONFLICT', { details: { externalAccountId: body.externalAccountId } });
      }
      throw err;
    }
    if (row.isDefault) await unsetOtherDefaults(tx, row);
    await writeAudit(tx, metaOfAny(actor), {
      action: 'channelAccount.create',
      entityType: 'ChannelAccount',
      entityId: row.id,
      after: { channel: row.channel, name: row.name },
    });
    return row.id;
  });
  return publicView((await loadAccount(id))!);
}

export async function updateChannelAccount(
  actor: Actor,
  id: string,
  body: ChannelAccountPatchBody,
) {
  await transaction(async (tx) => {
    const cur = await tx.channelAccount.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND');
    if (body.leadSourceId !== undefined) await checkLeadSource(tx, body.leadSourceId);
    const row = await tx.channelAccount.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.leadSourceId !== undefined ? { leadSourceId: body.leadSourceId } : {}),
        ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.config !== undefined ? { config: body.config as Prisma.InputJsonValue } : {}),
      },
    });
    if (row.isDefault) await unsetOtherDefaults(tx, row);
    await writeAudit(tx, metaOfAny(actor), {
      action: 'channelAccount.update',
      entityType: 'ChannelAccount',
      entityId: id,
      after: body,
    });
  });
  return publicView((await loadAccount(id))!);
}

/** Yumshoq o'chirish: tarixdagi xabarlar qoladi. */
export async function deleteChannelAccount(actor: Actor, id: string): Promise<void> {
  await transaction(async (tx) => {
    const r = await tx.channelAccount.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), isActive: false, isDefault: false },
    });
    if (!r.count) throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND');
    await writeAudit(tx, metaOfAny(actor), {
      action: 'channelAccount.delete',
      entityType: 'ChannelAccount',
      entityId: id,
    });
  });
}

export async function listStickers(id: string) {
  const a = await loadAccount(id);
  if (!a || !a.isActive) throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND');
  const adapter = getAdapter(a.channel);
  return { items: adapter?.listStickers ? await adapter.listStickers(a) : [] };
}

/**
 * Seed (2.10.5): test kanali yoqiq bo'lsa har yoqilgan segment uchun bittadan
 * `LeadSource (CHANNEL, TEST)` va `ChannelAccount (TEST, isDefault)`. Takror chaqirish xavfsiz.
 */
export async function ensureTestChannel(actor: ServiceActor = { type: 'SYSTEM' }) {
  const enabled = await getSetting('company.segments');
  const out: Record<string, string> = {};
  for (const segment of SEGMENTS.filter((s) => enabled.includes(s))) {
    out[segment] = await transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('conversations:test-channel'))`;
      const all = await loadAccounts(tx, { channel: 'TEST' });
      const found = all.find((a) => a.segment === segment);
      if (found) return found.id;
      const ls = await tx.leadSource.create({
        data: {
          type: 'CHANNEL',
          channel: 'TEST',
          segment,
          name: `TEST (${segment})`,
          slug: `test-${segment.toLowerCase()}-${Date.now().toString(36)}`,
        },
      });
      const acc = await tx.channelAccount.create({
        data: {
          channel: 'TEST',
          name: `TEST ${segment}`,
          externalAccountId: `test-${segment.toLowerCase()}`,
          leadSourceId: ls.id,
          isDefault: true,
        },
      });
      await writeAudit(tx, metaOfAny(actor), {
        action: 'channelAccount.create',
        entityType: 'ChannelAccount',
        entityId: acc.id,
        after: { channel: 'TEST', segment },
      });
      return acc.id;
    });
  }
  return out;
}
