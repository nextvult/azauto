import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  accounts,
  conv,
  inbound,
  nextExternalId,
  outbox,
  seedConv,
  sendAs,
  setAccountConfig,
  sleep,
  startConvWorkers,
  waitStatus,
} from '../../../test/conv.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { redis } from '../../lib/redis.js';
import { bufferStream, createFileFromStream } from '../files/files.service.js';
import { outboundConfig, requeueStuckOutbound } from './outbound.js';
import { sendSystemMessage } from './send.service.js';

beforeAll(() => {
  startConvWorkers();
});
beforeEach(seedConv);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});
function capture<E extends Parameters<typeof domainEvents.on>[0]>(name: E) {
  const got: Array<Record<string, unknown>> = [];
  cleanups.push(domainEvents.on(name, (p) => void got.push(p as Record<string, unknown>)));
  return got;
}

async function textFile(userId: string, name = 'hujjat.txt', content = 'salom dunyo') {
  return createFileFromStream({
    stream: bufferStream(Buffer.from(content)),
    name,
    purpose: 'CHAT_UPLOAD',
    maxBytes: 8 * 1024 * 1024,
    actor: { ...SYSTEM_ACTOR, userId },
  });
}

describe('yuborish (2.7)', () => {
  it('matn: QUEUED → SENT; needsReply false, unread 0, conversation.replied bir marta', async () => {
    const replied = capture('conversation.replied');
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const res = await sendAs(op.accessToken, a.clientId!);
    expect(res.status).toBe(201);
    expect(res.body.messages).toHaveLength(1);
    expect(res.body.messages[0]).toMatchObject({
      status: 'QUEUED',
      direction: 'OUT',
      authorType: 'USER',
    });
    const m = await waitStatus(res.body.messages[0].id, 'SENT');
    expect(m.attempts).toBe(1);
    const c = await conv(a.clientId!);
    expect(c).toMatchObject({ needsReply: false, unreadCount: 0, lastMessageStatus: 'SENT' });
    expect(replied).toHaveLength(1);
    expect(replied[0]).toMatchObject({ clientId: a.clientId, userId: op.userId, via: 'MESSAGE' });
    const box = await outbox();
    expect(box).toHaveLength(1);
    expect(box[0]).toMatchObject({ messageId: m.id, text: 'Javob', humanAgent: false });
  });

  it("bir xil clientMessageId → yangi xabar yo'q, 200 va o'sha xabar", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const clientMessageId = randomUUID();
    const r1 = await sendAs(op.accessToken, a.clientId!, { clientMessageId });
    const r2 = await sendAs(op.accessToken, a.clientId!, {
      clientMessageId,
      expectedOwnerId: op.userId,
    });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(r2.body.messages[0].id).toBe(r1.body.messages[0].id);
    expect(await prisma.message.count({ where: { direction: 'OUT' } })).toBe(1);
  });

  it('matn + 3 fayl → 4 xabar bitta batchId, tartib bilan; caption bilan 3 ta', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    await setAccountConfig('RETAIL', { capabilities: { supports: { caption: false } } });
    const u = op.userId;
    const files = [
      await textFile(u, 'a.txt'),
      await textFile(u, 'b.txt'),
      await textFile(u, 'c.txt'),
    ];
    const r = await sendAs(op.accessToken, a.clientId!, {
      text: 'Mana',
      fileIds: files.map((f) => f.id),
    });
    expect(r.status).toBe(201);
    expect(r.body.messages.map((m: { type: string }) => m.type)).toEqual([
      'TEXT',
      'FILE',
      'FILE',
      'FILE',
    ]);
    expect(new Set(r.body.messages.map((m: { batchId: string }) => m.batchId)).size).toBe(1);
    for (const m of r.body.messages) await waitStatus(m.id, 'SENT');
    const box = await outbox();
    expect(box.map((x) => x.messageId)).toEqual(r.body.messages.map((m: { id: string }) => m.id));

    await setAccountConfig('RETAIL', {});
    const more = [
      await textFile(u, 'd.txt'),
      await textFile(u, 'e.txt'),
      await textFile(u, 'f.txt'),
    ];
    const r2 = await sendAs(op.accessToken, a.clientId!, {
      text: 'Sarlavha',
      fileIds: more.map((f) => f.id),
      expectedOwnerId: op.userId,
    });
    expect(r2.body.messages).toHaveLength(3);
    expect(r2.body.messages[0]).toMatchObject({ type: 'FILE', text: 'Sarlavha' });
  });

  it("mas'ulsiz mijozga ikki operator parallel yozadi → faqat biri ketadi; ikkinchisi 409 (ism bilan)", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const a = await inbound();
    const [r1, r2] = await Promise.all([
      sendAs(op1.accessToken, a.clientId!, { text: 'Op1' }),
      sendAs(op2.accessToken, a.clientId!, { text: 'Op2' }),
    ]);
    const ok = [r1, r2].filter((r) => r.status === 201);
    const taken = [r1, r2].filter((r) => r.status === 409);
    expect(ok).toHaveLength(1);
    expect(taken).toHaveLength(1);
    expect(taken[0]!.body.error.code).toBe('MESSAGE_CLIENT_TAKEN');
    const winner = ok[0] === r1 ? op1 : op2;
    expect(taken[0]!.body.error.details).toMatchObject({
      ownerId: winner.userId,
      ownerName: expect.any(String),
    });
    const client = await prisma.client.findUniqueOrThrow({ where: { id: a.clientId! } });
    expect(client.ownerId).toBe(winner.userId);
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: a.dealId! } })).status).toBe('OPEN');
    expect(await prisma.message.count({ where: { direction: 'OUT' } })).toBe(1);
    await waitStatus(ok[0]!.body.messages[0].id, 'SENT');
    await sleep(100);
    const box = await outbox();
    expect(box).toHaveLength(1);
    expect(box[0]!.text).toBe(winner === op1 ? 'Op1' : 'Op2');
  });

  it('eskirgan expectedOwnerId (null) — mijoz boshqasiniki → 409, xabar saqlanmaydi', async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const a = await inbound();
    await prisma.client.update({ where: { id: a.clientId! }, data: { ownerId: op1.userId } });
    const r = await sendAs(op2.accessToken, a.clientId!, { expectedOwnerId: null });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({
      code: 'MESSAGE_CLIENT_TAKEN',
      details: { ownerId: op1.userId },
    });
    expect(await prisma.message.count({ where: { direction: 'OUT' } })).toBe(0);
    expect(await outbox()).toHaveLength(0);
  });

  it("admin mas'ulsiz mijozga yozadi → mas'ul bo'lmaydi; optom menejer → murojaat OPEN, mas'ul yo'q", async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    expect((await sendAs(admin.accessToken, a.clientId!)).status).toBe(201);
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: a.clientId! } })).ownerId,
    ).toBeNull();
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: a.dealId! } })).status).toBe('OPEN');

    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const w = await inbound({ accountId: accounts.WHOLESALE });
    const r = await sendAs(wm.accessToken, w.clientId!);
    expect(r.status).toBe(201);
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: w.clientId! } })).ownerId,
    ).toBeNull();
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: w.dealId! } })).status).toBe('OPEN');
  });

  it('FAIL_TIMES n=2 → 3-urinishda SENT (attempts 3); n=10 → 4 urinishdan keyin FAILED NETWORK_ERROR, message.failed bir marta', async () => {
    const failed = capture('message.failed');
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    await setAccountConfig('RETAIL', { behavior: { type: 'FAIL_TIMES', n: 2 } });
    const r = await sendAs(op.accessToken, a.clientId!);
    const m = await waitStatus(r.body.messages[0].id, 'SENT');
    expect(m.attempts).toBe(3);

    await setAccountConfig('RETAIL', { behavior: { type: 'FAIL_TIMES', n: 10 } });
    const r2 = await sendAs(op.accessToken, a.clientId!, { expectedOwnerId: op.userId });
    const m2 = await waitStatus(r2.body.messages[0].id, 'FAILED');
    expect(m2).toMatchObject({ failReason: 'NETWORK_ERROR', attempts: 4 });
    await sleep(100);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({
      messageId: m2.id,
      reason: 'NETWORK_ERROR',
      authorType: 'USER',
    });
  });

  it("retryable bo'lmagan xato → darhol FAILED; needsReply true qoladi; qayta yuborish → SENT; SENT ni qayta → 409", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    await setAccountConfig('RETAIL', {
      behavior: { type: 'FAIL', reason: 'RECIPIENT_NOT_FOUND', retryable: false },
    });
    const r = await sendAs(op.accessToken, a.clientId!);
    const m = await waitStatus(r.body.messages[0].id, 'FAILED');
    expect(m).toMatchObject({ failReason: 'RECIPIENT_NOT_FOUND', attempts: 1 });
    expect((await conv(a.clientId!)).needsReply).toBe(true);

    await setAccountConfig('RETAIL', {});
    const re = await api()
      .post(`/api/v1/messages/${m.id}/resend`)
      .set(bearer(op.accessToken))
      .send({});
    expect(re.status).toBe(200);
    expect(re.body).toMatchObject({ status: 'QUEUED', failReason: null });
    await waitStatus(m.id, 'SENT');
    expect((await conv(a.clientId!)).needsReply).toBe(false);
    const again = await api()
      .post(`/api/v1/messages/${m.id}/resend`)
      .set(bearer(op.accessToken))
      .send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('MESSAGE_NOT_RESENDABLE');
  });

  it("worker yuborish paytida o'lsa (navbatdagi ish yo'qolsa) → qayta navbatga tushadi va bir marta ketadi", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    // Ishni navbatdan olib tashlash (Redis yo'qotishi / o'lgan worker).
    const queue = getQueue(QUEUES.outbound);
    await queue.pause();
    try {
      const r = await sendAs(op.accessToken, a.clientId!);
      const id = r.body.messages[0].id as string;
      const m = await prisma.message.findUniqueOrThrow({ where: { id } });
      await waitFor(async () => !!(await queue.getJob(m.batchId!)));
      await (await queue.getJob(m.batchId!))!.remove();
      await redis.del('outbound:jobs');
      expect(await requeueStuckOutbound(new Date())).toBe(0); // hali 2 daqiqa o'tmagan
      const later = new Date(Date.now() + outboundConfig.stuckAfterMs + 1000);
      expect(await requeueStuckOutbound(later)).toBe(1);
      expect(await requeueStuckOutbound(later)).toBe(0); // ishi bor — takror qo'yilmaydi
      await queue.resume();
      await waitStatus(id, 'SENT');
      await sleep(150);
      expect((await outbox()).filter((x) => x.messageId === id)).toHaveLength(1);
    } finally {
      await queue.resume();
    }
  });

  it("xodim javobi va mijozning yangi xabari bir vaqtda → deadlock yo'q, har xabar kanalga bir marta ketadi", async () => {
    const op = await createAndLogin('OPERATOR');
    const from = { externalId: nextExternalId(), displayName: 'Mijoz' };
    const a = await inbound({ from });
    const first = await sendAs(op.accessToken, a.clientId!);
    expect(first.status).toBe(201);
    const ids: string[] = [first.body.messages[0].id];
    await waitStatus(ids[0]!, 'SENT');
    // `markSent` (worker) va kiruvchi xabar bitta mijoz qatorlariga parallel yozadi.
    for (let i = 0; i < 25; i++) {
      const [res] = await Promise.all([
        sendAs(op.accessToken, a.clientId!, { expectedOwnerId: op.userId, text: `Javob ${i}` }),
        inbound({ from, text: `Savol ${i}` }),
        inbound({ from, text: `Yana ${i}` }),
      ]);
      expect(res.status).toBe(201);
      ids.push(res.body.messages[0].id);
    }
    // Mijoz keyin yozgani uchun oldingi javoblar `READ` bo'lishi ham mumkin.
    for (const id of ids) {
      const m = await waitStatus(id, ['SENT', 'DELIVERED', 'READ']);
      expect(m.attempts).toBe(1);
    }
    expect(await outbox()).toHaveLength(ids.length);
  });

  it('oyna: 25 soat → xodim humanAgent bilan; AI → FAILED WINDOW_EXPIRED; 8 kun → xodim ham FAILED', async () => {
    const op = await createAndLogin('OPERATOR');
    const from = { externalId: nextExternalId() };
    const a = await inbound({ from, at: new Date(Date.now() - 25 * 3600_000) });
    const r = await sendAs(op.accessToken, a.clientId!);
    await waitStatus(r.body.messages[0].id, 'SENT');
    expect((await outbox())[0]).toMatchObject({ humanAgent: true });

    const ai = await sendSystemMessage({
      clientId: a.clientId!,
      authorType: 'AI',
      purpose: 'NIGHT_AUTOREPLY',
      text: 'AI javobi',
      idempotencyKey: `ai:${a.clientId}`,
    });
    expect(ai.status).toBe('QUEUED');
    const aim = await waitStatus((ai as { message: { id: string } }).message.id, 'FAILED');
    expect(aim.failReason).toBe('WINDOW_EXPIRED');

    const b = await inbound({
      from: { externalId: nextExternalId() },
      at: new Date(Date.now() - 8 * 24 * 3600_000),
    });
    const r2 = await sendAs(op.accessToken, b.clientId!);
    const m2 = await waitStatus(r2.body.messages[0].id, 'FAILED');
    expect(m2.failReason).toBe('WINDOW_EXPIRED');
  });

  it('supports.location=false → 400 MESSAGE_CONTENT_UNSUPPORTED, xabar saqlanmaydi', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    await setAccountConfig('RETAIL', { capabilities: { supports: { location: false } } });
    const r = await sendAs(op.accessToken, a.clientId!, {
      text: undefined,
      location: { lat: 41.3, lng: 69.2 },
    });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatchObject({
      code: 'MESSAGE_CONTENT_UNSUPPORTED',
      details: { reason: 'LOCATION' },
    });
    expect(await prisma.message.count({ where: { direction: 'OUT' } })).toBe(0);
    // Bo'sh xabar va uzun matn.
    expect((await sendAs(op.accessToken, a.clientId!, { text: '  ' })).body.error.code).toBe(
      'MESSAGE_EMPTY',
    );
    await setAccountConfig('RETAIL', { capabilities: { maxTextLength: 10, splitLongText: false } });
    const long = await sendAs(op.accessToken, a.clientId!, { text: 'x'.repeat(11) });
    expect(long.body.error).toMatchObject({ code: 'MESSAGE_TEXT_TOO_LONG', details: { max: 10 } });
  });

  it('sendSystemMessage(AUTO): bloklangan mijoz → SKIPPED CLIENT_BLOCKED; bir xil kalit → bitta xabar', async () => {
    const a = await inbound();
    const key = `auto:${a.clientId}:1`;
    const r1 = await sendSystemMessage({
      clientId: a.clientId!,
      authorType: 'AUTO',
      purpose: 'STAGE_AUTO_MESSAGE',
      text: 'Avto',
      idempotencyKey: key,
    });
    const r2 = await sendSystemMessage({
      clientId: a.clientId!,
      authorType: 'AUTO',
      purpose: 'STAGE_AUTO_MESSAGE',
      text: 'Avto',
      idempotencyKey: key,
    });
    expect(r1.status).toBe('QUEUED');
    expect(r2.status).toBe('QUEUED');
    expect(await prisma.message.count({ where: { direction: 'OUT' } })).toBe(1);
    const m = await waitStatus((r1 as { message: { id: string } }).message.id, 'SENT');
    expect(m).toMatchObject({ authorType: 'AUTO', purpose: 'STAGE_AUTO_MESSAGE' });
    // AUTO javob belgisini o'chirmaydi.
    expect((await conv(a.clientId!)).needsReply).toBe(true);

    await prisma.client.update({ where: { id: a.clientId! }, data: { isBlocked: true } });
    const blocked = await sendSystemMessage({
      clientId: a.clientId!,
      authorType: 'AUTO',
      purpose: 'STAGE_AUTO_MESSAGE',
      text: 'x',
      idempotencyKey: `${key}:2`,
    });
    expect(blocked).toEqual({ status: 'SKIPPED', reason: 'CLIENT_BLOCKED' });
    const ws = await sendSystemMessage({
      clientId: a.clientId!,
      authorType: 'SYSTEM',
      purpose: 'RECEIPT_CONFIRMED',
      text: 'x',
      idempotencyKey: `${key}:3`,
      windowSafetyHours: 30,
    });
    expect(ws).toEqual({ status: 'SKIPPED', reason: 'WINDOW_CLOSED' });
  });

  it("ichki izoh mijozga ketmaydi; needsReply va lastMessage o'zgarmaydi", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const before = await conv(a.clientId!);
    const r = await sendAs(op.accessToken, a.clientId!, { mode: 'NOTE', text: 'Ichki izoh' });
    expect(r.status).toBe(201);
    expect(r.body.messages[0]).toMatchObject({ type: 'NOTE', direction: 'INTERNAL' });
    await sleep(200);
    expect(await outbox()).toHaveLength(0);
    const after = await conv(a.clientId!);
    expect(after).toMatchObject({
      needsReply: true,
      lastMessageId: before.lastMessageId,
      unreadCount: 1,
    });
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: a.clientId! } })).ownerId,
    ).toBeNull();
  });

  it("operator ADMIN_NOTE yozsa → 403; admin izohi operatorning tarixi va qidiruvida yo'q", async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    const denied = await sendAs(op.accessToken, a.clientId!, {
      mode: 'ADMIN_NOTE',
      text: 'maxfiy',
    });
    expect(denied.status).toBe(403);
    const ok = await sendAs(admin.accessToken, a.clientId!, {
      mode: 'ADMIN_NOTE',
      text: 'maxfiy izoh',
    });
    expect(ok.status).toBe(201);
    const list = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages`)
      .set(bearer(op.accessToken));
    expect(list.body.items.some((m: { type: string }) => m.type === 'ADMIN_NOTE')).toBe(false);
    const s = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages/search?q=maxfiy`)
      .set(bearer(op.accessToken));
    expect(s.body.items).toHaveLength(0);
    const sa = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages/search?q=maxfiy`)
      .set(bearer(admin.accessToken));
    expect(sa.body.items).toHaveLength(1);
  });

  it('replyTo: admin izohi matni operatorga chiqmaydi; begona mijoz yoki admin izohiga javob → 400', async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    const note = await sendAs(admin.accessToken, a.clientId!, {
      mode: 'ADMIN_NOTE',
      text: 'maxfiy-izoh-matni',
    });
    expect(note.status).toBe(201);
    const noteId = note.body.messages[0].id as string;
    // Admin o'z izohiga oddiy izoh bilan javob qiladi (ruxsat bor).
    const reply = await sendAs(admin.accessToken, a.clientId!, {
      mode: 'NOTE',
      text: 'ok',
      replyToId: noteId,
    });
    expect(reply.status).toBe(201);
    const list = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages`)
      .set(bearer(op.accessToken));
    expect(JSON.stringify(list.body)).not.toContain('maxfiy-izoh-matni');
    const adminList = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages`)
      .set(bearer(admin.accessToken));
    expect(JSON.stringify(adminList.body)).toContain('maxfiy-izoh-matni');

    // Operator admin izohiga javob qila olmaydi (NOTE ham, MESSAGE ham).
    for (const mode of ['NOTE', 'MESSAGE']) {
      const r = await sendAs(op.accessToken, a.clientId!, { mode, text: 'x', replyToId: noteId });
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('MESSAGE_REPLY_INVALID');
    }
    // Boshqa mijoz xabariga izoh orqali javob — 400 (oldin: 201 va begona matn iqtibosi).
    const b = await inbound({ text: 'begona-mijoz-matni' });
    const foreign = await prisma.message.findFirstOrThrow({
      where: { clientId: b.clientId!, direction: 'IN' },
    });
    const bad = await sendAs(op.accessToken, a.clientId!, {
      mode: 'NOTE',
      text: 'x',
      replyToId: foreign.id,
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('MESSAGE_REPLY_INVALID');
  });

  it("mentions: faol bo'lmagan xodim → 400; to'g'ri bo'lsa message.note_created belgilanganlar bilan", async () => {
    const notes = capture('message.note_created');
    const op = await createAndLogin('OPERATOR');
    const colleague = await createUser({ role: 'OPERATOR' });
    const inactive = await createUser({ role: 'OPERATOR', isActive: false });
    const a = await inbound();
    const bad = await sendAs(op.accessToken, a.clientId!, {
      mode: 'NOTE',
      text: '@x',
      mentions: [inactive.id],
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('MESSAGE_MENTION_INVALID');
    const good = await sendAs(op.accessToken, a.clientId!, {
      mode: 'NOTE',
      text: '@Hamkasb qarang',
      mentions: [colleague.id, colleague.id, op.userId],
    });
    expect(good.status).toBe(201);
    expect(notes).toEqual([
      expect.objectContaining({
        clientId: a.clientId,
        authorId: op.userId,
        mentions: [colleague.id],
        isAdminNote: false,
      }),
    ]);
  });

  it("forward: boshqa mijozga nusxa (fayl yangi qator, o'sha storageKey); INTERNAL forward qilinmaydi", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const b = await inbound();
    const f = await textFile(op.userId, 'n.txt');
    const r = await sendAs(op.accessToken, a.clientId!, { text: 'Fayl', fileIds: [f.id] });
    const src = r.body.messages[0];
    const fw = await api()
      .post(`/api/v1/messages/${src.id}/forward`)
      .set(bearer(op.accessToken))
      .send({ toClientId: b.clientId, clientMessageId: randomUUID(), expectedOwnerId: null });
    expect(fw.status).toBe(201);
    const nm = await prisma.message.findUniqueOrThrow({
      where: { id: fw.body.messages[0].id },
      include: { file: true },
    });
    expect(nm).toMatchObject({ clientId: b.clientId, forwardedFromId: src.id, text: 'Fayl' });
    const orig = await prisma.file.findUniqueOrThrow({ where: { id: f.id } });
    expect(nm.file!.id).not.toBe(f.id);
    expect(nm.file!.storageKey).toBe(orig.storageKey);
    const note = await sendAs(op.accessToken, a.clientId!, { mode: 'NOTE', text: 'izoh' });
    const bad = await api()
      .post(`/api/v1/messages/${note.body.messages[0].id}/forward`)
      .set(bearer(op.accessToken))
      .send({ toClientId: b.clientId, clientMessageId: randomUUID(), expectedOwnerId: op.userId });
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe('MESSAGE_NOT_FORWARDABLE');
  });

  it("noto'g'ri ma'lumot va ruxsatsiz holatlar", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const v = await api()
      .post(`/api/v1/conversations/${a.clientId}/messages`)
      .set(bearer(op.accessToken))
      .send({ mode: 'MESSAGE', text: 'x' });
    expect(v.status).toBe(400);
    expect((await api().post(`/api/v1/conversations/${a.clientId}/messages`).send({})).status).toBe(
      401,
    );
    const other = await createAndLogin('WHOLESALE_MANAGER');
    expect((await sendAs(other.accessToken, a.clientId!)).status).toBe(404);
    // Akkaunt faol emas → 409 MESSAGE_CHANNEL_UNAVAILABLE (xabar saqlanmaydi).
    await prisma.channelAccount.update({
      where: { id: accounts.RETAIL },
      data: { isActive: false },
    });
    const off = await sendAs(op.accessToken, a.clientId!);
    expect(off.status).toBe(409);
    expect(off.body.error.code).toBe('MESSAGE_CHANNEL_UNAVAILABLE');
    expect(await prisma.message.count({ where: { direction: 'OUT' } })).toBe(0);
  });
});
