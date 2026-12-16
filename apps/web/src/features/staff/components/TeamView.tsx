import { ROLE_SEGMENT, type Role } from '@azauto/shared';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge, Button, EmptyState, Input } from '@/ui';
import type { ScheduleDemo } from '../demo';
import { Ico, type StaffIconName } from '../icons';
import type { StaffMember } from '../types';
import { Avatar, Chip, LegendItem, Section, Stat } from './parts';

type RoleFilter = 'all' | Role;
const ROLE_CHIPS: RoleFilter[] = [
  'all',
  'ADMIN',
  'OPERATOR',
  'WHOLESALE_MANAGER',
  'MASTER',
  'COURIER',
];

type Props = {
  users: StaffMember[];
  demo: ScheduleDemo;
  canManage: boolean;
  onEdit: (user: StaffMember) => void;
};

/** Maket «Jamoa»: bugungi holat (namuna) + haqiqiy xodimlar kartochkalari. */
export function TeamView({ users, demo, canManage, onEdit }: Props) {
  const { t } = useTranslation('staff');
  const [role, setRole] = useState<RoleFilter>('all');
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query).trim().toLowerCase();

  const count = (r: RoleFilter) =>
    r === 'all' ? users.length : users.filter((u) => u.role === r).length;
  const shown = users.filter(
    (u) =>
      (role === 'all' || u.role === role) &&
      (!q || u.name.toLowerCase().includes(q) || u.login.includes(q)),
  );
  const today = new Date(`${demo.today}T12:00:00`);
  const s = demo.stats;

  return (
    <>
      <div className="st-stats" aria-label={t('team.statsLabel')} role="group">
        <Stat
          icon="check"
          label={t('team.atWork')}
          value={s.atWork}
          unit={`/ ${s.total}`}
          foot={t('team.today', {
            day: today.getDate(),
            month: t(`monthsGen.${today.getMonth()}`),
            wd: t(`weekdaysLong.${today.getDay()}`),
          })}
        />
        <Stat icon="soat" label={t('team.late')} value={s.late} foot={t('team.lateFoot')} />
        <Stat
          icon="ogohlantirish"
          label={t('team.absent')}
          value={s.absent}
          foot={t('team.demoFoot')}
          danger
        />
        <Stat icon="oy" label={t('team.off')} value={s.off} foot={t('team.demoFoot')} />
      </div>

      <div className="st-filter">
        <span className="st-filter__label">
          <Ico name="filter" />
          {t('filter.label')}
        </span>
        <label className="st-search">
          <Ico name="qidiruv" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('filter.search')}
            aria-label={t('filter.search')}
          />
        </label>
        <span className="st-filter__sep" aria-hidden="true" />
        <div className="st-roles" role="group" aria-labelledby="st-role-label">
          <span className="st-roles__label" id="st-role-label">
            {t('filter.role')}
          </span>
          {ROLE_CHIPS.map((r) => (
            <Chip key={r} pressed={role === r} count={count(r)} onClick={() => setRole(r)}>
              {t(`chips.${r}`)}
            </Chip>
          ))}
        </div>
      </div>

      <Section
        icon="xodimlar"
        title={
          <>
            {t('team.title')} <span className="st-badge">{shown.length}</span>
          </>
        }
        hint={canManage ? t('team.hintManage') : t('team.hint')}
      >
        <div className="st-lenta">
          <div className="st-legend" aria-label={t('legend.label')}>
            <span className="st-faint">{t('legend.title')}</span>
            <LegendItem tone="auto">{t('legend.auto')}</LegendItem>
            <LegendItem tone="bot">{t('legend.bot')}</LegendItem>
            <LegendItem tone="admin">{t('legend.admin')}</LegendItem>
            <LegendItem tone="off">{t('legend.off')}</LegendItem>
          </div>
          {shown.length > 0 ? (
            <ul className="st-grid">
              {shown.map((u) => (
                <StaffCard key={u.id} user={u} canManage={canManage} onEdit={onEdit} />
              ))}
            </ul>
          ) : (
            <div className="st-empty">
              <EmptyState
                title={t('team.emptyTitle')}
                description={t('team.emptyText')}
                action={
                  <Button
                    onClick={() => {
                      setRole('all');
                      setQuery('');
                    }}
                  >
                    {t('team.reset')}
                  </Button>
                }
              />
            </div>
          )}
        </div>
      </Section>
    </>
  );
}

type Kind = 'auto' | 'bot' | 'admin' | 'off';
const KIND_ICON: Record<Kind, StaffIconName> = {
  auto: 'doira-nuqta',
  bot: 'telegram',
  admin: 'qalqon',
  off: 'chiqish',
};

/** Davomat usuli roldan (manba: usta/kuryer — bot, admin — avtomatik davomatsiz). */
const KIND_BY_ROLE: Record<Role, Kind> = {
  ADMIN: 'admin',
  OPERATOR: 'auto',
  WHOLESALE_MANAGER: 'auto',
  MASTER: 'bot',
  COURIER: 'bot',
};
const kindOf = (u: StaffMember): Kind => (u.isActive ? KIND_BY_ROLE[u.role] : 'off');

function StaffCard({
  user,
  canManage,
  onEdit,
}: {
  user: StaffMember;
  canManage: boolean;
  onEdit: (u: StaffMember) => void;
}) {
  const { t } = useTranslation('staff');
  const kind = kindOf(user);
  const seg = ROLE_SEGMENT[user.role];
  const area = seg
    ? t(`segments.${seg}`)
    : KIND_BY_ROLE[user.role] === 'admin'
      ? t('card.allAreas')
      : null;
  const last = user.lastLoginAt ? new Date(user.lastLoginAt) : null;
  const seen = last
    ? t('card.when', {
        day: last.getDate(),
        month: t(`monthsGen.${last.getMonth()}`).slice(0, 3),
        time: `${String(last.getHours()).padStart(2, '0')}:${String(last.getMinutes()).padStart(2, '0')}`,
      })
    : null;

  return (
    <li className="st-card" data-inactive={!user.isActive || undefined}>
      <div className="st-card__top">
        <Avatar name={user.name} size="lg" />
        <div className="st-card__who">
          <Link to={`/payroll?xodim=${encodeURIComponent(user.id)}`} className="st-card__name">
            {user.name}
          </Link>
          <div className="st-card__role">
            <Badge>{t(`dialog.roles.${user.role}`)}</Badge>
            {user.extension && <span>{t('card.ext', { n: user.extension })}</span>}
          </div>
        </div>
        {canManage && (
          <Button
            variant="ghost"
            size="sm"
            className="st-icon-btn"
            aria-label={t('card.edit', { name: user.name })}
            title={t('card.editShort')}
            onClick={() => onEdit(user)}
          >
            <Ico name="tahrir" />
          </Button>
        )}
      </div>
      <div className="st-holat" data-kind={kind}>
        <Ico name={KIND_ICON[kind]} />
        {t(`card.kind.${kind}`)}
        <small>{t(`card.kindHint.${kind}`)}</small>
      </div>
      <div className="st-card__foot">
        <div className="st-card__tel">
          <Ico name="telefon" />
          {user.phone ?? <span className="st-faint">{t('card.noPhone')}</span>}
        </div>
        <div className="st-card__meta">
          {area && (
            <span>
              <Ico name="dokon" />
              {area}
            </span>
          )}
          <span>@{user.login}</span>
          <span>
            <Ico name="tarix" />
            {seen ? t('card.seen', { at: seen }) : t('card.never')}
          </span>
        </div>
      </div>
    </li>
  );
}
