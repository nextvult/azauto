import type { DealStatus } from '@azauto/shared';
import { toActorRef } from './crm.events.js';
import { isUserActor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { withTx, type Prisma, type Tx } from '../../lib/prisma.js';
import { ACTIVE, closeAsMerged, type Opts } from '../deals/deals.service.js';
import { refreshSearchText } from './clientData.js';
import { ADDRESS_MIN_DISTANCE_M, MAX_ADDRESSES, vis } from './clients.service.js';
import { publish, writeClientEvent } from './crm.events.js';
import { haversineMeters } from '@azauto/shared';

/** Kartalarni birlashtirish (1.15) va boshqa modullar hook'lari (S.2.3). */

export interface ClientMergeContext {
  tx: Tx;
  primaryId: string;
  secondaryId: string;
  /** `LOST (MERGED)` qilingan → qolgan faol murojaat. */
  dealMoves: Array<{ fromDealId: string; toDealId: string }>;
  actor: ServiceActor;
}

type Hook = { key: string; fn: (ctx: ClientMergeContext) => Promise<void> };
const hooks: Hook[] = [];

/** Kalit `modul.nom` (masalan `2.messages`); modul raqami tartibida chaqiriladi (S.2.3). */
export function registerClientMergeHook(
  key: string,
  fn: (ctx: ClientMergeContext) => Promise<void>,
): () => void {
  if (hooks.some((h) => h.key === key)) throw new Error(`merge hook "${key}" allaqachon bor`);
  const h = { key, fn };
  hooks.push(h);
  return () => {
    const i = hooks.indexOf(h);
    if (i >= 0) hooks.splice(i, 1);
  };
}

const moduleNo = (key: string) => Number.parseInt(key, 10) || 0;

const RANK: Partial<Record<DealStatus, number>> = { OPEN: 3, UNSORTED: 2, SPAM: 1 };

/** Faqat raqam va belgilardan iborat ism (masalan telefon) — ikkinchisining ismi olinadi. */
const isNumericName = (n: string) => /^[\d\s+()-]+$/.test(n);

/** `mergeClients` (S.2.3, 1.15.2): hammasi bitta tranzaksiyada. */
export async function mergeClients(
  primaryId: string,
  secondaryId: string,
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ primaryId: string }> {
  if (primaryId === secondaryId) throw new AppError('CLIENT_MERGE_INVALID');
  return withTx(opts.tx, async (tx) => {
    // Ikki karta bir vaqtda birlashtirilmasligi uchun ID tartibida qulflanadi (1.15.1).
    const ids = [primaryId, secondaryId].sort();
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id IN (${ids[0]}::uuid, ${ids[1]}::uuid)
      ORDER BY id FOR NO KEY UPDATE`;
    // Tranzaksiya bitta ulanishda: so'rovlar ketma-ket.
    const p = await tx.client.findUnique({
      where: { id: primaryId },
      include: { wholesaleProfile: true },
    });
    const s = await tx.client.findUnique({
      where: { id: secondaryId },
      include: { wholesaleProfile: true },
    });
    if (
      !p ||
      !s ||
      p.deletedAt ||
      s.deletedAt ||
      p.segment !== s.segment ||
      (isUserActor(actor) && p.segment !== actor.segment)
    ) {
      throw new AppError('CLIENT_MERGE_INVALID');
    }

    // 1. Telefonlar: avval ikkinchisidan o'chiriladi (noyob indeks buzilmasligi uchun).
    const pPhones = await tx.clientPhone.findMany({ where: { clientId: p.id } });
    const sPhones = await tx.clientPhone.findMany({
      where: { clientId: s.id },
      orderBy: { position: 'asc' },
    });
    await tx.clientPhone.deleteMany({ where: { clientId: s.id } });
    let pos = Math.max(-1, ...pPhones.map((x) => x.position)) + 1;
    const known = new Set(pPhones.map((x) => x.key));
    for (const ph of sPhones) {
      if (known.has(ph.key)) continue;
      known.add(ph.key);
      await tx.clientPhone.create({
        data: {
          clientId: p.id,
          segment: p.segment,
          raw: ph.raw,
          e164: ph.e164,
          key: ph.key,
          isPrimary: pPhones.length === 0 && pos === 0,
          position: pos++,
        },
      });
    }

    // Identity, mashinalar.
    await tx.clientIdentity.updateMany({ where: { clientId: s.id }, data: { clientId: p.id } });
    await tx.clientVehicle.updateMany({ where: { clientId: s.id }, data: { clientId: p.id } });

    // Manzillar (8 ta limiti va 40 m qoidasi bilan).
    const pAddr = await tx.clientAddress.findMany({ where: { clientId: p.id } });
    const sAddr = await tx.clientAddress.findMany({
      where: { clientId: s.id },
      orderBy: { createdAt: 'asc' },
    });
    const kept = [...pAddr];
    for (const a of sAddr) {
      if (
        kept.length < MAX_ADDRESSES &&
        !kept.some((k) => haversineMeters(k, a) <= ADDRESS_MIN_DISTANCE_M)
      ) {
        await tx.clientAddress.update({ where: { id: a.id }, data: { clientId: p.id } });
        kept.push(a);
      } else {
        await tx.clientAddress.delete({ where: { id: a.id } });
      }
    }

    // Maydonlar.
    const data: Prisma.ClientUncheckedUpdateInput = {};
    if (!p.avatarUrl && s.avatarUrl) data.avatarUrl = s.avatarUrl;
    if (!p.region && s.region) data.region = s.region;
    if (!p.telegramUsername && s.telegramUsername) data.telegramUsername = s.telegramUsername;
    if (!p.sourceCode && s.sourceCode) data.sourceCode = s.sourceCode;
    if (!p.leadSourceId && s.leadSourceId) data.leadSourceId = s.leadSourceId;
    const pCf = (p.customFields ?? {}) as Record<string, unknown>;
    const sCf = (s.customFields ?? {}) as Record<string, unknown>;
    if (Object.keys(sCf).some((k) => !(k in pCf))) data.customFields = { ...sCf, ...pCf } as never;
    if (isNumericName(p.name) && !isNumericName(s.name)) data.name = s.name;
    // Mas'ul (manba 3.3): asosiyda bo'lmasa — ikkinchisining mas'uli, bo'lmasa birinchi aloqa.
    const firstContact = p.firstContactUserId ?? s.firstContactUserId;
    if (!p.ownerId) data.ownerId = s.ownerId ?? firstContact ?? null;
    if (!p.firstContactUserId && s.firstContactUserId)
      data.firstContactUserId = s.firstContactUserId;
    const max = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b);
    data.lastInboundAt = max(p.lastInboundAt, s.lastInboundAt);
    data.lastOutboundAt = max(p.lastOutboundAt, s.lastOutboundAt);
    data.lastMessageAt = max(p.lastMessageAt, s.lastMessageAt);
    if (!p.lastInboundAt || (s.lastInboundAt && s.lastInboundAt > p.lastInboundAt)) {
      data.lastInboundPreview = s.lastInboundPreview;
      data.lastInboundChannel = s.lastInboundChannel;
    }
    data.waitingForProduct = p.waitingForProduct || s.waitingForProduct;
    data.purchasesCount = p.purchasesCount + s.purchasesCount;
    data.purchasesSumUzs = p.purchasesSumUzs.add(s.purchasesSumUzs);
    if (!p.wholesaleProfile && s.wholesaleProfile) {
      const { clientId: _c, updatedAt: _u, ...wp } = s.wholesaleProfile;
      await tx.clientWholesaleProfile.delete({ where: { clientId: s.id } });
      await tx.clientWholesaleProfile.create({ data: { ...wp, clientId: p.id } });
    }
    const ownerId = (data.ownerId as string | null | undefined) ?? p.ownerId;

    // 3. Ikkita faol murojaat: voronkada yuqoriroq bo'lgani qoladi.
    const actives = await tx.deal.findMany({
      where: { clientId: { in: [p.id, s.id] }, status: { in: ACTIVE } },
      select: { id: true, status: true, stage: { select: { position: true } } },
    });
    const dealMoves: ClientMergeContext['dealMoves'] = [];
    if (actives.length === 2) {
      const score = (d: (typeof actives)[number]) =>
        (RANK[d.status] ?? 0) * 1_000_000 + (d.stage?.position ?? 0);
      const [keep, drop] = [...actives].sort((a, b) => score(b) - score(a)) as [
        (typeof actives)[number],
        (typeof actives)[number],
      ];
      await closeAsMerged(tx, drop.id, { segment: p.segment, ownerId });
      dealMoves.push({ fromDealId: drop.id, toDealId: keep.id });
    }

    // 2. Ko'chiriladigan yozuvlar.
    await tx.deal.updateMany({ where: { clientId: s.id }, data: { clientId: p.id } });
    await tx.complaint.updateMany({ where: { clientId: s.id }, data: { clientId: p.id } });
    await tx.productRequest.updateMany({ where: { clientId: s.id }, data: { clientId: p.id } });
    await tx.formSubmission.updateMany({ where: { clientId: s.id }, data: { clientId: p.id } });
    await tx.clientEvent.updateMany({ where: { clientId: s.id }, data: { clientId: p.id } });
    const stars = await tx.clientStar.findMany({ where: { clientId: s.id } });
    for (const st of stars) {
      await tx.clientStar.upsert({
        where: { userId_clientId: { userId: st.userId, clientId: p.id } },
        create: { userId: st.userId, clientId: p.id },
        update: {},
      });
    }
    await tx.clientStar.deleteMany({ where: { clientId: s.id } });

    // Boshqa modullar (xabarlar, vazifalar, buyurtmalar…) — shu tranzaksiyada.
    const ctx: ClientMergeContext = { tx, primaryId: p.id, secondaryId: s.id, dealMoves, actor };
    const ordered = hooks
      .map((h, i) => ({ h, i }))
      .sort((a, b) => moduleNo(a.h.key) - moduleNo(b.h.key) || a.i - b.i);
    for (const { h } of ordered) await h.fn(ctx);

    // 4. Ikkinchi karta savatga.
    await tx.client.update({
      where: { id: s.id },
      data: {
        deletedAt: new Date(),
        deletedById: toActorRef(actor).userId ?? null,
        mergedIntoId: p.id,
        version: { increment: 1 },
      },
    });
    await tx.client.update({ where: { id: p.id }, data: { ...data, version: { increment: 1 } } });

    // 5. Tarix va qidiruv matni.
    for (const id of [p.id, s.id]) {
      await writeClientEvent(tx, {
        clientId: id,
        actor,
        type: 'client.merged',
        data: { primaryId: p.id, secondaryId: s.id, dealMoves },
      });
    }
    await refreshSearchText(tx, p.id);

    // 6. Hodisa: ochiq ekranlar ikkinchi kartani yopib, asosiysini ochadi.
    await publish(
      tx,
      'client.merged',
      { primaryId: p.id, secondaryId: s.id },
      { to: vis({ segment: p.segment, ownerId }) },
    );
    return { primaryId: p.id };
  });
}
