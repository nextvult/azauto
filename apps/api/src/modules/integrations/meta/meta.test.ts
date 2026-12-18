import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv, sendAs, waitStatus } from '../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { prisma } from '../../../lib/prisma.js';
import { loadAccount, type OutboundSendRequest } from '../../conversations/channels.js';
import { ingestLead } from '../../deals/ingest.service.js';
import { updateSettings } from '../../settings/settings.service.js';
import { fakeResponse } from '../core/http.js';
import { connectMetaApp } from './app.service.js';
import { connectManual, connectWhatsapp } from './connect.service.js';
import { classifyGraphError } from './graph.js';
import { instagramAdapter } from './instagram.js';
import { messengerAdapter } from './messenger.js';
import { splitText } from './common.js';

export const APP_SECRET = 'ab'.repeat(16);
export const APP_ID = '1234567890';
const IG_ID = '17841400000000001';
const PAGE_ID = '100000000000001';
const PHONE_ID = '200000000000001';

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
beforeEach(seedConv);

const restores: Array<() => void> = [];
afterEach(() => {
  while (restores.length) restores.pop()!();
});

export async function seedMetaApp() {
  return (await connectMetaApp({ appId: APP_ID, appSecret: APP_SECRET }, SYSTEM_ACTOR)).integration
    .id;
}

async function seedIg(o: { humanAgentEnabled?: boolean } = {}) {
  const r = await connectManual(
    {
      kind: 'INSTAGRAM_ACCOUNT',
      accessToken: 'EAAtoken-instagram-123',
      segment: 'RETAIL',
      externalId: IG_ID,
      name: 'shop',
      ...o,
    },
    SYSTEM_ACTOR,
  );
  return r;
}

export function hook(appId: string, body: unknown, secret: string | null = APP_SECRET) {
  const raw = JSON.stringify(body);
  const r = api().post(`/api/hooks/meta/${appId}`).set('content-type', 'application/json');
  if (secret !== null) {
    r.set(
      'x-hub-signature-256',
      `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`,
    );
  }
  return r.send(raw);
}

export const drained = () =>
  waitFor(
    async () => (await prisma.webhookInbox.count({ where: { status: 'PENDING' } })) === 0,
    8000,
  );

let seq = 0;
const igMsg = (
  sender: string,
  text: string,
  o: { mid?: string; echo?: boolean; appId?: string } = {},
) => ({
  object: 'instagram',
  entry: [
    {
      id: IG_ID,
      time: Date.now(),
      messaging: [
        {
          sender: { id: o.echo ? IG_ID : sender },
          recipient: { id: o.echo ? sender : IG_ID },
          timestamp: Date.now(),
          message: {
            mid: o.mid ?? `m_${++seq}_${Date.now()}`,
            text,
            ...(o.echo ? { is_echo: true, ...(o.appId ? { app_id: Number(o.appId) } : {}) } : {}),
          },
        },
      ],
    },
  ],
});

const igComment = (from: string, id: string, text: string) => ({
  object: 'instagram',
  entry: [
    {
      id: IG_ID,
      time: Date.now(),
      changes: [
        {
          field: 'comments',
          value: {
            id,
            text,
            from: { id: from, username: `user${from}` },
            media: { id: 'media1', media_product_type: 'FEED' },
          },
        },
      ],
    },
  ],
});

describe('Meta karkasi (9.6.1)', () => {
  it('POST /meta/app: verifyToken yaratiladi, appSecret qaytmaydi; 401/403/400', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const body = { appId: APP_ID, appSecret: APP_SECRET };
    expect((await api().post('/api/v1/integrations/meta/app').send(body)).status).toBe(401);
    expect(
      (await api().post('/api/v1/integrations/meta/app').set(bearer(op.accessToken)).send(body))
        .status,
    ).toBe(403);
    expect(
      (
        await api()
          .post('/api/v1/integrations/meta/app')
          .set(bearer(admin.accessToken))
          .send({ appId: 'x' })
      ).status,
    ).toBe(400);
    const r = await api()
      .post('/api/v1/integrations/meta/app')
      .set(bearer(admin.accessToken))
      .send(body);
    expect(r.status).toBe(201);
    expect(r.body.verifyToken).toMatch(/^[\w-]{20,}$/);
    expect(r.body.webhookUrl).toContain(`/api/hooks/meta/${r.body.integration.id}`);
    expect(JSON.stringify(r.body)).not.toContain(APP_SECRET);
    // Qayta kiritilsa verifyToken o'zgarmaydi.
    const again = await api()
      .post('/api/v1/integrations/meta/app')
      .set(bearer(admin.accessToken))
      .send(body);
    expect(again.body.verifyToken).toBe(r.body.verifyToken);
    expect(await prisma.integration.count({ where: { kind: 'META_APP' } })).toBe(1);
  });

  it('GET hook: verify_token mos → challenge, aks holda 403', async () => {
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/integrations/meta/app')
      .set(bearer(admin.accessToken))
      .send({ appId: APP_ID, appSecret: APP_SECRET });
    const id = r.body.integration.id as string;
    const ok = await api().get(`/api/hooks/meta/${id}`).query({
      'hub.mode': 'subscribe',
      'hub.verify_token': r.body.verifyToken,
      'hub.challenge': '12345',
    });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('12345');
    const bad = await api()
      .get(`/api/hooks/meta/${id}`)
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '12345' });
    expect(bad.status).toBe(403);
  });

  it("POST hook: imzo yo'q/noto'g'ri → 401 va bazaga yozilmaydi; to'g'ri → 200", async () => {
    const appId = await seedMetaApp();
    await seedIg();
    const body = igMsg('5001', 'Salom');
    expect((await hook(appId, body, null)).status).toBe(401);
    expect((await hook(appId, body, 'cd'.repeat(16))).status).toBe(401);
    expect(await prisma.webhookInbox.count()).toBe(0);
    const ok = await hook(appId, body);
    expect(ok.status).toBe(200);
    expect(await prisma.webhookInbox.count()).toBe(1);
  });

  it('Graph xato tasnifi', () => {
    expect(classifyGraphError(190, 400)).toBe('AUTH');
    for (const c of [4, 17, 32, 613, 80007]) expect(classifyGraphError(c, 400)).toBe('RETRYABLE');
    expect(classifyGraphError(10, 400)).toBe('PERMANENT');
    expect(classifyGraphError(200, 403)).toBe('PERMANENT');
  });

  it("appsecret_proof har so'rovga qo'shiladi", async () => {
    const appId = await seedMetaApp();
    const restore = setMode('live');
    restores.push(restore);
    const f = fakeHttp((req) => {
      if (req.url.includes('/me?')) {
        return fakeResponse(200, { id: PAGE_ID, name: 'Sahifa' });
      }
      return fakeResponse(200, { success: true });
    });
    restores.push(f.restore);
    const r = await connectManual(
      { kind: 'FACEBOOK_PAGE', accessToken: 'EAApage-token-1234567', segment: 'RETAIL' },
      SYSTEM_ACTOR,
    );
    expect(r.integration.externalId).toBe(PAGE_ID);
    const proof = createHmac('sha256', APP_SECRET).update('EAApage-token-1234567').digest('hex');
    expect(f.calls.length).toBeGreaterThanOrEqual(2);
    for (const c of f.calls) expect(c.url).toContain(`appsecret_proof=${proof}`);
    expect(f.calls.some((c) => c.url.includes(`${PAGE_ID}/subscribed_apps`))).toBe(true);
    expect(appId).toBeTruthy();
  });
});

describe('Instagram (9.6.2–9.6.6)', () => {
  it("qo'lda ulash: Integration + ChannelAccount (integrationId, leadSourceId, isDefault) + izoh manbasi", async () => {
    await seedMetaApp();
    const r = await seedIg();
    const acc = await prisma.channelAccount.findUniqueOrThrow({
      where: { id: r.channelAccountId },
    });
    expect(acc.channel).toBe('INSTAGRAM');
    expect(acc.integrationId).toBe(r.integration.id);
    expect(acc.leadSourceId).toBeTruthy();
    expect(acc.isDefault).toBe(true);
    const cfg = acc.config as Record<string, unknown>;
    expect(cfg.commentLeadSourceId).toBeTruthy();
    const src = await prisma.leadSource.findUniqueOrThrow({
      where: { id: cfg.commentLeadSourceId as string },
    });
    expect(src.kind).toBe('INSTAGRAM_COMMENT');
    expect(JSON.stringify(r)).not.toContain('EAAtoken-instagram-123');
  });

  it('Direct xabar → chat; bir xil webhook 5 marta → bitta xabar', async () => {
    const appId = await seedMetaApp();
    await seedIg();
    const body = igMsg('5002', 'Narxi qancha?', { mid: 'mid-dup-1' });
    for (let i = 0; i < 5; i++) expect((await hook(appId, body)).status).toBe(200);
    await drained();
    const msgs = await prisma.message.findMany({ where: { channel: 'INSTAGRAM' } });
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.text).toBe('Narxi qancha?');
    expect(msgs[0]!.direction).toBe('IN');
    const ident = await prisma.clientIdentity.findFirstOrThrow({ where: { externalId: '5002' } });
    const st = await prisma.identityChannelState.findUniqueOrThrow({
      where: { identityId: ident.id },
    });
    expect(st.dmOpenedAt).not.toBeNull();
  });

  it("bir xil echo matni 4-marta → platformAuto (AUTO); o'z ilovamiz echo'si tashlanadi", async () => {
    const appId = await seedMetaApp();
    await seedIg();
    await hook(appId, igMsg('5003', 'Salom'));
    await drained();
    for (let i = 0; i < 4; i++) {
      await hook(
        appId,
        igMsg('5003', 'Assalomu  alaykum! Tez orada javob beramiz', { echo: true, appId: '999' }),
      );
    }
    await hook(appId, igMsg('5003', 'CRM yuborgan', { echo: true, appId: APP_ID }));
    await drained();
    const out = await prisma.message.findMany({
      where: { channel: 'INSTAGRAM', direction: 'OUT' },
      orderBy: { createdAt: 'asc' },
    });
    expect(out).toHaveLength(4);
    // Echo'lar navbatda parallel ishlanadi: tartib emas, soni muhim (4-chisi — AUTO).
    expect(out.filter((m) => m.authorType === 'EXTERNAL')).toHaveLength(3);
    expect(out.filter((m) => m.authorType === 'AUTO')).toHaveLength(1);
    expect(await prisma.instagramEchoStat.count()).toBe(1);
  });

  it("izoh → payload.igComment, IdentityChannelState; o'z izohi tashlanadi", async () => {
    const appId = await seedMetaApp();
    await seedIg();
    await hook(appId, igComment('5004', 'c-1', 'Narxi?'));
    await hook(appId, igComment(IG_ID, 'c-own', 'Directga yozdik'));
    await drained();
    const msgs = await prisma.message.findMany({ where: { channel: 'INSTAGRAM' } });
    expect(msgs).toHaveLength(1);
    expect((msgs[0]!.payload as Record<string, unknown>).igComment).toMatchObject({
      commentId: 'c-1',
    });
    const ident = await prisma.clientIdentity.findFirstOrThrow({ where: { externalId: '5004' } });
    const st = await prisma.identityChannelState.findUniqueOrThrow({
      where: { identityId: ident.id },
    });
    expect(st.lastCommentId).toBe('c-1');
    expect(st.dmOpenedAt).toBeNull();
  });

  describe('chiquvchi rejimlar', () => {
    async function prepare(kind: 'dm' | 'comment') {
      const appId = await seedMetaApp();
      const r = await seedIg();
      if (kind === 'dm') await hook(appId, igMsg('6001', 'Salom'));
      else await hook(appId, igComment('6001', 'c-6001', 'Narxi?'));
      await drained();
      const account = (await loadAccount(r.channelAccountId))!;
      const ident = await prisma.clientIdentity.findFirstOrThrow({ where: { externalId: '6001' } });
      const last = await prisma.message.findFirstOrThrow({
        where: { identityId: ident.id, direction: 'IN' },
      });
      const restore = setMode('live');
      restores.push(restore);
      const f = fakeHttp((req) =>
        req.url.includes('/replies')
          ? fakeResponse(200, { id: 'reply-1' })
          : fakeResponse(200, { recipient_id: '6001', message_id: `mid-out-${Math.random()}` }),
      );
      restores.push(f.restore);
      const req = (o: Partial<OutboundSendRequest> = {}): OutboundSendRequest => ({
        messageId: '00000000-0000-7000-8000-000000000001',
        account,
        to: {
          identity: {
            id: ident.id,
            channel: 'INSTAGRAM',
            accountId: ident.accountId,
            externalId: ident.externalId,
            username: ident.username,
            displayName: ident.displayName,
            avatarUrl: null,
          },
        },
        type: 'TEXT',
        text: 'Javob',
        humanAgent: false,
        lastInbound: {
          id: last.id,
          type: last.type,
          text: last.text,
          payload: last.payload as Record<string, unknown>,
          occurredAt: last.occurredAt,
          externalIds: [],
        },
        authorType: 'USER',
        ...o,
      });
      return { f, req, ident };
    }
    const bodyOf = (c: { body?: unknown }) => JSON.parse(String(c.body)) as Record<string, unknown>;

    it('STANDARD → RESPONSE; HUMAN_AGENT → MESSAGE_TAG', async () => {
      const { f, req } = await prepare('dm');
      const r1 = await instagramAdapter.send(req());
      expect(r1.ok).toBe(true);
      expect(bodyOf(f.calls[0]!)).toMatchObject({
        messaging_type: 'RESPONSE',
        recipient: { id: '6001' },
      });
      const r2 = await instagramAdapter.send(req({ humanAgent: true }));
      expect(r2.ok).toBe(true);
      expect(bodyOf(f.calls[1]!)).toMatchObject({
        messaging_type: 'MESSAGE_TAG',
        tag: 'HUMAN_AGENT',
      });
    });

    it("matn 900 belgidan bo'linadi", async () => {
      await updateSettings(
        [
          {
            key: 'integrations.rateLimits',
            scope: 'GLOBAL',
            value: {
              telegramBotPerSec: 30,
              telegramPerChatPerSec: 1,
              telegramAccountPerSec: 1,
              metaPerChatPerSec: 100,
              whatsappPerSec: 80,
              smsPerSec: 5,
            },
          },
        ],
        { actorId: null },
      );
      const { f, req } = await prepare('dm');
      const r = await instagramAdapter.send(req({ text: 'a'.repeat(950) + ' ' + 'b'.repeat(900) }));
      expect(r.ok && r.externalIds.length).toBe(3);
      expect(f.calls).toHaveLength(3);
      expect(splitText('x'.repeat(1801), 900)).toHaveLength(3);
    });

    it("izoh, Direct yo'q: ommaviy + shaxsiy (comment_id); keyingisi faqat Direct", async () => {
      const { f, req } = await prepare('comment');
      const r = await instagramAdapter.send(req());
      expect(r.ok).toBe(true);
      expect(f.calls[0]!.url).toContain('c-6001/replies');
      expect(bodyOf(f.calls[1]!)).toMatchObject({ recipient: { comment_id: 'c-6001' } });
      const r2 = await instagramAdapter.send(req());
      expect(r2.ok).toBe(true);
      expect(f.calls).toHaveLength(3);
      expect(bodyOf(f.calls[2]!)).toMatchObject({ recipient: { id: '6001' } });
    });

    it('izoh: fayl → IG_PRIVATE_REPLY_TEXT_ONLY; 8 kun → IG_COMMENT_EXPIRED; AI → IG_COMMENT_AI_FORBIDDEN', async () => {
      const { f, req, ident } = await prepare('comment');
      const file = await instagramAdapter.send(req({ type: 'IMAGE', text: undefined }));
      expect(file).toMatchObject({
        ok: false,
        reason: 'CONTENT_UNSUPPORTED',
        detail: 'IG_PRIVATE_REPLY_TEXT_ONLY',
      });
      const ai = await instagramAdapter.send(req({ authorType: 'AI' }));
      expect(ai).toMatchObject({ ok: false, reason: 'IG_COMMENT_AI_FORBIDDEN', retryable: false });
      await prisma.identityChannelState.update({
        where: { identityId: ident.id },
        data: { lastCommentAt: new Date(Date.now() - 8 * 86_400_000) },
      });
      const old = await instagramAdapter.send(req());
      expect(old).toMatchObject({
        ok: false,
        reason: 'COMMENT_REPLY_EXPIRED',
        detail: 'IG_COMMENT_EXPIRED',
      });
      expect(f.calls).toHaveLength(0);
    });

    it("ommaviy o'tdi, shaxsiy o'tmadi → IG_COMMENT_ONLY; ommaviy o'tmadi → IG_COMMENT_UNAVAILABLE", async () => {
      const { f, req } = await prepare('comment');
      f.route = (r) =>
        r.url.includes('/replies')
          ? fakeResponse(200, { id: 'reply-2' })
          : fakeResponse(400, { error: { code: 10, message: 'no' } });
      const r = await instagramAdapter.send(req());
      expect(r).toMatchObject({
        ok: true,
        externalIds: ['reply-2'],
        warnings: ['IG_COMMENT_ONLY'],
      });
    });

    it("ommaviy javob o'tmadi → COMMENT_REPLY_EXPIRED (IG_COMMENT_UNAVAILABLE)", async () => {
      const { f, req } = await prepare('comment');
      f.route = () => fakeResponse(400, { error: { code: 100, message: 'deleted' } });
      const r = await instagramAdapter.send(req());
      expect(r).toMatchObject({
        ok: false,
        reason: 'COMMENT_REPLY_EXPIRED',
        detail: 'IG_COMMENT_UNAVAILABLE',
      });
    });
  });

  it('yadro oynasi: 25 soat → HUMAN_AGENT; 8 kun → WINDOW_EXPIRED', async () => {
    const appId = await seedMetaApp();
    await seedIg({ humanAgentEnabled: true });
    await hook(appId, igMsg('7001', 'Salom'));
    await drained();
    const inMsg = await prisma.message.findFirstOrThrow({
      where: { channel: 'INSTAGRAM', direction: 'IN' },
    });
    await prisma.message.update({
      where: { id: inMsg.id },
      data: { occurredAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const admin = await createAndLogin('ADMIN');
    restores.push(setMode('live'));
    const f = fakeHttp(() => fakeResponse(200, { recipient_id: '7001', message_id: 'mid-ha-1' }));
    restores.push(f.restore);
    const res = await sendAs(admin.accessToken, inMsg.clientId, { text: 'Kechirasiz, kech javob' });
    expect(res.status).toBeLessThan(300);
    const id = (res.body.messages?.[0]?.id ?? res.body.message?.id ?? res.body.id) as string;
    const m = await waitStatus(id, ['SENT', 'FAILED']);
    expect(m.status).toBe('SENT');
    expect(JSON.parse(f.calls[0]!.body as string)).toMatchObject({ tag: 'HUMAN_AGENT' });

    await prisma.message.update({
      where: { id: inMsg.id },
      data: { occurredAt: new Date(Date.now() - 8 * 86_400_000) },
    });
    const res2 = await sendAs(admin.accessToken, inMsg.clientId, { text: 'Yana' });
    const id2 = (res2.body.messages?.[0]?.id ?? res2.body.message?.id ?? res2.body.id) as string;
    const m2 = await waitStatus(id2, ['SENT', 'FAILED']);
    expect(m2.status).toBe('FAILED');
    expect(m2.failReason).toBe('WINDOW_EXPIRED');
    expect(m2.failDetail).toBe('IG_WINDOW_CLOSED');
  });

  it("izohga javob: 24 soatlik yadro oynasi qo'llanmaydi (3 kunlik izoh → ommaviy + shaxsiy javob)", async () => {
    const appId = await seedMetaApp();
    await seedIg();
    await hook(appId, igComment('7101', 'c-7101', 'Narxi qancha?'));
    await drained();
    const inMsg = await prisma.message.findFirstOrThrow({
      where: { channel: 'INSTAGRAM', direction: 'IN' },
    });
    const old = new Date(Date.now() - 3 * 86_400_000);
    await prisma.message.update({ where: { id: inMsg.id }, data: { occurredAt: old } });
    await prisma.identityChannelState.updateMany({ data: { lastCommentAt: old } });
    const admin = await createAndLogin('ADMIN');
    restores.push(setMode('live'));
    const f = fakeHttp((r) =>
      r.url.includes('/replies')
        ? fakeResponse(200, { id: 'reply-1' })
        : fakeResponse(200, { recipient_id: '7101', message_id: 'mid-pr-1' }),
    );
    restores.push(f.restore);
    const res = await sendAs(admin.accessToken, inMsg.clientId, { text: 'Assalomu alaykum' });
    expect(res.status).toBeLessThan(300);
    const id = (res.body.messages?.[0]?.id ?? res.body.message?.id ?? res.body.id) as string;
    const m = await waitStatus(id, ['SENT', 'FAILED']);
    expect(m.status).toBe('SENT');
    expect(f.calls.some((c) => c.url.includes('c-7101/replies'))).toBe(true);
  });

  it("sandbox: tashqi HTTP so'rov ketmaydi, SENT + payload.sandbox", async () => {
    const appId = await seedMetaApp();
    await seedIg();
    await hook(appId, igMsg('7002', 'Salom'));
    await drained();
    const inMsg = await prisma.message.findFirstOrThrow({
      where: { channel: 'INSTAGRAM', direction: 'IN' },
    });
    const f = fakeHttp(() => fakeResponse(200, {}), { forceLive: false });
    restores.push(f.restore);
    const admin = await createAndLogin('ADMIN');
    const res = await sendAs(admin.accessToken, inMsg.clientId, { text: 'Javob' });
    const id = (res.body.messages?.[0]?.id ?? res.body.message?.id ?? res.body.id) as string;
    const m = await waitStatus(id, ['SENT', 'FAILED']);
    expect(m.status).toBe('SENT');
    expect((m.payload as Record<string, unknown>).sandbox).toBe(true);
    expect(f.calls).toHaveLength(0);
    expect(await prisma.sandboxOutbox.count()).toBe(1);
  });
});

describe('Messenger (9.7)', () => {
  async function seedPage() {
    return await connectManual(
      {
        kind: 'FACEBOOK_PAGE',
        accessToken: 'EAApage-token-1234567',
        segment: 'RETAIL',
        externalId: PAGE_ID,
        name: 'Sahifa',
      },
      SYSTEM_ACTOR,
    );
  }

  it("kiruvchi xabar va o'qildi; o'z ilovamiz echo'si yozilmaydi", async () => {
    const appId = await seedMetaApp();
    await seedPage();
    const msg = (o: Record<string, unknown>) => ({
      object: 'page',
      entry: [{ id: PAGE_ID, time: Date.now(), messaging: [{ timestamp: Date.now(), ...o }] }],
    });
    await hook(
      appId,
      msg({
        sender: { id: '8001' },
        recipient: { id: PAGE_ID },
        message: { mid: 'pm-1', text: 'Salom' },
      }),
    );
    await hook(
      appId,
      msg({
        sender: { id: PAGE_ID },
        recipient: { id: '8001' },
        message: { mid: 'pm-2', text: 'CRM', is_echo: true, app_id: Number(APP_ID) },
      }),
    );
    await drained();
    const msgs = await prisma.message.findMany({ where: { channel: 'MESSENGER' } });
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.text).toBe('Salom');
    expect(await prisma.webhookInbox.count({ where: { status: 'FAILED' } })).toBe(0);
  });

  it("Messenger profili yo'q mijozga → darhol MSG_NO_IDENTITY", async () => {
    await seedMetaApp();
    const r = await seedPage();
    const account = (await loadAccount(r.channelAccountId))!;
    const req: OutboundSendRequest = {
      messageId: '00000000-0000-7000-8000-000000000002',
      account,
      to: { address: '+998901234567' },
      type: 'TEXT',
      text: 'Salom',
      humanAgent: false,
      authorType: 'USER',
    };
    expect(messengerAdapter.preflight!(req)).toMatchObject({ ok: false, reason: 'NO_ADDRESS' });
    expect(await messengerAdapter.send(req)).toMatchObject({
      ok: false,
      reason: 'NO_ADDRESS',
      detail: 'MSG_NO_IDENTITY',
    });
  });
});

describe('WhatsApp (9.8)', () => {
  const waBody = (value: Record<string, unknown>) => ({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba1',
        changes: [
          { field: 'messages', value: { metadata: { phone_number_id: PHONE_ID }, ...value } },
        ],
      },
    ],
  });

  async function seedWa() {
    return connectWhatsapp(
      {
        phoneNumberId: PHONE_ID,
        wabaId: '300000000000001',
        systemUserToken: 'EAAsystem-user-token-1',
        segment: 'RETAIL',
        displayPhone: '+998 71 200 00 00',
      },
      SYSTEM_ACTOR,
    );
  }

  it('ulash: /whatsapp 201, register/subscribe; 400/403', async () => {
    await seedMetaApp();
    const admin = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const body = {
      phoneNumberId: PHONE_ID,
      wabaId: '300000000000001',
      systemUserToken: 'EAAsystem-user-token-1',
      pin: '123456',
    };
    expect(
      (await api().post('/api/v1/integrations/whatsapp').set(bearer(op.accessToken)).send(body))
        .status,
    ).toBe(403);
    expect(
      (
        await api()
          .post('/api/v1/integrations/whatsapp')
          .set(bearer(admin.accessToken))
          .send({ phoneNumberId: 'x' })
      ).status,
    ).toBe(400);
    const r = await api()
      .post('/api/v1/integrations/whatsapp')
      .set(bearer(admin.accessToken))
      .send(body);
    expect(r.status).toBe(201);
    expect(r.body.verifyToken).toBeTruthy();
    expect(JSON.stringify(r.body)).not.toContain('EAAsystem-user-token-1');
    expect(JSON.stringify(r.body)).not.toContain('123456"');
    const id = r.body.integration.id as string;
    const reg = await api()
      .post(`/api/v1/integrations/whatsapp/${id}/register`)
      .set(bearer(admin.accessToken))
      .send({});
    expect(reg.status).toBe(200);
    expect(reg.body.config.registeredAt).toBeTruthy();
    const sub = await api()
      .post(`/api/v1/integrations/whatsapp/${id}/subscribe`)
      .set(bearer(admin.accessToken))
      .send();
    expect(sub.status).toBe(200);
  });

  it('wa_id raqami bilan mavjud karta topiladi; reaction yozilmaydi', async () => {
    const appId = await seedMetaApp();
    await seedWa();
    const ing = await ingestLead({
      segment: 'RETAIL',
      channel: 'PHONE',
      phones: ['+998901112233'],
      name: "Qo'ng'iroq",
    });
    await hook(
      appId,
      waBody({
        contacts: [{ wa_id: '998901112233', profile: { name: 'Ali' } }],
        messages: [
          {
            id: 'wamid.1',
            from: '998901112233',
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: 'text',
            text: { body: 'Salom' },
          },
          {
            id: 'wamid.2',
            from: '998901112233',
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: 'reaction',
            reaction: { message_id: 'wamid.1', emoji: 'x' },
          },
        ],
      }),
    );
    await drained();
    const msgs = await prisma.message.findMany({ where: { channel: 'WHATSAPP' } });
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.clientId).toBe(ing.client.id);
    expect(await prisma.client.count()).toBe(1);
  });

  it('holat: failed 131047 → WINDOW_EXPIRED (WA_WINDOW_CLOSED); 24 soatdan keyin yadro WINDOW_EXPIRED', async () => {
    const appId = await seedMetaApp();
    await seedWa();
    const ts = String(Math.floor(Date.now() / 1000));
    await hook(
      appId,
      waBody({
        contacts: [],
        messages: [
          {
            id: 'wamid.in1',
            from: '998905556677',
            timestamp: ts,
            type: 'text',
            text: { body: 'Salom' },
          },
        ],
      }),
    );
    await drained();
    const inMsg = await prisma.message.findFirstOrThrow({
      where: { channel: 'WHATSAPP', direction: 'IN' },
    });
    const admin = await createAndLogin('ADMIN');
    restores.push(setMode('live'));
    const f = fakeHttp(() => fakeResponse(200, { messages: [{ id: 'wamid.out1' }] }));
    restores.push(f.restore);
    const res = await sendAs(admin.accessToken, inMsg.clientId, { text: 'Javob' });
    const id = (res.body.messages?.[0]?.id ?? res.body.message?.id ?? res.body.id) as string;
    expect((await waitStatus(id, ['SENT', 'FAILED'])).status).toBe('SENT');
    expect(JSON.parse(f.calls[0]!.body as string)).toMatchObject({
      messaging_product: 'whatsapp',
      to: '998905556677',
      type: 'text',
    });
    await hook(
      appId,
      waBody({
        statuses: [
          { id: 'wamid.out1', status: 'failed', timestamp: ts, errors: [{ code: 131047 }] },
        ],
      }),
    );
    await drained();
    const failed = await waitStatus(id, 'FAILED');
    expect(failed.failReason).toBe('WINDOW_EXPIRED');
    expect(failed.failDetail).toBe('WA_WINDOW_CLOSED');

    await prisma.message.update({
      where: { id: inMsg.id },
      data: { occurredAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const res2 = await sendAs(admin.accessToken, inMsg.clientId, { text: 'Yana' });
    const id2 = (res2.body.messages?.[0]?.id ?? res2.body.message?.id ?? res2.body.id) as string;
    const m2 = await waitStatus(id2, ['SENT', 'FAILED']);
    expect(m2.failReason).toBe('WINDOW_EXPIRED');
    expect(m2.failDetail).toBe('WA_WINDOW_CLOSED');
  });

  it('simulyatsiya: inbound-message:WHATSAPP → chat', async () => {
    await seedMetaApp();
    const r = await seedWa();
    const admin = await createAndLogin('ADMIN');
    const res = await api()
      .post('/api/v1/dev/simulate/inbound-message')
      .set(bearer(admin.accessToken))
      .send({
        channel: 'WHATSAPP',
        accountId: r.channelAccountId,
        externalUserId: '998907778899',
        text: 'Sim',
      });
    expect(res.status).toBeLessThan(300);
    await drained();
    expect(await prisma.message.count({ where: { channel: 'WHATSAPP', text: 'Sim' } })).toBe(1);
  });
});
