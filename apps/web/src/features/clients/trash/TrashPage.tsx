import { settingDefault } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { useInfiniteScroll } from '@/lib/infinite';
import {
  Banner,
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Reveal,
  SkeletonTable,
  Table,
  toast,
  VisuallyHidden,
  type TableColumn,
} from '@/ui';
import { ClientsIcon } from '../icons';
import { initials } from '../iconUtils';
import { formatContactTime, formatPhone, useContactLabels } from '../list/format';
import type { TrashedClient } from '../types';
import '../clients.css';
import { useRestoreClient, useTrashList } from './queries';

/** `409 CLIENT_PHONE_TAKEN` tafsiloti (1.13.5): raqam va uni egallagan karta. */
type PhoneTaken = { phone: string; clientId: string };

function phoneTakenOf(e: unknown): PhoneTaken | null {
  if (!isApiError(e) || e.code !== 'CLIENT_PHONE_TAKEN') return null;
  const d = e.details as { phone?: unknown; clientId?: unknown } | undefined;
  return typeof d?.phone === 'string' && typeof d.clientId === 'string'
    ? { phone: d.phone, clientId: d.clientId }
    : null;
}

/** F.8.1 `/clients/trash` — Savat (`clients.trash`): kim, qachon o'chirgani va «Tiklash». */
export default function TrashPage() {
  const { t } = useTranslation('clients');
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const labels = useContactLabels();
  const { query, items } = useTrashList();
  const restore = useRestoreClient();
  const [failure, setFailure] = useState<{ id: string; error: unknown } | null>(null);

  const sentinelRef = useInfiniteScroll({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  });

  const onRestore = (c: TrashedClient) => {
    setFailure(null);
    restore.mutate(c.id, {
      onSuccess: () => toast.success(t('trash.restored', { name: c.name })),
      onError: (error) => setFailure({ id: c.id, error }),
    });
  };

  const columns: TableColumn<TrashedClient>[] = [
    {
      key: 'client',
      header: t('columns.client'),
      cell: (c) => (
        <span className="clients-cell-client">
          <span className="clients-avatar" aria-hidden="true">
            {initials(c.name)}
          </span>
          <span className="clients-cell-client__text">
            <span className="clients-cell-client__name">
              <span className="clients-trash__name">{c.name}</span>
              <span className="clients-id">{t('merge.number', { number: c.number })}</span>
            </span>
            <span className="clients-sub">
              {c.primaryPhone ? formatPhone(c.primaryPhone) : t('row.noPhone')}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: 'deleted',
      header: t('trash.deletedAt'),
      cell: (c) => (
        <time className="clients-contact" dateTime={c.deletedAt}>
          {formatContactTime(c.deletedAt, { locale, timeZone, labels })}
        </time>
      ),
    },
    {
      key: 'by',
      header: t('trash.deletedBy'),
      cell: (c) =>
        c.mergedIntoId ? (
          <>
            <div>{c.deletedByName ?? '—'}</div>
            <Link to={`/clients/${c.mergedIntoId}`}>{t('trash.mergedInto')}</Link>
          </>
        ) : (
          (c.deletedByName ?? '—')
        ),
    },
    {
      key: 'actions',
      header: <VisuallyHidden>{t('trash.actions')}</VisuallyHidden>,
      cell: (c) => (
        <Button
          variant="secondary"
          size="sm"
          aria-label={t('trash.restoreFor', { name: c.name })}
          loading={restore.isPending && restore.variables === c.id}
          disabled={restore.isPending && restore.variables !== c.id}
          onClick={() => onRestore(c)}
        >
          <ClientsIcon name="history" />
          {t('trash.restore')}
        </Button>
      ),
    },
  ];

  const taken = failure ? phoneTakenOf(failure.error) : null;

  return (
    <section className="clients-page clients-trash" aria-label={t('trash.title')}>
      <PageHeader
        icon={<ClientsIcon name="cart" size="lg" />}
        title={t('trash.title')}
        description={t('trash.description')}
        actions={
          <>
            <Link className="ui-button" data-variant="ghost" to="/clients">
              <ClientsIcon name="chevronLeft" />
              {t('trash.back')}
            </Link>
          </>
        }
      />

      {failure &&
        (taken ? (
          <Banner tone="danger" role="alert" onClose={() => setFailure(null)}>
            {t('trash.phoneTaken', { phone: taken.phone })}{' '}
            <Link to={`/clients/${taken.clientId}`}>{t('trash.openHolder')}</Link>
          </Banner>
        ) : (
          <Banner tone="danger" role="alert" onClose={() => setFailure(null)}>
            {errorMessage(failure.error)}
          </Banner>
        ))}

      {query.isPending ? (
        <SkeletonTable rows={8} columns={columns.length} label={t('loading')} />
      ) : query.isError && items.length === 0 ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <Reveal>
            <Table
              columns={columns}
              rows={items}
              rowKey={(c) => c.id}
              caption={t('trash.title')}
              empty={<EmptyState title={t('trash.empty')} />}
            />
          </Reveal>
          {query.hasNextPage && (
            <div ref={sentinelRef} className="clients-trash__more">
              {/* Tugma joyida qoladi (band holatda), pastdagi blok sakramaydi. */}
              <Button
                variant="secondary"
                size="sm"
                loading={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {t('loadMore')}
                <ClientsIcon name="chevronDown" />
              </Button>
            </div>
          )}
          {query.isError && items.length > 0 && (
            <Banner tone="danger" role="alert">
              {errorMessage(query.error)}
            </Banner>
          )}
        </>
      )}
    </section>
  );
}
