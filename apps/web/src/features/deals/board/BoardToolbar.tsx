import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Chip, FilterBar, Input, Select } from '@/ui';
import { WarningIcon } from '../icons';
import { URL_PARAMS, withParam } from './filters';
import { useOwnersQuery } from './queries';

export type BoardToolbarProps = {
  /** «Mas'ul» filtri: `clients.readAll` va `users.readBasic` (F.7.6, F.8.1). */
  canFilterOwner: boolean;
  noTaskCount: number | undefined;
  /** Yopilganlar soni — faqat `includeClosed` yoqilganda keladi (`GET /deals/board` → `closed`). */
  closed?: { wonCount: number; lostCount: number } | undefined;
};

/** F.8.5: filtrlar URL'da (`q`, `owner`, `noTask`, `closed`). */
export function BoardToolbar({ canFilterOwner, noTaskCount, closed }: BoardToolbarProps) {
  const { t } = useTranslation('deals');
  const [sp, setSp] = useSearchParams();
  const [raw, setRaw] = useState(() => sp.get(URL_PARAMS.q) ?? '');
  // F.5.3: kamida 2 belgi, 250 ms debounce. Qisqa matn — filtr yo'q (hammasi ko'rinadi).
  const { term, enabled } = useSearchTerm(raw);
  const q = enabled ? term : '';
  const owners = useOwnersQuery(canFilterOwner);

  useEffect(() => {
    setSp((cur) => ((cur.get(URL_PARAMS.q) ?? '') === q ? cur : withParam(cur, URL_PARAMS.q, q)), {
      replace: true,
    });
  }, [q, setSp]);

  const toggle = (name: typeof URL_PARAMS.noTask | typeof URL_PARAMS.closed, on: boolean) =>
    setSp((cur) => withParam(cur, name, on ? '1' : null), { replace: true });

  const noTask = sp.get(URL_PARAMS.noTask) === '1';
  const includeClosed = sp.get(URL_PARAMS.closed) === '1';

  return (
    // Kartasiz bitta qator (dizayn tizimi §4.8): qidiruv → mas'ul → chiplar. «Filtr» yorlig'i yo'q.
    <FilterBar
      label={t('filters.title')}
      className="deal-toolbar"
      search={
        <Input
          type="search"
          aria-label={t('filters.search')}
          value={raw}
          placeholder={t('filters.searchPlaceholder')}
          onChange={(e) => setRaw(e.target.value)}
        />
      }
    >
      {canFilterOwner && (
        <Select
          className="deal-owner"
          aria-label={t('filters.owner')}
          value={sp.get(URL_PARAMS.owner) ?? ''}
          placeholder={t('filters.ownerAll')}
          disabled={owners.isPending}
          options={(owners.data ?? []).map((u) => ({ value: u.id, label: u.name }))}
          onChange={(e) =>
            setSp((cur) => withParam(cur, URL_PARAMS.owner, e.target.value), { replace: true })
          }
        />
      )}
      <Chip
        className="deal-chip"
        pressed={noTask}
        count={noTaskCount}
        onClick={() => toggle(URL_PARAMS.noTask, !noTask)}
      >
        <WarningIcon />
        <span className="deal-chip-label">{t('filters.noTask')}</span>
        {/* Nom ko'rinadigan matndan (axe label-content-name-mismatch): tor ekranda to'liq yorliq
            ko'zdan yashirin, lekin nomda qoladi; qisqasi faqat ko'rinish uchun. */}
        <span className="deal-chip-short" aria-hidden="true">
          {t('filters.noTaskShort')}
        </span>{' '}
      </Chip>
      <Chip
        className="deal-chip"
        pressed={includeClosed}
        onClick={() => toggle(URL_PARAMS.closed, !includeClosed)}
      >
        {t('filters.includeClosed')}
        {closed && (
          <span className="deal-chip-extra">
            {t('filters.closedWon')} <span className="ui-chip__count">{closed.wonCount}</span>
            {' · '}
            {t('filters.closedLost')} <span className="ui-chip__count">{closed.lostCount}</span>
          </span>
        )}
      </Chip>
    </FilterBar>
  );
}
