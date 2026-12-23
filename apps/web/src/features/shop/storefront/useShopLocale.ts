import type { Locale } from '@azauto/shared';
import { useTranslation } from 'react-i18next';

/** Do'kon tili (brauzer tili, `shopMain` belgilaydi): `uz` | `ru`. */
export function useShopLocale(): Locale {
  const { i18n } = useTranslation();
  return (i18n.resolvedLanguage ?? i18n.language) === 'ru' ? 'ru' : 'uz';
}
