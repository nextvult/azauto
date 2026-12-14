import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { lead, nextPhone, seedCrm, stagesOf } from '../../../test/crm.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { recordExternalFormSubmission } from './leads.service.js';

beforeEach(seedCrm);
const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

async function createForm(token: string, extra: Record<string, unknown> = {}) {
  const res = await api()
    .post('/api/v1/lead-sources')
    .set(bearer(token))
    .send({ type: 'FORM', segment: 'RETAIL', name: 'Sayt', ...extra });
  expect(res.status).toBe(201);
  return res.body as { id: string; slug: string; version: number };
}

describe('lid manbalari (1.11.2)', () => {
  it("admin CRUD; standart forma; operator 403; noto'g'ri tana 400", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const src = await createForm(admin.accessToken);
    expect(src.slug).toMatch(/^[a-z0-9]{10}$/);
    const list = await api().get('/api/v1/lead-sources').set(bearer(admin.accessToken));
    expect(list.body.items[0].form).toMatchObject({
      title: 'Ariza qoldiring',
      buttonText: 'Yuborish',
      fields: [
        expect.objectContaining({ key: 'name', required: true, mapTo: 'client.name' }),
        expect.objectContaining({ key: 'phone', required: true, mapTo: 'client.phone' }),
        expect.objectContaining({ key: 'vehicle', mapTo: 'client.vehicle' }),
      ],
    });
    const patch = await api()
      .patch(`/api/v1/lead-sources/${src.id}`)
      .set(bearer(admin.accessToken))
      .send({ name: 'Sayt 2' });
    expect(patch.body.name).toBe('Sayt 2');
    expect((await api().get('/api/v1/lead-sources').set(bearer(op.accessToken))).status).toBe(403);
    const bad = await api()
      .post('/api/v1/lead-sources')
      .set(bearer(admin.accessToken))
      .send({ type: 'FORM', segment: 'RETAIL' });
    expect(bad.status).toBe(400);
    await api().delete(`/api/v1/lead-sources/${src.id}`).set(bearer(admin.accessToken)).expect(204);
    expect((await api().get(`/api/public/forms/${src.slug}`)).status).toBe(404);
  });
});

describe('ochiq forma (1.11.3)', () => {
  it("ko'rinish: maydonlar va logotip; ochiq CORS", async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    const res = await api().get(`/api/public/forms/${src.slug}`).set('Origin', 'https://shop.uz');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.body).toMatchObject({ title: 'Ariza qoldiring', logoUrl: null });
    expect(res.body.fields.map((f: { key: string }) => f.key)).toEqual([
      'name',
      'phone',
      'vehicle',
    ]);
  });

  it('ariza: mijoz va UNSORTED murojaat, FormSubmission, sanoq, form.submitted hodisasi', async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    const events: unknown[] = [];
    cleanups.push(domainEvents.on('form.submitted', (p) => void events.push(p)));
    const phone = nextPhone();
    const res = await api()
      .post(`/api/public/forms/${src.slug}`)
      .send({ name: 'Bobur', phone, vehicle: 'Gentra' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const c = await prisma.client.findFirstOrThrow({ include: { vehicles: true, deals: true } });
    expect(c).toMatchObject({ name: 'Bobur', leadSourceId: src.id });
    expect(c.vehicles[0]!.model).toBe('Gentra');
    expect(c.deals[0]).toMatchObject({ status: 'UNSORTED', needsReply: true });
    const sub = await prisma.formSubmission.findFirstOrThrow();
    expect(sub).toMatchObject({ clientId: c.id, dealId: c.deals[0]!.id, kind: 'FORM' });
    const ls = await prisma.leadSource.findUniqueOrThrow({ where: { id: src.id } });
    expect(ls.submissionsCount).toBe(1);
    expect(events[0]).toMatchObject({
      submissionId: sub.id,
      leadSourceName: 'Sayt',
      leadSourceType: 'FORM',
      kind: 'FORM',
      clientId: c.id,
      fields: [
        { label: 'Ism', value: 'Bobur' },
        { label: 'Telefon', value: phone },
        { label: 'Mashina', value: 'Gentra' },
      ],
    });
  });

  it('application/x-www-form-urlencoded ham qabul qilinadi', async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    const res = await api()
      .post(`/api/public/forms/${src.slug}`)
      .type('form')
      .send(`name=Dilshod&phone=${encodeURIComponent(nextPhone())}`);
    expect(res.status).toBe(200);
    expect(await prisma.client.count()).toBe(1);
  });

  it("honeypot to'ldirilgan ariza 200 qaytaradi, lekin bazaga yozilmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    const res = await api()
      .post(`/api/public/forms/${src.slug}`)
      .send({ name: 'Bot', phone: nextPhone(), website: 'http://spam' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(await prisma.formSubmission.count()).toBe(0);
    expect(await prisma.client.count()).toBe(0);
  });

  it('16-ariza 10 daqiqa ichida → 429', async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    for (let i = 0; i < 15; i++) {
      const r = await api()
        .post(`/api/public/forms/${src.slug}`)
        .send({ name: `M${i}`, phone: nextPhone() });
      expect(r.status).toBe(200);
    }
    const res = await api()
      .post(`/api/public/forms/${src.slug}`)
      .send({ name: 'M16', phone: nextPhone() });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(res.headers['retry-after']).toBeDefined();
  });

  it("majburiy maydon va telefon tekshiriladi → 400 maydon bo'yicha", async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    const res = await api().post(`/api/public/forms/${src.slug}`).send({ phone: '123' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields).toEqual({ name: ['REQUIRED'], phone: ['PHONE_INVALID'] });
  });

  it("mavjud telefon bilan ariza → yangi mijoz ochilmaydi, viloyat bo'sh bo'lsa to'ldiriladi", async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken, {
      form: {
        title: 'Ariza',
        buttonText: 'Yuborish',
        fields: [
          { key: 'ism', label: 'Ism', type: 'TEXT', required: true },
          { key: 'tel', label: 'Telefon', type: 'PHONE', required: true },
          { key: 'shahar', label: 'Viloyat', type: 'TEXT', required: false },
          { key: 'izoh', label: 'Izoh', type: 'TEXTAREA', required: false },
        ],
      },
    });
    const phone = nextPhone();
    const existing = await lead({ phones: [phone], name: 'Eski', region: null });
    const res = await api()
      .post(`/api/public/forms/${src.slug}`)
      .send({ ism: 'Yangi', tel: phone, shahar: 'Namangan', izoh: 'Tez kerak' });
    expect(res.status).toBe(200);
    expect(await prisma.client.count()).toBe(1);
    const c = await prisma.client.findUniqueOrThrow({ where: { id: existing.client.id } });
    expect(c).toMatchObject({ region: 'Namangan', name: 'Eski' });
  });

  it("forma uchun: targetStage=UNSORTED, lekin mijozning mas'uli bo'lsa → 1-bosqich", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const src = await createForm(admin.accessToken, { targetStage: 'UNSORTED' });
    const phone = nextPhone();
    const old = await lead({ phones: [phone], defaultOwnerId: op.userId });
    await prisma.deal.update({ where: { id: old.deal!.id }, data: { status: 'WON' } });
    await api().post(`/api/public/forms/${src.slug}`).send({ name: 'A', phone }).expect(200);
    const d = await prisma.deal.findFirstOrThrow({ where: { status: 'OPEN' } });
    expect(d.stageId).toBe((await stagesOf())[0]!.id);
  });

  it("to'xtatilgan forma → 404 FORM_NOT_FOUND", async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    await api()
      .patch(`/api/v1/lead-sources/${src.id}`)
      .set(bearer(admin.accessToken))
      .send({ isActive: false })
      .expect(200);
    const get = await api().get(`/api/public/forms/${src.slug}`);
    expect(get.status).toBe(404);
    expect(get.body.error.code).toBe('FORM_NOT_FOUND');
    const post = await api()
      .post(`/api/public/forms/${src.slug}`)
      .send({ name: 'A', phone: nextPhone() });
    expect(post.status).toBe(404);
  });

  it('Lead Ads arizasi (recordExternalFormSubmission): idempotent, form.submitted kind=LEAD_ADS', async () => {
    const admin = await createAndLogin('ADMIN');
    const src = await createForm(admin.accessToken);
    const events: Array<{ kind: string }> = [];
    cleanups.push(domainEvents.on('form.submitted', (p) => void events.push(p)));
    const r = await lead();
    const input = {
      leadSourceId: src.id,
      kind: 'LEAD_ADS' as const,
      externalId: 'fb-1',
      submittedAt: new Date(),
      fields: [{ label: 'Ism', value: 'A' }],
      clientId: r.client.id,
      dealId: r.deal!.id,
    };
    const a = await recordExternalFormSubmission(input);
    const b = await recordExternalFormSubmission(input);
    expect(a.submissionId).toBe(b.submissionId);
    expect(events).toHaveLength(1);
    expect(events[0]!.kind).toBe('LEAD_ADS');
  });
});
