import {
  aiStatusResponse,
  apkInfoResponse,
  apkUploadResponse,
  channelAccountsListResponse,
  coachMonthlyResponse,
  integrationsListResponse,
  metaAppResponse,
  metaLeadFormsResponse,
  metaPermissionChecksResponse,
  metaPermissionRunResponse,
  pairingCodeResponse,
  pbxConnectResponse,
  phoneDevicesResponse,
  smsStatsResponse,
  smsStatusResponse,
  sttStatusResponse,
  telegramLinksResponse,
} from '@azauto/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { seedConv, startConvWorkers } from '../../../test/conv.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import { setSettings } from '../../../test/staff.js';
import { startIntegrationWorkers } from '../../jobs/integrations.js';
import { registerIntegrations } from './index.js';

/**
 * Javob shakllari `packages/shared/src/responses-integrations.ts` sxemalariga mos (F.3.2, F.4.6):
 * frontend aynan shu sxemalar bilan parse qiladi. Hammasi sinov rejimida (tarmoqqa chiqmaydi).
 */

beforeAll(() => {
  registerIntegrations();
  startConvWorkers();
  startIntegrationWorkers();
});
beforeEach(seedConv);

const get = async (path: string, token: string) => {
  const r = await api().get(path).set(bearer(token));
  expect(r.status, path).toBe(200);
  return r.body as unknown;
};

describe('9-modul javob sxemalari (shared)', () => {
  it('ulanishlar, kanal akkauntlari, SMS, AI, STT, Meta, Telegram — bo`sh holat', async () => {
    const { accessToken: t } = await createAndLogin('ADMIN');
    integrationsListResponse.parse(await get('/api/v1/integrations', t));
    channelAccountsListResponse.parse(await get('/api/v1/channel-accounts', t));
    const sms = smsStatusResponse.parse(await get('/api/v1/integrations/sms/status', t));
    expect(sms.connected).toBe(false);
    smsStatsResponse.parse(await get('/api/v1/integrations/sms/stats', t));
    const ai = aiStatusResponse.parse(await get('/api/v1/integrations/ai/status', t));
    expect(ai.connected).toBe(false);
    const stt = sttStatusResponse.parse(await get('/api/v1/integrations/stt/status', t));
    expect(stt.balance).toMatchObject({ credits: null, setCredits: null, spentCredits: null });
    expect(metaAppResponse.parse(await get('/api/v1/integrations/meta/app', t))).toEqual({
      integration: null,
    });
    metaPermissionChecksResponse.parse(await get('/api/v1/integrations/meta/permission-checks', t));
    const run = await api().post('/api/v1/integrations/meta/permission-checks/run').set(bearer(t));
    expect(metaPermissionRunResponse.parse(run.body)).toMatchObject({ ran: false });
    metaLeadFormsResponse.parse(await get('/api/v1/integrations/meta/lead-forms', t));
    const links = telegramLinksResponse.parse(await get('/api/v1/telegram/links', t));
    expect(links.total).toBeGreaterThan(0);
  });

  it('STT balansi: kiritilgan, sarflangan, oy sarfi; narx yo`q bo`lsa qoldiq hisoblanmaydi', async () => {
    const { accessToken: t } = await createAndLogin('ADMIN');
    expect(
      (
        await api()
          .post('/api/v1/integrations/stt')
          .set(bearer(t))
          .send({ apiKey: 'aisha-test-key-123' })
      ).status,
    ).toBe(201);
    const put = await api()
      .put('/api/v1/integrations/stt/balance')
      .set(bearer(t))
      .send({ credits: 500 });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ credits: null, setCredits: 500, spentCredits: 0 });
    await setSettings({ 'stt.pricePerMinute': 10 });
    const st = sttStatusResponse.parse(await get('/api/v1/integrations/stt/status', t));
    expect(st.balance).toMatchObject({ credits: 500, minutes: 50, setCredits: 500 });
    expect(st.monthCredits).toBe(0);
  });

  it('telefoniya: kod, qurilmalar, PBX (agentKey bir marta), APK nomlari 9.19 bo`yicha', async () => {
    const { accessToken: t } = await createAndLogin('ADMIN');
    const op = await createUser({ role: 'OPERATOR' });
    const code = await api()
      .post('/api/v1/telephony/devices/pairing-codes')
      .set(bearer(t))
      .send({ userId: op.id, line: '+998901234567', segment: 'RETAIL' });
    expect(code.status).toBe(201);
    pairingCodeResponse.parse(code.body);
    phoneDevicesResponse.parse(await get('/api/v1/telephony/devices', t));
    const pbx = await api()
      .post('/api/v1/integrations/pbx')
      .set(bearer(t))
      .send({ name: 'Ofis', allowedIps: ['10.0.0.5'], lines: [] });
    expect(pbx.status).toBe(201);
    expect(pbxConnectResponse.parse(pbx.body).agentKey.length).toBeGreaterThan(20);
    const listed = integrationsListResponse.parse(await get('/api/v1/integrations?kind=PBX', t));
    expect(JSON.stringify(listed)).not.toContain(pbx.body.agentKey);

    // Eski nom (`telephony`) TZ'da yo'q → 400; `sim-phone` yuklanadi va `GET /telephony/app/apk` uni beradi.
    const old = await api()
      .put('/api/v1/integrations/apps/telephony/apk')
      .set(bearer(t))
      .attach('file', Buffer.from('PK\u0003\u0004apk'), 'app.apk');
    expect(old.status).toBe(400);
    const up = await api()
      .put('/api/v1/integrations/apps/sim-phone/apk')
      .set(bearer(t))
      .attach('file', Buffer.from('PK\u0003\u0004apk'), 'app.apk');
    expect(up.status).toBe(201);
    apkUploadResponse.parse(up.body);
    const apk = apkInfoResponse.parse(await get('/api/v1/telephony/app/apk', t));
    expect(apk.url).toBeTruthy();
  });

  it('murabbiy oylik jamlanmasida xodim nomi bor', async () => {
    const { accessToken: t } = await createAndLogin('ADMIN');
    const op = await createUser({ role: 'OPERATOR', name: 'Nodira Murabbiy' });
    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    await prisma.call.create({
      data: {
        source: 'PBX',
        externalId: `resp-${Date.now()}`,
        direction: 'OUT',
        result: 'ANSWERED',
        phoneRaw: '+998901112233',
        isHidden: false,
        segment: 'RETAIL',
        userId: op.id,
        startedAt: now,
        endedAt: now,
        talkSec: 30,
      },
    });
    const m = coachMonthlyResponse.parse(await get(`/api/v1/coach/monthly?month=${month}`, t));
    expect(m.items.find((i) => i.userId === op.id)).toMatchObject({
      name: 'Nodira Murabbiy',
      callsOut: 1,
      talkedPct: 100,
    });
  });
});
