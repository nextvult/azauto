import type { Locale, Permission, Role, Segment } from '@azauto/shared';
import { create } from 'zustand';

export type AuthStatus = 'booting' | 'authenticated' | 'anonymous';

/**
 * `GET /auth/me` javobi (F.4.2, 0.6.11). `@azauto/shared`da bu javob uchun sxema yo'q,
 * shuning uchun tur shared'dagi enumlardan yig'iladi (backend `auth.service.ts → me()` bilan bir xil).
 */
export type AuthUser = {
  id: string;
  login: string;
  name: string;
  role: Role;
  segment: Segment;
  permissions: Permission[];
  locale: Locale;
  extension: string | null;
  phone: string | null;
};

type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  /** F.7.1: tez tekshirish uchun `Set`. */
  permissions: ReadonlySet<Permission>;
};

const EMPTY: ReadonlySet<Permission> = new Set<Permission>();

/**
 * Access token faqat shu modul o'zgaruvchisida (A.6, F.4.2): store state'ida ham, storage'da ham yo'q,
 * shunda devtools/persist orqali tasodifan chiqib ketmaydi.
 */
let accessToken: string | null = null;
/** Token qabul qilingan mahalliy vaqt (`Date.now()`): muddatni soat farqisiz baholash uchun (refresh.ts). */
let accessTokenReceivedAt = 0;

export const useAuthStore = create<AuthState>()(() => ({
  status: 'booting',
  user: null,
  permissions: EMPTY,
}));

export function getAccessToken(): string | null {
  return accessToken;
}

/** `getAccessToken()` qachon (mahalliy `Date.now()`) qabul qilingan. */
export function getAccessTokenReceivedAt(): number {
  return accessTokenReceivedAt;
}

/** Yangi token (login, refresh, parol almashtirish). `user` berilsa holat `authenticated`. */
export function setSession(s: { accessToken: string; user?: AuthUser }): void {
  accessToken = s.accessToken;
  accessTokenReceivedAt = Date.now();
  if (s.user) setUser(s.user);
}

export function setUser(user: AuthUser): void {
  useAuthStore.setState({
    status: 'authenticated',
    user,
    permissions: new Set<Permission>(user.permissions),
  });
}

export function clearSession(): void {
  accessToken = null;
  useAuthStore.setState({ status: 'anonymous', user: null, permissions: EMPTY });
}
