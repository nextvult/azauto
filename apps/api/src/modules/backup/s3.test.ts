import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { S3RemoteStore, s3Tuning } from './s3.js';

/**
 * 7-modul: o'zi yozilgan S3 klienti (7.8.3/6). Imzo AWS hujjatidagi rasmiy SigV4 namunalari bilan
 * solishtiriladi; multipart oqimi va vaqt chegarasi lokal soxta S3 serverida tekshiriladi.
 */

const AWS_EXAMPLE = {
  endpoint: 'https://s3.amazonaws.com',
  region: 'us-east-1',
  bucket: 'examplebucket',
  accessKey: 'AKIAIOSFODNN7EXAMPLE',
  secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  prefix: '',
};
const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const AT = new Date('2013-05-24T00:00:00Z');

describe('S3 SigV4: AWS namunalari', () => {
  const s = new S3RemoteStore(AWS_EXAMPLE);

  it('GET Object (Range bilan)', () => {
    const h = s.signRequest(
      'GET',
      new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      { range: 'bytes=0-9', 'x-amz-content-sha256': EMPTY_SHA },
      AT,
    );
    expect(h.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, ' +
        'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, ' +
        'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
    // Maxfiy kalit sarlavhalarga tushmaydi.
    expect(JSON.stringify(h)).not.toContain(AWS_EXAMPLE.secretKey);
  });

  it("GET Bucket (ro'yxat, so'rov parametrlari tartiblanadi)", () => {
    const h = s.signRequest(
      'GET',
      new URL('https://examplebucket.s3.amazonaws.com/?prefix=J&max-keys=2'),
      { 'x-amz-content-sha256': EMPTY_SHA },
      AT,
    );
    expect(h.authorization).toContain(
      'Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7',
    );
  });
});

interface Req {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: Buffer;
}

describe('S3: multipart va vaqt chegarasi (soxta server)', () => {
  let server: Server;
  let base = '';
  let dir = '';
  const reqs: Req[] = [];
  const objects = new Map<string, Buffer>();
  const uploads = new Map<string, Map<number, Buffer>>();
  let failPart = 0;
  let hang = false;
  const saved = { ...s3Tuning };

  beforeAll(async () => {
    dir = await mkdtemp('/tmp/azauto-m7-s3-');
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const u = new URL(req.url!, 'http://x');
        reqs.push({ method: req.method!, url: req.url!, headers: req.headers, body });
        if (hang) return; // javob bermaydi
        const key = decodeURIComponent(u.pathname);
        const id = u.searchParams.get('uploadId');
        if (req.method === 'POST' && u.searchParams.has('uploads')) {
          uploads.set('u-1', new Map());
          res.end(
            '<InitiateMultipartUploadResult><UploadId>u-1</UploadId></InitiateMultipartUploadResult>',
          );
        } else if (req.method === 'PUT' && id) {
          const n = Number(u.searchParams.get('partNumber'));
          if (n === failPart) {
            res.statusCode = 500;
            res.end();
            return;
          }
          uploads.get(id)!.set(n, body);
          res.setHeader('ETag', `"etag-${n}"`);
          res.end();
        } else if (req.method === 'POST' && id) {
          const parts = [...body.toString().matchAll(/<PartNumber>(\d+)<\/PartNumber>/g)].map((m) =>
            Number(m[1]),
          );
          objects.set(key, Buffer.concat(parts.map((n) => uploads.get(id)!.get(n)!)));
          res.end('<CompleteMultipartUploadResult></CompleteMultipartUploadResult>');
        } else if (req.method === 'DELETE' && id) {
          uploads.delete(id);
          res.statusCode = 204;
          res.end();
        } else if (req.method === 'PUT') {
          objects.set(key, body);
          res.end();
        } else {
          res.statusCode = 404;
          res.end();
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => {
    Object.assign(s3Tuning, saved);
    reqs.length = 0;
    failPart = 0;
    hang = false;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await rm(dir, { recursive: true, force: true });
  });

  const store = () =>
    new S3RemoteStore({ ...AWS_EXAMPLE, endpoint: base, bucket: 'b', prefix: 'p/' });

  it('katta fayl qismlarga bo‘linib yuklanadi va yig‘iladi; kichigi bitta PUT', async () => {
    Object.assign(s3Tuning, { multipartThresholdBytes: 1000, partBytes: 1024 });
    const file = join(dir, 'big.bin');
    const data = Buffer.alloc(2500, 7);
    data.write('boshi', 0);
    await writeFile(file, data);
    await store().put('db/x.dump.enc', file, { sha256: 'abc' });
    expect(objects.get('/b/p/db/x.dump.enc')!.equals(data)).toBe(true);
    const parts = reqs.filter((r) => r.method === 'PUT');
    expect(parts.map((r) => r.body.length)).toEqual([1024, 1024, 452]);
    // Metama'lumot (SHA-256) boshlash so'rovida, hamma so'rov imzolangan.
    expect(reqs[0]!.headers['x-amz-meta-sha256']).toBe('abc');
    for (const r of reqs) {
      expect(r.headers.authorization).toMatch(
        /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\//,
      );
    }

    reqs.length = 0;
    const small = join(dir, 'small.bin');
    await writeFile(small, 'kichik');
    await store().put('db/y.dump.enc', small);
    expect(reqs).toHaveLength(1);
    expect(reqs[0]!.method).toBe('PUT');
    expect((await readFile(small)).equals(objects.get('/b/p/db/y.dump.enc')!)).toBe(true);
  });

  it('qism xato bersa yuklash bekor qilinadi (abort) va xato qaytadi', async () => {
    Object.assign(s3Tuning, { multipartThresholdBytes: 1000, partBytes: 1024 });
    failPart = 2;
    const file = join(dir, 'big2.bin');
    await writeFile(file, Buffer.alloc(3000, 1));
    await expect(store().put('db/z.dump.enc', file)).rejects.toThrow(/S3 PART 2 500/);
    expect(reqs.at(-1)).toMatchObject({ method: 'DELETE' });
    expect(reqs.at(-1)!.url).toContain('uploadId=u-1');
    expect(objects.has('/b/p/db/z.dump.enc')).toBe(false);
  });

  it('javob bermayotgan server — so‘rov vaqt chegarasida uziladi', async () => {
    Object.assign(s3Tuning, { requestTimeoutMs: 300 });
    hang = true;
    const t = Date.now();
    await expect(store().list('db/')).rejects.toThrow();
    expect(Date.now() - t).toBeLessThan(5000);
  });
});
