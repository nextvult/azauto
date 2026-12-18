import { randomBytes } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../../config/env.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { prisma } from '../../../lib/prisma.js';
import { startIntegrationWorkers } from '../../../jobs/integrations.js';
import { api, bearer, createAndLogin, waitFor } from '../../../../test/helpers.js';
import { fakeHttp, setMode } from '../../../../test/integrations.js';
import { registerIntegrations } from '../index.js';
import { fakeResponse, httpRequest, safeUrl, setHttpTransport } from './http.js';
import {
  createIntegration,
  loadSecrets,
  rotateAllSecrets,
  toView,
} from './integrations.service.js';
import { registerInboxHandler } from './registry.js';
import { aadOf, decryptSecrets, encryptSecrets, isCurrentKey } from './secrets.js';
import {
  clickSign,
  hmacSha256Hex,
  safeCompare,
  verifyMetaSignature,
  verifyPaymeAuth,
  verifyTelegramSecret,
} from './signature.js';
import { inboxConfig, intake } from './webhook.js';
import { takeToken } from './rateLimit.js';

beforeAll(() => {
  registerIntegrations();
  inboxConfig.delaysMs = [20, 20, 20, 20, 20];
  startIntegrationWorkers();
});
const cleanups: Array<() => void> = [];
afterEach(() => {
  setHttpTransport(null);
  while (cleanups.length) cleanups.pop()!();
});

describe('maxfiy kalitlar (9.2.2)', () => {
  it('AES-GCM: AAD boshqa qatorga ko`chirilsa ochilmaydi', () => {
    const enc = encryptSecrets({ token: 'abc' }, aadOf('a', 'PBX'));
    expect(enc.startsWith('v1.')).toBe(true);
    expect(enc).not.toContain('abc');
    expect(decryptSecrets(enc, aadOf('a', 'PBX'))).toEqual({ token: 'abc' });
    expect(() => decryptSecrets(enc, aadOf('b', 'PBX'))).toThrow();
    // Qisqartirilgan GCM tegi (4 bayt) qabul qilinmaydi.
    const parts = enc.split('.');
    parts[3] = Buffer.from(parts[3]!, 'base64url').subarray(0, 4).toString('base64url');
    expect(() => decryptSecrets(parts.join('.'), aadOf('a', 'PBX'))).toThrow();
  });

  it('kalit almashtirish: eski kalit bilan o`qiladi, rotate yangisiga o`tkazadi', async () => {
    const row = await createIntegration(
      { kind: 'PBX', name: 'x', secrets: { agentKeyHash: 'h'.repeat(64) } },
      SYSTEM_ACTOR,
    );
    const prevKey = env.ENCRYPTION_KEY;
    const prevId = env.ENCRYPTION_KEY_ID;
    const prevOld = env.ENCRYPTION_KEYS_OLD;
    cleanups.push(() => {
      env.ENCRYPTION_KEY = prevKey;
      env.ENCRYPTION_KEY_ID = prevId;
      env.ENCRYPTION_KEYS_OLD = prevOld;
    });
    const fresh = randomBytes(32).toString('base64');
    env.ENCRYPTION_KEYS_OLD = `${prevId}:${prevKey}`;
    env.ENCRYPTION_KEY = fresh;
    env.ENCRYPTION_KEY_ID = 'k2';
    const before = await prisma.integration.findUniqueOrThrow({ where: { id: row.id } });
    expect(isCurrentKey(before.secretsEnc!)).toBe(false);
    expect(await rotateAllSecrets()).toMatchObject({ rotated: 1 });
    const after = await prisma.integration.findUniqueOrThrow({ where: { id: row.id } });
    expect(isCurrentKey(after.secretsEnc!)).toBe(true);
    expect((await loadSecrets(after)).agentKeyHash).toBe('h'.repeat(64));
  });

  it('ko`rinishda maxfiy qiymat yo`q, faqat isSet', async () => {
    const row = await createIntegration(
      {
        kind: 'SMS_ESKIZ',
        name: 'x',
        secrets: { password: 'supersecret-123', token: 'tok-123456789012' },
      },
      SYSTEM_ACTOR,
    );
    const v = JSON.stringify(toView(row));
    expect(v).not.toContain('supersecret');
    expect(v).not.toContain('tok-1234567');
    expect(v).toContain('isSet');
  });
});

describe('imzolar (9.2.3)', () => {
  it('Meta / Telegram / Payme / Click', () => {
    const body = Buffer.from('{"a":1}');
    const sig = `sha256=${hmacSha256Hex('s3cret', body)}`;
    expect(verifyMetaSignature(body, sig, 's3cret')).toBe(true);
    expect(verifyMetaSignature(body, sig, 'boshqa')).toBe(false);
    expect(verifyMetaSignature(body, undefined, 's3cret')).toBe(false);
    expect(verifyTelegramSecret('abc', 'abc')).toBe(true);
    expect(verifyTelegramSecret(undefined, 'abc')).toBe(false);
    const auth = `Basic ${Buffer.from('Paycom:key1').toString('base64')}`;
    expect(verifyPaymeAuth(auth, ['key0', 'key1'])).toBe(true);
    expect(verifyPaymeAuth(auth, ['key0'])).toBe(false);
    expect(verifyPaymeAuth(undefined, ['key1'])).toBe(false);
    expect(safeCompare('a', 'a')).toBe(true);
    expect(safeCompare('a', null)).toBe(false);
    expect(typeof clickSign).toBe('function');
  });
});

describe('HTTP o`rami (9.2.4)', () => {
  it('sandbox/off rejimida tashqariga chiqmaydi (BLOCKED)', async () => {
    let hit = 0;
    setHttpTransport(() => {
      hit++;
      return Promise.resolve(fakeResponse(200, {}));
    });
    const restore = setMode('sandbox');
    cleanups.push(restore);
    await expect(
      httpRequest({ method: 'GET', url: 'https://example.invalid/x' }, { provider: 't' }),
    ).rejects.toMatchObject({ kind: 'BLOCKED' });
    expect(hit).toBe(0);
  });

  it('ulanish xatosida qayta uriniladi; token URL jurnalda yashiriladi', async () => {
    let n = 0;
    const f = fakeHttp(() => {
      n++;
      if (n < 2)
        throw Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      return fakeResponse(200, { ok: true });
    });
    cleanups.push(f.restore);
    const r = await httpRequest(
      { method: 'GET', url: 'https://api.telegram.org/bot123:ABC/getMe' },
      { provider: 'telegram', connectRetries: 2 },
    );
    expect(r.status).toBe(200);
    expect(n).toBe(2);
    expect(safeUrl('https://api.telegram.org/bot123:ABC/getMe?x=1')).not.toContain('123:ABC');
  });

  it('token bucket: limitdan oshganda kutish vaqti qaytadi', async () => {
    expect(await takeToken('t1', 1, 1_000_000)).toBe(0);
    expect(await takeToken('t1', 1, 1_000_000)).toBeGreaterThan(0);
  });
});

describe('webhook qabul qilish (9.2.3)', () => {
  it('takror kalit bitta yozuv; ishlovchi bajariladi; xato qayta urinilib FAILED', async () => {
    const seen: string[] = [];
    registerInboxHandler('test-ok', (item) => {
      seen.push(item.dedupeKey);
      return Promise.resolve();
    });
    let fails = 0;
    registerInboxHandler('test-bad', () => {
      fails++;
      return Promise.reject(new Error('bad'));
    });
    const a = await intake('test-ok', null, [{ dedupeKey: 'k1', payload: { a: 1 } }]);
    const b = await intake('test-ok', null, [
      { dedupeKey: 'k1', payload: { a: 1 } },
      { dedupeKey: 'k2', payload: {} },
    ]);
    expect(a.inserted).toHaveLength(1);
    expect(b).toMatchObject({ duplicates: 1 });
    await waitFor(
      async () => (await prisma.webhookInbox.count({ where: { status: 'DONE' } })) === 2,
    );
    expect(seen.sort()).toEqual(['k1', 'k2']);

    await intake('test-bad', null, [{ dedupeKey: 'x', payload: {} }]);
    await waitFor(
      async () => (await prisma.webhookInbox.count({ where: { status: 'FAILED' } })) === 1,
      8000,
    );
    expect(fails).toBeGreaterThan(1);

    // Admin: ro'yxat va qayta urinish.
    const admin = await createAndLogin('ADMIN');
    const list = await api()
      .get('/api/v1/integrations/inbox?status=FAILED')
      .set(bearer(admin.accessToken));
    expect(list.status).toBe(200);
    const failedId = (await prisma.webhookInbox.findFirstOrThrow({ where: { status: 'FAILED' } }))
      .id;
    const retry = await api()
      .post(`/api/v1/integrations/inbox/${failedId}/retry`)
      .set(bearer(admin.accessToken));
    expect(retry.status).toBeLessThan(300);
  });

  it("admin qayta urinishi ishni darhol navbatga qo`yadi (jobId'da ':' yo`q) va qayta ishlaydi", async () => {
    let ok = false;
    registerInboxHandler('test-retry', () =>
      ok ? Promise.resolve() : Promise.reject(new Error('hali emas')),
    );
    const { inserted } = await intake('test-retry', null, [{ dedupeKey: 'r1', payload: {} }]);
    const id = inserted[0]!;
    await waitFor(
      async () =>
        (await prisma.webhookInbox.findUniqueOrThrow({ where: { id } })).status === 'FAILED',
      8000,
    );
    ok = true;
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post(`/api/v1/integrations/inbox/${id}/retry`)
      .set(bearer(admin.accessToken));
    expect(r.status).toBe(200);
    // Eski kodda `add` xato berib, qator 2 daqiqalik tekshiruvgacha PENDING qolardi.
    await waitFor(
      async () =>
        (await prisma.webhookInbox.findUniqueOrThrow({ where: { id } })).status === 'DONE',
      5000,
    );
  });
});

describe('umumiy admin yo`llari (9.23)', () => {
  it('401 / 403 / 400 / 404; PATCH versiya to`qnashuvi', async () => {
    expect((await api().get('/api/v1/integrations')).status).toBe(401);
    const op = await createAndLogin('OPERATOR');
    expect((await api().get('/api/v1/integrations').set(bearer(op.accessToken))).status).toBe(403);
    const admin = await createAndLogin('ADMIN');
    const h = bearer(admin.accessToken);
    expect((await api().get('/api/v1/integrations?kind=NOPE').set(h)).status).toBe(400);
    expect((await api().get('/api/v1/integrations/x').set(h)).status).toBe(400);
    expect(
      (await api().get('/api/v1/integrations/00000000-0000-4000-8000-000000000000').set(h)).status,
    ).toBe(404);
    const row = await createIntegration({ kind: 'PBX', name: 'Ofis' }, SYSTEM_ACTOR);
    const ok = await api()
      .patch(`/api/v1/integrations/${row.id}`)
      .set(h)
      .send({ name: 'Ofis 2', version: row.version });
    expect(ok.status).toBe(200);
    const stale = await api()
      .patch(`/api/v1/integrations/${row.id}`)
      .set(h)
      .send({ name: 'Ofis 3', version: row.version });
    expect(stale.status).toBe(409);
    const sec = await api()
      .put(`/api/v1/integrations/${row.id}/secrets`)
      .set(h)
      .send({ agentKeyHash: 'abcdefabcdefabcdef' });
    expect(sec.status).toBe(200);
    expect(JSON.stringify(sec.body)).not.toContain('abcdefabcdefabcdef');
    expect((await api().delete(`/api/v1/integrations/${row.id}`).set(h)).status).toBe(204);
    expect((await api().get(`/api/v1/integrations/${row.id}`).set(h)).status).toBe(404);
  });

  it('simulyator: ruxsatsiz 403; live rejimida SANDBOX_ONLY', async () => {
    const op = await createAndLogin('OPERATOR');
    expect(
      (
        await api()
          .post('/api/v1/dev/simulate/inbound-message')
          .set(bearer(op.accessToken))
          .send({})
      ).status,
    ).toBe(403);
    const admin = await createAndLogin('ADMIN');
    const restore = setMode('live');
    cleanups.push(restore);
    const r = await api()
      .post('/api/v1/dev/simulate/inbound-message')
      .set(bearer(admin.accessToken))
      .send({});
    expect(r.body.error?.code ?? r.body.code).toBe('SANDBOX_ONLY');
  });

  it('noma`lum webhook yo`li → tanasiz 404', async () => {
    const r = await api().post('/api/hooks/nope/1').send({});
    expect(r.status).toBe(404);
    expect(r.text).toBe('');
  });
});
