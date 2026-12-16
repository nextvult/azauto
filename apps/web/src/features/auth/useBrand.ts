import { usePublicSettingsQuery } from '@/app/bootQueries';
import { resolveLogoUrl } from '@/app/brand';

/**
 * Brend: kompaniya nomi va logotipi KODGA yozilmaydi. Nom — sozlama (`company.name`, tizimga kirgan
 * bo'lsa keshda), yo'q bo'lsa build vaqtidagi ilova nomi (`og:title`, `VITE_APP_NAME`). Logotip —
 * `company.logoUrl`, yo'q bo'lsa deploy logotipi (`VITE_APP_LOGO`), u ham yo'q bo'lsa nomning bosh harfi, nom ham yo'q bo'lsa `favicon.svg`.
 */
export function useBrand(): { name: string; logoUrl: string | null } {
  const settings = usePublicSettingsQuery().data;
  const fallback =
    typeof document === 'undefined'
      ? ''
      : (document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content ?? '');
  return {
    name: settings?.['company.name']?.trim() || fallback.trim(),
    logoUrl: resolveLogoUrl(settings?.['company.logoUrl']),
  };
}
