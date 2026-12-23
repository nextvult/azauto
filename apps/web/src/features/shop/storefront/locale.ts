import type { Locale } from '@azauto/shared';

/** Do'kon tili — brauzer tili (uz/ru), tanlov saqlanmaydi. */
export function detectShopLocale(languages: readonly string[]): Locale {
  for (const lang of languages) {
    const l = lang.toLowerCase();
    if (l.startsWith('ru')) return 'ru';
    if (l.startsWith('uz')) return 'uz';
  }
  return 'uz';
}
