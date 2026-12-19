import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv, waitStatus } from '../../../../test/conv.js';
import { lead } from '../../../../test/crm.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { prisma } from '../../../lib/prisma.js';
import { mergeClients } from '../../clients/merge.service.js';
import { redis } from '../../../lib/redis.js';
import { sms } from '../../../lib/sms.js';
import { localDate } from '../../../lib/time.js';
import { getAdapter, type OutboundSendRequest } from '../../conversations/channels.js';
import { updateSettings } from '../../settings/settings.service.js';
import { fakeResponse, type HttpRequest } from '../core/http.js';
import { loadSecrets } from '../core/integrations.service.js';
import { refreshQuietHours, smsAdapter } from './adapter.js';
import { mapEskizError } from './eskiz.js';
import { smsBalanceCheck } from './index.js';
import { smsParts } from './parts.js';
import { PAD_TICK_MS, smsKeys } from './service.js';

/** 9-modul: SMS Eskiz (9.9) va pul himoyasi limitlari (9.29 «SMS»). Tashqi tarmoq yo'q. */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startIntegrationTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedConv();
});
const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

const ESKIZ = 'https://notify.eskiz.uz';
const today = () => localDate(new Date(), 'Asia/Tashkent');

/** Eskiz soxtasi: login/refresh/send/get-limit/templates. */
function fakeEskiz(
  o: {
    send?: (req: HttpRequest, n: number) => ReturnType<typeof fakeResponse>;
    login?: () => ReturnType<typeof fakeResponse>;
    refresh?: () => ReturnType<typeof fakeResponse>;
    balance?: number | null;
  } = {},
) {
  let sends = 0;
  let eskizSeq = 0;
  const f = fakeHttp((req) => {
    const path = req.url.replace(ESKIZ, '');
    if (path === '/api/auth/login') {
      return o.login ? o.login() : fakeResponse(200, { data: { token: 'tok-login' } });
    }
    if (path === '/api/auth/refresh') {
      return o.refresh ? o.refresh() : fakeResponse(200, { data: { token: 'tok-refreshed' } });
    }
    if (path === '/api/message/sms/send') {
      sends += 1;
      if (o.send) return o.send(req, sends);
      eskizSeq += 1;
      return fakeResponse(200, { id: `esk-${eskizSeq}`, status: 'waiting' });
    }
    if (path === '/api/user/get-limit') {
      return o.balance === null
        ? fakeResponse(500, { message: 'xato' })
        : fakeResponse(200, { data: { balance: o.balance ?? 100_000 } });
    }
    if (path === '/api/user/templates') {
      return fakeResponse(200, {
        result: [{ id: 7, template: 'Buyurtmangiz tayyor', status: 'moderated' }],
      });
    }
    return null;
  });
  cleanups.push(f.restore);
  return f;
}

async function connect(token: string, body: Record<string, unknown> = {}) {
  const r = await api()
    .post('/api/v1/integrations/sms')
    .set(bearer(token))
    .send({ email: 'sms@example.uz', password: 'parol-123', from: '4546', ...body });
  expect(r.status).toBe(201);
  return r.body as { id: string };
}

async function connectSandbox() {
  const a = await createAndLogin('ADMIN');
  const c = await connect(a.accessToken);
  return { admin: a, integrationId: c.id };
}

const sendCalls = (f: { calls: HttpRequest[] }) =>
  f.calls.filter((c) => c.url.endsWith('/api/message/sms/send'));

let phoneSeq = 0;
const uzPhone = () => `+99893${String(1_000_000 + ++phoneSeq).slice(-7)}`;

describe('SMS: ulash va admin endpointlar', () => {
  it('401 / 403 / 400 har admin endpoint uchun', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    const routes: Array<['get' | 'post', string, Record<string, unknown>?]> = [
      ['post', '/api/v1/integrations/sms', { email: 'x' }],
      ['get', '/api/v1/integrations/sms/status'],
      ['get', '/api/v1/integrations/sms/stats?date=bugun'],
      ['post', '/api/v1/integrations/sms/test', { phone: '' }],
    ];
    for (const [m, url, bad] of routes) {
      expect(
        (
          await api()
            [m](url)
            .send(bad ?? {})
        ).status,
      ).toBe(401);
      expect(
        (
          await api()
            [m](url)
            .set(bearer(op.accessToken))
            .send(bad ?? {})
        ).status,
      ).toBe(403);
      if (bad || url.includes('date=')) {
        expect(
          (
            await api()
              [m](url)
              .set(bearer(a.accessToken))
              .send(bad ?? {})
          ).status,
        ).toBe(400);
      }
    }
  });

  it("live: login → token shifrlangan; javobda parol/token yo'q; SMS akkaunti segmentsiz; xato login → SMS_AUTH_FAILED", async () => {
    const a = await createAndLogin('ADMIN');
    const bad = fakeEskiz({ login: () => fakeResponse(401, { message: 'Invalid credentials' }) });
    const r1 = await api()
      .post('/api/v1/integrations/sms')
      .set(bearer(a.accessToken))
      .send({ email: 'sms@example.uz', password: 'xato', from: '4546' });
    expect(r1.status).toBe(400);
    expect(r1.body.error.code).toBe('SMS_AUTH_FAILED');
    expect(await prisma.integration.count({ where: { kind: 'SMS_ESKIZ' } })).toBe(0);
    bad.restore();

    const f = fakeEskiz();
    const c = await connect(a.accessToken);
    const login = f.calls.find((x) => x.url.endsWith('/api/auth/login'))!;
    expect(login.body as string).toContain('email=sms%40example.uz');
    const view = await api().get(`/api/v1/integrations/${c.id}`).set(bearer(a.accessToken));
    const text = JSON.stringify(view.body);
    expect(text).not.toContain('parol-123');
    expect(text).not.toContain('tok-login');
    expect(view.body.secrets.token.isSet).toBe(true);
    const row = await prisma.integration.findUniqueOrThrow({ where: { id: c.id } });
    expect(row.secretsEnc).not.toContain('tok-login');
    expect((await loadSecrets(c.id)).token).toBe('tok-login');
    const acc = await prisma.channelAccount.findFirstOrThrow({ where: { channel: 'SMS' } });
    expect(acc).toMatchObject({ integrationId: c.id, leadSourceId: null, isDefault: true });
    expect(
      (
        await api().post('/api/v1/integrations/sms').set(bearer(a.accessToken)).send({
          email: 'b@example.uz',
          password: 'p',
          from: '1',
        })
      ).status,
    ).toBe(409);
  });
});

describe('SMS: pul himoyasi limitlari (9.29)', () => {
  it('ulanmagan → SKIPPED NOT_CONNECTED; /sms/test → 409; off rejimida ham NOT_CONNECTED', async () => {
    const a = await createAndLogin('ADMIN');
    const r = await sms.sendAutomated('FORM_LEAD', {
      refId: 'd1',
      phone: uzPhone(),
      text: 'Salom',
    });
    expect(r).toMatchObject({ status: 'SKIPPED', reason: 'NOT_CONNECTED' });
    expect(await sms.isConnected()).toBe(false);
    const t = await api()
      .post('/api/v1/integrations/sms/test')
      .set(bearer(a.accessToken))
      .send({ phone: '+998901234567', text: 'test' });
    expect(t.status).toBe(409);
    await connect(a.accessToken);
    expect(await sms.isConnected()).toBe(true);
    const restore = setMode('off');
    cleanups.push(restore);
    expect(await sms.isConnected()).toBe(false);
    const off = await sms.sendAutomated('FORM_LEAD', { refId: 'd2', phone: uzPhone(), text: 'x' });
    expect(off).toMatchObject({ status: 'SKIPPED', reason: 'NOT_CONNECTED' });
    restore();
  });

  it('FORM_LEAD: chatda SMS xabari (sandbox → SandboxOutbox); bitta murojaatga ikkinchi chaqiruv → ALREADY_SENT', async () => {
    await connectSandbox();
    const l = await lead();
    const phone = (await prisma.clientPhone.findFirstOrThrow({ where: { clientId: l.client.id } }))
      .e164;
    const input = {
      refId: 'deal-1',
      clientId: l.client.id,
      phone,
      text: 'Arizangiz qabul qilindi',
    };
    const r1 = await sms.sendAutomated('FORM_LEAD', input);
    expect(r1.status).toBe('QUEUED');
    expect(r1.messageId).toBeDefined();
    const m = await waitStatus(r1.messageId!, 'SENT');
    expect(m).toMatchObject({ channel: 'SMS', purpose: 'FORM_SMS', authorType: 'AUTO' });
    expect((m.payload as { sandbox?: boolean }).sandbox).toBe(true);
    expect(await prisma.sandboxOutbox.count({ where: { channel: 'SMS', messageId: m.id } })).toBe(
      1,
    );
    const r2 = await sms.sendAutomated('FORM_LEAD', input);
    expect(r2).toMatchObject({ status: 'SKIPPED', reason: 'ALREADY_SENT' });
    expect(await prisma.message.count({ where: { channel: 'SMS' } })).toBe(1);
  });

  it('FORM_LEAD: shu raqamga 24 soatda ikkinchisi → PHONE_24H; 151-chi → DAILY_LIMIT', async () => {
    await connectSandbox();
    const phone = uzPhone();
    expect((await sms.sendAutomated('FORM_LEAD', { refId: 'a', phone, text: 'x' })).status).toBe(
      'QUEUED',
    );
    expect(await sms.sendAutomated('FORM_LEAD', { refId: 'b', phone, text: 'x' })).toMatchObject({
      status: 'SKIPPED',
      reason: 'PHONE_24H',
    });
    await redis.set(smsKeys.formDay(today()), '149');
    expect(
      (await sms.sendAutomated('FORM_LEAD', { refId: 'c', phone: uzPhone(), text: 'x' })).status,
    ).toBe('QUEUED');
    const p151 = uzPhone();
    expect(
      await sms.sendAutomated('FORM_LEAD', { refId: 'd', phone: p151, text: 'x' }),
    ).toMatchObject({ status: 'SKIPPED', reason: 'DAILY_LIMIT' });
    expect(await redis.get(smsKeys.formDay(today()))).toBe('150');
    // Limitga urilgan raqam 24 soatlik kalitni egallamaydi.
    const k = (await import('@azauto/shared')).normalizePhone(p151)!.key;
    expect(await redis.exists(smsKeys.formPhone(k))).toBe(0);
  });

  it("200 ta parallel FORM_LEAD → ko'pi bilan 150 ta yuboriladi", async () => {
    await connectSandbox();
    const rs = await Promise.all(
      Array.from({ length: 200 }, (_, i) =>
        sms.sendAutomated('FORM_LEAD', { refId: `par-${i}`, phone: uzPhone(), text: 'x' }),
      ),
    );
    expect(rs.filter((r) => r.status === 'QUEUED')).toHaveLength(150);
    expect(rs.filter((r) => r.reason === 'DAILY_LIMIT')).toHaveLength(50);
    expect(
      await prisma.smsDispatch.count({ where: { kind: 'FORM_LEAD', status: { not: 'SKIPPED' } } }),
    ).toBe(150);
    expect(await prisma.sandboxOutbox.count({ where: { channel: 'SMS' } })).toBe(150);
  });

  it('PAD_REMINDER: bir tick ichida 31-chisi → PER_TICK_LIMIT; ORDER_DELIVERED buyurtmaga bitta', async () => {
    await connectSandbox();
    const tick = Math.floor(Date.now() / PAD_TICK_MS);
    // Oyna chegarasiga yaqin bo'lsa kutamiz (test barqaror bo'lsin).
    if ((tick + 1) * PAD_TICK_MS - Date.now() < 5000) await new Promise((r) => setTimeout(r, 5500));
    const out = [];
    for (let i = 0; i < 31; i++) {
      out.push(
        await sms.sendAutomated('PAD_REMINDER', {
          refId: `task-${i}`,
          phone: uzPhone(),
          text: 'x',
        }),
      );
    }
    expect(out.slice(0, 30).every((r) => r.status === 'QUEUED')).toBe(true);
    expect(out[30]).toMatchObject({ status: 'SKIPPED', reason: 'PER_TICK_LIMIT' });
    expect(
      (await sms.sendAutomated('PAD_REMINDER', { refId: 'task-0', phone: uzPhone(), text: 'x' }))
        .reason,
    ).toBe('ALREADY_SENT');
    const o1 = await sms.sendAutomated('ORDER_DELIVERED', {
      refId: 'ord-1',
      phone: uzPhone(),
      text: 'x',
    });
    expect(o1.status).toBe('QUEUED');
    expect(
      await sms.sendAutomated('ORDER_DELIVERED', { refId: 'ord-1', phone: uzPhone(), text: 'x' }),
    ).toMatchObject({ status: 'SKIPPED', reason: 'ALREADY_SENT' });
  });

  it('TG_NOT_FOUND_LINK: mijozga kuniga bitta; bloklangan mijoz → CLIENT_BLOCKED; telefonsiz → NO_PHONE; xorijiy → INVALID_PHONE', async () => {
    await connectSandbox();
    const l = await lead();
    const tg = { refId: 'tg', clientId: l.client.id, text: 'Botni toping' };
    expect((await sms.sendAutomated('TG_NOT_FOUND_LINK', tg)).status).toBe('QUEUED');
    expect(await sms.sendAutomated('TG_NOT_FOUND_LINK', { ...tg, refId: 'tg2' })).toMatchObject({
      status: 'SKIPPED',
      reason: 'ALREADY_SENT',
    });
    const b = await lead();
    await prisma.client.update({ where: { id: b.client.id }, data: { isBlocked: true } });
    const phone = (await prisma.clientPhone.findFirstOrThrow({ where: { clientId: b.client.id } }))
      .e164;
    expect(
      await sms.sendAutomated('FORM_LEAD', {
        refId: 'blk',
        clientId: b.client.id,
        phone,
        text: 'x',
      }),
    ).toMatchObject({ status: 'SKIPPED', reason: 'CLIENT_BLOCKED' });
    // Bloklangan mijoz kunlik limit va 24 soat kalitini egallamaydi.
    expect(await redis.get(smsKeys.formDay(today()))).toBe('0');
    const n = await lead();
    await prisma.clientPhone.deleteMany({ where: { clientId: n.client.id } });
    expect(
      await sms.sendAutomated('ORDER_DELIVERED', { refId: 'o', clientId: n.client.id, text: 'x' }),
    ).toMatchObject({ status: 'SKIPPED', reason: 'NO_PHONE' });
    expect(
      await sms.sendAutomated('TEST', { refId: 't', phone: '+79161234567', text: 'x' }),
    ).toMatchObject({ status: 'SKIPPED', reason: 'INVALID_PHONE' });
  });

  it('SHOP_OTP chatga yozilmaydi; kod sandbox jadvaliga ham tushmaydi', async () => {
    await connectSandbox();
    const l = await lead();
    const r = await sms.sendAutomated('SHOP_OTP', {
      refId: 'otp1',
      clientId: l.client.id,
      phone: uzPhone(),
      text: 'Kod: 4821',
    });
    expect(r.status).toBe('QUEUED');
    expect(r.messageId).toBeUndefined();
    expect(await prisma.message.count({ where: { channel: 'SMS' } })).toBe(0);
    const sb = await prisma.sandboxOutbox.findFirstOrThrow({ where: { channel: 'SMS' } });
    expect(JSON.stringify(sb.payload)).not.toContain('4821');
    // Kod SmsDispatch jadvalida ham ochiq saqlanmaydi.
    const d = await prisma.smsDispatch.findFirstOrThrow({ where: { kind: 'SHOP_OTP' } });
    expect(d.text).not.toContain('4821');
  });

  it("sandbox'da tashqi chaqiruv yo'q (/sms/test)", async () => {
    const { admin } = await connectSandbox();
    const f = fakeHttp(() => fakeResponse(200, {}), { forceLive: false });
    cleanups.push(f.restore);
    const r = await api()
      .post('/api/v1/integrations/sms/test')
      .set(bearer(admin.accessToken))
      .send({ phone: '+998 90 123 45 67', text: 'Sinov' });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('QUEUED');
    expect(f.calls).toHaveLength(0);
    expect(await prisma.sandboxOutbox.count({ where: { channel: 'SMS' } })).toBe(1);
  });
});

describe('SMS: Eskiz yuborish (live, soxta transport)', () => {
  it('yuborish: mobile_phone 998…, from, callback_url (maxfiy kalit bilan); 401 → refresh → bir marta takror', async () => {
    const a = await createAndLogin('ADMIN');
    let first = true;
    const f = fakeEskiz({
      send: (req) => {
        if (first) {
          first = false;
          return fakeResponse(401, { message: 'Expired' });
        }
        expect(req.headers?.authorization).toBe('Bearer tok-refreshed');
        return fakeResponse(200, { id: 'esk-77', status: 'waiting' });
      },
    });
    const c = await connect(a.accessToken);
    const r = await sms.sendAutomated('TEST', {
      refId: 't1',
      phone: '+998901112233',
      text: 'Salom',
    });
    expect(r.status).toBe('QUEUED');
    const sends = sendCalls(f);
    expect(sends).toHaveLength(2);
    const body = JSON.parse(sends[1]!.body as string) as Record<string, string>;
    const secret = (await loadSecrets(c.id)).callbackSecret!;
    expect(body).toEqual({
      mobile_phone: '998901112233',
      message: 'Salom',
      from: '4546',
      callback_url: `http://localhost:3000/api/hooks/eskiz/${c.id}/${secret}`,
    });
    expect(f.calls.filter((x) => x.url.endsWith('/api/auth/refresh'))).toHaveLength(1);
    expect((await loadSecrets(c.id)).token).toBe('tok-refreshed');
    expect(await prisma.smsDispatch.findFirstOrThrow({ where: { refId: 't1' } })).toMatchObject({
      status: 'SENT',
      eskizId: 'esk-77',
    });
  });

  it('refresh muvaffaqiyatsiz → qayta login', async () => {
    const a = await createAndLogin('ADMIN');
    let n = 0;
    const f = fakeEskiz({
      refresh: () => fakeResponse(401, { message: 'no' }),
      send: (req) => {
        n += 1;
        return n === 1
          ? fakeResponse(401, {})
          : req.headers?.authorization === 'Bearer tok-login'
            ? fakeResponse(200, { id: 'e1' })
            : fakeResponse(500, {});
      },
    });
    await connect(a.accessToken);
    expect(
      (await sms.sendAutomated('TEST', { refId: 'x', phone: '+998901112233', text: 'a' })).status,
    ).toBe('QUEUED');
    expect(f.calls.filter((x) => x.url.endsWith('/api/auth/login'))).toHaveLength(2);
  });

  it('vaqt tugasa — qayta yuborilmaydi (noaniq); ulanish xatosida — qayta yuboriladi', async () => {
    const a = await createAndLogin('ADMIN');
    const f = fakeEskiz({
      send: () => {
        throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      },
    });
    await connect(a.accessToken);
    const r = await sms.sendAutomated('TEST', { refId: 'to', phone: '+998901112233', text: 'a' });
    expect(r.status).toBe('QUEUED');
    expect(sendCalls(f)).toHaveLength(1);
    expect(await prisma.smsDispatch.findFirstOrThrow({ where: { refId: 'to' } })).toMatchObject({
      status: 'QUEUED',
      errorCode: 'UNCONFIRMED',
    });
    f.route = (req) => {
      if (!req.url.endsWith('/api/message/sms/send')) return fakeResponse(200, {});
      if (sendCalls(f).length === 2) {
        throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
      }
      return fakeResponse(200, { id: 'ok-after-retry' });
    };
    const r2 = await sms.sendAutomated('TEST', { refId: 'ce', phone: '+998901112233', text: 'b' });
    expect(r2.status).toBe('QUEUED');
    expect(sendCalls(f)).toHaveLength(3);
    expect(await prisma.smsDispatch.findFirstOrThrow({ where: { refId: 'ce' } })).toMatchObject({
      status: 'SENT',
      eskizId: 'ok-after-retry',
    });
    // Adapter darajasida: vaqt tugashi `ambiguous`, ulanish xatosi `retryable`.
    f.route = () => {
      throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    };
    const req = await adapterReq();
    expect(await smsAdapter.send(req)).toMatchObject({
      ok: false,
      ambiguous: true,
      retryable: false,
    });
    f.route = () => {
      throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
    };
    expect(await smsAdapter.send(req)).toMatchObject({
      ok: false,
      retryable: true,
      reason: 'NETWORK_ERROR',
    });
  });

  it("Eskiz xatolari: balans, shablon, tungi reklama; to'g'ridan-to'g'ri yo'lda PROVIDER_ERROR", async () => {
    expect(mapEskizError(400, 'Недостаточно средств на балансе')).toMatchObject({
      reason: 'INSUFFICIENT_BALANCE',
      detail: 'SMS_BALANCE_LOW',
    });
    expect(mapEskizError(400, 'Этот шаблон не прошел модерацию')).toMatchObject({
      reason: 'TEXT_NOT_APPROVED',
      detail: 'SMS_TEMPLATE_NOT_APPROVED',
    });
    expect(mapEskizError(400, 'Reklama SMS tungi vaqtda yuborilmaydi')).toMatchObject({
      reason: 'QUIET_HOURS',
      detail: 'SMS_NIGHT_AD_BLOCKED',
    });
    expect(mapEskizError(429, 'Too many')).toMatchObject({
      reason: 'RATE_LIMITED',
      retryable: true,
    });
    expect(mapEskizError(502, 'gw')).toMatchObject({ reason: 'PROVIDER_ERROR', retryable: true });
    const a = await createAndLogin('ADMIN');
    fakeEskiz({ send: () => fakeResponse(400, { message: 'Недостаточно средств' }) });
    const c = await connect(a.accessToken);
    const r = await sms.sendAutomated('TEST', { refId: 'bal', phone: '+998901112233', text: 'a' });
    expect(r).toMatchObject({ status: 'SKIPPED', reason: 'PROVIDER_ERROR' });
    expect(await prisma.smsDispatch.findFirstOrThrow({ where: { refId: 'bal' } })).toMatchObject({
      errorCode: 'SMS_BALANCE_LOW',
    });
    expect(
      (await prisma.integration.findUniqueOrThrow({ where: { id: c.id } })).lastErrorCode,
    ).toBe('SMS_BALANCE_LOW');
  });
});

async function adapterReq(over: Partial<OutboundSendRequest> = {}): Promise<OutboundSendRequest> {
  const acc = await prisma.channelAccount.findFirstOrThrow({ where: { channel: 'SMS' } });
  return {
    messageId: '0199aaaa-0000-7000-8000-0000000000aa',
    account: {
      id: acc.id,
      channel: 'SMS',
      name: acc.name,
      externalAccountId: acc.externalAccountId,
      leadSourceId: null,
      segment: null,
      isDefault: true,
      isActive: true,
      config: acc.config as Record<string, unknown>,
    },
    to: { address: '+998901112233' },
    type: 'TEXT',
    text: 'Salom',
    humanAgent: false,
    authorType: 'AUTO',
    ...over,
  };
}

describe('SMS kanal adapteri (preflight) va bo‘laklar', () => {
  it('faqat matn; telefonsiz → NO_ADDRESS; +998 emas → NO_ADDRESS; tungi oynada USER → SMS_NIGHT_WARNING', async () => {
    await connectSandbox();
    expect(getAdapter('SMS')).toBe(smsAdapter);
    expect(smsAdapter.sandboxSafe).toBeUndefined();
    expect(smsAdapter.preflight!(await adapterReq({ type: 'IMAGE' }))).toEqual({
      ok: false,
      reason: 'CONTENT_UNSUPPORTED',
    });
    expect(smsAdapter.preflight!(await adapterReq({ to: {} }))).toEqual({
      ok: false,
      reason: 'NO_ADDRESS',
    });
    expect(smsAdapter.preflight!(await adapterReq({ to: { address: '+79161234567' } }))).toEqual({
      ok: false,
      reason: 'NO_ADDRESS',
    });
    expect(
      await smsAdapter.send(await adapterReq({ to: { address: '+79161234567' } })),
    ).toMatchObject({
      ok: false,
      reason: 'NO_ADDRESS',
      detail: 'SMS_PHONE_UNSUPPORTED',
    });
    expect(await smsAdapter.send(await adapterReq({ to: {} }))).toMatchObject({
      detail: 'SMS_NO_PHONE',
    });
    expect(await smsAdapter.send(await adapterReq({ type: 'FILE' }))).toMatchObject({
      reason: 'CONTENT_UNSUPPORTED',
      detail: 'SMS_TEXT_ONLY',
    });
    // Butun sutka — tungi oyna.
    await updateSettings(
      [{ key: 'sms.adQuietHours', value: { start: '00:00', end: '00:00' }, scope: 'GLOBAL' }],
      {
        actorId: null,
      },
    );
    await refreshQuietHours();
    expect(smsAdapter.preflight!(await adapterReq({ authorType: 'USER' }))).toEqual({
      ok: true,
      warnings: ['SMS_NIGHT_WARNING'],
    });
    expect(smsAdapter.preflight!(await adapterReq({ authorType: 'AUTO' }))).toEqual({
      ok: true,
      warnings: [],
    });
    await updateSettings(
      [{ key: 'sms.adQuietHours', value: { start: '18:00', end: '09:00' }, scope: 'GLOBAL' }],
      { actorId: null },
    );
    await refreshQuietHours();
  });

  it("bo'laklar: GSM-7 160/153, UCS-2 70/67, kengaytma belgisi 2 o'rin", () => {
    expect(smsParts('a'.repeat(160))).toMatchObject({ encoding: 'GSM7', parts: 1 });
    expect(smsParts('a'.repeat(161)).parts).toBe(2);
    expect(smsParts('a'.repeat(306)).parts).toBe(2);
    expect(smsParts('a'.repeat(307)).parts).toBe(3);
    expect(smsParts('€'.repeat(80))).toMatchObject({ encoding: 'GSM7', units: 160, parts: 1 });
    expect(smsParts('Ш'.repeat(70))).toMatchObject({ encoding: 'UCS2', parts: 1 });
    expect(smsParts('Ш'.repeat(71)).parts).toBe(2);
    expect(smsParts('Ш'.repeat(134)).parts).toBe(2);
    expect(smsParts('Ш'.repeat(135)).parts).toBe(3);
    expect(smsParts('Oʻzbekiston').encoding).toBe('UCS2');
  });
});

describe('Eskiz callback va holat', () => {
  it("noto'g'ri secret → 404, holat o'zgarmaydi; to'g'ri → DELIVERED (SmsDispatch va chat xabari)", async () => {
    const restore = setMode('live');
    cleanups.push(restore);
    const a = await createAndLogin('ADMIN');
    fakeEskiz();
    const c = await connect(a.accessToken);
    const l = await lead();
    const phone = (await prisma.clientPhone.findFirstOrThrow({ where: { clientId: l.client.id } }))
      .e164;
    const r = await sms.sendAutomated('FORM_LEAD', {
      refId: 'cb',
      clientId: l.client.id,
      phone,
      text: 'Salom',
    });
    const m = await waitStatus(r.messageId!, 'SENT');
    expect((m.payload as { sandbox?: boolean }).sandbox).toBeUndefined();
    const d = await prisma.smsDispatch.findFirstOrThrow({ where: { refId: 'cb' } });
    expect(d).toMatchObject({ status: 'SENT', eskizId: 'esk-1', messageId: m.id });

    const wrong = await api()
      .post(`/api/hooks/eskiz/${c.id}/notogri`)
      .type('form')
      .send({ message_id: 'esk-1', status: 'DELIVRD' });
    expect(wrong.status).toBe(404);
    expect(wrong.text).toBe('');
    await new Promise((res) => setTimeout(res, 200));
    expect((await prisma.smsDispatch.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
      'SENT',
    );
    expect(await prisma.webhookInbox.count({ where: { provider: 'eskiz' } })).toBe(0);

    const secret = (await loadSecrets(c.id)).callbackSecret!;
    const ok = await api()
      .post(`/api/hooks/eskiz/${c.id}/${secret}`)
      .type('form')
      .send({ message_id: 'esk-1', status: 'DELIVRD', status_date: new Date().toISOString() });
    expect(ok.status).toBe(200);
    await waitStatus(m.id, 'DELIVERED');
    await waitFor(
      async () =>
        (await prisma.smsDispatch.findUniqueOrThrow({ where: { id: d.id } })).status ===
        'DELIVERED',
    );
    // Takror — bitta inbox yozuvi
    await api()
      .post(`/api/hooks/eskiz/${c.id}/${secret}`)
      .type('form')
      .send({ message_id: 'esk-1', status: 'DELIVRD' });
    expect(await prisma.webhookInbox.count({ where: { provider: 'eskiz' } })).toBe(1);
  });

  it('UNDELIV → FAILED', async () => {
    const restore = setMode('live');
    cleanups.push(restore);
    const a = await createAndLogin('ADMIN');
    fakeEskiz();
    const c = await connect(a.accessToken);
    await sms.sendAutomated('TEST', { refId: 'u', phone: '+998901112233', text: 'a' });
    const secret = (await loadSecrets(c.id)).callbackSecret!;
    await api()
      .post(`/api/hooks/eskiz/${c.id}/${secret}`)
      .send({ message_id: 'esk-1', status: 'UNDELIV' });
    await waitFor(
      async () =>
        (await prisma.smsDispatch.findFirstOrThrow({ where: { refId: 'u' } })).status === 'FAILED',
    );
  });

  it("/sms/status: balans, oylik soni, shablonlar (1 soat kesh); /sms/stats sabablar bo'yicha", async () => {
    const a = await createAndLogin('ADMIN');
    const f = fakeEskiz({ balance: 25_000 });
    await connect(a.accessToken);
    await sms.sendAutomated('TEST', { refId: 's1', phone: '+998901112233', text: 'a' });
    await sms.sendAutomated('TEST', { refId: 's2', phone: '+79161234567', text: 'a' });
    const s1 = await api().get('/api/v1/integrations/sms/status').set(bearer(a.accessToken));
    expect(s1.status).toBe(200);
    expect(s1.body).toMatchObject({
      connected: true,
      balanceUzs: 25_000,
      sentThisMonth: 1,
      from: '4546',
      templates: [{ id: '7', text: 'Buyurtmangiz tayyor', status: 'moderated' }],
    });
    await api().get('/api/v1/integrations/sms/status').set(bearer(a.accessToken));
    expect(f.calls.filter((x) => x.url.endsWith('/api/user/templates'))).toHaveLength(1);
    const st = await api().get('/api/v1/integrations/sms/stats').set(bearer(a.accessToken));
    expect(st.status).toBe(200);
    expect(st.body).toMatchObject({ sent: 1, skipped: { INVALID_PHONE: 1 } });
    expect(st.body.byKind.TEST).toMatchObject({ sent: 1, skipped: 1 });
    const past = await api()
      .get('/api/v1/integrations/sms/stats?date=2020-01-01')
      .set(bearer(a.accessToken));
    expect(past.body).toMatchObject({ date: '2020-01-01', sent: 0 });
  });

  it('holat tekshiruvi sms.balance: kam → WARN, 0 → CRIT, olinmasa → WARN, yetarli → OK', async () => {
    const a = await createAndLogin('ADMIN');
    expect((await smsBalanceCheck()).status).toBe('OFF');
    let f = fakeEskiz({ balance: 10_000 });
    await connect(a.accessToken);
    expect(await smsBalanceCheck()).toMatchObject({ status: 'WARN', code: 'SMS_BALANCE_LOW' });
    f.restore();
    f = fakeEskiz({ balance: 0 });
    expect(await smsBalanceCheck()).toMatchObject({ status: 'CRIT' });
    f.restore();
    f = fakeEskiz({ balance: null });
    expect(await smsBalanceCheck()).toMatchObject({
      status: 'WARN',
      code: 'SMS_BALANCE_UNAVAILABLE',
    });
    f.restore();
    fakeEskiz({ balance: 500_000 });
    expect(await smsBalanceCheck()).toMatchObject({ status: 'OK' });
  });
});

describe('birlashtirish (9.24.2): SmsDispatch kunlik noyob kalit', () => {
  it('ikkala kartada shu kuni TG_NOT_FOUND_LINK SMS bo‘lsa ham birlashtirish yiqilmaydi', async () => {
    const p = await lead({ phones: ['+998901112201'] });
    const s = await lead({ phones: ['+998901112202'] });
    const day = today();
    const row = (clientId: string, kind: string, phone: string) => ({
      kind,
      clientId,
      phone,
      text: 't',
      status: 'SENT' as const,
      ...(kind === 'TG_NOT_FOUND_LINK' ? { dayKey: day } : {}),
    });
    await prisma.smsDispatch.createMany({
      data: [
        row(p.client.id, 'TG_NOT_FOUND_LINK', '+998901112201'),
        row(s.client.id, 'TG_NOT_FOUND_LINK', '+998901112202'),
        row(s.client.id, 'TEST', '+998901112202'),
      ],
    });
    await mergeClients(p.client.id, s.client.id, SYSTEM_ACTOR);
    expect(await prisma.smsDispatch.count({ where: { clientId: p.client.id } })).toBe(2);
    // Ikkinchisining shu kungi TG SMS'i tarix sifatida o'z joyida qoladi.
    expect(
      await prisma.smsDispatch.count({
        where: { clientId: s.client.id, kind: 'TG_NOT_FOUND_LINK' },
      }),
    ).toBe(1);
  });
});
