import { createHash, createHmac } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rm, stat, copyFile, writeFile, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { backupConfig, type BackupConfig } from './backup.config.js';

/**
 * Tashqi joy (7.8.3/6): S3 bilan mos (DigitalOcean Spaces, MinIO, AWS). Kichik SigV4 mijoz
 * (`fetch` bilan, qo'shimcha kutubxonasiz). Interfeys orqali, testlarda papkaga yozuvchi soxta.
 */
export interface RemoteObject {
  key: string;
  size: number;
  lastModified: Date;
}

export interface RemoteStore {
  put(key: string, file: string, meta?: Record<string, string>): Promise<void>;
  get(key: string, dest: string): Promise<void>;
  list(prefix: string): Promise<RemoteObject[]>;
  delete(key: string): Promise<void>;
}

const enc = (s: string) =>
  encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const hmac = (k: Buffer | string, s: string) => createHmac('sha256', k).update(s).digest();

export class S3RemoteStore implements RemoteStore {
  constructor(private readonly c: NonNullable<BackupConfig['s3']>) {}

  private url(key: string, query = ''): URL {
    const base = this.c.endpoint.replace(/\/+$/, '');
    const path = key
      ? `/${this.c.bucket}/${key.split('/').map(enc).join('/')}`
      : `/${this.c.bucket}`;
    return new URL(`${base}${path}${query ? `?${query}` : ''}`);
  }

  private sign(method: string, url: URL, headers: Record<string, string>): Record<string, string> {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const day = amzDate.slice(0, 8);
    const h: Record<string, string> = {
      ...headers,
      host: url.host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': headers['x-amz-content-sha256'] ?? 'UNSIGNED-PAYLOAD',
    };
    const names = Object.keys(h)
      .map((k) => k.toLowerCase())
      .sort();
    const lower = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
    const canonicalQuery = [...url.searchParams.entries()]
      .map(([k, v]) => `${enc(k)}=${enc(v)}`)
      .sort()
      .join('&');
    const canonical = [
      method,
      url.pathname,
      canonicalQuery,
      names.map((n) => `${n}:${String(lower[n]).trim()}\n`).join(''),
      names.join(';'),
      lower['x-amz-content-sha256'],
    ].join('\n');
    const scope = `${day}/${this.c.region}/s3/aws4_request`;
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
    const kDate = hmac(`AWS4${this.c.secretKey}`, day);
    const kSigning = hmac(hmac(hmac(kDate, this.c.region), 's3'), 'aws4_request');
    const signature = createHmac('sha256', kSigning).update(toSign).digest('hex');
    return {
      ...h,
      authorization: `AWS4-HMAC-SHA256 Credential=${this.c.accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
    };
  }

  private full(key: string) {
    return `${this.c.prefix}${key}`;
  }

  async put(key: string, file: string, meta: Record<string, string> = {}): Promise<void> {
    const url = this.url(this.full(key));
    const { size } = await stat(file);
    const headers = this.sign('PUT', url, {
      'content-length': String(size),
      'content-type': 'application/octet-stream',
      ...Object.fromEntries(Object.entries(meta).map(([k, v]) => [`x-amz-meta-${k}`, v])),
    });
    delete headers.host;
    const res = await fetch(url, {
      method: 'PUT',
      headers,
      body: Readable.toWeb(createReadStream(file)),
      duplex: 'half',
    });
    if (!res.ok) throw new Error(`S3 PUT ${res.status}`);
  }

  async get(key: string, dest: string): Promise<void> {
    const url = this.url(this.full(key));
    const headers = this.sign('GET', url, {});
    delete headers.host;
    const res = await fetch(url, { headers });
    if (!res.ok || !res.body) throw new Error(`S3 GET ${res.status}`);
    await mkdir(dirname(dest), { recursive: true });
    await pipeline(Readable.fromWeb(res.body), createWriteStream(dest, { mode: 0o600 }));
  }

  async list(prefix: string): Promise<RemoteObject[]> {
    const out: RemoteObject[] = [];
    let token: string | null = null;
    do {
      const q = new URLSearchParams({ 'list-type': '2', prefix: this.full(prefix) });
      if (token) q.set('continuation-token', token);
      const url = this.url('', q.toString());
      const headers = this.sign('GET', url, {});
      delete headers.host;
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`S3 LIST ${res.status}`);
      const xml = await res.text();
      for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const body = m[1]!;
        const key = /<Key>([\s\S]*?)<\/Key>/.exec(body)?.[1] ?? '';
        out.push({
          key: decodeXml(key).slice(this.c.prefix.length),
          size: Number(/<Size>(\d+)<\/Size>/.exec(body)?.[1] ?? 0),
          lastModified: new Date(/<LastModified>(.*?)<\/LastModified>/.exec(body)?.[1] ?? 0),
        });
      }
      token = /<IsTruncated>true<\/IsTruncated>/.test(xml)
        ? decodeXml(/<NextContinuationToken>(.*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '')
        : null;
    } while (token);
    return out;
  }

  async delete(key: string): Promise<void> {
    const url = this.url(this.full(key));
    const headers = this.sign('DELETE', url, {});
    delete headers.host;
    const res = await fetch(url, { method: 'DELETE', headers });
    if (!res.ok && res.status !== 404) throw new Error(`S3 DELETE ${res.status}`);
  }
}

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Papkaga yozuvchi tashqi joy (testlar va lokal sinov uchun). `failPut` — xatoni taqlid qilish. */
export class DirRemoteStore implements RemoteStore {
  failPut = false;
  puts = 0;
  constructor(readonly root: string) {}

  async put(key: string, file: string, meta: Record<string, string> = {}): Promise<void> {
    this.puts += 1;
    if (this.failPut) throw new Error('REMOTE_DOWN');
    const dest = join(this.root, key);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(file, dest);
    await writeFile(`${dest}.meta.json`, JSON.stringify(meta));
  }

  async get(key: string, dest: string): Promise<void> {
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(join(this.root, key), dest);
  }

  async meta(key: string): Promise<Record<string, string>> {
    return JSON.parse(await readFile(join(this.root, `${key}.meta.json`), 'utf8')) as Record<
      string,
      string
    >;
  }

  async list(prefix: string): Promise<RemoteObject[]> {
    const out: RemoteObject[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const p = join(dir, e.name);
        if (e.isDirectory()) await walk(p);
        else if (!e.name.endsWith('.meta.json')) {
          const key = relative(this.root, p).split('\\').join('/');
          if (!key.startsWith(prefix)) continue;
          const s = await stat(p);
          out.push({ key, size: s.size, lastModified: s.mtime });
        }
      }
    };
    await walk(this.root);
    return out;
  }

  async delete(key: string): Promise<void> {
    await rm(join(this.root, key), { force: true });
    await rm(join(this.root, `${key}.meta.json`), { force: true });
  }
}

let override: RemoteStore | null | undefined;

/** Testlar uchun: soxta tashqi joy (`null` — sozlanmagan). `undefined` — `.env` ga qaytish. */
export function setRemoteStore(s: RemoteStore | null | undefined): void {
  override = s;
}

export function getRemoteStore(): RemoteStore | null {
  if (override !== undefined) return override;
  return backupConfig.s3 ? new S3RemoteStore(backupConfig.s3) : null;
}
