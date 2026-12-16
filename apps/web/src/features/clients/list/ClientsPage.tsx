import { settingDefault, type ClientTab } from '@azauto/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { Can } from '@/auth/Can';
import { usePermission } from '@/auth/usePermission';
import { formatNumber } from '@/lib/format';
import { useIsMobile } from '@/lib/useIsMobile';
import { useSearchTerm } from '@/lib/useSearchQuery';
import {
  Badge,
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Select,
  Refreshing,
  Skeleton,
  Tabs,
  toast,
} from '@/ui';
import { ClientsIcon } from '../icons';
import type { ClientListFilters } from '../keys';
import { MergeDialog } from '../merge/MergeDialog';
import type { ClientListItem } from '../types';
import '../clients.css';
import { AssignDialog } from './AssignDialog';
import { useClientsBulkActions } from './bulkActions';
import {
  ClientsTable,
  ClientsTableSkeleton,
  type ClientsColumns,
  type ClientsRowStatus,
} from './ClientsTable';
import { saveBlob } from './download';
import {
  isMeaningfulSearch,
  parseClientsUrl,
  serializeClientsUrl,
  toApiSearch,
  type ClientsUrlState,
} from './filters';
import { NewClientDialog } from './NewClientDialog';
import {
  BULK_MAX,
  CLIENTS_PAGE_SIZE,
  canOwnInSegment,
  prefetchClientCard,
  useClientCounts,
  useClientStaff,
  useClientsList,
  useExportClients,
} from './queries';
import { TrashConfirmDialog } from './TrashConfirmDialog';

/**
 * Maket `.mj-turlar`: 5 ta tab. «Tovar so'rovlari» va «Shikoyatlar» ichida holat segmenti
 * (Kutmoqda | Topildi, Ochiq | Hal qilingan) — backend tablari (`CLIENT_TABS`) o'zgarmaydi.
 */
type TabGroup = 'ALL' | 'BOUGHT' | 'NOT_BOUGHT' | 'REQUESTS' | 'COMPLAINTS';
const TAB_GROUPS: readonly TabGroup[] = ['ALL', 'BOUGHT', 'NOT_BOUGHT', 'REQUESTS', 'COMPLAINTS'];
/** Guruhning birinchi (standart) tabi; sanog'i tab yonida ko'rinadi. */
const GROUP_TAB: Record<TabGroup, ClientTab> = {
  ALL: 'ALL',
  BOUGHT: 'BOUGHT',
  NOT_BOUGHT: 'NOT_BOUGHT',
  REQUESTS: 'REQUESTS_PENDING',
  COMPLAINTS: 'COMPLAINTS_OPEN',
};
const SEGMENTS: Partial<Record<TabGroup, readonly [ClientTab, ClientTab]>> = {
  REQUESTS: ['REQUESTS_PENDING', 'REQUESTS_RESOLVED'],
  COMPLAINTS: ['COMPLAINTS_OPEN', 'COMPLAINTS_RESOLVED'],
};
function groupOf(tab: ClientTab): TabGroup {
  if (tab.startsWith('REQUESTS')) return 'REQUESTS';
  if (tab.startsWith('COMPLAINTS')) return 'COMPLAINTS';
  return tab as TabGroup;
}
/** Matnli tablarda qator holati (maket «Holat»: Kutmoqda / Topildi / Ochiq / Hal qilingan). */
const STATUS_TONE: Partial<Record<ClientTab, ClientsRowStatus['tone']>> = {
  REQUESTS_PENDING: 'neutral',
  REQUESTS_RESOLVED: 'success',
  COMPLAINTS_OPEN: 'danger',
  COMPLAINTS_RESOLVED: 'success',
};
const EMPTY_SELECTION: ReadonlyMap<string, ClientListItem> = new Map();
const EXPORT_FILENAME = 'clients.csv';

type DialogKind = 'new' | 'assign' | 'trash' | 'merge' | null;

/** F.8.1 / F.8.7 `/clients` — Mijozlar ro'yxati, tablar, qidiruv va ommaviy amallar. */
export default function ClientsPage() {
  // Til fayli kelguncha sahifa kutadi (Shell Suspense): aks holda tablar avval xom kalit
  // (`tabs.REQUESTS_RESOLVED`) bilan keng chizilib, keyin qisqarib sakraydi (CLS, Yakun-4).
  const { t } = useTranslation('clients', { useSuspense: true });
  const { locale } = useLocale();
  const segment = useSegment();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const mobile = useIsMobile();
  const sectionTitleId = useId();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');

  const canReadAll = usePermission('clients.readAll');
  const canAssign = usePermission('clients.assign');
  const canTrash = usePermission('clients.trash');
  const canMerge = usePermission('clients.merge');
  const canUsersBasic = usePermission('users.readBasic');
  const canUsersFull = usePermission('users.read');
  const canReadUsers = canUsersBasic || canUsersFull;
  // Boshqa modullar qo'shgan ommaviy amallar (masalan «Vazifa qo'yish», `tasks.bulk`).
  const permissions = useAuthStore((st) => st.permissions);
  const allExtraActions = useClientsBulkActions();
  const extraActions = allExtraActions.filter((a) => permissions.has(a.permission));
  const selectable = canAssign || canTrash || canMerge || extraActions.length > 0;

  // --- URL holati (F.8.7: filtrlar URL'da) ---
  const [searchParams, setSearchParams] = useSearchParams();
  const url = useMemo(() => parseClientsUrl(searchParams), [searchParams]);
  const update = useCallback(
    (patch: Partial<ClientsUrlState>) =>
      setSearchParams((prev) => serializeClientsUrl({ ...parseClientsUrl(prev), ...patch }), {
        replace: true,
      }),
    [setSearchParams],
  );

  // F.5.3: qidiruv kamida 2 belgi va 250 ms debounce; qisqasi so'rovga qo'shilmaydi.
  const [searchInput, setSearchInput] = useState(url.q);
  const search = useSearchTerm(searchInput);
  // B-01/B-13: telefon bo'lagi raqamlarga keltiriladi; faqat belgidan iborat matn filtr bo'lmaydi.
  const q = search.enabled ? toApiSearch(search.term) : undefined;
  const searchInvalid = search.enabled && q === undefined;
  const urlQ = url.q;
  useEffect(() => {
    const next = search.term.length >= 2 && isMeaningfulSearch(search.term) ? search.term : '';
    if (next !== urlQ) update({ q: next });
    // URL faqat debounced matn o'zgarganda yoziladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.term]);

  // 1.5: «Mas'ul» filtri faqat `clients.readAll` (operatorda yo'q, URL'dagisi ham e'tiborsiz).
  const ownerId = canReadAll ? url.ownerId : undefined;
  const filters: ClientListFilters = { tab: url.tab, q, ownerId };
  const countFilters = { q, ownerId };

  const { query, items } = useClientsList(filters);
  const counts = useClientCounts(countFilters);
  const staff = useClientStaff(canReadAll && canReadUsers);
  const exporter = useExportClients();

  // --- Tanlash: filtr yoki segment o'zgarsa tanlov o'z-o'zidan bo'shaydi ---
  const selectionSig = JSON.stringify([segment, url.tab, q ?? '', ownerId ?? '']);
  const [selection, setSelection] = useState<{
    sig: string;
    map: ReadonlyMap<string, ClientListItem>;
  }>({ sig: selectionSig, map: EMPTY_SELECTION });
  const selected = selection.sig === selectionSig ? selection.map : EMPTY_SELECTION;
  const selectedIds = useMemo(() => new Set(selected.keys()), [selected]);
  const setSelected = (map: ReadonlyMap<string, ClientListItem>) =>
    setSelection({ sig: selectionSig, map });
  const clearSelection = () => setSelected(EMPTY_SELECTION);

  const onToggle = useCallback(
    (item: ClientListItem) =>
      setSelection((prev) => {
        const base = prev.sig === selectionSig ? prev.map : EMPTY_SELECTION;
        const next = new Map(base);
        if (next.has(item.id)) next.delete(item.id);
        else next.set(item.id, item);
        return { sig: selectionSig, map: next };
      }),
    [selectionSig],
  );
  const onToggleAll = (checked: boolean) =>
    setSelected(checked ? new Map(items.map((i) => [i.id, i])) : EMPTY_SELECTION);

  const onOpen = useCallback((id: string) => void navigate(`/clients/${id}`), [navigate]);
  const onPrefetch = useCallback(
    (id: string) => prefetchClientCard(queryClient, id),
    [queryClient],
  );

  // --- Oynalar ---
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [mergePair, setMergePair] = useState<readonly [ClientListItem, ClientListItem] | null>(
    null,
  );
  const ids = [...selectedIds];

  const openBulk = (kind: 'assign' | 'trash') => {
    if (ids.length > BULK_MAX) {
      toast.error(t('bulk.tooMany', { max: BULK_MAX }));
      return;
    }
    setDialog(kind);
  };
  const openMerge = () => {
    const pair = [...selected.values()];
    const [first, second] = pair;
    if (pair.length !== 2 || !first || !second) {
      toast.info(t('bulk.mergeNeedsTwo'));
      return;
    }
    setMergePair([first, second]);
    setDialog('merge');
  };

  const exportCsv = () =>
    exporter.mutate(filters, {
      onSuccess: (blob) => saveBlob(blob, EXPORT_FILENAME),
      onError: (e) => toast.error(errorMessage(e)),
    });

  // --- Ko'rinish ---
  const group = groupOf(url.tab);
  const tabItems = TAB_GROUPS.map((g) => {
    const n = counts.data?.[GROUP_TAB[g]];
    const attention = g === 'REQUESTS' || g === 'COMPLAINTS';
    return {
      value: g,
      label: t(`groups.${g}`),
      // Maket: kutilayotgan so'rov va ochiq shikoyat sanog'i diqqat rangida.
      // Sanoq kelguncha bo'sh joy band qilinadi (tab kengligi keyin sakramasin, CLS).
      badge:
        n === undefined ? (
          <span className="clients-tab-pending" aria-hidden="true" />
        ) : attention && n > 0 ? (
          <span className="clients-tab-attention">{formatNumber(n, locale)}</span>
        ) : (
          formatNumber(n, locale)
        ),
    };
  });
  const segments = SEGMENTS[group];
  const columns: ClientsColumns = mobile
    ? 'mobile'
    : group === 'REQUESTS'
      ? 'requests'
      : group === 'COMPLAINTS'
        ? 'complaints'
        : 'full';
  const statusTone = STATUS_TONE[url.tab];
  const rowStatus = statusTone ? { label: t(`status.${url.tab}`), tone: statusTone } : undefined;
  const ownerOptions = [
    { value: '', label: t('owner.all') },
    ...(staff.data ?? [])
      .filter((u) => canOwnInSegment(u.role, segment))
      .map((u) => ({ value: u.id, label: u.name })),
  ];
  const filtered = Boolean(q || ownerId);
  const firstLoadFailed = query.isError && items.length === 0;
  const total = counts.data?.[url.tab];

  return (
    <section className="clients-page" aria-label={t('title')}>
      <PageHeader
        icon={<ClientsIcon name="users" size="lg" />}
        title={t('title')}
        description={t('header.description')}
        actions={
          <>
            <Can permission="clients.trash">
              <Link className="ui-button" data-variant="secondary" to="/clients/trash">
                <ClientsIcon name="cart" />
                {t('toolbar.trash')}
              </Link>
            </Can>
            <Can permission="clients.export">
              <Button variant="secondary" loading={exporter.isPending} onClick={exportCsv}>
                {!exporter.isPending && <ClientsIcon name="download" />}
                {t('toolbar.export')}
              </Button>
            </Can>
            <Button variant="primary" onClick={() => setDialog('new')}>
              <ClientsIcon name="userPlus" />
              {t('toolbar.new')}
            </Button>
          </>
        }
      />

      <div className="clients-tabs">
        <span className="clients-tabs__title" aria-hidden="true">
          <ClientsIcon name="users" />
          {t('tabsTitle')}
        </span>
        <Tabs
          items={tabItems}
          value={group}
          onChange={(g) => update({ tab: GROUP_TAB[g] })}
          label={t('tabsLabel')}
          variant="pills"
          framed
        />
      </div>

      <div className="clients-filters">
        <span className="clients-filters__label" aria-hidden="true">
          <ClientsIcon name="filter" />
          {t('filter.label')}
        </span>
        <div className="clients-filters__search">
          <Field
            label={t('search.label')}
            hint={t('search.hint')}
            error={searchInvalid ? t('search.meaningless') : undefined}
          >
            {(control) => (
              <span className="clients-search">
                <ClientsIcon name="search" />
                <Input
                  {...control}
                  type="search"
                  value={searchInput}
                  placeholder={t('search.placeholder')}
                  onChange={(e) => setSearchInput(e.currentTarget.value)}
                />
              </span>
            )}
          </Field>
        </div>
        {canReadAll && canReadUsers && (
          <div className="clients-filters__owner">
            <Field label={t('owner.label')}>
              <Select
                value={ownerId ?? ''}
                options={ownerOptions}
                onChange={(e) => update({ ownerId: e.currentTarget.value || undefined })}
              />
            </Field>
          </div>
        )}
      </div>

      {selectable && selected.size > 0 && (
        <div className="clients-bulk" role="region" aria-label={t('bulk.label')}>
          <span role="status" className="clients-bulk__count">
            {t('bulk.selected', { count: selected.size })}
          </span>
          <span className="clients-bulk__actions">
            <Can permission="clients.assign">
              <Button variant="ghost" size="sm" onClick={() => openBulk('assign')}>
                <ClientsIcon name="user" />
                {t('bulk.assign')}
              </Button>
            </Can>
            <Can permission="clients.merge">
              <Button variant="ghost" size="sm" onClick={openMerge}>
                <ClientsIcon name="link" />
                {t('bulk.merge')}
              </Button>
            </Can>
            {extraActions.map(({ key, Component }) => (
              <Component key={key} clientIds={ids} onDone={clearSelection} />
            ))}
            <Can permission="clients.trash">
              <Button variant="danger-soft" size="sm" onClick={() => openBulk('trash')}>
                <ClientsIcon name="cart" />
                {t('bulk.trash')}
              </Button>
            </Can>
            <Button
              variant="ghost"
              size="sm"
              data-icon-only=""
              aria-label={t('bulk.clear')}
              onClick={clearSelection}
            >
              <ClientsIcon name="close" />
            </Button>
          </span>
        </div>
      )}

      <section className="clients-section" aria-labelledby={sectionTitleId}>
        <header className="clients-section__head">
          <span className="clients-section__icon" aria-hidden="true">
            <ClientsIcon
              name={group === 'REQUESTS' ? 'catalog' : group === 'COMPLAINTS' ? 'warning' : 'users'}
            />
          </span>
          <div className="clients-section__title">
            <h3 id={sectionTitleId}>
              {t(`section.title.${url.tab}`)}
              {total !== undefined && (
                <Badge tone={url.tab === 'COMPLAINTS_OPEN' && total > 0 ? 'danger' : 'neutral'}>
                  {segments
                    ? t(`section.badge.${url.tab}`, {
                        count: total,
                        n: formatNumber(total, locale),
                      })
                    : formatNumber(total, locale)}
                </Badge>
              )}
            </h3>
            <p>
              {group === 'REQUESTS'
                ? t('section.requestsHint')
                : group === 'COMPLAINTS'
                  ? t('section.complaintsHint')
                  : selectable
                    ? t('section.sortedSelectable')
                    : t('section.sorted')}
            </p>
          </div>
          {segments && (
            <Tabs
              items={segments.map((tab) => ({ value: tab, label: t(`status.${tab}`) }))}
              value={url.tab}
              onChange={(tab) => update({ tab })}
              label={t(`groups.${group}`)}
              variant="segment"
            />
          )}
        </header>
        {query.isPending ? (
          <>
            <ClientsTableSkeleton columns={columns} selectable={selectable} />
            {(columns === 'full' || columns === 'mobile') && (
              <footer className="clients-section__foot" aria-hidden="true">
                <Skeleton width={180} height={13} />
              </footer>
            )}
          </>
        ) : firstLoadFailed ? (
          <ErrorState
            message={errorMessage(query.error)}
            requestId={isApiError(query.error) ? query.error.requestId : undefined}
            onRetry={() => void query.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title={filtered ? t('empty.filtered') : t('empty.title')}
            action={
              filtered ? undefined : (
                <Button variant="secondary" onClick={() => setDialog('new')}>
                  <ClientsIcon name="userPlus" />
                  {t('toolbar.new')}
                </Button>
              )
            }
          />
        ) : (
          <>
            {/* Tab/qidiruv almashganda eski ro'yxat joyida, ustida ingichka chiziq (placeholderData). */}
            <Refreshing busy={query.isPlaceholderData} className="ui-reveal">
              <ClientsTable
                items={items}
                total={total}
                columns={columns}
                status={rowStatus}
                locale={locale}
                timeZone={timeZone}
                selected={selectedIds}
                selectable={selectable}
                onToggle={onToggle}
                onToggleAll={onToggleAll}
                onOpen={onOpen}
                onPrefetch={onPrefetch}
                hasNextPage={query.hasNextPage}
                isFetchingNextPage={query.isFetchingNextPage}
                fetchNextPage={query.fetchNextPage}
              />
            </Refreshing>
            {query.isError && (
              <Banner
                tone="danger"
                role="alert"
                action={{ label: t('common:retry'), onClick: () => void query.fetchNextPage() }}
              >
                {errorMessage(query.error)}
              </Banner>
            )}
            {(columns === 'full' || columns === 'mobile' || query.hasNextPage) && (
              <footer className="clients-section__foot">
                <span>
                  {t('section.shownLead', { count: items.length })}{' '}
                  <b>{formatNumber(total ?? items.length, locale)}</b>
                  {` ${t('section.shownTail', { count: total ?? items.length })}`}
                </span>
                {query.hasNextPage && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={query.isFetchingNextPage}
                    onClick={() => void query.fetchNextPage()}
                  >
                    {t('loadMoreCount', { count: CLIENTS_PAGE_SIZE })}
                    {!query.isFetchingNextPage && <ClientsIcon name="chevronDown" />}
                  </Button>
                )}
              </footer>
            )}
          </>
        )}
      </section>

      <NewClientDialog
        open={dialog === 'new'}
        onClose={() => setDialog(null)}
        onCreated={(id) => {
          setDialog(null);
          toast.success(t('create.done'));
          void navigate(`/clients/${id}`);
        }}
      />
      <AssignDialog
        open={dialog === 'assign'}
        clientIds={ids}
        onClose={() => setDialog(null)}
        onDone={(updated) => {
          setDialog(null);
          clearSelection();
          toast.success(t('assign.done', { count: updated }));
        }}
      />
      <TrashConfirmDialog
        open={dialog === 'trash'}
        clientIds={ids}
        onClose={() => setDialog(null)}
        onDone={(trashed) => {
          setDialog(null);
          clearSelection();
          toast.success(t('trashConfirm.done', { count: trashed }));
        }}
      />
      <MergeDialog
        open={dialog === 'merge'}
        clients={mergePair}
        onClose={() => setDialog(null)}
        onDone={() => {
          setDialog(null);
          setMergePair(null);
          clearSelection();
          toast.success(t('merge.done'));
        }}
      />
    </section>
  );
}
