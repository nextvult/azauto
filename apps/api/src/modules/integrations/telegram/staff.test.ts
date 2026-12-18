import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { prisma } from '../../../lib/prisma.js';
import { notifyUserExternal } from '../../notifications/external.js';
import type { HttpRequest } from '../core/http.js';
import { fakeResponse } from '../core/http.js';
import { createIntegration } from '../core/integrations.service.js';
import { telegramNotifier } from './notifier.js';
import { registerBotAction, resolveBotActor } from './staff.js';

const TOKEN = '123456789:AAEhBOweik6ad9r_QXMENQGJbacd5aXYZ12';
const SECRET = 'c'.repeat(64);

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
beforeEach(seedConv);

const restores: Array<() => void> = [];
afterEach(() => {
  while (restores.length) restores.pop()!();
});

let updateSeq = 5000;
let botId = '';

async function seedBot() {
  const row = await createIntegration(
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
  botId = row.id;
  return row;
}

/** Bot API soxtasi: har chaqiruv yoziladi, `sendMessage` muvaffaqiyatli. */
function botHttp() {
  const f = fakeHttp(() => fakeResponse(200, { ok: true, result: { message_id: 1 } }));
  restores.push(f.restore);
  return f;
}
const bodies = (calls: HttpRequest[], method = 'sendMessage') =>
  calls
    .filter((c) => c.url.endsWith(`/${method}`))
    .map((c) => JSON.parse(c.body as string) as Record<string, unknown>);

const drained = () =>
  waitFor(
    async () => (await prisma.webhookInbox.count({ where: { status: 'PENDING' } })) === 0,
    8000,
  );

async function botMessage(chatId: number, text: string) {
  await api()
    .post(`/api/hooks/telegram/${botId}`)
    .set('x-telegram-bot-api-secret-token', SECRET)
    .send({
      update_id: ++updateSeq,
      message: {
        message_id: updateSeq,
        date: Math.floor(Date.now() / 1000),
        chat: { id: chatId, type: 'private', first_name: 'Xodim' },
        from: { id: chatId, first_name: 'Xodim', username: `x${chatId}` },
        text,
      },
    })
    .expect(200);
  await drained();
}

async function callback(chatId: number, data: string) {
  await api()
    .post(`/api/hooks/telegram/${botId}`)
    .set('x-telegram-bot-api-secret-token', SECRET)
    .send({
      update_id: ++updateSeq,
      callback_query: {
        id: `cb${updateSeq}`,
        from: { id: chatId },
        message: { message_id: 1, date: 1, chat: { id: chatId, type: 'private' } },
        data,
      },
    })
    .expect(200);
  await drained();
}

async function linkToken(token: string, userId?: string) {
  const r = await api()
    .post('/api/v1/telegram/link-tokens')
    .set(bearer(token))
    .send(userId ? { userId } : {});
  expect(r.status).toBe(201);
  const url = r.body.url as string;
  expect(url).toMatch(/^https:\/\/t\.me\/crm_bot\?start=[A-Za-z0-9_-]{43}$/);
  return url.split('start=')[1]!;
}

async function linked(role: 'OPERATOR' | 'ADMIN', chatId: number) {
  const u = await createAndLogin(role);
  await botMessage(chatId, `/start ${await linkToken(u.accessToken)}`);
  await prisma.telegramStaffLink.findUniqueOrThrow({ where: { userId: u.userId } });
  return u;
}

describe("Xodimni bog'lash (9.14.1)", () => {
  it("/start token → bog'lanadi; token bir martalik; boshqa xodimga ulangan Telegram", async () => {
    await seedBot();
    const f = botHttp();
    const events: string[] = [];
    restores.push(domainEvents.on('telegram.staff_linked', (p) => void events.push(p.userId)));
    const op = await createAndLogin('OPERATOR');
    const token = await linkToken(op.accessToken);
    await botMessage(3001, `/start ${token}`);
    const link = await prisma.telegramStaffLink.findUniqueOrThrow({ where: { userId: op.userId } });
    expect(link).toMatchObject({ chatId: '3001', isBlocked: false, username: 'x3001' });
    expect(events).toEqual([op.userId]);
    expect(String(bodies(f.calls).at(-1)?.text)).toContain('ulandi');

    // Ikkinchi marta (boshqa chatdan) — eskirgan.
    await botMessage(3002, `/start ${token}`);
    expect(String(bodies(f.calls).at(-1)?.text)).toContain('eskirgan');
    expect(await prisma.telegramStaffLink.count()).toBe(1);

    // Shu Telegram'ni boshqa xodimga ulash → rad.
    const op2 = await createAndLogin('OPERATOR');
    await botMessage(3001, `/start ${await linkToken(op2.accessToken)}`);
    expect(String(bodies(f.calls).at(-1)?.text)).toContain('boshqa xodimga ulangan');
    expect(await prisma.telegramStaffLink.findUnique({ where: { userId: op2.userId } })).toBeNull();

    const actor = await resolveBotActor('3001');
    expect(actor).toMatchObject({ userId: op.userId, role: 'OPERATOR', via: 'BOT' });
    expect(actor!.permissions.has('orders.create')).toBe(true);
  });

  it("uzish: o'zi va admin; ro'yxat N/M; 401/403/400/404", async () => {
    await seedBot();
    botHttp();
    const admin = await createAndLogin('ADMIN');
    const op = await linked('OPERATOR', 3101);
    const list = await api().get('/api/v1/telegram/links').set(bearer(admin.accessToken));
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ linked: 1, total: 2 });

    expect((await api().get('/api/v1/telegram/links')).status).toBe(401);
    expect((await api().get('/api/v1/telegram/links').set(bearer(op.accessToken))).status).toBe(
      403,
    );
    expect((await api().post('/api/v1/telegram/link-tokens').send({})).status).toBe(401);
    expect(
      (
        await api()
          .post('/api/v1/telegram/link-tokens')
          .set(bearer(op.accessToken))
          .send({ userId: admin.userId })
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .post('/api/v1/telegram/link-tokens')
          .set(bearer(op.accessToken))
          .send({ userId: 'x' })
      ).status,
    ).toBe(400);
    // Admin boshqa xodim uchun havola oladi.
    await linkToken(admin.accessToken, op.userId);

    expect((await api().delete(`/api/v1/users/${op.userId}/telegram-link`)).status).toBe(401);
    expect(
      (await api().delete(`/api/v1/users/${op.userId}/telegram-link`).set(bearer(op.accessToken)))
        .status,
    ).toBe(403);
    expect(
      (await api().delete('/api/v1/users/xyz/telegram-link').set(bearer(admin.accessToken))).status,
    ).toBe(400);
    const unlinked: string[] = [];
    restores.push(domainEvents.on('telegram.staff_unlinked', (p) => void unlinked.push(p.userId)));
    expect(
      (
        await api()
          .delete(`/api/v1/users/${op.userId}/telegram-link`)
          .set(bearer(admin.accessToken))
      ).status,
    ).toBe(204);
    expect(unlinked).toEqual([op.userId]);
    expect((await api().delete('/api/v1/telegram/link').set(bearer(op.accessToken))).status).toBe(
      404,
    );
    expect((await api().delete('/api/v1/telegram/link')).status).toBe(401);

    await linked('OPERATOR', 3102).then(async (o) => {
      expect((await api().delete('/api/v1/telegram/link').set(bearer(o.accessToken))).status).toBe(
        204,
      );
    });
  });

  it('bot ulanmagan → link-tokens INTEGRATION_NOT_CONNECTED', async () => {
    const op = await createAndLogin('OPERATOR');
    const r = await api().post('/api/v1/telegram/link-tokens').set(bearer(op.accessToken)).send({});
    expect(r.body.error.code).toBe('INTEGRATION_NOT_CONNECTED');
  });
});

describe('Menyular va tugmalar (9.14.3)', () => {
  it('operator: Vazifalarim va Yordam; admin: Vazifalar', async () => {
    await seedBot();
    const f = botHttp();
    await linked('OPERATOR', 3201);
    await botMessage(3201, '📋 Vazifalarim');
    expect(String(bodies(f.calls).at(-1)?.text)).toContain('Bugun');
    await botMessage(3201, '❓ Yordam');
    expect(String(bodies(f.calls).at(-1)?.text)).toContain('Menyu tugmalari');
    const kb = bodies(f.calls).at(-1)?.reply_markup as { keyboard: Array<Array<{ text: string }>> };
    expect(kb.keyboard.flat().map((b) => b.text)).toContain('🌙 Dam olish kuni');

    await linked('ADMIN', 3202);
    await botMessage(3202, '📋 Vazifalar');
    expect(String(bodies(f.calls).at(-1)?.text)).toContain('Ochiq vazifalar');
  });

  it("tugma: payload Redis'da, egalik qayta tekshiriladi", async () => {
    await seedBot();
    const f = botHttp();
    const a = await linked('OPERATOR', 3301);
    await linked('OPERATOR', 3302);
    const hits: string[] = [];
    registerBotAction('test.ping', (actor, payload) => {
      hits.push(`${actor.userId}:${payload.x}`);
      return Promise.resolve('pong');
    });
    const r = await telegramNotifier.send(
      a.userId,
      {
        code: 'WAITING_CLIENTS',
        params: { count: 3 },
        buttons: [[{ labelCode: 'menu.help', action: 'test.ping', payload: { x: '1' } }]],
      },
      {},
    );
    expect(r).toBe('SENT');
    const markup = bodies(f.calls).at(-1)?.reply_markup as {
      inline_keyboard: Array<Array<{ callback_data: string }>>;
    };
    const data = markup.inline_keyboard[0]![0]!.callback_data;
    expect(data).toMatch(/^test\.ping:[A-Za-z0-9_-]+$/);
    expect(data.length).toBeLessThanOrEqual(64);

    await callback(3302, data); // boshqa xodim
    expect(hits).toEqual([]);
    expect(String(bodies(f.calls, 'answerCallbackQuery').at(-1)?.text)).toContain("Ruxsat yo'q");
    await callback(3301, data);
    expect(hits).toEqual([`${a.userId}:1`]);
    expect(String(bodies(f.calls).at(-1)?.text)).toBe('pong');
  });
});

describe('Tashqi bildirishnoma transporti (9.14.2)', () => {
  it("matn xodim tilida; dedupeKey → DUPLICATE; bog'lanmagan → NOT_CONNECTED; faolsiz → USER_INACTIVE", async () => {
    await seedBot();
    const f = botHttp();
    const op = await linked('OPERATOR', 3401);
    await prisma.user.update({ where: { id: op.userId }, data: { locale: 'ru' } });
    const { invalidateStaffUser } = await import('./staff.js');
    invalidateStaffUser(op.userId);
    expect(
      await telegramNotifier.send(
        op.userId,
        { code: 'PAYROLL_CLOSED', params: { month: '2026-11' } },
        {
          dedupeKey: 'k1',
        },
      ),
    ).toBe('SENT');
    expect(String(bodies(f.calls).at(-1)?.text)).toContain('Расчёт зарплаты за 2026-11');
    expect(
      await telegramNotifier.send(op.userId, { code: 'PAYROLL_CLOSED' }, { dedupeKey: 'k1' }),
    ).toBe('DUPLICATE');

    const other = await createAndLogin('OPERATOR');
    expect(await telegramNotifier.send(other.userId, { code: 'X' }, {})).toBe('NOT_CONNECTED');
    expect(await telegramNotifier.isConnected(other.userId)).toBe(false);
    expect(await telegramNotifier.isConnected(op.userId)).toBe(true);

    await prisma.user.update({ where: { id: op.userId }, data: { isActive: false } });
    invalidateStaffUser(op.userId);
    expect(await telegramNotifier.send(op.userId, { code: 'X' }, {})).toBe('USER_INACTIVE');
  });

  it("botni bloklagan xodim → BLOCKED, keyin HTTP yo'q; /start qayta yoqadi", async () => {
    await seedBot();
    const f = botHttp();
    const op = await linked('OPERATOR', 3501);
    f.route = () =>
      fakeResponse(403, {
        ok: false,
        error_code: 403,
        description: 'Forbidden: bot was blocked by the user',
      });
    expect(await telegramNotifier.send(op.userId, { code: 'MISSED_CALL' }, {})).toBe('BLOCKED');
    expect(
      (await prisma.telegramStaffLink.findUniqueOrThrow({ where: { userId: op.userId } }))
        .isBlocked,
    ).toBe(true);
    const n = f.calls.length;
    expect(await telegramNotifier.send(op.userId, { code: 'MISSED_CALL' }, {})).toBe('BLOCKED');
    expect(f.calls.length).toBe(n);

    f.route = () => fakeResponse(200, { ok: true, result: { message_id: 2 } });
    await botMessage(3501, '/start');
    expect(
      (await prisma.telegramStaffLink.findUniqueOrThrow({ where: { userId: op.userId } }))
        .isBlocked,
    ).toBe(false);
    expect(await telegramNotifier.send(op.userId, { code: 'MISSED_CALL' }, {})).toBe('SENT');
  });

  it('sandbox: notifyUserExternal tarmoqqa chiqmaydi; off → DISABLED', async () => {
    await seedBot();
    const f = fakeHttp(() => fakeResponse(200, { ok: true, result: { message_id: 1 } }), {
      forceLive: false,
    });
    restores.push(f.restore);
    const op = await createAndLogin('OPERATOR');
    await prisma.telegramStaffLink.create({
      data: { userId: op.userId, chatId: '3601', tgUserId: '3601' },
    });
    expect(await notifyUserExternal(op.userId, { code: 'MISSED_CALL' })).toBe('SENT');
    expect(f.calls).toHaveLength(0);
    restores.push(setMode('off'));
    expect(await notifyUserExternal(op.userId, { code: 'MISSED_CALL' })).toBe('DISABLED');
  });

  it('payroll.closed → PAYROLL_CLOSED (live, soxta HTTP)', async () => {
    await seedBot();
    const f = botHttp();
    const op = await linked('OPERATOR', 3701);
    restores.push(setMode('live'));
    await domainEvents.emit('payroll.closed', {
      userId: op.userId,
      month: '2026-11',
      version: 1,
      closureId: '00000000-0000-4000-8000-0000000000aa',
    });
    await waitFor(() => bodies(f.calls).some((b) => String(b.text).includes('2026-11')), 8000);
  });
});
