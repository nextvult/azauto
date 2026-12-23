import type { FieldValues, UseFormSetError } from 'react-hook-form';
import { mapFieldErrors } from '@/api/errors';

/**
 * `VALIDATION_ERROR.details.fields` → `{ maydon: matn }` (F.4.6): React Hook Form'siz oddiy formalar
 * uchun `mapFieldErrors` ning o'zi ishlatiladi. Maydon xatosi bo'lmasa `null`.
 */
export function fieldErrorsOf(e: unknown): Record<string, string> | null {
  const out: Record<string, string> = {};
  const setError: UseFormSetError<FieldValues> = (name, error) => {
    out[name === 'root.server' ? '_' : name] = error.message ?? '';
  };
  return mapFieldErrors(e, setError) ? out : null;
}
