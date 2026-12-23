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
  CountUp,
  ErrorState,
  ListRow,
  Reveal,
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

/** Tizim holati kartochkasi chiziladimi (muammo bo'lsa yoki ma'lumot eskirgan bo'lsa). */
function systemNeedsAttention(data: DashboardResponse): boolean {
  const sys = data.system;
  if (!sys) return false;
  return isError(sys) || sys.crit + sys.warn > 0 || sys.stale;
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

/** Ramkasiz bo'lim: sarlavha (13/600) + mazmun; `aside` — sarlavha o'ngidagi sanoq yoki havola. */
function Block({
  id,
  title,
  aside,
  className,
  children,
}: {
  id: string;
  title: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={className ? `dash-block ${className}` : 'dash-block'} aria-labelledby={id}>
      <header className="dash-block__head">
        <h2 id={id}>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** «so'm» birligini qiymatdan ajratadi (KPI: raqam katta, birlik xira). */
function splitMoney(v: string, locale: string): { value: string; unit?: string } {
  const s = formatMoney(v, { locale, currency: 'UZS' });
  const i = s.lastIndexOf('\u00a0');
  return i > 0 ? { value: s.slice(0, i), unit: s.slice(i + 1) } : { value: s };
}

/**
 * «Navbat» (Pipedrive «Focus»): muddati o'tgan va bugungi vazifalar, javob kutayotgan suhbatlar,
 * olinmagan murojaatlar, keyingi kunlar — har biri bitta qator, bosilsa o'sha joyga. Nol qatorlar
 * chizilmaydi; hammasi nol bo'lsa blok ham yo'q.
 */
function hasQueue(data: DashboardResponse): boolean {
  const { tasks, deals } = data;
  if (isError(tasks) || isError(deals)) return true;
  return (
    tasks.overdue + tasks.today + tasks.upcoming + deals.needsReplyCount + deals.unsortedCount > 0
  );
}

function Queue({ data, aside }: { data: DashboardResponse; aside?: ReactNode }) {
  const { t, i18n } = useTranslation('dashboard');
  const num = (n: number) => formatNumber(n, i18n.language);
  const { tasks, deals } = data;
  const rows: { key: string; to: string; label: string; n: number; urgent?: boolean }[] = [];
  if (!isError(tasks)) {
    rows.push({
      key: 'overdue',
      to: '/tasks',
      label: t('tasks.overdue'),
      n: tasks.overdue,
      urgent: true,
    });
    rows.push({ key: 'today', to: '/tasks', label: t('tasks.today'), n: tasks.today });
  }
  if (!isError(deals)) {
    rows.push({
      key: 'reply',
      to: '/inbox',
      label: t('deals.needsReply'),
      n: deals.needsReplyCount,
      urgent: true,
    });
    rows.push({
      key: 'unsorted',
      to: '/deals/unsorted',
      label: t('deals.unsorted'),
      n: deals.unsortedCount,
    });
  }
  if (!isError(tasks))
    rows.push({ key: 'upcoming', to: '/tasks', label: t('tasks.upcoming'), n: tasks.upcoming });
  const shown = rows.filter((r) => r.n > 0);
  const errors = [tasks, deals].filter(isError);
  if (!hasQueue(data)) return null;
  return (
    <Block id="dash-queue" title={t('queue.title')} aside={aside}>
      {errors.map((e, i) => (
        <BlockError key={i} block={e} />
      ))}
      {shown.length > 0 && (
        <div className="dash-queue">
          {shown.map((r) => (
            <ListRow
              key={r.key}
              to={r.to}
              density="compact"
              title={r.label}
              meta={
                <span className="dash-queue__n" data-urgent={r.urgent ? '' : undefined}>
                  {num(r.n)}
                </span>
              }
            />
          ))}
        </div>
      )}
    </Block>
  );
}

function Kpi({
  to,
  label,
  value,
  unit,
  zero,
}: {
  to?: string;
  label: string;
  value: ReactNode;
  unit?: string | undefined;
  /** Nol — qiymat xira (ko'z uchun signal emas). */
  zero?: boolean;
}) {
  const card = (
    <StatCard
      className={zero ? 'dash-kpi dash-kpi--zero' : 'dash-kpi'}
      label={label}
      value={value}
      {...(unit !== undefined ? { unit } : {})}
    />
  );
  return to ? (
    <Link to={to} className="dash-card-link">
      {card}
    </Link>
  ) : (
    card
  );
}

/** 4 ta ko'rsatkich (bugun): yangi murojaat, sotildi, buyurtmalar, sotuv summasi. */
function Kpis({ data, aside }: { data: DashboardResponse; aside?: ReactNode }) {
  const { t, i18n } = useTranslation('dashboard');
  const num = (n: number) => formatNumber(n, i18n.language);
  const { deals, orders } = data;
  const sum = isError(orders) ? null : splitMoney(orders.sumUzs, i18n.language);
  return (
    <Block id="dash-kpis" title={t('kpi.label')} aside={aside}>
      <div className="dash-kpis">
        {isError(deals) ? (
          <BlockError block={deals} />
        ) : (
          <>
            <Kpi
              to="/deals"
              label={t('kpi.newDeals')}
              value={<CountUp value={deals.newToday} format={num} />}
              zero={deals.newToday === 0}
            />
            <Kpi
              label={t('kpi.won')}
              value={<CountUp value={deals.wonToday} format={num} />}
              zero={deals.wonToday === 0}
            />
          </>
        )}
        {isError(orders) ? (
          <BlockError block={orders} />
        ) : (
          <>
            <Kpi
              to="/orders"
              label={t('orders.today')}
              value={<CountUp value={orders.count} format={num} />}
              zero={orders.count === 0}
            />
            <Kpi
              to="/orders"
              label={t('kpi.sales')}
              value={
                <CountUp
                  value={Math.round(Number(orders.sumUzs))}
                  format={(n) => splitMoney(String(n), i18n.language).value}
                />
              }
              unit={sum?.unit}
              zero={Number(orders.sumUzs) === 0}
            />
          </>
        )}
      </div>
    </Block>
  );
}

/**
 * Ochiq murojaatlar bosqich bo'yicha (7.5.3): gorizontal barlar, tartib va nom — voronka
 * bosqichlaridan. Hammasi nol bo'lsa chizilmaydi.
 */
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
  const total = rows.reduce((a, r) => a + r.count, 0);
  if (total === 0) return null;
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <Block
      id="dash-open-deals"
      title={t('deals.open')}
      aside={
        <Link to="/deals" className="dash-block__link">
          {formatNumber(total, i18n.language)}
        </Link>
      }
    >
      <ul className="dash-bars">
        {rows.map((r) => (
          <li key={r.id} data-zero={r.count === 0 ? '' : undefined}>
            <span className="dash-bars__name" title={r.name}>
              <span className="dash-dot" style={{ background: r.color }} aria-hidden="true" />
              <span className="dash-bars__text">{r.name}</span>
            </span>
            <span className="dash-bars__track" aria-hidden="true">
              <span className="dash-bars__fill" style={{ width: `${(r.count / max) * 100}%` }} />
            </span>
            <b>{formatNumber(r.count, i18n.language)}</b>
          </li>
        ))}
      </ul>
    </Block>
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

/**
 * Tizim holati (admin, 7.5.2 `system`, manba 01: 7): faqat muammo bo'lsa chiziladi; hammasi joyida
 * bo'lsa — sahifa tepasidagi «Tizim holati» havolasi yetarli.
 */
function SystemCard({ data }: { data: DashboardResponse }) {
  const { t } = useTranslation(['dashboard', 'monitor']);
  const text = useCheckText();
  const sys = data.system;
  if (!sys || !systemNeedsAttention(data)) return null;
  return (
    <Block
      id="dash-system"
      title={t('dashboard:system.title')}
      aside={
        <Link to={SYSTEM_PATH} className="dash-block__link">
          {t('dashboard:open')}
        </Link>
      }
    >
      {isError(sys) ? (
        <BlockError block={sys} />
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
                <span className="dash-system__name">{x.name}</span>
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
    </Block>
  );
}

/** Havolalar (7.5.2 `links`) — sahifasi borlari; tizim holati kartasi chizilsa u takrorlanmaydi. */
function linkItems(data: DashboardResponse): { k: string; to: string }[] {
  const links = data.links;
  if (!links || isError(links)) return [];
  const systemShown = systemNeedsAttention(data);
  return links.flatMap((k) => {
    const to = LINK_PATHS[k];
    if (!to || (k === 'SYSTEM_STATUS' && systemShown)) return [];
    return [{ k, to }];
  });
}

/** Havolalar — sahifa tepasida, o'ngda (`PageHeader actions`). */
function Links({ items }: { items: { k: string; to: string }[] }) {
  const { t } = useTranslation('dashboard');
  return (
    <nav className="dash-links" aria-label={t('links.label')}>
      {items.map((i) => (
        <Link key={i.k} to={i.to} className="ui-button" data-variant="secondary" data-size="sm">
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
    { key: 'name', header: t('team.name'), primary: true, cell: (r) => r.name },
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
    {
      key: 'replies',
      header: t('team.replies'),
      align: 'end',
      hideOnMobile: true,
      cell: (r) => num(r.replies),
    },
    {
      key: 'calls',
      header: t('team.calls'),
      align: 'end',
      hideOnMobile: true,
      cell: (r) => num(r.calls),
    },
    {
      key: 'clients',
      header: t('team.clients'),
      align: 'end',
      hideOnMobile: true,
      cell: (r) => num(r.openDeals),
    },
    {
      key: 'overdue',
      header: t('team.overdue'),
      align: 'end',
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
      align: 'end',
      hideOnMobile: true,
      cell: (r) => num(r.salesCount),
    },
    {
      key: 'sum',
      header: t('team.sum'),
      align: 'end',
      hideOnMobile: true,
      cell: (r) =>
        Number(r.salesSumUzs) > 0
          ? formatMoney(r.salesSumUzs, { locale: i18n.language, currency: 'UZS' })
          : '—',
    },
  ];
  return (
    <Block id="dash-team" title={t('team.title')}>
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
          density="compact"
          mobile="cards"
          onRowClick={(r) => void navigate(STAFF_PAY_PATH(r.userId))}
        />
      )}
    </Block>
  );
}

/**
 * `/` — Ish stoli (tz/09 7.5, manba 05: 7.1, 01: 7). Tartib (Pipedrive «Focus»): navbat
 * (muddati o'tgan / bugungi ishlar), 4 ta bugungi ko'rsatkich, ochiq murojaatlar bosqich bo'yicha,
 * admin uchun tizim holati (faqat muammo bo'lsa) va jamoa jadvali. Ma'lumoti yo'q blok chizilmaydi.
 */
export default function DashboardPage() {
  const dash = useDashboard();
  const canTeam = usePermission('dashboard.team');
  if (dash.isPending) {
    return (
      <SkeletonGroup gap={16}>
        <Skeleton shape="block" height={132} />
        <SkeletonCards count={4} height={84} />
        <Skeleton shape="block" height={220} />
      </SkeletonGroup>
    );
  }
  if (dash.isError) {
    return <ErrorState message={errorMessage(dash.error)} onRetry={() => void dash.refetch()} />;
  }
  const data = dash.data;
  const links = linkItems(data);
  // Havolalar birinchi blok sarlavhasi qatorida, o'ngda (alohida qator olmaydi).
  const linksEl = links.length > 0 ? <Links items={links} /> : undefined;
  const queue = hasQueue(data);
  return (
    <Reveal className="dash-page">
      <Queue data={data} aside={queue ? linksEl : undefined} />
      <Kpis data={data} aside={queue ? undefined : linksEl} />
      <div className="dash-grid">
        <OpenDeals data={data} />
        <SystemCard data={data} />
      </div>
      {canTeam && <Team />}
    </Reveal>
  );
}
