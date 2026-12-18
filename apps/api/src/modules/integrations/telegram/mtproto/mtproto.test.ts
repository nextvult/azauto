import { writeFile } from 'node:fs/promises';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv, sendAs, waitStatus } from '../../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../../test/helpers.js';
import {
  fakeHttp,
  setMode,
  startIntegrationTestWorkers,
} from '../../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../../lib/actor.js';
import { prisma } from '../../../../lib/prisma.js';
import { redis } from '../../../../lib/redis.js';
import { ensureChannelAccount } from '../../core/channelAccounts.js';
import { fakeResponse } from '../../core/http.js';
import { createIntegration, loadSecrets } from '../../core/integrations.service.js';
import {
  MtprotoError,
  setMtprotoFactory,
  type MtprotoClient,
  type TgMessageInfo,
  type TgSendInput,
  type TgUpdate,
  type TgUserInfo,
} from './client.js';
import { resendUnconfirmed, telegramAccountsHealth } from './index.js';
import { createTgRunner, type TgRunner } from './runner.js';
import { lockKey, randomIdOf, tgConfig } from './shared.js';

/**
 * 9-modul: Telegram akkauntlari, MTProto (9.5; 9.29 «Kanallar»). Haqiqiy Telegram'ga ulanish
 * yo'q: `setMtprotoFactory` soxta mijoz qo'yadi (bitta umumiy «dunyo» — foydalanuvchilar,
 * yuborilgan xabarlar, `random_id`lar).
 */

const ME: TgUserInfo = { id: '5550001', username: 'company_tg', firstName: 'Kompaniya' };
const PHONE = '+998901110000';
const API_HASH = '0123456789abcdef0123456789abcdef';

class World {
  users = new Map<string, TgUserInfo>();
  passwords = new Map<string, string>();
  delivered: Array<{ randomId: string; peerId: string; text: string; id: number }> = [];
  random = new Map<string, number>();
  clients = new Set<FakeClient>();
  history: TgMessageInfo[] = [];
  nextId = 100;
  sendDelayMs = 0;
  floodSeconds: number | null = null;
  loggedOut = 0;
  emit(u: TgUpdate) {
    for (const c of this.clients) for (const h of c.handlers) h(u);
  }
}

let world = new World();

class FakeClient implements MtprotoClient {
  handlers: Array<(u: TgUpdate) => void> = [];
  connected = false;
  constructor(
    private w: World,
    private session: string,
  ) {}
  connect() {
    this.connected = true;
    this.w.clients.add(this);
    return Promise.resolve();
  }
  disconnect() {
    this.connected = false;
    this.w.clients.delete(this);
    return Promise.resolve();
  }
  isConnected = () => this.connected;
  exportSession = () => this.session;
  sendCode(phone: string) {
    if (this.w.floodSeconds)
      return Promise.reject(new MtprotoError('FLOOD_WAIT', this.w.floodSeconds));
    if (phone.endsWith('0000000')) return Promise.reject(new MtprotoError('PHONE_NUMBER_INVALID'));
    this.session = `tmp:${phone}`;
    return Promise.resolve({ phoneCodeHash: `hash-${phone}` });
  }
  signIn(i: { phone: string; phoneCodeHash: string; code: string }) {
    if (i.code !== '12345' || i.phoneCodeHash !== `hash-${i.phone}`)
      return Promise.reject(new MtprotoError('PHONE_CODE_INVALID'));
    if (this.w.passwords.has(i.phone)) {
      this.session = `pwd:${i.phone}`;
      return Promise.resolve({ needPassword: true as const, hint: 'mushuk' });
    }
    this.session = `auth:${ME.id}`;
    return Promise.resolve({ user: ME });
  }
  checkPassword(password: string) {
    const phone = this.session.replace(/^pwd:/, '');
    if (this.w.passwords.get(phone) !== password)
      return Promise.reject(new MtprotoError('PASSWORD_HASH_INVALID'));
    this.session = `auth:${ME.id}`;
    return Promise.resolve({ user: ME });
  }
  getMe() {
    if (!this.session.startsWith('auth:'))
      return Promise.reject(new MtprotoError('AUTH_KEY_UNREGISTERED'));
    return Promise.resolve(ME);
  }
  logOut() {
    this.w.loggedOut++;
    return Promise.resolve();
  }
  resolvePhone(phone: string) {
    return Promise.resolve(this.w.users.get(phone.replace(/\D/g, '')) ?? null);
  }
  async sendMessage(i: TgSendInput) {
    const delay = this.w.sendDelayMs;
    this.w.sendDelayMs = 0;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    if (this.w.random.has(i.randomId)) throw new MtprotoError('RANDOM_ID_DUPLICATE');
    const id = ++this.w.nextId;
    this.w.random.set(i.randomId, id);
    this.w.delivered.push({
      randomId: i.randomId,
      peerId: i.peer.userId ?? '',
      text: i.text ?? '',
      id,
    });
    return { id };
  }
  getHistory() {
    return Promise.resolve(this.w.history);
  }
  async downloadMedia(_p: unknown, _id: number, toPath: string) {
    await writeFile(toPath, Buffer.from('rasm'));
    return { size: 4 };
  }
  listStickers() {
    return Promise.resolve([{ id: '11', accessHash: '22', fileReference: 'AQ', emoji: '👍' }]);
  }
  catchUp() {
    return Promise.resolve();
  }
  onUpdate(h: (u: TgUpdate) => void) {
    this.handlers.push(h);
  }
}

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
let runner: TgRunner | null = null;
const restores: Array<() => void | Promise<void>> = [];
beforeEach(async () => {
  await seedConv();
  world = new World();
  setMtprotoFactory((o) => Promise.resolve(new FakeClient(world, o.session)));
  restores.push(() => setMtprotoFactory(null));
});
afterEach(async () => {
  await runner?.stop();
  runner = null;
  while (restores.length) await restores.pop()!();
});

async function seedApiApp() {
  await createIntegration(
    {
      kind: 'TELEGRAM_API_APP',
      name: 'Telegram API',
      status: 'CONNECTED',
      secrets: { apiId: '12345', apiHash: API_HASH },
    },
    SYSTEM_ACTOR,
  );
}

/** Ulangan raqam (sessiya bilan) va 2-modul akkaunti. */
async function seedAccount() {
  await seedApiApp();
  const row = await createIntegration(
    {
      kind: 'TELEGRAM_ACCOUNT',
      name: PHONE,
      externalId: ME.id,
      status: 'CONNECTED',
      config: { phone: PHONE, segment: 'RETAIL', userId: ME.id },
      secrets: { session: `auth:${ME.id}` },
    },
    SYSTEM_ACTOR,
  );
  const acc = await ensureChannelAccount(
    {
      channel: 'TELEGRAM',
      name: PHONE,
      externalAccountId: ME.id,
      segment: 'RETAIL',
      integrationId: row.id,
    },
    SYSTEM_ACTOR,
  );
  return { row, acc };
}

async function startRunner() {
  runner = createTgRunner({ instanceId: 'test-runner' });
  await runner.tick();
  return runner;
}

/** Kiruvchi hodisalar asinxron yoziladi: avval `atLeast` ta inbox qatori, keyin hammasi ishlangan. */
const drained = async (atLeast = 0) => {
  if (atLeast) {
    await waitFor(
      async () =>
        (await prisma.webhookInbox.count({ where: { provider: 'tg-mtproto' } })) >= atLeast,
      8000,
    );
  }
  await waitFor(
    async () => (await prisma.webhookInbox.count({ where: { status: 'PENDING' } })) === 0,
    8000,
  );
};

let msgSeq = 500;
function inMsg(peerId: string, text: string, o: Partial<TgMessageInfo> = {}): TgMessageInfo {
  return {
    peerId,
    peerType: 'user',
    id: ++msgSeq,
    out: false,
    date: Math.floor(Date.now() / 1000),
    text,
    sender: {
      id: peerId,
      firstName: 'Ali',
      lastName: 'Valiyev',
      username: `ali${peerId}`,
      accessHash: '777',
    },
    ...o,
  };
}

async function clientOf(accountId: string, peerId: string) {
  const ident = await prisma.clientIdentity.findFirst({
    where: { channel: 'TELEGRAM', accountId, externalId: peerId },
  });
  return ident?.clientId ?? null;
}

describe('MTProto ulash oqimi (9.5.3)', () => {
  it('API ilovasi: ruxsat, validatsiya, maxfiy qiymat qaytmaydi', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const url = '/api/v1/integrations/telegram-api-app';
    expect((await api().put(url).send({ apiId: 1, apiHash: API_HASH })).status).toBe(401);
    expect(
      (await api().put(url).set(bearer(op.accessToken)).send({ apiId: 1, apiHash: API_HASH }))
        .status,
    ).toBe(403);
    expect(
      (await api().put(url).set(bearer(admin.accessToken)).send({ apiId: 1, apiHash: 'x' })).status,
    ).toBe(400);
    const r = await api()
      .put(url)
      .set(bearer(admin.accessToken))
      .send({ apiId: 12345, apiHash: API_HASH });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain(API_HASH);
    expect(r.body.secrets.apiHash.isSet).toBe(true);
    // Ikkinchi marta — o'sha qator yangilanadi.
    const r2 = await api()
      .put(url)
      .set(bearer(admin.accessToken))
      .send({ apiId: 54321, apiHash: API_HASH });
    expect(r2.body.id).toBe(r.body.id);
    expect((await loadSecrets(r.body.id as string)).apiId).toBe('54321');
  });

  it('kod → 2 bosqichli parol → CONNECTED, ChannelAccount; xato kodlar; parol saqlanmaydi', async () => {
    await seedApiApp();
    world.passwords.set(PHONE, 'sir-parol');
    const admin = await createAndLogin('ADMIN');
    const base = '/api/v1/integrations/telegram-accounts';
    const bad = await api()
      .post(base)
      .set(bearer(admin.accessToken))
      .send({ phone: '+998900000000', segment: 'RETAIL' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('TG_PHONE_INVALID');

    const s = await api()
      .post(base)
      .set(bearer(admin.accessToken))
      .send({ phone: '90 111 00 00', segment: 'WHOLESALE' });
    expect(s.status).toBe(201);
    const id = s.body.integration.id as string;
    expect(s.body.integration.status).toBe('CONNECTING');

    const wrong = await api()
      .post(`${base}/${id}/code`)
      .set(bearer(admin.accessToken))
      .send({ code: '11111' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('TG_CODE_INVALID');

    const code = await api()
      .post(`${base}/${id}/code`)
      .set(bearer(admin.accessToken))
      .send({ code: '12345' });
    expect(code.status).toBe(200);
    expect(code.body).toEqual({ needPassword: true, hint: 'mushuk' });

    const badPwd = await api()
      .post(`${base}/${id}/password`)
      .set(bearer(admin.accessToken))
      .send({ password: 'xato' });
    expect(badPwd.status).toBe(400);
    expect(badPwd.body.error.code).toBe('TG_PASSWORD_INVALID');

    const ok = await api()
      .post(`${base}/${id}/password`)
      .set(bearer(admin.accessToken))
      .send({ password: 'sir-parol' });
    expect(ok.status).toBe(200);
    expect(ok.body.integration).toMatchObject({ status: 'CONNECTED', externalId: ME.id });
    expect(ok.body.integration.secrets.session.isSet).toBe(true);
    expect(JSON.stringify(ok.body)).not.toContain('auth:');
    const row = await prisma.integration.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(row)).not.toContain('sir-parol');
    const audits = await prisma.auditLog.findMany({ where: { entityId: id } });
    expect(JSON.stringify(audits)).not.toContain('sir-parol');
    expect(JSON.stringify(audits)).not.toContain(`auth:${ME.id}`);
    const acc = await prisma.channelAccount.findFirstOrThrow({
      where: { channel: 'TELEGRAM', integrationId: id },
    });
    expect(acc.externalAccountId).toBe(ME.id);
    const ls = await prisma.leadSource.findUniqueOrThrow({ where: { id: acc.leadSourceId! } });
    expect(ls.segment).toBe('WHOLESALE');
    // Vaqtinchalik sessiya o'chirildi.
    expect(await redis.exists(`tgauth:${id}`)).toBe(0);
  });

  it("FLOOD_WAIT → 429 TG_FLOOD_WAIT + Retry-After; API ilovasi yo'q → 409; operator → 403", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const base = '/api/v1/integrations/telegram-accounts';
    const none = await api()
      .post(base)
      .set(bearer(admin.accessToken))
      .send({ phone: PHONE, segment: 'RETAIL' });
    expect(none.status).toBe(409);
    await seedApiApp();
    expect(
      (await api().post(base).set(bearer(op.accessToken)).send({ phone: PHONE, segment: 'RETAIL' }))
        .status,
    ).toBe(403);
    world.floodSeconds = 42;
    const r = await api()
      .post(base)
      .set(bearer(admin.accessToken))
      .send({ phone: PHONE, segment: 'RETAIL' });
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('TG_FLOOD_WAIT');
    expect(r.headers['retry-after']).toBe('42');
  });

  it("sandbox'da Telegram'ga ulanish yo'q (mijoz yaratilmaydi)", async () => {
    await seedApiApp();
    setMtprotoFactory(() => Promise.reject(new Error('chaqirilmasligi kerak')), {
      forceLive: false,
    });
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/integrations/telegram-accounts')
      .set(bearer(admin.accessToken))
      .send({ phone: PHONE, segment: 'RETAIL' });
    expect(r.status).toBe(400);
    expect(r.body.error.details.reason).toBe('BLOCKED');
  });

  it("uzish: logOut, yumshoq o'chirish, akkaunt o'chadi", async () => {
    const { row } = await seedAccount();
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .delete(`/api/v1/integrations/telegram-accounts/${row.id}`)
      .set(bearer(admin.accessToken));
    expect(r.status).toBe(204);
    expect(world.loggedOut).toBe(1);
    const after = await prisma.integration.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.deletedAt).not.toBeNull();
    expect(after.secretsEnc).toBeNull();
    const acc = await prisma.channelAccount.findFirstOrThrow({ where: { integrationId: row.id } });
    expect(acc.isActive).toBe(false);
  });
});

describe('tg-worker va kiruvchi (9.5.2, 9.5.4)', () => {
  it('lock: raqam bitta jarayonda; ikkinchi nusxa ochmaydi', async () => {
    const { row } = await seedAccount();
    await startRunner();
    expect(runner!.sessions()).toEqual([row.id]);
    expect(await redis.get(lockKey(row.id))).toBe('test-runner');
    const other = createTgRunner({ instanceId: 'other' });
    await other.tick();
    expect(other.sessions()).toEqual([]);
    await other.stop();
    // Uzilgan (o'chirilgan) raqam keyingi tikda yopiladi va lock bo'shaydi.
    await prisma.integration.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
    await runner!.tick();
    expect(runner!.sessions()).toEqual([]);
    expect(await redis.exists(lockKey(row.id))).toBe(0);
  });

  it("kiruvchi xabar → mijoz; telefondan yozilgan → echo; tahrir, o'chirish, o'qildi; guruh/bot tashlanadi", async () => {
    const { acc } = await seedAccount();
    await startRunner();
    const first = inMsg('9001', 'Salom, kolodka bormi?');
    world.emit({ kind: 'message', message: first });
    world.emit({ kind: 'message', message: first }); // takror
    world.emit({ kind: 'message', message: inMsg('-100', 'guruh', { peerType: 'chat' }) });
    world.emit({
      kind: 'message',
      message: inMsg('9002', '/start', { sender: { id: '9002', isBot: true } }),
    });
    await drained(1);
    const clientId = await clientOf(acc.id, '9001');
    expect(clientId).not.toBeNull();
    expect(await prisma.clientIdentity.count({ where: { channel: 'TELEGRAM' } })).toBe(1);
    const msgs = () =>
      prisma.message.findMany({ where: { clientId: clientId! }, orderBy: { createdAt: 'asc' } });
    const inbound = (await msgs()).filter((m) => m.direction === 'IN');
    expect(inbound).toHaveLength(1);
    expect(inbound[0]!.text).toBe('Salom, kolodka bormi?');
    const ref = await prisma.messageExternalRef.findFirstOrThrow({
      where: { messageId: inbound[0]!.id },
    });
    expect(ref.externalId).toBe(`9001:${first.id}`);

    // Xodim telefondagi Telegram'dan yozdi (CRM yubormagan).
    world.emit({
      kind: 'message',
      message: inMsg('9001', 'Bor, keling', { out: true, sender: ME }),
    });
    world.emit({
      kind: 'edited',
      message: { ...first, text: 'Salom, kolodka bormi? (tahrir)', editDate: first.date + 5 },
    });
    world.emit({ kind: 'deleted', peerId: null, ids: [first.id] });
    await drained(4);
    const all = await msgs();
    const echo = all.find((m) => m.text === 'Bor, keling');
    expect(echo).toMatchObject({ direction: 'OUT', authorType: 'EXTERNAL' });
    const edited = all.find((m) => m.id === inbound[0]!.id)!;
    expect(JSON.stringify(edited)).toContain('(tahrir)');
    expect(edited.clientDeletedAt).not.toBeNull();
  });

  it("simulyator inbound-message:TELEGRAM inbox orqali o'tadi", async () => {
    const { acc } = await seedAccount();
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/dev/simulate/inbound-message')
      .set(bearer(admin.accessToken))
      .send({ channel: 'TELEGRAM', accountId: acc.id, externalUserId: '9100', text: 'Sinov' });
    expect(r.status).toBe(200);
    expect(r.body.inboxIds).toHaveLength(1);
    await drained();
    expect(await clientOf(acc.id, '9100')).not.toBeNull();
  });
});

describe('MTProto chiquvchi (9.5.5, 9.5.6)', () => {
  async function liveWithClient() {
    restores.push(setMode('live'));
    const { row, acc } = await seedAccount();
    await startRunner();
    world.emit({ kind: 'message', message: inMsg('9001', 'Salom') });
    await drained(1);
    const clientId = (await clientOf(acc.id, '9001'))!;
    const ident = await prisma.clientIdentity.findFirstOrThrow({
      where: { channel: 'TELEGRAM', externalId: '9001' },
    });
    return { row, acc, clientId, ident };
  }

  it("profil bo'yicha yuborish: random_id messageId dan, tashqi ID {peer}:{id}", async () => {
    const { acc, clientId, ident } = await liveWithClient();
    const admin = await createAndLogin('ADMIN');
    const sent = await sendAs(admin.accessToken, clientId, {
      text: 'Javob',
      target: { channel: 'TELEGRAM', accountId: acc.id, identityId: ident.id },
    });
    expect(sent.status).toBe(201);
    const id = sent.body.messages[0].id as string;
    const m = await waitStatus(id, ['SENT', 'FAILED']);
    expect(m.status).toBe('SENT');
    expect(world.delivered).toHaveLength(1);
    expect(world.delivered[0]).toMatchObject({
      peerId: '9001',
      text: 'Javob',
      randomId: randomIdOf(id, 0),
    });
    const ref = await prisma.messageExternalRef.findFirstOrThrow({ where: { messageId: id } });
    expect(ref.externalId).toBe(`9001:${world.delivered[0]!.id}`);
    // CRM yuborgan xabarning aks-sadosi ikkinchi xabar yaratmaydi.
    world.emit({
      kind: 'message',
      message: inMsg('9001', 'Javob', { id: world.delivered[0]!.id, out: true, sender: ME }),
    });
    await drained(2);
    expect(await prisma.message.count({ where: { clientId, text: 'Javob' } })).toBe(1);
    // Mijoz o'qidi (readOutbox) → READ.
    world.emit({ kind: 'readOutbox', peerId: '9001', maxId: world.delivered[0]!.id });
    await drained(3);
    expect((await waitStatus(id, 'READ')).status).toBe('READ');
  });

  it("timeout'dan keyin qayta yuborilgan xabar mijozga bitta marta yetadi (random_id)", async () => {
    const { acc, clientId, ident } = await liveWithClient();
    const prev = tgConfig.sendTimeoutMs;
    tgConfig.sendTimeoutMs = 300;
    restores.push(() => {
      tgConfig.sendTimeoutMs = prev;
    });
    world.sendDelayMs = 900;
    const admin = await createAndLogin('ADMIN');
    const sent = await sendAs(admin.accessToken, clientId, {
      text: 'Narxi 120 000',
      target: { channel: 'TELEGRAM', accountId: acc.id, identityId: ident.id },
    });
    const id = sent.body.messages[0].id as string;
    const m = await waitStatus(id, ['SENT', 'FAILED']);
    expect(m).toMatchObject({ status: 'FAILED', failReason: 'UNCONFIRMED' });
    // Telegram baribir qabul qildi (javob kech keldi).
    await waitFor(async () => world.delivered.length === 1, 5000);
    // Har daqiqalik ish: 1–20 daqiqa oldingi tasdiqlanmagan xabar shu random_id bilan qayta.
    const r = await resendUnconfirmed(new Date(Date.now() + 90_000));
    expect(r.requeued).toBe(1);
    const again = await waitStatus(id, 'SENT');
    expect(again.status).toBe('SENT');
    expect(world.delivered).toHaveLength(1);
    const ref = await prisma.messageExternalRef.findFirstOrThrow({ where: { messageId: id } });
    expect(ref.externalId).toBe(`9001:${world.delivered[0]!.id}`);
  });

  it("raqam bo'yicha birinchi yozish: resolvePhone → yuboriladi, profil mijozga bog'lanadi", async () => {
    restores.push(setMode('live'));
    const { acc } = await seedAccount();
    await startRunner();
    world.users.set('998901234567', { id: '9200', firstName: 'Vali', accessHash: '55' });
    const c = await prisma.client.create({
      data: {
        name: 'Vali',
        segment: 'RETAIL',
        phones: {
          create: {
            segment: 'RETAIL',
            raw: '+998901234567',
            e164: '+998901234567',
            key: '901234567',
            isPrimary: true,
          },
        },
      },
    });
    const admin = await createAndLogin('ADMIN');
    const sent = await sendAs(admin.accessToken, c.id, {
      text: 'Assalomu alaykum',
      target: { channel: 'TELEGRAM', accountId: acc.id, address: '+998901234567' },
    });
    expect(sent.status).toBe(201);
    const m = await waitStatus(sent.body.messages[0].id as string, ['SENT', 'FAILED']);
    expect(m.status).toBe('SENT');
    expect(world.delivered[0]).toMatchObject({ peerId: '9200' });
    const ident = await prisma.clientIdentity.findFirst({
      where: { channel: 'TELEGRAM', accountId: acc.id, externalId: '9200' },
    });
    expect(ident?.clientId).toBe(c.id);
  });

  it("Telegram'da yo'q raqam → TG_NOT_FOUND, SMS havola bilan; o'sha kuni ikkinchi SMS yo'q", async () => {
    restores.push(setMode('live'));
    const { acc } = await seedAccount();
    await startRunner();
    // Handoff havolasi uchun Telegram Business ulanishi (9.4.5) va Eskiz (9.9).
    const bot = await createIntegration(
      {
        kind: 'TELEGRAM_BOT',
        name: '@crm_bot',
        externalId: '123456789',
        status: 'CONNECTED',
        config: { username: 'crm_bot', botId: '123456789' },
        secrets: {
          botToken: '123456789:AAEhBOweik6ad9r_QXMENQGJbacd5aXYZ12',
          webhookSecret: 's'.repeat(64),
        },
      },
      SYSTEM_ACTOR,
    );
    await prisma.telegramBusinessConnection.create({
      data: {
        connectionId: 'bc-1',
        integrationId: bot.id,
        tgUserId: '777',
        username: 'company_acc',
        displayName: 'Kompaniya',
        isEnabled: true,
        canReply: true,
        connectedAt: new Date(),
      },
    });
    await ensureChannelAccount(
      {
        channel: 'TELEGRAM_BUSINESS',
        name: '@company_acc',
        externalAccountId: 'bc-1',
        segment: 'RETAIL',
        integrationId: bot.id,
        linkColumn: false,
      },
      SYSTEM_ACTOR,
    );
    const eskiz = await createIntegration(
      {
        kind: 'SMS_ESKIZ',
        name: 'SMS (4546)',
        externalId: 'crm@example.com',
        status: 'CONNECTED',
        config: { from: '4546' },
        secrets: {
          email: 'crm@example.com',
          password: 'p',
          token: 'tok',
          callbackSecret: 'c'.repeat(32),
        },
      },
      SYSTEM_ACTOR,
    );
    await prisma.channelAccount.create({
      data: {
        channel: 'SMS',
        name: 'SMS',
        externalAccountId: `eskiz:${eskiz.id}`,
        isDefault: true,
        isActive: true,
        integrationId: eskiz.id,
        config: { integrationId: eskiz.id },
      },
    });
    let smsSends = 0;
    const f = fakeHttp((req) => {
      if (req.url.endsWith('/api/message/sms/send')) {
        smsSends++;
        return fakeResponse(200, { id: `esk-${smsSends}`, status: 'waiting' });
      }
      return null;
    });
    restores.push(f.restore);
    const c = await prisma.client.create({
      data: {
        name: "TG yo'q",
        segment: 'RETAIL',
        phones: {
          create: {
            segment: 'RETAIL',
            raw: '+998907654321',
            e164: '+998907654321',
            key: '907654321',
            isPrimary: true,
          },
        },
      },
    });
    const admin = await createAndLogin('ADMIN');
    for (const text of ['Birinchi', 'Ikkinchi']) {
      const sent = await sendAs(admin.accessToken, c.id, {
        text,
        target: { channel: 'TELEGRAM', accountId: acc.id, address: '+998907654321' },
      });
      const m = await waitStatus(sent.body.messages[0].id as string, ['SENT', 'FAILED']);
      expect(m).toMatchObject({ status: 'FAILED', failReason: 'RECIPIENT_NOT_FOUND' });
      expect(m.failDetail).toBe('TG_NOT_FOUND');
    }
    await waitFor(
      async () =>
        (await prisma.smsDispatch.count({
          where: { kind: 'TG_NOT_FOUND_LINK', clientId: c.id },
        })) >= 2,
      8000,
    );
    const rows = await prisma.smsDispatch.findMany({
      where: { kind: 'TG_NOT_FOUND_LINK', clientId: c.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.filter((r) => r.status !== 'SKIPPED')).toHaveLength(1);
    expect(rows.find((r) => r.status === 'SKIPPED')?.skipReason).toBe('ALREADY_SENT');
    expect(rows[0]!.text).toContain('https://t.me/company_acc');
    expect(world.delivered).toHaveLength(0);
  });

  it("tg-worker ishlamasa → qayta uriniladi (so'rov ketmagan); LOGGED_OUT → CHANNEL_DISCONNECTED", async () => {
    const { acc, clientId, ident, row } = await liveWithClient();
    await runner!.stop();
    runner = null;
    const { telegramAccountAdapter } = await import('./adapter.js');
    const { loadAccount } = await import('../../../conversations/channels.js');
    const account = (await loadAccount(acc.id))!;
    const req = {
      messageId: '00000000-0000-4000-8000-0000000000aa',
      account,
      to: {
        identity: {
          id: ident.id,
          channel: 'TELEGRAM' as const,
          accountId: acc.id,
          externalId: '9001',
          username: null,
          displayName: null,
          avatarUrl: null,
        },
      },
      type: 'TEXT' as const,
      text: 'x',
      humanAgent: false,
      authorType: 'USER' as const,
    };
    expect(await telegramAccountAdapter.send(req)).toMatchObject({
      ok: false,
      reason: 'NETWORK_ERROR',
      retryable: true,
      detail: 'TG_WORKER_OFFLINE',
    });
    await prisma.integration.update({ where: { id: row.id }, data: { status: 'LOGGED_OUT' } });
    const { invalidateIntegration } = await import('../../core/integrations.service.js');
    await invalidateIntegration(row.id);
    expect(await telegramAccountAdapter.send(req)).toMatchObject({
      ok: false,
      reason: 'CHANNEL_DISCONNECTED',
      detail: 'TG_ACCOUNT_LOGGED_OUT',
    });
    expect(clientId).toBeTruthy();
  });
});

describe('MTProto holati (9.5.7, channels.telegram)', () => {
  it("ulangan → OK; 5 daqiqa aloqa yo'q → WARN; 15 daqiqa → CRIT; LOGGED_OUT → CRIT", async () => {
    const { row } = await seedAccount();
    await startRunner();
    const now = new Date();
    expect(await telegramAccountsHealth(now)).toEqual([
      { subject: PHONE, status: 'OK', code: 'OK' },
    ]);
    const later = (min: number) => new Date(now.getTime() + min * 60_000);
    expect(await telegramAccountsHealth(later(5))).toMatchObject([
      { status: 'WARN', code: 'TG_DISCONNECTED' },
    ]);
    expect(await telegramAccountsHealth(later(15))).toMatchObject([
      { status: 'CRIT', code: 'TG_DISCONNECTED' },
    ]);
    await prisma.integration.update({ where: { id: row.id }, data: { status: 'LOGGED_OUT' } });
    expect(await telegramAccountsHealth(now)).toMatchObject([
      { status: 'CRIT', code: 'TG_ACCOUNT_LOGGED_OUT' },
    ]);
  });

  it("sessiya bekor qilingan (AUTH_KEY_UNREGISTERED) → LOGGED_OUT, lock bo'shaydi", async () => {
    const { row } = await seedAccount();
    await prisma.integration.update({ where: { id: row.id }, data: { secretsEnc: null } });
    await startRunner();
    expect(runner!.sessions()).toEqual([]);
    const after = await prisma.integration.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.status).toBe('LOGGED_OUT');
    expect(after.lastErrorCode).toBe('TG_ACCOUNT_LOGGED_OUT');
    expect(await redis.exists(lockKey(row.id))).toBe(0);
  });
});
