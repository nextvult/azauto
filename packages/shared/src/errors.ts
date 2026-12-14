/**
 * Xato kodlari (0.11, A.5.3). Matnni frontend tarjima qiladi (A.4.10);
 * `message` — faqat ishlab chiquvchi uchun qisqa izoh.
 */
export const ERROR_CODES = {
  AUTH_INVALID_CREDENTIALS: { status: 401, message: "Login yoki parol noto'g'ri" },
  AUTH_TOO_MANY_ATTEMPTS: { status: 429, message: "Juda ko'p urinish. Keyinroq qayta urining" },
  AUTH_TOKEN_INVALID: { status: 401, message: 'Token yaroqsiz' },
  AUTH_TOKEN_EXPIRED: { status: 401, message: "Token muddati o'tgan" },
  AUTH_SESSION_REVOKED: { status: 401, message: 'Sessiya yopilgan' },
  AUTH_SESSION_REPLACED: { status: 401, message: 'Bu login bilan boshqa qurilmadan kirildi' },
  AUTH_PASSWORDS_MISMATCH: { status: 400, message: 'Yangi parollar bir xil emas' },
  AUTH_CURRENT_PASSWORD_WRONG: { status: 400, message: "Hozirgi parol noto'g'ri" },
  USER_LOGIN_TAKEN: { status: 409, message: 'Bu login band' },
  USER_EXTENSION_TAKEN: { status: 409, message: 'Bu ichki raqam band' },
  USER_SELF_PROTECTION: { status: 409, message: "O'zingizga bu amalni qilib bo'lmaydi" },
  USER_LAST_ADMIN: { status: 409, message: 'Kamida bitta faol admin qolishi kerak' },
  USER_ROLE_NOT_ALLOWED: { status: 400, message: "Bu rol o'chiq segmentga tegishli" },
  SETTING_UNKNOWN: { status: 400, message: "Noma'lum sozlama" },
  CLIENT_OUTDATED: { status: 426, message: 'Ilova eskirgan, yangilang' },
  // 1-modul (1.20)
  STAGE_NOT_EMPTY: { status: 409, message: 'Bosqichda ochiq murojaat bor' },
  STAGE_INVALID: { status: 400, message: "Bosqich noto'g'ri" },
  DEAL_NOT_FOUND: { status: 404, message: 'Murojaat topilmadi' },
  DEAL_INVALID_STATUS: { status: 409, message: 'Murojaat holati bu amalga mos emas' },
  DEAL_ACTIVE_EXISTS: { status: 409, message: 'Mijozda faol murojaat bor' },
  DEAL_ALREADY_TAKEN: { status: 409, message: 'Murojaatni boshqa xodim oldi' },
  DEAL_WON_ONLY_FROM_ORDER: { status: 409, message: 'Sotildi faqat buyurtma orqali' },
  DEAL_LOST_REASON_INVALID: { status: 400, message: "Rad etish sababi noto'g'ri" },
  CLIENT_NOT_FOUND: { status: 404, message: 'Mijoz topilmadi' },
  CLIENT_EXISTS: { status: 409, message: 'Bu telefonli mijoz bor' },
  CLIENT_PHONE_INVALID: { status: 400, message: "Telefon raqami noto'g'ri" },
  CLIENT_PHONE_TAKEN: { status: 409, message: 'Raqam boshqa kartada' },
  CLIENT_OWNER_INVALID: { status: 400, message: "Mas'ul xodim noto'g'ri" },
  CLIENT_MERGE_INVALID: { status: 400, message: "Bu kartalarni birlashtirib bo'lmaydi" },
  CUSTOM_FIELD_INVALID: { status: 400, message: "Qo'shimcha maydon qiymati noto'g'ri" },
  FORM_NOT_FOUND: { status: 404, message: 'Forma topilmadi' },
  LEAD_SOURCE_NOT_FOUND: { status: 404, message: 'Lid manbasi topilmadi' },
  VALIDATION_ERROR: { status: 400, message: "Ma'lumot noto'g'ri" },
  PAYLOAD_TOO_LARGE: { status: 413, message: "So'rov juda katta" },
  FORBIDDEN: { status: 403, message: "Ruxsat yo'q" },
  NOT_FOUND: { status: 404, message: 'Topilmadi' },
  CONFLICT: { status: 409, message: "Yozuv boshqa xodim tomonidan o'zgartirildi" },
  RATE_LIMITED: { status: 429, message: "Juda ko'p so'rov" },
  INTERNAL: { status: 500, message: 'Ichki xato' },
} as const satisfies Record<string, { status: number; message: string }>;

export type ErrorCode = keyof typeof ERROR_CODES;

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}
