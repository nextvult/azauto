import { normalizePhone, type Segment } from '@azauto/shared';
import { SYSTEM_ACTOR, type ServiceActor } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { logger } from '../../../lib/logger.js';
import { transaction, type Tx } from '../../../lib/prisma.js';
import { findClientByPhone, getHiddenNumberBucket } from '../../clients/clients.service.js';
import { markConversationReplied } from '../../conversations/replied.js';
import { upsertCallMessage } from '../../conversations/system.service.js';
import { claimOnFirstReply, ingestLead } from '../../deals/ingest.service.js';
import { ensureSystemLeadSource } from '../core/channelAccounts.js';

/**
 * Tugagan qo'ng'iroq (9.10.2): ikkala manba (PBX, SIM ilova) shu bitta servisga keladi.
 * Hammasi bitta tranzaksiyada; hodisalar commit'dan keyin (`emit(..., { tx })`).
 */

export type CallSourceT = 'PBX' | 'SIM_APP';
export type CallOutcomeT = 'ANSWERED' | 'MISSED' | 'REJECTED' | 'NO_ANSWER';

export interface CallReport {
  source: CallSourceT;
  externalId: string;
  direction: 'IN' | 'OUT';
  result: CallOutcomeT;
  phone: string;
  segment: Segment;
  isWholesaleLine: boolean;
  userId?: string | null;
  extension?: string | null;
  deviceId?: string | null;
  line?: string | null;
  startedAt: Date;
  answeredAt?: Date | null;
  endedAt: Date;
  talkSec: number;
  hasRecording?: boolean;
}

export type CallProcessResult =
  | { status: 'accepted'; callId: string; clientId: string | null }
  | { status: 'duplicate'; callId: string | null }
  | { status: 'skipped'; reason: 'INTERNAL_CALL' };

const SOURCE_NAMES = {
  PHONE_IN: "Qo'ng'iroq",
  PHONE_OUT: "Chiquvchi qo'ng'iroq",
} as const;

/** «Qo'ng'iroq» / «Chiquvchi qo'ng'iroq» tizim manbasi (segment bo'yicha bitta). */
export function phoneLeadSource(kind: 'PHONE_IN' | 'PHONE_OUT', segment: Segment, tx?: Tx) {
  return ensureSystemLeadSource(
    { kind, channel: 'PHONE', segment, name: SOURCE_NAMES[kind] },
    SYSTEM_ACTOR,
    tx ? { tx } : {},
  );
}

/** Segmentning `PHONE` kanal akkaunti (chatdagi qo'ng'iroq qatori uchun, 2-modul). */
export async function ensurePhoneAccount(tx: Tx, segment: Segment): Promise<string> {
  const externalAccountId = `phone:${segment}`;
  const where = { channel: 'PHONE' as const, externalAccountId, deletedAt: null };
  // Odatiy holat — akkaunt bor: qulfsiz (aks holda hamma qo'ng'iroqlar segment bo'yicha ketma-ket).
  const existing = await tx.channelAccount.findFirst({ where, select: { id: true } });
  if (existing) return existing.id;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`acc:PHONE:${segment}`}))`;
  const found = await tx.channelAccount.findFirst({ where, select: { id: true } });
  if (found) return found.id;
  const leadSourceId = await phoneLeadSource('PHONE_IN', segment, tx);
  const acc = await tx.channelAccount.create({
    data: {
      channel: 'PHONE',
      name: 'Telefon',
      externalAccountId,
      leadSourceId,
      isDefault: true,
      isActive: true,
    },
    select: { id: true },
  });
  return acc.id;
}

/** 2-modul chat qatori natijasi (`CallResult`): `REJECTED` → `MISSED`. */
function messageResult(r: CallOutcomeT): 'ANSWERED' | 'MISSED' | 'NO_ANSWER' {
  return r === 'REJECTED' ? 'MISSED' : r;
}

export async function processCompletedCall(report: CallReport): Promise<CallProcessResult> {
  const phone = normalizePhone(report.phone ?? '');
  const isHidden = !phone;
  // 2-qadam: yashirin / qisqa raqamli chiquvchi — ichki qo'ng'iroq, yozilmaydi (manba 1.3.2).
  if (isHidden && report.direction === 'OUT') return { status: 'skipped', reason: 'INTERNAL_CALL' };

  return transaction(async (tx) => {
    // 1-qadam: takror (`UNIQUE (source, externalId)`).
    const inserted = await tx.call.createManyAndReturn({
      data: [
        {
          source: report.source,
          externalId: report.externalId,
          direction: report.direction,
          result: report.result,
          phoneRaw: report.phone.slice(0, 50),
          phoneE164: phone?.e164 ?? null,
          isHidden,
          segment: report.segment,
          userId: report.userId ?? null,
          extension: report.extension ?? null,
          deviceId: report.deviceId ?? null,
          line: report.line ?? null,
          isWholesaleLine: report.isWholesaleLine,
          startedAt: report.startedAt,
          answeredAt: report.answeredAt ?? null,
          endedAt: report.endedAt,
          talkSec: report.talkSec,
          recordingStatus: report.hasRecording ? 'EXPECTED' : 'NONE',
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    const call = inserted[0];
    if (!call) {
      const prev = await tx.call.findUnique({
        where: { source_externalId: { source: report.source, externalId: report.externalId } },
        select: { id: true },
      });
      return { status: 'duplicate', callId: prev?.id ?? null } as const;
    }

    const userId = report.userId ?? null;
    const actor: ServiceActor = { type: 'SYSTEM', ...(userId ? { userId } : {}) };
    let clientId: string;
    let clientSegment: Segment = report.segment;
    let dealId: string | null | undefined;
    let isNewClient = false;
    let affectsDeal = true;

    if (!phone) {
      // Yashirin kiruvchi: umumiy kartaga, lid/vazifa/bildirishnoma yo'q (1.4.1).
      const bucket = await getHiddenNumberBucket(report.segment, { tx });
      clientId = bucket.id;
      affectsDeal = false;
    } else {
      const own = await findClientByPhone(report.segment, phone.e164);
      const retail =
        !own && report.isWholesaleLine && report.segment === 'WHOLESALE'
          ? await findClientByPhone('RETAIL', phone.e164)
          : null;
      if (retail) {
        // 4-qadam: optom liniyasi + dona mijoz → faqat tarix (manba 1.3.5).
        clientId = retail.id;
        clientSegment = 'RETAIL';
        affectsDeal = false;
      } else if (report.direction === 'IN') {
        const r = await ingestLead(
          {
            segment: report.segment,
            channel: 'PHONE',
            phones: [phone.e164],
            name: phone.e164,
            leadSourceId: await phoneLeadSource('PHONE_IN', report.segment, tx),
            forceStage: 'FIRST',
            defaultOwnerId: report.isWholesaleLine && userId ? userId : null,
            actor,
          },
          { tx },
        );
        clientId = r.client.id;
        isNewClient = r.isNewClient;
        dealId = r.deal?.id ?? null;
      } else if (own) {
        clientId = own.id;
      } else {
        // 6-qadam: chiquvchi, mijoz yo'q → murojaatsiz karta.
        const r = await ingestLead(
          {
            segment: report.segment,
            channel: 'PHONE',
            phones: [phone.e164],
            name: phone.e164,
            leadSourceId: await phoneLeadSource('PHONE_OUT', report.segment, tx),
            noDeal: true,
            inbound: false,
            defaultOwnerId: userId,
            actor,
          },
          { tx },
        );
        clientId = r.client.id;
        isNewClient = r.isNewClient;
        dealId = null;
      }
    }

    // 7-qadam: mas'ul (1.9.3 qoidalari `claimOnFirstReply` ichida: admin/optom mas'ul bo'lmaydi).
    if (affectsDeal && userId && (report.direction === 'OUT' || report.talkSec > 0)) {
      await claimOnFirstReply(clientId, userId, { tx });
    }

    // 9-qadam: chat qatori va «javob kerak».
    const accountId = await ensurePhoneAccount(tx, clientSegment);
    const msg = await upsertCallMessage(
      {
        callId: call.id,
        accountId,
        clientId,
        ...(dealId !== undefined ? { dealId } : {}),
        direction: report.direction,
        result: messageResult(report.result),
        durationSec: report.talkSec,
        userId,
        at: report.startedAt,
      },
      { tx },
    );
    if (affectsDeal && (report.talkSec > 0 || report.direction === 'OUT')) {
      await markConversationReplied({ clientId, userId, via: 'CALL', at: report.endedAt }, { tx });
    }
    await tx.call.update({ where: { id: call.id }, data: { clientId, messageId: msg.id } });

    // 10-qadam: hodisalar (commit'dan keyin).
    await domainEvents.emit(
      'call.completed',
      {
        callId: call.id,
        clientId,
        segment: clientSegment,
        userId,
        direction: report.direction,
        result: report.result,
        talkSec: report.talkSec,
        startedAt: report.startedAt.toISOString(),
        answeredAt: report.answeredAt?.toISOString() ?? null,
        endedAt: report.endedAt.toISOString(),
        isNewClient,
        isWholesaleLine: report.isWholesaleLine,
        isHidden,
        affectsDeal,
      },
      { tx },
    );
    if (
      report.direction === 'IN' &&
      (report.result === 'MISSED' || report.result === 'REJECTED') &&
      affectsDeal
    ) {
      await domainEvents.emit(
        'call.missed',
        {
          callId: call.id,
          clientId,
          segment: clientSegment,
          phone: phone?.e164 ?? null,
          line: report.line ?? null,
          at: report.startedAt.toISOString(),
        },
        { tx },
      );
    }
    logger.debug({ callId: call.id, clientId }, "qo'ng'iroq yozildi");
    return { status: 'accepted', callId: call.id, clientId } as const;
  });
}
