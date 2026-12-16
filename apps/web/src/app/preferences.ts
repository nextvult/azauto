import type { Locale } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { setLocale as setI18nLocale } from '@/i18n';
import { storage, type Theme } from '@/lib/storage';

// F.16.13: tema, til, ovoz, menyu yig'ilishi — faqat shu brauzerda (manba 3.1, 3.3, 3.4).
// Serverga yozilmaydi. Hammasi `@/lib/storage` orqali (F.2.2).

const DEFAULT_THEME: Theme = 'light'; // standart yorug' (maket; qaror 2026-12-16, F.12.2 o'rniga)

type PrefsState = { theme: Theme; sound: boolean; menuCollapsed: boolean };

function readPrefs(): PrefsState {
  return {
    theme: storage.get('theme') ?? DEFAULT_THEME,
    sound: storage.get('sound') ?? false,
    menuCollapsed: storage.get('menuCollapsed') ?? false,
  };
}

const usePrefsStore = create<PrefsState>(() => readPrefs());

/** Haqiqatda chiziladigan tema (`system` → OS sozlamasi). */
export type ResolvedTheme = Exclude<Theme, 'system'>;
const DARK_QUERY = '(prefers-color-scheme: dark)';
const darkMedia = (): MediaQueryList | null =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(DARK_QUERY) : null;
function resolveTheme(theme: Theme): ResolvedTheme {
  if (theme !== 'system') return theme;
  return darkMedia()?.matches ? 'dark' : 'light';
}
/** OS temasi o'zgarishi (faqat `system` tanlanganda qo'llanadi). */
const useSystemDark = create<{ dark: boolean }>(() => ({ dark: !!darkMedia()?.matches }));
let mediaBound = false;
function bindSystemTheme(): void {
  const mq = darkMedia();
  if (mediaBound || !mq?.addEventListener) return;
  mediaBound = true;
  mq.addEventListener('change', (e) => {
    useSystemDark.setState({ dark: e.matches });
    if (usePrefsStore.getState().theme === 'system') applyTheme(e.matches ? 'dark' : 'light');
  });
}

/**
 * `<html data-theme>`: CSS o'zgaruvchilari shunga qarab almashadi (F.12.2).
 *
 * Almashtirishda bir kadrga `data-theme-switching` qo'yiladi: shu paytda `transition: none`
 * (`shell.css`). Aks holda rang `transition` li ~50 ta element yangi temaga ~120 ms kechikib
 * «oqib» o'tardi (jonli o'lchov) — butun ekran bir kadrda almashadi.
 */
function applyTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  if (root.dataset.theme === theme) return;
  root.dataset.themeSwitching = '';
  root.dataset.theme = theme;
  // Uslublar shu yerda (transition'siz) hisoblanib bo'lsin, keyin bayroq olinadi
  void document.body?.offsetHeight;
  requestAnimationFrame(() => {
    delete root.dataset.themeSwitching;
  });
}

/**
 * Ilova ishga tushganda bir marta. `index.html` dagi inline skript temani birinchi chizishdan
 * oldin qo'yadi (miltillashsiz); bu yerda store bilan moslashtiriladi.
 */
export function initPreferences(): void {
  bindSystemTheme();
  applyTheme(resolveTheme(usePrefsStore.getState().theme));
}

/**
 * `theme` — haqiqatda chizilayotgan tema (`light`/`dark`; `system` OS bo'yicha hal qilingan),
 * `preference` — xodim tanlovi (`light`/`dark`/`system`). `toggle` — ko'rinayotganining teskarisi
 * (aniq tanlov sifatida yoziladi).
 */
export function useTheme(): {
  theme: ResolvedTheme;
  preference: Theme;
  setTheme: (t: Theme) => void;
  toggle: () => void;
} {
  const preference = usePrefsStore((s) => s.theme);
  const systemDark = useSystemDark((s) => s.dark);
  const theme: ResolvedTheme =
    preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
  return {
    theme,
    preference,
    setTheme,
    toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
  };
}

function setTheme(theme: Theme): void {
  usePrefsStore.setState({ theme });
  storage.set('theme', theme);
  applyTheme(resolveTheme(theme));
}

/**
 * Interfeys tili (F.12.1). Almashtirish qayta yuklamasdan; `setLocale` tanlovni storage'ga yozadi —
 * brauzerdagi tanlov keyingi safar `user.locale` dan ustun turadi (F.16.13).
 */
export function useLocale(): { locale: Locale; setLocale: (l: Locale) => Promise<void> } {
  const { i18n } = useTranslation();
  const locale: Locale = i18n.resolvedLanguage === 'ru' ? 'ru' : 'uz';
  return { locale, setLocale: setI18nLocale };
}

/** Ovozli bildirishnoma (F.12.3). Ekran bildirishnomasi ruxsatini so'rash F6 da (F.13.5). */
export function useSound(): {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  toggle: () => void;
} {
  const enabled = usePrefsStore((s) => s.sound);
  return { enabled, setEnabled: setSound, toggle: () => setSound(!enabled) };
}

function setSound(sound: boolean): void {
  usePrefsStore.setState({ sound });
  storage.set('sound', sound);
}

/** Ovoz yoqilganmi — komponentdan tashqarida (realtime signali uchun). */
export function isSoundEnabled(): boolean {
  return usePrefsStore.getState().sound;
}

/** Menyu yig'ilgani (manba 3.1: tanlov eslab qolinadi). */
export function useMenuCollapsed(): {
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  toggle: () => void;
} {
  const collapsed = usePrefsStore((s) => s.menuCollapsed);
  return { collapsed, setCollapsed, toggle: () => setCollapsed(!collapsed) };
}

function setCollapsed(menuCollapsed: boolean): void {
  usePrefsStore.setState({ menuCollapsed });
  storage.set('menuCollapsed', menuCollapsed);
}

/** Test uchun: storage'dan qayta o'qiydi va temani qo'llaydi. */
export function resetPreferences(): void {
  usePrefsStore.setState(readPrefs());
  initPreferences();
}

/** `resetAppState` avtomatik chaqiradi (storage hali tozalanmagan bo'lishi mumkin — standartga qaytadi). */
export function resetForTests(): void {
  usePrefsStore.setState({ theme: DEFAULT_THEME, sound: false, menuCollapsed: false });
  initPreferences();
}
