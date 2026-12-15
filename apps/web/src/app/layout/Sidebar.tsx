import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useNavBadge } from '@/app/navBadges';
import { useMenuCollapsed } from '@/app/preferences';
import { type NavGroup, type NavItem, useNavItems } from '@/app/router';
import { useSegment } from '@/app/segmentStore';
import { useIsMobile } from '@/lib/useIsMobile';
import { Badge, Button, VisuallyHidden } from '@/ui';

// Chap menyu (manba 3.1, F.12.6). Punktlar faqat marshrut jadvalidan (`useNavItems`, F.7.3):
// ruxsatsiz, boshqa segmentdagi yoki telefonda `desktopOnly` punkt ko'rinmaydi.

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
        // Yig'ilganda nom ustiga olib borilganda chiqadi (manba 3.1).
        title={compact ? label : undefined}
      >
        <span className="sidebar__icon" aria-hidden="true" data-icon={item.handle.nav?.icon} />
        {compact ? <VisuallyHidden>{label}</VisuallyHidden> : <span>{label}</span>}
        {badgeKey && <NavBadge badgeKey={badgeKey} />}
      </NavLink>
    </li>
  );
}

export function Sidebar(): ReactNode {
  const { t } = useTranslation(['shell', 'nav']);
  const items = useNavItems();
  const { collapsed, toggle } = useMenuCollapsed();
  const isMobile = useIsMobile();
  // F.14.4: telefonda avtomatik ikonka ko'rinishi (saqlangan tanlovga tegmaydi).
  const compact = collapsed || isMobile;
  const segment = useSegment();
  const { data: settings } = usePublicSettingsQuery();
  // A.1.2: kompaniya nomi faqat sozlamadan, kodda yo'q.
  const companyName = settings?.['company.name'];

  const groups = GROUPS.map((group) => ({
    group,
    items: items.filter((i) => i.handle.nav?.group === group),
  })).filter((g) => g.items.length > 0);

  return (
    <aside className="sidebar" data-compact={compact ? 'true' : undefined}>
      <nav aria-label={t('shell:sidebar.label')}>
        {groups.map(({ group, items: groupItems }) => {
          const headingId = `nav-group-${group}`;
          const heading = t(groupLabelKey(group, groupItems), { ns: 'nav' });
          return (
            <section key={group} className="sidebar__group" aria-labelledby={headingId}>
              {compact ? (
                <VisuallyHidden>
                  <h2 id={headingId}>{heading}</h2>
                </VisuallyHidden>
              ) : (
                <h2 id={headingId} className="sidebar__heading">
                  {heading}
                </h2>
              )}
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
            </section>
          );
        })}
      </nav>
      {!isMobile && (
        <Button
          variant="ghost"
          className="sidebar__toggle"
          aria-expanded={!collapsed}
          onClick={toggle}
        >
          {collapsed ? t('shell:sidebar.expand') : t('shell:sidebar.collapse')}
        </Button>
      )}
      <footer className="sidebar__footer">
        {companyName && <span className="sidebar__company">{companyName}</span>}
        <span>
          <VisuallyHidden>{t('shell:sidebar.currentSegment')}: </VisuallyHidden>
          {t(`shell:segment.${segment}`)}
        </span>
      </footer>
    </aside>
  );
}
