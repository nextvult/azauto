import {
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  Suspense,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useMatches } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { NotificationsSlot } from '@/app/layout/featureSlots';
import { ShellIcon } from '@/app/layout/icons';
import { UserMenu } from '@/app/layout/UserMenu';
import { type NavItem, type RouteHandle, useNavItems } from '@/app/router';
import { useMenuCollapsed } from '@/app/preferences';
import { useSegment } from '@/app/segmentStore';
import { useDocumentMeta } from '@/app/useDocumentMeta';
import { useNetworkStage } from '@/api/networkActivity';
import { useHotkey } from '@/lib/hotkeys';
import { useIsMobile } from '@/lib/useIsMobile';
import { Button, Input, Spinner } from '@/ui';

// Yuqori panel (manba 3.2, F.12.6; maket `.panel`): chapda sahifa nomi va ostida yo'l, keyin global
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
  order: null, // «+ Buyurtma» — 4-modul
  attendance: null, // davomat tugmasi — 5-modul
  systemStatus: null, // tizim holati belgisi (admin) — 9-modul
  notifications: NotificationsSlot, // bildirishnoma qo'ng'irog'i — 3-modul (lazy)
};
const SLOT_ORDER: readonly TopBarSlotName[] = [
  'order',
  'attendance',
  'systemStatus',
  'notifications',
];

type Crumbs = { title: string | null; group: string | null; section: string | null };

/**
 * Eng chuqur `title` (F.12.6) va joriy sahifa tegishli menyu punkti (eng uzun mos yo'l): undan
 * guruh va bo'lim nomi. Ichki sahifada (`/settings/company`, `/clients/:id`) menyu punkti marshrut
 * zanjirida bo'lmasligi mumkin, shuning uchun yo'l bo'yicha topiladi.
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
  let best: NavItem | null = null;
  for (const i of items) {
    const p = i.path.replace(/\/+$/, '');
    if (pathname !== p && !pathname.startsWith(`${p}/`)) continue;
    if (!best || p.length > best.path.length) best = i;
  }
  return {
    title,
    group: best?.handle.nav?.group ?? null,
    section: best?.handle.title ?? null,
  };
}

/** «guruh › bo'lim › sahifa»: ketma-ket takrorlar bitta («Savdo › Savdo» emas). */
function joinCrumbs(parts: ReadonlyArray<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const p of parts) if (p && p !== out[out.length - 1]) out.push(p);
  return out;
}

/** Telefonda menyu panelini ochadigan tugma (`Shell` boshqaradi, F.14.4). */
export type NavToggle = {
  controls: string;
  open: boolean;
  onToggle: () => void;
};

export function TopBar({
  onOpenAccount,
  navToggle,
  navToggleRef,
}: {
  onOpenAccount?: () => void;
  navToggle?: NavToggle;
  /** Panel yopilganda fokus shu tugmaga qaytadi (`Shell`). */
  navToggleRef?: Ref<HTMLButtonElement>;
}): ReactNode {
  const { t } = useTranslation(['shell', 'nav']);
  // F.14.4: telefonda bitta qator — yo'l (breadcrumb) yashiriladi (bo'lim menyu panelining pastida),
  // qidiruv maydoni tugma bilan ochiladi. Til, tema, savdo turi — xodim menyusida.
  const isMobile = useIsMobile();
  const { collapsed } = useMenuCollapsed();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchId = useId();
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const showSearch = !isMobile || searchOpen;
  const { title, group, section } = useCrumbs();
  const { data: publicSettings } = usePublicSettingsQuery();
  const companyName = publicSettings?.['company.name'];
  const segment = useSegment();
  const stage = useNetworkStage();
  const searchRef = useRef<HTMLInputElement>(null);
  // Qidiruv mantiqi (natijalar, ↑/↓, Enter) F4/F10 da; hozir maydon, Ctrl+K va Esc (F.12.4).
  const [query, setQuery] = useState('');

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

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Escape') return;
    // F.12.4: Esc — tozalash va yopish.
    e.preventDefault();
    setQuery('');
    e.currentTarget.blur();
    if (isMobile) {
      // Maydon yashiriladi — fokus uni ochgan tugmaga qaytadi.
      setSearchOpen(false);
      searchToggleRef.current?.focus();
    }
  };

  const pageTitle = title ? t(title) : '';
  // Manba 3.2: «guruh › sahifa · Dona/Optom savdo».
  const trade = t('shell:segment.trade', { segment: t(`shell:segment.${segment}`) });
  const crumbs = joinCrumbs([
    group ? t(`nav:groups.${group}`) : null,
    section ? t(section) : null,
    pageTitle,
  ]);

  // Brauzer tabi: «sahifa — kompaniya» (kompaniya nomi sozlamadan, A.1.2; o'zgarsa darhol) va
  // brauzer paneli rangi (tema). Mijoz kartasi kabi sahifalar o'z nomini `useDocumentTitleOverride` bilan beradi.
  useDocumentMeta({ title: pageTitle, company: companyName });

  return (
    <header className="topbar" data-mobile={isMobile ? 'true' : undefined}>
      {navToggle && (
        <Button
          ref={navToggleRef}
          variant="ghost"
          className="topbar__icon-button"
          data-icon-only=""
          aria-label={t('shell:sidebar.drawerOpen')}
          aria-expanded={navToggle.open}
          aria-controls={navToggle.controls}
          onClick={navToggle.onToggle}
        >
          <ShellIcon name="menu" />
        </Button>
      )}
      <div className="topbar__title">
        <div className="topbar__heading">
          <h1>{pageTitle}</h1>
          {/* F.10 «Sekin aloqa (1)»: so'rov 0,3 s dan uzoq bo'lsa sarlavha yonida aylanuvchi belgi. */}
          {stage !== 'idle' && <Spinner label={t('shell:topbar.loading')} />}
        </div>
        {!isMobile && (
          <nav aria-label={t('shell:topbar.breadcrumb')} className="topbar__crumbs">
            <span>{crumbs.join(' › ')}</span>
            <span> · {trade}</span>
          </nav>
        )}
      </div>
      {isMobile && (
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
          aria-label={t('shell:topbar.searchLabel')}
          placeholder={t('shell:topbar.searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKeyDown}
        />
        {!isMobile && (
          <kbd className="topbar__kbd" aria-hidden="true">
            {SEARCH_KBD}
          </kbd>
        )}
      </div>
      <div className="topbar__actions">
        {SLOT_ORDER.map((name) => {
          const Slot = SLOTS[name];
          return Slot ? (
            <Suspense key={name} fallback={null}>
              <Slot />
            </Suspense>
          ) : null;
        })}
        {/* Ism va rol yoyilgan menyu pastidagi kartochkada bor — bu yerda faqat yig'ilganda (maket). */}
        <UserMenu onOpenAccount={onOpenAccount} showName={!isMobile && collapsed} />
      </div>
    </header>
  );
}

/** `TopBar.slots` — nomlangan joylar jadvali (F.12.6). */
TopBar.slots = SLOTS;
