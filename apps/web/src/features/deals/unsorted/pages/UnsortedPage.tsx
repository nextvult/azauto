import { settingDefault } from '@azauto/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { NEXT_PAGE_ONCE, useInfiniteScroll } from '@/lib/infinite';
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  PageHeader,
  usePresence,
  usePresenceValue,
} from '@/ui';
import { UnsortedSkeleton } from '../components/UnsortedSkeleton';
import { SpamDialog } from '../../actions/DealDialogs';
import { QuickAddClientDialog } from '../../actions/QuickAddClientDialog';
import { UserPlusIcon } from '../../icons';
import type { DealCard } from '../../types';
import { AssignDialog } from '../components/AssignDialog';
import { DealsViewSwitch } from '../components/DealsViewSwitch';
import { UnsortedList, VIRTUALIZE_AFTER } from '../components/UnsortedList';
import { UnsortedRow } from '../components/UnsortedRow';
import { useAcceptDeal, useUnsortedList } from '../queries';
import { useUnsortedCount } from '../unsortedCount';
import { useNow } from '../wait';
import '../unsorted.css';

/**
 * F.8.1 `/deals/unsorted` — «Yangi kelganlar» (navbat), F.8.6.
 * Qabul qilish hammaga ochiq; «Xodimga berish…» va qator tanlash faqat `clients.assign` bilan.
 */
export default function UnsortedPage() {
  // Namespace lazy (F.12.1): yuklanguncha xom kalit («dealsUnsorted:title») ko'rinmasin.
  // `deals` — qator «Spam» oynasi uchun (oldindan yuklanadi, xom kalit ko'rinmasin).
  const { t, ready } = useTranslation(['dealsUnsorted', 'deals']);
  // Doskadagi kabi tab yonida sanoq (menyu sanog'i bilan bitta kesh, qo'shimcha so'rov yo'q).
  const unsortedCount = useUnsortedCount();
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
  // Bitta qatorni berish (qator tugmasi) — tanlovga tegmaydi.
  const [assignOne, setAssignOne] = useState<string | null>(null);
  const [spamCard, setSpamCard] = useState<DealCard | null>(null);
  // Yopilgan oynalar chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const assignOneShown = usePresenceValue(assignOne);
  const spamShown = usePresenceValue(spamCard);
  const assigningPresence = usePresence(assigning);
  // «Yangi murojaat» — doskadagidek sahifa amali (tablar qatorida o'ngda, telefonda FAB).
  const [quickAdd, setQuickAdd] = useState(false);
  const quickAddPresence = usePresence(quickAdd);
  const onAssignOne = useCallback((c: DealCard) => setAssignOne(c.clientId), []);
  const onSpam = useCallback((c: DealCard) => setSpamCard(c), []);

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
      void query.fetchNextPage(NEXT_PAGE_ONCE);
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

  if (!ready) {
    return (
      <div className="unsorted-panel">
        <UnsortedSkeleton selectable={canAssign} />
      </div>
    );
  }

  return (
    <section aria-label={t('title')} className="unsorted-page">
      <PageHeader
        actions={
          <Button variant="primary" onClick={() => setQuickAdd(true)}>
            <UserPlusIcon />
            {t('deals:quickAdd.open')}
          </Button>
        }
      >
        <DealsViewSwitch
          current="unsorted"
          unsortedCount={unsortedCount}
          unsortedLabel={
            unsortedCount === undefined ? undefined : `${t('switch.unsorted')}: ${unsortedCount}`
          }
        />
      </PageHeader>

      {!query.isPending && !firstLoadFailed && items.length === 0 && !query.hasNextPage ? (
        // Bo'sh holat — sahifa fonida bitta xira satr (karta/ramkasiz).
        <EmptyState title={t('empty.title')} />
      ) : (
        <div className="unsorted-panel">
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
            <UnsortedSkeleton selectable={canAssign} />
          ) : firstLoadFailed ? (
            <ErrorState
              message={errorMessage(query.error)}
              requestId={isApiError(query.error) ? query.error.requestId : undefined}
              onRetry={() => void query.refetch()}
            />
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
                    onAssign={onAssignOne}
                    onSpam={onSpam}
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
                    onClick={() => void query.fetchNextPage(NEXT_PAGE_ONCE)}
                  >
                    {t('loadMore')}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {assignOneShown.value && (
        <AssignDialog
          open={assignOneShown.open}
          clientIds={[assignOneShown.value]}
          onClose={() => setAssignOne(null)}
          onDone={() => setAssignOne(null)}
        />
      )}
      {spamShown.value && (
        <SpamDialog
          open={spamShown.open}
          card={spamShown.value}
          onClose={() => setSpamCard(null)}
        />
      )}
      {quickAddPresence.mounted && (
        <QuickAddClientDialog open={quickAdd} onClose={() => setQuickAdd(false)} />
      )}
      {assigningPresence.mounted && (
        <AssignDialog
          open={assigning}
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
