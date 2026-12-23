import { errorMessage, isApiError } from '@/api/errors';
import { i18n } from '@/i18n';

// Avtosaqlash xatosi (4xx) → forma maydoni (F.4.6, F.5.5 jadvali): matn maydon yonida ko'rinadi.

export type FieldErrorInfo = {
  message: string;
  /** `CLIENT_PHONE_TAKEN`: raqam turgan karta (havola, F.5.5). */
  clientId?: string;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Backend yo'li (`customFields.<id>`, `wholesaleProfile.<nom>`, `phones.0`) → forma kaliti. */
export function formKeyOfPath(path: string): string {
  const [head, rest] = [path.split('.')[0] ?? path, path.split('.').slice(1).join('.')];
  if (head === 'customFields' && rest) return `cf.${rest.split('.')[0]}`;
  if (head === 'wholesaleProfile' && rest) return `wp.${rest.split('.')[0]}`;
  return head;
}

function validationMessage(raw: unknown): string {
  if (typeof raw === 'string' && /^[A-Z][A-Z0-9_]*$/.test(raw) && i18n.exists(`errors:${raw}`)) {
    return i18n.t(`errors:${raw}`);
  }
  return i18n.t('errors:VALIDATION_ERROR');
}

export function serverFieldErrors(err: unknown): Record<string, FieldErrorInfo> {
  if (!isApiError(err)) return {};
  const details = isRecord(err.details) ? err.details : {};
  switch (err.code) {
    case 'VALIDATION_ERROR': {
      const fields = isRecord(details.fields) ? details.fields : {};
      const out: Record<string, FieldErrorInfo> = {};
      for (const [path, messages] of Object.entries(fields)) {
        const first = Array.isArray(messages) ? (messages[0] as unknown) : undefined;
        out[formKeyOfPath(path)] ??= { message: validationMessage(first) };
      }
      return out;
    }
    case 'CUSTOM_FIELD_INVALID':
      return typeof details.fieldId === 'string'
        ? { [`cf.${details.fieldId}`]: { message: errorMessage(err) } }
        : {};
    case 'CLIENT_PHONE_INVALID':
      return { phones: { message: errorMessage(err) } };
    case 'CLIENT_PHONE_TAKEN':
      return {
        phones: {
          message: errorMessage(err),
          ...(typeof details.clientId === 'string' ? { clientId: details.clientId } : {}),
        },
      };
    default:
      return {};
  }
}
