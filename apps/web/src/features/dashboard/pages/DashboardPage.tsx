import {
  type DashboardBlockError,
  type DashboardResponse,
  type DashboardTeamRow,
  type StatusItem,
} from '@azauto/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { errorMessage } from '@/api/errors';
import { usePipelineStagesQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { formatMoney, formatNumber } from '@/lib/format';
import {
  EmptyState,
  ErrorState,
  Reveal,
  Section,
  SkeletonCards,
  SkeletonGroup,
  Skeleton,
  StatCard,
  Table,
  type TableColumn,
} from '@/ui';
import { useDashboard, useDashboardTeam } from '../queries';
import '../dashboard.css';

/** Tizim holati sahifasi (tz/12 F.8.2) va xodim vazifalari / oylik sahifasi (manba 05: 7.1). */
const SYSTEM_PATH = '/settings/system';
const TASKS_OWNER_PATH = (id: string) => `/tasks?owner=${id}`;
const STAFF_PAY_PATH = (id: string) => `/staff?tab=payroll&xodim=${id}`;

/** Ish stolidagi havolalar (7.5.2 `links`) — sahifasi bor bo'lganlari. «Suhbatlar tahlili» 9-modul bilan. */
const LINK_PATHS: Partial<Record<string, string>> = {
  RECEIPT_SEARCH: '/payments',
  SYSTEM_STATUS: SYSTEM_PATH,
};

function isError<T>(b: T | DashboardBlockError | undefined): b is DashboardBlockError {
  return !!b && typeof b === 'object' && 'error' in b;
}

/** Blok xato bergan bo'lsa (7.5.1) — o'sha joyda xato satri, qolgan bloklar ishlaydi. */
function BlockError({ block }: { block: DashboardBlockError }) {
  const { t } = useTranslation('errors');
  return (
    <p className="dash-block-error" role="alert">
      {t(block.error.code, { defaultValue: t('UNKNOWN') })}
    </p>
  );
}

function LinkCard({ to, children }: { to?: string; children: ReactNode }) {
  return to ? (
    <Link to={to} className="dash-card-link">
      {children}
    </Link>
  ) : (
    <div>{children}</div>
  );
}

function Counters({ data }: { data: DashboardResponse }) {
  const { t, i18n } = useTranslation('dashboard');
  const num = (n: number) => formatNumber(n, i18n.language);
  const { tasks, deals, orders } = data;
  return (
    <div className="dash-stats">
      {isError(tasks) ? (
        <BlockError block={tasks} />
      ) : (
        <>
          <LinkCard to="/tasks">
            <StatCard
              label={t('tasks.overdue')}
              value={num(tasks.overdue)}
              tone={tasks.overdue > 0 ? 'attention' : undefined}
            />
          </LinkCard>
          <LinkCard to="/tasks">
            <StatCard label={t('tasks.today')} value={num(tasks.today)} />
          </LinkCard>
          <LinkCard to="/tasks">
            <StatCard label={t('tasks.upcoming')} value={num(tasks.upcoming)} />
          </LinkCard>
        </>
      )}
      {isError(deals) ? (
        <BlockError block={deals} />
      ) : (
        <>
          <LinkCard to="/inbox">
            <StatCard
              label={t('deals.needsReply')}
              value={num(deals.needsReplyCount)}
              tone={deals.needsReplyCount > 0 ? 'attention' : undefined}
            />
          </LinkCard>
          <LinkCard to="/deals/unsorted">
            <StatCard
              label={t('deals.unsorted')}
              value={num(deals.unsortedCount)}
              tone={deals.unsortedCount > 0 ? 'attention' : undefined}
            />
          </LinkCard>
          <LinkCard to="/deals">
            <StatCard label={t('deals.newToday')} value={num(deals.newToday)} />
          </LinkCard>
          <LinkCard>
            <StatCard label={t('deals.wonToday')} value={num(deals.wonToday)} />
          </LinkCard>
        </>
      )}
      {isError(orders) ? (
        <BlockError block={orders} />
      ) : (
        <LinkCard to="/orders">
          <StatCard
            label={t('orders.today')}
            value={num(orders.count)}
            footer={formatMoney(orders.sumUzs, { locale: i18n.language, currency: 'UZS' })}
          />
        </LinkCard>
      )}
    </div>
  );
}

/** Ochiq murojaatlar bosqich bo'yicha (7.5.3): tartib va nom — voronka bosqichlaridan. */
function OpenDeals({ data }: { data: DashboardResponse }) {
  const { t, i18n } = useTranslation('dashboard');
  const segment = useSegment();
  const stages = usePipelineStagesQuery(segment).data ?? [];
  const deals = data.deals;
  if (isError(deals)) return null;
  const count = new Map(deals.byStage.map((s) => [s.stageId, s.count]));
  const rows = [...stages]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      id: s.id,
      name: i18n.language === 'ru' ? s.nameRu || s.nameUz : s.nameUz,
      color: s.color,
      count: count.get(s.id) ?? 0,
    }));
  return (
    <Section
      title={t('deals.open')}
      titleId="dash-open-deals"
      actions={<Link to="/deals">{t('open')}</Link>}
    >
      {rows.length === 0 ? (
        <EmptyState title={t('deals.empty')} />
      ) : (
        <ul className="dash-stages">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="dash-dot" style={{ background: r.color }} aria-hidden="true" />
              <span className="dash-stages__name">{r.name}</span>
              <b>{formatNumber(r.count, i18n.language)}</b>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Tekshiruv qatori matni: nom (`monitor:checks.*`) va sabab (`monitor:codes.*`, `params` bilan). */
function useCheckText() {
  const { t } = useTranslation('monitor');
  return (i: StatusItem) => ({
    name: `${t(`checks.${i.key.replace(/\./g, '_')}`, { defaultValue: i.key })}${i.subject ? ` · ${i.subject}` : ''}`,
    reason: t(`codes.${i.code}`, { ...(i.params ?? {}), defaultValue: i.code }),
  });
}

/** Tizim holati kartochkasi (admin, 7.5.2 `system`, manba 01: 7): bosilsa sahifa ochiladi. */
function SystemCard({ data }: { data: DashboardResponse }) {
  const { t } = useTranslation(['dashboard', 'monitor']);
  const text = useCheckText();
  const sys = data.system;
  if (!sys) return null;
  return (
    <Section
      title={t('dashboard:system.title')}
      titleId="dash-system"
      actions={<Link to={SYSTEM_PATH}>{t('dashboard:open')}</Link>}
    >
      {isError(sys) ? (
        <BlockError block={sys} />
      ) : sys.crit + sys.warn === 0 ? (
        <p className="dash-system-ok" data-status="OK">
          {t('dashboard:system.ok')}
        </p>
      ) : (
        <ul className="dash-system">
          {sys.top.map((i) => {
            const x = text(i);
            return (
              <li key={`${i.key}#${i.subject}`} data-status={i.status}>
                <span
                  className="dash-dot"
                  data-status={i.status}
                  title={t(`monitor:status.${i.status}`)}
                  aria-label={t(`monitor:status.${i.status}`)}
                  role="img"
                />
                <span>{x.name}</span>
                <span className="dash-muted">{x.reason}</span>
              </li>
            );
          })}
        </ul>
      )}
      {!isError(sys) && sys.stale && (
        <p className="dash-block-error" role="alert">
          {t('monitor:stale')}
        </p>
      )}
    </Section>
  );
}

function Links({ data }: { data: DashboardResponse }) {
  const { t } = useTranslation('dashboard');
  const links = data.links;
  if (!links || isError(links)) return null;
  const items = links.flatMap((k) => {
    const to = LINK_PATHS[k];
    return to ? [{ k, to }] : [];
  });
  if (items.length === 0) return null;
  return (
    <nav className="dash-links" aria-label={t('links.label')}>
      {items.map((i) => (
        <Link key={i.k} to={i.to} className="dash-link">
          {t(`links.${i.k}`)}
        </Link>
      ))}
    </nav>
  );
}

/** Jamoa holati (manba 05: 7.1, tz/09 7.5.4). Qator bosilsa — xodimning oylik sahifasi. */
function Team() {
  const { t, i18n } = useTranslation('dashboard');
  const navigate = useNavigate();
  const team = useDashboardTeam();
  const num = (n: number) => formatNumber(n, i18n.language);
  const columns: TableColumn<DashboardTeamRow>[] = [
    { key: 'name', header: t('team.name'), cell: (r) => r.name },
    {
      key: 'today',
      header: t('team.today'),
      cell: (r) =>
        r.attendance ? (
          <span className="dash-att" data-state={r.attendance.state}>
            {t(`team.attendance.${r.attendance.state}`)}
            {r.attendance.lateMinutes
              ? ` · ${t('team.late', { n: num(r.attendance.lateMinutes) })}`
              : ''}
          </span>
        ) : (
          '—'
        ),
    },
    { key: 'replies', header: t('team.replies'), cell: (r) => num(r.replies) },
    { key: 'calls', header: t('team.calls'), cell: (r) => num(r.calls) },
    { key: 'clients', header: t('team.clients'), cell: (r) => num(r.openDeals) },
    {
      key: 'overdue',
      header: t('team.overdue'),
      cell: (r) =>
        r.overdueTasks > 0 ? (
          <Link
            to={TASKS_OWNER_PATH(r.userId)}
            className="dash-overdue"
            onClick={(e) => e.stopPropagation()}
          >
            {num(r.overdueTasks)}
          </Link>
        ) : (
          num(0)
        ),
    },
    {
      key: 'sales',
      header: t('team.sales'),
      cell: (r) =>
        `${formatMoney(r.salesSumUzs, { locale: i18n.language, currency: 'UZS' })} · ${num(r.salesCount)}`,
    },
  ];
  return (
    <Section title={t('team.title')} titleId="dash-team" flush>
      {team.isPending ? (
        <SkeletonGroup>
          <Skeleton shape="block" height={160} />
        </SkeletonGroup>
      ) : team.isError ? (
        <ErrorState message={errorMessage(team.error)} onRetry={() => void team.refetch()} />
      ) : (
        <Table
          columns={columns}
          rows={team.data.items}
          rowKey={(r) => r.userId}
          aria-label={t('team.title')}
          empty={t('team.empty')}
          onRowClick={(r) => void navigate(STAFF_PAY_PATH(r.userId))}
        />
      )}
    </Section>
  );
}

/**
 * `/` — Ish stoli (tz/09 7.5, manba 05: 7.1, 01: 7). Operator / optom menejer — o'z vazifalari,
 * mijozlari va savdosi; admin — segmentdagi hammasi, tizim holati kartochkasi, havolalar va jamoa
 * jadvali.
 */
export default function DashboardPage() {
  const dash = useDashboard();
  const canTeam = usePermission('dashboard.team');
  if (dash.isPending) {
    return (
      <SkeletonGroup gap={16}>
        <SkeletonCards count={8} height={96} />
        <Skeleton shape="block" height={220} />
      </SkeletonGroup>
    );
  }
  if (dash.isError) {
    return <ErrorState message={errorMessage(dash.error)} onRetry={() => void dash.refetch()} />;
  }
  const data = dash.data;
  return (
    <Reveal className="dash-page">
      <Counters data={data} />
      <Links data={data} />
      <div className="dash-grid">
        <OpenDeals data={data} />
        <SystemCard data={data} />
      </div>
      {canTeam && <Team />}
    </Reveal>
  );
}
