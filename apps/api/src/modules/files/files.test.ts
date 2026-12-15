import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { inbound, seedConv, startConvWorkers } from '../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../test/helpers.js';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { LocalStorage, S3Storage, newStorageKey, type FileStorage } from '../../lib/storage.js';
import { revokeSession } from '../auth/session.service.js';
import {
  attachFile,
  bufferStream,
  createFileFromStream,
  generatePreview,
  publicFileUrl,
  purgeUnattachedFiles,
  setFileMeta,
} from './files.service.js';

beforeAll(() => {
  startConvWorkers();
});
beforeEach(seedConv);

function walk(dir: string): string[] {
  try {
    return readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  } catch {
    return [];
  }
}

const png = (w = 640, h = 480) =>
  sharp({ create: { width: w, height: h, channels: 3, background: '#0a0' } })
    .png()
    .toBuffer();

const upload = (token: string, buf: Buffer, name: string, fields: Record<string, string> = {}) => {
  let req = api().post('/api/v1/files').set(bearer(token));
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return req.attach('file', buf, name);
};

describe('fayllar (2.11)', () => {
  it("8 MB + 1 bayt → 413, saqlash joyida qoldiq yo'q; .exe (txt deb nomlangan) → 400", async () => {
    const op = await createAndLogin('OPERATOR');
    const before = walk(env.FILES_DIR).length;
    const big = Buffer.alloc(8 * 1024 * 1024 + 1, 1);
    const r = await upload(op.accessToken, big, 'katta.bin');
    expect(r.status).toBe(413);
    expect(r.body.error.code).toBe('FILE_TOO_LARGE');
    expect(walk(env.FILES_DIR).length).toBe(before);
    expect(await prisma.file.count()).toBe(0);

    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 0x90)]);
    const e = await upload(op.accessToken, exe, 'hujjat.txt');
    expect(e.status).toBe(400);
    expect(e.body.error.code).toBe('FILE_TYPE_FORBIDDEN');
    const sh = await upload(op.accessToken, Buffer.from('#!/bin/sh\necho hi\n'), 'a.txt');
    expect(sh.body.error.code).toBe('FILE_TYPE_FORBIDDEN');
    expect(walk(env.FILES_DIR).length).toBe(before);
  });

  it("yuklash: MIME tarkibdan, rasm o'lchami; imzolangan havola ishlaydi, Range qo'llanadi", async () => {
    const op = await createAndLogin('OPERATOR');
    const r = await upload(op.accessToken, await png(), 'rasm.jpg', { asVoice: 'false' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      name: 'rasm.jpg',
      mime: 'image/png',
      kind: 'IMAGE',
      url: expect.stringContaining('?t='),
    });
    const g = await api().get(r.body.url);
    expect(g.status).toBe(200);
    expect(g.headers['content-type']).toBe('image/png');
    expect(g.headers['x-content-type-options']).toBe('nosniff');
    expect(g.headers['content-security-policy']).toBe('sandbox');
    expect(g.headers['content-disposition']).toMatch(/^inline;/);
    expect(g.headers['cache-control']).toBe('private, max-age=3600');
    const part = await api().get(r.body.url).set('Range', 'bytes=0-9');
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toMatch(/^bytes 0-9\//);
    expect((await prisma.file.findUniqueOrThrow({ where: { id: r.body.id } })).width).toBe(640);
    // Worker 480 px WebP ko'rinish tayyorlaydi.
    await waitFor(
      async () => !!(await prisma.file.findUniqueOrThrow({ where: { id: r.body.id } })).previewKey,
    );
    const pv = await api().get(`${r.body.url}&v=preview`);
    expect(pv.headers['content-type']).toBe('image/webp');
    // Tokensiz yuklash yo'q; bo'sh so'rov — 400.
    expect(
      (await api().post('/api/v1/files').attach('file', Buffer.from('x'), 'a.txt')).status,
    ).toBe(401);
    expect((await api().post('/api/v1/files').set(bearer(op.accessToken)).send({})).status).toBe(
      400,
    );
  });

  it("imzo boshqa sessiyaga almashtirilsa yoki logout'dan keyin → 403; svg doim attachment", async () => {
    const op = await createAndLogin('OPERATOR');
    const other = await createAndLogin('OPERATOR');
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const r = await upload(op.accessToken, svg, 'logo.svg');
    expect(r.status).toBe(201);
    expect(r.body.mime).toBe('image/svg+xml');
    const ok = await api().get(r.body.url);
    expect(ok.status).toBe(200);
    expect(ok.headers['content-disposition']).toMatch(/^attachment;/);

    const t = new URL(r.body.url, 'http://x').searchParams.get('t')!;
    const [data, sig] = t.split('.');
    const [f, , , exp] = JSON.parse(Buffer.from(data!, 'base64url').toString()) as [
      string,
      string,
      string,
      number,
    ];
    const otherSid = (await prisma.session.findFirstOrThrow({ where: { userId: other.userId } }))
      .id;
    const forged = Buffer.from(JSON.stringify([f, other.userId, otherSid, exp])).toString(
      'base64url',
    );
    const bad = await api().get(`/api/v1/files/${f}/content?t=${forged}.${sig}`);
    expect(bad.status).toBe(403);
    expect(bad.body.error.code).toBe('FILE_URL_INVALID');

    const sid = (await prisma.session.findFirstOrThrow({ where: { userId: op.userId } })).id;
    await revokeSession(sid, 'LOGOUT', { actorId: op.userId });
    expect((await api().get(r.body.url)).status).toBe(403);
  });

  it('PUBLIC fayl tokensiz ochiladi (preview, Cache-Control public); PRIVATE → 404', async () => {
    const pub = await createFileFromStream({
      stream: bufferStream(await png()),
      name: 'banner.png',
      purpose: 'SHOP_BANNER',
      visibility: 'PUBLIC',
      maxBytes: 1e7,
      actor: { type: 'SYSTEM' },
    });
    expect(await generatePreview(pub.id)).toBe(true);
    const r = await api().get(publicFileUrl(pub.id, 'preview'));
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('image/webp');
    expect(r.headers['cache-control']).toBe('public, max-age=86400');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    const meta = await sharp(r.body as Buffer).metadata();
    expect(meta.width).toBe(480);
    const orig = await api().get(publicFileUrl(pub.id));
    expect(orig.headers['content-type']).toBe('image/png');

    const priv = await createFileFromStream({
      stream: bufferStream(await png(10, 10)),
      name: 'p.png',
      purpose: 'CHAT_UPLOAD',
      maxBytes: 1e7,
      actor: { type: 'SYSTEM' },
    });
    expect((await api().get(publicFileUrl(priv.id))).status).toBe(404);
  });

  it("biriktirilmagan fayl 24 soatdan keyin o'chadi; attachFile qilingani va xabardagisi qoladi", async () => {
    const mk = (name: string) =>
      createFileFromStream({
        stream: bufferStream(Buffer.from(name)),
        name: `${name}.txt`,
        purpose: 'CHAT_UPLOAD',
        maxBytes: 1e6,
        actor: { type: 'SYSTEM' },
      });
    const loose = await mk('loose');
    const attached = await mk('attached');
    const fresh = await mk('fresh');
    await attachFile(attached.id, { ownerType: 'CatalogCard', ownerId: attached.id });
    await setFileMeta(attached.id, { checked: true });
    const old = new Date(Date.now() - 25 * 3600_000);
    await prisma.file.updateMany({
      where: { id: { in: [loose.id, attached.id] } },
      data: { createdAt: old },
    });
    const key = (await prisma.file.findUniqueOrThrow({ where: { id: loose.id } })).storageKey;
    expect(await purgeUnattachedFiles()).toBe(1);
    expect(
      (await prisma.file.findUniqueOrThrow({ where: { id: loose.id } })).deletedAt,
    ).not.toBeNull();
    expect(walk(env.FILES_DIR).some((p) => p.endsWith(key))).toBe(false);
    const a = await prisma.file.findUniqueOrThrow({ where: { id: attached.id } });
    expect(a.deletedAt).toBeNull();
    expect(a.meta).toEqual({ checked: true });
    expect((await prisma.file.findUniqueOrThrow({ where: { id: fresh.id } })).deletedAt).toBeNull();
  });

  it('mijozga tegishli faylni faqat shu segment xodimi yuklaydi (clientId tekshiruvi)', async () => {
    const op = await createAndLogin('OPERATOR');
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const a = await inbound();
    const ok = await upload(op.accessToken, Buffer.from('x'), 'a.txt', { clientId: a.clientId! });
    expect(ok.status).toBe(201);
    const no = await upload(wm.accessToken, Buffer.from('x'), 'a.txt', { clientId: a.clientId! });
    expect(no.status).toBe(404);
  });
});

// --- Drayverlar bir xil testlardan o'tadi (S.2.4). s3 — faqat TEST_S3_* berilsa (MinIO). ---

function driverSuite(name: string, make: () => FileStorage | null) {
  const d = make();
  describe.skipIf(!d)(`lib/storage: ${name}`, () => {
    it('put/get/head/range/delete', async () => {
      const s = d!;
      const key = newStorageKey();
      const body = Buffer.from('0123456789abcdef');
      expect(await s.put(key, Readable.from([body]), { mime: 'text/plain' })).toEqual({ size: 16 });
      expect(await s.head(key)).toEqual({ size: 16 });
      const all = await s.get(key);
      const chunks: Buffer[] = [];
      for await (const c of all.body) chunks.push(c as Buffer);
      expect(Buffer.concat(chunks).toString()).toBe('0123456789abcdef');
      const part = await s.get(key, { start: 2, end: 5 });
      const pc: Buffer[] = [];
      for await (const c of part.body) pc.push(c as Buffer);
      expect(Buffer.concat(pc).toString()).toBe('2345');
      await s.delete(key);
      expect(await s.head(key)).toBeNull();
      await expect(s.get(key)).rejects.toThrow();
    });
    it("yo'l bilan bog'liq kalitlar rad etiladi", async () => {
      await expect(
        d!.put('files/../../etc/passwd', Buffer.from('x'), { mime: 'text/plain' }),
      ).rejects.toThrow();
    });
  });
}

driverSuite('local', () => new LocalStorage(join(env.FILES_DIR, 'driver-test')));
driverSuite('s3', () =>
  process.env.TEST_S3_ENDPOINT
    ? new S3Storage({
        endpoint: process.env.TEST_S3_ENDPOINT,
        region: process.env.TEST_S3_REGION ?? 'us-east-1',
        bucket: process.env.TEST_S3_BUCKET ?? 'azauto-test',
        accessKey: process.env.TEST_S3_ACCESS_KEY ?? 'minioadmin',
        secretKey: process.env.TEST_S3_SECRET_KEY ?? 'minioadmin',
      })
    : null,
);
