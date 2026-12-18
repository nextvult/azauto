import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { inbound, seedConv } from '../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { getAiProvider } from '../../../lib/ai.js';
import { consumeHourlyLimit } from '../../../lib/hourlyLimit.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { getMessageAssistant } from '../../conversations/hooks.js';
import { bufferStream, createFileFromStream } from '../../files/files.service.js';
import { updateSettings } from '../../settings/settings.service.js';
import { fakeResponse, type HttpRequest } from '../core/http.js';
import { createIntegration } from '../core/integrations.service.js';
import { readReceipt } from './assistant.js';
import { AiCallError } from './claude.js';
import { syncAiRegistration } from './index.js';
import { aiProvider, fakeAi } from './provider.js';

const KEY = 'sk-ant-api03-test-key-1234567890';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
beforeEach(async () => {
  await seedConv();
  await syncAiRegistration();
  fakeAi.handler = null;
  fakeAi.calls = [];
});
const restores: Array<() => void> = [];
afterEach(async () => {
  while (restores.length) restores.pop()!();
  await syncAiRegistration();
});

async function connectAi() {
  await createIntegration(
    { kind: 'AI_CLAUDE', name: 'Claude', status: 'CONNECTED', secrets: { apiKey: KEY } },
    SYSTEM_ACTOR,
  );
  await syncAiRegistration();
}

async function clientWithChat() {
  await inbound({ text: 'Salom, Nexia 3 uchun old fara kerak' });
  await waitFor(async () => (await prisma.message.count()) > 0);
  return (await prisma.message.findFirstOrThrow()).clientId;
}

function claudeOk(data: unknown, usage: Record<string, number> = {}) {
  return fakeResponse(200, {
    id: 'msg_1',
    type: 'message',
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: JSON.stringify(data) }],
    usage: {
      input_tokens: 1000,
      output_tokens: 100,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 2000,
      ...usage,
    },
  });
}

describe('AI ulanishi (9.12.2)', () => {
  it("POST /ai: sk-ant- bo'lmasa AI_KEY_FORMAT; kalit javobda yo'q; 401/403", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    expect((await api().post('/api/v1/integrations/ai').send({ apiKey: KEY })).status).toBe(401);
    expect(
      (
        await api()
          .post('/api/v1/integrations/ai')
          .set(bearer(op.accessToken))
          .send({ apiKey: KEY })
      ).status,
    ).toBe(403);
    const bad = await api()
      .post('/api/v1/integrations/ai')
      .set(bearer(admin.accessToken))
      .send({ apiKey: 'abc-123' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('AI_KEY_FORMAT');
    expect(getAiProvider()).toBeNull();
    const ok = await api()
      .post('/api/v1/integrations/ai')
      .set(bearer(admin.accessToken))
      .send({ apiKey: KEY });
    expect(ok.status).toBe(201);
    expect(JSON.stringify(ok.body)).not.toContain(KEY);
    expect(JSON.stringify(ok.body)).not.toContain('7890');
    expect(getAiProvider()).not.toBeNull();
    expect(getMessageAssistant()).not.toBeNull();
    const st = await api().get('/api/v1/integrations/ai/status').set(bearer(admin.accessToken));
    expect(st.status).toBe(200);
    expect(st.body.connected).toBe(true);
    const t = await api().post('/api/v1/integrations/ai/test').set(bearer(admin.accessToken));
    expect(t.body).toMatchObject({ ok: true, sandbox: true });
  });

  it('ulanmagan: getAiProvider null, tugma AI_NOT_CONNECTED', async () => {
    const admin = await createAndLogin('ADMIN');
    const clientId = await clientWithChat();
    expect(getAiProvider()).toBeNull();
    const r = await api()
      .post(`/api/v1/conversations/${clientId}/ai/suggest`)
      .set(bearer(admin.accessToken))
      .send({});
    expect(r.body.error.code).toBe('AI_NOT_CONNECTED');
  });
});

describe('Claude chaqiruvi (live, soxta HTTP)', () => {
  function live(route: (req: HttpRequest) => ReturnType<typeof fakeResponse>) {
    restores.push(setMode('live'));
    const f = fakeHttp(route);
    restores.push(f.restore);
    return f;
  }

  it("so'rov shakli: output_config.format + effort, system kesh, temperature yo'q; AiUsage token va narx; takroriyda cacheRead", async () => {
    await connectAi();
    let n = 0;
    const f = live(() =>
      claudeOk(
        { text: 'Salom! Aniqlab beraman.' },
        n++ ? { cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 } : {},
      ),
    );
    const ctx = {
      actor: { type: 'USER' as const, userId: '00000000-0000-7000-8000-0000000000aa' },
      priority: 'INTERACTIVE' as const,
    };
    const r1 = await aiProvider.run('REPLY_SUGGEST', { messages: [] }, ctx);
    expect(r1.data).toEqual({ text: 'Salom! Aniqlab beraman.' });
    await aiProvider.run('REPLY_SUGGEST', { messages: [] }, ctx);
    const call = f.calls[0]!;
    expect(call.url).toBe('https://api.anthropic.com/v1/messages');
    expect(call.headers!['x-api-key']).toBe(KEY);
    expect(call.headers!['anthropic-version']).toBe('2023-06-01');
    const body = JSON.parse(call.body as string) as Record<string, unknown>;
    expect(body.model).toBe('claude-opus-5-5');
    expect(body).not.toHaveProperty('temperature');
    expect(body.output_config).toMatchObject({ format: { type: 'json_schema' }, effort: 'low' });
    expect((body.system as Array<Record<string, unknown>>)[0]!.cache_control).toEqual({
      type: 'ephemeral',
    });
    expect(JSON.stringify(body.system)).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    const usages = await prisma.aiUsage.findMany({ orderBy: { createdAt: 'asc' } });
    expect(usages).toHaveLength(2);
    expect(usages[0]).toMatchObject({
      status: 'OK',
      inputTokens: 1000,
      outputTokens: 100,
      cacheWriteTokens: 2000,
    });
    // 1000×4 + 100×20 + 2000×5 = 16000 / 1e6
    expect(Number(usages[0]!.costUsd)).toBeCloseTo(0.016, 6);
    expect(usages[1]!.cacheReadTokens).toBeGreaterThan(0);
  });

  it('javob sxemaga mos kelmasa AI_BAD_RESPONSE, AiUsage ERROR; refusal → AI_REFUSED; max_tokens → AI_BAD_RESPONSE', async () => {
    await connectAi();
    const ctx = { actor: SYSTEM_ACTOR, priority: 'BACKGROUND' as const };
    const f = live(() => claudeOk({ wrong: true }));
    await expect(aiProvider.run('STAGE_SIGNALS', {}, ctx)).rejects.toMatchObject({
      code: 'AI_BAD_RESPONSE',
    });
    expect(
      await prisma.aiUsage.findFirst({ where: { status: 'ERROR', errorCode: 'AI_BAD_RESPONSE' } }),
    ).not.toBeNull();
    f.route = () =>
      fakeResponse(200, {
        model: 'claude-haiku-5-5',
        stop_reason: 'refusal',
        content: [],
        usage: { input_tokens: 5, output_tokens: 0 },
      });
    await expect(aiProvider.run('STAGE_SIGNALS', {}, ctx)).rejects.toMatchObject({
      code: 'AI_REFUSED',
    });
    expect(await prisma.aiUsage.count({ where: { status: 'REFUSED' } })).toBe(1);
    f.route = () =>
      fakeResponse(200, {
        model: 'claude-haiku-5-5',
        stop_reason: 'max_tokens',
        content: [{ type: 'text', text: '{"vehi' }],
        usage: {},
      });
    await expect(aiProvider.run('STAGE_SIGNALS', {}, ctx)).rejects.toMatchObject({
      code: 'AI_BAD_RESPONSE',
    });
  });

  it('kredit tugagan → AI_NO_CREDIT va ulanish ERROR; 5xx → 2 qayta urinish, keyin AI_UNAVAILABLE', async () => {
    await connectAi();
    const ctx = { actor: SYSTEM_ACTOR, priority: 'BACKGROUND' as const };
    const f = live(() =>
      fakeResponse(400, {
        type: 'error',
        error: { type: 'invalid_request_error', message: 'Your credit balance is too low' },
      }),
    );
    await expect(aiProvider.run('STAGE_SIGNALS', {}, ctx)).rejects.toMatchObject({
      code: 'AI_NO_CREDIT',
    });
    expect(
      (await prisma.integration.findFirstOrThrow({ where: { kind: 'AI_CLAUDE' } })).lastErrorCode,
    ).toBe('AI_NO_CREDIT');
    f.calls.length = 0;
    f.route = () =>
      fakeResponse(529, { type: 'error', error: { type: 'overloaded_error', message: 'x' } });
    await expect(aiProvider.run('STAGE_SIGNALS', {}, ctx)).rejects.toMatchObject({
      code: 'AI_UNAVAILABLE',
    });
    expect(f.calls).toHaveLength(3);
  });

  it("sandbox'da tashqi so'rov ketmaydi", async () => {
    await connectAi();
    const f = fakeHttp(() => claudeOk({}), { forceLive: false });
    restores.push(f.restore);
    const r = await aiProvider.run('STAGE_SIGNALS', {}, { actor: SYSTEM_ACTOR });
    expect(r.data).toEqual({ vehicleIdentified: false, priceGiven: false });
    expect(f.calls).toHaveLength(0);
  });
});

describe('Xodim tugmalari va limitlar (9.12.4, 9.12.6)', () => {
  it('suggest: matn qaytadi, mijozga hech narsa yuborilmaydi', async () => {
    await connectAi();
    const admin = await createAndLogin('ADMIN');
    const clientId = await clientWithChat();
    const before = await prisma.message.count();
    fakeAi.handler = (task) =>
      task === 'REPLY_SUGGEST' ? { text: 'Nexia 3 old fara bor, narxini aniqlab beraman.' } : null;
    const r = await api()
      .post(`/api/v1/conversations/${clientId}/ai/suggest`)
      .set(bearer(admin.accessToken))
      .send({ hint: 'narx' });
    expect(r.status).toBe(200);
    expect(r.body.text).toContain('Nexia');
    expect(await prisma.message.count()).toBe(before);
    expect(await prisma.aiUsage.count({ where: { task: 'REPLY_SUGGEST', status: 'OK' } })).toBe(1);
  });

  it("61-chi javob taklifi → 429 AI_RATE_LIMITED (Retry-After); band bo'lsa 409 AI_BUSY", async () => {
    await connectAi();
    const admin = await createAndLogin('ADMIN');
    const clientId = await clientWithChat();
    for (let i = 0; i < 60; i++) await consumeHourlyLimit('ai-REPLY_SUGGEST', admin.user.id, 60);
    const r = await api()
      .post(`/api/v1/conversations/${clientId}/ai/suggest`)
      .set(bearer(admin.accessToken))
      .send({});
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('AI_RATE_LIMITED');
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    await redis.set(`ai-busy-${clientId}`, '1', 'EX', 60);
    const busy = await api()
      .post(`/api/v1/conversations/${clientId}/ai/summarize`)
      .set(bearer(admin.accessToken))
      .send({});
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe('AI_BUSY');
  });

  it('extract: aniq aytilgani kartaga yoziladi', async () => {
    await connectAi();
    const admin = await createAndLogin('ADMIN');
    const clientId = await clientWithChat();
    fakeAi.handler = () => ({
      name: 'Jasur',
      phone: null,
      phones: [],
      region: null,
      vehicle: { make: 'Chevrolet', model: 'Nexia 3', year: 2019, fuel: null },
      partNeeded: 'old fara',
    });
    const r = await api()
      .post(`/api/v1/conversations/${clientId}/ai/extract`)
      .set(bearer(admin.accessToken))
      .send({});
    expect(r.status).toBe(200);
    expect(Object.keys(r.body.applied).length).toBeGreaterThan(0);
    expect(await prisma.clientVehicle.count({ where: { clientId } })).toBe(1);
  });

  it("tizim limiti va oylik byudjet: fon vazifalari to'xtaydi", async () => {
    await connectAi();
    await updateSettings([{ key: 'ai.monthlyBudgetUsd', value: 0.00001, scope: 'GLOBAL' }], {
      actorId: null,
    });
    await aiProvider.run('STAGE_SIGNALS', {}, { actor: SYSTEM_ACTOR });
    await expect(
      aiProvider.run('STAGE_SIGNALS', {}, { actor: SYSTEM_ACTOR }),
    ).rejects.toMatchObject({
      code: 'AI_BUDGET_EXCEEDED',
    });
    // Xodim tugmasi byudjetdan qat'i nazar ishlaydi.
    await expect(
      aiProvider.run(
        'REPLY_SUGGEST',
        {},
        { actor: { type: 'USER', userId: '00000000-0000-7000-8000-0000000000ab' } },
      ),
    ).resolves.toBeTruthy();
  });
});

describe("Chek o'qish (9.12.7)", () => {
  async function imageMessage() {
    const f = await createFileFromStream({
      stream: bufferStream(PNG),
      name: 'chek.png',
      purpose: 'SYSTEM',
      maxBytes: 1024 * 1024,
      actor: SYSTEM_ACTOR,
    });
    await inbound({ type: 'IMAGE', fileId: f.id, text: undefined });
    let id = '';
    await waitFor(async () => {
      const m = await prisma.message.findFirst({
        where: { type: 'IMAGE' },
        include: { file: true },
      });
      id = m?.id ?? '';
      return m?.file?.status === 'READY';
    }, 8000);
    return id;
  }

  it("chek → receipts.ingest + ichki izoh, bir fayl ikki marta o'qilmaydi; chek emas → jim", async () => {
    await connectAi();
    fakeAi.handler = (task) =>
      task === 'RECEIPT_READ'
        ? {
            isReceipt: true,
            amount: 350000,
            currency: "so'm",
            date: '2026-12-18',
            from: 'Ali V.',
            to: 'Kompaniya',
            cardLast4: '1234',
            service: 'Click',
            success: true,
          }
        : null;
    const messageId = await imageMessage();
    await waitFor(async () => (await prisma.receiptScan.count()) > 0, 20_000);
    const scan = await prisma.receiptScan.findUniqueOrThrow({ where: { messageId } });
    expect(scan.isReceipt).toBe(true);
    expect(await prisma.paymentReceipt.count({ where: { messageId } })).toBe(1);
    expect(
      await prisma.message.count({
        where: { type: 'EVENT', payload: { path: ['code'], equals: 'RECEIPT_READ' } },
      }),
    ).toBe(1);
    const m = await prisma.message.findUniqueOrThrow({
      where: { id: messageId },
      include: { file: true },
    });
    expect((m.file!.meta as Record<string, { confirmed?: boolean }>).receipt?.confirmed).toBe(true);
    const calls = fakeAi.calls.filter((c) => c.task === 'RECEIPT_READ').length;
    expect(await readReceipt(messageId)).toBe('SKIPPED');
    expect(fakeAi.calls.filter((c) => c.task === 'RECEIPT_READ').length).toBe(calls);
  }, 30_000);

  it("chek emas → ReceiptScan isReceipt=false, to'lov va izoh yo'q", async () => {
    await connectAi();
    fakeAi.handler = (task) =>
      task === 'RECEIPT_READ'
        ? {
            isReceipt: false,
            amount: null,
            currency: null,
            date: null,
            from: null,
            to: null,
            cardLast4: null,
            service: null,
            success: null,
          }
        : null;
    const messageId = await imageMessage();
    expect(await readReceipt(messageId)).toBe('NOT_RECEIPT');
    expect(await prisma.paymentReceipt.count()).toBe(0);
    expect(await prisma.message.count({ where: { type: 'EVENT' } })).toBe(0);
  }, 30_000);

  it('AI xatosi (fake AiCallError) — AiUsage ERROR, ReceiptScan yozilmaydi', async () => {
    await connectAi();
    fakeAi.handler = () => new AiCallError('AI_UNAVAILABLE');
    const messageId = await imageMessage();
    await expect(readReceipt(messageId)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(await prisma.receiptScan.count()).toBe(0);
  }, 30_000);
});
