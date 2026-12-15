import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { env } from '../config/env.js';

/**
 * Fayl saqlash drayveri (S.2.4, egasi 0-modul). Hamma modul faylni faqat 2-modul `files`
 * servisi orqali yaratadi; drayverni to'g'ridan-to'g'ri faqat `files` servisi va 7-modul ishlatadi.
 * Kalit: `files/{yyyy}/{mm}/{uuid}` — foydalanuvchi bergan nom kalitga kirmaydi.
 */
export interface FileStorage {
  readonly driver: 'local' | 's3';
  put(
    key: string,
    body: Readable | Buffer,
    meta: { mime: string; size?: number },
  ): Promise<{ size: number }>;
  get(
    key: string,
    range?: { start: number; end?: number },
  ): Promise<{ body: Readable; size: number }>;
  head(key: string): Promise<{ size: number } | null>;
  delete(key: string): Promise<void>;
  /** Faqat s3: qisqa muddatli imzolangan GET havola. */
  signedGetUrl?(key: string, ttlSec: number, disposition: string): Promise<string>;
}

export class StorageNotFound extends Error {
  constructor(key: string) {
    super(`storage: ${key} topilmadi`);
    this.name = 'StorageNotFound';
  }
}

const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,500}$/;
function assertKey(key: string): void {
  if (!KEY_RE.test(key) || key.split('/').some((p) => p === '..' || p === '.' || p === '')) {
    throw new Error(`storage: noto'g'ri kalit ${key}`);
  }
}

/** Yangi kalit: `files/{yyyy}/{mm}/{uuid}`. */
export function newStorageKey(at = new Date(), prefix = 'files'): string {
  const mm = String(at.getUTCMonth() + 1).padStart(2, '0');
  return `${prefix}/${at.getUTCFullYear()}/${mm}/${randomUUID()}`;
}

// --- local ---

export class LocalStorage implements FileStorage {
  readonly driver = 'local' as const;
  constructor(private readonly root: string) {}

  /** Kalit `files/…` bo'lgani uchun fayllar `FILES_DIR/files/…` ga tushadi. */
  path(key: string): string {
    assertKey(key);
    const p = resolve(this.root, key);
    if (!p.startsWith(resolve(this.root) + sep))
      throw new Error(`storage: kalit ildizdan tashqarida`);
    return p;
  }

  async put(key: string, body: Readable | Buffer, _meta: { mime: string; size?: number }) {
    const target = this.path(key);
    await mkdir(dirname(target), { recursive: true });
    const tmp = `${target}.part-${randomUUID()}`;
    let size = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        size += chunk.length;
        cb(null, chunk);
      },
    });
    try {
      await pipeline(
        Buffer.isBuffer(body) ? Readable.from([body]) : body,
        counter,
        createWriteStream(tmp),
      );
      await rename(tmp, target);
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
    return { size };
  }

  async get(key: string, range?: { start: number; end?: number }) {
    const p = this.path(key);
    const st = await stat(p).catch(() => null);
    if (!st) throw new StorageNotFound(key);
    const body = createReadStream(p, range ? { start: range.start, end: range.end } : {});
    return { body, size: st.size };
  }

  async head(key: string) {
    const st = await stat(this.path(key)).catch(() => null);
    return st ? { size: st.size } : null;
  }

  async delete(key: string) {
    await rm(this.path(key), { force: true });
  }
}

// --- s3 (S3 mos: AWS, MinIO). SigV4 qo'lda: tashqi SDK kerak emas. ---

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
}

const sha256hex = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const hmac = (key: Buffer | string, data: string) =>
  createHmac('sha256', key).update(data).digest();
const encodeKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');
const rfc3986 = (s: string) =>
  encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

export class S3Storage implements FileStorage {
  readonly driver = 's3' as const;
  constructor(private readonly cfg: S3Config) {}

  private url(key: string): URL {
    assertKey(key);
    const base = this.cfg.endpoint.replace(/\/+$/, '');
    return new URL(`${base}/${encodeURIComponent(this.cfg.bucket)}/${encodeKey(key)}`);
  }

  private signingKey(date: string): Buffer {
    const kDate = hmac(`AWS4${this.cfg.secretKey}`, date);
    return hmac(hmac(hmac(kDate, this.cfg.region), 's3'), 'aws4_request');
  }

  private sign(
    method: string,
    url: URL,
    headers: Record<string, string>,
    payloadHash: string,
  ): Record<string, string> {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const date = amzDate.slice(0, 8);
    const all: Record<string, string> = {
      ...headers,
      host: url.host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
    };
    const names = Object.keys(all)
      .map((k) => k.toLowerCase())
      .sort();
    const lower = Object.fromEntries(Object.entries(all).map(([k, v]) => [k.toLowerCase(), v]));
    const canonicalHeaders = names.map((n) => `${n}:${String(lower[n]).trim()}\n`).join('');
    const signedHeaders = names.join(';');
    const query = [...url.searchParams.entries()]
      .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const canonical = [
      method,
      url.pathname,
      query,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');
    const scope = `${date}/${this.cfg.region}/s3/aws4_request`;
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonical)].join('\n');
    const signature = createHmac('sha256', this.signingKey(date)).update(toSign).digest('hex');
    return {
      ...all,
      authorization: `AWS4-HMAC-SHA256 Credential=${this.cfg.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  private async request(
    method: string,
    key: string,
    opts: { headers?: Record<string, string>; body?: Buffer | Readable; size?: number } = {},
  ): Promise<Response> {
    const url = this.url(key);
    const headers = { ...(opts.headers ?? {}) };
    if (opts.size !== undefined) headers['content-length'] = String(opts.size);
    const signed = this.sign(method, url, headers, 'UNSIGNED-PAYLOAD');
    delete signed.host;
    const init: RequestInit & { duplex?: 'half' } = { method, headers: signed };
    if (opts.body) {
      init.body = Buffer.isBuffer(opts.body) ? opts.body : Readable.toWeb(opts.body);
      if (!Buffer.isBuffer(opts.body)) init.duplex = 'half';
    }
    return fetch(url, init);
  }

  async put(key: string, body: Readable | Buffer, meta: { mime: string; size?: number }) {
    // S3 uzunliksiz oqimni qabul qilmaydi: hajm noma'lum bo'lsa xotiraga yig'iladi.
    let payload: Buffer | Readable = body;
    let size = meta.size;
    if (!Buffer.isBuffer(body) && size === undefined) {
      const chunks: Buffer[] = [];
      for await (const c of body) chunks.push(c as Buffer);
      payload = Buffer.concat(chunks);
    }
    if (Buffer.isBuffer(payload)) size = payload.length;
    const res = await this.request('PUT', key, {
      headers: { 'content-type': meta.mime },
      body: payload,
      size: size!,
    });
    if (!res.ok) throw new Error(`s3 put ${res.status}: ${await res.text()}`);
    return { size: size! };
  }

  async get(key: string, range?: { start: number; end?: number }) {
    const headers: Record<string, string> = {};
    if (range) headers.range = `bytes=${range.start}-${range.end ?? ''}`;
    const res = await this.request('GET', key, { headers });
    if (res.status === 404) throw new StorageNotFound(key);
    if (!res.ok || !res.body) throw new Error(`s3 get ${res.status}`);
    let size = Number(res.headers.get('content-length') ?? 0);
    const cr = res.headers.get('content-range');
    if (cr) size = Number(cr.split('/')[1] ?? size);
    return { body: Readable.fromWeb(res.body as never), size };
  }

  async head(key: string) {
    const res = await this.request('HEAD', key);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`s3 head ${res.status}`);
    return { size: Number(res.headers.get('content-length') ?? 0) };
  }

  async delete(key: string) {
    const res = await this.request('DELETE', key);
    if (!res.ok && res.status !== 404) throw new Error(`s3 delete ${res.status}`);
  }

  /** Presigned GET (query imzo), `response-content-disposition` bilan (2.11.4). */
  signedGetUrl(key: string, ttlSec: number, disposition: string): Promise<string> {
    const url = this.url(key);
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const date = amzDate.slice(0, 8);
    const scope = `${date}/${this.cfg.region}/s3/aws4_request`;
    url.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
    url.searchParams.set('X-Amz-Credential', `${this.cfg.accessKey}/${scope}`);
    url.searchParams.set('X-Amz-Date', amzDate);
    url.searchParams.set('X-Amz-Expires', String(ttlSec));
    url.searchParams.set('X-Amz-SignedHeaders', 'host');
    url.searchParams.set('response-content-disposition', disposition);
    const query = [...url.searchParams.entries()]
      .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const canonical = [
      'GET',
      url.pathname,
      query,
      `host:${url.host}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonical)].join('\n');
    const signature = createHmac('sha256', this.signingKey(date)).update(toSign).digest('hex');
    return Promise.resolve(`${url.origin}${url.pathname}?${query}&X-Amz-Signature=${signature}`);
  }
}

// --- Tanlov ---

const filesRoot = () => (isAbsolute(env.FILES_DIR) ? env.FILES_DIR : resolve(env.FILES_DIR));

export function createStorage(): FileStorage {
  if (env.STORAGE_DRIVER === 's3') {
    return new S3Storage({
      endpoint: env.S3_ENDPOINT!,
      region: env.S3_REGION!,
      bucket: env.S3_BUCKET!,
      accessKey: env.S3_ACCESS_KEY!,
      secretKey: env.S3_SECRET_KEY!,
    });
  }
  return new LocalStorage(filesRoot());
}

/** Jarayonning drayveri (`.env STORAGE_DRIVER`). */
export const storage: FileStorage = createStorage();

/** Worker'ning vaqtinchalik fayllari — drayverdan qat'i nazar doim lokal (S.2.4). */
export function workDir(sub: 'exports' | 'imports' | 'print' | 'tmp' | 'backup'): string {
  const dir = join(filesRoot(), sub);
  mkdirSync(dir, { recursive: true });
  return dir;
}
