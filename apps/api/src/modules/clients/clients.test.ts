import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import { dealOf, lead, nextPhone, seedCrm, stagesOf } from '../../../test/crm.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { addAddress, getClientBrief } from './clients.service.js';
import { registerClientMergeHook, type ClientMergeContext } from './merge.service.js';

beforeEach(seedCrm);
const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

async function createClient(token: string, body: Record<string, unknown>, segment?: string) {
  const req = api().post('/api/v1/clients').set(bearer(token));
  if (segment) req.set('X-Segment', segment);
  return req.send(body);
}

describe('yangi mijoz va telefon noyobligi (1.4.2, 1.13.3)', () => {
  it('bir segmentda bir xil telefonli ikkinchi karta → 409; Dona va Optomda alohida mumkin', async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const phone = '90 123-45-67';
    const a = await createClient(op.accessToken, { name: 'Ali', phone });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ name: 'Ali', ownerId: op.userId, sourceCode: 'PHONE' });
    expect(a.body.phones[0]).toMatchObject({ e164: '+998901234567', isPrimary: true });
    expect(a.body.activeDeal).toMatchObject({ status: 'OPEN', stageId: (await stagesOf())[0]!.id });

    const dup = await createClient(op.accessToken, { name: 'Vali', phone: '+998 90 123 45 67' });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatchObject({
      code: 'CLIENT_EXISTS',
      details: { clientId: a.body.id },
    });
    // Optomda alohida karta; admin yaratsa — mas'ulsiz.
    const w = await createClient(admin.accessToken, { name: 'Ali optom', phone }, 'WHOLESALE');
    expect(w.status).toBe(201);
    expect(w.body).toMatchObject({ segment: 'WHOLESALE', ownerId: null });

    // Tahrirda ham: boshqa kartadagi raqam → 409 CLIENT_PHONE_TAKEN.
    const b = await createClient(op.accessToken, { name: 'Bek', phone: nextPhone() });
    const patch = await api()
      .patch(`/api/v1/clients/${b.body.id}`)
      .set(bearer(op.accessToken))
      .send({ phones: ['901234567'], version: b.body.version });
    expect(patch.status).toBe(409);
    expect(patch.body.error).toMatchObject({
      code: 'CLIENT_PHONE_TAKEN',
      details: { phone: '+998901234567', clientId: a.body.id, clientName: 'Ali' },
    });
  });

  it("noto'g'ri telefon → 400 CLIENT_PHONE_INVALID; parallel yaratish → bitta karta", async () => {
    const op = await createAndLogin('OPERATOR');
    const bad = await createClient(op.accessToken, { name: 'X', phone: '12345' });
    expect(bad.body.error.code).toBe('CLIENT_PHONE_INVALID');
    const phone = nextPhone();
    const res = await Promise.all(
      Array.from({ length: 5 }, () => createClient(op.accessToken, { name: 'P', phone })),
    );
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    expect(res.filter((r) => r.status === 409)).toHaveLength(4);
  });
});

describe('qidiruv (1.13.2)', () => {
  it("«али» so'rovi «Ali»ni topadi; «4567» telefon oxiri bo'yicha topadi", async () => {
    const op = await createAndLogin('OPERATOR');
    await lead({ name: 'Ali Valiyev', phones: ['+998901114567'] });
    await lead({ name: 'Олег', phones: ['+998935550000'] });
    await lead({ name: 'Boshqa', phones: ['+998977770001'] });
    const byName = await api().get('/api/v1/clients?q=али').set(bearer(op.accessToken));
    expect(byName.body.items.map((i: { name: string }) => i.name)).toEqual(['Ali Valiyev']);
    const latin = await api().get('/api/v1/clients?q=oleg').set(bearer(op.accessToken));
    expect(latin.body.items.map((i: { name: string }) => i.name)).toEqual(['Олег']);
    const byPhone = await api().get('/api/v1/clients?q=4567').set(bearer(op.accessToken));
    expect(byPhone.body.items.map((i: { name: string }) => i.name)).toEqual(['Ali Valiyev']);
    // Mashina va davlat raqami ham.
    const c = await prisma.client.findFirstOrThrow({ where: { name: 'Boshqa' } });
    await api()
      .post(`/api/v1/clients/${c.id}/vehicles`)
      .set(bearer(op.accessToken))
      .send({ model: 'Malibu', plateNumber: '01 A 123 BC' })
      .expect(201);
    const byPlate = await api().get('/api/v1/clients?q=01a123').set(bearer(op.accessToken));
    expect(byPlate.body.items.map((i: { name: string }) => i.name)).toEqual(['Boshqa']);
    // 2 belgidan qisqa so'rov filtrsiz.
    const short = await api().get('/api/v1/clients?q=a').set(bearer(op.accessToken));
    expect(short.body.items).toHaveLength(3);
  });
});

describe('Mijozlar sahifasi (1.13.1, 1.5)', () => {
  it("operator Mijozlar sahifasida segmentdagi hammasini ko'radi; tablar va sonlar", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const a = await lead({ defaultOwnerId: op1.userId, name: 'A' });
    const b = await lead({ defaultOwnerId: op2.userId, name: 'B' });
    await lead({ segment: 'WHOLESALE', name: 'W' });
    await prisma.client.update({
      where: { id: b.client.id },
      data: { purchasesCount: 2, purchasesSumUzs: '500000', lastMessageAt: new Date() },
    });
    await prisma.productRequest.create({
      data: { clientId: a.client.id, text: 'Disk kerak', status: 'PENDING' },
    });
    await prisma.complaint.create({
      data: { clientId: b.client.id, text: 'Sifatsiz', status: 'RESOLVED' },
    });

    const all = await api().get('/api/v1/clients').set(bearer(op1.accessToken));
    expect(all.body.items.map((i: { name: string }) => i.name).sort()).toEqual(['A', 'B']);
    const row = all.body.items.find((i: { name: string }) => i.name === 'B');
    expect(row).toMatchObject({
      ownerName: op2.user.name,
      purchasesSumUzs: '500000',
      starred: false,
    });

    const bought = await api().get('/api/v1/clients?tab=BOUGHT').set(bearer(op1.accessToken));
    expect(bought.body.items.map((i: { name: string }) => i.name)).toEqual(['B']);
    const req = await api()
      .get('/api/v1/clients?tab=REQUESTS_PENDING')
      .set(bearer(op1.accessToken));
    expect(req.body.items).toEqual([expect.objectContaining({ name: 'A', text: 'Disk kerak' })]);

    const counts = await api().get('/api/v1/clients/counts').set(bearer(op1.accessToken));
    expect(counts.body).toEqual({
      ALL: 2,
      BOUGHT: 1,
      NOT_BOUGHT: 1,
      REQUESTS_PENDING: 1,
      REQUESTS_RESOLVED: 0,
      COMPLAINTS_OPEN: 0,
      COMPLAINTS_RESOLVED: 1,
    });
  });

  it('kursor: lastMessageAt desc nulls last, takrorsiz va tashlab ketmasdan', async () => {
    const op = await createAndLogin('OPERATOR');
    const ids = [];
    for (let i = 0; i < 7; i++) ids.push((await lead({ name: `C${i}` })).client.id);
    await prisma.client.updateMany({ data: { lastMessageAt: null } });
    await prisma.client.update({ where: { id: ids[3]! }, data: { lastMessageAt: new Date() } });
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: { body: { items: Array<{ id: string }>; nextCursor: string | null } } = await api()
        .get(`/api/v1/clients?limit=3${cursor ? `&cursor=${cursor}` : ''}`)
        .set(bearer(op.accessToken));
      seen.push(...res.body.items.map((i: { id: string }) => i.id));
      cursor = res.body.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    expect(seen[0]).toBe(ids[3]);
  });

  it('CSV eksport: BOM, sarlavha, oqim; ruxsatsiz 403; formula himoyasi', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    await lead({ name: '=HYPERLINK("x")', phones: ['+998901112233', '+998901112244'] });
    const res = await api()
      .get('/api/v1/clients/export.csv')
      .set(bearer(admin.accessToken))
      .buffer(true)
      .parse((r, cb) => {
        let d = '';
        r.setEncoding('utf8');
        r.on('data', (c: string) => (d += c));
        r.on('end', () => cb(null, d));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    const text = res.body as string;
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('id,name,phone,region,source,owner,vehicle_model,vehicle_year,telegram');
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(lines[1]).toContain('"+998901112233;+998901112244"');
    expect((await api().get('/api/v1/clients/export.csv').set(bearer(op.accessToken))).status).toBe(
      403,
    );
  });
});

describe('karta va tahrirlash (1.14)', () => {
  it('karta: telefonlar, mashinalar, activeDeal, counts; tahrir tarixga before→after', async () => {
    const op = await createAndLogin('OPERATOR');
    const r = await lead({ defaultOwnerId: op.userId, name: 'Kamol', vehicle: { model: 'Spark' } });
    const card = await api().get(`/api/v1/clients/${r.client.id}`).set(bearer(op.accessToken));
    expect(card.status).toBe(200);
    expect(card.body).toMatchObject({
      name: 'Kamol',
      owner: { id: op.userId },
      vehicles: [expect.objectContaining({ model: 'Spark' })],
      activeDeal: expect.objectContaining({ status: 'OPEN' }),
      closedDeals: [],
      counts: { purchases: 0, openComplaints: 0, pendingRequests: 0 },
    });
    const patch = await api()
      .patch(`/api/v1/clients/${r.client.id}`)
      .set(bearer(op.accessToken))
      .send({
        name: 'Kamol aka',
        telegramUsername: 'https://t.me/kamol_uz',
        region: 'Andijon',
        version: card.body.version,
      });
    expect(patch.status).toBe(200);
    expect(patch.body).toMatchObject({ name: 'Kamol aka', telegramUsername: 'kamol_uz' });
    const ev = await prisma.clientEvent.findFirstOrThrow({ where: { type: 'client.updated' } });
    expect(ev.data).toEqual({
      changes: {
        name: { before: 'Kamol', after: 'Kamol aka' },
        telegramUsername: { before: null, after: 'kamol_uz' },
        region: { before: null, after: 'Andijon' },
      },
    });
    const stale = await api()
      .patch(`/api/v1/clients/${r.client.id}`)
      .set(bearer(op.accessToken))
      .send({ name: 'Y', version: card.body.version });
    expect(stale.status).toBe(409);
    const badRegion = await api()
      .patch(`/api/v1/clients/${r.client.id}`)
      .set(bearer(op.accessToken))
      .send({ region: 'Marsda', version: patch.body.version });
    expect(badRegion.status).toBe(400);
  });

  it('isBlocked faqat clients.block bilan (operator 403, admin 200)', async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const r = await lead();
    const c = await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } });
    const byOp = await api()
      .patch(`/api/v1/clients/${c.id}`)
      .set(bearer(op.accessToken))
      .send({ isBlocked: true, version: c.version });
    expect(byOp.status).toBe(403);
    const byAdmin = await api()
      .patch(`/api/v1/clients/${c.id}`)
      .set(bearer(admin.accessToken))
      .send({ isBlocked: true, version: c.version });
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.isBlocked).toBe(true);
  });

  it("qo'shimcha maydonlar: tur bo'yicha validatsiya, qisman yangilash, o'chirilgani ko'rinmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const put = await api()
      .put('/api/v1/custom-fields')
      .set(bearer(admin.accessToken))
      .send({
        fields: [
          { name: "Tug'ilgan kun", type: 'DATE' },
          { name: 'Turi', type: 'SELECT', options: ['Taksi', 'Shaxsiy'] },
          { name: '', type: 'TEXT' },
        ],
      });
    expect(put.status).toBe(200);
    expect(put.body.items).toHaveLength(2);
    const [date, sel] = put.body.items as Array<{ id: string }>;
    const r = await lead();
    const c = await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } });
    const bad = await api()
      .patch(`/api/v1/clients/${c.id}`)
      .set(bearer(admin.accessToken))
      .send({ customFields: { [sel!.id]: 'Yuk' }, version: c.version });
    expect(bad.body.error).toMatchObject({
      code: 'CUSTOM_FIELD_INVALID',
      details: { reason: 'SELECT' },
    });
    const ok = await api()
      .patch(`/api/v1/clients/${c.id}`)
      .set(bearer(admin.accessToken))
      .send({ customFields: { [sel!.id]: 'Taksi', [date!.id]: '1990-05-01' }, version: c.version });
    expect(ok.body.customFields).toEqual({ [sel!.id]: 'Taksi', [date!.id]: '1990-05-01' });
    const cleared = await api()
      .patch(`/api/v1/clients/${c.id}`)
      .set(bearer(admin.accessToken))
      .send({ customFields: { [date!.id]: null }, version: ok.body.version });
    expect(cleared.body.customFields).toEqual({ [sel!.id]: 'Taksi' });
    // Maydon o'chirilsa — qiymat bazada qoladi, API qaytarmaydi.
    await api()
      .put('/api/v1/custom-fields')
      .set(bearer(admin.accessToken))
      .send({ fields: [{ id: date!.id, name: 'Sana', type: 'DATE' }] })
      .expect(200);
    const card = await api().get(`/api/v1/clients/${c.id}`).set(bearer(admin.accessToken));
    expect(card.body.customFields).toEqual({});
    const raw = await prisma.client.findUniqueOrThrow({ where: { id: c.id } });
    expect(raw.customFields).toEqual({ [sel!.id]: 'Taksi' });
  });

  it("muhim belgisi faqat o'ziga ko'rinadi; tarix faqat clients.history bilan", async () => {
    const op = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const r = await lead();
    await api().put(`/api/v1/clients/${r.client.id}/star`).set(bearer(op.accessToken)).expect(204);
    const mine = await api().get('/api/v1/clients').set(bearer(op.accessToken));
    const theirs = await api().get('/api/v1/clients').set(bearer(op2.accessToken));
    expect(mine.body.items[0].starred).toBe(true);
    expect(theirs.body.items[0].starred).toBe(false);
    await api()
      .delete(`/api/v1/clients/${r.client.id}/star`)
      .set(bearer(op.accessToken))
      .expect(204);
    expect(
      (await api().get(`/api/v1/clients/${r.client.id}/events`).set(bearer(op.accessToken))).status,
    ).toBe(403);
    const ev = await api()
      .get(`/api/v1/clients/${r.client.id}/events`)
      .set(bearer(admin.accessToken));
    expect(ev.status).toBe(200);
    expect(ev.body.items.map((e: { type: string }) => e.type)).toEqual(
      expect.arrayContaining(['client.created', 'deal.created']),
    );
  });

  it("manzil: 40 m ichida qo'shilmaydi, 8 tadan ortiq qo'shilmaydi", async () => {
    const r = await lead();
    expect(await addAddress(r.client.id, { lat: 41.3111, lng: 69.2797 })).toEqual({ added: true });
    expect(await addAddress(r.client.id, { lat: 41.3113, lng: 69.2798 })).toEqual({ added: false });
    for (let i = 1; i < 8; i++) {
      expect((await addAddress(r.client.id, { lat: 41.3111 + i * 0.01, lng: 69.28 })).added).toBe(
        true,
      );
    }
    expect((await addAddress(r.client.id, { lat: 40, lng: 70 })).added).toBe(false);
    expect(await prisma.clientAddress.count()).toBe(8);
  });

  it("shikoyat va tovar so'rovi: yaratish, hal qilish, waitingForProduct", async () => {
    const op = await createAndLogin('OPERATOR');
    const events: string[] = [];
    cleanups.push(domainEvents.on('complaint.created', () => void events.push('complaint')));
    cleanups.push(
      domainEvents.on('product_request.created', () => void events.push('product_request')),
    );
    const r = await lead();
    const comp = await api()
      .post(`/api/v1/clients/${r.client.id}/complaints`)
      .set(bearer(op.accessToken))
      .send({ text: 'Kolodka tez yeyildi' });
    expect(comp.status).toBe(201);
    // Begona (bu mijozga tegishli bo'lmagan) buyurtma bog'lanmaydi.
    const foreign = await api()
      .post(`/api/v1/clients/${r.client.id}/complaints`)
      .set(bearer(op.accessToken))
      .send({ text: 'Boshqa buyurtma', orderId: '00000000-0000-4000-8000-000000000000' });
    expect(foreign.status).toBe(400);
    expect(foreign.body.error.details.fields).toHaveProperty('orderId');
    const res = await api()
      .post(`/api/v1/complaints/${comp.body.id}/resolve`)
      .set(bearer(op.accessToken))
      .send({ resolution: 'REPLACED' });
    expect(res.body).toMatchObject({ status: 'RESOLVED', resolution: 'REPLACED' });
    const pr = await api()
      .post(`/api/v1/clients/${r.client.id}/product-requests`)
      .set(bearer(op.accessToken))
      .send({ text: 'Malibu 2 uchun disk' });
    expect(pr.status).toBe(201);
    expect(await getClientBrief(r.client.id)).toBeTruthy();
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } })).waitingForProduct,
    ).toBe(true);
    await api()
      .post(`/api/v1/product-requests/${pr.body.id}/resolve`)
      .set(bearer(op.accessToken))
      .send({ resolution: 'TOLD_CLIENT' })
      .expect(200);
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } })).waitingForProduct,
    ).toBe(false);
    expect(events).toEqual(['complaint', 'product_request']);
  });
});

describe('savat (1.13.5)', () => {
  it("savatga yuborish telefonni bo'shatadi; tiklashda telefon band bo'lsa → 409", async () => {
    const admin = await createAndLogin('ADMIN');
    const phone = nextPhone();
    const a = await lead({ phones: [phone] });
    const t = await api()
      .post('/api/v1/clients/trash')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [a.client.id] });
    expect(t.body).toEqual({ trashed: 1 });
    const list = await api().get('/api/v1/clients/trash').set(bearer(admin.accessToken));
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([a.client.id]);
    const b = await lead({ phones: [phone] });
    expect(b.isNewClient).toBe(true);
    const restore = await api()
      .post(`/api/v1/clients/${a.client.id}/restore`)
      .set(bearer(admin.accessToken));
    expect(restore.status).toBe(409);
    expect(restore.body.error).toMatchObject({
      code: 'CLIENT_PHONE_TAKEN',
      details: { phone, clientId: b.client.id },
    });
    // Band bo'lmasa tiklanadi.
    await prisma.clientPhone.updateMany({
      where: { clientId: b.client.id },
      data: { isActive: false },
    });
    const ok = await api()
      .post(`/api/v1/clients/${a.client.id}/restore`)
      .set(bearer(admin.accessToken));
    expect(ok.status).toBe(200);
    const op = await createAndLogin('OPERATOR');
    expect(
      (
        await api()
          .post('/api/v1/clients/trash')
          .set(bearer(op.accessToken))
          .send({ clientIds: [a.client.id] })
      ).status,
    ).toBe(403);
  });
});

describe("mas'ulni o'zgartirish (1.9.7)", () => {
  it("UNSORTED 1-bosqichga o'tadi; tarix va hodisa; noto'g'ri xodim → 400", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createUser();
    const wm = await createUser({ role: 'WHOLESALE_MANAGER' });
    const events: unknown[] = [];
    cleanups.push(domainEvents.on('client.assigned', (p) => void events.push(p)));
    const r = await lead();
    const res = await api()
      .post('/api/v1/clients/assign')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [r.client.id], ownerId: op.id, reason: 'Navbat' });
    expect(res.body).toEqual({ updated: 1 });
    expect((await dealOf(r.client.id)).status).toBe('OPEN');
    expect(events).toEqual([
      {
        clientIds: [r.client.id],
        from: null,
        to: op.id,
        reason: 'Navbat',
        via: 'MANUAL',
        actorId: admin.userId,
      },
    ]);
    const bad = await api()
      .post('/api/v1/clients/assign')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [r.client.id], ownerId: wm.id, reason: 'x' });
    expect(bad.body.error.code).toBe('CLIENT_OWNER_INVALID');
  });
});

describe('segment almashtirish (1.14.5)', () => {
  it("optom menejer bitta bo'lsa u mas'ul; murojaat optom 1-bosqichiga; ruxsatlar", async () => {
    const op = await createAndLogin('OPERATOR');
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const r = await lead({ defaultOwnerId: op.userId });
    const res = await api()
      .post(`/api/v1/clients/${r.client.id}/move-segment`)
      .set(bearer(op.accessToken))
      .send({ to: 'WHOLESALE' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ segment: 'WHOLESALE', ownerId: wm.userId });
    const deal = await dealOf(r.client.id);
    expect(deal).toMatchObject({
      segment: 'WHOLESALE',
      stageId: (await stagesOf('WHOLESALE'))[0]!.id,
    });
    expect(
      (await prisma.clientPhone.findFirstOrThrow({ where: { clientId: r.client.id } })).segment,
    ).toBe('WHOLESALE');
    // Operator optomdan qaytara olmaydi (segmenti RETAIL — karta topilmaydi), optom menejer qaytaradi.
    const back = await api()
      .post(`/api/v1/clients/${r.client.id}/move-segment`)
      .set(bearer(wm.accessToken))
      .send({ to: 'RETAIL' });
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ segment: 'RETAIL', ownerId: null });
    const wmToWholesale = await api()
      .post(`/api/v1/clients/${r.client.id}/move-segment`)
      .set(bearer(wm.accessToken))
      .send({ to: 'WHOLESALE' });
    expect(wmToWholesale.status).toBe(400);
  });

  it("yangi segmentda shu raqamli karta bo'lsa → 409 CLIENT_PHONE_TAKEN", async () => {
    const admin = await createAndLogin('ADMIN');
    const phone = nextPhone();
    const r = await lead({ phones: [phone] });
    await lead({ phones: [phone], segment: 'WHOLESALE' });
    const res = await api()
      .post(`/api/v1/clients/${r.client.id}/move-segment`)
      .set(bearer(admin.accessToken))
      .send({ to: 'WHOLESALE' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CLIENT_PHONE_TAKEN');
  });
});

describe('birlashtirish (1.15)', () => {
  it("murojaatlar, telefonlar va hook'lar asosiy kartaga o'tadi; bitta faol murojaat qoladi; ikkinchisi savatda", async () => {
    const op = await createAndLogin('OPERATOR');
    const stages = await stagesOf();
    const calls: ClientMergeContext[] = [];
    // 2-modul (xabarlar) va 3-modul (vazifalar) o'rnida sinov hook'lari.
    cleanups.push(registerClientMergeHook('3.tasks', (ctx) => void calls.push(ctx) as never));
    cleanups.push(
      registerClientMergeHook('2.messages', async (ctx) => {
        calls.push(ctx);
        // Hook shu tranzaksiyada ishlaydi: asosiy kartani ko'radi.
        expect(await ctx.tx.client.count({ where: { id: ctx.primaryId } })).toBe(1);
      }),
    );
    const p = await lead({ name: '+998901112233', phones: [nextPhone()], defaultOwnerId: null });
    const s = await lead({ name: 'Sardor', phones: [nextPhone()], vehicle: { model: 'Cobalt' } });
    // Asosiyda UNSORTED, ikkinchisida OPEN 3-bosqich → ikkinchisi qoladi.
    await prisma.deal.update({
      where: { id: s.deal!.id },
      data: { status: 'OPEN', stageId: stages[2]!.id },
    });
    const oldWon = await prisma.deal.create({
      data: { clientId: s.client.id, segment: 'RETAIL', status: 'WON' },
    });
    const res = await api()
      .post('/api/v1/clients/merge')
      .set(bearer(op.accessToken))
      .send({ primaryId: p.client.id, secondaryId: s.client.id });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Sardor'); // asosiyning ismi raqam edi
    expect(res.body.phones).toHaveLength(2);
    expect(res.body.vehicles.map((v: { model: string }) => v.model)).toEqual(['Cobalt']);
    expect(res.body.activeDeal.id).toBe(s.deal!.id);

    const deals = await prisma.deal.findMany({ where: { clientId: p.client.id } });
    expect(deals).toHaveLength(3);
    const merged = deals.find((d) => d.id === p.deal!.id)!;
    expect(merged).toMatchObject({ status: 'LOST', lostReasonCode: 'MERGED' });
    expect(deals.some((d) => d.id === oldWon.id)).toBe(true);
    const sec = await prisma.client.findUniqueOrThrow({ where: { id: s.client.id } });
    expect(sec.deletedAt).not.toBeNull();
    expect(sec.mergedIntoId).toBe(p.client.id);
    expect(calls.map((c) => c.dealMoves)).toEqual([
      [{ fromDealId: p.deal!.id, toDealId: s.deal!.id }],
      [{ fromDealId: p.deal!.id, toDealId: s.deal!.id }],
    ]);
    // Hook tartibi: modul raqami bo'yicha (2 → 3).
    expect(await prisma.clientEvent.count({ where: { type: 'client.merged' } })).toBe(2);

    const invalid = await api()
      .post('/api/v1/clients/merge')
      .set(bearer(op.accessToken))
      .send({ primaryId: p.client.id, secondaryId: s.client.id });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('CLIENT_MERGE_INVALID');
  });

  it("ikki xil segment kartasini birlashtirib bo'lmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await lead();
    const b = await lead({ segment: 'WHOLESALE' });
    const res = await api()
      .post('/api/v1/clients/merge')
      .set(bearer(admin.accessToken))
      .send({ primaryId: a.client.id, secondaryId: b.client.id });
    expect(res.body.error.code).toBe('CLIENT_MERGE_INVALID');
  });
});
