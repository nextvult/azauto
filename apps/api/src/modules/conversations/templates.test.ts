import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { inbound, seedConv, startConvWorkers } from '../../../test/conv.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { prisma } from '../../lib/prisma.js';
import { registerTemplateVariable } from './hooks.js';

beforeAll(() => {
  startConvWorkers();
});
beforeEach(seedConv);

const create = (token: string, body: Record<string, unknown>) =>
  api().post('/api/v1/templates').set(bearer(token)).send(body);

describe('tayyor javoblar (2.12)', () => {
  it('takror buyruq → 409 (segment null boshqa hamma bilan); operator yarata olmaydi (403)', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const a = await create(admin.accessToken, {
      command: '/Salom',
      name: 'Salom',
      textUz: 'Assalomu alaykum',
    });
    expect(a.status).toBe(201);
    expect(a.body.command).toBe('salom');
    const dup = await create(admin.accessToken, {
      command: 'salom',
      name: 'X',
      textUz: 'x',
      segment: 'RETAIL',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('TEMPLATE_COMMAND_TAKEN');
    // Turli segmentlarda bir xil buyruq mumkin.
    expect(
      (
        await create(admin.accessToken, {
          command: 'narx',
          name: 'N',
          textUz: 'n',
          segment: 'RETAIL',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await create(admin.accessToken, {
          command: 'narx',
          name: 'N',
          textUz: 'n',
          segment: 'WHOLESALE',
        })
      ).status,
    ).toBe(201);
    expect(
      (await create(admin.accessToken, { command: 'narx', name: 'N', textUz: 'n' })).status,
    ).toBe(409);
    expect((await create(admin.accessToken, { command: 'bosh', name: 'B' })).body.error.code).toBe(
      'TEMPLATE_TEXT_REQUIRED',
    );
    expect(
      (await create(admin.accessToken, { command: 'a b', name: 'B', textUz: 'x' })).status,
    ).toBe(400);
    expect((await create(op.accessToken, { command: 'op', name: 'O', textUz: 'x' })).status).toBe(
      403,
    );

    // Parallel saqlashda ham takror bo'lmaydi.
    const par = await Promise.all(
      Array.from({ length: 5 }, () =>
        create(admin.accessToken, { command: 'parallel', name: 'P', textUz: 'p' }),
      ),
    );
    expect(par.filter((r) => r.status === 201)).toHaveLength(1);

    const list = await api().get('/api/v1/templates').set(bearer(op.accessToken));
    expect(list.body.items.map((t: { command: string }) => t.command)).toEqual([
      'salom',
      'narx',
      'parallel',
    ]);
  });

  it("render: {client} raqamli ism → «mijoz», {mashina} yo'q → «mashinangiz»; ruscha → textRu, bo'sh bo'lsa textUz", async () => {
    const admin = await createAndLogin('ADMIN');
    const t = await create(admin.accessToken, {
      command: 'salom',
      name: 'S',
      textUz: 'Salom {client}! {mashina} uchun. {operator}. {buyurtma} {nomalum}',
      textRu: 'Здравствуйте, {client}',
    });
    const ru = await create(admin.accessToken, {
      command: 'faqatuz',
      name: 'U',
      textUz: 'Faqat {client}',
    });
    const a = await inbound({
      from: { externalId: 'r1', phone: '+998901234567', displayName: '+998 90 123 45 67' },
    });
    await prisma.client.update({ where: { id: a.clientId! }, data: { name: '998901234567' } });
    const r = await api()
      .post(`/api/v1/templates/${t.body.id}/render`)
      .set(bearer(admin.accessToken))
      .send({ clientId: a.clientId });
    expect(r.status).toBe(200);
    const admin1 = await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } });
    expect(r.body).toEqual({
      text: `Salom mijoz! mashinangiz uchun. ${admin1.name}.  {nomalum}`,
      locale: 'uz',
      missing: ['buyurtma'],
    });
    await prisma.client.update({
      where: { id: a.clientId! },
      data: { locale: 'ru', name: 'Иван' },
    });
    await prisma.clientVehicle.create({
      data: { clientId: a.clientId!, model: 'Cobalt', year: 2020 },
    });
    const r2 = await api()
      .post(`/api/v1/templates/${t.body.id}/render`)
      .set(bearer(admin.accessToken))
      .send({ clientId: a.clientId });
    expect(r2.body).toMatchObject({ text: 'Здравствуйте, Иван', locale: 'ru' });
    const r3 = await api()
      .post(`/api/v1/templates/${ru.body.id}/render`)
      .set(bearer(admin.accessToken))
      .send({ clientId: a.clientId });
    expect(r3.body.text).toBe('Faqat Иван');

    registerTemplateVariable('buyurtma', async () => 'Z1042');
    const r4 = await api()
      .post(`/api/v1/templates/${t.body.id}/render`)
      .set(bearer(admin.accessToken))
      .send({ clientId: a.clientId });
    expect(r4.body.missing).toEqual([]);
  });

  it("PATCH version bilan, tartib, o'chirish (Message.templateId → null)", async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await create(admin.accessToken, { command: 'a', name: 'A', textUz: 'a' });
    const b = await create(admin.accessToken, { command: 'b', name: 'B', textUz: 'b' });
    const p = await api()
      .patch(`/api/v1/templates/${a.body.id}`)
      .set(bearer(admin.accessToken))
      .send({ name: 'A2', version: 0 });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ name: 'A2', version: 1 });
    const stale = await api()
      .patch(`/api/v1/templates/${a.body.id}`)
      .set(bearer(admin.accessToken))
      .send({ name: 'A3', version: 0 });
    expect(stale.status).toBe(409);
    await api()
      .put('/api/v1/templates/order')
      .set(bearer(admin.accessToken))
      .send({ ids: [b.body.id, a.body.id] })
      .expect(204);
    const list = await api().get('/api/v1/templates').set(bearer(admin.accessToken));
    expect(list.body.items.map((t: { command: string }) => t.command)).toEqual(['b', 'a']);
    await api().delete(`/api/v1/templates/${a.body.id}`).set(bearer(admin.accessToken)).expect(204);
    expect(
      (await api().delete(`/api/v1/templates/${a.body.id}`).set(bearer(admin.accessToken))).status,
    ).toBe(404);
  });
});
