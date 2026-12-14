import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeSocket, initSocket } from '../src/lib/socket.js';
import { resolveSegment } from '../src/modules/auth/segment.js';
import { authenticateAccessToken } from '../src/modules/auth/session.service.js';
import { createAndLogin } from './helpers.js';
import { lead, seedCrm } from './crm.js';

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

beforeEach(seedCrm);

function collect(c: ClientSocket, event: string) {
  const got: unknown[] = [];
  c.on(event, (p: unknown) => got.push(p));
  return got;
}

const settle = () => new Promise((r) => setTimeout(r, 150));

describe('1-modul socket hodisalari (S.4.2, A.9)', () => {
  it("operator faqat o'zi ko'ra oladigan yozuv hodisasini oladi (mas'uli o'zi yoki mas'ulsiz)", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const [c1, c2, ca] = [open(op1.accessToken), open(op2.accessToken), open(admin.accessToken)];
    await Promise.all([connected(c1), connected(c2), connected(ca)]);
    const [g1, g2, ga] = [c1, c2, ca].map((c) => collect(c, 'deal.created'));

    const owned = await lead({ defaultOwnerId: op1.userId });
    await settle();
    expect(g1).toEqual([
      expect.objectContaining({ dealId: owned.deal!.id, version: expect.any(Number) }),
    ]);
    expect(g2).toEqual([]);
    expect(ga).toHaveLength(1);

    const unowned = await lead();
    await settle();
    for (const g of [g1!, g2!, ga!]) {
      expect(g.at(-1)).toMatchObject({ dealId: unowned.deal!.id, segment: 'RETAIL' });
    }
    // Optom segmenti hodisasi Dona operatoriga bormaydi.
    await lead({ segment: 'WHOLESALE' });
    await settle();
    expect(g2).toHaveLength(1);
  });
});
