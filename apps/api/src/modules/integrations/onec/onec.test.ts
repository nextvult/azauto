import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin } from '../../../../test/helpers.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { prisma } from '../../../lib/prisma.js';
import { products } from '../../sales/sales.contract.js';
import { updateSettings } from '../../settings/settings.service.js';
import { fakeResponse } from '../core/http.js';
import { createIntegration } from '../core/integrations.service.js';
import { onecTick, runOneCSync } from './sync.js';

beforeAll(() => {
  startIntegrationTestWorkers();
});
const restores: Array<() => void> = [];
afterEach(() => {
  while (restores.length) restores.pop()!();
});

async function seedOneC() {
  await createIntegration(
    {
      kind: 'ONEC',
      name: '1C',
      status: 'CONNECTED',
      config: {
        baseUrl: 'https://onec.example',
        endpoints: { products: '/products', vehicles: '/vehicles' },
      },
      secrets: { login: 'crm', password: 'p' },
    },
    SYSTEM_ACTOR,
  );
}

const enable = () =>
  updateSettings([{ key: 'onec.enabled', value: true, scope: 'GLOBAL' }], { actorId: null });

const item = (n: number) => ({
  externalId: `x${n}`,
  code: `C-${n}`,
  name: `Tovar ${n}`,
  retailPrice: '1000',
});

describe('1C (9.18)', () => {
  it("o'chiq: status ishlaydi, sync/test → 409 ONEC_DISABLED, taymer so'rov qilmaydi; 401/403/400", async () => {
    await seedOneC();
    const f = fakeHttp(() => fakeResponse(200, { items: [] }));
    restores.push(f.restore, setMode('live'));
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    expect((await api().get('/api/v1/integrations/onec/status')).status).toBe(401);
    expect(
      (await api().get('/api/v1/integrations/onec/status').set(bearer(op.accessToken))).status,
    ).toBe(403);
    const st = await api().get('/api/v1/integrations/onec/status').set(bearer(admin.accessToken));
    expect(st.status).toBe(200);
    expect(st.body).toMatchObject({ enabled: false, connected: true });
    const s = await api()
      .post('/api/v1/integrations/onec/sync')
      .set(bearer(admin.accessToken))
      .send({ kind: 'PRODUCTS' });
    expect(s.status).toBe(409);
    expect(s.body.error.code).toBe('ONEC_DISABLED');
    const bad = await api()
      .post('/api/v1/integrations/onec/sync')
      .set(bearer(admin.accessToken))
      .send({ kind: 'X' });
    expect(bad.status).toBe(400);
    const t = await api().post('/api/v1/integrations/onec/test').set(bearer(admin.accessToken));
    expect(t.body.error.code).toBe('ONEC_DISABLED');
    expect(await onecTick()).toEqual({ ran: [] });
    expect(f.calls).toHaveLength(0);
    expect(await prisma.oneCSyncRun.count()).toBe(0);
  });

  it("yoqiq: sahifalab o'qiydi, to'liq sinxrondan keyin yo'qolgan tovar o'chadi", async () => {
    await seedOneC();
    await enable();
    restores.push(setMode('live'));
    const f = fakeHttp((req) => {
      const page = Number(new URL(req.url).searchParams.get('page'));
      expect(req.headers!.Authorization).toMatch(/^Basic /);
      return fakeResponse(
        200,
        page === 1
          ? { items: [item(1), item(2)], hasMore: true }
          : { items: [item(3)], hasMore: false },
      );
    });
    restores.push(f.restore);
    // Avvalgi sinxrondan qolgan, endi 1C'da yo'q tovar.
    await products.upsertFromExternal([item(9)]);
    const r = await runOneCSync('PRODUCTS');
    expect(r.status).toBe('OK');
    const run = await prisma.oneCSyncRun.findUniqueOrThrow({ where: { id: r.runId } });
    expect(run.counts).toMatchObject({ created: 3, removed: 1 });
    expect(await prisma.product.count({ where: { source: 'ONE_C', deletedAt: null } })).toBe(3);
  });

  it("xato bilan tugasa hech narsa o'chirilmaydi (FAILED)", async () => {
    await seedOneC();
    await enable();
    restores.push(setMode('live'));
    await products.upsertFromExternal([item(9)]);
    const f = fakeHttp((req) => {
      const page = Number(new URL(req.url).searchParams.get('page'));
      return page === 1
        ? fakeResponse(200, { items: [item(1)], hasMore: true })
        : fakeResponse(500, {});
    });
    restores.push(f.restore);
    const r = await runOneCSync('PRODUCTS');
    expect(r.status).toBe('FAILED');
    const run = await prisma.oneCSyncRun.findUniqueOrThrow({ where: { id: r.runId } });
    expect(run.error).toBe('ONEC_UNREACHABLE');
    expect(await prisma.product.count({ where: { source: 'ONE_C', deletedAt: null } })).toBe(2);
  });

  it("sandbox'da yoqiq bo'lsa ham tashqi so'rov ketmaydi", async () => {
    await seedOneC();
    await enable();
    const f = fakeHttp(() => fakeResponse(200, { items: [] }), { forceLive: false });
    restores.push(f.restore);
    const r = await runOneCSync('VEHICLES');
    expect(r.status).toBe('FAILED');
    expect(f.calls).toHaveLength(0);
  });
});
