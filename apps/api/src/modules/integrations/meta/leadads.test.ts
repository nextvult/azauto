import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { prisma } from '../../../lib/prisma.js';
import { fakeResponse } from '../core/http.js';
import { getIntegration } from '../core/integrations.service.js';
import { connectMetaApp } from './app.service.js';
import { connectManual } from './connect.service.js';
import { autoTarget, ingestMetaLead, syncLeadAds } from './leadads.service.js';

const APP_SECRET = 'ef'.repeat(16);
const APP_ID = '1234567891';
const PAGE_ID = '100000000000009';
const IG_ID = '17841400000000009';
const FORM_ID = '555000111';

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
beforeEach(seedConv);
const restores: Array<() => void> = [];
afterEach(() => {
  while (restores.length) restores.pop()!();
});

async function seed() {
  const app = (await connectMetaApp({ appId: APP_ID, appSecret: APP_SECRET }, SYSTEM_ACTOR))
    .integration.id;
  const page = await connectManual(
    {
      kind: 'FACEBOOK_PAGE',
      accessToken: 'EAApage-token-leadads',
      segment: 'RETAIL',
      externalId: PAGE_ID,
      name: 'Sahifa',
    },
    SYSTEM_ACTOR,
  );
  return { app, page: await getIntegration(page.integration.id) };
}

function hook(appId: string, body: unknown) {
  const raw = JSON.stringify(body);
  return api()
    .post(`/api/hooks/meta/${appId}`)
    .set('content-type', 'application/json')
    .set(
      'x-hub-signature-256',
      `sha256=${createHmac('sha256', APP_SECRET).update(raw).digest('hex')}`,
    )
    .send(raw);
}
const drained = () =>
  waitFor(
    async () => (await prisma.webhookInbox.count({ where: { status: 'PENDING' } })) === 0,
    8000,
  );

const lead = (id: string, phone: string, created = new Date()) => ({
  id,
  form_id: FORM_ID,
  created_time: created.toISOString(),
  field_data: [
    { name: 'full_name', values: ['Vali Aliyev'] },
    { name: 'phone_number', values: [phone] },
    { name: 'city', values: ['Toshkent'] },
    { name: 'qaysi_detal', values: ['Old fara'] },
  ],
  ad_name: 'Qish aksiyasi',
});

describe('Lead Ads (9.15)', () => {
  it('maydon moslash avtomatik', () => {
    expect(autoTarget('full_name')).toBe('client.name');
    expect(autoTarget('phone_number')).toBe('client.phone');
    expect(autoTarget('Viloyat')).toBe('client.region');
    expect(autoTarget('mashina_modeli')).toBe('client.vehicle');
    expect(autoTarget('izoh')).toBe('deal.note');
  });

  it('webhook + sinxron bir lid → bitta MetaLead va bitta mijoz; FormSubmission (LEAD_ADS)', async () => {
    const { app } = await seed();
    restores.push(setMode('live'));
    const L = lead('777000111', '+998 90 123 45 67');
    const f = fakeHttp((req) => {
      if (req.url.includes(`/${L.id}?`)) return fakeResponse(200, L);
      if (req.url.includes(`/${PAGE_ID}/leadgen_forms`))
        return fakeResponse(200, {
          data: [{ id: FORM_ID, name: 'Fara formasi', status: 'ACTIVE' }],
        });
      if (req.url.includes(`/${FORM_ID}/leads`)) return fakeResponse(200, { data: [L] });
      if (req.url.includes(`/${FORM_ID}?`))
        return fakeResponse(200, { name: 'Fara formasi', status: 'ACTIVE' });
      return null;
    });
    restores.push(f.restore);
    const body = {
      object: 'page',
      entry: [
        {
          id: PAGE_ID,
          time: Date.now(),
          changes: [
            {
              field: 'leadgen',
              value: {
                leadgen_id: L.id,
                form_id: FORM_ID,
                page_id: PAGE_ID,
                created_time: Math.floor(Date.now() / 1000),
              },
            },
          ],
        },
      ],
    };
    expect((await hook(app, body)).status).toBe(200);
    await hook(app, body);
    await drained();
    const s = await syncLeadAds();
    expect(s.failed).toBe(0);
    expect(await prisma.metaLead.count()).toBe(1);
    const ml = await prisma.metaLead.findFirstOrThrow();
    expect(ml.status).toBe('INGESTED');
    expect(ml.clientId).toBeTruthy();
    expect(await prisma.client.count()).toBe(1);
    const client = await prisma.client.findUniqueOrThrow({ where: { id: ml.clientId! } });
    expect(client.name).toBe('Vali Aliyev');
    const form = await prisma.metaLeadForm.findUniqueOrThrow({ where: { formId: FORM_ID } });
    expect(form.name).toBe('Fara formasi');
    const src = await prisma.leadSource.findUniqueOrThrow({ where: { id: form.leadSourceId } });
    expect(src.type).toBe('LEAD_ADS');
    const subs = await prisma.formSubmission.findMany();
    expect(subs).toHaveLength(1);
    expect(subs[0]!.kind).toBe('LEAD_ADS');
  });

  it("sinxron orqali 40 daqiqa kech kelgan lid: submittedAt = Meta'dagi created_time", async () => {
    const { page } = await seed();
    const created = new Date(Date.now() - 40 * 60_000);
    await ingestMetaLead(page, lead('777000222', '+998901234500', created));
    const sub = await prisma.formSubmission.findFirstOrThrow();
    expect(sub.submittedAt.getTime()).toBe(created.getTime());
  });

  it("Instagram'da 2 soat oldin raqamini yozgan mijoz formani to'ldirsa → yangi karta ochilmaydi", async () => {
    const { app, page } = await seed();
    await connectManual(
      {
        kind: 'INSTAGRAM_ACCOUNT',
        accessToken: 'EAAig-token-leadads',
        segment: 'RETAIL',
        externalId: IG_ID,
        name: 'shop',
      },
      SYSTEM_ACTOR,
    );
    await hook(app, {
      object: 'instagram',
      entry: [
        {
          id: IG_ID,
          messaging: [
            {
              sender: { id: '9001' },
              recipient: { id: IG_ID },
              timestamp: Date.now(),
              message: { mid: 'ig-lead-1', text: 'Raqamim 90 765 43 21' },
            },
          ],
        },
      ],
    });
    await drained();
    const igMsg = await prisma.message.findFirstOrThrow({ where: { channel: 'INSTAGRAM' } });
    await prisma.message.update({
      where: { id: igMsg.id },
      data: { createdAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    const r = await ingestMetaLead(page, lead('777000333', '+998907654321'));
    expect(r.clientId).toBe(igMsg.clientId);
    expect(await prisma.client.count({ where: { deletedAt: null } })).toBe(1);
  });

  it("teskari yo'nalish: forma kartasi + Instagram'da shu raqam → birlashtiriladi", async () => {
    const { app, page } = await seed();
    await connectManual(
      {
        kind: 'INSTAGRAM_ACCOUNT',
        accessToken: 'EAAig-token-leadads',
        segment: 'RETAIL',
        externalId: IG_ID,
        name: 'shop',
      },
      SYSTEM_ACTOR,
    );
    const r = await ingestMetaLead(page, lead('777000444', '+998935550011'));
    await hook(app, {
      object: 'instagram',
      entry: [
        {
          id: IG_ID,
          messaging: [
            {
              sender: { id: '9002' },
              recipient: { id: IG_ID },
              timestamp: Date.now(),
              message: { mid: 'ig-lead-2', text: 'Formani to`ldirdim, +998 93 555 00 11' },
            },
          ],
        },
      ],
    });
    await drained();
    await waitFor(async () => {
      const c = await prisma.client.findUnique({ where: { id: r.clientId! } });
      return !!c?.deletedAt || !!c?.mergedIntoId;
    }, 8000);
    expect(await prisma.client.count({ where: { deletedAt: null } })).toBe(1);
  });

  it('GET/PATCH lead-forms: 200, 403, 400', async () => {
    const { page } = await seed();
    await ingestMetaLead(page, lead('777000555', '+998901110000'));
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    expect(
      (await api().get('/api/v1/integrations/meta/lead-forms').set(bearer(op.accessToken))).status,
    ).toBe(403);
    const g = await api()
      .get('/api/v1/integrations/meta/lead-forms')
      .set(bearer(admin.accessToken));
    expect(g.status).toBe(200);
    expect(g.body.items[0].fieldMap.phone_number).toBe('client.phone');
    const bad = await api()
      .patch(`/api/v1/integrations/meta/lead-forms/${FORM_ID}`)
      .set(bearer(admin.accessToken))
      .send({ fieldMap: { city: 'nowhere' } });
    expect(bad.status).toBe(400);
    const ok = await api()
      .patch(`/api/v1/integrations/meta/lead-forms/${FORM_ID}`)
      .set(bearer(admin.accessToken))
      .send({ fieldMap: { qaysi_detal: 'client.vehicle' } });
    expect(ok.status).toBe(200);
    expect(ok.body.fieldMap.qaysi_detal).toBe('client.vehicle');
  });

  it("sandbox: sinxron tashqi so'rov yubormaydi; simulyatsiya lead-ads ishlaydi", async () => {
    await seed();
    const f = fakeHttp(() => fakeResponse(200, {}), { forceLive: false });
    restores.push(f.restore);
    expect(await syncLeadAds()).toMatchObject({ pages: 0 });
    const admin = await createAndLogin('ADMIN');
    const res = await api()
      .post('/api/v1/dev/simulate/lead-ads')
      .set(bearer(admin.accessToken))
      .send({
        pageId: PAGE_ID,
        formId: FORM_ID,
        leadgenId: '777000666',
        fields: { full_name: 'Sim', phone_number: '+998901239999' },
      });
    expect(res.status).toBeLessThan(300);
    await drained();
    expect(await prisma.metaLead.count()).toBe(1);
    expect(f.calls).toHaveLength(0);
  });
});
