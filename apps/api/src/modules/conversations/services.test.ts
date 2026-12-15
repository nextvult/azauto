import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  accounts,
  conv,
  inbound,
  outbox,
  seedConv,
  sendAs,
  startConvWorkers,
  waitStatus,
} from '../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../test/helpers.js';
import { lead, seedCrm } from '../../../test/crm.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { authenticateAccessToken } from '../auth/session.service.js';
import { bufferStream, createFileFromStream } from '../files/files.service.js';
import { registerMessageAssistant, registerTranscriber, setMessageTranscript } from './hooks.js';
import { getUnreadConversationsCount } from './inbox.service.js';
import { markConversationReplied } from './replied.js';
import {
  canSendToClient,
  isChannelConnected,
  sendMessageAsUser,
  sendSystemMessage,
} from './send.service.js';
import {
  findClientsByPhoneInMessages,
  getConversationContext,
  getConversationState,
  getConversationSummaries,
  listAwaitingReply,
  listInboundForPenalty,
} from './state.service.js';
import { saveSystemMessage, upsertCallMessage } from './system.service.js';

beforeAll(() => {
  startConvWorkers({ domainEvents: true });
});
beforeEach(seedConv);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  registerMessageAssistant(null);
  registerTranscriber(null);
});

describe('boshqa modullar uchun servislar (S.3.3)', () => {
  it('getConversationState, getConversationSummaries, listAwaitingReply', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound({ text: 'Birinchi' });
    const b = await inbound({ text: 'Ikkinchi' });
    const r = await sendAs(op.accessToken, b.clientId!);
    await waitStatus(r.body.messages[0].id, 'SENT');
    const st = await getConversationState([a.clientId!, b.clientId!]);
    expect(st.get(a.clientId!)).toMatchObject({
      lastInboundByChannel: { TEST: expect.any(Date) },
      lastHumanOutboundAt: null,
      lastOutbound: null,
      lastMessageDirection: 'IN',
    });
    expect(st.get(b.clientId!)).toMatchObject({
      lastHumanOutboundAt: expect.any(Date),
      lastOutbound: { authorType: 'USER', status: 'SENT' },
      lastMessageDirection: 'OUT',
    });
    const sum = await getConversationSummaries([a.clientId!]);
    expect(sum.get(a.clientId!)).toMatchObject({ lastInboundPreview: 'Birinchi', channel: 'TEST' });
    const aw = await listAwaitingReply({ segment: 'RETAIL', limit: 10 });
    expect(aw.items.map((x) => x.clientId)).toEqual([a.clientId]);
    expect(
      (
        await listAwaitingReply({
          segment: 'RETAIL',
          limit: 10,
          olderThan: new Date(Date.now() - 3600_000),
        })
      ).items,
    ).toHaveLength(0);
  });

  it('saveSystemMessage idempotent; upsertCallMessage: jiringlash → natija → yozuv fayli', async () => {
    const a = await inbound();
    const m1 = await saveSystemMessage({
      clientId: a.clientId!,
      type: 'NOTE',
      text: 'Tizim izohi',
      idempotencyKey: 'k1',
    });
    const m2 = await saveSystemMessage({
      clientId: a.clientId!,
      type: 'NOTE',
      text: 'Tizim izohi',
      idempotencyKey: 'k1',
    });
    expect(m2.id).toBe(m1.id);
    expect(m1).toMatchObject({ direction: 'INTERNAL', authorType: 'SYSTEM' });

    const call = {
      callId: 'c-77',
      accountId: accounts.RETAIL,
      clientId: a.clientId!,
      direction: 'IN' as const,
      at: new Date(),
    };
    const ring = await upsertCallMessage({ ...call, result: 'RINGING' });
    const done = await upsertCallMessage({ ...call, result: 'ANSWERED', durationSec: 65 });
    expect(done.id).toBe(ring.id);
    const rec = await createFileFromStream({
      stream: bufferStream(Buffer.from('ID3fake')),
      name: 'call.mp3',
      purpose: 'CALL_RECORDING',
      maxBytes: 1e6,
      actor: { type: 'SYSTEM' },
    });
    const withFile = await upsertCallMessage({
      ...call,
      result: 'ANSWERED',
      durationSec: 65,
      recordingFileId: rec.id,
    });
    expect(withFile).toMatchObject({ type: 'CALL', channel: 'PHONE', fileId: rec.id });
    expect(withFile.payload).toMatchObject({ callId: 'c-77', result: 'ANSWERED', durationSec: 65 });
    expect(await prisma.message.count({ where: { type: 'CALL' } })).toBe(1);
    // Qo'ng'iroq o'qilmaganlar soniga qo'shilmaydi.
    expect((await conv(a.clientId!)).unreadCount).toBe(1);
  });

  it("markConversationReplied (CALL): needsReply o'chadi, conversation.replied", async () => {
    const got: unknown[] = [];
    cleanups.push(domainEvents.on('conversation.replied', (p) => void got.push(p)));
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const r = await markConversationReplied({
      clientId: a.clientId!,
      userId: op.userId,
      via: 'CALL',
      at: new Date(),
    });
    expect(r.replied).toBe(true);
    expect(await conv(a.clientId!)).toMatchObject({ needsReply: false, unreadCount: 0 });
    expect(got).toEqual([
      expect.objectContaining({ via: 'CALL', userId: op.userId, dealId: a.dealId }),
    ]);
    // Mijoz keyinroq yozgan bo'lsa belgi qoladi.
    const old = await markConversationReplied({
      clientId: a.clientId!,
      userId: op.userId,
      via: 'CALL',
      at: new Date(0),
    });
    expect(old.replied).toBe(false);
  });

  it('sendMessageAsUser, canSendToClient, isChannelConnected', async () => {
    const op = await createAndLogin('OPERATOR');
    const actor = await authenticateAccessToken(op.accessToken, undefined, {
      ip: '',
      requestId: 't',
    });
    const a = await inbound();
    const r = await sendMessageAsUser({
      actor,
      clientId: a.clientId!,
      text: 'Tayyor',
      idempotencyKey: 'ready:1',
    });
    expect(r.sent).toBe(true);
    await waitStatus((r as { messages: Array<{ id: string }> }).messages[0]!.id, 'SENT');
    expect((await prisma.client.findUniqueOrThrow({ where: { id: a.clientId! } })).ownerId).toBe(
      op.userId,
    );
    const op2 = await createAndLogin('OPERATOR');
    const actor2 = await authenticateAccessToken(op2.accessToken, undefined, {
      ip: '',
      requestId: 't',
    });
    expect(
      await sendMessageAsUser({
        actor: actor2,
        clientId: a.clientId!,
        text: 'x',
        idempotencyKey: 'ready:2',
      }),
    ).toEqual({
      sent: false,
      reason: 'REASON_REQUIRED',
    });
    expect(await canSendToClient(a.clientId!)).toEqual({ canSend: true });
    expect(await canSendToClient(a.clientId!, { channels: ['SMS'] })).toEqual({
      canSend: false,
      reason: 'NO_TARGET',
    });
    await seedCrm();
    // Telefon bor, lekin mijoz hech qachon yozmagan: TEST'da oyna qoidasi bor → yopiq.
    const phoneOnly = await lead();
    expect(await canSendToClient(phoneOnly.client.id)).toEqual({
      canSend: false,
      reason: 'WINDOW_CLOSED',
    });
    const noChannel = await lead({ phones: [] });
    expect(await canSendToClient(noChannel.client.id)).toEqual({
      canSend: false,
      reason: 'NO_TARGET',
    });
    expect(await isChannelConnected('TEST', 'RETAIL')).toBe(true);
    expect(await isChannelConnected('TELEGRAM')).toBe(false);
    const none = await sendSystemMessage({
      clientId: noChannel.client.id,
      authorType: 'AUTO',
      purpose: 'FORM_SMS',
      text: 'x',
      idempotencyKey: 'f1',
    });
    expect(none).toEqual({ status: 'SKIPPED', reason: 'NO_TARGET' });
  });

  it('findClientsByPhoneInMessages, listInboundForPenalty, getConversationContext, getUnreadConversationsCount', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound({ from: { externalId: 'pp', phone: '+998931112233' } });
    await prisma.client.update({ where: { id: a.clientId! }, data: { ownerId: op.userId } });
    const b = await inbound();
    await prisma.message.update({
      where: { id: b.messageId! },
      data: { ownerIdAtReceive: op.userId },
    });
    const r = await sendAs(op.accessToken, b.clientId!, {
      expectedOwnerId: null,
      target: { channel: 'TEST', accountId: accounts.RETAIL, address: '+998931112233' },
    });
    expect(r.status).toBe(400); // b mijozida bu raqam yo'q
    await prisma.client.update({ where: { id: b.clientId! }, data: { ownerId: op.userId } });
    const s = await sendAs(op.accessToken, b.clientId!, { expectedOwnerId: op.userId });
    await waitStatus(s.body.messages[0].id, 'SENT');
    const pen = await listInboundForPenalty({
      ownerIds: [op.userId],
      from: new Date(Date.now() - 3600_000),
      to: new Date(Date.now() + 1000),
    });
    expect(pen).toEqual([
      expect.objectContaining({ messageId: b.messageId, firstReplyAt: expect.any(Date) }),
    ]);
    const ctx = await getConversationContext(b.clientId!);
    expect(ctx.map((m) => m.direction)).toEqual(['IN', 'OUT']);
    expect(await findClientsByPhoneInMessages('931112233', new Date(0), ['TEST'])).toEqual([
      a.clientId,
    ]);
    const actor = await authenticateAccessToken(op.accessToken, undefined, {
      ip: '',
      requestId: 't',
    });
    expect(await getUnreadConversationsCount(actor)).toBe(1);
  });

  it("2-modul tinglovchilari: forma arizasi chatga IN hodisa qatori (o'qilmaganlarga qo'shiladi)", async () => {
    const admin = await createAndLogin('ADMIN');
    const ls = await api()
      .post('/api/v1/lead-sources')
      .set(bearer(admin.accessToken))
      .send({ type: 'FORM', segment: 'RETAIL', name: 'Sayt' });
    expect(ls.status).toBe(201);
    const f = await api()
      .post(`/api/public/forms/${ls.body.slug}`)
      .send({ name: 'Ali', phone: '+998935554433' });
    expect([200, 201]).toContain(f.status);
    const client = await prisma.client.findFirstOrThrow({ where: { name: 'Ali' } });
    await waitFor(
      async () =>
        (await prisma.message.count({ where: { clientId: client.id, type: 'EVENT' } })) === 1,
      5000,
    );
    const m = await prisma.message.findFirstOrThrow({
      where: { clientId: client.id, type: 'EVENT' },
    });
    expect(m).toMatchObject({ direction: 'IN', channel: 'FORM', authorType: 'CLIENT' });
    expect(m.payload).toMatchObject({ code: 'FORM_SUBMITTED', params: { leadSourceName: 'Sayt' } });
    expect(await conv(client.id)).toMatchObject({ unreadCount: 1, lastMessageType: 'EVENT' });
  });

  it("boshqa modullar hodisalaridan chatga yozuvlar: shikoyat, so'rov, segment, vazifa, to'lov (idempotent)", async () => {
    const a = await inbound();
    const c = a.clientId!;
    await domainEvents.emit('complaint.created', {
      complaintId: 'cp1',
      clientId: c,
      text: 'Sifatsiz',
      createdById: null,
    });
    await domainEvents.emit('product_request.created', {
      productRequestId: 'pr1',
      clientId: c,
      text: 'Filtr',
      createdById: null,
    });
    await domainEvents.emit('client.segment_moved', {
      clientId: c,
      from: 'RETAIL',
      to: 'WHOLESALE',
      ownerId: null,
    });
    await domainEvents.emit('task.completed', {
      taskId: 't1',
      clientId: c,
      dealId: a.dealId!,
      type: 'CALL',
      result: "Qo'ng'iroq qilindi",
      comment: null,
      closedByType: 'USER',
      closedById: null,
      closeReason: null,
    });
    await domainEvents.emit('task.completed', {
      taskId: 't2',
      clientId: c,
      dealId: null,
      type: 'CALL',
      result: 'avto',
      comment: null,
      closedByType: 'SYSTEM',
      closedById: null,
      closeReason: null,
    });
    const inv = {
      invoiceId: 'i1',
      orderId: null,
      clientId: c,
      provider: 'PAYME',
      amountUzs: '150000.00',
    };
    await domainEvents.emit('invoice.paid', inv);
    await domainEvents.emit('invoice.paid', inv);
    await waitFor(
      async () =>
        (await prisma.message.count({ where: { clientId: c, direction: 'INTERNAL' } })) === 5,
      5000,
    );
    const rows = await prisma.message.findMany({
      where: { clientId: c, direction: 'INTERNAL' },
      orderBy: { occurredAt: 'asc' },
    });
    const codes = rows
      .map((r) => (r.type === 'EVENT' ? (r.payload as { code: string }).code : r.type))
      .sort();
    expect(codes).toEqual([
      'COMPLAINT_CREATED',
      'INVOICE_PAID',
      'NOTE',
      'NOTE',
      'PRODUCT_REQUEST_CREATED',
    ]);
    // Ichki yozuvlar suhbatning oxirgi xabarini o'zgartirmaydi.
    expect((await conv(c)).lastMessageId).toBe(a.messageId);
  });

  it('AI tugmalari va transkripsiya: ulanmagan → 409; ulangan → ishlaydi; ruxsat va tur tekshiruvi', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const ai = await api()
      .post(`/api/v1/conversations/${a.clientId}/ai/suggest`)
      .set(bearer(op.accessToken))
      .send({});
    expect(ai.status).toBe(409);
    expect(ai.body.error.code).toBe('AI_NOT_CONNECTED');
    registerMessageAssistant({
      suggestReply: async () => ({ text: 'Taklif' }),
      summarize: async () => ({ text: 'Xulosa' }),
      extractClientData: async () => ({ applied: {} }),
    });
    const ok = await api()
      .post(`/api/v1/conversations/${a.clientId}/ai/suggest`)
      .set(bearer(op.accessToken))
      .send({ hint: 'narx' });
    expect(ok.body).toEqual({ text: 'Taklif' });
    expect(await outbox()).toHaveLength(0); // AI o'zi hech narsa yubormaydi

    const t1 = await api()
      .post(`/api/v1/messages/${a.messageId}/transcribe`)
      .set(bearer(op.accessToken));
    expect(t1.status).toBe(400);
    expect(t1.body.error.code).toBe('MESSAGE_NOT_TRANSCRIBABLE');
    const voice = await createFileFromStream({
      stream: bufferStream(Buffer.from('OggS' + 'x'.repeat(50))),
      name: 'v.ogg',
      purpose: 'CHAT_UPLOAD',
      maxBytes: 1e6,
      actor: { type: 'SYSTEM' },
    });
    const vm = await saveSystemMessage({ clientId: a.clientId!, type: 'NOTE', fileId: voice.id });
    await prisma.message.update({ where: { id: vm.id }, data: { type: 'VOICE' } });
    const t2 = await api().post(`/api/v1/messages/${vm.id}/transcribe`).set(bearer(op.accessToken));
    expect(t2.status).toBe(409);
    expect(t2.body.error.code).toBe('TRANSCRIBER_NOT_CONNECTED');
    const req: unknown[] = [];
    registerTranscriber({ request: async (i) => void req.push(i) });
    const t3 = await api().post(`/api/v1/messages/${vm.id}/transcribe`).set(bearer(op.accessToken));
    expect(t3.status).toBe(202);
    expect(req).toEqual([{ messageId: vm.id, userId: op.userId, manual: true }]);
    await setMessageTranscript(vm.id, { status: 'DONE', text: 'Salom' });
    const h = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages`)
      .set(bearer(op.accessToken));
    expect(h.body.items.find((m: { id: string }) => m.id === vm.id).transcript).toMatchObject({
      status: 'DONE',
      text: 'Salom',
    });
  });

  it("kanal akkauntlari (settings.manage) va TEST simulyatsiya yo'llari (channels.simulate)", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const l = await api().get('/api/v1/channel-accounts').set(bearer(admin.accessToken));
    expect(l.status).toBe(200);
    expect(l.body.items).toHaveLength(2);
    expect((await api().get('/api/v1/channel-accounts').set(bearer(op.accessToken))).status).toBe(
      403,
    );
    const c = await api()
      .post('/api/v1/channel-accounts')
      .set(bearer(admin.accessToken))
      .send({ channel: 'TEST', name: "Qo'shimcha", isDefault: false });
    expect(c.status).toBe(201);
    const bad = await api()
      .post('/api/v1/channel-accounts')
      .set(bearer(admin.accessToken))
      .send({ channel: 'TELEGRAM', name: 'x' });
    expect(bad.status).toBe(400);
    const p = await api()
      .patch(`/api/v1/channel-accounts/${c.body.id}`)
      .set(bearer(admin.accessToken))
      .send({ isActive: false });
    expect(p.body.isActive).toBe(false);
    expect(
      (await api().delete(`/api/v1/channel-accounts/${c.body.id}`).set(bearer(admin.accessToken)))
        .status,
    ).toBe(204);
    const st = await api()
      .get(`/api/v1/channel-accounts/${accounts.RETAIL}/stickers`)
      .set(bearer(op.accessToken));
    expect(st.body.items[0]).toMatchObject({ externalStickerId: 'test-like' });

    const sim = await api()
      .post('/api/v1/test-channel/inbound')
      .set(bearer(admin.accessToken))
      .send({ accountId: accounts.RETAIL, from: { externalId: 'route-1' }, text: 'Salom' });
    expect(sim.status).toBe(200);
    expect(sim.body).toMatchObject({ isNewClient: true, messageId: expect.any(String) });
    expect(
      (
        await api()
          .post('/api/v1/test-channel/inbound')
          .set(bearer(op.accessToken))
          .send({ accountId: accounts.RETAIL, from: { externalId: 'x' } })
      ).status,
    ).toBe(403);
    const send = await sendAs(admin.accessToken, sim.body.clientId);
    await waitStatus(send.body.messages[0].id, 'SENT');
    await api()
      .post('/api/v1/test-channel/status')
      .set(bearer(admin.accessToken))
      .send({ messageId: send.body.messages[0].id, status: 'DELIVERED' })
      .expect(204);
    expect(
      (await prisma.message.findUniqueOrThrow({ where: { id: send.body.messages[0].id } })).status,
    ).toBe('DELIVERED');
    await api()
      .post('/api/v1/test-channel/read-up-to')
      .set(bearer(admin.accessToken))
      .send({
        accountId: accounts.RETAIL,
        externalId: 'route-1',
        at: new Date(Date.now() + 1000).toISOString(),
      })
      .expect(204);
    expect(
      (await prisma.message.findUniqueOrThrow({ where: { id: send.body.messages[0].id } })).status,
    ).toBe('READ');
    // Kechikkan DELIVERED holatni orqaga qaytarmaydi.
    await api()
      .post('/api/v1/test-channel/status')
      .set(bearer(admin.accessToken))
      .send({ messageId: send.body.messages[0].id, status: 'DELIVERED' })
      .expect(204);
    expect(
      (await prisma.message.findUniqueOrThrow({ where: { id: send.body.messages[0].id } })).status,
    ).toBe('READ');
    const ob = await api()
      .get(`/api/v1/test-channel/outbox?accountId=${accounts.RETAIL}`)
      .set(bearer(admin.accessToken));
    expect(ob.body.items).toHaveLength(1);
  });
});
