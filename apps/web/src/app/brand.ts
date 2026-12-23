import { safeImageUrl } from '@/lib/safeUrl';

/**
 * Deploy logotipi (`VITE_APP_LOGO`, masalan `/brand/logo.png` — fayl `public/brand/` da). Brend
 * KODGA yozilmaydi: har mijoz o'z build'ida beradi. Manba tartibi (Sidebar, kirish sahifasi, ochiq
 * forma): sozlama `company.logoUrl` → shu qiymat → bosh harf / nom plitkasi.
 */
export function appLogoUrl(): string | null {
  return safeImageUrl(import.meta.env.VITE_APP_LOGO);
}

/** Birinchi yaroqli logotip manzili (sozlama ustun). */
export function resolveLogoUrl(settingsLogo: unknown): string | null {
  return safeImageUrl(settingsLogo) ?? appLogoUrl();
}
