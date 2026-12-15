import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accounts, inbound, seedConv, sendAs, startConvWorkers } from '../../../test/conv.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { checkIntervention, recordIntervention } from './interventions.service.js';

beforeAll(() => {
  startConvWorkers();
});
beforeEach(seedConv);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

async function ownedClient(ownerId: string, accountId = accounts.RETAIL) {
  const a = await inbound({ accountId });
  await prisma.client.update({ where: { id: a.clientId! }, data: { ownerId } });
  return a;
}

describe('«sabab» qoidasi va Aralashuvlar jurnali (2.8)', () => {
  it('boshqa operatorning dona mijoziga sababsiz → 409 REASON_REQUIRED; sabab bilan → yuboriladi, jurnal, hodisa qatori, intervention.created, ownerIdAtSend', async () => {
    const created: unknown[] = [];
    cleanups.push(domainEvents.on('intervention.created', (p) => void created.push(p)));
    const owner = await createAndLogin('OPERATOR');
    const other = await createAndLogin('OPERATOR');
    const a = await ownedClient(owner.userId);
    const r1 = await sendAs(other.accessToken, a.clientId!, { expectedOwnerId: owner.userId });
    expect(r1.status).toBe(409);
    expect(r1.body.error).toMatchObject({
      code: 'MESSAGE_REASON_REQUIRED',
      details: { ownerId: owner.userId, ownerName: expect.any(String), reasons: expect.any(Array) },
    });
    expect(await prisma.message.count({ where: { direction: 'OUT' } })).toBe(0);

    const r2 = await sendAs(other.accessToken, a.clientId!, {
      expectedOwnerId: owner.userId,
      interventionReason: { code: 'OWNER_AWAY' },
    });
    expect(r2.status).toBe(201);
    expect(r2.body.messages[0].ownerAtSend).toMatchObject({ id: owner.userId });
    const iv = await prisma.intervention.findFirstOrThrow();
    expect(iv).toMatchObject({
      userId: other.userId,
      ownerId: owner.userId,
      clientId: a.clientId,
      kind: 'MESSAGE',
      reasonCode: 'OWNER_AWAY',
      messageCount: 1,
      firstMessageId: r2.body.messages[0].id,
      firstText: 'Javob',
    });
    const ev = await prisma.message.findFirstOrThrow({ where: { type: 'EVENT' } });
    expect(ev).toMatchObject({ direction: 'INTERNAL' });
    expect(ev.payload).toMatchObject({
      code: 'INTERVENTION',
      params: { reasonCode: 'OWNER_AWAY' },
    });
    expect(created).toEqual([
      expect.objectContaining({ interventionId: iv.id, reasonCode: 'OWNER_AWAY' }),
    ]);
    // Mas'ul o'zgarmaydi.
    expect((await prisma.client.findUniqueOrThrow({ where: { id: a.clientId! } })).ownerId).toBe(
      owner.userId,
    );

    // Shu kuni ikkinchisi sababsiz o'tadi.
    const r3 = await sendAs(other.accessToken, a.clientId!, { expectedOwnerId: owner.userId });
    expect(r3.status).toBe(201);
    expect((await prisma.intervention.findFirstOrThrow()).messageCount).toBe(2);
    expect(await prisma.message.count({ where: { type: 'EVENT' } })).toBe(1);

    // Ertasi kuni (kompaniya vaqt zonasida) — yana so'raladi.
    await prisma.$executeRaw`UPDATE "Intervention" SET "localDate" = "localDate" - 1`;
    const r4 = await sendAs(other.accessToken, a.clientId!, { expectedOwnerId: owner.userId });
    expect(r4.status).toBe(409);
    expect(r4.body.error.code).toBe('MESSAGE_REASON_REQUIRED');
    expect(await checkIntervention({ type: 'SYSTEM', userId: other.userId }, a.clientId!)).toEqual({
      required: true,
      givenToday: false,
      ownerId: owner.userId,
    });
  });

  it("optom menejer (optom segmentida) va admin uchun sabab so'ralmaydi, jurnalga yozilmaydi", async () => {
    const wm1 = await createAndLogin('WHOLESALE_MANAGER');
    const wm2 = await createAndLogin('WHOLESALE_MANAGER');
    const w = await ownedClient(wm1.userId, accounts.WHOLESALE);
    const r = await sendAs(wm2.accessToken, w.clientId!, { expectedOwnerId: wm1.userId });
    expect(r.status).toBe(201);
    expect(r.body.messages[0].ownerAtSend).toMatchObject({ id: wm1.userId });

    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await ownedClient(op.userId);
    const ra = await sendAs(admin.accessToken, a.clientId!, { expectedOwnerId: op.userId });
    expect(ra.status).toBe(201);
    expect(await prisma.intervention.count()).toBe(0);
  });

  it("OTHER izohsiz → 400 MESSAGE_REASON_INVALID; noma'lum kod ham", async () => {
    const owner = await createAndLogin('OPERATOR');
    const other = await createAndLogin('OPERATOR');
    const a = await ownedClient(owner.userId);
    const r = await sendAs(other.accessToken, a.clientId!, {
      expectedOwnerId: owner.userId,
      interventionReason: { code: 'OTHER' },
    });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('MESSAGE_REASON_INVALID');
    const r2 = await sendAs(other.accessToken, a.clientId!, {
      expectedOwnerId: owner.userId,
      interventionReason: { code: 'NOPE' },
    });
    expect(r2.body.error.code).toBe('MESSAGE_REASON_INVALID');
    const r3 = await sendAs(other.accessToken, a.clientId!, {
      expectedOwnerId: owner.userId,
      interventionReason: { code: 'OTHER', comment: 'Mijoz shoshilyapti' },
    });
    expect(r3.status).toBe(201);
  });

  it("jurnal: filtrlar va kursor; operator → 403; qo'ng'iroq yozuviga keyin sabab", async () => {
    const owner = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    for (let i = 0; i < 3; i++) {
      const a = await ownedClient(owner.userId);
      await sendAs(op2.accessToken, a.clientId!, {
        expectedOwnerId: owner.userId,
        interventionReason: { code: 'OWNER_BUSY' },
      });
    }
    const p1 = await api().get('/api/v1/interventions?limit=2').set(bearer(admin.accessToken));
    expect(p1.status).toBe(200);
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body.items[0]).toMatchObject({
      kind: 'MESSAGE',
      user: { id: op2.userId },
      owner: { id: owner.userId },
    });
    const p2 = await api()
      .get(`/api/v1/interventions?limit=2&cursor=${p1.body.nextCursor}`)
      .set(bearer(admin.accessToken));
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();
    const byUser = await api()
      .get(`/api/v1/interventions?userId=${owner.userId}`)
      .set(bearer(admin.accessToken));
    expect(byUser.body.items).toHaveLength(0);
    expect((await api().get('/api/v1/interventions').set(bearer(op2.accessToken))).status).toBe(
      403,
    );

    // Qo'ng'iroq (9-modul): sababsiz yozuv ochiladi, xodim keyin to'ldiradi.
    const c = await ownedClient(owner.userId);
    const call = await recordIntervention({
      actor: { type: 'SYSTEM', userId: op2.userId },
      clientId: c.clientId!,
      kind: 'CALL',
      callId: 'call-1',
      callDurationSec: 40,
    });
    expect(call).toMatchObject({ kind: 'CALL', reasonCode: null });
    const fill = await api()
      .post(`/api/v1/interventions/${call!.id}/reason`)
      .set(bearer(op2.accessToken))
      .send({ code: 'CLIENT_ASKED' });
    expect(fill.status).toBe(200);
    expect(fill.body.reasonCode).toBe('CLIENT_ASKED');
    const foreign = await api()
      .post(`/api/v1/interventions/${call!.id}/reason`)
      .set(bearer(owner.accessToken))
      .send({ code: 'CLIENT_ASKED' });
    expect(foreign.status).toBe(404);
  });
});
