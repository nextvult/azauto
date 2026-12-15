import { settingDefault } from '@azauto/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { useInfiniteScroll } from '@/lib/infinite';
import { Button, Checkbox, EmptyState, ErrorState, Spinner } from '@/ui';
import { AssignDialog } from '../components/AssignDialog';
import { DealsViewSwitch } from '../components/DealsViewSwitch';
import { UnsortedList, VIRTUALIZE_AFTER } from '../components/UnsortedList';
import { UnsortedRow } from '../components/UnsortedRow';
import { useAcceptDeal, useUnsortedList } from '../queries';
import { useNow } from '../wait';
import '../unsorted.css';

/**
 * F.8.1 `/deals/unsorted` — «Yangi kelganlar» (navbat), F.8.6.
 * Qabul qilish hammaga ochiq; «Xodimga berish…» va qator tanlash faqat `clients.assign` bilan.
 */
export default function UnsortedPage() {
  const { t } = useTranslation('dealsUnsorted');
  const segment = useSegment();
  const canAssign = usePermission('clients.assign');
  const now = useNow();
  // Vaqt zonasi — kompaniya sozlamasidan (brauzernikidan emas).
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');

  const { query, items } = useUnsortedList(segment);
  const { accept, pending } = useAcceptDeal();

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [assigning, setAssigning] = useState(false);

  // Boshqa xodim olib qo'ygan (ro'yxatdan yo'qolgan) qatorlar tanlovdan ham chiqadi.
  const selectedCards = useMemo(
    () => items.filter((c) => selected.has(c.dealId)),
    [items, selected],
  );
  const clientIds = useMemo(
    () => [...new Set(selectedCards.map((c) => c.clientId))],
    [selectedCards],
  );
  const allSelected = items.length > 0 && selectedCards.length === items.length;

  const toggle = useCallback((dealId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(dealId)) next.delete(dealId);
      else next.add(dealId);
      return next;
    });
  }, []);
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(items.map((c) => c.dealId)));

  const fetchNext = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage && !query.isError) {
      void query.fetchNextPage();
    }
  }, [query]);

  const virtual = items.length > VIRTUALIZE_AFTER;
  // Oddiy rejimda pastdagi sentinel; virtual rejimda oxiriga yaqinlashish `UnsortedList` da.
  const sentinelRef = useInfiniteScroll({
    hasNextPage: query.hasNextPage && !virtual,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  });

  const firstLoadFailed = query.isError && items.length === 0;

  return (
    <section aria-labelledby="unsorted-title" className="unsorted-page">
      <header className="unsorted-page__header">
        <h2 id="unsorted-title">{t('title')}</h2>
        <DealsViewSwitch current="unsorted" />
      </header>
      <p>{t('description')}</p>

      {canAssign && items.length > 0 && (
        <div className="unsorted-toolbar">
          <Checkbox label={t('select.all')} checked={allSelected} onChange={toggleAll} />
          {selectedCards.length > 0 && (
            <>
              <span role="status">{t('select.count', { n: selectedCards.length })}</span>
              <Button variant="primary" onClick={() => setAssigning(true)}>
                {t('select.assign')}
              </Button>
              <Button variant="ghost" onClick={() => setSelected(new Set())}>
                {t('select.clear')}
              </Button>
            </>
          )}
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
      ) : items.length === 0 && !query.hasNextPage ? (
        <EmptyState title={t('empty.title')} description={t('empty.description')} />
      ) : (
        <>
          <UnsortedList
            items={items}
            label={t('list.label')}
            onNearEnd={fetchNext}
            renderRow={(card) => (
              <UnsortedRow
                card={card}
                now={now}
                timeZone={timeZone}
                selectable={canAssign}
                selected={selected.has(card.dealId)}
                onToggle={toggle}
                accepting={pending.has(card.dealId)}
                onAccept={accept}
              />
            )}
          />
          {query.isError && (
            <ErrorState
              message={errorMessage(query.error)}
              onRetry={() => void query.fetchNextPage()}
            />
          )}
          {query.hasNextPage && (
            <div ref={sentinelRef} className="unsorted-more">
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

      {assigning && (
        <AssignDialog
          clientIds={clientIds}
          onClose={() => setAssigning(false)}
          onDone={() => {
            setAssigning(false);
            setSelected(new Set());
          }}
        />
      )}
    </section>
  );
}
