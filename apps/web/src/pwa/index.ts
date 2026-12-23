// PWA qatlami (F.13): service worker, yangi versiya, o'rnatish, Web Push, ekran bildirishnomasi.
// Qatlam darajasi `realtime` bilan teng (eslint/boundaries.js): `app` ni import qilmaydi — `app`
// dagi narsalar (`setReloadPage`, router) `initPwa()` ga argument bilan beriladi (inversiya).
import { useAuthStore } from '@/auth/authStore';
import { onSessionEnd } from '@/auth/session';
import { captureInstallPrompt } from './install';
import { dropLocalPushSubscription, syncPushSubscription } from './push';
import { applyUpdate, listenSwMessages, registerServiceWorker } from './update';

export type InitPwaOptions = {
  /** `@/app/layout/useBanners` dagi `setReloadPage`: «Yangilash» → `skipWaiting` + qayta yuklash. */
  setReloadPage: (fn: (() => void) | null) => void;
  /** Ilova ichida o'tish (bildirishnoma bosilganda, SW `NAVIGATE`). */
  navigate: (to: string) => void;
  /** Standart: faqat production yig'ilmada (dev serverda `sw.js` yo'q). */
  registerSw?: boolean;
};

/**
 * `main.tsx` dan bir marta, React chizilishidan OLDIN (`beforeinstallprompt` erta keladi).
 * Qaytgan funksiya hammasini o'chiradi (test/HMR).
 */
export function initPwa(o: InitPwaOptions): () => void {
  const offs: Array<() => void> = [];
  offs.push(captureInstallPrompt());
  offs.push(listenSwMessages(o.navigate));

  // F.13.4: «Yangilash» banneri va majburiy yangilash shu funksiya orqali qayta yuklaydi.
  o.setReloadPage(() => void applyUpdate());
  offs.push(() => o.setReloadPage(null));

  if (o.registerSw ?? import.meta.env.PROD) void registerServiceWorker();

  // F.13.5: kirgan zahoti (ruxsat avval berilgan bo'lsa) obuna serverga yuboriladi; chiqishda bekor.
  let lastStatus = useAuthStore.getState().status;
  if (lastStatus === 'authenticated') void syncPushSubscription();
  offs.push(
    useAuthStore.subscribe((s) => {
      if (s.status === lastStatus) return;
      lastStatus = s.status;
      if (s.status === 'authenticated') void syncPushSubscription();
    }),
  );
  offs.push(onSessionEnd(() => void dropLocalPushSubscription()));

  return () => {
    for (const off of offs.reverse()) off();
  };
}

export { useInstallPrompt, type InstallPrompt } from './install';
export {
  enablePush,
  isPushActive,
  requestNotificationPermission,
  shouldAskPush,
  deferPushAsk,
  subscribePush,
  unsubscribePush,
} from './push';
export { canShowDesktopNotification, isPageHidden, showDesktopNotification } from './notify';
export { reloadWithUpdate } from './update';
export { isPushEnabled, isStandalone, notificationPermission, pushSupported } from './support';
export { InstallSection } from './components/InstallSection';
export { SystemMenuSection } from './components/SystemMenuSection';
export { PushPrompt } from './components/PushPrompt';
