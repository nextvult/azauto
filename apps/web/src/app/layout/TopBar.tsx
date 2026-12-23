import {
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  Suspense,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useMatches, useNavigate } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { NotificationsSlot, SystemStatusSlot } from '@/app/layout/featureSlots';
import { SearchResults } from '@/app/layout/globalSearch';
import { ShellIcon } from '@/app/layout/icons';
import { registerTopBarPageSlot, TOPBAR_PAGE_SLOT_ID } from '@/app/layout/topBarSlot';
import { type SearchOption, useGlobalSearch } from '@/app/layout/useGlobalSearch';
import { AttendanceControl, OrderButton } from '@/app/layout/TopBarActions';
import { UserMenu } from '@/app/layout/UserMenu';
import { pageCrumbsOf, type RouteHandle, topbarHeadingOf, useNavItems } from '@/app/router';
import { useMenuCollapsed } from '@/app/preferences';
import { useDocumentMeta, useStatusTitle } from '@/app/useDocumentMeta';
import { useHotkey } from '@/lib/hotkeys';
import { useIsMobile, useIsNarrow } from '@/lib/useIsMobile';
import { Button, Input } from '@/ui';

// Maket ≤1100 px: qidiruv maydoni yashirinadi, o'rnida ikonka tugmasi (`useIsNarrow`, `@/lib/useIsMobile`).

// Yuqori panel (manba 3.2, F.12.6; maket `.panel`): chapda sahifa nomi (ichki sahifada ostida yo'l), keyin global
// qidiruv (Ctrl+K), modul slotlari, bildirishnoma va xodim menyusi. Savdo turi, til va tema — xodim
// menyusida (maketdagidek).

/** Qidiruv maydonidagi tugma belgisi (`useHotkey('mod+k')` bilan bir xil: macOS'da Cmd). */
const SEARCH_KBD = /Mac|iPhone|iPad/.test(
  typeof navigator === 'undefined' ? '' : navigator.platform || navigator.userAgent,
)
  ? '⌘ K'
  : 'Ctrl K';

/**
 * Keyingi modullar to'ldiradigan joylar (manba 3.2 tartibida, qidiruvdan keyin). Modul ulanganda
 * shu jadvalga `app/featureWiring.tsx` dagi lazy komponent yoziladi. `null` — joy bo'sh.
 */
export type TopBarSlotName = 'order' | 'attendance' | 'systemStatus' | 'notifications';
const SLOTS: Record<TopBarSlotName, ComponentType | null> = {
  order: OrderButton, // «+ Buyurtma» → `/orders/new` (maket)
  attendance: AttendanceControl, // davomat bloki (API yo'q — tab xotirasida, `TopBarActions.tsx`)
  systemStatus: SystemStatusSlot, // tizim holati belgisi (admin, faqat muammo bo'lsa) → /settings/system (lazy)
  notifications: NotificationsSlot, // bildirishnoma qo'ng'irog'i — 3-modul (lazy)
};
const SLOT_ORDER: readonly TopBarSlotName[] = [
  'order',
  'attendance',
  'systemStatus',
  'notifications',
];
const MOBILE_SLOTS: readonly TopBarSlotName[] = ['notifications'];

type Crumbs = {
  title: string | null;
  group: string | null;
  section: string | null;
  /** `<h1>`: menyu sahifasida o'z nomi; ichki va tab-sahifada — ota sahifa nomi (`pageCrumbsOf`). */
  heading: string | null;
};

/**
 * Eng chuqur `title` (F.12.6); guruh, ota va `<h1>` — yo'l bo'yicha `pageCrumbsOf` (`app/router.tsx`,
 * umumiy qoida va testlari o'sha yerda).
 */
function useCrumbs(): Crumbs {
  const matches = useMatches();
  const { pathname } = useLocation();
  const items = useNavItems();
  let title: string | null = null;
  for (const m of matches) {
    const h = m.handle as RouteHandle | undefined;
    if (h?.title) title = h.title;
  }
  return { title, ...pageCrumbsOf(pathname, items, title) };
}

/**
 * «bo'lim › sahifa». Ketma-ket bir xil nom bitta chiqadi (A-12: «Savdo › Savdo» emas,
 * «Savdo»): guruh nomi sahifa nomi bilan teng bo'lsa takror ma'lumot bermaydi.
 */
function joinCrumbs(parts: ReadonlyArray<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const p of parts) if (p && p !== out[out.length - 1]) out.push(p);
  return out;
}

export function TopBar({ onOpenAccount }: { onOpenAccount?: () => void }): ReactNode {
  const { title, section, heading } = useCrumbs();
  // Tab-sahifada ota sahifa sarlavhasi boshqa (lazy) namespace'da: shu yerda yuklanadi.
  const extraNs = [heading, section]
    .map((k) => (k && k.includes(':') ? k.slice(0, k.indexOf(':')) : null))
    .filter((n): n is string => n !== null && n !== 'shell' && n !== 'nav');
  const { t } = useTranslation(['shell', 'nav', ...new Set(extraNs)]);
  // F.14.4: telefonda bitta qator — yo'l (breadcrumb) yashiriladi. Tor ekranda (≤1100, maket)
  // qidiruv maydoni tugma bilan ochiladi. Til, tema, savdo turi — xodim menyusida.
  const isMobile = useIsMobile();
  const isNarrow = useIsNarrow();
  const { collapsed } = useMenuCollapsed();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchId = useId();
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const showSearch = !isNarrow || searchOpen;
  const { data: publicSettings } = usePublicSettingsQuery();
  const companyName = publicSettings?.['company.name'];
  const searchRef = useRef<HTMLInputElement>(null);
  // Global qidiruv — mijozlar va buyurtmalar (`GET /search`, `globalSearch.tsx`); Ctrl+K, ↑/↓, Enter, Esc (F.12.4).
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const navigate = useNavigate();
  const listboxId = `${searchId}-results`;
  const search = useGlobalSearch(query, focused);
  const panelOpen = focused && query.trim().length > 0;
  // Qo'lda tanlanmagan bo'lsa — birinchi natija (F.12.4), ro'yxat joriy so'zniki bo'lsa.
  const defaultIndex = search.options.length > 0 && !search.stale ? 0 : -1;
  const activeIndex = active >= 0 ? active : defaultIndex;
  const activeOption = activeIndex >= 0 ? search.options[activeIndex] : undefined;

  const focusSearch = () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  };

  useHotkey('mod+k', () => {
    if (showSearch) focusSearch();
    // Telefonda maydon avval chiziladi, keyin fokus (keyingi kadrda).
    else {
      setSearchOpen(true);
      requestAnimationFrame(focusSearch);
    }
  });

  const closeSearch = (input: HTMLInputElement | null) => {
    setQuery('');
    setActive(-1);
    input?.blur();
    if (isNarrow) {
      // Maydon yashiriladi — fokus uni ochgan tugmaga qaytadi.
      setSearchOpen(false);
      searchToggleRef.current?.focus();
    }
  };

  const pick = (o: SearchOption) => {
    closeSearch(searchRef.current);
    void navigate(o.path, o.kind === 'order' && o.state ? { state: o.state } : undefined);
  };

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = search.options.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!n) return;
      e.preventDefault();
      setActive(
        e.key === 'ArrowDown' ? (activeIndex + 1) % n : activeIndex <= 0 ? n - 1 : activeIndex - 1,
      );
      return;
    }
    if (e.key === 'Enter') {
      const q = query.trim();
      if (!q) return;
      e.preventDefault();
      // Ajratilgan band (standart — birinchi natija, F.12.4).
      if (activeOption) pick(activeOption);
      return;
    }
    if (e.key !== 'Escape') return;
    // F.12.4: Esc — tozalash va yopish.
    e.preventDefault();
    closeSearch(e.currentTarget);
  };

  // D-08: 403 sahifasida yopiq sahifa nomi emas — «Ruxsat yo'q» (h1, yo'l, tab).
  const statusTitle = useStatusTitle();
  const pageTitle = statusTitle ?? (title ? t(title) : '');
  // Telefonda yo'l satri yo'q — h1 sahifaning o'z nomi (`topbarHeadingOf`).
  const h1Key = topbarHeadingOf({ heading }, title, isMobile);
  const headingText = statusTitle ?? (h1Key ? t(h1Key) : '');
  // F.1.5: yo'l faqat haqiqiy ichki yo'l bo'lsa («Sozlamalar › Voronka»); nom takrorlanmaydi.
  // Guruh nomi va joriy savdo turi yo'lga kirmaydi (ular chap menyuda ko'rinadi).
  const crumbs = statusTitle ? [] : joinCrumbs([section ? t(section) : null, pageTitle]);
  const showCrumbs = !isMobile && crumbs.length > 1;
  // Telefonda yuqori panelda faqat nom, qidiruv va qo'ng'iroq (F.16.23): «+ Buyurtma», davomat va
  // xodim menyusi — «Yana» varag'ida (`MobileTabBar`); tizim holati — kompyuterda.
  const slotOrder = isMobile ? MOBILE_SLOTS : SLOT_ORDER;

  // Brauzer tabi: «sahifa — kompaniya» (kompaniya nomi sozlamadan, A.1.2; o'zgarsa darhol) va
  // brauzer paneli rangi (tema). Mijoz kartasi kabi sahifalar o'z nomini `useDocumentTitleOverride` bilan beradi.
  useDocumentMeta({ title: pageTitle, company: companyName });

  return (
    <header
      className="topbar"
      data-mobile={isMobile ? 'true' : undefined}
      data-narrow={isNarrow ? 'true' : undefined}
      data-search-open={isNarrow && searchOpen ? 'true' : undefined}
    >
      {/* Ichki sahifada yo'l bitta qatorda h1 o'rnida («Sozlamalar › Kompaniya»): panel balandligi
          sakramaydi; h1 ekran o'qish moslamasi uchun joyida qoladi (ko'rinmas). */}
      <div className="topbar__title" data-crumbs={showCrumbs ? '' : undefined}>
        <div className="topbar__heading">
          <h1>{headingText}</h1>
          {/* F.10 «Sekin aloqa (1)» belgisi olib tashlandi (silliqlik): sahifa o'tishini tepadagi chiziq,
              uzoq so'rovni pastki «Ma'lumot yuklanmoqda…» (F.5.6) ko'rsatadi — uchinchi belgi takror edi. */}
        </div>
        {showCrumbs && (
          <nav aria-label={t('shell:topbar.breadcrumb')} className="topbar__crumbs">
            {crumbs.map((c, i) =>
              i < crumbs.length - 1 ? (
                <span key={i}>{c} › </span>
              ) : (
                <b key={i} className="topbar__crumb-current">
                  {c}
                </b>
              ),
            )}
          </nav>
        )}
      </div>
      {/* Sahifa joyi (`TopBarPortal`): masalan sozlamalardagi «Dona | Optom». */}
      <div id={TOPBAR_PAGE_SLOT_ID} className="topbar__page" ref={registerTopBarPageSlot} />
      {isNarrow && (
        <Button
          ref={searchToggleRef}
          variant="ghost"
          className="topbar__icon-button"
          data-icon-only=""
          aria-label={t('shell:topbar.searchLabel')}
          aria-expanded={searchOpen}
          aria-controls={searchId}
          onClick={() => {
            if (searchOpen) {
              setSearchOpen(false);
              return;
            }
            setSearchOpen(true);
            requestAnimationFrame(focusSearch);
          }}
        >
          <ShellIcon name="search" />
        </Button>
      )}
      <div
        id={searchId}
        className="topbar__search"
        role="search"
        aria-label={t('shell:topbar.searchLabel')}
        hidden={!showSearch}
      >
        <ShellIcon name="search" className="topbar__search-icon" />
        <Input
          ref={searchRef}
          type="search"
          role="combobox"
          aria-label={t('shell:topbar.searchLabel')}
          aria-autocomplete="list"
          aria-expanded={panelOpen}
          aria-controls={panelOpen && search.options.length ? listboxId : undefined}
          aria-activedescendant={
            panelOpen && activeOption ? `${listboxId}-${activeIndex}` : undefined
          }
          autoComplete="off"
          placeholder={t('shell:topbar.searchPlaceholder')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(-1);
          }}
          onKeyDown={onSearchKeyDown}
          onFocus={() => setFocused(true)}
          // Tor ekranda panel ustidagi maydon: bo'sh holda fokus ketsa yopiladi (maketdagidek).
          onBlur={() => {
            setFocused(false);
            setActive(-1);
            if (isNarrow && !query) setSearchOpen(false);
          }}
        />
        {panelOpen && (
          <SearchResults
            id={listboxId}
            options={search.options}
            activeIndex={activeIndex}
            loading={search.loading}
            query={query}
            onPick={pick}
            onHover={setActive}
          />
        )}
        {!isNarrow && (
          <kbd className="topbar__kbd" aria-hidden="true">
            {SEARCH_KBD}
          </kbd>
        )}
      </div>
      <div className="topbar__actions">
        {slotOrder.map((name) => {
          const Slot = SLOTS[name];
          return Slot ? (
            <Suspense key={name} fallback={null}>
              <Slot />
            </Suspense>
          ) : null;
        })}
        {/* Ism va rol yoyilgan menyu pastidagi kartochkada bor — bu yerda faqat yig'ilganda (maket). */}
        {!isMobile && <UserMenu onOpenAccount={onOpenAccount} showName={collapsed || isNarrow} />}
      </div>
    </header>
  );
}

/** `TopBar.slots` — nomlangan joylar jadvali (F.12.6). */
TopBar.slots = SLOTS;
