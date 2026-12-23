import { useAuthStore, type AuthStatus, type AuthUser } from '@/auth/authStore';
import { logout } from '@/auth/session';

/** Komponentlar uchun auth holati (F.4.2). Token bu yerdan berilmaydi — faqat xotirada (A.6). */
export function useAuth(): {
  status: AuthStatus;
  user: AuthUser | null;
  logout: () => Promise<void>;
} {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  return { status, user, logout };
}
