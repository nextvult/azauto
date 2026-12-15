import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Banner } from '@/ui';

// F0 joy-sahifasi: haqiqiy forma (F.4.8) F1 da `features/auth/pages/LoginPage` bo'ladi.
// Hozir faqat sarlavha va majburiy chiqish sababi (F.4.5) — T6 ning ko'rinish qismi.

const REASONS = ['replaced', 'revoked'] as const;
type Reason = (typeof REASONS)[number];

function parseReason(v: string | null): Reason | null {
  return REASONS.find((r) => r === v) ?? null;
}

export default function LoginPlaceholderPage(): ReactNode {
  const { t } = useTranslation('auth');
  const [params] = useSearchParams();
  const reason = parseReason(params.get('reason'));
  return (
    <section aria-labelledby="login-title">
      <h1 id="login-title">{t('login.title')}</h1>
      {reason && (
        <Banner tone="warning" role="alert">
          {t(`reason.${reason}`)}
        </Banner>
      )}
    </section>
  );
}
