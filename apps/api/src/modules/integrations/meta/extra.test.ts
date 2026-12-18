import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { prisma } from '../../../lib/prisma.js';
import { updateSettings } from '../../settings/settings.service.js';
import { fakeResponse, type HttpRequest } from '../core/http.js';
import { loadSecrets } from '../core/integrations.service.js';
import { connectMetaApp } from './app.service.js';
import { buildCapiEvent, hashPhone, queueCapiEvent } from './capi.js';
import { connectManual } from './connect.service.js';
import {
  adAccountsHealth,
  billingUrl,
  permissionChecksTick,
  rememberMetaUserToken,
  runPermissionChecks,
} from './permissions.js';

/** 9-modul: Meta ruxsatlari (9.20.1), reklama akkauntlari (9.20.2), Conversions API (9.16). */

const APP_SECRET = 'cd'.repeat(16);
const PAGE_ID = '100000000000077';
const USER_TOKEN = 'EAAuser-long-lived-token-1';
const CAPI_TOKEN = 'EAAcapi-system-user-token';

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
beforeEach(seedConv);
const restores: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  while (restores.length) await restores.pop()!();
});

async function seedApp(o: { userToken?: boolean } = {}) {
  const id = (await connectMetaApp({ appId: '99887766', appSecret: APP_SECRET }, SYSTEM_ACTOR))
    .integration.id;
  if (o.userToken !== false) await rememberMetaUserToken(USER_TOKEN);
  return id;
}

async function seedPage() {
  return connectManual(
    {
      kind: 'FACEBOOK_PAGE',
      accessToken: 'EAApage-token-perm',
      segment: 'RETAIL',
      externalId: PAGE_ID,
      name: 'Sahifa',
    },
    SYSTEM_ACTOR,
  );
}

const pathOf = (req: HttpRequest) => new URL(req.url).pathname.replace(/^\/v[\d.]+\//, '');

describe('Meta ruxsatlari tekshiruvi (9.20.1)', () => {
  it("foydalanuvchi tokeni META_APP.secrets da; API javobida ko'rinmaydi", async () => {
    const appId = await seedApp();
    expect((await loadSecrets(appId)).userToken).toBe(USER_TOKEN);
    const admin = await createAndLogin('ADMIN');
    const r = await api().get(`/api/v1/integrations/${appId}`).set(bearer(admin.accessToken));
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain(USER_TOKEN);
  });

  it("har ruxsatga haqiqiy so'rov; javob kodi MetaPermissionCheck ga yoziladi; xato kodi saqlanadi", async () => {
    await seedApp();
    await seedPage();
    restores.push(setMode('live'));
    const f = fakeHttp((req) => {
      if (!req.url.startsWith('https://graph.facebook.com')) return null;
      const p = pathOf(req);
      if (p === `${PAGE_ID}/conversations`) {
        return fakeResponse(403, {
          error: {
            message: 'Requires pages_messaging permission',
            type: 'OAuthException',
            code: 200,
          },
        });
      }
      return fakeResponse(200, { data: [] });
    });
    restores.push(f.restore);
    const r = await runPermissionChecks();
    expect(r.ran).toBe(true);
    const perms = r.items.map((i) => i.permission);
    expect(perms).toEqual(
      expect.arrayContaining([
        'pages_show_list',
        'business_management',
        'ads_read',
        'pages_read_engagement',
        'pages_manage_metadata',
        'pages_messaging',
      ]),
    );
    const rows = await prisma.metaPermissionCheck.findMany();
    expect(rows).toHaveLength(r.items.length);
    const bad = rows.find((x) => x.permission === 'pages_messaging')!;
    expect(bad).toMatchObject({ ok: false, httpStatus: 403, errorCode: '200', objectId: PAGE_ID });
    expect(rows.filter((x) => x.ok).length).toBe(rows.length - 1);
    // Token so'rovda bor, lekin bazaga yozilmagan.
    expect(JSON.stringify(rows)).not.toContain(USER_TOKEN);

    const admin = await createAndLogin('ADMIN');
    const list = await api()
      .get('/api/v1/integrations/meta/permission-checks')
      .set(bearer(admin.accessToken));
    expect(list.status).toBe(200);
    const pm = (list.body.items as Array<{ permission: string; ok: boolean }>).find(
      (i) => i.permission === 'pages_messaging',
    );
    expect(pm?.ok).toBe(false);
  });

  it("kunlik ish: kuniga bir marta; sandbox'da so'rov yo'q; ruxsat: 401/403", async () => {
    await seedApp();
    const f0 = fakeHttp(() => fakeResponse(200, { data: [] }), { forceLive: false });
    restores.push(f0.restore);
    expect(await runPermissionChecks()).toMatchObject({ ran: false, reason: 'SANDBOX' });
    expect(await permissionChecksTick()).toEqual({ ran: false });
    expect(f0.calls).toHaveLength(0);
    f0.restore();

    restores.push(setMode('live'));
    const f = fakeHttp(() => fakeResponse(200, { data: [] }));
    restores.push(f.restore);
    expect(await permissionChecksTick()).toEqual({ ran: true });
    const n = f.calls.length;
    expect(n).toBeGreaterThan(0);
    expect(await permissionChecksTick()).toEqual({ ran: false });
    expect(f.calls).toHaveLength(n);

    const op = await createAndLogin('OPERATOR');
    expect((await api().get('/api/v1/integrations/meta/permission-checks')).status).toBe(401);
    expect(
      (
        await api()
          .post('/api/v1/integrations/meta/permission-checks/run')
          .set(bearer(op.accessToken))
      ).status,
    ).toBe(403);
  });
});

describe('Reklama akkauntlari holati (9.20.2, meta.adAccount)', () => {
  it("faol → OK; o'chgan → CRIT to'lov havolasi bilan; har akkaunt alohida subject", async () => {
    await seedApp();
    restores.push(setMode('live'));
    const f = fakeHttp((req) =>
      pathOf(req) === 'me/adaccounts'
        ? fakeResponse(200, {
            data: [
              { id: 'act_111', account_id: '111', name: 'Asosiy', account_status: 1 },
              {
                id: 'act_222',
                account_id: '222',
                name: 'Qarzdor',
                account_status: 3,
                balance: '15000',
                currency: 'USD',
              },
            ],
          })
        : null,
    );
    restores.push(f.restore);
    const r = (await adAccountsHealth()) as unknown as Array<Record<string, unknown>>;
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ subject: 'act_111', status: 'OK' });
    expect(r[1]).toMatchObject({
      subject: 'act_222',
      status: 'CRIT',
      code: 'AD_ACCOUNT_INACTIVE',
      params: { accountStatus: 'UNSETTLED', payUrl: billingUrl('222') },
    });
    expect((r[1]!.params as { payUrl: string }).payUrl).toContain('asset_id=222');
  });

  it("token yo'q yoki ads_read ruxsati yo'q → WARN META_PERMISSION_MISSING; ilova yo'q → OFF", async () => {
    expect(await adAccountsHealth()).toMatchObject({ status: 'OFF' });
    await seedApp({ userToken: false });
    expect(await adAccountsHealth()).toMatchObject({
      status: 'WARN',
      code: 'META_PERMISSION_MISSING',
    });
    await rememberMetaUserToken(USER_TOKEN);
    restores.push(setMode('live'));
    const f = fakeHttp(() =>
      fakeResponse(403, {
        error: { message: '(#200) Requires ads_read', type: 'OAuthException', code: 200 },
      }),
    );
    restores.push(f.restore);
    expect(await adAccountsHealth()).toMatchObject({
      status: 'WARN',
      code: 'META_PERMISSION_MISSING',
    });
  });
});

describe('Meta Conversions API (9.16)', () => {
  async function metaClient(phone = '+998901112233') {
    const ls = await prisma.leadSource.create({
      data: { type: 'LEAD_ADS', segment: 'RETAIL', name: 'Lead Ads', slug: `la-${Date.now()}` },
    });
    const c = await prisma.client.create({
      data: {
        name: 'Reklamadan',
        segment: 'RETAIL',
        leadSourceId: ls.id,
        phones: {
          create: {
            segment: 'RETAIL',
            raw: phone,
            e164: phone,
            key: phone.slice(-9),
            isPrimary: true,
          },
        },
      },
    });
    const d = await prisma.deal.create({
      data: {
        clientId: c.id,
        segment: 'RETAIL',
        status: 'WON',
        wonAmount: '250000',
        closedAt: new Date(),
      },
    });
    return { client: c, deal: d, ls };
  }

  async function enableCapi(o: { sendLeads?: boolean } = {}) {
    await updateSettings(
      [{ key: 'meta.capi', scope: 'GLOBAL', value: { enabled: true, sendLeads: !!o.sendLeads } }],
      { actorId: null },
    );
  }

  async function connectCapi() {
    await seedApp({ userToken: false });
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/integrations/meta/capi')
      .set(bearer(admin.accessToken))
      .send({ datasetId: '123456789012', accessToken: CAPI_TOKEN, testEventCode: 'TEST123' });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain(CAPI_TOKEN);
    return r.body as { id: string };
  }

  it('bitim yutildi → Purchase: telefon SHA-256, event_id = bitim; ikkinchi marta yuborilmaydi', async () => {
    await connectCapi();
    await enableCapi();
    restores.push(setMode('live'));
    const bodies: Array<Record<string, unknown>> = [];
    const f = fakeHttp((req) => {
      if (pathOf(req) === '123456789012/events') {
        bodies.push(
          JSON.parse(Buffer.from(req.body as string | Buffer).toString()) as Record<
            string,
            unknown
          >,
        );
        return fakeResponse(200, { events_received: 1 });
      }
      return null;
    });
    restores.push(f.restore);
    const { client, deal } = await metaClient();
    const payload = { dealId: deal.id, clientId: client.id, manual: true, closedAt: new Date() };
    await domainEvents.emit('deal.won', payload as never);
    await waitFor(async () => {
      const e = await prisma.capiEvent.findFirst({ where: { dealId: deal.id } });
      return e?.status === 'SENT';
    }, 8000);
    expect(bodies).toHaveLength(1);
    const body = bodies[0] as {
      data: Array<Record<string, unknown> & { user_data: { ph: string[] }; custom_data: object }>;
      test_event_code?: string;
    };
    expect(body.test_event_code).toBe('TEST123');
    const ev = body.data[0]!;
    expect(ev).toMatchObject({
      event_name: 'Purchase',
      event_id: deal.id,
      action_source: 'system_generated',
      custom_data: { currency: 'UZS', value: 250000 },
    });
    expect(ev.user_data.ph).toEqual([hashPhone('+998901112233')]);
    expect(ev.user_data.ph[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(body)).not.toContain('998901112233');
    // Takroriy hodisa yozilmaydi va yuborilmaydi.
    expect(await queueCapiEvent(deal.id, client.id, 'Purchase')).toEqual({
      queued: false,
      reason: 'DUPLICATE',
    });
    await domainEvents.emit('deal.won', payload as never);
    await new Promise((r) => setTimeout(r, 300));
    expect(bodies).toHaveLength(1);
    expect(await prisma.capiEvent.count()).toBe(1);
  });

  it("o'chiq bo'lsa yoki manba Meta emas — hech narsa; Lead faqat sendLeads bilan", async () => {
    await connectCapi();
    const { client, deal } = await metaClient();
    expect(await queueCapiEvent(deal.id, client.id, 'Purchase')).toMatchObject({
      reason: 'DISABLED',
    });
    await enableCapi();
    expect(await queueCapiEvent(deal.id, client.id, 'Lead')).toMatchObject({
      reason: 'LEADS_DISABLED',
    });
    const other = await prisma.client.create({ data: { name: 'Boshqa', segment: 'RETAIL' } });
    const d2 = await prisma.deal.create({
      data: { clientId: other.id, segment: 'RETAIL', status: 'WON' },
    });
    expect(await queueCapiEvent(d2.id, other.id, 'Purchase')).toMatchObject({
      reason: 'NOT_META_SOURCE',
    });
    expect(await prisma.capiEvent.count()).toBe(0);
    const ev = await buildCapiEvent(deal.id, 'Purchase');
    expect(ev?.user_data.ph).toHaveLength(1);
  });

  it("sandbox'da tarmoqqa chiqilmaydi (hodisa FAILED: SANDBOX)", async () => {
    await connectCapi();
    await enableCapi();
    const f = fakeHttp(() => fakeResponse(200, {}), { forceLive: false });
    restores.push(f.restore);
    const { client, deal } = await metaClient('+998905556677');
    expect(await queueCapiEvent(deal.id, client.id, 'Purchase')).toEqual({ queued: true });
    await waitFor(async () => {
      const e = await prisma.capiEvent.findFirst({ where: { dealId: deal.id } });
      return e?.status === 'FAILED';
    }, 8000);
    const e = await prisma.capiEvent.findFirstOrThrow({ where: { dealId: deal.id } });
    expect(e.error).toBe('SANDBOX');
    expect(f.calls).toHaveLength(0);
  });
});
