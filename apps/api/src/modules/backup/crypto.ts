import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt as scryptCb,
} from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

/**
 * Zaxira shifrlash formati (7.8.4): `"AZBK"` (4) + versiya `1` (1) + `salt` (16) + `iv` (12) +
 * shifrlangan oqim + GCM `authTag` (16). Kalit `scrypt(passphrase, salt, N=2^15, r=8, p=1)`.
 * Hammasi oqim bilan: katta fayl xotiraga yuklanmaydi.
 */

const MAGIC = Buffer.from('AZBK');
const VERSION = 1;
export const HEADER_LEN = 4 + 1 + 16 + 12;
const TAG_LEN = 16;

export class BackupCryptoError extends Error {
  constructor(readonly code: 'BAD_FORMAT' | 'BAD_PASSPHRASE') {
    super(code);
    this.name = 'BackupCryptoError';
  }
}

export interface BackupKey {
  salt: Buffer;
  key: Buffer;
}

export function deriveKey(passphrase: string, salt: Buffer = randomBytes(16)): Promise<BackupKey> {
  return new Promise((resolve, reject) => {
    scryptCb(
      passphrase,
      salt,
      32,
      { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve({ salt, key })),
    );
  });
}

/** Faylni shifrlash. Bir ishda bitta `salt` (kalit bir marta), har faylga yangi `iv`. */
export async function encryptFile(src: string, dst: string, k: BackupKey): Promise<void> {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k.key, iv);
  const out = createWriteStream(dst, { mode: 0o600 });
  out.write(Buffer.concat([MAGIC, Buffer.from([VERSION]), k.salt, iv]));
  await pipeline(createReadStream(src), cipher, out, { end: false });
  await new Promise<void>((resolve, reject) => {
    out.end(cipher.getAuthTag(), (err?: Error | null) => (err ? reject(err) : resolve()));
  });
}

async function readHeader(
  path: string,
): Promise<{ salt: Buffer; iv: Buffer; tag: Buffer; size: number }> {
  const { size } = await stat(path);
  if (size < HEADER_LEN + TAG_LEN) throw new BackupCryptoError('BAD_FORMAT');
  const fh = await open(path, 'r');
  try {
    const head = Buffer.alloc(HEADER_LEN);
    await fh.read(head, 0, HEADER_LEN, 0);
    const tag = Buffer.alloc(TAG_LEN);
    await fh.read(tag, 0, TAG_LEN, size - TAG_LEN);
    if (!head.subarray(0, 4).equals(MAGIC) || head[4] !== VERSION) {
      throw new BackupCryptoError('BAD_FORMAT');
    }
    return { salt: head.subarray(5, 21), iv: head.subarray(21, 33), tag, size };
  } finally {
    await fh.close();
  }
}

export async function isEncryptedFile(path: string): Promise<boolean> {
  try {
    await readHeader(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Shifrni ochish. Noto'g'ri parol yoki buzilgan fayl → `BAD_PASSPHRASE` (GCM teg mos emas) va
 * chiqish fayli o'chiriladi. `keys` — bir ishda bir xil `salt` uchun kalit keshi.
 */
export async function decryptFile(
  src: string,
  dst: string,
  passphrase: string,
  keys: Map<string, Buffer> = new Map(),
): Promise<void> {
  const h = await readHeader(src);
  const saltHex = h.salt.toString('hex');
  let key = keys.get(saltHex);
  if (!key) {
    key = (await deriveKey(passphrase, h.salt)).key;
    keys.set(saltHex, key);
  }
  const decipher = createDecipheriv('aes-256-gcm', key, h.iv);
  decipher.setAuthTag(h.tag);
  try {
    await pipeline(
      createReadStream(src, { start: HEADER_LEN, end: h.size - TAG_LEN - 1 }),
      decipher,
      createWriteStream(dst, { mode: 0o600 }),
    );
  } catch (err) {
    const { rm } = await import('node:fs/promises');
    await rm(dst, { force: true });
    if (err instanceof Error && /auth|unable to authenticate/i.test(err.message)) {
      throw new BackupCryptoError('BAD_PASSPHRASE');
    }
    throw err;
  }
}

/** Faylning SHA-256 (oqim bilan). */
export async function sha256File(path: string): Promise<string> {
  const h = createHash('sha256');
  await pipeline(
    createReadStream(path),
    new Transform({
      transform(chunk: Buffer, _e, cb) {
        h.update(chunk);
        cb();
      },
    }),
  );
  return h.digest('hex');
}
