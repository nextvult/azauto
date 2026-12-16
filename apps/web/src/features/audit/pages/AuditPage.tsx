import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { settingDefault } from '@azauto/shared';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { usePermission } from '@/auth/usePermission';
import { formatDate } from '@/lib/format';
import { useInfiniteScroll } from '@/lib/infinite';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { Button, EmptyState, ErrorState, Spinner, Table, type TableColumn } from '@/ui';
import { AuditDetail } from '../components/AuditDetail';
import { hasDetail } from '../detail';
import { AuditFilters } from '../components/AuditFilters';
import '../audit.css';
import {
  hasActiveFilters,
  parseFilters,
  serializeFilters,
  toRequestFilters,
  type AuditFilterState,
} from '../filters';
import { useAuditActors, useAuditList } from '../queries';
import { isKnownAction, isKnownEntityType, type AuditEntry } from '../types';

const ENTITY_ID_DEBOUNCE_MS = 400;

/** F.8.1 `/settings/audit` — texnik audit jurnali (TZ 0.8, `audit.read`). Aralashuvlar jurnali — `InterventionsPage`. */
export default function AuditPage() {
  const { t } = useTranslation('audit');
  const { locale } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);

  // Xodim filtri/ismi: `GET /users` ruxsati (backend: `users.read` yoki `users.readBasic`).
  const canReadBasic = usePermission('users.readBasic');
  const canReadFull = usePermission('users.read');
  const canReadUsers = canReadBasic || canReadFull;
  const actorsQuery = useAuditActors(canReadUsers);
  const actors = canReadUsers ? (actorsQuery.data ?? []) : null;
  const actorNames = useMemo(
    () => new Map((actorsQuery.data ?? []).map((a) => [a.id, a.name])),
    [actorsQuery.data],
  );

  // Vaqt zonasi — kompaniya sozlamasidan (brauzernikidan emas). Sana filtri ham shu zonada.
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const requestFilters = useMemo(() => toRequestFilters(filters, timeZone), [filters, timeZone]);
  const { query, items } = useAuditList(requestFilters, settings.status !== 'pending');

  const update = useCallback(
    (patch: Partial<AuditFilterState>) => {
      setSearchParams((prev) => serializeFilters({ ...parseFilters(prev), ...patch }), {
        replace: true,
      });
    },
    [setSearchParams],
  );

  // Obyekt ID: matn kiritilganda URL kechikib yangilanadi.
  const [entityIdInput, setEntityIdInput] = useState(filters.entityId ?? '');
  const debouncedEntityId = useDebouncedValue(entityIdInput.trim(), ENTITY_ID_DEBOUNCE_MS);
  useEffect(() => {
    if (debouncedEntityId !== (parseFilters(searchParams).entityId ?? '')) {
      update({ entityId: debouncedEntityId || undefined });
    }
    // searchParams ataylab yo'q: faqat kiritilgan matn o'zgarganda URL yoziladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedEntityId]);

  const reset = () => {
    setEntityIdInput('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const sentinelRef = useInfiniteScroll({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  });

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const columns: TableColumn<AuditEntry>[] = [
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
      key: 'actor',
      header: t('columns.actor'),
      cell: (e) =>
        e.actorId === null
          ? t('actor.none')
          : (actorNames.get(e.actorId) ?? <span title={e.actorId}>{t('actor.unknown')}</span>),
    },
    {
      key: 'action',
      header: t('columns.action'),
      cell: (e) =>
        isKnownAction(e.action) ? (
          t(`actions.${e.action}`)
        ) : (
          <code className="audit-code">{e.action}</code>
        ),
    },
    {
      key: 'entity',
      header: t('columns.entity'),
      cell: (e) => (
        <>
          <div>
            {isKnownEntityType(e.entityType) ? t(`entities.${e.entityType}`) : e.entityType}
          </div>
          {e.entityId && <code className="audit-code audit-entity-id">{e.entityId}</code>}
        </>
      ),
    },
    {
      key: 'detail',
      header: t('columns.detail'),
      cell: (e) => {
        if (!hasDetail(e)) return <span aria-hidden>—</span>;
        const open = expanded.has(e.id);
        return (
          <>
            <Button
              variant="ghost"
              data-size="sm"
              aria-expanded={open}
              aria-label={t(open ? 'detail.hideFor' : 'detail.showFor', {
                action: isKnownAction(e.action) ? t(`actions.${e.action}`) : e.action,
              })}
              onClick={() => toggle(e.id)}
            >
              {open ? t('detail.hide') : t('detail.show')}
            </Button>
            {open && <AuditDetail entry={e} />}
          </>
        );
      },
    },
  ];

  const filtered = hasActiveFilters(filters);
  const firstLoadFailed = query.isError && items.length === 0;

  return (
    <section aria-label={t('title')} className="audit-page settings-stack">
      <AuditFilters
        value={filters}
        actors={actors}
        entityIdInput={entityIdInput}
        onEntityIdInput={setEntityIdInput}
        onChange={update}
        onReset={reset}
        canReset={filtered || entityIdInput !== ''}
      />

      {query.isPending || (settings.status === 'pending' && !query.data) ? (
        <Spinner label={t('loading')} />
      ) : firstLoadFailed ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <div className="audit-scroll">
            <Table
              columns={columns}
              rows={items}
              rowKey={(e) => e.id}
              caption={t('title')}
              empty={
                <EmptyState
                  title={filtered ? t('empty.filtered') : t('empty.title')}
                  description={filtered ? t('empty.filteredHint') : undefined}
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
          </div>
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
        </>
      )}
    </section>
  );
}
