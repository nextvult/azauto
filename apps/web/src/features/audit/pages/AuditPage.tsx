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
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Refreshing,
  Reveal,
  SkeletonTable,
  Table,
  type TableColumn,
  usePresenceValue,
} from '@/ui';
import { AuditDetail } from '../components/AuditDetail';
import { hasDetail } from '../detail';
import { AuditFilters } from '../components/AuditFilters';
import { AuditIcon } from '../icons';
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
  const { t } = useTranslation(['audit', 'shell']);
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

  /** Tafsilot oynasi (Dialog): qator ichida ochilmaydi — jadval qatori balandligi o'zgarmaydi. */
  const [detailId, setDetailId] = useState<string | null>(null);
  // Yopilayotgan oyna (chiqish animatsiyasi) oxirgi yozuvni ko'rsatib turadi.
  const detailEntry = detailId ? items.find((e) => e.id === detailId) : undefined;
  const { value: shownEntry, open: detailOpen } = usePresenceValue(detailEntry ?? null);
  const actionLabel = (e: AuditEntry) =>
    isKnownAction(e.action) ? t(`actions.${e.action}`) : e.action;

  /**
   * E-04: «Obyekt» ustunida UUID/xom kalit o'rniga nom — frontend biladiganlari: xodim (ro'yxatdan),
   * savdo turi (voronka, taqsimlash), sozlama kaliti. Qolganlari (lid manbai, sessiya) uchun backend
   * yorliq bermaydi — ID ko'rinadi.
   */
  const entityName = (e: AuditEntry): string | null => {
    const id = e.entityId;
    if (!id) return null;
    if (e.entityType === 'User') return actorNames.get(id) ?? null;
    if (id === 'RETAIL' || id === 'WHOLESALE') return t(`shell:segment.${id}`);
    if (e.entityType === 'Setting') {
      const [key = id, scope] = id.split(/[|:]/);
      const label = t(`settingKeys.${key}`, { defaultValue: key });
      return scope === 'RETAIL' || scope === 'WHOLESALE'
        ? `${label} · ${t(`shell:segment.${scope}`)}`
        : label;
    }
    return null;
  };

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
      cell: (e) => {
        const name = entityName(e);
        return (
          <>
            <div>
              {isKnownEntityType(e.entityType) ? t(`entities.${e.entityType}`) : e.entityType}
            </div>
            {name ? (
              <span className="audit-entity-name" title={e.entityId ?? undefined}>
                {name}
              </span>
            ) : (
              e.entityId && <code className="audit-code audit-entity-id">{e.entityId}</code>
            )}
          </>
        );
      },
    },
    {
      key: 'detail',
      header: t('columns.detail'),
      cell: (e) => {
        if (!hasDetail(e)) return <span aria-hidden>—</span>;
        return (
          <Button
            variant="ghost"
            data-size="sm"
            aria-haspopup="dialog"
            aria-label={t('detail.showFor', { action: actionLabel(e) })}
            onClick={() => setDetailId(e.id)}
          >
            {t('detail.show')}
          </Button>
        );
      },
    },
  ];

  const filtered = hasActiveFilters(filters);
  const firstLoadFailed = query.isError && items.length === 0;

  return (
    <section className="audit-page settings-card" aria-labelledby="audit-title">
      <header className="settings-card__head">
        <div className="settings-card__heading">
          <h2 id="audit-title" className="settings-card__title">
            <AuditIcon name="history" />
            {t('journal')}
          </h2>
          <p className="settings-card__hint">{t('journalHint')}</p>
        </div>
      </header>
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
        <SkeletonTable rows={8} columns={5} rowHeight={75} header label={t('loading')} />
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
      <Dialog
        open={detailOpen}
        onClose={() => setDetailId(null)}
        size="lg"
        title={t('detail.title')}
        description={
          shownEntry
            ? `${actionLabel(shownEntry)} · ${formatDate(shownEntry.createdAt, { locale, timeZone, style: 'datetime' })}`
            : undefined
        }
        footer={<Button onClick={() => setDetailId(null)}>{t('detail.hide')}</Button>}
      >
        {shownEntry && <AuditDetail entry={shownEntry} />}
      </Dialog>
    </section>
  );
}
