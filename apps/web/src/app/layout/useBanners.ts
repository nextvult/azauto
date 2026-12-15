// Aloqa va versiya banner'larining HOLATI (F.10). Ko'rinish alohida: `Banners.tsx` (F.1.2).
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { useNetworkStage, useServerUnreachable } from '@/api/networkActivity';
import { useVersionState, versionStore } from '@/api/version';
import { onSessionEnd } from '@/auth/session';
import { flushAllAutosaves, handleAutosaveSessionEnd } from '@/lib/autosave';
import { useOnline } from '@/lib/useOnline';
import { useSocketLongDisconnected } from '@/realtime/socket';

export type BannerKind =
  'updateRequired' | 'offline' | 'serverUnreachable' | 'timeout' | 'slow' | 'updateAvailable';

export type BannerItem = {
  kind: BannerKind;
  tone: 'info' | 'warning' | 'danger';
  role: 'status' | 'alert';
  /** i18n kaliti (`banners:…`). */
  message: string;
  /** «Sekin aloqa (2)» pastda chiqadi (F.10), qolganlari tepada. */
  placement: 'top' | 'bottom';
  /** `label` — i18n kaliti. */
  action?: { label: string; onClick: () => void };
  /** Bo'lmasa banner yopilmaydi. */
  onClose?: () => void;
};

const defaultReload = (): void => window.location.reload();
let reloadImpl: () => void = defaultReload;

/** Sahifani qayta yuklash (testda almashtiriladi). */
export function reloadPage(): void {
  reloadImpl();
}

export function setReloadPage(fn: (() => void) | null): void {
  reloadImpl = fn ?? defaultReload;
}

/** «Yangilash» (F.13.4): avval yuborilmagan o'zgarishlar, keyin qayta yuklash. */
async function updateApp(): Promise<void> {
  await flushAllAutosaves();
  // TODO(F6): service worker `waiting` bo'lsa avval `skipWaiting` (PWA qatlami, F.13.2).
  reloadPage();
}

/** Sekin aloqa (1): 0,3 s dan uzoq so'rov — yupqa chiziq / aylanuvchi belgi (F.10). */
export function useSlowProgress(): boolean {
  const stage = useNetworkStage();
  return stage === 'slow1' || stage === 'slow2';
}

/** Ro'yxat F.10 ustuvorligi tartibida: yangilash kerak → offline → server → javob yo'q → sekin → yangi versiya. */
export function useBanners(): BannerItem[] {
  const queryClient = useQueryClient();
  const online = useOnline();
  const serverUnreachable = useServerUnreachable();
  const socketDown = useSocketLongDisconnected();
  const stage = useNetworkStage();
  const version = useVersionState();

  // Offline'dan qaytganda faol query'lar qayta olinadi (F.10 «Offline» qatori).
  const wasOffline = useRef(!online);
  useEffect(() => {
    if (online && wasOffline.current) void queryClient.invalidateQueries();
    wasOffline.current = !online;
  }, [online, queryClient]);

  // F.11.4 / F.4.5: sessiya tugaganda avtosaqlash navbati (lib qatlami `auth` ni bilmaydi — shu yerda ulanadi).
  useEffect(() => onSessionEnd(handleAutosaveSessionEnd), []);

  return useMemo(() => {
    const items: BannerItem[] = [];
    if (version === 'required') {
      items.push({
        kind: 'updateRequired',
        tone: 'danger',
        role: 'alert',
        message: 'banners:updateRequired',
        placement: 'top',
        // Mutatsiyalar baribir bloklangan (426): navbatni yubormay, darhol qayta yuklaymiz.
        action: { label: 'banners:update', onClick: reloadPage },
      });
    }
    if (!online) {
      items.push({
        kind: 'offline',
        tone: 'warning',
        role: 'alert',
        message: 'banners:offline',
        placement: 'top',
      });
    }
    if (serverUnreachable || socketDown) {
      items.push({
        kind: 'serverUnreachable',
        tone: 'warning',
        role: 'alert',
        message: 'banners:serverUnreachable',
        placement: 'top',
      });
    }
    if (stage === 'timeout') {
      items.push({
        kind: 'timeout',
        tone: 'danger',
        role: 'alert',
        message: 'banners:timeout',
        placement: 'top',
        action: {
          label: 'banners:retry',
          onClick: () => {
            // Xato bergan query'lar va F.11 navbatidagi saqlashlar (mutatsiyalar qayta yuborilmaydi, F.5.1).
            void queryClient.refetchQueries({ predicate: (q) => q.state.status === 'error' });
            void flushAllAutosaves();
          },
        },
      });
    }
    if (stage === 'slow2') {
      items.push({
        kind: 'slow',
        tone: 'info',
        role: 'status',
        message: 'banners:slow',
        placement: 'bottom',
      });
    }
    if (version === 'available') {
      items.push({
        kind: 'updateAvailable',
        tone: 'info',
        role: 'status',
        message: 'banners:updateAvailable',
        placement: 'top',
        action: { label: 'banners:update', onClick: () => void updateApp() },
        onClose: () => versionStore.dismiss(),
      });
    }
    return items;
  }, [version, online, serverUnreachable, socketDown, stage, queryClient]);
}
