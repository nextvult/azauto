import { normalizePhone, type Channel, type Segment, type TargetRef } from '@azauto/shared';
import { AppError } from '../../lib/errors.js';
import { prisma, type Db } from '../../lib/prisma.js';
import {
  accountServes,
  identityAddress,
  identityView,
  loadAccounts,
  writableCaps,
  type ChannelAccountView,
  type ChannelCapabilities,
  type ClientIdentityView,
} from './channels.js';

/** Yuborish maqsadi (2.7.3) va 24 soat oynasi (2.10.3). */

export type WindowState =
  | { state: 'OPEN'; expiresAt: string }
  | { state: 'HUMAN_AGENT'; expiresAt: string }
  | { state: 'CLOSED' }
  | { state: 'NONE' };

export interface ResolvedTarget {
  key: string;
  channel: Channel;
  account: ChannelAccountView;
  caps: ChannelCapabilities;
  identity: ClientIdentityView | null;
  address: string;
  isNewChat: boolean;
  window: WindowState;
}

export function windowState(
  caps: ChannelCapabilities,
  lastIn: Date | null,
  now = Date.now(),
): WindowState {
  if (!caps.replyWindow) return { state: 'NONE' };
  if (!lastIn) return { state: 'CLOSED' };
  const age = now - lastIn.getTime();
  const { hours, humanAgentHours } = caps.replyWindow;
  if (age < hours * 3600_000) {
    return {
      state: 'OPEN',
      expiresAt: new Date(lastIn.getTime() + hours * 3600_000).toISOString(),
    };
  }
  if (humanAgentHours && age < humanAgentHours * 3600_000) {
    return {
      state: 'HUMAN_AGENT',
      expiresAt: new Date(lastIn.getTime() + humanAgentHours * 3600_000).toISOString(),
    };
  }
  return { state: 'CLOSED' };
}

/** Profil bo'yicha oxirgi kiruvchi vaqt (indeks `(identityId, direction, occurredAt DESC)`). */
export async function lastInboundByIdentity(
  identityIds: string[],
  db: Db = prisma,
): Promise<Map<string, Date>> {
  if (!identityIds.length) return new Map();
  const rows = await db.$queryRaw<Array<{ identityId: string; at: Date }>>`
    SELECT i.id AS "identityId", m."occurredAt" AS at
    FROM unnest(${identityIds}::uuid[]) AS i(id)
    CROSS JOIN LATERAL (
      SELECT "occurredAt" FROM "Message"
      WHERE "identityId" = i.id AND direction = 'IN'
      ORDER BY "occurredAt" DESC LIMIT 1) m`;
  return new Map(rows.map((r) => [r.identityId, r.at]));
}

const keyOf = (channel: Channel, accountId: string, tail: string) =>
  `${channel.toLowerCase()}:${accountId}:${tail}`;

/** Mijozning hamma yozish maqsadlari va standart maqsad (2.7.3). */
export async function listTargets(
  client: { id: string; segment: Segment },
  db: Db = prisma,
): Promise<{ targets: ResolvedTarget[]; defaultKey: string | null }> {
  const [identities, phones, accounts] = await Promise.all([
    db.clientIdentity.findMany({ where: { clientId: client.id }, orderBy: { createdAt: 'asc' } }),
    db.clientPhone.findMany({ where: { clientId: client.id }, orderBy: { position: 'asc' } }),
    loadAccounts(db),
  ]);
  const usable = accounts
    .filter((a) => accountServes(a, client.segment))
    .map((a) => ({ a, caps: writableCaps(a) }))
    .filter((x): x is { a: ChannelAccountView; caps: ChannelCapabilities } => !!x.caps);
  const byId = new Map(usable.map((x) => [x.a.id, x]));
  const lastIn = await lastInboundByIdentity(
    identities.map((i) => i.id),
    db,
  );
  const targets: ResolvedTarget[] = [];
  for (const i of identities) {
    const x = byId.get(i.accountId);
    if (!x || x.a.channel !== i.channel) continue;
    const view = identityView(i);
    targets.push({
      key: keyOf(i.channel, i.accountId, i.id),
      channel: i.channel,
      account: x.a,
      caps: x.caps,
      identity: view,
      address: identityAddress(view),
      isNewChat: false,
      window: windowState(x.caps, lastIn.get(i.id) ?? null),
    });
  }
  // Telefon bo'yicha «yangi chat» (manba 2.13).
  for (const x of usable.filter((u) => u.caps.canInitiateByPhone)) {
    for (const p of phones) {
      if (targets.some((t) => t.account.id === x.a.id && t.identity && !t.isNewChat)) continue;
      targets.push({
        key: keyOf(x.a.channel, x.a.id, p.e164),
        channel: x.a.channel,
        account: x.a,
        caps: x.caps,
        identity: null,
        address: p.e164,
        isNewChat: true,
        window: x.caps.replyWindow ? { state: 'CLOSED' } : { state: 'NONE' },
      });
    }
  }
  // Standart: oxirgi kiruvchi profil, bo'lmasa oxirgi chiquvchi, bo'lmasa birinchisi.
  let defaultKey: string | null = null;
  for (const direction of ['IN', 'OUT'] as const) {
    const m = await db.message.findFirst({
      where: { clientId: client.id, direction, channelAccountId: { not: null } },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      select: { identityId: true, channelAccountId: true, address: true },
    });
    if (!m) continue;
    const t =
      targets.find((x) => m.identityId && x.identity?.id === m.identityId) ??
      targets.find((x) => x.account.id === m.channelAccountId && x.address === m.address);
    if (t) {
      defaultKey = t.key;
      break;
    }
  }
  defaultKey ??= targets[0]?.key ?? null;
  return { targets, defaultKey };
}

/**
 * So'rovdagi maqsadni aniqlash (2.7.2, 3-qadam). Kanal yozib bo'lmaydigan yoki akkaunt faol
 * bo'lmasa → `409 MESSAGE_CHANNEL_UNAVAILABLE`; profil yoki manzil mijozniki bo'lmasa →
 * `400 MESSAGE_TARGET_INVALID`.
 */
export async function resolveTarget(
  client: { id: string; segment: Segment },
  ref: TargetRef | 'DEFAULT' | undefined,
  db: Db = prisma,
  filter?: { channels?: Channel[] },
): Promise<ResolvedTarget> {
  const { targets, defaultKey } = await listTargets(client, db);
  const allowed = (t: ResolvedTarget) => !filter?.channels || filter.channels.includes(t.channel);
  if (!ref || ref === 'DEFAULT') {
    const t = targets.find((x) => x.key === defaultKey && allowed(x)) ?? targets.find(allowed);
    if (!t) throw new AppError('MESSAGE_CHANNEL_UNAVAILABLE', { details: { reason: 'NO_TARGET' } });
    return t;
  }
  const accounts = await loadAccounts(db, { ids: [ref.accountId] });
  const acc = accounts[0];
  const caps =
    acc && acc.channel === ref.channel && accountServes(acc, client.segment)
      ? writableCaps(acc)
      : null;
  if (!acc || !caps) {
    throw new AppError('MESSAGE_CHANNEL_UNAVAILABLE', {
      details: { channel: ref.channel, accountId: ref.accountId },
    });
  }
  if (ref.identityId) {
    const t = targets.find((x) => x.identity?.id === ref.identityId && x.account.id === acc.id);
    if (!t)
      throw new AppError('MESSAGE_TARGET_INVALID', { details: { identityId: ref.identityId } });
    return t;
  }
  // Profilsiz: shu akkauntdagi profil bo'lsa — o'sha, aks holda telefon bo'yicha yangi chat.
  if (!ref.address) {
    const t = targets.find((x) => x.account.id === acc.id && !x.isNewChat);
    if (t) return t;
    const p = targets.find((x) => x.account.id === acc.id);
    if (p) return p;
    throw new AppError('MESSAGE_TARGET_INVALID', { details: { reason: 'NO_ADDRESS' } });
  }
  if (!caps.canInitiateByPhone) {
    throw new AppError('MESSAGE_CHANNEL_UNAVAILABLE', { details: { reason: 'CANNOT_INITIATE' } });
  }
  const e164 = normalizePhone(ref.address)?.e164;
  const t = targets.find((x) => x.account.id === acc.id && x.isNewChat && x.address === e164);
  if (!t) throw new AppError('MESSAGE_TARGET_INVALID', { details: { address: ref.address } });
  return t;
}
