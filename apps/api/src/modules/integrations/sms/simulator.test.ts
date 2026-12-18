import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { prisma } from '../../../lib/prisma.js';
import { createIntegration } from '../core/integrations.service.js';

/** 9-modul: `inbound-message:SMS` simulyatori (9.2.7). */

beforeAll(() => {
  startIntegrationTestWorkers({ domainEvents: true });
});
beforeEach(seedConv);
const restores: Array<() => void> = [];
afterEach(() => {
  while (restores.length) restores.pop()!();
});

async function seedSmsAccount(o: { withSegment: boolean }) {
  const eskiz = await createIntegration(
    {
      kind: 'SMS_ESKIZ',
      name: 'SMS',
      externalId: 'crm@example.com',
      status: 'CONNECTED',
      config: { from: '4546' },
      secrets: { email: 'crm@example.com', password: 'p', token: 't' },
    },
    SYSTEM_ACTOR,
  );
  const ls = o.withSegment
    ? await prisma.leadSource.create({
        data: { type: 'CHANNEL', channel: 'SMS', segment: 'RETAIL', name: 'SMS', slug: 'sms-in' },
      })
    : null;
  return prisma.channelAccount.create({
    data: {
      channel: 'SMS',
      name: 'SMS',
      externalAccountId: `eskiz:${eskiz.id}`,
      isDefault: true,
      isActive: true,
      integrationId: eskiz.id,
      leadSourceId: ls?.id ?? null,
      config: { integrationId: eskiz.id },
    },
  });
}

const simulate = (token: string, body: Record<string, unknown>) =>
  api()
    .post('/api/v1/dev/simulate/inbound-message')
    .set(bearer(token))
    .send({ channel: 'SMS', ...body });

describe('SMS kiruvchi simulyatori', () => {
  it("inbox orqali o'tadi: mijoz telefon bo'yicha topiladi/yaratiladi, xabar IN", async () => {
    const acc = await seedSmsAccount({ withSegment: true });
    const admin = await createAndLogin('ADMIN');
    const r = await simulate(admin.accessToken, {
      accountId: acc.id,
      externalUserId: '+998 90 123 45 67',
      text: 'Kolodka bormi?',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ phone: '+998901234567' });
    await waitFor(
      async () =>
        (await prisma.message.count({ where: { channel: 'SMS', direction: 'IN' } })) === 1,
      8000,
    );
    const m = await prisma.message.findFirstOrThrow({ where: { channel: 'SMS', direction: 'IN' } });
    expect(m.text).toBe('Kolodka bormi?');
    const phone = await prisma.clientPhone.findFirst({ where: { e164: '+998901234567' } });
    expect(phone?.clientId).toBe(m.clientId);
    expect(await prisma.webhookInbox.count({ where: { provider: 'sms-inbound' } })).toBe(1);
  });

  it('segmentsiz akkaunt → CHANNEL_ACCOUNT_NOT_FOUND (NO_LEAD_SOURCE); fayl → MESSAGE_CONTENT_UNSUPPORTED', async () => {
    const acc = await seedSmsAccount({ withSegment: false });
    const admin = await createAndLogin('ADMIN');
    const r = await simulate(admin.accessToken, {
      accountId: acc.id,
      externalUserId: '+998901234567',
      text: 'x',
    });
    expect(r.body.error.code).toBe('CHANNEL_ACCOUNT_NOT_FOUND');
    expect(r.body.error.details.reason).toBe('NO_LEAD_SOURCE');
    const ls = await prisma.leadSource.create({
      data: { type: 'CHANNEL', channel: 'SMS', segment: 'RETAIL', name: 'SMS', slug: 'sms-2' },
    });
    await prisma.channelAccount.update({ where: { id: acc.id }, data: { leadSourceId: ls.id } });
    const f = await simulate(admin.accessToken, {
      accountId: acc.id,
      externalUserId: '+998901234567',
      attachments: [{ url: 'https://example.com/a.jpg', mime: 'image/jpeg' }],
    });
    expect(f.body.error.code).toBe('MESSAGE_CONTENT_UNSUPPORTED');
  });
});
