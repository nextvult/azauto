import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RouterProvider } from 'react-router/dom';
import { authKeys } from '@/api/keys';
import { getQueryClient } from '@/api/queryClient';
import {
  useCustomFieldsQuery,
  useMeQuery,
  usePipelineStagesQuery,
  usePublicSettingsQuery,
} from '@/app/bootQueries';
import { FEATURE_WIRING } from '@/app/featureWiring';
import { useFeatureRealtime } from '@/app/realtimeFeatures';
import { getAppRouter, type AppRouter } from '@/app/router';
import { getCurrentSegment, useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { onSessionEnd } from '@/auth/session';
import { usePermission } from '@/auth/usePermission';
import { i18n, resolveInitialLocale } from '@/i18n';
import { handleAutosaveSessionEnd, setAutosaveUser } from '@/lib/autosave';
import { storage } from '@/lib/storage';
import { connectSocket, disconnectSocket, emitSegment } from '@/realtime/socket';
import { Spinner, Toaster } from '@/ui';

/**
 * F.4.4.4 + F.12.1 + F.16.13 tartibi: brauzerda saqlangan tanlov → `user.locale` →
 * `company.defaultLocale` → `uz`. F.4.4.4 `user.locale` ni birinchi aytadi, lekin F.12.1 va
 * F.16.13 aniq: brauzerdagi tanlov `user.locale` dan ustun, `user.locale` — faqat boshlang'ich
 * qiymat. Shuning uchun saqlangan tanlov bo'lsa unga tegilmaydi. Bu yerda til `storage` ga
 * YOZILMAYDI (`setLocale` emas) — bu xodimning tanlovi emas, standart.
 */
function useApplyInitialLocale(userLocale: string | undefined, companyDefault: string | undefined) {
  useEffect(() => {
    if (storage.get('locale')) return;
    const lng = resolveInitialLocale({
      userLocale: userLocale ?? null,
      companyDefault: companyDefault ?? null,
    });
    if (i18n.resolvedLanguage !== lng) {
      void i18n.changeLanguage(lng).then(() => {
        document.documentElement.lang = lng;
      });
    }
  }, [userLocale, companyDefault]);
}

/** Til standarti: `company.defaultLocale` faqat `settings.readPublic` ruxsatida olinadi. */
function LocaleBoot(props: { companyDefault?: string }): null {
  const userLocale = useAuthStore((s) => s.user?.locale);
  useApplyInitialLocale(userLocale, props.companyDefault);
  return null;
}

function PublicSettingsBoot(): ReactNode {
  const { data } = usePublicSettingsQuery();
  return <LocaleBoot companyDefault={data?.['company.defaultLocale']} />;
}

/**
 * F.4.4.3: kirgandan keyin parallel yengil so'rovlar (F.5.6), ruxsatga qarab.
 * `me` boot paytida olingan — keshga qo'yiladi, takror so'ralmaydi; kuzatuvchi esa turadi, shunda
 * `403` dan keyin `me` ni bekor qilish (F.5.1.1) haqiqatan qayta so'raydi.
 */
function BootQueries(): ReactNode {
  const canReadPublic = usePermission('settings.readPublic');
  const segment = useSegment();
  const queryClient = useQueryClient();
  // Kuzatuvchi ulanishidan OLDIN (bola effektlari ota effektidan oldin ishlaydi) — aks holda
  // boot'dan keyin `me` ikkinchi marta so'ralardi.
  useState(() => {
    const user = useAuthStore.getState().user;
    if (user && queryClient.getQueryData(authKeys.me) === undefined) {
      queryClient.setQueryData(authKeys.me, user);
    }
    return null;
  });
  useMeQuery();
  usePipelineStagesQuery(segment);
  useCustomFieldsQuery();
  return canReadPublic ? <PublicSettingsBoot /> : <LocaleBoot />;
}

/** Auth holatiga bog'liq yon ta'sirlar: socket (F.6.1) va boot so'rovlari. */
function SessionEffects(): ReactNode {
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status === 'anonymous') {
      disconnectSocket();
      return;
    }
    if (status !== 'authenticated') return;
    // Admin tanlagan segment handshake'da ham ketsin (F.16.3).
    const segment = getCurrentSegment();
    if (segment) emitSegment(segment);
    connectSocket();
    // F.14.3: effekt tozalanadi (StrictMode'da ham ulanish bitta qoladi).
    return () => disconnectSocket();
  }, [status]);

  return status === 'authenticated' ? <BootQueries /> : null;
}

/**
 * Feature hodisa → kesh qoidalari (`realtimeFeatures.ts`) va feature'lararo slotlar
 * (`featureWiring.tsx`): faqat kirgan sessiyada, sessiya tugaganda o'chadi. `SessionEffects` dan
 * alohida: test yordamchilari `SessionEffects` ni chizadi, feature testlari esa o'z handler/slotini
 * o'zi ro'yxatdan o'tkazadi (global nusxa aralashmasin).
 */
function FeatureRealtimeEffects(): null {
  useFeatureRealtime();
  useFeatureRealtime(FEATURE_WIRING);
  return null;
}

/** F.4.2: `booting` paytida marshrutlar render qilinmaydi — faqat yuklanish ko'rsatkichi. */
function AppRouterGate(props: { router?: AppRouter }): ReactNode {
  const status = useAuthStore((s) => s.status);
  const { t } = useTranslation('common');
  if (status === 'booting') {
    return (
      <div className="boot-screen">
        <Spinner label={t('loading')} />
      </div>
    );
  }
  return <RouterProvider router={props.router ?? getAppRouter()} />;
}

/**
 * Ildiz provayderlar (F.3): QueryClient, auth yon ta'sirlari, router, toast.
 * `children` berilsa router o'rniga shu chiziladi (masalan alohida kirish nuqtasi).
 */
export function AppProviders(props: { children?: ReactNode }): ReactNode {
  // F.11.4: sessiya tugaganda avtosaqlash navbati — logout'da tozalanadi, majburiy chiqishda
  // saqlanmagan o'zgarishlar sessionStorage'ga (parolsiz) yoziladi.
  useEffect(() => onSessionEnd(handleAutosaveSessionEnd), []);
  // T5: kiritilmay qolgan o'zgarishlar faqat o'z egasiga (shu tabda boshqa xodim kirsa — o'chadi).
  // Zustand obunasi sinxron: karta chizilishidan oldin ishlaydi.
  useEffect(() => {
    setAutosaveUser(useAuthStore.getState().user?.id ?? null);
    return useAuthStore.subscribe((s) => setAutosaveUser(s.user?.id ?? null));
  }, []);
  return (
    <QueryClientProvider client={getQueryClient()}>
      <SessionEffects />
      <FeatureRealtimeEffects />
      {props.children ?? <AppRouterGate />}
      <Toaster />
    </QueryClientProvider>
  );
}

/** Test uchun: `renderWithProviders` va ilova testlari ishlatadi. */
export { AppRouterGate, SessionEffects };
