import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeSocket, initSocket } from '../src/lib/socket.js';
import { resolveSegment } from '../src/modules/auth/segment.js';
import { authenticateAccessToken } from '../src/modules/auth/session.service.js';
import {
  api,
  bearer,
  createAndLogin,
  createUser,
  DEFAULT_PASSWORD,
  login,
  waitFor,
} from './helpers.js';

let server: HttpServer;
let url: string;
const clients: ClientSocket[] = [];

beforeAll(async () => {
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
      if (!id.permissions.has('segment.switch')) return null;
      const seg = await resolveSegment(id.role, id.permissions, requested);
      return seg === requested ? seg : null;
    },
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const c of clients) c.disconnect();
  await closeSocket();
});

function open(token: string, segment?: string): ClientSocket {
  const c = connect(url, {
    auth: { token, segment },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  clients.push(c);
  return c;
}

const connected = (c: ClientSocket) =>
  new Promise<void>((resolve, reject) => {
    c.once('connect', () => resolve());
    c.once('connect_error', reject);
  });

describe('Socket.IO (A.9, 0.6.7)', () => {
  it("noto'g'ri token bilan ulanish rad etiladi", async () => {
    const c = open('bad-token');
    const err = await new Promise<Error & { data?: { code?: string } }>((r) =>
      c.once('connect_error', r),
    );
    expect(err.data?.code).toBe('AUTH_TOKEN_INVALID');
  });

  it('boshqa qurilmadan kirilsa eski socket session.revoked { reason: REPLACED } oladi va uziladi', async () => {
    const u = await createUser({ role: 'OPERATOR' });
    const first = await login(u.login, DEFAULT_PASSWORD, 'WEB');
    const c = open(first.accessToken);
    await connected(c);

    const revoked = new Promise<{ reason: string }>((r) => c.once('session.revoked', r));
    const disconnected = new Promise<string>((r) => c.once('disconnect', r));
    await login(u.login, DEFAULT_PASSWORD, 'WEB');
    expect(await revoked).toEqual({ reason: 'REPLACED' });
    expect(await disconnected).toBe('io server disconnect');
  });

  it('settings.updated hodisasi hammaga boradi', async () => {
    const admin = await createAndLogin('ADMIN');
    const c = open(admin.accessToken);
    await connected(c);
    const got = new Promise<{ keys: string[] }>((r) => c.once('settings.updated', r));
    await api()
      .patch('/api/v1/settings')
      .set(bearer(admin.accessToken))
      .send({ items: [{ key: 'company.name', value: 'Z' }] });
    expect(await got).toEqual({ keys: ['company.name'] });
  });

  it("segment.set: admin almashtira oladi, operator yo'q (F.16.3)", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const a = open(admin.accessToken);
    const o = open(op.accessToken);
    await Promise.all([connected(a), connected(o)]);
    const ackA = await a.emitWithAck('segment.set', { segment: 'WHOLESALE' });
    expect(ackA).toEqual({ ok: true, segment: 'WHOLESALE' });
    const ackO = await o.emitWithAck('segment.set', { segment: 'WHOLESALE' });
    expect(ackO).toMatchObject({ ok: false });
    await waitFor(() => a.connected && o.connected);
  });
});
