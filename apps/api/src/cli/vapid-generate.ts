/**
 * `pnpm vapid:generate` (3.17.1): Web Push uchun yangi VAPID kalitlar jufti. Natija `.env` ga
 * qo'yiladi. Har mijoz serveri o'z kalitiga ega; kalit almashsa eski obunalar ishlamay qoladi.
 * Muhit o'zgaruvchilarini o'qimaydi (kalit hali yo'q bo'lishi mumkin).
 */
import { generateVAPIDKeys } from 'web-push';

const keys = generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:admin@example.com');
