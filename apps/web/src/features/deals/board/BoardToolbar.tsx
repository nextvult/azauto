import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Checkbox, Field, Input, Select } from '@/ui';
import { URL_PARAMS, withParam } from './filters';
import { useOwnersQuery } from './queries';

export type BoardToolbarProps = {
  /** «Mas'ul» filtri: `clients.readAll` va `users.readBasic` (F.7.6, F.8.1). */
  canFilterOwner: boolean;
  noTaskCount: number | undefined;
};

/** F.8.5: filtrlar URL'da (`q`, `owner`, `noTask`, `closed`). */
export function BoardToolbar({ canFilterOwner, noTaskCount }: BoardToolbarProps) {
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
      <Field label={t('filters.search')}>
        <Input
          type="search"
          value={raw}
          placeholder={t('filters.searchPlaceholder')}
          onChange={(e) => setRaw(e.target.value)}
        />
      </Field>
      {canFilterOwner && (
        <Field label={t('filters.owner')}>
          <Select
            value={sp.get(URL_PARAMS.owner) ?? ''}
            placeholder={t('filters.ownerAll')}
            disabled={owners.isPending}
            options={(owners.data ?? []).map((u) => ({ value: u.id, label: u.name }))}
            onChange={(e) =>
              setSp((cur) => withParam(cur, URL_PARAMS.owner, e.target.value), { replace: true })
            }
          />
        </Field>
      )}
      <Checkbox
        label={
          noTaskCount === undefined
            ? t('filters.noTask')
            : t('filters.noTaskCount', { count: noTaskCount })
        }
        checked={sp.get(URL_PARAMS.noTask) === '1'}
        onChange={(e) => toggle(URL_PARAMS.noTask, e.target.checked)}
      />
      <Checkbox
        label={t('filters.includeClosed')}
        checked={sp.get(URL_PARAMS.closed) === '1'}
        onChange={(e) => toggle(URL_PARAMS.closed, e.target.checked)}
      />
    </div>
  );
}
