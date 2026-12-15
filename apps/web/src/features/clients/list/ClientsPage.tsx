import { CLIENT_TABS, settingDefault, type ClientTab } from '@azauto/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  Spinner,
  Tabs,
  toast,
} from '@/ui';
import type { ClientListFilters } from '../keys';
import { MergeDialog } from '../merge/MergeDialog';
import type { ClientListItem } from '../types';
import '../clients.css';
import { AssignDialog } from './AssignDialog';
import { useClientsBulkActions } from './bulkActions';
import { ClientsTable } from './ClientsTable';
import { saveBlob } from './download';
import { parseClientsUrl, serializeClientsUrl, type ClientsUrlState } from './filters';
import { NewClientDialog } from './NewClientDialog';
import {
  BULK_MAX,
  canOwnInSegment,
  prefetchClientCard,
  useClientCounts,
  useClientStaff,
  useClientsList,
  useExportClients,
} from './queries';
import { TrashConfirmDialog } from './TrashConfirmDialog';

const TEXT_TABS: ReadonlySet<ClientTab> = new Set([
  'REQUESTS_PENDING',
  'REQUESTS_RESOLVED',
  'COMPLAINTS_OPEN',
  'COMPLAINTS_RESOLVED',
]);
const EMPTY_SELECTION: ReadonlyMap<string, ClientListItem> = new Map();
const EXPORT_FILENAME = 'clients.csv';

type DialogKind = 'new' | 'assign' | 'trash' | 'merge' | null;

/** F.8.1 / F.8.7 `/clients` — Mijozlar ro'yxati, tablar, qidiruv va ommaviy amallar. */
export default function ClientsPage() {
  const { t } = useTranslation('clients');
  const { locale } = useLocale();
  const segment = useSegment();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const mobile = useIsMobile();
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
  const q = search.enabled ? search.term : undefined;
  const urlQ = url.q;
  useEffect(() => {
    const next = search.term.length >= 2 ? search.term : '';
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
  const tabItems = CLIENT_TABS.map((tab) => ({
    value: tab,
    label: t(`tabs.${tab}`),
    badge: counts.data ? formatNumber(counts.data[tab], locale) : undefined,
  }));
  const ownerOptions = [
    { value: '', label: t('owner.all') },
    ...(staff.data ?? [])
      .filter((u) => canOwnInSegment(u.role, segment))
      .map((u) => ({ value: u.id, label: u.name })),
  ];
  const filtered = Boolean(q || ownerId);
  const firstLoadFailed = query.isError && items.length === 0;

  return (
    <section className="clients-page" aria-label={t('title')}>
      <div className="clients-header">
        <div className="clients-toolbar">
          <Button variant="primary" onClick={() => setDialog('new')}>
            {t('toolbar.new')}
          </Button>
          <Can permission="clients.export">
            <Button variant="secondary" loading={exporter.isPending} onClick={exportCsv}>
              {t('toolbar.export')}
            </Button>
          </Can>
          <Can permission="clients.trash">
            <Link className="ui-button" data-variant="ghost" to="/clients/trash">
              {t('toolbar.trash')}
            </Link>
          </Can>
        </div>
      </div>

      <Tabs
        items={tabItems}
        value={url.tab}
        onChange={(tab) => update({ tab })}
        label={t('tabsLabel')}
      />

      <div className="clients-toolbar">
        <Field label={t('search.label')} hint={t('search.hint')}>
          <Input
            type="search"
            value={searchInput}
            placeholder={t('search.placeholder')}
            onChange={(e) => setSearchInput(e.currentTarget.value)}
          />
        </Field>
        {canReadAll && canReadUsers && (
          <Field label={t('owner.label')}>
            <Select
              value={ownerId ?? ''}
              options={ownerOptions}
              onChange={(e) => update({ ownerId: e.currentTarget.value || undefined })}
            />
          </Field>
        )}
      </div>

      {selectable && selected.size > 0 && (
        <div className="clients-bulk" role="region" aria-label={t('bulk.label')}>
          <span role="status">{t('bulk.selected', { count: selected.size })}</span>
          <Can permission="clients.assign">
            <Button variant="secondary" onClick={() => openBulk('assign')}>
              {t('bulk.assign')}
            </Button>
          </Can>
          <Can permission="clients.merge">
            <Button variant="secondary" onClick={openMerge}>
              {t('bulk.merge')}
            </Button>
          </Can>
          {extraActions.map(({ key, Component }) => (
            <Component key={key} clientIds={ids} onDone={clearSelection} />
          ))}
          <Can permission="clients.trash">
            <Button variant="danger" onClick={() => openBulk('trash')}>
              {t('bulk.trash')}
            </Button>
          </Can>
          <Button variant="ghost" aria-label={t('bulk.clear')} onClick={clearSelection}>
            ✕
          </Button>
        </div>
      )}

      {query.isPending ? (
        <Spinner label={t('loading')} />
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
                {t('toolbar.new')}
              </Button>
            )
          }
        />
      ) : (
        <>
          <ClientsTable
            items={items}
            total={counts.data?.[url.tab]}
            showText={TEXT_TABS.has(url.tab)}
            mobile={mobile}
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
          {query.isError && (
            <Banner
              tone="danger"
              role="alert"
              action={{ label: t('common:retry'), onClick: () => void query.fetchNextPage() }}
            >
              {errorMessage(query.error)}
            </Banner>
          )}
        </>
      )}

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
