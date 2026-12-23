import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router';
import { ShellIcon } from '@/app/layout/icons';
import { initials } from '@/app/layout/initials';
import { preloadRouteWithData } from '@/app/layout/navPreload';
import { AttendanceControl, OrderButton } from '@/app/layout/TopBarActions';
import { UserMenuItems } from '@/app/layout/UserMenu';
import { useNavBadge, useNavBadgeSum } from '@/app/navBadges';
import { type NavItem, navParentOf, useNavItems } from '@/app/router';
import { useAuth } from '@/auth/useAuth';
import { Dialog } from '@/ui';
// Telefon uslublari (varaq, kartochka-jadval, FAB, tab panel) — shu lazy bo'lak bilan, faqat telefonda.
import '@/ui/mobile.css';
import './tabbar.css';

// Telefonda (≤680 px, F.12.6, F.14.4, F.16.23) chap menyu o'rniga pastki tab panel: 4 ta asosiy
// bo'lim va «Yana». Punktlar faqat marshrut jadvalidan (`useNavItems`): ruxsatsiz yoki boshqa
// segmentdagi bo'lim ko'rinmaydi; asosiylardan biri yo'q bo'lsa menyudagi keyingi punkt oladi.
// «Yana» — pastki varaq: tepada xodim (bosilsa xodim menyusi bandlari), «+ Buyurtma» va davomat,
// keyin qolgan bo'limlar. Sahifa ildizida `data-hide-tabbar` bo'lsa panel yashiriladi (mobile.css).

/** Ilova tuzilishidagi asosiy bo'limlar (kompaniyaga xos emas). */
const PRIMARY_PATHS = ['/inbox', '/deals', '/tasks', '/clients'] as const;
const TAB_COUNT = 4;

function pickTabs(items: readonly NavItem[]): { tabs: NavItem[]; rest: NavItem[] } {
  const primary = PRIMARY_PATHS.map((p) => items.find((i) => i.path === p)).filter(
    (i): i is NavItem => i !== undefined,
  );
  const others = items.filter((i) => !primary.includes(i));
  const tabs = [...primary, ...others].slice(0, TAB_COUNT);
  // Menyu tartibida (Asosiy → Savdo → Boshqaruv).
  tabs.sort((a, b) => items.indexOf(a) - items.indexOf(b));
  return { tabs, rest: items.filter((i) => !tabs.includes(i)) };
}

function Count({ n }: { n: number | null }): ReactNode {
  if (!n) return null;
  return <span className="tabbar__badge">{n > 99 ? '99+' : String(n)}</span>;
}

function useLabel(item: NavItem): string {
  const { t } = useTranslation('nav');
  const key = item.handle.nav?.label ?? item.handle.title;
  return key ? t(key) : item.path;
}

function isActive(item: NavItem, pathname: string, end: boolean): boolean {
  if (navParentOf(pathname) === item.path) return true;
  if (item.path === '/') return pathname === '/';
  return end
    ? pathname === item.path
    : pathname === item.path || pathname.startsWith(`${item.path}/`);
}

function Tab({ item, end }: { item: NavItem; end: boolean }): ReactNode {
  const label = useLabel(item);
  const count = useNavBadge(item.handle.nav?.badgeKey);
  const preload = () => preloadRouteWithData(item.handle);
  return (
    <li>
      <NavLink
        to={item.path}
        end={end || item.path === '/'}
        className="tabbar__tab"
        onTouchStart={preload}
        onFocus={preload}
      >
        <span className="tabbar__icon">
          <ShellIcon name={item.handle.nav?.icon} />
          <Count n={count} />
        </span>
        <span className="tabbar__label">{label}</span>
      </NavLink>
    </li>
  );
}

function MoreRow({ item, onPick }: { item: NavItem; onPick: () => void }): ReactNode {
  const label = useLabel(item);
  const count = useNavBadge(item.handle.nav?.badgeKey);
  const { pathname } = useLocation();
  const active = isActive(item, pathname, false);
  return (
    <li>
      <Link
        to={item.path}
        className="tabbar__more-link"
        aria-current={active ? 'page' : undefined}
        onClick={onPick}
      >
        <ShellIcon name={item.handle.nav?.icon} className="tabbar__more-icon" />
        <span className="tabbar__more-label">{label}</span>
        <Count n={count} />
      </Link>
    </li>
  );
}

/** «Yana» varag'i tepasi: xodim (avatar, ism, rol); bosilsa xodim menyusi bandlari ochiladi. */
function MoreUser(props: {
  onOpenAccount?: (() => void) | undefined;
  onDone: () => void;
}): ReactNode {
  const { t } = useTranslation('shell');
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const itemsId = useId();
  if (!user) return null;
  const role = t(`roles.${user.role}`);
  return (
    <div className="more-sheet__user">
      <button
        type="button"
        className="more-sheet__who"
        aria-expanded={expanded}
        aria-controls={expanded ? itemsId : undefined}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="shell-avatar shell-avatar--lg" aria-hidden="true">
          {initials(user.name)}
        </span>
        <span className="more-sheet__who-text">
          <strong>{user.name}</strong>
          <span>{role}</span>
        </span>
        <ShellIcon name="chevronDown" className="more-sheet__chevron" />
      </button>
      {expanded && (
        <div id={itemsId} className="more-sheet__menu" role="group" aria-label={t('userMenu.open')}>
          <UserMenuItems onOpenAccount={props.onOpenAccount} onDone={props.onDone} />
        </div>
      )}
    </div>
  );
}

export function MobileTabBar({ onOpenAccount }: { onOpenAccount?: () => void } = {}): ReactNode {
  const { t } = useTranslation('shell');
  const items = useNavItems();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const { tabs, rest } = pickTabs(items);
  const restBadge = useNavBadgeSum(
    rest.map((i) => i.handle.nav?.badgeKey).filter((k): k is string => !!k),
  );
  const restActive = rest.some((i) =>
    isActive(
      i,
      pathname,
      items.some((o) => o.path.startsWith(`${i.path}/`)),
    ),
  );
  return (
    <nav className="tabbar" aria-label={t('sidebar.label')}>
      <ul className="tabbar__list">
        {tabs.map((item) => (
          <Tab
            key={item.path}
            item={item}
            end={items.some((o) => o.path.startsWith(`${item.path}/`))}
          />
        ))}
        <li>
          <button
            type="button"
            className="tabbar__tab"
            aria-haspopup="dialog"
            aria-expanded={open}
            data-active={restActive ? 'true' : undefined}
            onClick={() => setOpen(true)}
          >
            <span className="tabbar__icon">
              <ShellIcon name="menu" />
              <Count n={restBadge} />
            </span>
            <span className="tabbar__label">{t('tabbar.more')}</span>
          </button>
        </li>
      </ul>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('tabbar.more')} size="sm">
        <div className="more-sheet">
          <MoreUser onOpenAccount={onOpenAccount} onDone={() => setOpen(false)} />
          <div className="more-sheet__actions">
            {/* «+ Buyurtma» sahifaga o'tadi — varaq yopiladi; davomat tasdig'i esa varaq ichida. */}
            <div className="more-sheet__order" onClickCapture={() => setOpen(false)}>
              <OrderButton />
            </div>
            <AttendanceControl />
          </div>
          {rest.length > 0 && (
            <ul className="tabbar__more">
              {rest.map((item) => (
                <MoreRow key={item.path} item={item} onPick={() => setOpen(false)} />
              ))}
            </ul>
          )}
        </div>
      </Dialog>
    </nav>
  );
}
