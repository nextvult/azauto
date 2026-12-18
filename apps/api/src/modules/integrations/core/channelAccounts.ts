import type { Channel, Segment } from '@azauto/shared';
import type { ServiceActor } from '../../../lib/actor.js';
import { withTx, type Tx } from '../../../lib/prisma.js';
import { createLeadSource } from '../../leads/leads.service.js';

/**
 * Kanal ulanganda 2-modul `ChannelAccount` (9.2.1): `integrationId`, `leadSourceId`
 * (avtomatik `CHANNEL` manba, analitikada «Instagram @akkaunt»), `isDefault`.
 *
 * Qaror: `ChannelAccount.integrationId` 2-modulda noyob. Telegram Business'da bitta bot
 * ostida bir nechta biznes ulanish bo'ladi, shuning uchun ularda `integrationId` ustuni
 * bo'sh, bog'lanish `config.integrationId` da (akkaunt `externalAccountId = connectionId`
 * bo'yicha topiladi). Hamma akkauntda `config.integrationId` bor.
 */

type LeadSourceKind = 'INSTAGRAM_COMMENT' | 'PHONE_IN' | 'PHONE_OUT';

export interface EnsureAccountInput {
  channel: Channel;
  name: string;
  externalAccountId: string;
  segment: Segment;
  integrationId: string;
  /** `false` — `ChannelAccount.integrationId` ustuni bo'sh qoladi (Telegram Business). */
  linkColumn?: boolean;
  config?: Record<string, unknown>;
  sourceName?: string;
}

/** Akkaunt bor bo'lsa qayta yoqiladi, yo'q bo'lsa manba bilan yaratiladi. */
export async function ensureChannelAccount(
  input: EnsureAccountInput,
  actor: ServiceActor,
  opts: { tx?: Tx } = {},
) {
  return withTx(opts.tx, async (tx) => {
    const config = { ...(input.config ?? {}), integrationId: input.integrationId };
    const existing = await tx.channelAccount.findFirst({
      where: {
        channel: input.channel,
        externalAccountId: input.externalAccountId,
        deletedAt: null,
      },
    });
    if (existing) {
      return tx.channelAccount.update({
        where: { id: existing.id },
        data: {
          isActive: true,
          name: input.name,
          config: { ...((existing.config ?? {}) as Record<string, unknown>), ...config },
          ...(input.linkColumn === false ? {} : { integrationId: input.integrationId }),
        },
      });
    }
    const source = await createLeadSource(
      {
        type: 'CHANNEL',
        channel: input.channel,
        segment: input.segment,
        name: (input.sourceName ?? input.name).slice(0, 100),
      },
      actor,
      { tx },
    );
    const hasDefault = await tx.channelAccount.findFirst({
      where: {
        channel: input.channel,
        isDefault: true,
        deletedAt: null,
        leadSourceId: {
          in: (
            await tx.leadSource.findMany({
              where: { segment: input.segment },
              select: { id: true },
            })
          ).map((l) => l.id),
        },
      },
      select: { id: true },
    });
    return tx.channelAccount.create({
      data: {
        channel: input.channel,
        name: input.name,
        externalAccountId: input.externalAccountId,
        leadSourceId: source.id,
        isDefault: !hasDefault,
        isActive: true,
        integrationId: input.linkColumn === false ? null : input.integrationId,
        config: config,
      },
    });
  });
}

/** Tizim manbasi (`kind` bo'yicha bitta, segmentga): «Instagram izoh», «Qo'ng'iroq», «Chiquvchi qo'ng'iroq». */
export async function ensureSystemLeadSource(
  input: { kind: LeadSourceKind; channel: Channel; segment: Segment; name: string },
  actor: ServiceActor,
  opts: { tx?: Tx } = {},
): Promise<string> {
  return withTx(opts.tx, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ls:${input.kind}:${input.channel}:${input.segment}`}))`;
    const found = await tx.leadSource.findFirst({
      where: { kind: input.kind, channel: input.channel, segment: input.segment, deletedAt: null },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    if (found) return found.id;
    const s = await createLeadSource(
      {
        type: 'CHANNEL',
        channel: input.channel,
        segment: input.segment,
        name: input.name,
        kind: input.kind,
      },
      actor,
      { tx },
    );
    return s.id;
  });
}

/** Integratsiyaga bog'langan akkauntlar (ustun yoki `config.integrationId` bo'yicha). */
export async function accountsOfIntegration(tx: Tx, integrationId: string) {
  return tx.channelAccount.findMany({
    where: {
      deletedAt: null,
      OR: [{ integrationId }, { config: { path: ['integrationId'], equals: integrationId } }],
    },
  });
}
