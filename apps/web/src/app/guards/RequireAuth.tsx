import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useHomePath } from '@/app/router';
import { useAuthStore } from '@/auth/authStore';
import { getLoginRedirect } from '@/auth/session';

// F.4.2: `booting` paytida marshrutlar umuman chizilmaydi (providers.tsx), shuning uchun bu yerda
// faqat ikki holat qoladi.

/** Kirmagan xodim `/login` ga (F.4.4.2). Qaytish manzili saqlanmaydi: kirgach doim bosh sahifa (F.4.8). */
export function RequireAuth({ children }: { children: ReactNode }): ReactNode {
  const status = useAuthStore((s) => s.status);
  // Sessiya server tomonidan yopilgan bo'lsa — sabab bilan (`?reason=revoked`), aks holda `/login`.
  if (status !== 'authenticated') return <Navigate to={getLoginRedirect()} replace />;
  return children;
}

/** F.4.8: allaqachon kirgan xodim `/login` ochsa — bosh sahifaga (rolga ochiq birinchi sahifa). */
export function RequireAnonymous({ children }: { children: ReactNode }): ReactNode {
  const status = useAuthStore((s) => s.status);
  if (status === 'authenticated') return <HomeRedirect />;
  return children;
}

/** `/` va kirgan xodim `/login` ochganda — o'ziga ochiq bosh sahifaga (`homePathFor`). */
export function HomeRedirect(): ReactNode {
  return <Navigate to={useHomePath()} replace />;
}
