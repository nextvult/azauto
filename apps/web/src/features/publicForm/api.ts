import { publicGet, publicPost } from '@/api/publicClient';
import { parsePublicForm, type PublicFormView } from './model';

// F.8.4: `/api/public/forms/:slug` — tokensiz, refresh'siz. `@/api/client` ATAYLAB import qilinmaydi:
// u auth qatlamini tortadi, ochiq forma esa alohida yengil bundle (F.14.1).
// Yo'l: apps/api/src/modules/leads/leads.routes.ts `publicFormsRouter` (1.11.3).

/** Javob shakli mos kelmasa — `null` (forma chizilmaydi, «topilmadi» kabi ko'rsatiladi). */
export async function getPublicForm(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicFormView | null> {
  return parsePublicForm(await publicGet<unknown>(`/forms/${slug}`, { signal }));
}

/** `200 { ok: true }`; xatolar `ApiError` (400 maydonlar, 404 `FORM_NOT_FOUND`, 429). */
export async function submitPublicForm(slug: string, body: Record<string, string>): Promise<void> {
  await publicPost<{ ok: true }>(`/forms/${slug}`, { body });
}
