/** Manba 4.11: «🔑 Parol yaratish» — tasodifiy 10 belgili parol. */
export const GENERATED_PASSWORD_LENGTH = 10;

// Adashtiradigan belgilar (0/O, 1/l/I) yo'q: parol xodimga og'zaki yoki yozib beriladi.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Kriptografik tasodifiy parol; modul bo'yicha siljish bo'lmasligi uchun rad etib tanlash. */
export function generatePassword(length = GENERATED_PASSWORD_LENGTH): string {
  const limit = 256 - (256 % ALPHABET.length);
  let out = '';
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte >= limit) continue;
      out += ALPHABET[byte % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}
