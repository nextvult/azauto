import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Job, Worker } from 'bullmq';
import { logger } from '../../../../lib/logger.js';
import { prisma } from '../../../../lib/prisma.js';
import { createNamedWorker } from '../../../../lib/queue.js';
import { redis } from '../../../../lib/redis.js';
import { openFileStream } from '../../../files/files.service.js';
import { loadSecrets, setStatus } from '../../core/integrations.service.js';
import { pauseAccount } from '../../core/rateLimit.js';
import {
  createMtprotoClient,
  LOGGED_OUT_CODES,
  mtprotoAllowed,
  MtprotoError,
  type MtprotoClient,
  type TgPeerRef,
} from './client.js';
import { intakeTgUpdate, ownTelegramIds, type ConvertCtx } from './inbound.js';
import {
  aliveKey,
  extIdOf,
  hashKey,
  loadApiApp,
  lockKey,
  outQueueName,
  ridKey,
  sentKey,
  tgConfig,
  type OutJob,
  type RpcResults,
  type SendJobResult,
} from './shared.js';

/**
 * `tg-worker` (9.5.2): ulangan har raqam uchun doimiy MTProto ulanishi. Raqam bir vaqtda faqat
 * bitta jarayonda ochiladi (`lock:tgacc:{id}`, TTL 30 s, har 10 s yangilanadi); jarayon o'lsa
 * 30 s ichida boshqasi oladi. Chiquvchi `tg.out` navbatini faqat lock egasi o'qiydi.
 */

interface Session {
  integrationId: string;
  client: MtprotoClient;
  worker: Worker | null;
  ctx: ConvertCtx;
  stopping: boolean;
}

const RENEW_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0`;
const RELEASE_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0`;

const TWO_DAYS = 2 * 86_400;

export interface TgRunner {
  tick(): Promise<void>;
  stop(): Promise<void>;
  /** Testlar uchun: ochiq sessiyalar. */
  sessions(): string[];
}

export function createTgRunner(o: { instanceId?: string } = {}): TgRunner {
  const me = o.instanceId ?? `tgw-${randomUUID()}`;
  const sessions = new Map<string, Session>();
  let ticking: Promise<void> | null = null;

  async function release(id: string) {
    await redis.eval(RELEASE_LUA, 1, lockKey(id), me).catch(() => undefined);
  }

  async function close(s: Session, why: string) {
    if (s.stopping) return;
    s.stopping = true;
    sessions.delete(s.integrationId);
    logger.info({ integrationId: s.integrationId, why }, 'MTProto sessiyasi yopildi');
    await s.worker?.close().catch(() => undefined);
    await s.client.disconnect().catch(() => undefined);
    await release(s.integrationId);
  }

  async function loggedOut(s: Session, code: string) {
    await setStatus(s.integrationId, 'LOGGED_OUT', { code: 'TG_ACCOUNT_LOGGED_OUT', text: code });
    await close(s, code);
  }

  function onUpdate(s: Session) {
    return (u: Parameters<Parameters<MtprotoClient['onUpdate']>[0]>[0]) => {
      if (u.kind === 'loggedOut') {
        void loggedOut(s, u.code);
        return;
      }
      if (u.kind === 'connection') {
        if (u.state === 'connected') void redis.set(aliveKey(s.integrationId), String(Date.now()));
        return;
      }
      if (u.kind === 'message' && !u.message.out && u.message.sender?.accessHash) {
        void redis
          .hset(hashKey(s.integrationId), u.message.peerId, u.message.sender.accessHash)
          .catch(() => undefined);
      }
      void intakeTgUpdate(s.ctx, u).catch((err: unknown) =>
        logger.error({ err, integrationId: s.integrationId }, 'MTProto hodisasi yozilmadi'),
      );
    };
  }

  async function peerOf(s: Session, p: TgPeerRef): Promise<TgPeerRef> {
    if (!p.userId || p.accessHash) return p;
    const h = await redis.hget(hashKey(s.integrationId), p.userId);
    return h ? { ...p, accessHash: h } : p;
  }

  async function withFile<T>(
    fileId: string,
    fn: (path: string, size: number, mime: string) => Promise<T>,
  ) {
    const dir = join(tmpdir(), 'azauto-tg');
    await mkdir(dir, { recursive: true });
    const path = join(dir, randomUUID());
    try {
      const f = await openFileStream(fileId);
      await pipeline(f.body, createWriteStream(path));
      return await fn(path, f.size, f.mime);
    } finally {
      await rm(path, { force: true });
    }
  }

  async function doSend(s: Session, job: Extract<OutJob, { op: 'send' }>): Promise<SendJobResult> {
    if (Date.now() - new Date(job.createdAt).getTime() > tgConfig.maxSendAgeMs) {
      return { ok: false, code: 'TOO_OLD' };
    }
    const id = s.integrationId;
    let peer: TgPeerRef;
    let resolved = null;
    if (job.peer?.userId || job.peer?.username) {
      peer = await peerOf(s, job.peer);
    } else if (job.phone) {
      // 9.5.6: `contacts.resolvePhone`, bo'lmasa `contacts.importContacts`.
      resolved = await s.client.resolvePhone(job.phone);
      if (!resolved) return { ok: false, code: 'TG_NOT_FOUND' };
      if (resolved.accessHash) await redis.hset(hashKey(id), resolved.id, resolved.accessHash);
      peer = { userId: resolved.id, accessHash: resolved.accessHash ?? null };
    } else {
      return { ok: false, code: 'NO_ADDRESS' };
    }
    const peerId = peer.userId ?? resolved?.id ?? '';
    const ids: number[] = [];
    for (const part of job.parts) {
      const prior = await redis.get(ridKey(id, part.randomId));
      if (prior) {
        ids.push(Number(prior));
        continue;
      }
      const sendPart = async (file?: { path: string; size: number; mime: string }) =>
        s.client.sendMessage({
          peer,
          randomId: part.randomId,
          ...(part.text ? { text: part.text } : {}),
          ...(part.replyToMsgId ? { replyToMsgId: part.replyToMsgId } : {}),
          ...(part.location ? { location: part.location } : {}),
          ...(part.sticker ? { sticker: part.sticker } : {}),
          ...(file && part.fileKind
            ? {
                file: {
                  path: file.path,
                  name: `${part.fileKind.toLowerCase()}-${job.messageId.slice(0, 8)}`,
                  mime: file.mime,
                  size: file.size,
                  kind: part.fileKind,
                },
              }
            : {}),
        });
      let r: { id: number } | null;
      try {
        r = part.fileId
          ? await withFile(part.fileId, (path, size, mime) => sendPart({ path, size, mime }))
          : await sendPart();
      } catch (err) {
        const e = MtprotoError.from(err);
        // Shu `random_id` bilan xabar avval ketgan (9.5.5): ikkinchi nusxa yo'q.
        if (e?.code === 'RANDOM_ID_DUPLICATE') continue;
        throw err;
      }
      if (!r) return { ok: false, code: 'UNCONFIRMED' };
      ids.push(r.id);
      const ext = extIdOf(peerId, r.id);
      await redis.set(ridKey(id, part.randomId), String(r.id), 'EX', TWO_DAYS);
      await redis.set(sentKey(id, ext), job.messageId, 'EX', TWO_DAYS);
    }
    return { ok: true, peerId, ids, resolved };
  }

  async function process(s: Session, job: Job<OutJob>): Promise<unknown> {
    const data = job.data;
    try {
      switch (data.op) {
        case 'send':
          return await doSend(s, data);
        case 'download': {
          const dir = join(tmpdir(), 'azauto-tg');
          await mkdir(dir, { recursive: true });
          const path = join(dir, randomUUID());
          const r = await s.client.downloadMedia(await peerOf(s, data.peer), data.messageId, path);
          return { path, size: r.size } satisfies RpcResults['download'];
        }
        case 'history':
          return {
            messages: await s.client.getHistory(await peerOf(s, data.peer), data.limit),
          } satisfies RpcResults['history'];
        case 'stickers':
          return { items: await s.client.listStickers() } satisfies RpcResults['stickers'];
      }
    } catch (err) {
      const e = MtprotoError.from(err);
      if (e && LOGGED_OUT_CODES.has(e.code)) void loggedOut(s, e.code);
      if (e?.code === 'FLOOD_WAIT' && e.seconds) await pauseAccount(s.integrationId, e.seconds);
      if (data.op === 'send') {
        return { ok: false, code: e?.code ?? 'PROVIDER_ERROR', seconds: e?.seconds ?? null };
      }
      throw err;
    }
  }

  async function open(row: { id: string; externalId: string | null }) {
    const id = row.id;
    const got = await redis.set(lockKey(id), me, 'PX', tgConfig.lockTtlMs, 'NX');
    if (!got) return;
    let client: MtprotoClient | null = null;
    try {
      const app = await loadApiApp();
      const session = (await loadSecrets(id)).session;
      if (!session) throw new MtprotoError('AUTH_KEY_UNREGISTERED');
      const account = await prisma.channelAccount.findFirst({
        where: { channel: 'TELEGRAM', integrationId: id, deletedAt: null },
        select: { id: true },
      });
      if (!account) throw new Error('ChannelAccount topilmadi');
      client = await createMtprotoClient({ ...app, session });
      const s: Session = {
        integrationId: id,
        client,
        worker: null,
        stopping: false,
        ctx: {
          integrationId: id,
          accountId: account.id,
          selfId: row.externalId ?? '',
          ownIds: await ownTelegramIds(),
        },
      };
      client.onUpdate(onUpdate(s));
      await client.connect();
      const meUser = await client.getMe();
      s.ctx.selfId = meUser.id;
      sessions.set(id, s);
      await redis.set(aliveKey(id), String(Date.now()));
      // Uzilish paytida tushib qolganlar (9.5.4).
      await client.catchUp();
      s.worker = createNamedWorker(outQueueName(id), (job: Job<OutJob>) => process(s, job), {
        concurrency: 1,
      });
      logger.info({ integrationId: id }, 'MTProto sessiyasi ochildi');
    } catch (err) {
      const e = MtprotoError.from(err);
      await client?.disconnect().catch(() => undefined);
      sessions.delete(id);
      await release(id);
      if (e && LOGGED_OUT_CODES.has(e.code)) {
        await setStatus(id, 'LOGGED_OUT', { code: 'TG_ACCOUNT_LOGGED_OUT', text: e.code });
        return;
      }
      logger.warn({ err, integrationId: id }, 'MTProto sessiyasi ochilmadi');
    }
  }

  async function runTick() {
    if (!mtprotoAllowed()) {
      for (const s of [...sessions.values()]) await close(s, 'mode');
      return;
    }
    const rows = await prisma.integration.findMany({
      where: { kind: 'TELEGRAM_ACCOUNT', deletedAt: null, status: 'CONNECTED' },
      select: { id: true, externalId: true },
    });
    const want = new Set(rows.map((r) => r.id));
    for (const s of [...sessions.values()]) {
      if (!want.has(s.integrationId)) {
        await close(s, 'disconnected');
        continue;
      }
      const ok = await redis.eval(RENEW_LUA, 1, lockKey(s.integrationId), me, tgConfig.lockTtlMs);
      if (Number(ok) !== 1) {
        await close(s, 'lock-lost');
        continue;
      }
      if (s.client.isConnected()) await redis.set(aliveKey(s.integrationId), String(Date.now()));
    }
    for (const r of rows) if (!sessions.has(r.id)) await open(r);
  }

  return {
    async tick() {
      ticking ??= runTick().finally(() => (ticking = null));
      await ticking;
    },
    async stop() {
      await ticking?.catch(() => undefined);
      for (const s of [...sessions.values()]) await close(s, 'stop');
    },
    sessions: () => [...sessions.keys()],
  };
}

/** `tg-worker.ts` jarayoni: har 10 s `tick`. */
export function startTgRunner(o: { instanceId?: string } = {}) {
  const runner = createTgRunner(o);
  const run = () =>
    runner.tick().catch((err: unknown) => logger.error({ err }, 'tg-worker tick xato'));
  void run();
  const t = setInterval(run, tgConfig.tickMs);
  return {
    runner,
    async stop() {
      clearInterval(t);
      await runner.stop();
    },
  };
}
