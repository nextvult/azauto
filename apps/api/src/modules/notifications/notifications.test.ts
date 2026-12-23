import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Worker } from 'bullmq';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  inbound,
  nextExternalId,
  seedConv,
  sendAs,
  sleep,
  waitStatus,
} from '../../../test/conv.js';
import { api, app, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import { clientWithDeal, startTaskTestWorkers } from '../../../test/tasks.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { closeSocket, initSocket } from '../../lib/socket.js';
import { authenticateAccessToken } from '../auth/session.service.js';
import { cleanupNotifications, notify } from './notifications.service.js';
import { setWebPushTransport, type WebPushSub } from './push.service.js';

/** 3-modul: bildirishnomalar (3.16) va ularning push'i (3.17), 3.28 «Bildirishnomalar». */

let workers: Worker[] = [];
let server: HttpServer;
let url: string;
const sockets: ClientSocket[] = [];
const pushed: Array<{ endpoint: string; body: Record<string, unknown> }> = [];

beforeAll(async () => {
  workers = startTaskTestWorkers();
  server = createServer(app);
  initSocket(server, {
    corsOrigins: ['http://localhost:5173'],
    authenticate: async (token, segment) => {
      const a = await authenticateAccessToken(token, segment, { ip: '', requestId: 'socket' });
      return {
        userId: a.userId,
        sessionId: a.sessionId,
        role: a.role,
        segment: a.segment,
        permissions: a.permissions,
      };
    },
    resolveSegment: () => Promise.resolve(null),
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await closeSocket();
  await Promise.all(workers.map((w) => w.close()));
  setWebPushTransport(null);
});
beforeEach(async () => {
  await seedConv();
  pushed.length = 0;
  setWebPushTransport((sub: WebPushSub, body: string) => {
    pushed.push({ endpoint: sub.endpoint, body: JSON.parse(body) as Record<string, unknown> });
    return Promise.resolve();
  });
});
afterEach(() => {
  for (const s of sockets.splice(0)) s.disconnect();
});

async function openSocket(token: string): Promise<ClientSocket> {
  const c = connect(url, {
    auth: { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(c);
  await new Promise<void>((resolve, reject) => {
    c.once('connect', () => resolve());
    c.once('connect_error', reject);
  });
  return c;
}

const subscribe = (token: string, endpoint: string) =>
  api()
    .post('/api/v1/push/subscriptions')
    .set(bearer(token))
    .send({ endpoint, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } });

const rows = (where: Record<string, unknown> = {}) =>
  prisma.notification.findMany({ where, orderBy: { createdAt: 'asc' } });

describe('bildirishnomalar (3.16)', () => {
  it("bir mijozdan 5 ta xabar → mas'ulda bitta o'qilmagan qator, count = 5; o'qilgandan keyingi xabar yangi qator", async () => {
    const op = await createAndLogin('OPERATOR');
    const ext = nextExternalId();
    const first = await inbound({ text: 'Salom 1', from: { externalId: ext, displayName: 'Ali' } });
    const clientId = first.clientId!;
    await prisma.client.update({ where: { id: clientId }, data: { ownerId: op.userId } });
    // Birinchi xabarning NEW_MESSAGE va NEW_DEAL (async) bildirishnomalari kelib bo'lsin.
    await waitFor(async () => {
      const types = new Set((await rows()).map((r) => r.type));
      return types.has('NEW_MESSAGE') && types.has('NEW_DEAL');
    }, 8000);
    await prisma.notification.deleteMany({});
    for (let i = 2; i <= 6; i++) await inbound({ text: `Xabar ${i}`, from: { externalId: ext } });
    await waitFor(async () => {
      const r = await rows({ userId: op.userId, type: 'NEW_MESSAGE' });
      return r.length === 1 && r[0]!.count === 5;
    }, 8000);
    const [n] = await rows({ userId: op.userId, type: 'NEW_MESSAGE' });
    expect(n).toMatchObject({ clientId, isRead: false, segment: 'RETAIL' });
    expect(n!.data).toMatchObject({ text: 'Xabar 6' });
    const list = await api().get('/api/v1/notifications').set(bearer(op.accessToken));
    expect(list.body.items[0]).toMatchObject({
      id: n!.id,
      type: 'NEW_MESSAGE',
      count: 5,
      client: { id: clientId, name: 'Ali' },
    });
    expect(
      (await api().post(`/api/v1/notifications/${n!.id}/read`).set(bearer(op.accessToken))).status,
    ).toBe(204);
    // Takror chaqirish xato emas.
    expect(
      (await api().post(`/api/v1/notifications/${n!.id}/read`).set(bearer(op.accessToken))).status,
    ).toBe(204);
    await inbound({ text: 'Yana', from: { externalId: ext } });
    await waitFor(
      async () => (await rows({ userId: op.userId, type: 'NEW_MESSAGE' })).length === 2,
      8000,
    );
    expect(
      await prisma.notification.count({
        where: { userId: op.userId, type: 'NEW_MESSAGE', isRead: false },
      }),
    ).toBe(1);
    const unread = await api()
      .get('/api/v1/notifications/unread-count')
      .set(bearer(op.accessToken));
    expect(unread.body).toEqual({ count: 1 });
  });

  it("mas'ulsiz mijoz xabari segmentdagi hamma operatorga; mas'uli bor bo'lsa faqat unga; admin nusxa oladi, push olmaydi", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    await createUser({ role: 'WHOLESALE_MANAGER' });
    for (const [t, e] of [
      [op1.accessToken, 'https://push.example/op1'],
      [op2.accessToken, 'https://push.example/op2'],
      [admin.accessToken, 'https://push.example/admin'],
    ] as const) {
      expect((await subscribe(t, e)).status).toBe(201);
    }
    const free = await inbound({ text: 'Narxi qancha?' });
    await waitFor(
      async () => (await rows({ clientId: free.clientId, type: 'NEW_MESSAGE' })).length === 3,
      8000,
    );
    expect(
      (await rows({ clientId: free.clientId, type: 'NEW_MESSAGE' })).map((r) => r.userId).sort(),
    ).toEqual([op1.userId, op2.userId, admin.userId].sort());
    await waitFor(() => pushed.length === 2, 8000);
    await sleep(200);
    expect(pushed.map((p) => p.endpoint).sort()).toEqual([
      'https://push.example/op1',
      'https://push.example/op2',
    ]);
    expect(pushed[0]!.body).toMatchObject({
      body: 'Narxi qancha?',
      url: `/clients/${free.clientId}?open=chat`,
      tag: `client:${free.clientId}:NEW_MESSAGE`,
    });

    pushed.length = 0;
    const owned = await inbound({ text: 'Salom' });
    await prisma.client.update({ where: { id: owned.clientId! }, data: { ownerId: op2.userId } });
    await waitFor(
      async () => (await rows({ clientId: owned.clientId, type: 'NEW_MESSAGE' })).length > 0,
      8000,
    );
    await prisma.notification.deleteMany({ where: { clientId: owned.clientId } });
    await inbound({ text: 'Yana', from: { externalId: await identityOf(owned.clientId!) } });
    await waitFor(
      async () => (await rows({ clientId: owned.clientId, type: 'NEW_MESSAGE' })).length === 2,
      8000,
    );
    expect(
      (await rows({ clientId: owned.clientId, type: 'NEW_MESSAGE' })).map((r) => r.userId).sort(),
    ).toEqual([op2.userId, admin.userId].sort());
  });

  it("operator boshqa xodimga qaratilgan MENTION ni ko'rmaydi; boshqaning qatorini o'qish → 404", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const author = await createAndLogin('OPERATOR');
    const c = await inbound({ text: 'Salom' });
    await waitFor(async () => (await rows({ type: 'NEW_MESSAGE' })).length > 0, 8000);
    await prisma.notification.deleteMany({});
    const r = await sendAs(author.accessToken, c.clientId!, {
      mode: 'NOTE',
      text: '@op1 qarang',
      mentions: [op1.userId],
    });
    expect(r.status).toBe(201);
    await waitFor(async () => (await rows({ type: 'MENTION' })).length > 0, 8000);
    const mention = (await rows({ type: 'MENTION' })).filter((x) => x.userId === op1.userId);
    expect(mention).toHaveLength(1);
    const l2 = await api().get('/api/v1/notifications').set(bearer(op2.accessToken));
    // Faqat MENTION tekshiriladi: kiruvchi xabardan kelgan NEW_DEAL fonda `deleteMany` dan keyin
    // yozilishi mumkin (navbat) — u bu testga tegishli emas.
    const op2Mentions = (l2.body.items as { type: string }[]).filter((n) => n.type === 'MENTION');
    expect(op2Mentions).toEqual([]);
    const r404 = await api()
      .post(`/api/v1/notifications/${mention[0]!.id}/read`)
      .set(bearer(op2.accessToken));
    expect(r404.status).toBe(404);
    expect(r404.body.error.code).toBe('NOTIFICATION_NOT_FOUND');
    // Muallif o'ziga bormaydi.
    expect(await prisma.notification.count({ where: { userId: author.userId } })).toBe(0);
  });

  it("«Hammasini o'qildi» unread-count = 0 qiladi va socket hodisasi boradi", async () => {
    const op = await createAndLogin('OPERATOR');
    const c1 = await clientWithDeal({ ownerId: op.userId });
    const c2 = await clientWithDeal({ ownerId: op.userId });
    await notify({ type: 'COMPLAINT', clientId: c1.clientId, data: { text: 'a' } });
    await notify({ type: 'COMPLAINT', clientId: c2.clientId, data: { text: 'b' } });
    expect(
      (await api().get('/api/v1/notifications/unread-count').set(bearer(op.accessToken))).body,
    ).toEqual({ count: 2 });
    const s = await openSocket(op.accessToken);
    const got = new Promise<unknown>((resolve) => s.once('notifications.read', resolve));
    const badge = new Promise<unknown>((resolve) => s.once('badges.changed', resolve));
    const r = await api().post('/api/v1/notifications/read-all').set(bearer(op.accessToken));
    expect(r.status).toBe(204);
    expect(await got).toEqual({ all: true });
    expect(await badge).toEqual({ keys: ['notifications'] });
    expect(
      (await api().get('/api/v1/notifications/unread-count').set(bearer(op.accessToken))).body,
    ).toEqual({ count: 0 });
  });

  it('socket: yangi qator → notification.created, birlashgan → notification.updated', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const s = await openSocket(op.accessToken);
    const created = new Promise<{ id: string; count: number }>((r) =>
      s.once('notification.created', r),
    );
    await notify({ type: 'COMPLAINT', clientId: c.clientId, data: {} });
    const row = await created;
    expect(row.count).toBe(1);
    const updated = new Promise<{ id: string; count: number }>((r) =>
      s.once('notification.updated', r),
    );
    await notify({ type: 'COMPLAINT', clientId: c.clientId, data: {} });
    expect(await updated).toMatchObject({ id: row.id, count: 2 });
  });

  it("xodim mijozga yozsa NEW_MESSAGE hamma qabul qiluvchida o'qilgan bo'ladi (conversation.replied)", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    await createUser({ role: 'ADMIN' });
    const c = await inbound({ text: 'Salom' });
    await waitFor(
      async () =>
        (await rows({ clientId: c.clientId, isRead: false, type: 'NEW_MESSAGE' })).length === 3,
      8000,
    );
    const r = await sendAs(op1.accessToken, c.clientId!);
    await waitStatus(r.body.messages[0].id, 'SENT');
    await waitFor(
      async () =>
        (await rows({ clientId: c.clientId, isRead: false, type: 'NEW_MESSAGE' })).length === 0,
      8000,
    );
    expect(
      (await rows({ clientId: c.clientId, type: 'NEW_MESSAGE' })).every(
        (x) => x.isRead && x.readAt,
      ),
    ).toBe(true);
    // Boshqa turlar (NEW_DEAL) o'qilmagan qoladi.
    await waitFor(
      async () =>
        (await prisma.notification.count({ where: { type: 'NEW_DEAL', isRead: false } })) === 3,
    );
    expect(op2.userId).toBeTruthy();
  });

  it("talkSec > 0 call.completed NEW_MESSAGE va MISSED_CALL ni o'qilgan qiladi; call.missed bitta MISSED_CALL qatori", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const base = {
      clientId: c.clientId,
      segment: 'RETAIL' as const,
      phone: '+998901112233',
      line: '1',
    };
    await domainEvents.emit('call.missed', { ...base, callId: 'c1', at: new Date().toISOString() });
    await domainEvents.emit('call.missed', { ...base, callId: 'c2', at: new Date().toISOString() });
    await waitFor(async () => {
      const r = await rows({ type: 'MISSED_CALL' });
      return r.length === 1 && r[0]!.count === 2;
    }, 8000);
    await notify({ type: 'NEW_MESSAGE', clientId: c.clientId, data: { text: 'x' } });
    await notify({ type: 'COMPLAINT', clientId: c.clientId, data: {} });
    await domainEvents.emit('call.completed', {
      callId: 'c3',
      clientId: c.clientId,
      segment: 'RETAIL',
      userId: op.userId,
      direction: 'OUT',
      result: 'ANSWERED',
      talkSec: 0,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
    });
    await sleep(400);
    expect(await prisma.notification.count({ where: { isRead: false } })).toBe(3);
    await domainEvents.emit('call.completed', {
      callId: 'c4',
      clientId: c.clientId,
      segment: 'RETAIL',
      userId: op.userId,
      direction: 'OUT',
      result: 'ANSWERED',
      talkSec: 30,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
    });
    await waitFor(
      async () => (await prisma.notification.count({ where: { isRead: false } })) === 1,
      8000,
    );
    expect((await rows({ isRead: false }))[0]!.type).toBe('COMPLAINT');
  });

  it('3 kunlik NEW_MESSAGE va 31 kunlik COMPLAINT tozalanadi; 29 kunlik COMPLAINT qoladi', async () => {
    const op = await createUser();
    const day = 86_400_000;
    const mk = (type: string, ageDays: number) =>
      prisma.notification.create({
        data: { userId: op.id, type, lastAt: new Date(Date.now() - ageDays * day), isRead: true },
      });
    const nm3 = await mk('NEW_MESSAGE', 3);
    const nm1 = await mk('NEW_MESSAGE', 1);
    const c31 = await mk('COMPLAINT', 31);
    const c29 = await mk('COMPLAINT', 29);
    expect(await cleanupNotifications()).toBe(2);
    const left = (await prisma.notification.findMany()).map((n) => n.id).sort();
    expect(left).toEqual([nm1.id, c29.id].sort());
    expect([nm3.id, c31.id].some((id) => left.includes(id))).toBe(false);
  });

  it("complaint.created va product_request.created: yaratgan xodimning o'ziga bormaydi", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const { createComplaint } = await import('../clients/requests.service.js');
    const { actorFor } = await import('../../../test/actor.js');
    await createComplaint(
      c.clientId,
      { text: 'Buzuq' },
      actorFor({ id: op.userId, role: 'OPERATOR' }),
    );
    await sleep(400);
    expect(await prisma.notification.count({ where: { type: 'COMPLAINT' } })).toBe(0);
    const other = await createUser();
    await createComplaint(c.clientId, { text: 'Yana' }, actorFor(other));
    await waitFor(
      async () => (await prisma.notification.count({ where: { type: 'COMPLAINT' } })) === 1,
      8000,
    );
  });
});

async function identityOf(clientId: string): Promise<string> {
  const i = await prisma.clientIdentity.findFirstOrThrow({ where: { clientId } });
  return i.externalId;
}
