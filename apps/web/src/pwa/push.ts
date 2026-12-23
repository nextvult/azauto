// Web Push (F.13.5, manba 5.4; backend 3.17.3). Mexanizm hozir tayyor, taklif `VITE_PUSH_ENABLED`
// bilan yoqiladi (F.16.8). Obuna `POST /push/subscriptions` (endpoint bo'yicha upsert), bekor qilish
// `DELETE /push/subscriptions { endpoint }`. VAPID ochiq kalit `GET /push/vapid-public-key`.
import type { PushSubscribeBody } from '@azauto/shared';
import { api } from '@/api/client';
import { storage } from '@/lib/storage';
import {
  isPushEnabled,
  notificationPermission,
  notificationsSupported,
  pushSupported,
} from './support';

/** F.13.5: «Keyin» → 3 kun so'ralmaydi. */
export const PUSH_ASK_PAUSE_MS = 3 * 24 * 60 * 60_000;
/** F.13.5: ilova ochilgandan ~4 soniya keyin taklif. */
export const PUSH_ASK_DELAY_MS = 4_000;

/** Joriy brauzer obunasi serverda ro'yxatdan o'tganmi (ekran bildirishnomasi takrorlanmasin, F.13.6). */
let pushActive = false;
let permissionRequest: Promise<NotificationPermission> | null = null;

export function isPushActive(): boolean {
  return pushActive;
}

/** VAPID kaliti (base64url) → `applicationServerKey`. */
export function urlBase64ToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * Taklif ko'rsatiladimi: bayroq yoqiq, brauzer qo'llaydi, ruxsat hali so'ralmagan (`default`;
 * `denied` bo'lsa so'ralmaydi) va oxirgi «Keyin» dan 3 kun o'tgan.
 */
export function shouldAskPush(now: number = Date.now()): boolean {
  if (!isPushEnabled() || !pushSupported()) return false;
  if (notificationPermission() !== 'default') return false;
  const askedAt = storage.get('pushAskedAt');
  return askedAt === null || now - askedAt >= PUSH_ASK_PAUSE_MS;
}

/** «Keyin» (yoki brauzer oynasi yopildi): vaqt belgisi shu brauzerda. */
export function deferPushAsk(now: number = Date.now()): void {
  storage.set('pushAskedAt', now);
}

/**
 * Ekran bildirishnomasi ruxsati (F.12.3: ovoz yoqilganda ham so'raladi). Bir vaqtda bitta so'rov;
 * `default` bo'lmasa so'ralmaydi.
 */
export function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return Promise.resolve('denied');
  if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
  permissionRequest ??= Notification.requestPermission().finally(() => {
    permissionRequest = null;
  });
  return permissionRequest;
}

/** SW ro'yxatdan o'tmagan bo'lsa (dev) `ready` hech qachon tugamaydi — osilib qolmaslik uchun. */
export const SW_READY_TIMEOUT_MS = 10_000;

async function readyRegistration(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('SW_NOT_READY')), SW_READY_TIMEOUT_MS);
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function toBody(sub: PushSubscription): Promise<PushSubscribeBody> {
  // Sxema (zod) faqat obunada kerak — boshlang'ich yuklanishga kirmaydi (F.16.9).
  const { pushSubscribeBody } = await import('@azauto/shared');
  const json = sub.toJSON();
  // Zod tekshiruvi: server sxemasi bilan bir xil (shared), buzuq obuna yuborilmaydi.
  return pushSubscribeBody.parse({
    type: 'WEBPUSH',
    endpoint: json.endpoint ?? sub.endpoint,
    keys: json.keys ? { p256dh: json.keys.p256dh, auth: json.keys.auth } : undefined,
  });
}

/** Brauzer obunasi (yo'q bo'lsa yaratiladi) va serverga yuborish. Ruxsat `granted` bo'lishi shart. */
export async function subscribePush(): Promise<void> {
  const reg = await readyRegistration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await api.get<{ publicKey: string | null }>('/push/vapid-public-key');
    // Serverda VAPID kaliti berilmagan bo'lsa Web Push o'chiq (tz/05 3.17.1): obuna bo'lmaydi.
    if (!publicKey) return;
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  await api.post('/push/subscriptions', { body: await toBody(sub) });
  pushActive = true;
}

/** Shu qurilmada push'ni o'chirish: serverdan va brauzerdan. */
export async function unsubscribePush(): Promise<void> {
  pushActive = false;
  if (!pushSupported()) return;
  const reg = await readyRegistration();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  try {
    await api.delete('/push/subscriptions', { body: { endpoint: sub.endpoint } });
  } finally {
    await sub.unsubscribe().catch(() => false);
  }
}

/**
 * «Yoqish» (F.13.5): ruxsat → obuna → server. `granted` bo'lmasa obuna yo'q; brauzer oynasi
 * javobsiz yopilsa (`default`) — «Keyin» kabi 3 kun so'ralmaydi.
 */
export async function enablePush(): Promise<NotificationPermission> {
  const permission = await requestNotificationPermission();
  if (permission === 'granted') await subscribePush();
  else if (permission === 'default') deferPushAsk();
  return permission;
}

/**
 * Kirgandan keyin (har sessiya): ruxsat avval berilgan bo'lsa obuna serverga qayta yuboriladi
 * (upsert; boshqa xodim shu brauzerda kirgan bo'lsa obuna unga o'tadi, 3.17.3). Xato jim.
 */
export async function syncPushSubscription(): Promise<void> {
  if (!isPushEnabled() || !pushSupported() || notificationPermission() !== 'granted') return;
  try {
    await subscribePush();
  } catch (err) {
    console.warn('[pwa] push obunasi yangilanmadi', err);
  }
}

/**
 * Sessiya tugadi (chiqish yoki majburiy chiqish): brauzer obunasi bekor qilinadi. Serverdagi qatorni
 * backend `session.revoked` da o'zi o'chiradi (3.17.4) — token allaqachon tozalangan, DELETE yuborilmaydi.
 */
export async function dropLocalPushSubscription(): Promise<void> {
  pushActive = false;
  if (!pushSupported()) return;
  try {
    const reg = await readyRegistration();
    const sub = await reg.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {
    // SW yo'q yoki brauzer rad etdi — muhim emas
  }
}

export function resetForTests(): void {
  pushActive = false;
  permissionRequest = null;
}
