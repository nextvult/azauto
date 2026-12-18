import type { Worker } from 'bullmq';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { closeSocket, initSocket } from '../src/lib/socket.js';
import { resolveSegment } from '../src/modules/auth/segment.js';
import { authenticateAccessToken } from '../src/modules/auth/session.service.js';
import { api, bearer, createAndLogin, waitFor } from './helpers.js';
import { customer, product, seedSales, startSalesTestWorkers } from './sales.js';

/** 4-modul: prays-list worker'da tayyorlanadi, `pricelist.ready` faqat so'ragan xodimga (4.13). */

/** PDF Chromium talab qiladi: `vitest.config.ts` topa olmasa `PDF_CHROMIUM_PATH` bo'lmaydi. */
const HAS_CHROMIUM = !!process.env.PDF_CHROMIUM_PATH;

let server: HttpServer;
let url: string;
let workers: Worker[] = [];
const clients: ClientSocket[] = [];

beforeAll(async () => {
  workers = startSalesTestWorkers();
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
  await Promise.all(workers.map((w) => w.close()));
  await closeSocket();
});

beforeEach(async () => {
  await seedSales();
});

function open(token: string): Promise<ClientSocket> {
  const c = connect(url, {
    auth: { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  clients.push(c);
  return new Promise((resolve, reject) => {
    c.once('connect', () => resolve(c));
    c.once('connect_error', reject);
  });
}

function collect(c: ClientSocket, event: string) {
  const got: unknown[] = [];
  c.on(event, (p: unknown) => got.push(p));
  return got;
}

describe('Prays-list (4.13)', () => {
  it("0 tovar → 400 PRICELIST_EMPTY; operator yuklay olmaydi (403); noto'g'ri format → 400", async () => {
    const op = await createAndLogin('OPERATOR');
    const clientId = await customer();
    const r = await api()
      .post(`/api/v1/clients/${clientId}/price-lists`)
      .set(bearer(op.accessToken))
      .send({});
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('PRICELIST_EMPTY');
    const bad = await api()
      .post(`/api/v1/clients/${clientId}/price-lists`)
      .set(bearer(op.accessToken))
      .send({ format: 'DOC' });
    expect(bad.status).toBe(400);
    const up = await api()
      .post('/api/v1/price-lists/uploaded')
      .set(bearer(op.accessToken))
      .attach('file', Buffer.from('x'), 'p.pdf');
    expect(up.status).toBe(403);
  });

  it.skipIf(!HAS_CHROMIUM)(
    "XLSX va PDF worker'da tayyorlanadi; pricelist.ready faqat so'ragan xodimga keladi",
    async () => {
      const op1 = await createAndLogin('OPERATOR');
      const op2 = await createAndLogin('OPERATOR');
      for (let i = 0; i < 120; i++)
        await product({ name: `Tovar ${i}`, stock: '1', brandName: i % 2 ? 'TRW' : 'Brembo' });
      await product({ name: 'Yashirin', isHidden: true });
      const clientId = await customer({ name: 'Anvar' });
      const [s1, s2] = await Promise.all([open(op1.accessToken), open(op2.accessToken)]);
      const [g1, g2] = [collect(s1, 'pricelist.ready'), collect(s2, 'pricelist.ready')];
      const cnt = await api()
        .post(`/api/v1/clients/${clientId}/price-lists/count`)
        .set(bearer(op1.accessToken))
        .send({});
      expect(cnt.body.count).toBe(120);
      const x = await api()
        .post(`/api/v1/clients/${clientId}/price-lists`)
        .set(bearer(op1.accessToken))
        .send({ format: 'XLSX' });
      expect(x.status).toBe(202);
      const p = await api()
        .post(`/api/v1/clients/${clientId}/price-lists`)
        .set(bearer(op1.accessToken))
        .send({ format: 'PDF' });
      expect(p.status).toBe(202);
      const early = await api()
        .get(`/api/v1/price-lists/${p.body.id}/download`)
        .set(bearer(op1.accessToken));
      expect([302, 409]).toContain(early.status);
      await waitFor(() => g1.length === 2, 30_000);
      expect(g2).toHaveLength(0);
      const rows = await prisma.priceListFile.findMany({ where: { clientId } });
      const files = await prisma.file.findMany({
        where: { id: { in: rows.map((r) => r.fileId!) } },
      });
      for (const r of rows) {
        expect(r.status).toBe('DONE');
        expect(r.itemCount).toBe(120);
      }
      for (const f of files) expect(Number(f.sizeBytes)).toBeGreaterThan(1000);
      expect(files.map((f) => f.mime).sort()).toEqual([
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ]);
      const dl = await api()
        .get(`/api/v1/price-lists/${x.body.id}/download`)
        .set(bearer(op1.accessToken));
      expect(dl.status).toBe(302);
      const list = await api()
        .get(`/api/v1/clients/${clientId}/price-lists`)
        .set(bearer(op1.accessToken));
      expect(list.body.items).toHaveLength(2);
    },
    60_000,
  );
});
