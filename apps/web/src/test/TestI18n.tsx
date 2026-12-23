import type { Locale } from '@azauto/shared';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { initTestI18n } from '@/i18n';

/** i18n (uz, sinxron: hamma namespace oldindan yuklangan) — F.15.0.3. */
export function TestI18n(props: { children: ReactNode; lng?: Locale }) {
  const i18n = initTestI18n(props.lng);
  return <I18nextProvider i18n={i18n}>{props.children}</I18nextProvider>;
}
