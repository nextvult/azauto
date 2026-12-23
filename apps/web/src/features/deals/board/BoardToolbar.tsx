import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Input, Select } from '@/ui';
import { FilterIcon, SearchIcon, WarningIcon } from '../icons';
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

  return (
    <div className="deal-toolbar" role="search">
      <span className="deal-toolbar-label" aria-hidden="true">
        <FilterIcon />
        {t('filters.title')}
      </span>
      <span className="deal-search">
        <SearchIcon />
        <Input
          type="search"
          aria-label={t('filters.search')}
          value={raw}
          placeholder={t('filters.searchPlaceholder')}
          onChange={(e) => setRaw(e.target.value)}
        />
      </span>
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
      <span className="deal-toolbar-sep" aria-hidden="true" />
      <div className="deal-chips">
        <FilterChip
          icon={<WarningIcon />}
          label={t('filters.noTask')}
          short={t('filters.noTaskShort')}
          count={noTaskCount}
          checked={sp.get(URL_PARAMS.noTask) === '1'}
          onChange={(on) => toggle(URL_PARAMS.noTask, on)}
        />
        <FilterChip
          label={t('filters.includeClosed')}
          extra={
            closed && (
              <span className="deal-chip-extra">
                {': '}
                {t('filters.closedWon')} <span className="deal-chip-count">{closed.wonCount}</span>
                {' · '}
                {t('filters.closedLost')}{' '}
                <span className="deal-chip-count">{closed.lostCount}</span>
              </span>
            )
          }
          checked={sp.get(URL_PARAMS.closed) === '1'}
          onChange={(on) => toggle(URL_PARAMS.closed, on)}
        />
      </div>
    </div>
  );
}

/**
 * Filtr «chip»i (maket): ichida haqiqiy checkbox (ko'rinmas, lekin fokuslanadi va label bilan
 * nomlanadi — `getByLabelText`, ekran o'qish moslamasi), tashqi ko'rinish — yoqilganda urg'uli.
 */
function FilterChip(p: {
  label: string;
  /** Tor ekran (≤ 1100 px) uchun qisqa yorliq (maket `.sv-qisqa`). */
  short?: string;
  icon?: ReactNode;
  count?: number | undefined;
  /** Yorliqdan keyingi qo'shimcha (faqat ko'rinish; nom — `label`). */
  extra?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="deal-chip">
      <input
        type="checkbox"
        className="deal-chip-input"
        aria-label={p.count === undefined ? p.label : `${p.label} (${p.count})`}
        checked={p.checked}
        onChange={(e) => p.onChange(e.target.checked)}
      />
      {p.icon}
      <span className="deal-chip-label" aria-hidden="true">
        {p.label}
        {p.extra}
      </span>
      {p.short && (
        <span className="deal-chip-short" aria-hidden="true">
          {p.short}
        </span>
      )}
      {p.count !== undefined && (
        <span className="deal-chip-count" aria-hidden="true">
          {p.count}
        </span>
      )}
    </label>
  );
}
