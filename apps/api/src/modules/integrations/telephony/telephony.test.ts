import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DomainEventName } from '../../../lib/domainEvents.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { startIntegrationWorkers } from '../../../jobs/integrations.js';
import { seedConv, startConvWorkers } from '../../../../test/conv.js';
import { nextPhone } from '../../../../test/crm.js';
import {
  api,
  bearer,
  createAndLogin,
  createUser,
  login,
  waitFor,
} from '../../../../test/helpers.js';
import { registerIntegrations } from '../index.js';
import { processCompletedCall, type CallReport } from './calls.service.js';
import { filterRingList } from './pbx.js';

beforeAll(() => {
  registerIntegrations();
  startConvWorkers();
  startIntegrationWorkers();
});
beforeEach(seedConv);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});
function capture<E extends DomainEventName>(name: E) {
  const got: Array<Record<string, unknown>> = [];
  cleanups.push(domainEvents.on(name, (p) => void got.push(p as Record<string, unknown>)));
  return got;
}

let seq = 0;
function report(p: Partial<CallReport> = {}): CallReport {
  seq += 1;
  const startedAt = new Date(Date.now() - 120_000);
  return {
    source: 'PBX',
    externalId: `c-${Date.now()}-${seq}`,
    direction: 'IN',
    result: 'ANSWERED',
    phone: nextPhone(),
    segment: 'RETAIL',
    isWholesaleLine: false,
    startedAt,
    endedAt: new Date(startedAt.getTime() + 60_000),
    talkSec: 60,
    ...p,
  };
}

async function connectPbx(allowedIps = ['127.0.0.1', '::1']) {
  const admin = await createAndLogin('ADMIN');
  const res = await api()
    .post('/api/v1/integrations/pbx')
    .set(bearer(admin.accessToken))
    .send({
      name: 'Ofis',
      allowedIps,
      lines: [
        { number: '200', segment: 'RETAIL', isWholesale: false },
        { number: '300', segment: 'WHOLESALE', isWholesale: true },
      ],
    });
  expect(res.status).toBe(201);
  return { id: res.body.id as string, key: res.body.agentKey as string, admin };
}

describe('processCompletedCall (9.10.2)', () => {
  it('kiruvchi gaplashilgan: yangi mijoz, chat qatori, call.completed; takror yozilmaydi', async () => {
    const done = capture('call.completed');
    const missed = capture('call.missed');
    const r = report();
    const a = await processCompletedCall(r);
    expect(a.status).toBe('accepted');
    const b = await processCompletedCall(r);
    expect(b.status).toBe('duplicate');
    expect(await prisma.call.count()).toBe(1);
    const call = await prisma.call.findFirstOrThrow();
    expect(call.clientId).toBeTruthy();
    expect(call.messageId).toBeTruthy();
    const msg = await prisma.message.findUniqueOrThrow({ where: { id: call.messageId! } });
    expect(msg.type).toBe('CALL');
    const deal = await prisma.deal.findFirst({ where: { clientId: call.clientId! } });
    expect(deal).toBeTruthy();
    await waitFor(() => done.length === 1);
    expect(done[0]).toMatchObject({ isNewClient: true, affectsDeal: true, talkSec: 60 });
    expect(missed).toHaveLength(0);
  });

  it('javobsiz kiruvchi → call.missed, murojaat «javob kerak»', async () => {
    const missed = capture('call.missed');
    await processCompletedCall(report({ result: 'MISSED', talkSec: 0 }));
    await waitFor(() => missed.length === 1);
    const deal = await prisma.deal.findFirstOrThrow({
      where: { clientId: missed[0]!.clientId as string },
    });
    expect(deal.needsReply).toBe(true);
  });

  it('yashirin kiruvchi → umumiy karta, lid va call.missed yo`q; yashirin chiquvchi yozilmaydi', async () => {
    const missed = capture('call.missed');
    const r = await processCompletedCall(report({ phone: '', result: 'MISSED', talkSec: 0 }));
    expect(r.status).toBe('accepted');
    const call = await prisma.call.findFirstOrThrow();
    expect(call.isHidden).toBe(true);
    const c = await prisma.client.findUniqueOrThrow({ where: { id: call.clientId! } });
    expect(c.isHiddenNumberBucket).toBe(true);
    expect(await prisma.deal.count({ where: { clientId: c.id } })).toBe(0);
    const out = await processCompletedCall(report({ phone: '101', direction: 'OUT' }));
    expect(out.status).toBe('skipped');
    expect(await prisma.call.count()).toBe(1);
    await new Promise((r) => setTimeout(r, 50));
    expect(missed).toHaveLength(0);
  });

  it('chiquvchi, mijoz yo`q → karta murojaatsiz, xodim mas`ul', async () => {
    const op = await createUser({ role: 'OPERATOR' });
    const r = await processCompletedCall(
      report({ direction: 'OUT', result: 'NO_ANSWER', talkSec: 0, userId: op.id }),
    );
    expect(r.status).toBe('accepted');
    const call = await prisma.call.findFirstOrThrow();
    expect(await prisma.deal.count({ where: { clientId: call.clientId! } })).toBe(0);
    const c = await prisma.client.findUniqueOrThrow({ where: { id: call.clientId! } });
    expect(c.ownerId).toBe(op.id);
  });

  it('optom liniyasi + dona mijoz → faqat tarix (affectsDeal=false)', async () => {
    const phone = nextPhone();
    await processCompletedCall(report({ phone }));
    const retailId = (await prisma.call.findFirstOrThrow()).clientId!;
    const done = capture('call.completed');
    await processCompletedCall(
      report({ phone, segment: 'WHOLESALE', isWholesaleLine: true, result: 'MISSED', talkSec: 0 }),
    );
    await waitFor(() => done.length === 1);
    expect(done[0]).toMatchObject({ clientId: retailId, affectsDeal: false, segment: 'RETAIL' });
    expect(await prisma.client.count({ where: { segment: 'WHOLESALE' } })).toBe(0);
  });

  it('gaplashgan xodim mas`ulsiz mijozga mas`ul bo`ladi', async () => {
    const op = await createUser({ role: 'OPERATOR' });
    await processCompletedCall(report({ userId: op.id }));
    const call = await prisma.call.findFirstOrThrow();
    const c = await prisma.client.findUniqueOrThrow({ where: { id: call.clientId! } });
    expect(c.ownerId).toBe(op.id);
  });
});

describe('PBX agent (9.10.3)', () => {
  it('ulash: 401 / 403 / 400; kalit faqat javobda, ko`rinishda yo`q', async () => {
    expect((await api().post('/api/v1/integrations/pbx').send({})).status).toBe(401);
    const op = await createAndLogin('OPERATOR');
    expect(
      (await api().post('/api/v1/integrations/pbx').set(bearer(op.accessToken)).send({})).status,
    ).toBe(403);
    const admin = await createAndLogin('ADMIN');
    expect(
      (
        await api()
          .post('/api/v1/integrations/pbx')
          .set(bearer(admin.accessToken))
          .send({ name: 'x', allowedIps: [] })
      ).status,
    ).toBe(400);
    const { id, key } = await connectPbx();
    expect(key.length).toBeGreaterThan(30);
    const view = await api().get(`/api/v1/integrations/${id}`).set(bearer(admin.accessToken));
    expect(view.status).toBe(200);
    expect(JSON.stringify(view.body)).not.toContain(key);
    expect(JSON.stringify(view.body)).not.toMatch(/agentKeyHash":"[0-9a-f]{64}/);
  });

  it('kalit noto`g`ri / yo`q → 401; IP ruxsatsiz → 401; noma`lum ulanish → 404', async () => {
    const { id, key } = await connectPbx();
    const body = { extensions: ['101'] };
    const noKey = await api().post(`/api/hooks/pbx/${id}/ring-list`).send(body);
    expect(noKey.status).toBe(401);
    expect(noKey.body.error.code).toBe('PBX_AGENT_UNAUTHORIZED');
    expect(
      (await api().post(`/api/hooks/pbx/${id}/ring-list`).set('X-Agent-Key', 'x').send(body))
        .status,
    ).toBe(401);
    expect(
      (await api().post(`/api/hooks/pbx/${id}/ring-list`).set('X-Agent-Key', key).send(body))
        .status,
    ).toBe(200);
    const other = await connectPbx(['10.0.0.5']);
    expect(
      (
        await api()
          .post(`/api/hooks/pbx/${other.id}/ring-list`)
          .set('X-Agent-Key', other.key)
          .send(body)
      ).status,
    ).toBe(401);
    expect(
      (await api().post('/api/hooks/pbx/00000000-0000-4000-8000-000000000000/ring-list').send(body))
        .status,
    ).toBe(404);
  });

  it('completed → navbat → Call; takror bitta; segment liniyadan', async () => {
    const { id, key } = await connectPbx();
    const u = await createUser({ role: 'OPERATOR', extension: '101' });
    const body = {
      callId: 'pbx-1',
      direction: 'IN',
      phone: nextPhone(),
      extension: '101',
      line: '200',
      answered: true,
      talkSec: 30,
      startedAt: new Date(Date.now() - 60_000).toISOString(),
      endedAt: new Date().toISOString(),
      hasRecording: true,
    };
    for (let i = 0; i < 2; i++) {
      const r = await api()
        .post(`/api/hooks/pbx/${id}/completed`)
        .set('X-Agent-Key', key)
        .send(body);
      expect(r.status).toBe(202);
    }
    await waitFor(
      async () => (await prisma.call.count({ where: { clientId: { not: null } } })) === 1,
      5000,
    );
    const call = await prisma.call.findFirstOrThrow();
    expect(call).toMatchObject({
      userId: u.id,
      segment: 'RETAIL',
      result: 'ANSWERED',
      recordingStatus: 'EXPECTED',
    });

    // Yozuv: minimal WAV.
    const wav = Buffer.alloc(44 + 800);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(36 + 800, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(800, 40);
    const attached = capture('call.recording_attached');
    const up = await api()
      .put(`/api/hooks/pbx/${id}/recordings/pbx-1`)
      .set('X-Agent-Key', key)
      .attach('file', wav, 'rec.wav');
    expect(up.status).toBe(201);
    const after = await prisma.call.findFirstOrThrow();
    expect(after.recordingStatus).toBe('READY');
    expect(after.recordingFileId).toBe(up.body.fileId);
    await waitFor(() => attached.length === 1);
    const missing = await api()
      .put(`/api/hooks/pbx/${id}/recordings/yoq`)
      .set('X-Agent-Key', key)
      .attach('file', wav, 'rec.wav');
    expect(missing.status).toBe(404);
  });

  it('route: mas`ul avval jiringlaydi; ring-list: ishdagilar', async () => {
    const { id, key } = await connectPbx();
    const owner = await createUser({ role: 'OPERATOR', extension: '105' });
    const phone = nextPhone();
    await processCompletedCall(report({ phone, userId: owner.id }));
    const r = await api()
      .post(`/api/hooks/pbx/${id}/route`)
      .set('X-Agent-Key', key)
      .send({ callId: 'x', phone, line: '200' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ preferExtension: '105', preferSeconds: 10 });
    const none = await api()
      .post(`/api/hooks/pbx/${id}/route`)
      .set('X-Agent-Key', key)
      .send({ callId: 'y', phone: nextPhone() });
    expect(none.body).toEqual({});

    await createUser({ role: 'OPERATOR', extension: '106', isActive: false });
    const cfg = { allowedIps: [], lines: [], neverRingExtensions: ['100'] };
    expect(await filterRingList(cfg, ['100', '105', '106', '555'])).toEqual(['105', '555']);
    // Xodim raqami qolmasa — asl ro'yxat.
    expect(await filterRingList(cfg, ['100', '106'])).toEqual(['100', '106']);
  });

  it('ringing → Redis kaliti; ring-ended o`chiradi', async () => {
    const { id, key } = await connectPbx();
    await createUser({ role: 'OPERATOR', extension: '101' });
    const r = await api()
      .post(`/api/hooks/pbx/${id}/ringing`)
      .set('X-Agent-Key', key)
      .send({ callId: 'r1', phone: nextPhone(), extensions: ['101', '102'] });
    expect(r.body).toEqual({ ok: true, notified: 1 });
    expect(await redis.ttl('pbx:ring:r1')).toBeGreaterThan(100);
    await api()
      .post(`/api/hooks/pbx/${id}/ring-ended`)
      .set('X-Agent-Key', key)
      .send({ callId: 'r1' });
    expect(await redis.exists('pbx:ring:r1')).toBe(0);
  });
});

describe('Android SIM ilova (9.10.4)', () => {
  async function pair(admin: { accessToken: string }, userId: string, segment = 'RETAIL') {
    const c = await api()
      .post('/api/v1/telephony/devices/pairing-codes')
      .set(bearer(admin.accessToken))
      .send({ userId, line: '+998901112233', segment });
    expect(c.status).toBe(201);
    const p = await api()
      .post('/api/device/v1/pair')
      .send({ code: c.body.code, deviceModel: 'A1' });
    expect(p.status).toBe(201);
    return p.body.deviceToken as string;
  }

  it('kod: 401/403/400, nofaol xodim; bir martalik; token bilan qo`ng`iroqlar', async () => {
    expect((await api().post('/api/v1/telephony/devices/pairing-codes').send({})).status).toBe(401);
    const op = await createAndLogin('OPERATOR');
    expect(
      (
        await api()
          .post('/api/v1/telephony/devices/pairing-codes')
          .set(bearer(op.accessToken))
          .send({})
      ).status,
    ).toBe(403);
    const admin = await createAndLogin('ADMIN');
    expect(
      (
        await api()
          .post('/api/v1/telephony/devices/pairing-codes')
          .set(bearer(admin.accessToken))
          .send({ userId: 'x' })
      ).status,
    ).toBe(400);
    const off = await createUser({ isActive: false });
    const inactive = await api()
      .post('/api/v1/telephony/devices/pairing-codes')
      .set(bearer(admin.accessToken))
      .send({ userId: off.id, line: '1', segment: 'RETAIL' });
    expect(inactive.body.error?.code ?? inactive.body.code).toBe('TEL_USER_INACTIVE');

    const c = await api()
      .post('/api/v1/telephony/devices/pairing-codes')
      .set(bearer(admin.accessToken))
      .send({ userId: op.userId, line: '1', segment: 'RETAIL' });
    const p1 = await api().post('/api/device/v1/pair').send({ code: c.body.code });
    expect(p1.status).toBe(201);
    const p2 = await api().post('/api/device/v1/pair').send({ code: c.body.code });
    expect(p2.status).toBe(400);

    const token = p1.body.deviceToken as string;
    const dev = { Authorization: `Device ${token}` };
    const items = [
      {
        deviceCallId: '1',
        phone: nextPhone(),
        type: 'IN',
        startedAt: new Date().toISOString(),
        durationSec: 40,
      },
      {
        deviceCallId: '2',
        phone: nextPhone(),
        type: 'REJECTED',
        startedAt: new Date().toISOString(),
        durationSec: 0,
      },
    ];
    const r1 = await api().post('/api/device/v1/calls').set(dev).send({ items });
    expect(r1.status).toBe(200);
    expect(r1.body.items.map((i: { status: string }) => i.status)).toEqual([
      'accepted',
      'accepted',
    ]);
    const r2 = await api().post('/api/device/v1/calls').set(dev).send({ items });
    expect(r2.body.items.map((i: { status: string }) => i.status)).toEqual([
      'duplicate',
      'duplicate',
    ]);
    const calls = await prisma.call.findMany({ orderBy: { externalId: 'asc' } });
    expect(calls.map((c) => c.result)).toEqual(['ANSWERED', 'MISSED']);
    expect(calls.every((c) => c.source === 'SIM_APP' && c.userId === op.userId)).toBe(true);

    // Boshqa qurilma bu qo'ng'iroqqa yozuv yuklay olmaydi.
    const other = await pair(admin, (await createUser()).id);
    const foreign = await api()
      .put('/api/device/v1/calls/1/recording')
      .set({ Authorization: `Device ${other}` })
      .attach('file', Buffer.from('x'), 'a.mp3');
    expect(foreign.status).toBe(403);

    // Ajratilgan qurilma → 401 DEVICE_REVOKED.
    const list = await api().get('/api/v1/telephony/devices').set(bearer(admin.accessToken));
    const mine = list.body.items.find((d: { userId: string }) => d.userId === op.userId);
    expect(
      (await api().delete(`/api/v1/telephony/devices/${mine.id}`).set(bearer(admin.accessToken)))
        .status,
    ).toBe(204);
    expect((await api().post('/api/device/v1/heartbeat').set(dev).send({})).status).toBe(401);
    expect((await api().post('/api/device/v1/heartbeat').send({})).status).toBe(401);
  });

  it('xodim o`chirilsa qurilma ishlamaydi (kesh bekor)', async () => {
    const admin = await createAndLogin('ADMIN');
    const u = await createUser();
    const token = await pair(admin, u.id);
    const dev = { Authorization: `Device ${token}` };
    expect((await api().post('/api/device/v1/heartbeat').set(dev).send({})).status).toBe(200);
    await prisma.user.update({ where: { id: u.id }, data: { isActive: false } });
    await domainEvents.emit('user.updated', { userId: u.id } as never);
    await waitFor(
      async () => (await api().post('/api/device/v1/heartbeat').set(dev).send({})).status === 401,
    );
  });

  it('10 ta xato kod → 429 TEL_PAIRING_BLOCKED', async () => {
    for (let i = 0; i < 9; i++) {
      expect((await api().post('/api/device/v1/pair').send({ code: '000000' })).status).toBe(400);
    }
    expect((await api().post('/api/device/v1/pair').send({ code: '000000' })).status).toBe(429);
    expect((await api().post('/api/device/v1/pair').send({ code: '000001' })).status).toBe(429);
  });

  it('APK yo`q → 404 TEL_APK_NOT_BUILT', async () => {
    const admin = await createAndLogin('ADMIN');
    const r = await api().get('/api/v1/telephony/app/apk').set(bearer(admin.accessToken));
    expect(r.status).toBe(404);
  });
});

describe("CRM'dan qo'ng'iroq (9.10.5) va qo'lda natija (9.10.6)", () => {
  it('401 / 400; ichki raqam → SOFTPHONE; yo`q → TEL_NO_EXTENSION; noto`g`ri raqam', async () => {
    expect((await api().post('/api/v1/telephony/dial').send({})).status).toBe(401);
    const op = await createAndLogin('OPERATOR');
    expect(
      (await api().post('/api/v1/telephony/dial').set(bearer(op.accessToken)).send({})).status,
    ).toBe(400);
    const noExt = await api()
      .post('/api/v1/telephony/dial')
      .set(bearer(op.accessToken))
      .send({ phone: '+998901234567' });
    expect(noExt.status).toBe(400);
    expect(noExt.body.error?.code ?? noExt.body.code).toBe('TEL_NO_EXTENSION');
    const bad = await api()
      .post('/api/v1/telephony/dial')
      .set(bearer(op.accessToken))
      .send({ phone: '12' });
    expect(bad.status).toBe(400);

    const u = await createUser({ role: 'OPERATOR', extension: '101' });
    const s = await login(u.login);
    const r = await api()
      .post('/api/v1/telephony/dial')
      .set(bearer(s.accessToken))
      .send({ phone: '+998901234567' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ mode: 'SOFTPHONE', uri: 'sip:+998901234567' });
  });

  it('qurilma onlayn → buyruq telefonga uzun so`rovda yetadi', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const c = await api()
      .post('/api/v1/telephony/devices/pairing-codes')
      .set(bearer(admin.accessToken))
      .send({ userId: op.userId, line: '1', segment: 'RETAIL' });
    const p = await api().post('/api/device/v1/pair').send({ code: c.body.code });
    const dev = { Authorization: `Device ${p.body.deviceToken as string}` };
    const r = await api()
      .post('/api/v1/telephony/dial')
      .set(bearer(op.accessToken))
      .send({ phone: '+998901234567' });
    expect(r.body.mode).toBe('DEVICE');
    const cmd = await api().get('/api/device/v1/commands?wait=1').set(dev);
    expect(cmd.status).toBe(200);
    expect(cmd.body).toMatchObject({ id: r.body.commandId, phone: '+998901234567' });
    const ack = await api()
      .post(`/api/device/v1/commands/${cmd.body.id as string}/ack`)
      .set(dev)
      .send({ status: 'DIALING' });
    expect(ack.status).toBe(200);
    expect((await api().get('/api/device/v1/commands?wait=0').set(dev)).status).toBe(204);
  });

  it('PBX yo`li: agent navbatiga; milliy bo`lmagan raqam → TEL_PHONE_INVALID', async () => {
    const { id, key } = await connectPbx();
    const u = await createUser({ role: 'OPERATOR', extension: '101' });
    const s = await login(u.login);
    const r = await api()
      .post('/api/v1/telephony/dial')
      .set(bearer(s.accessToken))
      .send({ phone: '+998901234567', via: 'PBX' });
    expect(r.body.mode).toBe('PBX');
    const cmd = await api().get(`/api/hooks/pbx/${id}/commands?wait=1`).set('X-Agent-Key', key);
    expect(cmd.body).toMatchObject({ extension: '101', phone: '+998901234567' });
    const foreign = await api()
      .post('/api/v1/telephony/dial')
      .set(bearer(s.accessToken))
      .send({ phone: '+77011234567', via: 'PBX' });
    expect(foreign.body.error?.code ?? foreign.body.code).toBe('TEL_PHONE_INVALID');
  });

  it('call-result: TALKED «javob kerak»ni o`chiradi; boshqasi vazifa, sanasiz 400', async () => {
    const op = await createAndLogin('OPERATOR');
    await processCompletedCall(report({ result: 'MISSED', talkSec: 0 }));
    const clientId = (await prisma.call.findFirstOrThrow()).clientId!;
    expect(
      (await api().post(`/api/v1/clients/${clientId}/call-result`).send({ outcome: 'TALKED' }))
        .status,
    ).toBe(401);
    const noDate = await api()
      .post(`/api/v1/clients/${clientId}/call-result`)
      .set(bearer(op.accessToken))
      .send({ outcome: 'BUSY' });
    expect(noDate.status).toBe(400);
    const busy = await api()
      .post(`/api/v1/clients/${clientId}/call-result`)
      .set(bearer(op.accessToken))
      .send({ outcome: 'BUSY', nextContactAt: new Date(Date.now() + 3600_000).toISOString() });
    expect(busy.status).toBe(201);
    expect(await prisma.task.count({ where: { id: busy.body.taskId } })).toBe(1);
    const talked = await api()
      .post(`/api/v1/clients/${clientId}/call-result`)
      .set(bearer(op.accessToken))
      .send({ outcome: 'TALKED' });
    expect(talked.status).toBe(200);
    const deal = await prisma.deal.findFirstOrThrow({ where: { clientId } });
    expect(deal.needsReply).toBe(false);
    const c = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    expect(c.ownerId).toBe(op.userId);
  });
});

describe("Qo'ng'iroqlar jurnali (9.10.7)", () => {
  it('admin hammasini, xodim faqat o`zinikini ko`radi; sahifalash', async () => {
    expect((await api().get('/api/v1/calls')).status).toBe(401);
    const op = await createAndLogin('OPERATOR');
    const other = await createUser({ role: 'OPERATOR' });
    await processCompletedCall(report({ userId: op.userId }));
    await processCompletedCall(report({ userId: other.id }));
    await processCompletedCall(report({ userId: other.id }));
    const admin = await createAndLogin('ADMIN');
    const all = await api().get('/api/v1/calls?limit=2').set(bearer(admin.accessToken));
    expect(all.body.items).toHaveLength(2);
    expect(all.body.nextCursor).toBeTruthy();
    const rest = await api()
      .get(`/api/v1/calls?limit=2&cursor=${all.body.nextCursor as string}`)
      .set(bearer(admin.accessToken));
    expect(rest.body.items).toHaveLength(1);
    const mine = await api().get('/api/v1/calls').set(bearer(op.accessToken));
    expect(mine.body.items).toHaveLength(1);
    const foreignId = all.body.items.find((i: { userId: string }) => i.userId === other.id).id;
    expect(
      (
        await api()
          .get(`/api/v1/calls/${foreignId as string}/recording`)
          .set(bearer(op.accessToken))
      ).status,
    ).toBe(404);
  });
});
