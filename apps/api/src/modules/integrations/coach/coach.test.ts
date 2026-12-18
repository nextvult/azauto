import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { registerAiProvider, type AiProvider } from '../../../lib/ai.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { prisma } from '../../../lib/prisma.js';
import { seedConv } from '../../../../test/conv.js';
import { nextPhone } from '../../../../test/crm.js';
import { api, bearer, createAndLogin, createUser } from '../../../../test/helpers.js';
import { registerIntegrations } from '../index.js';
import { processCompletedCall } from '../telephony/calls.service.js';
import { coachBotProvider } from './bot.js';
import { evaluateCall, gradeDay, sendDailyReport } from './coach.service.js';

const calls: string[] = [];
const fakeAi: AiProvider = {
  isEnabled: () => Promise.resolve(true),
  run: (task) => {
    calls.push(task);
    const data: Record<string, unknown> = {
      CALL_COACH: {
        score: 84,
        tone: 90,
        clarity: 70,
        talkShareStaff: 55,
        talkShareClient: 45,
        outcome: 'AGREED',
        strengths: ['Salomlashdi'],
        improvements: [{ text: 'Narxni asoslang', example: 'Bu asl detal…' }],
        summary: 'Yaxshi suhbat.',
      },
      COACH_DAILY_ADVICE: { advice: 'Ertaga 10 ta qo`ng`iroq.' },
      COACH_MONTHLY_MISTAKES: { items: ['Narx'] },
    };
    return Promise.resolve({ data: data[task] ?? {}, usageId: 'u', model: 'fake' } as never);
  },
};

beforeAll(() => {
  registerIntegrations();
});
beforeEach(async () => {
  await seedConv();
  calls.length = 0;
  registerAiProvider(fakeAi);
});
afterEach(() => registerAiProvider(null));

let seq = 0;
async function callWithTranscript(userId: string, text = 'Assalomu alaykum! '.repeat(10)) {
  seq += 1;
  const startedAt = new Date(Date.now() - 200_000);
  const r = await processCompletedCall({
    source: 'PBX',
    externalId: `coach-${seq}-${Date.now()}`,
    direction: 'OUT',
    result: 'ANSWERED',
    phone: nextPhone(),
    segment: 'RETAIL',
    isWholesaleLine: false,
    userId,
    startedAt,
    endedAt: new Date(startedAt.getTime() + 60_000),
    talkSec: 60,
  });
  if (r.status !== 'accepted') throw new Error('call');
  await prisma.transcript.create({
    data: {
      subjectType: 'CALL',
      subjectId: r.callId,
      clientId: r.clientId!,
      userId,
      mode: 'AUTO',
      status: 'DONE',
      text,
    },
  });
  return r.callId;
}

describe('Suhbat murabbiyi (9.13)', () => {
  it('qo`ng`iroq bahosi: CallEvaluation, coach.call_evaluated; qisqa matn baholanmaydi', async () => {
    const u = await createUser({ role: 'OPERATOR' });
    const got: unknown[] = [];
    const off = domainEvents.on('coach.call_evaluated', (p) => void got.push(p));
    const callId = await callWithTranscript(u.id);
    expect(await evaluateCall(callId)).toEqual({ status: 'DONE', score: 84 });
    const e = await prisma.callEvaluation.findUniqueOrThrow({ where: { callId } });
    expect(e).toMatchObject({ userId: u.id, outcome: 'AGREED', score: 84 });
    expect(got).toHaveLength(1);
    off();
    const short = await callWithTranscript(u.id, 'Salom');
    expect(await evaluateCall(short)).toEqual({ status: 'SKIPPED', reason: 'SHORT_TEXT' });
  });

  it('API: 401; boshqa xodim qo`ng`irog`i 404; egasi baholaydi va ko`radi', async () => {
    const op = await createAndLogin('OPERATOR');
    const other = await createAndLogin('OPERATOR');
    const callId = await callWithTranscript(op.userId);
    expect((await api().post(`/api/v1/coach/calls/${callId}/evaluate`)).status).toBe(401);
    expect(
      (await api().post(`/api/v1/coach/calls/${callId}/evaluate`).set(bearer(other.accessToken)))
        .status,
    ).toBe(404);
    const r = await api()
      .post(`/api/v1/coach/calls/${callId}/evaluate`)
      .set(bearer(op.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.score).toBe(84);
    const g = await api().get(`/api/v1/coach/calls/${callId}`).set(bearer(op.accessToken));
    expect(g.body.strengths).toEqual(['Salomlashdi']);
    expect((await api().get('/api/v1/coach/calls/x').set(bearer(op.accessToken))).status).toBe(400);
  });

  it('AI ulanmagan → qo`lda AI_NOT_CONNECTED, avtomatikda o`tkaziladi', async () => {
    registerAiProvider(null);
    const op = await createAndLogin('OPERATOR');
    const callId = await callWithTranscript(op.userId);
    expect(await evaluateCall(callId)).toEqual({ status: 'SKIPPED', reason: 'DISABLED' });
    const r = await api()
      .post(`/api/v1/coach/calls/${callId}/evaluate`)
      .set(bearer(op.accessToken));
    expect(r.body.error?.code ?? r.body.code).toBe('AI_NOT_CONNECTED');
  });

  it('kun bahosi chegaralari', () => {
    const g = {
      goodScore: 80,
      lowScore: 60,
      goodSales: 2,
      goodConnect: 60,
      lowConnect: 40,
      lowConnectMinOutgoing: 5,
      lowOverdue: 20,
      goodOverdueMax: 5,
      goodCallsRatio: 1.2,
      lowActivityRatio: 0.5,
    };
    const m = {
      messages: 10,
      repliedClients: 5,
      salesCount: 0,
      salesSumUzs: '0',
      overdueTasks: 0,
      callsOut: 4,
      callsIn: 0,
      callsNotReached: 1,
      talkSec: 100,
    };
    const team = { messages: 10, calls: 5 };
    expect(gradeDay(m, { avgScore: 85 }, team, g)).toBe('GOOD');
    expect(gradeDay(m, { avgScore: 50 }, team, g)).toBe('LOW');
    expect(gradeDay(m, { avgScore: 70 }, team, g)).toBe('AVERAGE');
    expect(gradeDay({ ...m, overdueTasks: 21 }, { avgScore: null }, team, g)).toBe('LOW');
    // Ikkalasi ham bo'lsa GOOD.
    expect(gradeDay({ ...m, salesCount: 3, overdueTasks: 30 }, { avgScore: null }, team, g)).toBe(
      'GOOD',
    );
  });

  it('kunlik hisobot: bir marta yuboriladi; xodim faqat o`zinikini ko`radi', async () => {
    const op = await createAndLogin('OPERATOR');
    const other = await createAndLogin('OPERATOR');
    const date = '2026-12-17';
    expect(await sendDailyReport(op.userId, 'RETAIL', date)).toBe('SENT');
    expect(await sendDailyReport(op.userId, 'RETAIL', date)).toBe('ALREADY');
    await sendDailyReport(other.userId, 'RETAIL', date);
    const rep = await prisma.coachDailyReport.findFirstOrThrow({ where: { userId: op.userId } });
    expect(rep.advice).toContain('Ertaga');
    expect(rep.sentAt).toBeTruthy();
    const mine = await api().get(`/api/v1/coach/daily?date=${date}`).set(bearer(op.accessToken));
    expect(mine.body.items).toHaveLength(1);
    expect(
      (
        await api()
          .get(`/api/v1/coach/daily?date=${date}&userId=${other.userId}`)
          .set(bearer(op.accessToken))
      ).status,
    ).toBe(403);
    const admin = await createAndLogin('ADMIN');
    const all = await api().get(`/api/v1/coach/daily?date=${date}`).set(bearer(admin.accessToken));
    expect(all.body.items).toHaveLength(2);
  });

  it('oylik: xodim o`z qatori; xatolar faqat admin, keshlanadi', async () => {
    const op = await createAndLogin('OPERATOR');
    const other = await createUser({ role: 'OPERATOR' });
    await callWithTranscript(op.userId);
    await callWithTranscript(other.id);
    const month = new Date().toISOString().slice(0, 7);
    const m = await api().get(`/api/v1/coach/monthly?month=${month}`).set(bearer(op.accessToken));
    expect(m.status).toBe(200);
    expect(m.body.items.map((i: { userId: string }) => i.userId)).toEqual([op.userId]);
    expect(
      (
        await api()
          .post('/api/v1/coach/monthly/mistakes')
          .set(bearer(op.accessToken))
          .send({ month })
      ).status,
    ).toBe(403);
    const admin = await createAndLogin('ADMIN');
    for (let i = 0; i < 2; i++) {
      const r = await api()
        .post('/api/v1/coach/monthly/mistakes')
        .set(bearer(admin.accessToken))
        .send({ month });
      expect(r.status).toBe(200);
    }
    expect(calls.filter((c) => c === 'COACH_MONTHLY_MISTAKES')).toHaveLength(1);
    expect(
      (
        await api()
          .post('/api/v1/coach/monthly/mistakes')
          .set(bearer(admin.accessToken))
          .send({ month: '2026-13' })
      ).status,
    ).toBe(400);
  });

  it('bot: kecha, oxirgi suhbatlar, maslahat matni', async () => {
    const u = await createUser({ role: 'OPERATOR' });
    await sendDailyReport(u.id, 'RETAIL', '2026-12-16');
    expect(await coachBotProvider.dailyReport(u.id, '2026-12-16')).toContain('2026-12-16');
    const callId = await callWithTranscript(u.id);
    await evaluateCall(callId);
    expect(await coachBotProvider.recentCalls(u.id)).toContain('84');
    expect(typeof (await coachBotProvider.tips(u.id))).toBe('string');
  });
});
