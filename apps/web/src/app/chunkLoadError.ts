/**
 * Sahifa kodi (chunk) yuklanmadi: aloqa uzilgan yoki yangi versiya qo'yilib eski chunk o'chgan.
 * Qayta urinish — sahifani qayta yuklash (brauzer muvaffaqiyatsiz modulni qayta so'ramasligi mumkin).
 */
export class ChunkLoadError extends Error {
  constructor(cause: unknown) {
    super('Sahifa kodi yuklanmadi', { cause });
    this.name = 'ChunkLoadError';
  }
}
