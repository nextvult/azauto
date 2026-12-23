import { useEffect } from 'react';
import { useBlocker } from 'react-router';

/**
 * Saqlanmagan o'zgarish bilan sahifadan chiqishda ogohlantirish (F.11.1: sozlamalarda avtosaqlash
 * yo'q, «Saqlash» tugmasi bor — bosilmasa o'zgarish jim yo'qolmasin).
 * - ilova ichidagi o'tish (havola, «Orqaga», brauzer orqaga) — `useBlocker` + tasdiq;
 * - tabni yopish/yangilash — brauzerning o'z `beforeunload` oynasi.
 * Faqat yo'l (`pathname`) o'zgarsa so'raladi: shu sahifadagi `?query` o'zgarishi bloklanmaydi.
 * `message` — tarjima qilingan matn (chaqiruvchi feature namespace'idan).
 */
export function useUnsavedChangesGuard(when: boolean, message: string): void {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      when && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    // Tasdiq oynasi ataylab brauzerniki: navigatsiya javobni kutib turadi.
    if (window.confirm(message)) blocker.proceed();
    else blocker.reset();
  }, [blocker, message]);

  useEffect(() => {
    if (!when) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Eski brauzerlar uchun (matn baribir brauzerning o'zinikidir).
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);
}
