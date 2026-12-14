import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { dealOf, lead, nextPhone, seedCrm, stagesOf } from '../../../test/crm.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { ingestLead } from './ingest.service.js';

beforeEach(seedCrm);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

/** Hodisalarni yozib olish (sync tinglovchi). */
function capture(...names: Parameters<typeof domainEvents.on>[0][]) {
  const got: Array<{ name: string; payload: unknown }> = [];
  for (const name of names) {
    cleanups.push(domainEvents.on(name, (payload) => void got.push({ name, payload })));
  }
  return got;
}

describe('ingestLead (1.8)', () => {
  it('parallel 10 ta ingestLead bitta telefon bilan → 1 mijoz va 1 faol murojaat', async () => {
    const phone = nextPhone();
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        ingestLead({ segment: 'RETAIL', channel: 'FORM', phones: [phone], name: `Ali ${i}` }),
      ),
    );
    expect(new Set(results.map((r) => r.client.id)).size).toBe(1);
    expect(results.filter((r) => r.isNewClient)).toHaveLength(1);
    expect(results.filter((r) => r.isNewDeal)).toHaveLength(1);
    expect(await prisma.client.count()).toBe(1);
    expect(await prisma.clientPhone.count()).toBe(1);
    expect(
      await prisma.deal.count({ where: { status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } } }),
    ).toBe(1);
  });

  it('parallel 10 ta ingestLead bitta identity bilan → 1 mijoz', async () => {
    const identity = { channel: 'TELEGRAM' as const, accountId: 'bot1', externalId: '777' };
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        ingestLead({ segment: 'RETAIL', channel: 'TELEGRAM', identity, phones: [] }),
      ),
    );
    expect(new Set(results.map((r) => r.client.id)).size).toBe(1);
    expect(await prisma.clientIdentity.count()).toBe(1);
  });

  it('WON murojaatli mijozga yangi lid → yangi murojaat, raqami keyingi', async () => {
    const phone = nextPhone();
    const first = await lead({ phones: [phone] });
    await prisma.deal.update({ where: { id: first.deal!.id }, data: { status: 'WON' } });
    const second = await lead({ phones: [phone] });
    expect(second.isNewClient).toBe(false);
    expect(second.isNewDeal).toBe(true);
    expect(second.deal!.number).toBe(first.deal!.number + 1);
  });

  it("SPAM murojaatli mijozga yangi lid → yangi murojaat ochilmaydi, o'sha spam ishlatiladi", async () => {
    const phone = nextPhone();
    const first = await lead({ phones: [phone] });
    await prisma.deal.update({ where: { id: first.deal!.id }, data: { status: 'SPAM' } });
    const second = await lead({ phones: [phone] });
    expect(second.isNewDeal).toBe(false);
    expect(second.deal!.id).toBe(first.deal!.id);
    expect(await prisma.deal.count()).toBe(1);
  });

  it("mavjud mijozni boyitadi: bo'sh viloyat, yangi telefon, mashina; hodisalar chiqadi", async () => {
    const events = capture('client.phone_added', 'client.vehicle_added', 'client.created');
    const phone = nextPhone();
    const a = await lead({ phones: [phone], region: null });
    const extra = nextPhone();
    const b = await lead({
      phones: [phone, extra],
      region: 'Andijon',
      vehicle: { model: 'Cobalt', year: 2020 },
    });
    expect(b.client.id).toBe(a.client.id);
    const c = await prisma.client.findUniqueOrThrow({
      where: { id: a.client.id },
      include: { phones: true, vehicles: true },
    });
    expect(c.region).toBe('Andijon');
    expect(c.phones.map((p) => p.e164).sort()).toEqual([phone, extra].sort());
    expect(c.vehicles.map((v) => v.model)).toEqual(['Cobalt']);
    expect(events.map((e) => e.name)).toEqual([
      'client.created',
      'client.phone_added',
      'client.vehicle_added',
    ]);
    expect(events[1]!.payload).toMatchObject({ source: 'LEAD', e164: extra });
  });

  it("mas'ulli mijozga yoki forceStage=FIRST bilan → 1-bosqich; aks holda UNSORTED", async () => {
    const [firstStage] = await stagesOf();
    const op = await createAndLogin('OPERATOR');
    const unsorted = await lead();
    expect(unsorted.deal!.status).toBe('UNSORTED');
    const owned = await lead({ defaultOwnerId: op.userId });
    expect(owned.deal).toMatchObject({ status: 'OPEN', stageId: firstStage!.id });
    // UNSORTED faol murojaat + qo'ng'iroq → 1-bosqichga o'tadi.
    const phone = nextPhone();
    await lead({ phones: [phone] });
    const call = await lead({ phones: [phone], forceStage: 'FIRST', channel: 'PHONE' });
    expect(call.deal).toMatchObject({ status: 'OPEN', stageId: firstStage!.id });
  });

  it('noDeal va inbound=false: murojaat ochilmaydi, faollik yozilmaydi', async () => {
    const r = await lead({ noDeal: true, inbound: false });
    expect(r.deal).toBeNull();
    const c = await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } });
    expect(c.lastInboundAt).toBeNull();
    expect(await prisma.deal.count()).toBe(0);
  });

  it("ism yo'q bo'lsa: profil nomi → telefon → «Ariza (manba)»", async () => {
    const phone = nextPhone();
    const a = await ingestLead({ segment: 'RETAIL', channel: 'FORM', phones: [phone] });
    expect(a.client.name).toBe(phone);
    const b = await ingestLead({
      segment: 'RETAIL',
      channel: 'FORM',
      phones: [],
      sourceName: 'Sayt',
    });
    expect(b.client.name).toBe('Ariza (Sayt)');
  });

  it("kompaniyaning o'z raqami mijozga qo'shilmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const own = nextPhone();
    await api()
      .patch('/api/v1/settings')
      .set(bearer(admin.accessToken))
      .send({ items: [{ key: 'company.ownPhones', value: [own] }] })
      .expect(200);
    const r = await lead({ phones: [own, nextPhone()] });
    const phones = await prisma.clientPhone.findMany({ where: { clientId: r.client.id } });
    expect(phones.map((p) => p.e164)).not.toContain(own);
    expect(phones).toHaveLength(1);
  });
});

describe('murojaat amallari (1.7)', () => {
  async function setup(role: 'OPERATOR' | 'ADMIN' = 'OPERATOR') {
    const user = await createAndLogin(role);
    const r = await lead({ defaultOwnerId: role === 'OPERATOR' ? user.userId : null });
    return { user, deal: await dealOf(r.client.id) };
  }

  it('bosqich: UNSORTED → OPEN; version eskirsa 409; hodisa S.4.1 payloadi bilan', async () => {
    const events = capture('deal.stage_changed');
    const admin = await createAndLogin('ADMIN');
    const r = await lead();
    const stages = await stagesOf();
    const res = await api()
      .patch(`/api/v1/deals/${r.deal!.id}/stage`)
      .set(bearer(admin.accessToken))
      .send({ stageId: stages[2]!.id, version: r.deal!.version });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'OPEN', stageId: stages[2]!.id });
    expect(res.body.stageChangedManuallyAt).not.toBeNull();
    expect(events[0]!.payload).toMatchObject({
      dealId: r.deal!.id,
      from: null,
      to: stages[2]!.id,
      toRole: 'INTERESTED',
      actorType: 'USER',
    });
    const stale = await api()
      .patch(`/api/v1/deals/${r.deal!.id}/stage`)
      .set(bearer(admin.accessToken))
      .send({ stageId: stages[1]!.id, version: r.deal!.version });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
  });

  it('boshqa segment bosqichi → 400 STAGE_INVALID; yopilgan murojaat → 409', async () => {
    const { user, deal } = await setup();
    const wholesale = await stagesOf('WHOLESALE');
    const bad = await api()
      .patch(`/api/v1/deals/${deal.id}/stage`)
      .set(bearer(user.accessToken))
      .send({ stageId: wholesale[0]!.id, version: deal.version });
    expect(bad.body.error.code).toBe('STAGE_INVALID');
    await prisma.deal.update({ where: { id: deal.id }, data: { status: 'WON' } });
    const closed = await api()
      .patch(`/api/v1/deals/${deal.id}/stage`)
      .set(bearer(user.accessToken))
      .send({ stageId: (await stagesOf())[1]!.id, version: deal.version });
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe('DEAL_INVALID_STATUS');
  });

  it("changeDealStage(expectedFromStageId) mos kelmasa — STATE_CHANGED, o'zgarmaydi", async () => {
    const { deal } = await setup();
    const { changeDealStage } = await import('./deals.service.js');
    const stages = await stagesOf();
    const r = await changeDealStage(
      deal.id,
      { stageId: stages[3]!.id, expectedFromStageId: stages[1]!.id },
      { type: 'AI', ruleKey: 'ai_stage_advance' },
    );
    expect(r.result).toBe('STATE_CHANGED');
    const ok = await changeDealStage(
      deal.id,
      { stageId: stages[3]!.id, expectedFromStageId: stages[0]!.id },
      { type: 'AI', ruleKey: 'ai_stage_advance' },
    );
    expect(ok.result).toBe('CHANGED');
    // AI o'zgartirganda «qo'lda» vaqti qo'yilmaydi.
    expect(ok.deal.stageChangedManuallyAt).toBeNull();
  });

  it('Sotildi: summa saqlanadi, deal.won manual=true; wonOnlyFromOrder → 409', async () => {
    const events = capture('deal.won', 'deal.closed');
    const { user, deal } = await setup();
    const res = await api()
      .post(`/api/v1/deals/${deal.id}/win`)
      .set(bearer(user.accessToken))
      .send({ amount: 150000, version: deal.version });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'WON', wonAmount: '150000', needsReply: false });
    expect(events.find((e) => e.name === 'deal.won')!.payload).toMatchObject({
      manual: true,
      amount: '150000',
    });

    const admin = await createAndLogin('ADMIN');
    await api()
      .patch('/api/v1/settings')
      .set(bearer(admin.accessToken))
      .send({ items: [{ key: 'sales.wonOnlyFromOrder', value: true }] })
      .expect(200);
    const other = await setup();
    const blocked = await api()
      .post(`/api/v1/deals/${other.deal.id}/win`)
      .set(bearer(other.user.accessToken))
      .send({ version: other.deal.version });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('DEAL_WON_ONLY_FROM_ORDER');
  });

  it("Olmadi + OUT_OF_STOCK: productText'siz 400; bilan → ProductRequest va waitingForProduct", async () => {
    const events = capture('product_request.created', 'deal.closed');
    const { user, deal } = await setup();
    const noText = await api()
      .post(`/api/v1/deals/${deal.id}/lose`)
      .set(bearer(user.accessToken))
      .send({ reasonCode: 'OUT_OF_STOCK', version: deal.version });
    expect(noText.status).toBe(400);
    expect(noText.body.error.details.fields.productText).toEqual(['REQUIRED']);

    const ok = await api()
      .post(`/api/v1/deals/${deal.id}/lose`)
      .set(bearer(user.accessToken))
      .send({ reasonCode: 'OUT_OF_STOCK', productText: 'Old kolodka', version: deal.version });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ status: 'LOST', lostReasonCode: 'OUT_OF_STOCK' });
    const pr = await prisma.productRequest.findFirstOrThrow({ where: { dealId: deal.id } });
    expect(pr).toMatchObject({ text: 'Old kolodka', status: 'PENDING' });
    const c = await prisma.client.findUniqueOrThrow({ where: { id: deal.clientId } });
    expect(c.waitingForProduct).toBe(true);
    expect(events.map((e) => e.name)).toEqual(['product_request.created', 'deal.closed']);
  });

  it("Olmadi: noma'lum sabab → 400 DEAL_LOST_REASON_INVALID; OTHER izohsiz → 400", async () => {
    const { user, deal } = await setup();
    const bad = await api()
      .post(`/api/v1/deals/${deal.id}/lose`)
      .set(bearer(user.accessToken))
      .send({ reasonCode: 'NOPE', version: deal.version });
    expect(bad.body.error.code).toBe('DEAL_LOST_REASON_INVALID');
    const other = await api()
      .post(`/api/v1/deals/${deal.id}/lose`)
      .set(bearer(user.accessToken))
      .send({ reasonCode: 'OTHER', version: deal.version });
    expect(other.status).toBe(400);
    expect(other.body.error.details.fields.comment).toEqual(['REQUIRED']);
  });

  it('loseDeal(commentCode) — avto-yopish: lostComment null, kod tarixda', async () => {
    const { deal } = await setup();
    const { loseDeal } = await import('./deals.service.js');
    await loseDeal(
      deal.id,
      { reasonCode: 'NO_ANSWER', commentCode: 'auto_9d' },
      { type: 'SYSTEM', ruleKey: 'stale_close' },
    );
    const d = await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
    expect(d).toMatchObject({ status: 'LOST', lostComment: null });
    const ev = await prisma.clientEvent.findFirstOrThrow({ where: { type: 'deal.lost' } });
    expect(ev).toMatchObject({ actorType: 'SYSTEM', data: { commentCode: 'auto_9d' } });
  });

  it("Spam'ni operator qayta ocholmaydi (403), admin ochadi; qayta ochilgan 1-bosqichda", async () => {
    const events = capture('deal.reopened');
    const { user, deal } = await setup();
    const spam = await api()
      .post(`/api/v1/deals/${deal.id}/spam`)
      .set(bearer(user.accessToken))
      .send({ reason: 'AD_SPAM', version: deal.version });
    expect(spam.body.status).toBe('SPAM');
    const byOp = await api()
      .post(`/api/v1/deals/${deal.id}/reopen`)
      .set(bearer(user.accessToken))
      .send({ reason: 'xato', version: spam.body.version });
    expect(byOp.status).toBe(403);
    const admin = await createAndLogin('ADMIN');
    const byAdmin = await api()
      .post(`/api/v1/deals/${deal.id}/reopen`)
      .set(bearer(admin.accessToken))
      .send({ reason: 'xato', version: spam.body.version });
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body).toMatchObject({
      status: 'OPEN',
      stageId: (await stagesOf())[0]!.id,
      needsReply: true,
      spamReason: null,
      closedAt: null,
    });
    expect(events).toHaveLength(1);
  });

  it("qayta ochish: mijozda boshqa faol murojaat bo'lsa → 409 DEAL_ACTIVE_EXISTS", async () => {
    const { user, deal } = await setup();
    await prisma.deal.update({ where: { id: deal.id }, data: { status: 'LOST' } });
    const phone = (
      await prisma.clientPhone.findFirstOrThrow({ where: { clientId: deal.clientId } })
    ).e164;
    await lead({ phones: [phone] }); // yangi faol murojaat
    const res = await api()
      .post(`/api/v1/deals/${deal.id}/reopen`)
      .set(bearer(user.accessToken))
      .send({ reason: 'qaytdi', version: deal.version });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEAL_ACTIVE_EXISTS');
  });

  it('mashina tanlash va summa: tarixga yoziladi; begona mashina → 400', async () => {
    const { user, deal } = await setup();
    const v = await prisma.clientVehicle.create({
      data: { clientId: deal.clientId, model: 'Nexia' },
    });
    const res = await api()
      .patch(`/api/v1/deals/${deal.id}`)
      .set(bearer(user.accessToken))
      .send({ vehicleId: v.id, amount: '99000.50', version: deal.version });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ vehicleId: v.id, amount: '99000.5' });
    const types = (await prisma.clientEvent.findMany({ where: { dealId: deal.id } })).map(
      (e) => e.type,
    );
    expect(types).toEqual(expect.arrayContaining(['deal.vehicle_selected', 'deal.amount_changed']));
    const other = await lead();
    const foreign = await prisma.clientVehicle.create({
      data: { clientId: other.client.id, model: 'X' },
    });
    const bad = await api()
      .patch(`/api/v1/deals/${deal.id}`)
      .set(bearer(user.accessToken))
      .send({ vehicleId: foreign.id, version: res.body.version });
    expect(bad.status).toBe(400);
  });

  it('mark-unread: needsReply = true', async () => {
    const { user, deal } = await setup();
    await prisma.deal.update({ where: { id: deal.id }, data: { needsReply: false } });
    const res = await api()
      .post(`/api/v1/deals/${deal.id}/mark-unread`)
      .set(bearer(user.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.needsReply).toBe(true);
  });

  it("boshqa segment murojaati → 404 DEAL_NOT_FOUND; noto'g'ri id → 400", async () => {
    const op = await createAndLogin('OPERATOR');
    const r = await lead({ segment: 'WHOLESALE' });
    const res = await api().get(`/api/v1/deals/${r.deal!.id}`).set(bearer(op.accessToken));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('DEAL_NOT_FOUND');
    expect((await api().get('/api/v1/deals/xyz').set(bearer(op.accessToken))).status).toBe(400);
  });
});
