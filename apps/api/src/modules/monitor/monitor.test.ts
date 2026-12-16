import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Worker } from 'bullmq';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import {
  cleanupReport,
  registerCleanupJob,
  registerHealthCheck,
  type HealthCheck,
} from '../../lib/registries.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { startM7TestWorkers } from '../../../test/m7.js';
import { seedSales } from '../../../test/sales.js';
import { coreCleanup } from './checks/core.js';
import {
  applyResults,
  HEARTBEAT_KEY,
  monitorConfig,
  runMonitor,
  runOneCheck,
  watchdogTick,
  writeHeartbeat,
} from './monitor.service.js';

/** 7-modul: tizim holati (7.7, 7.19 «Tizim holati»). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startM7TestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
  // Chromium tekshiruvi har testda ishlamasin: natija keshda.
  await redis.set('monitor:print-engine', JSON.stringify({ status: 'OK', code: 'OK' }), 'EX', 3600);
});
const offs: Array<() => void> = [];
afterEach(() => {
  offs.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
});

function check(over: Partial<HealthCheck> & { key: string }): HealthCheck {
  const c: HealthCheck = {
    group: 'integrations',
    external: false,
    ignorable: true,
    run: () => Promise.resolve({ status: 'OK', code: 'OK' }),
    ...over,
  };
  offs.push(registerHealthCheck(c));
  return c;
}

const row = (key: string, status: 'OK' | 'WARN' | 'CRIT', subject = '') => ({
  key,
  subject,
  group: 'integrations',
  status,
  code: status === 'OK' ? 'OK' : 'X_' + status,
  params: null,
});

describe('tizim holati: registr va bajarish', () => {
  it('bir key bilan ikki tekshiruv → xato', () => {
    check({ key: 'test.dup' });
    expect(() =>
      registerHealthCheck({
        key: 'test.dup',
        group: 'core',
        external: false,
        ignorable: false,
        run: () => Promise.resolve({ status: 'OK', code: 'OK' }),
      }),
    ).toThrow(/allaqachon/);
  });

  it('xato tashlagan → WARN/CHECK_ERROR, boshqalari to‘xtamaydi; vaqtdan oshgani to‘xtatiladi', async () => {
    check({ key: 'test.boom', run: () => Promise.reject(new Error('boom')) });
    check({
      key: 'test.slow',
      timeoutMs: 80,
      run: () => new Promise((r) => setTimeout(() => r({ status: 'OK', code: 'OK' }), 5000)),
    });
    check({
      key: 'test.ok',
      run: () => Promise.resolve({ status: 'OK', code: 'OK', params: { n: 1 } }),
    });
    const t0 = Date.now();
    await runMonitor();
    expect(Date.now() - t0).toBeLessThan(4000);
    const st = await prisma.monitorState.findMany({
      where: { key: { startsWith: 'test.' } },
      orderBy: { key: 'asc' },
    });
    expect(st.map((s) => [s.key, s.status, s.code, s.params])).toEqual([
      ['test.boom', 'WARN', 'CHECK_ERROR', { reason: 'ERROR' }],
      ['test.ok', 'OK', 'OK', { n: 1 }],
      ['test.slow', 'WARN', 'CHECK_ERROR', { reason: 'TIMEOUT' }],
    ]);
    // Standart vaqt chegarasi 10 s.
    expect(monitorConfig.defaultTimeoutMs).toBe(10_000);
    // Ro'yxatdan chiqarilgan tekshiruv yozuvi keyingi ishda o'chadi.
    offs.splice(0).forEach((f) => f());
    await runMonitor();
    expect(await prisma.monitorState.count({ where: { key: { startsWith: 'test.' } } })).toBe(0);
  });

  it('EXTERNAL o‘chirilganda tashqi tekshiruv chaqirilmaydi (OFF)', async () => {
    const run = vi.fn(() => Promise.resolve({ status: 'OK' as const, code: 'OK' }));
    const c = check({ key: 'test.ext', external: true, run });
    vi.spyOn(monitorConfig, 'externalEnabled').mockReturnValue(false);
    expect(await runOneCheck(c)).toEqual([
      {
        key: 'test.ext',
        group: 'integrations',
        subject: '',
        status: 'OFF',
        code: 'EXTERNAL_DISABLED',
        params: null,
      },
    ]);
    expect(run).not.toHaveBeenCalled();
    vi.spyOn(monitorConfig, 'externalEnabled').mockReturnValue(true);
    expect((await runOneCheck(c))[0]!.status).toBe('OK');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('/api/v1/health tashqi tekshiruvsiz va 1 s dan tez', async () => {
    const run = vi.fn(() => Promise.resolve({ status: 'OK' as const, code: 'OK' }));
    check({ key: 'test.ext2', external: true, run });
    const t0 = Date.now();
    const r = await api().get('/api/v1/health');
    expect(r.status).toBe(200);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(run).not.toHaveBeenCalled();
    expect(Object.keys(r.body).sort()).toEqual(['db', 'redis', 'status']);
  });
});

describe('tizim holati: ogohlantirish', () => {
  it('CRIT → 1 xabar; 12 soat ichida yana CRIT → yo‘q; yo‘qolib qaytsa → yangi; WARN xabar bermaydi', async () => {
    check({ key: 'test.sms' });
    const spy = vi.spyOn(domainEvents, 'emit');
    const raised = () => spy.mock.calls.filter((c) => c[0] === 'monitor.alert_raised').length;
    const t = Date.now();
    await applyResults([row('test.sms', 'CRIT')], new Date(t));
    expect(raised()).toBe(1);
    await applyResults([row('test.sms', 'CRIT')], new Date(t + 60_000));
    await applyResults([row('test.sms', 'CRIT')], new Date(t + 11 * 3600_000));
    expect(raised()).toBe(1);
    // 12 soatdan keyin yana xabar.
    await applyResults([row('test.sms', 'CRIT')], new Date(t + 12 * 3600_000 + 1000));
    expect(raised()).toBe(2);
    await applyResults([row('test.sms', 'OK')], new Date(t + 13 * 3600_000));
    expect(spy.mock.calls.filter((c) => c[0] === 'monitor.alert_resolved')).toHaveLength(1);
    await applyResults([row('test.sms', 'CRIT')], new Date(t + 13 * 3600_000 + 1000));
    expect(raised()).toBe(3);
    await applyResults([row('test.sms', 'WARN', 'a')], new Date(t + 14 * 3600_000));
    expect(raised()).toBe(3);
    // `since` holat o'zgarmasa saqlanadi.
    const s = await prisma.monitorState.findUniqueOrThrow({
      where: { key_subject: { key: 'test.sms', subject: '' } },
    });
    expect(s.since.getTime()).toBe(t + 13 * 3600_000 + 1000);
  });

  it('parallel ikki CRIT yozuvi bitta xabar beradi', async () => {
    check({ key: 'test.race' });
    const spy = vi.spyOn(domainEvents, 'emit');
    const now = new Date();
    await Promise.all([
      applyResults([row('test.race', 'CRIT')], now),
      applyResults([row('test.race', 'CRIT')], now),
    ]);
    expect(spy.mock.calls.filter((c) => c[0] === 'monitor.alert_raised')).toHaveLength(1);
  });

  it('ignorable:false → 409; ignorelangan → OFF va xabar yo‘q; qayta yoqilsa kuzatiladi; 403 va 400', async () => {
    check({ key: 'test.fixed', ignorable: false });
    check({ key: 'test.ign', run: () => Promise.resolve({ status: 'CRIT', code: 'BAD' }) });
    const a = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const put = (token: string, body: Record<string, unknown>) =>
      api().put('/api/v1/system/status/ignore').set(bearer(token)).send(body);
    expect((await put(a.accessToken, { key: 'test.fixed', ignored: true })).status).toBe(409);
    expect((await put(a.accessToken, { key: 'test.fixed', ignored: true })).body.error.code).toBe(
      'MONITOR_NOT_IGNORABLE',
    );
    expect((await put(a.accessToken, { key: 'nope.nope', ignored: true })).status).toBe(404);
    expect((await put(a.accessToken, { key: 'test.ign' })).status).toBe(400);
    expect((await put(op.accessToken, { key: 'test.ign', ignored: true })).status).toBe(403);
    // monitor.ignored to'g'ridan-to'g'ri sozlamalar API'si bilan yozilmaydi.
    const direct = await api()
      .patch('/api/v1/settings')
      .set(bearer(a.accessToken))
      .send({ items: [{ key: 'monitor.ignored', scope: 'GLOBAL', value: ['test.ign'] }] });
    expect(direct.status).toBe(400);
    expect(JSON.stringify(direct.body)).toContain('NOT_WRITABLE');
    // `DELETE /settings/:key` (standartga qaytarish) ham kuzatmaslik ro'yxatini tozalay olmaydi.
    const reset = await api().delete('/api/v1/settings/monitor.ignored').set(bearer(a.accessToken));
    expect(reset.status).toBe(400);
    expect(JSON.stringify(reset.body)).toContain('NOT_WRITABLE');

    const spy = vi.spyOn(domainEvents, 'emit');
    const ok = await put(a.accessToken, { key: 'test.ign', ignored: true });
    expect(ok.status).toBe(200);
    expect(ok.body.ignored).toEqual(['test.ign']);
    await runMonitor();
    expect(
      spy.mock.calls.filter(
        (c) =>
          c[0] === 'monitor.alert_raised' && (c[1] as { checkKey: string }).checkKey === 'test.ign',
      ),
    ).toHaveLength(0);
    const st = await api().get('/api/v1/system/status').set(bearer(a.accessToken));
    expect(st.body.items.find((x: { key: string }) => x.key === 'test.ign')).toMatchObject({
      status: 'OFF',
      code: 'IGNORED',
      ignored: true,
    });
    expect((await put(a.accessToken, { key: 'test.ign', ignored: false })).body.ignored).toEqual(
      [],
    );
    await runMonitor();
    expect(
      spy.mock.calls.filter(
        (c) =>
          c[0] === 'monitor.alert_raised' && (c[1] as { checkKey: string }).checkKey === 'test.ign',
      ),
    ).toHaveLength(1);
    expect(
      await prisma.auditLog.count({
        where: { action: 'setting.update', entityId: 'monitor.ignored|GLOBAL' },
      }),
    ).toBe(2);
  });
});

describe('tizim holati: worker va o‘qish', () => {
  it('worker to‘xtasa core.worker = CRIT (jonli) va stale; watchdog 3 daqiqada ogohlantiradi', async () => {
    const a = await createAndLogin('ADMIN');
    await writeHeartbeat();
    await runMonitor();
    let st = await api().get('/api/v1/system/status').set(bearer(a.accessToken));
    expect(st.status).toBe(200);
    expect(st.body.stale).toBe(false);
    expect(st.body.items.find((x: { key: string }) => x.key === 'core.worker')).toMatchObject({
      status: 'OK',
    });
    // Worker to'xtadi: yurak urishi 5 daqiqa oldin, monitor ishi ham to'xtagan (oxirgi tekshiruv eski).
    await redis.set(HEARTBEAT_KEY, String(Date.now() - 5 * 60_000));
    await prisma.monitorState.updateMany({ data: { checkedAt: new Date(Date.now() - 3600_000) } });
    st = await api().get('/api/v1/system/status').set(bearer(a.accessToken));
    expect(st.body.items[0]).toMatchObject({
      key: 'core.worker',
      status: 'CRIT',
      code: 'WORKER_DOWN',
    });
    expect(st.body.stale).toBe(true);
    expect(st.body.overall).toBe('CRIT');
    const sum = await api().get('/api/v1/system/status/summary').set(bearer(a.accessToken));
    expect(sum.body).toMatchObject({ overall: 'CRIT', stale: true });
    expect(sum.body.top[0].key).toBe('core.worker');

    const spy = vi.spyOn(domainEvents, 'emit');
    // 2 daqiqa — watchdog hali jim.
    await redis.set(HEARTBEAT_KEY, String(Date.now() - 2 * 60_000));
    expect(await watchdogTick()).toBe(false);
    await redis.del('lock:monitor:watchdog');
    await redis.set(HEARTBEAT_KEY, String(Date.now() - 4 * 60_000));
    expect(await watchdogTick()).toBe(true);
    // Qulf: ikkinchi API nusxasi shu daqiqada ishlamaydi.
    expect(await watchdogTick()).toBe(false);
    expect(spy.mock.calls.filter((c) => c[0] === 'monitor.alert_raised')).toHaveLength(1);
  });

  it('ruxsatlar: monitor.read yo‘q → 403; check → 202; cleanup ro‘yxati', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    for (const p of ['/status', '/status/summary', '/cleanup']) {
      expect((await api().get(`/api/v1/system${p}`).set(bearer(op.accessToken))).status).toBe(403);
    }
    expect(
      (await api().post('/api/v1/system/status/check').set(bearer(op.accessToken))).status,
    ).toBe(403);
    expect(
      (await api().post('/api/v1/system/status/check').set(bearer(a.accessToken))).status,
    ).toBe(202);
    const cl = await api().get('/api/v1/system/cleanup').set(bearer(a.accessToken));
    expect(cl.status).toBe(200);
    expect(cl.body.items.map((x: { key: string }) => x.key)).toEqual(
      expect.arrayContaining(['7.dataFiles', '7.printFiles', '7.records']),
    );
  });

  it('core.cleanup: 2 × muddatdan uzoq hisobot bermagan ish WARN, xato bilan tugagani WARN', async () => {
    registerCleanupJob({ key: 'test.cl', module: 99, everyHours: 1, description: 'test' });
    registerCleanupJob({ key: 'test.cl2', module: 99, everyHours: 1, description: 'test' });
    const now = new Date();
    await cleanupReport('test.cl', { deleted: 3 });
    await cleanupReport('test.cl2', { deleted: 0, error: 'disk' });
    let r = (await coreCleanup.run({ now } as never)) as Array<{
      subject: string;
      status: string;
      code: string;
    }>;
    expect(r.find((x) => x.subject === 'test.cl')).toMatchObject({ status: 'OK' });
    expect(r.find((x) => x.subject === 'test.cl2')).toMatchObject({
      status: 'WARN',
      code: 'CLEANUP_FAILED',
    });
    r = (await coreCleanup.run({
      now: new Date(now.getTime() + 2 * 3600_000 + 60_000),
    } as never)) as typeof r;
    expect(r.find((x) => x.subject === 'test.cl')).toMatchObject({
      status: 'WARN',
      code: 'CLEANUP_STALE',
    });
    const a = await createAndLogin('ADMIN');
    const cl = await api().get('/api/v1/system/cleanup').set(bearer(a.accessToken));
    expect(cl.body.items.find((x: { key: string }) => x.key === 'test.cl')).toMatchObject({
      deleted: 3,
      error: null,
    });
  });
});
