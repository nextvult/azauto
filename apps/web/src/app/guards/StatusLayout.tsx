import type { ReactNode } from 'react';
import { AuthLayout } from '@/app/layout/AuthLayout';
import { Shell } from '@/app/layout/Shell';
import { useAuthStore } from '@/auth/authStore';

/** Ruxsat talab qilmaydigan sahifa (`*`, F.8.1): kirgan xodimga Shell ichida, kirmaganga AuthLayout. */
export function StatusLayout(): ReactNode {
  const status = useAuthStore((s) => s.status);
  return status === 'authenticated' ? <Shell /> : <AuthLayout />;
}
