import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import type { ZodError } from 'zod';
import { i18n } from '@/i18n';

/**
 * Yagona xato turi (F.4.1). UI `message`ni emas, `code`ni tarjima qiladi (A.4.10).
 * `status = 0` — javob umuman kelmagan (`NETWORK`, `TIMEOUT`).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;
  /** `429` da `Retry-After` (soniya), F.4.7. */
  readonly retryAfter?: number;

  constructor(init: {
    status: number;
    code: string;
    message?: string;
    details?: unknown;
    requestId?: string | undefined;
    retryAfter?: number | undefined;
  }) {
    super(init.message ?? init.code);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    if (init.details !== undefined) this.details = init.details;
    if (init.requestId !== undefined) this.requestId = init.requestId;
    if (init.retryAfter !== undefined) this.retryAfter = init.retryAfter;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

/** Javob kelmagan xatolar: aloqa yo'q yoki server javob bermadi. */
export function isTransientError(e: unknown): boolean {
  return isApiError(e) && (e.code === 'NETWORK' || e.code === 'TIMEOUT' || e.status >= 500);
}

/** Forma darajasidagi Zod xatosini server bilan bir xil `VALIDATION_ERROR` ko'rinishiga keltiradi (F.4.6). */
export function validationErrorFromZod(error: ZodError): ApiError {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.map(String).join('.') : '_';
    (fields[key] ??= []).push(issue.message);
  }
  return new ApiError({ status: 400, code: 'VALIDATION_ERROR', details: { fields } });
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** `details` ichidagi oddiy qiymatlar matnga interpolyatsiya uchun (F.4.7: `clientId`, `ownerName`…). */
function interpolationValues(e: ApiError): Record<string, string | number | boolean> {
  const values: Record<string, string | number | boolean> = {};
  if (isRecord(e.details)) {
    for (const [k, v] of Object.entries(e.details)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') values[k] = v;
    }
  }
  if (e.retryAfter !== undefined) {
    values.retryAfter = e.retryAfter;
    // F.4.8: «15 daqiqadan keyin» — daqiqa `Retry-After`dan hisoblanadi.
    values.minutes = Math.max(1, Math.ceil(e.retryAfter / 60));
  }
  if (e.requestId) values.requestId = e.requestId;
  return values;
}

/** Matnga `requestId` qo'shiladi (agar tarjimaning o'zida bo'lmasa): qo'llab-quvvatlashga ko'rsatish uchun. */
function withRequestId(text: string, requestId: string | undefined): string {
  if (!requestId || text.includes(requestId)) return text;
  return `${text} ${i18n.t('errors:requestId', { requestId })}`;
}

/**
 * Xato kodidan foydalanuvchi matni (F.4.7): `errors:<KOD>`, topilmasa `errors:UNKNOWN` + `requestId`.
 * `500 INTERNAL` da ichki tafsilot ko'rsatilmaydi, faqat umumiy matn + `requestId` (A.5.3).
 */
export function errorMessage(e: unknown): string {
  if (!isApiError(e)) return i18n.t('errors:UNKNOWN');
  if (e.code === 'INTERNAL') {
    return withRequestId(i18n.t('errors:INTERNAL', { requestId: e.requestId ?? '' }), e.requestId);
  }
  const key = `errors:${e.code}`;
  if (i18n.exists(key)) return i18n.t(key, interpolationValues(e));
  return withRequestId(i18n.t('errors:UNKNOWN', { requestId: e.requestId ?? '' }), e.requestId);
}

/** Server/Zod maydon xabari: kod bo'lsa (`LOGIN_FORMAT`) tarjimasi, aks holda umumiy matn. */
function fieldMessage(raw: string | undefined): string {
  if (raw && /^[A-Z][A-Z0-9_]*$/.test(raw) && i18n.exists(`errors:${raw}`)) {
    return i18n.t(`errors:${raw}`);
  }
  return i18n.t('errors:VALIDATION_ERROR');
}

/**
 * 400 `VALIDATION_ERROR` `details.fields` ni forma maydonlariga joylaydi (F.4.6, hamma formada bir xil).
 * Maydon yo'li backenddagidek nuqtali (`items.0.value`) — React Hook Form ham shu shaklni tushunadi.
 * Tana ildizi xatosi (`_`, `body`) `root.server` ga tushadi. `true` — xato maydonlarga joylandi.
 */
export function mapFieldErrors<T extends FieldValues>(
  e: unknown,
  setError: UseFormSetError<T>,
): boolean {
  if (!isApiError(e) || e.code !== 'VALIDATION_ERROR' || !isRecord(e.details)) return false;
  const fields = e.details.fields;
  if (!isRecord(fields)) return false;
  let mapped = false;
  for (const [path, messages] of Object.entries(fields)) {
    const first = Array.isArray(messages) ? messages.find((m) => typeof m === 'string') : undefined;
    const message = fieldMessage(typeof first === 'string' ? first : undefined);
    if (path === '_' || path === 'body') {
      setError('root.server', { type: 'server', message });
    } else {
      setError(path as FieldPath<T>, { type: 'server', message });
    }
    mapped = true;
  }
  return mapped;
}
