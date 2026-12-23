// Brauzer imkoniyatlari (F.13.3, F.13.5). Hammasi chaqirilgan paytda o'qiladi (testda almashtiriladi).

/** F.16.8: Web Push taklifi faqat `VITE_PUSH_ENABLED=true` bo'lsa (backend 2/3/9-modullar yuboradi). */
export function isPushEnabled(): boolean {
  const v: unknown = import.meta.env.VITE_PUSH_ENABLED;
  return typeof v === 'string' && v.trim().toLowerCase() === 'true';
}

/** Ekran bildirishnomasi API'si bormi (`Notification`). */
export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/** `default | granted | denied`; API yo'q bo'lsa `denied` (hech narsa so'ralmaydi). */
export function notificationPermission(): NotificationPermission {
  return notificationsSupported() ? Notification.permission : 'denied';
}

/** F.13.5: Web Push faqat brauzer qo'llasa (`serviceWorker`, `PushManager`, `Notification`). */
export function pushSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    notificationsSupported()
  );
}

/** F.13.3: ilova sifatida ochilganmi (`display-mode: standalone` yoki iOS `navigator.standalone`). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iOS/iPadOS: `beforeinstallprompt` yo'q — o'rnatish faqat «Ulashish → Bosh ekranga» orqali. */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return true;
  // iPadOS 13+ o'zini Mac deb tanishtiradi.
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}
