import sharp from 'sharp';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  accounts,
  conv,
  inbound,
  nextExternalId,
  seedConv,
  sendAs,
  setAccountConfig,
  startConvWorkers,
  waitStatus,
} from '../../../test/conv.js';
import { createAndLogin, waitFor } from '../../../test/helpers.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { createFileFromStream, bufferStream } from '../files/files.service.js';
import { processInboundEvent } from './inbound.js';
import { getConversationContext } from './state.service.js';
import { simulateDelete, simulateEdit } from './testChannel.service.js';
import { api, bearer } from '../../../test/helpers.js';

beforeAll(() => {
  startConvWorkers();
});
beforeEach(seedConv);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});
function capture<E extends Parameters<typeof domainEvents.on>[0]>(name: E) {
  const got: unknown[] = [];
  cleanups.push(domainEvents.on(name, (p) => void got.push(p)));
  return got as Array<Record<string, unknown>>;
}

async function pngFile() {
  const buf = await sharp({
    create: { width: 32, height: 24, channels: 3, background: { r: 200, g: 0, b: 0 } },
  })
    .png()
    .toBuffer();
  return createFileFromStream({
    stream: bufferStream(buf),
    name: 'rasm.png',
    purpose: 'CHAT_UPLOAD',
    maxBytes: 8 * 1024 * 1024,
    actor: SYSTEM_ACTOR,
  });
}

describe('kiruvchi oqim (2.10.4)', () => {
  it('yangi profil → yangi mijoz, UNSORTED murojaat, IN xabar, suhbat qatori (needsReply, unread 1)', async () => {
    const received = capture('message.received');
    const r = await inbound({ text: 'Narxi qancha?' });
    expect(r).toMatchObject({ isNewClient: true, isNewDeal: true, duplicate: false });
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: r.dealId! } });
    expect(deal.status).toBe('UNSORTED');
    const m = await prisma.message.findUniqueOrThrow({ where: { id: r.messageId! } });
    expect(m).toMatchObject({
      direction: 'IN',
      authorType: 'CLIENT',
      type: 'TEXT',
      channel: 'TEST',
    });
    expect(m.ownerIdAtReceive).toBeNull();
    const c = await conv(r.clientId!);
    expect(c).toMatchObject({
      needsReply: true,
      unreadCount: 1,
      activeDealStatus: 'UNSORTED',
      lastMessageId: m.id,
      lastInboundPreview: 'Narxi qancha?',
      channels: ['TEST'],
    });
    const client = await prisma.client.findUniqueOrThrow({ where: { id: r.clientId! } });
    expect(client.lastInboundPreview).toBe('Narxi qancha?');
    expect(received).toEqual([
      expect.objectContaining({
        messageId: m.id,
        kind: 'MESSAGE',
        isNewClient: true,
        isNewDeal: true,
      }),
    ]);
  });

  it('bir xil hodisa 5 marta → bitta xabar, qolganlari duplicate', async () => {
    const ev = {
      kind: 'message' as const,
      externalId: 'dup-1',
      at: new Date(),
      from: { externalId: nextExternalId() },
      type: 'TEXT' as const,
      text: 'x',
    };
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await processInboundEvent(accounts.RETAIL, ev));
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(results.filter((r) => r.duplicate)).toHaveLength(4);
    expect(await prisma.message.count()).toBe(1);
  });

  it('bitta yangi profildan parallel 10 ta xabar → 1 mijoz, 1 faol murojaat, 10 xabar, unread 10', async () => {
    const from = { externalId: nextExternalId(), displayName: 'Ali' };
    const rs = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        processInboundEvent(accounts.RETAIL, {
          kind: 'message',
          externalId: `par-${i}`,
          at: new Date(Date.now() + i),
          from,
          type: 'TEXT',
          text: `m${i}`,
        }),
      ),
    );
    expect(new Set(rs.map((r) => r.clientId)).size).toBe(1);
    expect(await prisma.client.count()).toBe(1);
    expect(
      await prisma.deal.count({ where: { status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } } }),
    ).toBe(1);
    expect(await prisma.message.count()).toBe(10);
    expect((await conv(rs[0]!.clientId!)).unreadCount).toBe(10);
  });

  it("LOCATION → addAddress; 40 m ichidagi ikkinchisi manzil qo'shmaydi", async () => {
    const from = { externalId: nextExternalId() };
    const a = await inbound({
      from,
      type: 'LOCATION',
      text: undefined,
      location: { lat: 41.3111, lng: 69.2797 },
    });
    await inbound({
      from,
      type: 'LOCATION',
      text: undefined,
      location: { lat: 41.3112, lng: 69.2797 },
    });
    expect(await prisma.clientAddress.count({ where: { clientId: a.clientId! } })).toBe(1);
    await inbound({ from, type: 'LOCATION', text: undefined, location: { lat: 41.4, lng: 69.3 } });
    expect(await prisma.clientAddress.count({ where: { clientId: a.clientId! } })).toBe(2);
    const m = await prisma.message.findUniqueOrThrow({ where: { id: a.messageId! } });
    expect(m.payload).toMatchObject({ lat: 41.3111, lng: 69.2797 });
  });

  it('media: avval PENDING, keyin READY; fetchMedia 5 marta xato, 6-chisida → READY', async () => {
    const src = await pngFile();
    const r = await inbound({ type: 'IMAGE', text: undefined, fileId: src.id });
    const m = await prisma.message.findUniqueOrThrow({
      where: { id: r.messageId! },
      include: { file: true },
    });
    expect(['PENDING', 'READY']).toContain(m.file!.status);
    await waitFor(
      async () => (await prisma.file.findUnique({ where: { id: m.fileId! } }))?.status === 'READY',
    );
    const f = await prisma.file.findUniqueOrThrow({ where: { id: m.fileId! } });
    expect(f).toMatchObject({
      purpose: 'INBOUND_MEDIA',
      kind: 'IMAGE',
      mime: 'image/png',
      width: 32,
    });

    await setAccountConfig('RETAIL', { mediaFailTimes: 5 });
    const r2 = await inbound({ type: 'IMAGE', text: undefined, fileId: src.id });
    const m2 = await prisma.message.findUniqueOrThrow({ where: { id: r2.messageId! } });
    expect((await prisma.file.findUniqueOrThrow({ where: { id: m2.fileId! } })).status).toBe(
      'PENDING',
    );
    await waitFor(
      async () => (await prisma.file.findUnique({ where: { id: m2.fileId! } }))?.status === 'READY',
      8000,
    );

    await setAccountConfig('RETAIL', { mediaFailTimes: 6 });
    const r3 = await inbound({ type: 'IMAGE', text: undefined, fileId: src.id });
    const m3 = await prisma.message.findUniqueOrThrow({ where: { id: r3.messageId! } });
    await waitFor(
      async () =>
        (await prisma.file.findUnique({ where: { id: m3.fileId! } }))?.status === 'FAILED',
      8000,
    );
  });

  it("echo → EXTERNAL, needsReply o'chadi; platformAuto → AUTO, needsReply o'chmaydi", async () => {
    const sent = capture('message.sent');
    const from = { externalId: nextExternalId() };
    const a = await inbound({ from });
    expect((await conv(a.clientId!)).needsReply).toBe(true);
    const auto = await inbound({
      from,
      echo: true,
      platformAuto: true,
      text: 'Avtojavob',
      at: new Date(Date.now() + 10),
    });
    const am = await prisma.message.findUniqueOrThrow({ where: { id: auto.messageId! } });
    expect(am).toMatchObject({ direction: 'OUT', authorType: 'AUTO', status: 'SENT' });
    expect(am.payload).toMatchObject({ source: 'PLATFORM' });
    expect((await conv(a.clientId!)).needsReply).toBe(true);

    const echo = await inbound({
      from,
      echo: true,
      text: 'Telefondan',
      at: new Date(Date.now() + 20),
    });
    const em = await prisma.message.findUniqueOrThrow({ where: { id: echo.messageId! } });
    expect(em).toMatchObject({ direction: 'OUT', authorType: 'EXTERNAL', status: 'SENT' });
    const c = await conv(a.clientId!);
    expect(c).toMatchObject({
      needsReply: false,
      unreadCount: 0,
      lastMessageAuthorType: 'EXTERNAL',
    });
    expect(sent.map((s) => s.authorType)).toEqual(['AUTO', 'EXTERNAL']);
  });

  it("tahrir → originalText; o'chirish HIDE → API text null, clientDeleted, AI kontekstida yo'q", async () => {
    const admin = await createAndLogin('ADMIN');
    const from = { externalId: nextExternalId() };
    const a = await inbound({ from, text: 'Birinchi', externalId: 'ext-edit' });
    await simulateEdit({ accountId: accounts.RETAIL, externalId: 'ext-edit', text: 'Tuzatilgan' });
    const m = await prisma.message.findUniqueOrThrow({ where: { id: a.messageId! } });
    expect(m).toMatchObject({ text: 'Tuzatilgan', originalText: 'Birinchi' });
    expect(m.editedAt).not.toBeNull();
    expect((await conv(a.clientId!)).lastMessagePreview).toBe('Tuzatilgan');

    await setAccountConfig('RETAIL', { capabilities: { deletedContentPolicy: 'HIDE' } });
    await inbound({ from, text: 'Ikkinchi', externalId: 'ext-del' });
    await simulateDelete({ accountId: accounts.RETAIL, externalId: 'ext-del' });
    const list = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages`)
      .set(bearer(admin.accessToken));
    const del = list.body.items.find((x: { clientDeleted: boolean }) => x.clientDeleted);
    expect(del).toMatchObject({ text: null, file: null, clientDeleted: true });
    const ctx = await getConversationContext(a.clientId!);
    expect(ctx.map((x) => x.text)).toEqual(['Tuzatilgan']);
  });

  it("mijoz yozgach shu profilga ketgan SENT xabarlar READ; boshqa kanaldagisi o'zgarmaydi", async () => {
    const op = await createAndLogin('OPERATOR');
    // Ikkinchi akkaunt (shu segment).
    const ls = await prisma.channelAccount.findUniqueOrThrow({ where: { id: accounts.RETAIL } });
    const other = await prisma.channelAccount.create({
      data: {
        channel: 'TEST',
        name: 'TEST 2',
        externalAccountId: 'test-2',
        leadSourceId: ls.leadSourceId,
      },
    });
    const phone = '+998901110022';
    const a = await inbound({ from: { externalId: 'p1', phone } });
    const b = await inbound({ accountId: other.id, from: { externalId: 'p2', phone } });
    expect(b.clientId).toBe(a.clientId);
    const ids = await prisma.clientIdentity.findMany({ where: { clientId: a.clientId! } });
    const idA = ids.find((i) => i.accountId === accounts.RETAIL)!;
    const idB = ids.find((i) => i.accountId === other.id)!;
    const s1 = await sendAs(op.accessToken, a.clientId!, {
      target: { channel: 'TEST', accountId: accounts.RETAIL, identityId: idA.id },
    });
    const s1m = await waitStatus(s1.body.messages[0].id, 'SENT');
    const s2 = await sendAs(op.accessToken, a.clientId!, {
      expectedOwnerId: op.userId,
      target: { channel: 'TEST', accountId: other.id, identityId: idB.id },
    });
    const s2m = await waitStatus(s2.body.messages[0].id, 'SENT');
    await inbound({ from: { externalId: 'p1', phone }, at: new Date(Date.now() + 1000) });
    expect((await prisma.message.findUniqueOrThrow({ where: { id: s1m.id } })).status).toBe('READ');
    expect((await prisma.message.findUniqueOrThrow({ where: { id: s2m.id } })).status).toBe('SENT');
  });

  it("kechikib kelgan eski xabar lastMessage'ni bosib ketmaydi", async () => {
    const from = { externalId: nextExternalId() };
    const a = await inbound({ from, text: 'Yangi' });
    await inbound({ from, text: 'Eski', at: new Date(Date.now() - 3600_000) });
    const c = await conv(a.clientId!);
    expect(c.lastMessageId).toBe(a.messageId);
    expect(c.lastMessagePreview).toBe('Yangi');
    expect(c.lastInboundPreview).toBe('Yangi');
    expect(c.unreadCount).toBe(2);
  });
});
