import { useEffect } from 'react';
import { useAuthStore } from '@/auth/authStore';

// Feature realtime handlerlarini ulash joyi (F.6.2). `realtime` qatlami `features` dan pastda
// (F.3.1), shuning uchun ulash shu yerda — `app` qatlamida, feature kodi faqat lazy `import()` bilan.
// Kirgandan keyin (`authenticated`) ro'yxatdan o'tkaziladi, sessiya tugaganda o'chiriladi
// (`providers.tsx` → `FeatureRealtimeEffects` → `useFeatureRealtime`). Core handlerlar (sessiya, ommaviy sozlamalar) esa
// `realtime/handlers/core.ts` da, socket bilan birga.

/** Feature handlerini yuklab ro'yxatdan o'tkazadi; qaytgan funksiya hammasini o'chiradi. */
export type FeatureRealtimeLoader = () => Promise<() => void>;

/**
 * Yangi feature — BITTA QATOR (feature'ning `realtime.ts` dagi `register…` funksiyasi):
 *   () => import('@/features/<nom>/realtime').then((m) => m.register<Nom>Realtime()),
 */
export const FEATURE_REALTIME: readonly FeatureRealtimeLoader[] = [
  () => import('@/features/settings/realtime').then((m) => m.registerSettingsRealtimeHandlers()),
  () => import('@/features/deals/unsorted/realtime').then((m) => m.registerUnsortedRealtime()),
  () => import('@/features/deals/realtime').then((m) => m.registerDealsRealtime()),
  // `client.assigned`: hamma handler faqat keshni bekor qiladi; yangi mas'ulga xabar — bildirishnoma
  // (`DEAL_ASSIGNED`) toasti, notifications/realtime.ts.
  () => import('@/features/clients/realtime').then((m) => m.registerClientsRealtime()),
  () => import('@/features/clients/card/realtime').then((m) => m.registerClientCardRealtime()),
  () => import('@/features/conversations/realtime').then((m) => m.registerConversationsRealtime()),
  () => import('@/features/conversations/chat/realtime').then((m) => m.registerChatRealtime()),
  () => import('@/features/tasks/realtime').then((m) => m.registerTasksRealtime()),
  () => import('@/features/notifications/realtime').then((m) => m.registerNotificationsRealtime()),
  () => import('@/features/leadSources/realtime').then((m) => m.registerLeadSourcesRealtime()),
  () => import('@/features/orders/realtime').then((m) => m.registerOrdersRealtime()),
  () => import('@/features/payments/realtime').then((m) => m.registerPaymentsRealtime()),
];

/**
 * Hammasini parallel yuklab ro'yxatdan o'tkazadi. Bitta feature chunk'i yuklanmasa qolganlari
 * ishlayveradi. To'xtatilgandan keyin kech kelgan yuklash darhol o'chiriladi (sessiya tugagan).
 */
export function startFeatureRealtime(
  loaders: readonly FeatureRealtimeLoader[] = FEATURE_REALTIME,
): () => void {
  let stopped = false;
  const offs: Array<() => void> = [];
  for (const load of loaders) {
    load().then(
      (off) => {
        if (stopped) off();
        else offs.push(off);
      },
      (err: unknown) => console.error('[realtime] feature handleri yuklanmadi', err),
    );
  }
  return () => {
    stopped = true;
    for (const off of offs.splice(0)) off();
  };
}

/** Kirgan sessiyada feature handlerlari ishlaydi; `anonymous` bo'lganda (chiqish) o'chiriladi. */
export function useFeatureRealtime(
  loaders: readonly FeatureRealtimeLoader[] = FEATURE_REALTIME,
): void {
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  useEffect(
    () => (authenticated ? startFeatureRealtime(loaders) : undefined),
    [authenticated, loaders],
  );
}
