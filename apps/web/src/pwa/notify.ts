// Ekran bildirishnomasi (F.13.6, manba 3.4): sahifa orqa fonda bo'lsa socket hodisasi uchun.
// Web Push'dan alohida (u SW'da, F.13.5). Qaysi hodisada chiqishini feature hal qiladi.
import { notificationPermission } from './support';

export type DesktopNotice = {
  title: string;
  body?: string;
  /** Bir xil `tag` — eski bildirishnoma yangisi bilan almashadi (bir nechta tab bo'lsa ham bitta). */
  tag?: string;
  /** Ichki yo'l: SW orqali ko'rsatilganda bosilsa shu yerga o'tiladi. */
  url?: string;
  onClick?: () => void;
};

/** Sahifa orqa fondami (`document.hidden`). */
export function isPageHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

export function canShowDesktopNotification(): boolean {
  return notificationPermission() === 'granted';
}

/**
 * `new Notification(...)`; bosilsa oyna fokuslanadi va `onClick`. Android Chrome konstruktorni
 * taqiqlaydi (`TypeError`) — u holda SW `showNotification` (bosilganda SW `NAVIGATE` yuboradi).
 * Ruxsat bo'lmasa `false`.
 */
export function showDesktopNotification(n: DesktopNotice): boolean {
  if (!canShowDesktopNotification()) return false;
  const options = { body: n.body ?? '', ...(n.tag ? { tag: n.tag } : {}) };
  try {
    const shown = new Notification(n.title, options);
    shown.onclick = () => {
      window.focus();
      shown.close();
      n.onClick?.();
    };
    return true;
  } catch {
    const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    if (!sw) return false;
    void sw.ready
      .then((reg) => reg.showNotification(n.title, { ...options, data: { url: n.url ?? '/' } }))
      .catch(() => undefined);
    return true;
  }
}
