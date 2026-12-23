/**
 * Tayyor javob o'zgaruvchilari (2.12.5): server tomonida to'ldiriladi (`POST /templates/:id/render`).
 * Nomlar `{nom}` ko'rinishida matnga yoziladi; ma'nosi (`quickReplies.variables.<nom>`) i18n'da.
 * Kompaniyaga xos emas: bular tizim o'zgaruvchilari; keyingi modullar yangisini qo'shishi mumkin
 * (`registerTemplateVariable`), shunda shu ro'yxatga qator qo'shiladi.
 */
export const QUICK_REPLY_VARIABLES = ['client', 'operator', 'mashina', 'buyurtma', 'qarz'] as const;
export type QuickReplyVariable = (typeof QUICK_REPLY_VARIABLES)[number];

/** Matndagi o'zgaruvchi yozuvi: `client` → `{client}`. */
export const variableToken = (name: string): string => `{${name}}`;
