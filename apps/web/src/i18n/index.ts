/**
 * i18n (F.12.1): `i18next` + `react-i18next`, tillar `uz` (standart va zaxira) va `ru`.
 * Namespace'lar `src/i18n/{uz,ru}/<ns>.json` fayllaridan avtomatik topiladi va lazy yuklanadi:
 * yangi namespace uchun fayl qo'shish kifoya. Kalit shakli: `ns:kalit.yo'l` (`t('errors:NETWORK')`).
 * Tanlov shu brauzerda saqlanadi (F.16.13) va `user.locale`dan ustun.
 */
import type { Locale } from '@azauto/shared';
import i18next, { type BackendModule, type ReadCallback } from 'i18next';
import { initReactI18next } from 'react-i18next';

export const DEFAULT_LOCALE: Locale = 'uz';
/**
 * `@azauto/shared`dagi `LOCALES` bilan bir xil. Ish vaqtida shared'dan import qilinmaydi: barrel
 * butun Zod sxemalarini tortadi, ochiq forma esa yengil bundle bo'lishi kerak (F.14.1). Tur
 * `Locale` shared'dan, shuning uchun ro'yxat o'zgarsa kompilyator xato beradi (pastdagi tekshiruv).
 */
const LOCALES = ['uz', 'ru'] as const satisfies readonly Locale[];
type _AllLocalesListed = Locale extends (typeof LOCALES)[number] ? true : never;
const _allLocalesListed: _AllLocalesListed = true;
void _allLocalesListed;
/** Ilova ochilganda darhol kerak bo'ladigan namespace'lar. */
export const PRELOAD_NAMESPACES = ['common', 'errors'] as const;

type JsonModule = { default: Record<string, unknown> };
const loaders = import.meta.glob<JsonModule>('./{uz,ru}/*.json');

function parsePath(path: string): { lng: string; ns: string } | null {
  const m = /^\.\/(uz|ru)\/([\w-]+)\.json$/.exec(path);
  return m ? { lng: m[1]!, ns: m[2]! } : null;
}

/** Topilgan hamma namespace nomlari (uz fayllari bo'yicha). */
export const NAMESPACES: readonly string[] = Object.keys(loaders)
  .map(parsePath)
  .filter((p): p is { lng: string; ns: string } => p?.lng === DEFAULT_LOCALE)
  .map((p) => p.ns)
  .sort();

const globBackend: BackendModule = {
  type: 'backend',
  callbackApi: true,
  init() {},
  read(language: string, namespace: string, callback: ReadCallback) {
    const load = loaders[`./${language}/${namespace}.json`];
    if (!load) {
      callback(null, {});
      return;
    }
    load().then(
      (m) => callback(null, m.default),
      (err: unknown) => callback(err instanceof Error ? err : new Error(String(err)), null),
    );
  },
};

export const i18n = i18next.createInstance();

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

/**
 * Tanlangan tilning brauzerdagi nusxasi. `@/lib/storage` o'rniga ataylab shu yerda: u `zod` va
 * `@azauto/shared`ni tortadi, `@/i18n` esa (`api/errors.ts` orqali) ochiq formaning yengil bundle'iga
 * ham kiradi (F.14.1). Kalit va shakl `storage` dagi bilan bir xil (`azauto.locale`, JSON); tenglikni
 * `src/i18n/index.test.ts` tekshiradi. Xotira yo'q/taqiqlangan bo'lsa jim ishlaydi.
 */
const LOCALE_KEY = 'azauto.locale';

function readStoredLocale(): Locale | null {
  try {
    // eslint-disable-next-line no-restricted-properties -- yuqoridagi izoh
    const raw = window.localStorage.getItem(LOCALE_KEY);
    const value: unknown = raw === null ? null : JSON.parse(raw);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

function writeStoredLocale(lng: Locale): void {
  try {
    // eslint-disable-next-line no-restricted-properties -- yuqoridagi izoh
    window.localStorage.setItem(LOCALE_KEY, JSON.stringify(lng));
  } catch {
    // Kvota tugagan yoki xotira taqiqlangan — til saqlanmaydi, ilova ishlashda davom etadi.
  }
}

/** Boshlang'ich til (F.4.4.4): brauzerdagi tanlov → `user.locale` → `company.defaultLocale` → `uz`. */
export function resolveInitialLocale(opts?: {
  userLocale?: string | null;
  companyDefault?: string | null;
}): Locale {
  const stored = readStoredLocale();
  if (stored) return stored;
  if (isLocale(opts?.userLocale)) return opts.userLocale;
  if (isLocale(opts?.companyDefault)) return opts.companyDefault;
  return DEFAULT_LOCALE;
}

/**
 * Yetishmagan kalit haqida ogohlantirish — faqat namespace allaqachon yuklangan bo'lsa. Lazy
 * namespace hali kelmagan paytdagi birinchi chizishlar (kalit JSON'da bor) shovqin bermasin:
 * bunday holatda xom kalit ko'rinmasligi uchun sahifa namespace'ini oldindan yuklaydi
 * (`page(…, { namespaces })`, `loadNamespaces`).
 */
export function reportMissingKey(
  lngs: readonly string[],
  ns: string,
  key: string,
  instance: Pick<typeof i18next, 'hasLoadedNamespace'> = i18n,
): boolean {
  if (!instance.hasLoadedNamespace(ns)) return false;
  console.warn(`[i18n] kalit yo'q: ${ns}:${key} (${lngs.join(',')})`);
  return true;
}

function baseOptions(lng: Locale) {
  return {
    lng,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: [...LOCALES],
    ns: [...PRELOAD_NAMESPACES],
    defaultNS: 'common',
    fallbackNS: false as const,
    interpolation: { escapeValue: false }, // React o'zi ekranlaydi
    returnNull: false,
    // Development'da yetishmagan kalit konsolda ko'rinadi (F.12.1).
    saveMissing: import.meta.env.DEV,
    missingKeyHandler: (lngs: readonly string[], ns: string, key: string) => {
      if (import.meta.env.DEV && import.meta.env.MODE !== 'test') reportMissingKey(lngs, ns, key);
    },
    react: { useSuspense: false },
  };
}

let initPromise: Promise<typeof i18next> | null = null;

/** Ilova uchun: namespace'lar lazy (`import()`), `common` va `errors` oldindan. */
export function initI18n(opts?: { lng?: Locale }): Promise<typeof i18next> {
  if (initPromise) return initPromise;
  const lng = opts?.lng ?? resolveInitialLocale();
  initPromise = i18n
    .use(globBackend)
    .use(initReactI18next)
    .init({ ...baseOptions(lng), partialBundledLanguages: true })
    .then(() => {
      document.documentElement.lang = lng;
      return i18n;
    });
  return initPromise;
}

/**
 * Test uchun: hamma resurs sinxron (eager) yuklanadi, til `uz` (F.15.0.3).
 * `@/test` dagi `TestI18n` shuni chaqiradi.
 */
const eager = import.meta.glob<JsonModule>('./{uz,ru}/*.json', { eager: true });
export function initTestI18n(lng: Locale = DEFAULT_LOCALE): typeof i18next {
  if (!i18n.isInitialized) {
    const resources: Record<string, Record<string, Record<string, unknown>>> = {};
    for (const [path, mod] of Object.entries(eager)) {
      const p = parsePath(path);
      if (!p) continue;
      (resources[p.lng] ??= {})[p.ns] = mod.default;
    }
    void i18n.use(initReactI18next).init({
      ...baseOptions(lng),
      ns: [...NAMESPACES],
      resources,
      initAsync: false,
      saveMissing: false,
    });
  } else if (i18n.language !== lng) {
    void i18n.changeLanguage(lng);
  }
  return i18n;
}

/** Til almashtirish: qayta yuklamasdan (F.12.1) va brauzerda eslab qolinadi. */
export async function setLocale(lng: Locale): Promise<void> {
  writeStoredLocale(lng);
  await i18n.changeLanguage(lng);
  document.documentElement.lang = lng;
}

/** Feature o'z namespace'ini oldindan yuklashi uchun (masalan lazy sahifa ochilganda). */
export function loadNamespaces(ns: string | readonly string[]): Promise<void> {
  return i18n.loadNamespaces(typeof ns === 'string' ? ns : [...ns]);
}
