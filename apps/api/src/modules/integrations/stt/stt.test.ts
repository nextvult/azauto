import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { prisma } from '../../../lib/prisma.js';
import { startIntegrationWorkers } from '../../../jobs/integrations.js';
import { seedConv, startConvWorkers } from '../../../../test/conv.js';
import { nextPhone } from '../../../../test/crm.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../../test/helpers.js';
import { setMode } from '../../../../test/integrations.js';
import { setSettings } from '../../../../test/staff.js';
import { bufferStream, createFileFromStream } from '../../files/files.service.js';
import { registerIntegrations } from '../index.js';
import { processCompletedCall } from '../telephony/calls.service.js';
import { attachRecordingFile } from '../telephony/recording.js';
import { SttError, setSttProviderOverride } from './provider.js';
import { autoTick } from './stt.service.js';

beforeAll(() => {
  registerIntegrations();
  startConvWorkers();
  startIntegrationWorkers();
});
beforeEach(seedConv);

const cleanups: Array<() => void> = [];
afterEach(() => {
  setSttProviderOverride(null);
  while (cleanups.length) cleanups.pop()!();
});

function wav(bytes = 800): Buffer {
  const b = Buffer.alloc(44 + bytes);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + bytes, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(bytes, 40);
  return b;
}

let seq = 0;
async function callWithRecording(userId: string, talkSec = 120) {
  seq += 1;
  const startedAt = new Date(Date.now() - (talkSec + 5) * 1000);
  const r = await processCompletedCall({
    source: 'PBX',
    externalId: `stt-${Date.now()}-${seq}`,
    direction: 'IN',
    result: 'ANSWERED',
    phone: nextPhone(),
    segment: 'RETAIL',
    isWholesaleLine: false,
    userId,
    startedAt,
    endedAt: new Date(startedAt.getTime() + talkSec * 1000),
    talkSec,
  });
  if (r.status !== 'accepted') throw new Error('call');
  const f = await createFileFromStream({
    stream: bufferStream(wav()),
    name: 'rec.wav',
    purpose: 'CALL_RECORDING',
    maxBytes: 1_000_000,
    actor: SYSTEM_ACTOR,
  });
  await attachRecordingFile(r.callId, f.id);
  return prisma.call.findUniqueOrThrow({ where: { id: r.callId } });
}

async function connect() {
  const admin = await createAndLogin('ADMIN');
  const r = await api()
    .post('/api/v1/integrations/stt')
    .set(bearer(admin.accessToken))
    .send({ apiKey: 'aisha-test-key-123' });
  expect(r.status).toBe(201);
  return admin;
}

describe('STT (9.11)', () => {
  it('ulash: 401 / 403 / 400; kalit javobda yo`q; ikkinchisi 409', async () => {
    expect((await api().post('/api/v1/integrations/stt').send({})).status).toBe(401);
    const op = await createAndLogin('OPERATOR');
    expect(
      (await api().post('/api/v1/integrations/stt').set(bearer(op.accessToken)).send({})).status,
    ).toBe(403);
    const admin = await createAndLogin('ADMIN');
    expect(
      (await api().post('/api/v1/integrations/stt').set(bearer(admin.accessToken)).send({})).status,
    ).toBe(400);
    const ok = await api()
      .post('/api/v1/integrations/stt')
      .set(bearer(admin.accessToken))
      .send({ apiKey: 'aisha-test-key-123' });
    expect(ok.status).toBe(201);
    expect(ok.body.status).toBe('CONNECTED');
    expect(JSON.stringify(ok.body)).not.toContain('aisha-test-key-123');
    const dup = await api()
      .post('/api/v1/integrations/stt')
      .set(bearer(admin.accessToken))
      .send({ apiKey: 'aisha-test-key-999' });
    expect(dup.status).toBe(409);
  });

  it('qo`lda (2-modul yo`li): sandbox matni, MessageTranscript DONE, transcript.completed', async () => {
    await connect();
    const op = await createAndLogin('OPERATOR');
    const call = await callWithRecording(op.userId);
    const got: unknown[] = [];
    cleanups.push(domainEvents.on('transcript.completed', (p) => void got.push(p)));
    const r = await api()
      .post(`/api/v1/messages/${call.messageId!}/transcribe`)
      .set(bearer(op.accessToken));
    expect(r.status).toBe(202);
    await waitFor(async () => {
      const t = await prisma.transcript.findFirst();
      return t?.status === 'DONE';
    }, 5000);
    const t = await prisma.transcript.findFirstOrThrow();
    expect(t).toMatchObject({ subjectType: 'CALL', subjectId: call.id, mode: 'MANUAL' });
    expect(t.text).toContain('Sinov');
    const mt = await prisma.messageTranscript.findUniqueOrThrow({
      where: { messageId: call.messageId! },
    });
    expect(mt.status).toBe('DONE');
    expect((await prisma.call.findUniqueOrThrow({ where: { id: call.id } })).transcriptId).toBe(
      t.id,
    );
    await waitFor(() => got.length === 1);
  });

  it('avtomatik: xodimga kunlik limit va minimal davomiylik', async () => {
    await connect();
    await setSettings({ 'stt.perUserDaily': 1, 'stt.minCallSec': 90 });
    const a = await createUser({ role: 'OPERATOR' });
    const b = await createUser({ role: 'OPERATOR' });
    await callWithRecording(a.id);
    await callWithRecording(a.id);
    await callWithRecording(b.id);
    await callWithRecording(b.id, 30); // qisqa — olinmaydi
    const r = await autoTick();
    expect(r.queued).toBe(2);
    const ts = await prisma.transcript.findMany();
    expect(new Set(ts.map((t) => t.userId))).toEqual(new Set([a.id, b.id]));
    expect((await autoTick()).queued).toBe(0);
  });

  it('kunlik umumiy limit: tugasa qolganlari olinmaydi', async () => {
    await connect();
    await setSettings({ 'stt.dailyLimitMinutes': 2, 'stt.perUserDaily': 10 });
    const a = await createUser({ role: 'OPERATOR' });
    for (let i = 0; i < 3; i++) await callWithRecording(a.id, 100);
    // 2 daqiqa = 120 s: birinchi (100 s) va ikkinchisi (jami 200 s) band qilinadi, uchinchisi yo'q.
    expect((await autoTick()).queued).toBe(2);
  });

  it('balans: kiritiladi, sarflanadi; tugasa avtomatik rejim to`xtaydi', async () => {
    const admin = await connect();
    await setSettings({ 'stt.pricePerMinute': 10 });
    const put = await api()
      .put('/api/v1/integrations/stt/balance')
      .set(bearer(admin.accessToken))
      .send({ credits: 5 });
    expect(put.status).toBe(200);
    expect(put.body.credits).toBe(5);
    const op = await createAndLogin('OPERATOR');
    const call = await callWithRecording(op.userId, 120);
    await api().post(`/api/v1/messages/${call.messageId!}/transcribe`).set(bearer(op.accessToken));
    await waitFor(async () => (await prisma.transcript.findFirst())?.status === 'DONE', 5000);
    const st = await api().get('/api/v1/integrations/stt/status').set(bearer(admin.accessToken));
    expect(st.body.balance.credits).toBeLessThanOrEqual(0);
    expect(st.body.monthCount).toBe(1);
    await callWithRecording(op.userId);
    expect(await autoTick()).toEqual({ queued: 0, reason: 'STT_BALANCE_EMPTY' });
  });

  it('kalit xatosi qayta urinilmaydi → FAILED; off rejimida ulanmagan', async () => {
    await connect();
    let calls = 0;
    setSttProviderOverride({
      name: 'x',
      transcribe: () => {
        calls++;
        return Promise.reject(new SttError('STT_KEY_INVALID'));
      },
      verify: () => Promise.resolve({ ok: true }),
    });
    const op = await createAndLogin('OPERATOR');
    const call = await callWithRecording(op.userId);
    await api().post(`/api/v1/messages/${call.messageId!}/transcribe`).set(bearer(op.accessToken));
    await waitFor(async () => (await prisma.transcript.findFirst())?.status === 'FAILED', 5000);
    expect((await prisma.transcript.findFirstOrThrow()).errorCode).toBe('STT_KEY_INVALID');
    expect(calls).toBe(1);

    const restore = setMode('off');
    cleanups.push(restore);
    expect(await autoTick()).toEqual({ queued: 0, reason: 'NOT_CONNECTED' });
  });
});
