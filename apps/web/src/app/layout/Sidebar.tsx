import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { resolveLogoUrl } from '@/app/brand';
import { ShellIcon } from '@/app/layout/icons';
import { preloadRouteWithData, preloadWhenIdle } from '@/app/layout/navPreload';
import { initials } from '@/app/layout/initials';
import { useNavBadge } from '@/app/navBadges';
import { useMenuCollapsed } from '@/app/preferences';
import { type NavGroup, type NavItem, navParentOf, useNavItems } from '@/app/router';
import { useSegment } from '@/app/segmentStore';
import { useAuth } from '@/auth/useAuth';
import { useIsMobile, useIsNarrow } from '@/lib/useIsMobile';
import { Badge, Button, VisuallyHidden } from '@/ui';

// Chap menyu (manba 3.1, F.12.6; maket `.menyu`): yuqorida brend bloki, guruhlangan punktlar
// (ikonka + nom + sanoq), pastda xodim kartochkasi va yig'ish tugmasi. Punktlar faqat marshrut
// jadvalidan (`useNavItems`, F.7.3): ruxsatsiz, boshqa segmentdagi yoki telefonda `desktopOnly`
// punkt ko'rinmaydi. Telefonda (F.14.4, manba 3.10, maket) menyu doim yig'iq ikonka ustuni (66 px):
// nom `title` va ekran o'qish moslamasida, sanoq ikonka ustida; yig'ish tugmasi yo'q.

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
  const logoUrl = resolveLogoUrl(settings?.['company.logoUrl']);
  // Rasm yuklanmasa (404, buzuq fayl) — bosh harf plitkasi. Manzil o'zgarsa qayta urinadi.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showLogo = logoUrl !== null && logoUrl !== failedUrl;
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
      <span className="sidebar__logo">
        {showLogo ? (
          <img src={logoUrl} alt={name} onError={() => setFailedUrl(logoUrl)} />
        ) : initial ? (
          <span className="sidebar__logo-initial" aria-hidden="true">
            {initial}
          </span>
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
}: {
  item: NavItem;
  compact: boolean;
  /** Ichida boshqa menyu punkti bor yo'l (`/deals` ↔ `/deals/unsorted`): faqat aniq mos kelganda faol. */
  end: boolean;
}): ReactNode {
  const { t } = useTranslation('nav');
  const { pathname } = useLocation();
  const labelKey = item.handle.nav?.label ?? item.handle.title;
  const label = labelKey ? t(labelKey) : item.path;
  // Menyuda punkti yo'q tab-sahifa (Tovar bazasi → Katalog, `NAV_PARENTS`): ota punkt faol.
  const parentActive = navParentOf(pathname) === item.path;
  // F.14.1: hover/focus/teginishda sahifa chunk'i, til fayllari va asosiy so'rovi (`handle.prefetch`) oldindan.
  const preload = () => preloadRouteWithData(item.handle);
  const badgeKey = item.handle.nav?.badgeKey;
  const content = (
    <>
      <ShellIcon name={item.handle.nav?.icon} className="sidebar__icon" />
      {/* Yig'ilganda faqat ikonka; nom ekran o'qish moslamasi uchun qoladi. */}
      {compact ? (
        <VisuallyHidden>{label}</VisuallyHidden>
      ) : (
        <span className="sidebar__label">{label}</span>
      )}
      {badgeKey && <NavBadge badgeKey={badgeKey} />}
    </>
  );
  const common = {
    to: item.path,
    className: 'sidebar__link',
    onMouseEnter: preload,
    onFocus: preload,
    onTouchStart: preload,
    // Yig'ilganda nom ustiga olib borilganda chiqadi (manba 3.1).
    title: compact ? label : undefined,
  };
  return (
    <li>
      {/* Ota punkt (`NAV_PARENTS`): `NavLink` faolligini faqat o'z yo'lidan biladi — oddiy havola
          `aria-current` bilan (uslub shundan). */}
      {parentActive ? (
        <Link {...common} aria-current="page">
          {content}
        </Link>
      ) : (
        <NavLink {...common} end={end}>
          {content}
        </NavLink>
      )}
    </li>
  );
}

export function Sidebar(): ReactNode {
  const { t } = useTranslation(['shell', 'nav']);
  const items = useNavItems();
  const { collapsed, toggle } = useMenuCollapsed();
  const isMobile = useIsMobile();
  const isNarrow = useIsNarrow();
  // Telefon va ≤1100 px da doim yig'iq (saqlangan tanlovga tegmaydi; mazmun ustuniga joy qolsin);
  // yig'ish tugmasi faqat keng ekranda.
  const compact = isMobile || isNarrow || collapsed;
  // Bo'sh vaqtda menyu sahifalari birma-bir oldindan yuklanadi (bosilganda chunk kutilmaydi).
  useEffect(() => preloadWhenIdle(items.map((i) => i.handle)), [items]);

  const groups = GROUPS.map((group) => ({
    group,
    items: items.filter((i) => i.handle.nav?.group === group),
  })).filter((g) => g.items.length > 0);

  const toggleLabel = collapsed ? t('shell:sidebar.expand') : t('shell:sidebar.collapse');

  return (
    <aside className="sidebar" data-compact={compact ? 'true' : undefined}>
      <div className="sidebar__head">
        <SidebarBrand compact={compact} />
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
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="sidebar__foot">
        <SidebarUser compact={compact} />
        {!isNarrow && (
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
