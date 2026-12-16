import { settingDefault } from '@azauto/shared';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { usePermission } from '@/auth/usePermission';
import { formatDate } from '@/lib/format';
import { useInfiniteScroll } from '@/lib/infinite';
import {
  Button,
  EmptyState,
  ErrorState,
  Refreshing,
  Reveal,
  SkeletonTable,
  Table,
  type TableColumn,
} from '@/ui';
import { InterventionFilters } from '../components/InterventionFilters';
import { AuditIcon } from '../icons';
import '../audit.css';
import {
  hasInterventionFilters,
  parseInterventionFilters,
  serializeInterventionFilters,
  toInterventionRequest,
  type InterventionEntry,
  type InterventionFilterState,
} from '../interventions';
import { useAuditActors, useInterventionsList } from '../queries';

/** `mm:ss` (soatdan oshsa `h:mm:ss`). */
function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * `/settings/interventions` — Aralashuvlar jurnali (manba 01-4.8, 05-7.4; TZ 2.8.7).
 * Ustunlar manbadagidek: vaqt · xodim · harakat · mijoz · mas'ul · sabab · nima yozdi/gaplashdi.
 * Manbadagi «oxirgi 300 ta» o'rniga kursor bilan sahifalanadi va filtrlanadi (TZ 2.8.7).
 */
export default function InterventionsPage() {
  const { t } = useTranslation('interventions');
  const { locale } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseInterventionFilters(searchParams), [searchParams]);

  const canReadBasic = usePermission('users.readBasic');
  const canReadFull = usePermission('users.read');
  const canReadUsers = canReadBasic || canReadFull;
  const usersQuery = useAuditActors(canReadUsers);
  const users = canReadUsers ? (usersQuery.data ?? []) : null;

  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const reasons =
    settings.data?.['messages.interventionReasons'] ??
    settingDefault('messages.interventionReasons');
  const reasonLabel = useMemo(() => {
    const map = new Map(reasons.map((r) => [r.code, locale === 'ru' ? r.nameRu : r.nameUz]));
    return (code: string) => map.get(code);
  }, [reasons, locale]);

  const requestFilters = useMemo(
    () => toInterventionRequest(filters, timeZone),
    [filters, timeZone],
  );
  const { query, items } = useInterventionsList(requestFilters, settings.status !== 'pending');

  const update = useCallback(
    (patch: Partial<InterventionFilterState>) => {
      setSearchParams(
        (prev) => serializeInterventionFilters({ ...parseInterventionFilters(prev), ...patch }),
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const reset = () => setSearchParams(new URLSearchParams(), { replace: true });

  const sentinelRef = useInfiniteScroll({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  });

  const columns: TableColumn<InterventionEntry>[] = [
    {
      key: 'time',
      header: t('columns.time'),
      cell: (e) => (
        <time dateTime={e.createdAt}>
          {formatDate(e.createdAt, { locale, timeZone, style: 'datetime' })}
        </time>
      ),
    },
    {
      key: 'user',
      header: t('columns.user'),
      cell: (e) => <span className="audit-nowrap">{e.user.name ?? t('user.unknown')}</span>,
    },
    {
      key: 'kind',
      header: t('columns.kind'),
      // Maket: belgi + kulrang matn (badge emas)
      cell: (e) => (
        <span className="audit-kind">
          <AuditIcon name={e.kind === 'CALL' ? 'bell' : 'chat'} />
          {t(`kind.${e.kind}`)}
        </span>
      ),
    },
    {
      key: 'client',
      header: t('columns.client'),
      cell: (e) => {
        // Joriy segmentda topilmagan mijoz (boshqa bo'lim yoki o'chirilgan): havola 404 beradi.
        if (e.client.number === null) {
          return <span className="audit-muted">{t('client.unavailable')}</span>;
        }
        const number = t('client.number', { number: e.client.number });
        const name = e.client.name ?? number;
        return (
          <>
            <Link
              className="audit-client"
              to={`/clients/${e.client.id}`}
              aria-label={t('client.open', { name })}
            >
              {name}
            </Link>
            {e.client.name && <span className="audit-entity-id">{number}</span>}
          </>
        );
      },
    },
    {
      key: 'owner',
      header: t('columns.owner'),
      cell: (e) => <span className="audit-nowrap">{e.owner.name ?? t('user.unknown')}</span>,
    },
    {
      key: 'reason',
      header: t('columns.reason'),
      cell: (e) => {
        if (!e.reasonCode) return <span className="audit-muted">{t('reason.none')}</span>;
        const label = reasonLabel(e.reasonCode);
        return (
          <>
            <div>{label ?? <code className="audit-code">{e.reasonCode}</code>}</div>
            {e.comment && <div className="audit-comment">{e.comment}</div>}
          </>
        );
      },
    },
    {
      key: 'content',
      header: t('columns.content'),
      cell: (e) => {
        if (e.kind === 'CALL') {
          return e.callDurationSec != null
            ? t('content.call', { duration: formatDuration(e.callDurationSec) })
            : t('content.callNoDuration');
        }
        return (
          <>
            <div className="audit-text">
              {e.firstText ?? <span className="audit-muted">{t('content.noText')}</span>}
            </div>
            {e.messageCount > 1 && (
              <span className="audit-entity-id">
                {t('content.messages', { count: e.messageCount })}
              </span>
            )}
          </>
        );
      },
    },
  ];

  const filtered = hasInterventionFilters(filters);
  const firstLoadFailed = query.isError && items.length === 0;

  return (
    <section className="audit-page settings-card" aria-labelledby="interventions-title">
      <header className="settings-card__head">
        <div className="settings-card__heading">
          <h2 id="interventions-title" className="settings-card__title">
            <AuditIcon name="shield" />
            {t('journal')}
          </h2>
          <p className="settings-card__hint">{t('journalHint')}</p>
        </div>
      </header>
      <InterventionFilters
        value={filters}
        users={users}
        onChange={update}
        onReset={reset}
        canReset={filtered}
      />
      {query.isPending || (settings.status === 'pending' && !query.data) ? (
        <SkeletonTable rows={6} columns={7} rowHeight={80} header label={t('loading')} />
      ) : firstLoadFailed ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        // Filtr almashganda eski jadval qoladi (`keepPreviousData`), ustida yengil belgi.
        <Refreshing busy={query.isPlaceholderData}>
          <Reveal className="audit-scroll">
            <Table
              columns={columns}
              rows={items}
              rowKey={(e) => e.id}
              aria-label={t('title')}
              empty={
                <EmptyState
                  title={filtered ? t('empty.filtered') : t('empty.title')}
                  description={filtered ? t('empty.filteredHint') : t('empty.hint')}
                  action={
                    filtered ? (
                      <Button variant="secondary" onClick={reset}>
                        {t('filters.reset')}
                      </Button>
                    ) : undefined
                  }
                />
              }
            />
          </Reveal>
          {query.isError && (
            <ErrorState
              message={errorMessage(query.error)}
              onRetry={() => void query.fetchNextPage()}
            />
          )}
          {query.hasNextPage && (
            <div ref={sentinelRef} className="audit-more">
              <Button
                variant="secondary"
                loading={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {t('loadMore')}
              </Button>
            </div>
          )}
        </Refreshing>
      )}
    </section>
  );
}
