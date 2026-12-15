import {
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  Suspense,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useMatches } from 'react-router';
import { NotificationsSlot } from '@/app/layout/featureSlots';
import { UserMenu } from '@/app/layout/UserMenu';
import type { RouteHandle } from '@/app/router';
import { useSegment } from '@/app/segmentStore';
import { useNetworkStage } from '@/api/networkActivity';
import { useHotkey } from '@/lib/hotkeys';
import { Input, Spinner } from '@/ui';

// Yuqori panel (manba 3.2, F.12.6): sahifa nomi va yo'l, global qidiruv, modul slotlari, xodim menyusi.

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

type Crumbs = { title: string | null; group: string | null };

/** Eng chuqur `title` va `nav.group` — marshrut `handle` laridan (F.12.6). */
function useCrumbs(): Crumbs {
  const matches = useMatches();
  let title: string | null = null;
  let group: string | null = null;
  for (const m of matches) {
    const h = m.handle as RouteHandle | undefined;
    if (h?.title) title = h.title;
    if (h?.nav) group = h.nav.group;
  }
  return { title, group };
}

export function TopBar(props: { onOpenAccount?: () => void }): ReactNode {
  const { t } = useTranslation(['shell', 'nav']);
  const { title, group } = useCrumbs();
  const segment = useSegment();
  const stage = useNetworkStage();
  const searchRef = useRef<HTMLInputElement>(null);
  // Qidiruv mantiqi (natijalar, ↑/↓, Enter) F4/F10 da; hozir maydon, Ctrl+K va Esc (F.12.4).
  const [query, setQuery] = useState('');

  useHotkey('mod+k', () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  });

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Escape') return;
    // F.12.4: Esc — tozalash va yopish.
    e.preventDefault();
    setQuery('');
    e.currentTarget.blur();
  };

  const pageTitle = title ? t(title) : '';
  // Manba 3.2: «guruh › sahifa · Dona/Optom savdo».
  const trade = t('shell:segment.trade', { segment: t(`shell:segment.${segment}`) });

  return (
    <header className="topbar">
      <div className="topbar__title">
        <h1>{pageTitle}</h1>
        {/* F.10 «Sekin aloqa (1)»: so'rov 0,3 s dan uzoq bo'lsa sarlavha yonida aylanuvchi belgi. */}
        {stage !== 'idle' && <Spinner label={t('shell:topbar.loading')} />}
        <nav aria-label={t('shell:topbar.breadcrumb')} className="topbar__crumbs">
          {group && <span>{t(`nav:groups.${group}`)} › </span>}
          <span>{pageTitle}</span>
          <span> · {trade}</span>
        </nav>
      </div>
      <div className="topbar__search" role="search">
        <Input
          ref={searchRef}
          type="search"
          aria-label={t('shell:topbar.searchLabel')}
          placeholder={t('shell:topbar.searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKeyDown}
        />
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
        <UserMenu onOpenAccount={props.onOpenAccount} />
      </div>
    </header>
  );
}

/** `TopBar.slots` — nomlangan joylar jadvali (F.12.6). */
TopBar.slots = SLOTS;
