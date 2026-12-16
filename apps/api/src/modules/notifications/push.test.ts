import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { seedConv, sleep } from '../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../test/helpers.js';
import {
  clientWithDeal,
  inMinutes,
  manualTask,
  startTaskTestWorkers,
  task,
} from '../../../test/tasks.js';
import { runDuePush } from '../../jobs/tasks.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { notify } from './notifications.service.js';
import { registerPushSender, setWebPushTransport, type WebPushSub } from './push.service.js';

/** 3-modul: Web Push va FCM (3.17), «Vazifa vaqti» push (3.17.6). */

let workers: Worker[] = [];
const pushed: Array<{ endpoint: string; body: Record<string, unknown> }> = [];
let fail: number | null = null;

beforeAll(() => {
  workers = startTaskTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
  setWebPushTransport(null);
  registerPushSender('FCM', null);
});
beforeEach(async () => {
  await seedConv();
  pushed.length = 0;
  fail = null;
  registerPushSender('FCM', null);
  setWebPushTransport((sub: WebPushSub, body: string) => {
    if (fail) return Promise.reject(Object.assign(new Error('push'), { statusCode: fail }));
    pushed.push({ endpoint: sub.endpoint, body: JSON.parse(body) as Record<string, unknown> });
    return Promise.resolve();
  });
});

const subscribe = (token: string, endpoint: string, type?: 'FCM') =>
  api()
    .post('/api/v1/push/subscriptions')
    .set(bearer(token))
    .send(
      type
        ? { type, endpoint }
        : { endpoint, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } },
    );

describe('obunalar (3.17.3, 3.17.4)', () => {
  it("VAPID kalit, obuna, noto'g'ri endpoint → 400, o'chirish", async () => {
    const op = await createAndLogin('OPERATOR');
    const key = await api().get('/api/v1/push/vapid-public-key').set(bearer(op.accessToken));
    expect(key.body.publicKey).toMatch(/^B[A-Za-z0-9_-]{86}$/);
    const bad = await subscribe(op.accessToken, 'http://insecure.example/x');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('PUSH_SUBSCRIPTION_INVALID');
    expect((await subscribe(op.accessToken, 'https://push.example/1')).status).toBe(201);
    // Boshqa xodim shu brauzerda kirdi — obuna unga o'tadi.
    const op2 = await createAndLogin('OPERATOR');
    expect((await subscribe(op2.accessToken, 'https://push.example/1')).status).toBe(201);
    const sub = await prisma.pushSubscription.findUniqueOrThrow({
      where: { endpoint: 'https://push.example/1' },
    });
    expect(sub.userId).toBe(op2.userId);
    // Faqat o'ziniki o'chadi.
    await api()
      .delete('/api/v1/push/subscriptions')
      .set(bearer(op.accessToken))
      .send({ endpoint: 'https://push.example/1' });
    expect(await prisma.pushSubscription.count()).toBe(1);
    const del = await api()
      .delete('/api/v1/push/subscriptions')
      .set(bearer(op2.accessToken))
      .send({ endpoint: 'https://push.example/1' });
    expect(del.status).toBe(204);
    expect(await prisma.pushSubscription.count()).toBe(0);
  });

  it("push xizmati 410 qaytarsa obuna o'chadi; logout'dan keyin shu sessiya obunasi yo'q", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    await subscribe(op.accessToken, 'https://push.example/gone');
    fail = 410;
    await notify({ type: 'NEW_MESSAGE', clientId: c.clientId, data: { text: 'Salom' } });
    await waitFor(async () => (await prisma.pushSubscription.count()) === 0, 8000);

    fail = null;
    await subscribe(op.accessToken, 'https://push.example/session');
    expect(await prisma.pushSubscription.count()).toBe(1);
    const out = await api()
      .post('/api/v1/auth/logout')
      .set(bearer(op.accessToken))
      .set('Cookie', op.cookie);
    expect(out.status).toBe(204);
    expect(await prisma.pushSubscription.count()).toBe(0);
  });

  it("boshqa xatoda failCount oshadi, muvaffaqiyatda 0 bo'ladi", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    await subscribe(op.accessToken, 'https://push.example/flaky');
    fail = 500;
    await notify({ type: 'NEW_MESSAGE', clientId: c.clientId, data: { text: '1' } });
    await waitFor(
      async () => (await prisma.pushSubscription.findFirstOrThrow()).failCount >= 1,
      8000,
    );
    fail = null;
    await notify({ type: 'MISSED_CALL', clientId: c.clientId, data: {} });
    await waitFor(async () => {
      const s = await prisma.pushSubscription.findFirstOrThrow();
      return s.failCount === 0 && !!s.lastSuccessAt;
    }, 15_000);
  });

  it("FCM obuna registerPushSender adapteri orqali; GONE qaytsa o'chadi; adapter yo'q bo'lsa o'tkaziladi", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    expect((await subscribe(op.accessToken, 'fcm-token-1', 'FCM')).status).toBe(201);
    await notify({ type: 'NEW_MESSAGE', clientId: c.clientId, data: { text: 'a' } });
    await sleep(300);
    expect(await prisma.pushSubscription.count()).toBe(1);
    const sent: Array<{ endpoint: string; title: string }> = [];
    registerPushSender('FCM', {
      send: (sub, payload) => {
        sent.push({ endpoint: sub.endpoint, title: payload.title });
        return Promise.resolve('GONE');
      },
    });
    await notify({ type: 'MISSED_CALL', clientId: c.clientId, data: {} });
    await waitFor(async () => (await prisma.pushSubscription.count()) === 0, 8000);
    expect(sent).toEqual([{ endpoint: 'fcm-token-1', title: expect.stringContaining('Mijoz') }]);
    expect(pushed).toEqual([]);
  });

  it("push matni xodim locale'ida (ru xodimga ruscha)", async () => {
    const op = await createAndLogin('OPERATOR');
    await prisma.user.update({ where: { id: op.userId }, data: { locale: 'ru' } });
    const c = await clientWithDeal({ ownerId: op.userId, name: 'Иван' });
    await subscribe(op.accessToken, 'https://push.example/ru');
    await notify({ type: 'MISSED_CALL', clientId: c.clientId, data: {} });
    await waitFor(() => pushed.length === 1, 8000);
    expect(pushed[0]!.body).toMatchObject({
      title: '📞 Иван',
      body: 'Пропущенный звонок — перезвоните',
      tag: `client:${c.clientId}:MISSED_CALL`,
    });
    expect(typeof pushed[0]!.body.ts).toBe('number');
  });
});

describe('«Vazifa vaqti» push (3.17.6)', () => {
  it("bir marta ketadi (ikki worker parallel ham); 20 daqiqa oldingi muddatga ketmaydi; muddat ko'chirilsa yana bir marta", async () => {
    const op = await createAndLogin('OPERATOR');
    const actor = actorFor({ id: op.userId, role: 'OPERATOR' });
    const c = await clientWithDeal({ ownerId: op.userId, name: 'Vali' });
    await subscribe(op.accessToken, 'https://push.example/due');
    const due = await manualTask(actor, c.clientId, 'COMPLAINT', new Date(Date.now() - 60_000), {
      text: "Qo'ng'iroq",
    });
    const old = await manualTask(
      actor,
      c.clientId,
      'COMPLAINT',
      new Date(Date.now() - 20 * 60_000),
    );
    const future = await manualTask(actor, c.clientId, 'COMPLAINT', inMinutes(30));
    const events: string[] = [];
    const off = domainEvents.on('task.due', (p) => void events.push(p.taskId));
    try {
      const [a, b] = await Promise.all([runDuePush(), runDuePush()]);
      expect(a + b).toBe(1);
      expect(events).toEqual([due.id]);
      await waitFor(() => pushed.length === 1, 8000);
      expect(pushed[0]!.body).toMatchObject({
        title: '⏰ Vazifa vaqti: Vali',
        body: "Qo'ng'iroq",
        url: `/clients/${c.clientId}`,
        tag: `task:${due.id}`,
      });
      expect(await runDuePush()).toBe(0);
      expect((await task(old.id)).duePushSentAt).toBeNull();
      expect((await task(future.id)).duePushSentAt).toBeNull();
      // Muddat ko'chirildi (va yana keldi) — yana bir marta.
      const t = await task(due.id);
      await api()
        .patch(`/api/v1/tasks/${due.id}`)
        .set(bearer(op.accessToken))
        .send({ dueAt: new Date(Date.now() - 30_000), version: t.version });
      expect((await task(due.id)).duePushSentAt).toBeNull();
      expect(await runDuePush()).toBe(1);
      await waitFor(() => pushed.length === 2, 8000);
    } finally {
      off();
    }
  });
});
