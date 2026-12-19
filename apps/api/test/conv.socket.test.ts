import { randomUUID } from 'node:crypto';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeSocket, initSocket } from '../src/lib/socket.js';
import { prisma } from '../src/lib/prisma.js';
import { resolveSegment } from '../src/modules/auth/segment.js';
import { authenticateAccessToken } from '../src/modules/auth/session.service.js';
import { bufferStream, createFileFromStream } from '../src/modules/files/files.service.js';
import { PRESENCE } from '../src/modules/conversations/presence.js';
import { inbound, seedConv, sendAs, startConvWorkers } from './conv.js';
import { api, bearer, createAndLogin, waitFor } from './helpers.js';

let server: HttpServer;
let url: string;
const sockets: ClientSocket[] = [];

beforeAll(async () => {
  startConvWorkers();
  server = createServer(createApp());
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
    resolveSegment: async (id, requested) => {
      const seg = await resolveSegment(id.role, id.permissions, requested);
      return seg === requested ? seg : null;
    },
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const c of sockets) c.disconnect();
  await closeSocket();
});

beforeEach(seedConv);

async function open(token: string): Promise<ClientSocket> {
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

function collect<T = Record<string, unknown>>(c: ClientSocket, event: string): T[] {
  const got: T[] = [];
  c.on(event, (p: T) => got.push(p));
  return got;
}

const emitAck = (c: ClientSocket, event: string, payload: unknown) =>
  new Promise<Record<string, unknown>>((resolve) => c.emit(event, payload, resolve));

describe('2-modul socket (2.14, 2.17.2)', () => {
  it("ikki xodim bitta chatni ochsa bir-birini 👀 ko'radi; biri yozsa ✍️; socket uzilsa belgi yo'qoladi", async () => {
    PRESENCE.typeTtlMs = 6000;
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const a = await inbound();
    const [s1, s2] = [await open(op1.accessToken), await open(op2.accessToken)];
    const ch1 = collect<{ viewers: Array<{ userId: string }>; typers: Array<{ userId: string }> }>(
      s1,
      'presence.changed',
    );
    expect(await emitAck(s1, 'conversation.join', { clientId: a.clientId })).toMatchObject({
      ok: true,
    });
    expect(await emitAck(s2, 'conversation.join', { clientId: a.clientId })).toMatchObject({
      ok: true,
    });
    await waitFor(() => ch1.some((p) => p.viewers.length === 2));
    expect(
      ch1
        .at(-1)!
        .viewers.map((v) => v.userId)
        .sort(),
    ).toEqual([op1.userId, op2.userId].sort());

    s2.emit('presence.typing', { clientId: a.clientId, typing: true });
    await waitFor(() => ch1.some((p) => p.typers.some((t) => t.userId === op2.userId)));

    // Ro'yxatdagi qatorda ham presence (bitta pipeline).
    const l = await api().get('/api/v1/conversations').set(bearer(op1.accessToken));
    expect(l.body.items[0].presence.viewers).toHaveLength(2);

    s2.disconnect();
    await waitFor(() => {
      const last = ch1.at(-1)!;
      return last.viewers.length === 1 && last.typers.length === 0;
    });
    // Boshqa segment mijozini ochib bo'lmaydi.
    const w = await inbound({
      accountId: (
        await prisma.channelAccount.findFirstOrThrow({
          where: { externalAccountId: 'test-wholesale' },
        })
      ).id,
    });
    expect(await emitAck(s1, 'conversation.join', { clientId: w.clientId })).toMatchObject({
      ok: false,
    });
  });

  it("mas'ul almashsa eski operatorga conversation.updated (previousOwnerId bilan) boradi", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    await prisma.client.update({ where: { id: a.clientId! }, data: { ownerId: op1.userId } });
    const s1 = await open(op1.accessToken);
    const s2 = await open(op2.accessToken);
    const g1 = collect(s1, 'conversation.updated');
    const g2 = collect(s2, 'conversation.updated');
    await api()
      .post('/api/v1/clients/assign')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [a.clientId], ownerId: op2.userId, reason: 'x' });
    await waitFor(() => g1.length > 0 && g2.length > 0);
    expect(g1[0]).toMatchObject({
      clientId: a.clientId,
      ownerId: op2.userId,
      previousOwnerId: op1.userId,
    });
    expect(g2[0]).toMatchObject({ clientId: a.clientId, ownerId: op2.userId });
  });

  it("admin izohi operator socket'iga bormaydi; oddiy xabar conv xonasiga boradi", async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    const so = await open(op.accessToken);
    const sa = await open(admin.accessToken);
    await emitAck(so, 'conversation.join', { clientId: a.clientId });
    await emitAck(sa, 'conversation.join', { clientId: a.clientId });
    const go = collect<{ type: string }>(so, 'message.created');
    const ga = collect<{ type: string }>(sa, 'message.created');
    await sendAs(admin.accessToken, a.clientId!, { mode: 'ADMIN_NOTE', text: 'maxfiy' });
    await sendAs(admin.accessToken, a.clientId!, { mode: 'NOTE', text: 'ochiq' });
    await waitFor(() => ga.length === 2 && go.length === 1);
    expect(go.map((m) => m.type)).toEqual(['NOTE']);
    expect(ga.map((m) => m.type).sort()).toEqual(['ADMIN_NOTE', 'NOTE']);
  });

  it("mijoz optomga ko'chsa dona operatori ochiq chat xonasidan chiqadi (yangi xabar bormaydi)", async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    const so = await open(op.accessToken);
    expect(await emitAck(so, 'conversation.join', { clientId: a.clientId })).toMatchObject({
      ok: true,
    });
    const go = collect<{ text: string | null }>(so, 'message.created');
    await api()
      .post(`/api/v1/clients/${a.clientId}/move-segment`)
      .set(bearer(admin.accessToken))
      .send({ to: 'WHOLESALE' })
      .expect(200);
    // Optom segmentidagi admin chatni ochadi va izoh yozadi.
    const sa = await open(admin.accessToken);
    await emitAck(sa, 'segment.set', { segment: 'WHOLESALE' });
    await emitAck(sa, 'conversation.join', { clientId: a.clientId });
    const ga = collect<{ text: string | null }>(sa, 'message.created');
    // Ko'chirish hodisasining tizim izohi ham kelishi mumkin — faqat «ochiq» matnni kutamiz.
    await api()
      .post(`/api/v1/conversations/${a.clientId}/messages`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ clientMessageId: randomUUID(), mode: 'NOTE', text: 'ochiq', expectedOwnerId: null })
      .expect(201);
    await waitFor(() => ga.some((m) => m.text === 'ochiq'));
    await new Promise((r) => setTimeout(r, 200));
    expect(go.filter((m) => m.text === 'ochiq')).toEqual([]);
  });

  it("kiruvchi media tayyor bo'lganda message.updated (fayl READY) keladi", async () => {
    const op = await createAndLogin('OPERATOR');
    const buf = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#00f' } })
      .png()
      .toBuffer();
    const src = await createFileFromStream({
      stream: bufferStream(buf),
      name: 'x.png',
      purpose: 'CHAT_UPLOAD',
      maxBytes: 1e7,
      actor: { type: 'SYSTEM' },
    });
    const from = { externalId: 'media-sock' };
    const first = await inbound({ from });
    const s = await open(op.accessToken);
    await emitAck(s, 'conversation.join', { clientId: first.clientId });
    const upd = collect<{ changes: { file?: { status: string } } }>(s, 'message.updated');
    await inbound({ from, type: 'IMAGE', text: undefined, fileId: src.id });
    await waitFor(() => upd.some((u) => u.changes.file?.status === 'READY'), 5000);
  });
});
