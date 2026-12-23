import type { ShopMe } from '@azauto/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { getShopToken, refreshShopToken, subscribeShopToken } from '@/api/shopClient';
import { storage } from '@/lib/storage';
import { uuid } from '@/lib/uuid';
import { fetchMe, logout as apiLogout } from './api';
import { errorKey } from './format';
import { shopfrontKeys } from './keys';

/** Kirish holati: token xotirada (8.3.8). */
export function useShopToken(): string | null {
  return useSyncExternalStore(subscribeShopToken, getShopToken, getShopToken);
}

/**
 * Ochilganda bir marta cookie orqali sessiyani tiklash (`POST /shop/auth/refresh`).
 * `true` — tekshiruv tugadi (kirgan yoki mehmon).
 */
export function useShopBoot(): boolean {
  const [ready, setReady] = useState(() => getShopToken() !== null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || ready) return;
    started.current = true;
    refreshShopToken()
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, [ready]);
  return ready;
}

export type ShopSession = {
  signedIn: boolean;
  me: ShopMe | undefined;
  wholesale: boolean;
  /** Katalog key'i uchun (narx kimga ko'rsatilmoqda). */
  viewer: string;
};

export function useShopSession(): ShopSession {
  const token = useShopToken();
  const me = useQuery({
    queryKey: shopfrontKeys.me,
    queryFn: ({ signal }) => fetchMe(signal),
    enabled: token !== null,
    staleTime: 60_000,
  });
  const data = token ? me.data : undefined;
  return {
    signedIn: token !== null,
    me: data,
    wholesale: data?.kind === 'WHOLESALE',
    viewer: token ? (data?.id ?? 'pending') : 'guest',
  };
}

/** Chiqish: shaxsiy kesh o'chiriladi, katalog mehmon narxiga qaytadi. */
export function useShopLogout(): () => Promise<void> {
  const qc = useQueryClient();
  return useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      qc.removeQueries({ queryKey: shopfrontKeys.account });
    }
  }, [qc]);
}

/** OTP limiti uchun qurilma belgisi (8.3.2): qurilmada bir marta yaratiladi. */
export function deviceId(): string {
  const saved = storage.get('shopDeviceId');
  if (saved) return saved;
  const id = uuid();
  storage.set('shopDeviceId', id);
  return id;
}

/** Xato matni: kod bo'yicha (`details` qiymatlari interpolyatsiya bilan), aks holda umumiy. */
export function useErrorText(): (e: unknown) => string {
  const { t } = useTranslation('shopfront');
  return useCallback(
    (e: unknown) => {
      const values: Record<string, string | number> = {};
      if (isApiError(e)) {
        if (e.details && typeof e.details === 'object') {
          for (const [k, v] of Object.entries(e.details as Record<string, unknown>)) {
            if (typeof v === 'string' || typeof v === 'number') values[k] = v;
          }
        }
        if (e.retryAfter !== undefined) values.minutes = Math.max(1, Math.ceil(e.retryAfter / 60));
      }
      return t(errorKey(e), { ...values, defaultValue: t('errors.UNKNOWN') });
    },
    [t],
  );
}

export const isAuthRequired = (e: unknown) =>
  isApiError(e) && e.status === 401 && e.code === 'SHOP_AUTH_REQUIRED';
