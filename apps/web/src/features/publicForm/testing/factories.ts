import { http, HttpResponse } from 'msw';
import { parsePublicForm, type PublicFormView } from '../model';

// `@/test` ni bu yerdan import qilib bo'lmaydi (boundaries: testing/ — ishlab chiqish kodi sanaladi).
export const PUBLIC_FORMS = '/api/public/forms';
export const SLUG = 'abcde12345';

/** `GET /api/public/forms/:slug` javobi (leads.service `getPublicForm` shakli). */
export function makePublicForm(over: Partial<PublicFormView> = {}): PublicFormView {
  const form = parsePublicForm({
    title: 'Ariza qoldiring',
    description: "Operatorimiz tez orada siz bilan bog'lanadi.",
    buttonText: 'Yuborish',
    fields: [
      { key: 'name', label: 'Ism', type: 'TEXT', required: true },
      { key: 'phone', label: 'Telefon', type: 'PHONE', required: true },
      { key: 'note', label: 'Izoh', type: 'TEXTAREA', required: false },
    ],
    logoUrl: null,
    companyName: 'Test kompaniya',
    ...over,
  });
  if (!form) throw new Error('makePublicForm: shakl noto‘g‘ri');
  return form;
}

export type Submitted = { body: Record<string, unknown>; authorization: string | null };

/** GET + POST handlerlari; `submitted` — kelgan tanalar va `Authorization` sarlavhasi. */
export function publicFormHandlers(
  form: PublicFormView = makePublicForm(),
  reply: () => Response = () => HttpResponse.json({ ok: true }),
) {
  const submitted: Submitted[] = [];
  const handlers = [
    http.get(`${PUBLIC_FORMS}/${SLUG}`, () => HttpResponse.json(form)),
    http.post(`${PUBLIC_FORMS}/${SLUG}`, async ({ request }) => {
      submitted.push({
        body: (await request.json()) as Record<string, unknown>,
        authorization: request.headers.get('Authorization'),
      });
      return reply();
    }),
  ];
  return { handlers, submitted };
}
