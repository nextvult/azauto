import type { Readable } from 'node:stream';
import { getAiProvider } from '../../../lib/ai.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { localDate, startOfLocalDay } from '../../../lib/time.js';
import { setMessageTranscript, type Transcriber } from '../../conversations/hooks.js';
import { openFileStream } from '../../files/files.service.js';
import { getCompanyTimezone, getSetting } from '../../settings/settings.service.js';
import { enqueueIntegrationJob } from '../../../jobs/integrations.js';
import { config } from '../core/integrations.service.js';
import type { JobCtx } from '../core/registry.js';
import { getSttProvider, STT_FATAL, sttErrorCode, SttError } from './provider.js';

/** Ovoz → matn (9.11): `Transcript` ishlari, avtomatik rejim, balans. */

export const STT_JOB = '9.stt.transcribe';
export const STT_AUTO_JOB = '9.stt.auto';
const AUTO_PER_TICK = 8;

// --- Limit band qilish (9.11.3): Lua — chegarani tekshirib atomar oshiradi ---

const RESERVE_LUA = `
local sec = tonumber(ARGV[1])
local dayLimit = tonumber(ARGV[2])
local userLimit = tonumber(ARGV[3])
local daySec = tonumber(redis.call('GET', KEYS[1]) or '0')
local userN = tonumber(redis.call('GET', KEYS[2]) or '0')
if dayLimit > 0 and daySec >= dayLimit then return 0 end
if userLimit > 0 and userN >= userLimit then return -1 end
redis.call('INCRBY', KEYS[1], sec)
redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[1], 172800)
redis.call('EXPIRE', KEYS[2], 172800)
return 1
`;

const dayKey = (d: string) => `stt:day:${d}:sec`;
const userKey = (d: string, u: string) => `stt:day:${d}:user:${u}`;

async function reserve(day: string, userId: string, sec: number): Promise<0 | -1 | 1> {
  const daily = (await getSetting('stt.dailyLimitMinutes')) * 60;
  const perUser = await getSetting('stt.perUserDaily');
  return (await redis.eval(
    RESERVE_LUA,
    2,
    dayKey(day),
    userKey(day, userId),
    String(sec),
    String(daily),
    String(perUser),
  )) as 0 | -1 | 1;
}

async function release(day: string, userId: string, sec: number) {
  await redis.multi().decrby(dayKey(day), sec).decr(userKey(day, userId)).exec();
}

// --- Balans (9.11.6) ---

export async function sttBalance(): Promise<{
  credits: number | null;
  minutes: number | null;
  balanceSetAt: string | null;
  /** Admin kiritgan balans (manba 4.20 «kiritilgan balans»). */
  setCredits: number | null;
  /** Kiritilgandan beri sarf (manba 4.20 «shundan beri sarflangani»). */
  spentCredits: number | null;
}> {
  const row = await prisma.integration.findFirst({
    where: { kind: 'STT_AISHA', deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  const price = await getSetting('stt.pricePerMinute');
  const c = row ? config<{ balanceCredits?: number; balanceSetAt?: string }>(row) : {};
  const setCredits = c.balanceCredits ?? null;
  if (setCredits === null || !c.balanceSetAt) {
    return {
      credits: null,
      minutes: null,
      balanceSetAt: c.balanceSetAt ?? null,
      setCredits,
      spentCredits: null,
    };
  }
  const spent = await prisma.transcript.aggregate({
    _sum: { credits: true },
    where: { completedAt: { gte: new Date(c.balanceSetAt) } },
  });
  const spentCredits = Number(spent._sum.credits ?? 0);
  // 1 daqiqa narxi kiritilmaguncha balans hisobi o'chiq (9.26 `stt.pricePerMinute = null`).
  if (price === null) {
    return { credits: null, minutes: null, balanceSetAt: c.balanceSetAt, setCredits, spentCredits };
  }
  const credits = setCredits - spentCredits;
  return {
    credits,
    minutes: price > 0 ? Math.floor(credits / price) : null,
    balanceSetAt: c.balanceSetAt,
    setCredits,
    spentCredits,
  };
}

// --- So'rov (2-modul `Transcriber`) ---

/** Xabar bo'yicha ish yaratadi (yoki qayta ochadi) va navbatga qo'yadi. */
export async function requestTranscript(i: {
  messageId: string;
  userId: string | null;
  manual: boolean;
}): Promise<string | null> {
  const m = await prisma.message.findUnique({
    where: { id: i.messageId },
    select: { id: true, clientId: true, type: true, fileId: true, userId: true },
  });
  if (!m?.fileId) return null;
  const call =
    m.type === 'CALL'
      ? await prisma.call.findFirst({
          where: { messageId: m.id },
          select: { id: true, userId: true },
        })
      : null;
  const subjectType = call ? 'CALL' : 'MESSAGE';
  const subjectId = call?.id ?? m.id;
  const mode = i.manual ? 'MANUAL' : 'AUTO';
  const t = await prisma.transcript.upsert({
    where: { subjectType_subjectId: { subjectType, subjectId } },
    create: {
      subjectType,
      subjectId,
      clientId: m.clientId,
      userId: call?.userId ?? m.userId ?? i.userId,
      messageId: m.id,
      mode,
    },
    update: i.manual ? { mode, status: 'QUEUED', attempts: 0, errorCode: null } : {},
  });
  if (!i.manual && t.status !== 'QUEUED') return t.id;
  if (call) await prisma.call.update({ where: { id: call.id }, data: { transcriptId: t.id } });
  await enqueueIntegrationJob(
    STT_JOB,
    { transcriptId: t.id },
    { jobId: `stt-${t.id}-${Date.now()}` },
  );
  return t.id;
}

export const transcriber: Transcriber = {
  async request(i) {
    await requestTranscript(i);
  },
};

async function readAll(s: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of s) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as string));
  return Buffer.concat(chunks);
}

/** Navbat ishi: o'girish, hisob, natijani 2-modulga yozish, hodisa. */
export async function runTranscript(data: Record<string, unknown>, ctx: JobCtx) {
  const id = String(data.transcriptId);
  const t = await prisma.transcript.findUnique({ where: { id } });
  if (!t || t.status === 'DONE' || t.status === 'NO_SPEECH') return { skipped: true };
  const msg = t.messageId
    ? await prisma.message.findUnique({ where: { id: t.messageId }, select: { fileId: true } })
    : null;
  const file = msg?.fileId
    ? await prisma.file.findUnique({
        where: { id: msg.fileId },
        select: { id: true, mime: true, originalName: true, durationSec: true },
      })
    : null;
  const day = typeof data.day === 'string' ? data.day : null;
  const reservedSec = Number(data.reservedSec ?? 0);

  const fail = async (code: string) => {
    await prisma.transcript.update({
      where: { id },
      data: { status: 'FAILED', errorCode: code, attempts: { increment: 1 } },
    });
    if (t.messageId) await setMessageTranscript(t.messageId, { status: 'FAILED', error: code });
    if (day && t.userId && reservedSec) await release(day, t.userId, reservedSec);
  };

  if (!file) {
    await fail('STT_AUDIO_NOT_FOUND');
    return { status: 'FAILED' };
  }
  const p = await getSttProvider();
  if (!p) {
    await fail('STT_NOT_CONNECTED');
    return { status: 'FAILED' };
  }
  await prisma.transcript.update({ where: { id }, data: { status: 'RUNNING' } });
  try {
    const { body } = await openFileStream(file.id);
    const audio = await readAll(body);
    const call =
      t.subjectType === 'CALL'
        ? await prisma.call.findUnique({ where: { id: t.subjectId }, select: { talkSec: true } })
        : null;
    const durationSec = file.durationSec ?? call?.talkSec ?? 0;
    const r = await p.provider.transcribe({
      audio,
      fileName: file.originalName,
      mime: file.mime,
      durationSec,
      language: await getSetting('stt.language'),
      diarize: t.subjectType === 'CALL',
    });
    const price = await getSetting('stt.pricePerMinute');
    const credits = price ? (r.billedSec / 60) * price : 0;
    const noSpeech = !r.text;
    let summary: Record<string, unknown> | null = null;
    const ai = getAiProvider();
    if (!noSpeech && ai && (await ai.isEnabled('CALL_SUMMARY').catch(() => false))) {
      try {
        const out = await ai.run(
          'CALL_SUMMARY',
          { text: r.text, segments: r.segments },
          { actor: SYSTEM_ACTOR, clientId: t.clientId, priority: 'BACKGROUND' },
        );
        summary = (out.data ?? null) as Record<string, unknown> | null;
      } catch (err) {
        logger.warn({ err, transcriptId: id }, 'CALL_SUMMARY bajarilmadi');
      }
    }
    await prisma.transcript.update({
      where: { id },
      data: {
        status: noSpeech ? 'NO_SPEECH' : 'DONE',
        text: r.text || null,
        segments: r.segments as never,
        summary: (summary ?? undefined) as never,
        audioSec: durationSec,
        billedSec: r.billedSec,
        credits,
        attempts: { increment: 1 },
        errorCode: noSpeech ? 'STT_NO_SPEECH' : null,
        completedAt: new Date(),
      },
    });
    if (t.messageId) {
      await setMessageTranscript(t.messageId, {
        status: noSpeech ? 'FAILED' : 'DONE',
        text: r.text || null,
        analysis: summary ? formatSummary(summary) : null,
        error: noSpeech ? 'STT_NO_SPEECH' : null,
        provider: p.provider.name,
      });
    }
    if (!noSpeech) {
      await domainEvents.emit('transcript.completed', {
        transcriptId: id,
        subjectType: t.subjectType,
        subjectId: t.subjectId,
        clientId: t.clientId,
        summary,
      });
    }
    return { status: noSpeech ? 'NO_SPEECH' : 'DONE' };
  } catch (err) {
    const code = sttErrorCode(err);
    if (STT_FATAL.has(code) || ctx.final) {
      await fail(code);
      return { status: 'FAILED', code };
    }
    await prisma.transcript.update({
      where: { id },
      data: { status: 'QUEUED', errorCode: code, attempts: { increment: 1 } },
    });
    throw err instanceof Error ? err : new SttError(code);
  }
}

function formatSummary(s: Record<string, unknown>): string {
  const lines = [s.wants, s.agreed, s.nextStep].filter((x) => typeof x === 'string' && x);
  return lines.join('\n');
}

// --- Avtomatik rejim (9.11.3) ---

export async function autoTick(now = new Date()): Promise<{ queued: number; reason?: string }> {
  const auto = await getSetting('stt.auto');
  if (!auto.enabled || !auto.calls) return { queued: 0, reason: 'DISABLED' };
  if (!(await getSttProvider())) return { queued: 0, reason: 'NOT_CONNECTED' };
  const bal = await sttBalance();
  if (bal.credits !== null && bal.credits <= 0) return { queued: 0, reason: 'STT_BALANCE_EMPTY' };
  const lock = await redis.set('stt:auto:lock', '1', 'EX', 25, 'NX');
  if (!lock) return { queued: 0, reason: 'LOCKED' };
  try {
    const tz = await getCompanyTimezone();
    const day = localDate(now, tz);
    const from = startOfLocalDay(now, tz);
    const minSec = await getSetting('stt.minCallSec');
    const candidates = await prisma.call.findMany({
      where: {
        startedAt: { gte: from },
        talkSec: { gte: Math.max(1, minSec) },
        recordingStatus: 'READY',
        transcriptId: null,
        userId: { not: null },
        messageId: { not: null },
      },
      orderBy: { startedAt: 'asc' },
      take: 200,
      select: { id: true, userId: true, messageId: true, talkSec: true },
    });
    if (!candidates.length) return { queued: 0 };
    // Bugun eng kam o'girilgan xodim birinchi, keyin eskisi birinchi.
    const counts = new Map<string, number>();
    for (const c of candidates) {
      const u = c.userId!;
      if (!counts.has(u)) counts.set(u, Number((await redis.get(userKey(day, u))) ?? 0));
    }
    const sorted = [...candidates].sort((a, b) => counts.get(a.userId!)! - counts.get(b.userId!)!);
    let queued = 0;
    for (const c of sorted) {
      if (queued >= AUTO_PER_TICK) break;
      const r = await reserve(day, c.userId!, c.talkSec);
      if (r === 0) break;
      if (r === -1) continue;
      counts.set(c.userId!, counts.get(c.userId!)! + 1);
      const t = await prisma.transcript.upsert({
        where: { subjectType_subjectId: { subjectType: 'CALL', subjectId: c.id } },
        create: {
          subjectType: 'CALL',
          subjectId: c.id,
          clientId: (
            await prisma.message.findUniqueOrThrow({
              where: { id: c.messageId! },
              select: { clientId: true },
            })
          ).clientId,
          userId: c.userId,
          messageId: c.messageId,
          mode: 'AUTO',
        },
        update: {},
      });
      await prisma.call.update({ where: { id: c.id }, data: { transcriptId: t.id } });
      await setMessageTranscript(c.messageId!, { status: 'PENDING' });
      await enqueueIntegrationJob(
        STT_JOB,
        { transcriptId: t.id, day, reservedSec: c.talkSec },
        { jobId: `stt-${t.id}` },
      );
      queued++;
    }
    return { queued };
  } finally {
    await redis.del('stt:auto:lock');
  }
}

/** Holat sahifasi (9.11.6). */
export async function sttStatus(now = new Date()) {
  const tz = await getCompanyTimezone();
  const monthStart = new Date(`${localDate(now, tz).slice(0, 7)}-01T00:00:00Z`);
  const dayStart = startOfLocalDay(now, tz);
  const [month, today, row] = await Promise.all([
    prisma.transcript.aggregate({
      _count: true,
      _sum: { billedSec: true, credits: true },
      where: { completedAt: { gte: monthStart }, status: 'DONE' },
    }),
    prisma.transcript.aggregate({
      _sum: { billedSec: true },
      where: { completedAt: { gte: dayStart }, status: 'DONE' },
    }),
    prisma.integration.findFirst({ where: { kind: 'STT_AISHA', deletedAt: null } }),
  ]);
  return {
    connected: !!row && row.status === 'CONNECTED',
    status: row?.status ?? null,
    monthCount: month._count,
    monthMinutes: Math.round((month._sum.billedSec ?? 0) / 60),
    monthCredits: Number(month._sum.credits ?? 0),
    todayMinutes: Math.round((today._sum.billedSec ?? 0) / 60),
    balance: await sttBalance(),
  };
}
