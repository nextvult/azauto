import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Worker } from 'bullmq';
import { prisma } from '../../lib/prisma.js';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { lead } from '../../../test/crm.js';
import { startM7TestWorkers } from '../../../test/m7.js';
import { postOrder, product, seedSales } from '../../../test/sales.js';
import { trashClients } from '../clients/clients.admin.js';
import { registerGlobalSearchProvider } from './search.registry.js';

/** 7-modul: global qidiruv (7.6, 7.19 «Global qidiruv»). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startM7TestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
});

const search = (token: string, q: string, segment?: string) =>
  api()
    .get('/api/v1/search')
    .query({ q })
    .set(bearer(token))
    .set(segment ? { 'X-Segment': segment } : {});

describe('global qidiruv', () => {
  it('«али» → Ali; 1204 → number birinchi; «4567» telefon oxiri; to‘liq raqam PHONE', async () => {
    const op = await createAndLogin('OPERATOR');
    const ali = await lead({ name: 'Ali Valiyev', phones: ['+998901234567'] });
    const other = await lead({ name: 'Mijoz 1204' });
    await prisma.client.update({ where: { id: other.client.id }, data: { number: 1204 } });
    let r = await search(op.accessToken, 'али');
    expect(r.status).toBe(200);
    expect(r.body.clients).toHaveLength(1);
    expect(r.body.clients[0]).toMatchObject({
      id: ali.client.id,
      name: 'Ali Valiyev',
      primaryPhone: '+998901234567',
      matchedBy: 'TEXT',
    });
    r = await search(op.accessToken, '1204');
    expect(r.body.clients[0]).toMatchObject({
      id: other.client.id,
      number: 1204,
      matchedBy: 'NUMBER',
    });
    r = await search(op.accessToken, '4567');
    expect(r.body.clients.map((c: { id: string }) => c.id)).toContain(ali.client.id);
    r = await search(op.accessToken, '+998 (90) 123-45-67');
    expect(r.body.clients[0]).toMatchObject({ id: ali.client.id, matchedBy: 'PHONE' });
    expect(r.body.orders).toEqual([]);
  });

  it('1 belgili so‘rov tooShort; q yo‘q → 400; ruxsatsiz rol → 403', async () => {
    const op = await createAndLogin('OPERATOR');
    const r = await search(op.accessToken, 'a');
    expect(r.body).toEqual({ tooShort: true, clients: [], orders: [] });
    const none = await api().get('/api/v1/search').set(bearer(op.accessToken));
    expect(none.body.tooShort).toBe(true);
    const long = await search(op.accessToken, 'a'.repeat(201));
    expect(long.status).toBe(400);
    expect((await api().get('/api/v1/search?q=ali')).status).toBe(401);
    // Hamma CRM rolida `search.global` bor; ruxsatsiz holat to'plamdan vaqtincha olib tashlab tekshiriladi.
    const { ROLE_PERMISSIONS } = await import('@azauto/shared');
    const set = ROLE_PERMISSIONS.OPERATOR as Set<string>;
    set.delete('search.global');
    try {
      expect((await search(op.accessToken, 'ali')).status).toBe(403);
    } finally {
      set.add('search.global');
    }
  });

  it('8 mijoz va 4 buyurtmadan oshmaydi; Z123 → aniq 123 birinchi, keyin so‘nggilari; «ali» buyurtma qidirmaydi', async () => {
    const a = await createAndLogin('ADMIN');
    for (let i = 0; i < 10; i += 1) await lead({ name: `Ali ${i}` });
    const p = await product({ retailPrice: '10', stock: '100' });
    const c = (await lead({ name: 'Xaridor' })).client.id;
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const o = await postOrder(a.accessToken, {
        clientId: c,
        items: [{ productId: p.id, quantity: '1' }],
      });
      expect(o.status).toBe(201);
      ids.push(o.body.id);
    }
    const numbers = [123, 1230, 1231, 1232, 1233, 4123];
    for (let i = 0; i < 6; i += 1) {
      await prisma.order.update({ where: { id: ids[i]! }, data: { number: 900_000 + i } });
    }
    for (let i = 0; i < 6; i += 1) {
      await prisma.order.update({ where: { id: ids[i]! }, data: { number: numbers[i]! } });
    }
    let r = await search(a.accessToken, 'Z123');
    expect(r.body.orders.map((o: { number: number }) => o.number)).toEqual([123, 1233, 1232, 1231]);
    expect(r.body.orders[0]).toMatchObject({
      clientId: c,
      clientName: 'Xaridor',
      totalUzs: '10.00',
    });
    r = await search(a.accessToken, '#123');
    expect(r.body.orders[0].number).toBe(123);
    // Noldan boshlangan raqam hech bir buyurtmaga mos emas (`0` hammasini qaytarmaydi).
    expect((await search(a.accessToken, 'Z0')).body.orders).toEqual([]);
    expect((await search(a.accessToken, '0123')).body.orders).toEqual([]);
    r = await search(a.accessToken, 'ali');
    expect(r.body.clients).toHaveLength(8);
    expect(r.body.orders).toEqual([]);
  });

  it('boshqa segment, o‘chirilgan mijoz va bekor qilingan buyurtma chiqmaydi; % va _ oddiy belgi', async () => {
    const a = await createAndLogin('ADMIN');
    await lead({ name: 'Ali Optom', segment: 'WHOLESALE' });
    const del = await lead({ name: 'Ali Ochirilgan' });
    await trashClients(actorFor(a.user, 'RETAIL'), [del.client.id]);
    await lead({ name: 'Ali Dona' });
    let r = await search(a.accessToken, 'ali');
    expect(r.body.clients.map((x: { name: string }) => x.name)).toEqual(['Ali Dona']);
    r = await search(a.accessToken, 'ali', 'WHOLESALE');
    expect(r.body.clients.map((x: { name: string }) => x.name)).toEqual(['Ali Optom']);
    // `_` va `%` joker emas: «a_i» «ali» ni topmaydi.
    expect((await search(a.accessToken, 'a_i')).body.clients).toEqual([]);
    expect((await search(a.accessToken, 'a%i')).body.clients).toEqual([]);

    const p = await product({ retailPrice: '10', stock: '100' });
    const c = (await lead({ name: 'Xaridor' })).client.id;
    const o = await postOrder(a.accessToken, {
      clientId: c,
      items: [{ productId: p.id, quantity: '1' }],
    });
    await prisma.order.update({ where: { id: o.body.id }, data: { number: 7001 } });
    expect((await search(a.accessToken, '7001')).body.orders).toHaveLength(1);
    const cancel = await api()
      .post(`/api/v1/orders/${o.body.id}/cancel`)
      .set(bearer(a.accessToken))
      .send({ reason: 'test', version: o.body.version });
    expect(cancel.status).toBe(200);
    r = await search(a.accessToken, '7001');
    expect(r.body.orders).toEqual([]);
  });

  it('operator orders.readAll bo‘lmasa faqat o‘z sotuvini ko‘radi; provayder registri qo‘shimcha maydon beradi', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '10', stock: '100' });
    const c = (await lead({ name: 'Xaridor' })).client.id;
    const own = await postOrder(op.accessToken, {
      clientId: c,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const foreign = await postOrder(a.accessToken, {
      clientId: c,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(own.status, JSON.stringify(own.body)).toBe(201);
    // Bir xonali raqam `tooShort` bo'lardi — aniq raqamlar beriladi.
    await prisma.order.update({ where: { id: own.body.id }, data: { number: 5001 } });
    await prisma.order.update({ where: { id: foreign.body.id }, data: { number: 6001 } });
    own.body.number = 5001;
    foreign.body.number = 6001;
    expect((await search(op.accessToken, String(own.body.number))).body.orders).toHaveLength(1);
    expect((await search(op.accessToken, String(foreign.body.number))).body.orders).toEqual([]);
    expect((await search(a.accessToken, String(foreign.body.number))).body.orders).toHaveLength(1);

    const off = registerGlobalSearchProvider({
      key: 'catalog',
      search: ({ qn }) => Promise.resolve([{ id: 'p1', qn }]),
    });
    const bad = registerGlobalSearchProvider({
      key: 'broken',
      search: () => Promise.reject(new Error('xato')),
    });
    try {
      expect(() =>
        registerGlobalSearchProvider({ key: 'catalog', search: () => Promise.resolve([]) }),
      ).toThrow();
      expect(() =>
        registerGlobalSearchProvider({ key: 'clients', search: () => Promise.resolve([]) }),
      ).toThrow();
      const r = await search(op.accessToken, 'Kolodka');
      expect(r.status).toBe(200);
      expect(r.body.catalog).toEqual([{ id: 'p1', qn: 'kolodka' }]);
      expect(r.body.broken).toEqual([]);
    } finally {
      off();
      bad();
    }
  });

  it('tezlik cheklovi: 10 soniyada 31-so‘rov → 429', async () => {
    const op = await createAndLogin('OPERATOR');
    for (let i = 0; i < 30; i += 1) expect((await search(op.accessToken, 'ab')).status).toBe(200);
    const r = await search(op.accessToken, 'ab');
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('RATE_LIMITED');
  });
});
