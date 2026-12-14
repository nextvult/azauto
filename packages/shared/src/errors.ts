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
