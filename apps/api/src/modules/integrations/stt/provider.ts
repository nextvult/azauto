import { integrationsMode } from '../../../config/env.js';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { HttpError, httpRequest } from '../core/http.js';
import { config, loadSecrets, type IntegrationRow } from '../core/integrations.service.js';

/** Ovoz → matn interfeysi (9.11.1). */

export interface SttSegment {
  speaker: 1 | 2;
  startSec: number;
  endSec: number;
  text: string;
}
export interface SttInput {
  audio: Buffer;
  fileName: string;
  mime: string;
  durationSec: number;
  language: 'uz' | 'ru' | 'en';
  diarize: boolean;
}
export interface SttResult {
  text: string;
  segments: SttSegment[];
  billedSec: number;
}
export type SttErrorCode = 'STT_KEY_INVALID' | 'STT_NO_PERMISSION' | 'STT_BALANCE_EMPTY';

export interface SpeechToTextProvider {
  name: string;
  transcribe(input: SttInput): Promise<SttResult>;
  verify(): Promise<{ ok: boolean; code?: SttErrorCode }>;
}

/** Qayta urinilmaydigan xatolar (9.11.3). */
export const STT_FATAL = new Set<string>([
  'STT_KEY_INVALID',
  'STT_NO_PERMISSION',
  'STT_BALANCE_EMPTY',
]);

export class SttError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

const DEFAULT_BASE = 'https://back.aisha.group';
const POLL_MS = 3000;
const POLL_MAX = 100;

/**
 * Aisha STT (`Integration kind = STT_AISHA`, maxfiy `apiKey`). Yo'llar adapter ichida
 * (`config.baseUrl` bilan almashtiriladi): `POST /api/v1/stt/post/` (multipart: `audio`,
 * `language`, `has_diarization`) → `{ id }`, keyin `GET /api/v1/stt/get/{id}/` tayyor bo'lguncha.
 */
export class AishaSttProvider implements SpeechToTextProvider {
  name = 'aisha';
  constructor(private row: IntegrationRow) {}

  private async headers() {
    const key = (await loadSecrets(this.row)).apiKey;
    if (!key) throw new SttError('STT_KEY_INVALID');
    return { 'x-api-key': key };
  }
  private base() {
    return (config<{ baseUrl?: string }>(this.row).baseUrl ?? DEFAULT_BASE).replace(/\/$/, '');
  }
  private static check(status: number) {
    if (status === 401) throw new SttError('STT_KEY_INVALID');
    if (status === 403) throw new SttError('STT_NO_PERMISSION');
    if (status === 402) throw new SttError('STT_BALANCE_EMPTY');
    if (status >= 400) throw new SttError(`STT_HTTP_${status}`);
  }

  async verify() {
    try {
      const res = await httpRequest(
        { method: 'GET', url: `${this.base()}/api/v1/user/me/`, headers: await this.headers() },
        { provider: 'aisha', timeoutMs: 10_000 },
      );
      AishaSttProvider.check(res.status);
      return { ok: true };
    } catch (err) {
      if (err instanceof SttError && STT_FATAL.has(err.code))
        return { ok: false, code: err.code as SttErrorCode };
      throw err;
    }
  }

  async transcribe(input: SttInput): Promise<SttResult> {
    const form = new FormData();
    form.append(
      'audio',
      new Blob([new Uint8Array(input.audio)], { type: input.mime }),
      input.fileName,
    );
    form.append('language', input.language);
    form.append('has_diarization', input.diarize ? 'true' : 'false');
    const headers = await this.headers();
    const post = await httpRequest(
      { method: 'POST', url: `${this.base()}/api/v1/stt/post/`, headers, body: form },
      { provider: 'aisha', timeoutMs: 120_000, connectRetries: 2 },
    );
    AishaSttProvider.check(post.status);
    const { id } = post.json<{ id: string | number }>();
    for (let i = 0; i < POLL_MAX; i++) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const res = await httpRequest(
        { method: 'GET', url: `${this.base()}/api/v1/stt/get/${String(id)}/`, headers },
        { provider: 'aisha', timeoutMs: 15_000 },
      );
      AishaSttProvider.check(res.status);
      const b = res.json<{
        status?: string;
        transcript?: string;
        text?: string;
        segments?: Array<{ speaker?: number; start?: number; end?: number; text?: string }>;
        duration?: number;
      }>();
      const st = (b.status ?? '').toUpperCase();
      if (st === 'FAILED' || st === 'ERROR') throw new SttError('STT_FAILED');
      if (st && st !== 'SUCCESS' && st !== 'DONE' && st !== 'COMPLETED') continue;
      return {
        text: (b.transcript ?? b.text ?? '').trim(),
        segments: (b.segments ?? []).map((s) => ({
          speaker: s.speaker === 2 ? 2 : 1,
          startSec: s.start ?? 0,
          endSec: s.end ?? 0,
          text: s.text ?? '',
        })),
        billedSec: Math.ceil(b.duration ?? input.durationSec),
      };
    }
    throw new SttError('STT_TIMEOUT');
  }
}

/** Sinov rejimi: tarmoqqa chiqmaydi (9.2.7). Matn kirish hajmidan yasaladi. */
export class FakeSttProvider implements SpeechToTextProvider {
  name = 'sandbox';
  transcribe(input: SttInput): Promise<SttResult> {
    if (input.audio.length < 16) return Promise.resolve({ text: '', segments: [], billedSec: 0 });
    const sec = Math.max(1, input.durationSec);
    return Promise.resolve({
      text: 'Assalomu alaykum. Sinov matni.',
      segments: [
        { speaker: 1, startSec: 0, endSec: sec / 2, text: 'Assalomu alaykum.' },
        { speaker: 2, startSec: sec / 2, endSec: sec, text: 'Sinov matni.' },
      ],
      billedSec: sec,
    });
  }
  verify() {
    return Promise.resolve({ ok: true });
  }
}

let override: SpeechToTextProvider | null = null;
/** Testlar uchun. */
export function setSttProviderOverride(p: SpeechToTextProvider | null): void {
  override = p;
}

/** Joriy provayder: `off` → yo'q; `sandbox` → soxta; `live` → Aisha (ulangan bo'lsa). */
export async function getSttProvider(): Promise<{
  provider: SpeechToTextProvider;
  row: IntegrationRow | null;
} | null> {
  const mode = integrationsMode();
  if (mode === 'off') return null;
  const row = await prisma.integration.findFirst({
    where: { kind: 'STT_AISHA', deletedAt: null, status: { not: 'DISABLED' } },
    orderBy: { createdAt: 'asc' },
  });
  if (override) return { provider: override, row };
  if (mode === 'sandbox') return { provider: new FakeSttProvider(), row };
  if (!row) return null;
  return { provider: new AishaSttProvider(row), row };
}

export function sttErrorCode(err: unknown): string {
  if (err instanceof SttError) return err.code;
  if (err instanceof AppError) return err.code;
  if (err instanceof HttpError) return `STT_${err.kind}`;
  return 'STT_FAILED';
}
