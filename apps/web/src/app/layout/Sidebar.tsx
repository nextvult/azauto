import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { ShellIcon } from '@/app/layout/icons';
import { initials } from '@/app/layout/initials';
import { useNavBadge } from '@/app/navBadges';
import { useMenuCollapsed } from '@/app/preferences';
import { type NavGroup, type NavItem, useNavItems } from '@/app/router';
import { useSegment } from '@/app/segmentStore';
import { useAuth } from '@/auth/useAuth';
import { safeImageUrl } from '@/lib/safeUrl';
import { Badge, Button, VisuallyHidden } from '@/ui';

// Chap menyu (manba 3.1, F.12.6; maket `.menyu`): yuqorida brend bloki, guruhlangan punktlar
// (ikonka + nom + sanoq), pastda xodim kartochkasi va yig'ish tugmasi. Punktlar faqat marshrut
// jadvalidan (`useNavItems`, F.7.3): ruxsatsiz, boshqa segmentdagi yoki telefonda `desktopOnly`
// punkt ko'rinmaydi. Telefonda (F.14.4) shu menyu ustki panel (drawer): to'liq nomlar va sanoqlar
// bilan, `Shell` ochadi.

const GROUPS: readonly NavGroup[] = ['main', 'sales', 'manage'];

/** Admin bo'lmaganlarda «Boshqaruv» o'rniga «Shaxsiy» (faqat «Mening oyligim»). Rolga emas, punktlarga qaraladi. */
function groupLabelKey(group: NavGroup, items: readonly NavItem[]): string {
  if (group === 'manage' && items.every((i) => i.handle.nav?.personal)) return 'groups.personal';
  return `groups.${group}`;
}

/** Sanoq belgisi (F.8.2, `nav.badgeKey` → `app/navBadges.ts`). 99 dan oshsa «99+» (manba 3.2). */
function NavBadge({ badgeKey }: { badgeKey: string }): ReactNode {
  const count = useNavBadge(badgeKey);
  if (!count) return null;
  return <Badge>{count > 99 ? '99+' : String(count)}</Badge>;
}

/**
 * Brend bloki (maket `.brend`): logotip plitkasi va kompaniya nomi — A.1.2: ikkalasi ham faqat
 * sozlamadan (`company.logoUrl`, `company.name`), kodda yo'q. Logotip bo'lmasa nomning bosh harfi,
 * nom ham bo'lmasa ilova belgisi (`favicon.svg`). Ostida joriy savdo turi.
 */
function SidebarBrand({ compact }: { compact: boolean }): ReactNode {
  const { t } = useTranslation('shell');
  const { data: settings } = usePublicSettingsQuery();
  const segment = useSegment();
  const name = settings?.['company.name']?.trim() ?? '';
  const logoUrl = safeImageUrl(settings?.['company.logoUrl']);
  const initial = name ? (Array.from(name)[0]?.toUpperCase() ?? '') : '';
  const text = (
    <span className="sidebar__brand-text">
      {name && <b className="sidebar__company">{name}</b>}
      <small>
        <VisuallyHidden>{t('sidebar.currentSegment')}: </VisuallyHidden>
        {t('segment.trade', { segment: t(`segment.${segment}`) })}
      </small>
    </span>
  );
  return (
    <div className="sidebar__brand" title={compact && name ? name : undefined}>
      <span className="sidebar__logo" aria-hidden="true">
        {logoUrl ? (
          <img src={logoUrl} alt="" />
        ) : initial ? (
          <span className="sidebar__logo-initial">{initial}</span>
        ) : (
          <img src="/favicon.svg" alt="" />
        )}
      </span>
      {compact ? <VisuallyHidden>{text}</VisuallyHidden> : text}
    </div>
  );
}

/** Pastdagi xodim kartochkasi (maket `.menyu-xodim`): kim kirgani. Menyu esa yuqori paneldagi tugmada. */
function SidebarUser({ compact }: { compact: boolean }): ReactNode {
  const { t } = useTranslation('shell');
  const { user } = useAuth();
  if (!user) return null;
  const role = t(`roles.${user.role}`);
  return (
    <div className="sidebar__user" title={compact ? `${user.name} · ${role}` : undefined}>
      <span className="shell-avatar" aria-hidden="true">
        {initials(user.name)}
      </span>
      {!compact && (
        <span className="sidebar__user-text">
          <b>{user.name}</b>
          <small>{role}</small>
        </span>
      )}
    </div>
  );
}

function NavEntry({
  item,
  compact,
  end,
  onNavigate,
}: {
  item: NavItem;
  compact: boolean;
  /** Telefon panelida: bosilganda panel yopiladi (o'sha sahifaning o'ziga bosilsa ham). */
  onNavigate?: () => void;
  /** Ichida boshqa menyu punkti bor yo'l (`/deals` ↔ `/deals/unsorted`): faqat aniq mos kelganda faol. */
  end: boolean;
}): ReactNode {
  const { t } = useTranslation('nav');
  const label = item.handle.title ? t(item.handle.title) : item.path;
  // F.14.1: hover/focus da sahifa chunk'i oldindan yuklanadi. Xato bo'lsa jim — bosilganda qayta urinadi.
  const preload = () => {
    item.handle.preload?.().catch(() => undefined);
  };
  const badgeKey = item.handle.nav?.badgeKey;
  return (
    <li>
      <NavLink
        to={item.path}
        end={end}
        className="sidebar__link"
        onMouseEnter={preload}
        onFocus={preload}
        onClick={onNavigate}
        // Yig'ilganda nom ustiga olib borilganda chiqadi (manba 3.1).
        title={compact ? label : undefined}
      >
        <ShellIcon name={item.handle.nav?.icon} className="sidebar__icon" />
        {/* Yig'ilganda faqat ikonka; nom ekran o'qish moslamasi uchun qoladi. */}
        {compact ? (
          <VisuallyHidden>{label}</VisuallyHidden>
        ) : (
          <span className="sidebar__label">{label}</span>
        )}
        {badgeKey && <NavBadge badgeKey={badgeKey} />}
      </NavLink>
    </li>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled])';

/** Ochiq panelda Tab/Shift+Tab ichida aylanadi (fon `inert`, lekin brauzer paneliga chiqib ketmasin). */
function trapTab(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Tab') return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export type SidebarDrawer = { id: string; open: boolean; onClose: () => void };

export function Sidebar({ drawer }: { drawer?: SidebarDrawer } = {}): ReactNode {
  const { t } = useTranslation(['shell', 'nav']);
  const items = useNavItems();
  const { collapsed, toggle } = useMenuCollapsed();
  const isDrawer = drawer !== undefined;
  const drawerOpen = drawer?.open ?? false;
  // Telefon panelida to'liq nomlar; yig'ish faqat kompyuterda (saqlangan tanlovga tegmaydi).
  const compact = !isDrawer && collapsed;
  const asideRef = useRef<HTMLElement>(null);

  const groups = GROUPS.map((group) => ({
    group,
    items: items.filter((i) => i.handle.nav?.group === group),
  })).filter((g) => g.items.length > 0);

  // Panel ochilganda fokus joriy sahifa punktiga (bo'lmasa birinchisiga).
  useEffect(() => {
    if (!drawerOpen) return;
    const aside = asideRef.current;
    (
      aside?.querySelector<HTMLElement>('a[aria-current="page"]') ??
      aside?.querySelector<HTMLElement>('a[href]')
    )?.focus();
  }, [drawerOpen]);

  const toggleLabel = collapsed ? t('shell:sidebar.expand') : t('shell:sidebar.collapse');

  return (
    <aside
      ref={asideRef}
      className="sidebar"
      data-compact={compact ? 'true' : undefined}
      {...(drawer && {
        id: drawer.id,
        'data-drawer': 'true',
        hidden: !drawer.open,
        role: 'dialog',
        'aria-modal': true,
        'aria-label': t('shell:sidebar.label'),
        onKeyDown: trapTab,
      })}
    >
      <div className="sidebar__head">
        <SidebarBrand compact={compact} />
        {drawer && (
          <Button
            variant="ghost"
            className="sidebar__close"
            data-icon-only=""
            aria-label={t('shell:sidebar.drawerClose')}
            onClick={drawer.onClose}
          >
            <ShellIcon name="close" />
          </Button>
        )}
      </div>
      <nav className="sidebar__nav" aria-label={t('shell:sidebar.label')}>
        {groups.map(({ group, items: groupItems }) => {
          const headingId = `nav-group-${group}`;
          const heading = t(groupLabelKey(group, groupItems), { ns: 'nav' });
          return (
            // `div role=group`: `section` + nom landmark bo'lardi va sahifadagi bo'limlar bilan to'qnashardi.
            <div key={group} role="group" className="sidebar__group" aria-labelledby={headingId}>
              {/* Yig'ilganda nom o'rnida ingichka ajratgich chiziq (CSS), nom esa ekran o'qish moslamasiga. */}
              <h2 id={headingId} className="sidebar__heading">
                {compact ? <VisuallyHidden>{heading}</VisuallyHidden> : heading}
              </h2>
              <ul className="sidebar__list">
                {groupItems.map((item) => (
                  <NavEntry
                    key={item.path}
                    item={item}
                    compact={compact}
                    end={items.some((o) => o.path.startsWith(`${item.path}/`))}
                    onNavigate={drawer?.onClose}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="sidebar__foot">
        <SidebarUser compact={compact} />
        {!isDrawer && (
          <Button
            variant="ghost"
            className="sidebar__toggle"
            data-icon-only=""
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-expanded={!collapsed}
            onClick={toggle}
          >
            <ShellIcon name="collapse" />
          </Button>
        )}
      </div>
    </aside>
  );
}
