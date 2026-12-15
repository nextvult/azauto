import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { useInfiniteScroll } from '@/lib/infinite';
import { Button, EmptyState, ErrorState, Spinner } from '@/ui';
import type { ClientEvent } from '../../types';
import { useCardFormat } from '../format';
import { useCardStaffQuery, useClientEvents } from '../queries';

/** F.5.4: 50 tagacha oddiy ro'yxat, undan ko'pi virtual. */
const VIRTUAL_FROM = 50;
const ROW_ESTIMATE = 72;

type Change = { before: unknown; after: unknown };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '✓' : '✗';
  return JSON.stringify(v);
}

/** `data.changes = { field: { before, after } }` (backend `client.updated`). */
function changesOf(e: ClientEvent): Array<[string, Change]> {
  const changes = e.data.changes;
  if (!isRecord(changes)) return [];
  return Object.entries(changes).filter((entry): entry is [string, Change] => isRecord(entry[1]));
}

function EventRow({ event, actor }: { event: ClientEvent; actor: string }) {
  const { t } = useTranslation('clientCard');
  const fmt = useCardFormat();
  const changes = changesOf(event);
  return (
    <article className="client-card__event">
      <header>
        <time dateTime={event.createdAt}>{fmt.date(event.createdAt)}</time> · {actor}
      </header>
      <p>{t(`history.type.${event.type}`, { defaultValue: event.type })}</p>
      {changes.length > 0 && (
        <ul>
          {changes.map(([field, c]) => (
            <li key={field}>
              {t(`history.field.${field}`, { defaultValue: field })}: {show(c.before)} →{' '}
              {show(c.after)}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/**
 * Manba 6.9 / 1.14.6: mijoz tarixi (`clients.history`), kursor bilan. Muallif nomi — xodimlar
 * ro'yxatidan (`users.read`/`users.readBasic` bo'lsa), aks holda «Xodim».
 */
export function HistoryTab({ clientId }: { clientId: string }) {
  const { t } = useTranslation(['clientCard', 'common']);
  const { query, items } = useClientEvents(clientId, true);
  const canReadUsers = usePermission('users.read');
  const canReadBasic = usePermission('users.readBasic');
  const staff = useCardStaffQuery(canReadUsers || canReadBasic);
  const names = new Map((staff.data ?? []).map((s) => [s.id, s.name]));
  const sentinel = useInfiniteScroll({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = items.length > VIRTUAL_FROM;
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: virtual ? items.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 8,
  });

  const actorOf = (e: ClientEvent): string => {
    if (e.actorType === 'AI') return t('history.actor.ai');
    if (e.actorType === 'SYSTEM' || !e.actorId) return t('history.actor.system');
    return names.get(e.actorId) ?? t('history.actor.user');
  };

  if (query.isPending) return <Spinner />;
  if (query.isError && !items.length) {
    return (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={query.error.requestId}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!items.length) return <EmptyState title={t('history.empty')} />;

  return (
    <div className="client-card__history" ref={scrollRef} data-virtual={virtual || undefined}>
      {virtual ? (
        <ol style={{ height: virtualizer.getTotalSize() }} className="client-card__virtual">
          {virtualizer.getVirtualItems().map((row) => {
            const e = items[row.index];
            if (!e) return null;
            return (
              <li
                key={e.id}
                data-index={row.index}
                ref={virtualizer.measureElement}
                style={{ transform: `translateY(${row.start}px)` }}
              >
                <EventRow event={e} actor={actorOf(e)} />
              </li>
            );
          })}
        </ol>
      ) : (
        <ol>
          {items.map((e) => (
            <li key={e.id}>
              <EventRow event={e} actor={actorOf(e)} />
            </li>
          ))}
        </ol>
      )}
      {query.hasNextPage && (
        <div ref={sentinel}>
          <Button
            variant="ghost"
            loading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t('history.more')}
          </Button>
        </div>
      )}
    </div>
  );
}
