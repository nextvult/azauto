import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv, sendAs, waitStatus } from '../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { env } from '../../../config/env.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { prisma } from '../../../lib/prisma.js';
import { registerSmsService, type SmsService } from '../../../lib/sms.js';
import { loadAccount, type ChannelAccountView } from '../../conversations/channels.js';
import { updateSettings } from '../../settings/settings.service.js';
import { fakeResponse, HttpError } from '../core/http.js';
import { createIntegration } from '../core/integrations.service.js';
import { pausedFor } from '../core/rateLimit.js';
import { telegramBusinessAdapter, TG_DOWNLOAD_LIMIT, type TgUpdate } from './business.js';

export const TOKEN = '123456789:AAEhBOweik6ad9r_QXMENQGJbacd5aXYZ12';
export const SECRET = 'a'.repeat(64);
const OWNER = 777;
const CONN = 'bc-conn-1';

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
beforeEach(seedConv);

const restores: Array<() => void> = [];
afterEach(() => {
  while (restores.length) restores.pop()!();
});

let updateSeq = 1000;
let msgSeq = 1;

async function seedBot() {
  return createIntegration(
    {
      kind: 'TELEGRAM_BOT',
      name: '@crm_bot',
      externalId: '123456789',
      status: 'CONNECTED',
      config: { username: 'crm_bot', botId: '123456789' },
      secrets: { botToken: TOKEN, webhookSecret: SECRET },
    },
    SYSTEM_ACTOR,
  );
}

const hook = (id: string, body: unknown, secret: string | null = SECRET) => {
  const r = api().post(`/api/hooks/telegram/${id}`);
  if (secret !== null) r.set('x-telegram-bot-api-secret-token', secret);
  return r.send(body as object);
};

const drained = () =>
  waitFor(
    async () => (await prisma.webhookInbox.count({ where: { status: 'PENDING' } })) === 0,
    8000,
  );

function connUpdate(o: { canReply?: boolean; enabled?: boolean } = {}): TgUpdate {
  return {
    update_id: ++updateSeq,
    business_connection: {
      id: CONN,
      user: { id: OWNER, first_name: 'Kompaniya', username: 'company_acc' },
      user_chat_id: OWNER,
      date: Math.floor(Date.now() / 1000),
      rights: { can_reply: o.canReply ?? true },
      is_enabled: o.enabled ?? true,
    },
  };
}

function bizMsg(chatId: number, text: string, o: { fromId?: number; messageId?: number } = {}) {
  const messageId = o.messageId ?? ++msgSeq;
  const u: TgUpdate = {
    update_id: ++updateSeq,
    business_message: {
      business_connection_id: CONN,
      message_id: messageId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: chatId, type: 'private', first_name: 'Ali', username: `ali${chatId}` },
      from: { id: o.fromId ?? chatId, first_name: 'Ali' },
      text,
    },
  };
  return { u, messageId };
}

async function connected() {
  const bot = await seedBot();
  await hook(bot.id, connUpdate()).expect(200);
  await drained();
  const acc = await prisma.channelAccount.findFirstOrThrow({
    where: { channel: 'TELEGRAM_BUSINESS', externalAccountId: CONN },
  });
  return { bot, acc };
}

const messagesOfChat = async (accountId: string, chatId: number) => {
  const ident = await prisma.clientIdentity.findFirst({
    where: { channel: 'TELEGRAM_BUSINESS', accountId, externalId: String(chatId) },
  });
  if (!ident) return [];
  return prisma.message.findMany({
    where: { clientId: ident.clientId },
    orderBy: { createdAt: 'asc' },
  });
};

describe('Telegram webhook (9.2.3, 9.4)', () => {
  it("noma'lum yoki o'chirilgan ulanish → 404 tanasiz", async () => {
    const r = await hook('00000000-0000-4000-8000-000000000000', { update_id: 1 });
    expect(r.status).toBe(404);
    expect(r.text).toBe('');
    const bot = await seedBot();
    await prisma.integration.update({ where: { id: bot.id }, data: { deletedAt: new Date() } });
    const { invalidateIntegration } = await import('../core/integrations.service.js');
    await invalidateIntegration(bot.id);
    expect((await hook(bot.id, { update_id: 2 })).status).toBe(404);
  });

  it("UUID bo'lmagan `:id` (36 ta `-`) → 404, 500 emas (ochiq yo'l)", async () => {
    const r = await hook('-'.repeat(36), { update_id: 1 });
    expect(r.status).toBe(404);
  });

  it("noto'g'ri yoki yo'q maxfiy sarlavha → 401, bazaga yozilmaydi", async () => {
    const bot = await seedBot();
    const { u } = bizMsg(1001, 'salom');
    expect((await hook(bot.id, u, 'b'.repeat(64))).status).toBe(401);
    expect((await hook(bot.id, u, null)).status).toBe(401);
    expect(await prisma.webhookInbox.count()).toBe(0);
    expect((await hook(bot.id, u)).status).toBe(200);
    expect(await prisma.webhookInbox.count()).toBe(1);
  });

  it('takroriy update_id → bitta xabar', async () => {
    const { bot, acc } = await connected();
    const { u } = bizMsg(1002, 'Salom, kolodka bormi?');
    await hook(bot.id, u).expect(200);
    await hook(bot.id, u).expect(200);
    await drained();
    expect(await prisma.webhookInbox.count({ where: { provider: 'telegram' } })).toBe(2); // conn + msg
    const msgs = await messagesOfChat(acc.id, 1002);
    expect(msgs.filter((m) => m.direction === 'IN')).toHaveLength(1);
  });
});

describe('Telegram Business kiruvchi (9.4.3–9.4.4)', () => {
  it("ulanish → akkaunt (RETAIL), mijoz xabari → chat, echo «Telefon», tahrir va o'chirish", async () => {
    const { bot, acc } = await connected();
    const conn = await prisma.telegramBusinessConnection.findUniqueOrThrow({
      where: { connectionId: CONN },
    });
    expect(conn).toMatchObject({ tgUserId: String(OWNER), canReply: true, isEnabled: true });
    const view = (await loadAccount(acc.id))!;
    expect(view.segment).toBe('RETAIL');
    expect(view.config).toMatchObject({ integrationId: bot.id, tgUserId: String(OWNER) });

    const first = bizMsg(1003, 'Salom');
    await hook(bot.id, first.u).expect(200);
    const echo = bizMsg(1003, 'Ha, bor', { fromId: OWNER });
    await hook(bot.id, echo.u).expect(200);
    await drained();
    let msgs = await messagesOfChat(acc.id, 1003);
    expect(msgs.map((m) => [m.direction, m.authorType, m.text])).toEqual([
      ['IN', 'CLIENT', 'Salom'],
      ['OUT', 'EXTERNAL', 'Ha, bor'],
    ]);
    expect(msgs[0]!.channel).toBe('TELEGRAM_BUSINESS');

    await hook(bot.id, {
      update_id: ++updateSeq,
      edited_business_message: {
        ...first.u.business_message!,
        text: 'Salom!!',
        edit_date: Math.floor(Date.now() / 1000),
      },
    }).expect(200);
    await hook(bot.id, {
      update_id: ++updateSeq,
      deleted_business_messages: {
        business_connection_id: CONN,
        chat: { id: 1003, type: 'private' },
        message_ids: [first.messageId],
      },
    }).expect(200);
    await drained();
    msgs = await messagesOfChat(acc.id, 1003);
    expect(msgs[0]).toMatchObject({ text: 'Salom!!', originalText: 'Salom' });
    expect(msgs[0]!.editedAt).not.toBeNull();
    expect(msgs[0]!.clientDeletedAt).not.toBeNull();
  });

  it('optom akkaunti → mijoz WHOLESALE segmentida', async () => {
    const { bot, acc } = await connected();
    const ws = await prisma.leadSource.findFirstOrThrow({
      where: { segment: 'WHOLESALE', deletedAt: null },
    });
    await prisma.channelAccount.update({ where: { id: acc.id }, data: { leadSourceId: ws.id } });
    await hook(bot.id, bizMsg(1004, 'Optom narx?').u).expect(200);
    await drained();
    const ident = await prisma.clientIdentity.findFirstOrThrow({
      where: { accountId: acc.id, externalId: '1004' },
      include: { client: true },
    });
    expect(ident.client.segment).toBe('WHOLESALE');
  });

  it("bot o'ziga yozgan bog'lanmagan odam → mijoz yaratilmaydi", async () => {
    const bot = await seedBot();
    const f = fakeHttp(() => fakeResponse(200, { ok: true, result: { message_id: 1 } }));
    restores.push(f.restore);
    const before = await prisma.client.count();
    await hook(bot.id, {
      update_id: ++updateSeq,
      message: {
        message_id: 5,
        date: Math.floor(Date.now() / 1000),
        chat: { id: 4242, type: 'private', first_name: 'Begona' },
        from: { id: 4242, first_name: 'Begona' },
        text: 'salom',
      },
    }).expect(200);
    await drained();
    expect(await prisma.client.count()).toBe(before);
    const sent = f.calls.map((c) => JSON.parse(c.body as string) as { text: string });
    expect(sent.at(-1)?.text).toContain('faqat kompaniya xodimlari uchun');
  });
});

describe('Handoff (9.4.5)', () => {
  async function clientWithHandoff(token: string) {
    const c = await prisma.client.create({
      data: { name: 'Handoff Mijoz', segment: 'RETAIL' },
    });
    const r = await api()
      .post(`/api/v1/clients/${c.id}/telegram-handoff`)
      .set(bearer(token))
      .send({});
    expect(r.status).toBe(201);
    return { client: c, link: r.body as { code: string; url: string; expiresAt: string } };
  }

  it("kod bilan kelgan yangi profil shu mijozga bog'lanadi va tarixga yoziladi", async () => {
    const { bot, acc } = await connected();
    const admin = await createAndLogin('ADMIN');
    const { client, link } = await clientWithHandoff(admin.accessToken);
    expect(link.url).toMatch(/^https:\/\/t\.me\/company_acc\?text=/);
    expect(decodeURIComponent(link.url)).toContain(link.code);
    // Boshqa faol havola ham bor — demak faqat kod bo'yicha.
    await clientWithHandoff(admin.accessToken);
    await hook(bot.id, bizMsg(1005, `Assalomu alaykum! Kod: ${link.code}`).u).expect(200);
    await drained();
    const ident = await prisma.clientIdentity.findFirstOrThrow({
      where: { accountId: acc.id, externalId: '1005' },
    });
    expect(ident.clientId).toBe(client.id);
    const ev = await prisma.clientEvent.findFirst({
      where: { clientId: client.id, type: 'identity.linked_by_handoff' },
    });
    expect(ev).not.toBeNull();
    const h = await prisma.telegramHandoff.findFirstOrThrow({ where: { code: link.code } });
    expect(h.usedAt).not.toBeNull();
  });

  it("kodsiz: yagona faol havola bog'laydi; muddati o'tgani bog'lamaydi", async () => {
    const { bot, acc } = await connected();
    const admin = await createAndLogin('ADMIN');
    const { client } = await clientWithHandoff(admin.accessToken);
    await hook(bot.id, bizMsg(1006, 'Salom').u).expect(200);
    await drained();
    const a = await prisma.clientIdentity.findFirstOrThrow({
      where: { accountId: acc.id, externalId: '1006' },
    });
    expect(a.clientId).toBe(client.id);

    const second = await clientWithHandoff(admin.accessToken);
    await prisma.telegramHandoff.updateMany({
      where: { code: second.link.code },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await hook(bot.id, bizMsg(1007, `Kod: ${second.link.code}`).u).expect(200);
    await drained();
    const b = await prisma.clientIdentity.findFirstOrThrow({
      where: { accountId: acc.id, externalId: '1007' },
    });
    expect(b.clientId).not.toBe(second.client.id);
  });

  it('SMS qoralamasi havola bilan; 401/400', async () => {
    await connected();
    const admin = await createAndLogin('ADMIN');
    const c = await prisma.client.create({ data: { name: 'X', segment: 'RETAIL' } });
    const r = await api()
      .get(`/api/v1/clients/${c.id}/telegram-link-sms-draft`)
      .set(bearer(admin.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.text).toContain(r.body.url);
    expect((await api().get(`/api/v1/clients/${c.id}/telegram-link-sms-draft`)).status).toBe(401);
    expect((await api().post(`/api/v1/clients/${c.id}/telegram-handoff`).send({})).status).toBe(
      401,
    );
    expect(
      (
        await api()
          .post('/api/v1/clients/xyz/telegram-handoff')
          .set(bearer(admin.accessToken))
          .send({})
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .post(`/api/v1/clients/${c.id}/telegram-handoff`)
          .set(bearer(admin.accessToken))
          .send({ foo: 1 })
      ).status,
    ).toBe(400);
    // Operator optom mijozini ko'rmaydi.
    const op = await createAndLogin('OPERATOR');
    const w = await prisma.client.create({ data: { name: 'W', segment: 'WHOLESALE' } });
    expect(
      (
        await api()
          .post(`/api/v1/clients/${w.id}/telegram-handoff`)
          .set(bearer(op.accessToken))
          .send({})
      ).status,
    ).toBe(404);
  });

  it('message.failed RECIPIENT_NOT_FOUND (TELEGRAM) → SMS havola bilan va izoh', async () => {
    await connected();
    const calls: Array<{ kind: string; text: string; phone?: string }> = [];
    const fake: SmsService = {
      sandboxSafe: true,
      isConnected: () => Promise.resolve(true),
      sendAutomated: (kind, input) => {
        calls.push({ kind, text: input.text, ...(input.phone ? { phone: input.phone } : {}) });
        return Promise.resolve({ status: 'QUEUED' });
      },
    };
    registerSmsService(fake);
    restores.push(() => registerSmsService(null));
    const c = await prisma.client.create({
      data: {
        name: "TG yo'q",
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
    await domainEvents.emit('message.failed', {
      messageId: '00000000-0000-4000-8000-000000000001',
      clientId: c.id,
      authorType: 'USER',
      channel: 'TELEGRAM',
      accountId: null,
      reason: 'RECIPIENT_NOT_FOUND',
    });
    await waitFor(
      async () => (await prisma.message.count({ where: { clientId: c.id, type: 'EVENT' } })) > 0,
      8000,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ kind: 'TG_NOT_FOUND_LINK', phone: '+998901234567' });
    expect(calls[0]!.text).toContain('https://t.me/company_acc');
    // Standart matn sozlamada (kodda emas).
    expect(calls[0]!.text).toContain("Telegram'da yozishing");

    // Admin matnni bo'shatsa — avtomatik SMS yo'q.
    await updateSettings(
      [
        {
          key: 'sms.templates',
          value: {
            formDay: '',
            formNight: '',
            tgNotFound: '',
            orderDelivered: '',
            padReminder: '',
          },
          scope: 'GLOBAL',
        },
      ],
      { actorId: null },
    );
    await domainEvents.emit('message.failed', {
      messageId: '00000000-0000-4000-8000-000000000002',
      clientId: c.id,
      authorType: 'USER',
      channel: 'TELEGRAM',
      accountId: null,
      reason: 'RECIPIENT_NOT_FOUND',
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(calls).toHaveLength(1);
  });
});

describe('TELEGRAM_BUSINESS adapter (9.4.6)', () => {
  async function view(): Promise<ChannelAccountView> {
    const { acc } = await connected();
    return (await loadAccount(acc.id))!;
  }
  const req = (account: ChannelAccountView, text: string, extra: object = {}) => ({
    messageId: 'm1',
    account,
    to: {
      identity: {
        id: 'i1',
        channel: 'TELEGRAM_BUSINESS' as const,
        accountId: account.id,
        externalId: '1010',
        username: null,
        displayName: null,
        avatarUrl: null,
      },
    },
    type: 'TEXT' as const,
    text,
    humanAgent: false,
    authorType: 'USER' as const,
    ...extra,
  });

  it("business_connection_id, markdown olib tashlanadi, 4096 dan bo'linadi, iqtibos", async () => {
    const account = await view();
    let id = 100;
    const f = fakeHttp(() => fakeResponse(200, { ok: true, result: { message_id: ++id } }));
    restores.push(f.restore);
    const long = `*Salom* _do'stim_ ${'a'.repeat(5000)}`;
    const r = await telegramBusinessAdapter.send(
      req(account, long, { replyToExternalId: '1010:55' }),
    );
    expect(r).toMatchObject({ ok: true, externalIds: ['1010:101', '1010:102'] });
    expect(f.calls).toHaveLength(2);
    expect(f.calls[0]!.url).toContain('/sendMessage');
    const b0 = JSON.parse(f.calls[0]!.body as string) as Record<string, unknown>;
    expect(b0).toMatchObject({
      business_connection_id: CONN,
      chat_id: '1010',
      reply_parameters: { message_id: 55 },
    });
    expect(String(b0.text).startsWith("Salom do'stim")).toBe(true);
    expect(String(b0.text).length).toBeLessThanOrEqual(4096);
    expect(JSON.parse(f.calls[1]!.body as string)).not.toHaveProperty('reply_parameters');
  });

  it('429 → RATE_LIMITED + pauza; timeout → ambiguous; huquqsiz → CHANNEL_DISCONNECTED', async () => {
    const account = await view();
    const f = fakeHttp(() =>
      fakeResponse(429, {
        ok: false,
        error_code: 429,
        description: 'Too Many Requests: retry after 7',
        parameters: { retry_after: 7 },
      }),
    );
    restores.push(f.restore);
    const r1 = await telegramBusinessAdapter.send(req(account, 'x'));
    expect(r1).toMatchObject({ ok: false, reason: 'RATE_LIMITED', retryable: true });
    expect(await pausedFor(String(account.config.integrationId))).toBeGreaterThan(5000);
    await prisma.$executeRaw`SELECT 1`;
    const { redis } = await import('../../../lib/redis.js');
    await redis.del(`rl:pause:${String(account.config.integrationId)}`);

    f.route = () => {
      throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    };
    const r2 = await telegramBusinessAdapter.send(req(account, 'y'));
    expect(r2).toMatchObject({ ok: false, reason: 'NETWORK_ERROR', ambiguous: true });

    const noRights = { ...account, config: { ...account.config, canReply: false } };
    expect(telegramBusinessAdapter.preflight!(req(noRights, 'z'))).toEqual({
      ok: false,
      reason: 'CHANNEL_DISCONNECTED',
    });
    expect(await telegramBusinessAdapter.send(req(noRights, 'z'))).toMatchObject({
      ok: false,
      reason: 'CHANNEL_DISCONNECTED',
      detail: 'TG_BUSINESS_NO_RIGHTS',
    });
  });

  it('parseWebhook sof: rasm → IMAGE media; fetchMedia 20 MB chegarasi', async () => {
    const account = await view();
    const evs = await telegramBusinessAdapter.parseWebhook!(
      {
        headers: {},
        query: {},
        body: {
          update_id: 1,
          business_message: {
            business_connection_id: CONN,
            message_id: 9,
            date: 1_700_000_000,
            chat: { id: 1011, type: 'private', first_name: 'Vali' },
            from: { id: 1011 },
            caption: 'rasm',
            photo: [
              { file_id: 'small', width: 90, height: 90 },
              { file_id: 'big', width: 800, height: 600, file_size: 1000 },
            ],
          },
        },
      },
      account,
    );
    expect(evs).toEqual([
      expect.objectContaining({
        kind: 'message',
        externalId: '1011:9',
        type: 'IMAGE',
        text: 'rasm',
        media: expect.objectContaining({ fileId: 'big', size: 1000 }),
      }),
    ]);
    await expect(
      telegramBusinessAdapter.fetchMedia!({ fileId: 'x', size: TG_DOWNLOAD_LIMIT + 1 }, account),
    ).rejects.toThrow('TG_FILE_TOO_BIG');
  });
});

describe('Sandbox (9.2.7)', () => {
  it('tashqariga hech narsa chiqmaydi: kiruvchi, javob, bot javobi', async () => {
    const f = fakeHttp(() => fakeResponse(200, { ok: true, result: { message_id: 1 } }), {
      forceLive: false,
    });
    restores.push(f.restore);
    const { bot, acc } = await connected();
    await hook(bot.id, bizMsg(1012, 'Salom').u).expect(200);
    await hook(bot.id, {
      update_id: ++updateSeq,
      message: {
        message_id: 1,
        date: 1,
        chat: { id: 5151, type: 'private' },
        from: { id: 5151 },
        text: '/start',
      },
    }).expect(200);
    await drained();
    const ident = await prisma.clientIdentity.findFirstOrThrow({
      where: { accountId: acc.id, externalId: '1012' },
    });
    const admin = await createAndLogin('ADMIN');
    const sent = await sendAs(admin.accessToken, ident.clientId, {
      text: 'Javob',
      target: { channel: 'TELEGRAM_BUSINESS', accountId: acc.id, identityId: ident.id },
    });
    expect(sent.status).toBe(201);
    const m = await waitStatus(sent.body.messages[0].id as string, ['SENT', 'FAILED']);
    expect(m.status).toBe('SENT');
    expect((m.payload as Record<string, unknown>).sandbox).toBe(true);
    expect(f.calls).toHaveLength(0);
  });

  it("simulyator: inbound-message:TELEGRAM_BUSINESS webhook oqimidan o'tadi", async () => {
    const { acc } = await connected();
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/dev/simulate/inbound-message')
      .set(bearer(admin.accessToken))
      .send({
        channel: 'TELEGRAM_BUSINESS',
        accountId: acc.id,
        externalUserId: '1013',
        text: 'Sinov',
        displayName: 'Sinov Mijoz',
      });
    expect(r.status).toBe(200);
    await drained();
    const msgs = await messagesOfChat(acc.id, 1013);
    expect(msgs.map((m) => m.text)).toEqual(['Sinov']);
  });
});

describe('Ulash: POST /api/v1/integrations/telegram-bot (9.4.2)', () => {
  function useHttps() {
    const prev = env.PUBLIC_BASE_URL;
    env.PUBLIC_BASE_URL = 'https://crm.example.uz';
    restores.push(() => {
      env.PUBLIC_BASE_URL = prev;
    });
  }

  it("getMe → setWebhook (secret_token, allowed_updates); token javobda yo'q", async () => {
    useHttps();
    const f = fakeHttp((req) => {
      if (req.url.endsWith('/getMe'))
        return fakeResponse(200, {
          ok: true,
          result: { id: 123456789, is_bot: true, username: 'crm_bot' },
        });
      return fakeResponse(200, { ok: true, result: true });
    });
    restores.push(f.restore);
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/integrations/telegram-bot')
      .set(bearer(admin.accessToken))
      .send({ botToken: TOKEN });
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('CONNECTED');
    expect(JSON.stringify(r.body)).not.toContain(TOKEN.split(':')[1]);
    const set = f.calls.find((c) => c.url.endsWith('/setWebhook'))!;
    const body = JSON.parse(set.body as string) as Record<string, unknown>;
    expect(body.url).toBe(`https://crm.example.uz/api/hooks/telegram/${r.body.id}`);
    expect(String(body.secret_token)).toMatch(/^[0-9a-f]{64}$/);
    expect(body.drop_pending_updates).toBe(false);
    expect(body.allowed_updates).toEqual([
      'message',
      'edited_message',
      'callback_query',
      'business_connection',
      'business_message',
      'edited_business_message',
      'deleted_business_messages',
    ]);
    // Token almashtirilsa — o'sha qator, webhook qayta o'rnatiladi.
    const r2 = await api()
      .post('/api/v1/integrations/telegram-bot')
      .set(bearer(admin.accessToken))
      .send({ botToken: TOKEN.replace('XYZ12', 'XYZ99') });
    expect(r2.status).toBe(201);
    expect(r2.body.id).toBe(r.body.id);
    expect(f.calls.filter((c) => c.url.endsWith('/setWebhook'))).toHaveLength(2);
    expect(await prisma.integration.count({ where: { kind: 'TELEGRAM_BOT' } })).toBe(1);
  });

  it('yaroqsiz token → TG_BOT_TOKEN_INVALID; HTTP manzil → TG_WEBHOOK_URL_INVALID', async () => {
    const f = fakeHttp(() =>
      fakeResponse(401, { ok: false, error_code: 401, description: 'Unauthorized' }),
    );
    restores.push(f.restore);
    const admin = await createAndLogin('ADMIN');
    const bad = await api()
      .post('/api/v1/integrations/telegram-bot')
      .set(bearer(admin.accessToken))
      .send({ botToken: TOKEN });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('TG_BOT_TOKEN_INVALID');
    f.route = () => fakeResponse(200, { ok: true, result: { id: 123456789, username: 'crm_bot' } });
    const http = await api()
      .post('/api/v1/integrations/telegram-bot')
      .set(bearer(admin.accessToken))
      .send({ botToken: TOKEN });
    expect(http.status).toBe(400);
    expect(http.body.error.code).toBe('TG_WEBHOOK_URL_INVALID');
    expect(await prisma.integration.count()).toBe(0);
  });

  it('401 / 403 / 400', async () => {
    expect(
      (await api().post('/api/v1/integrations/telegram-bot').send({ botToken: TOKEN })).status,
    ).toBe(401);
    const op = await createAndLogin('OPERATOR');
    expect(
      (
        await api()
          .post('/api/v1/integrations/telegram-bot')
          .set(bearer(op.accessToken))
          .send({ botToken: TOKEN })
      ).status,
    ).toBe(403);
    const admin = await createAndLogin('ADMIN');
    expect(
      (
        await api()
          .post('/api/v1/integrations/telegram-bot')
          .set(bearer(admin.accessToken))
          .send({ botToken: 'nope' })
      ).status,
    ).toBe(400);
  });

  it('sandbox: getMe tarmoqqa chiqmaydi → INTEGRATION_DISABLED', async () => {
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/integrations/telegram-bot')
      .set(bearer(admin.accessToken))
      .send({ botToken: TOKEN });
    expect(r.body.error.code).toBe('INTEGRATION_DISABLED');
    expect(HttpError).toBeDefined();
  });
});
