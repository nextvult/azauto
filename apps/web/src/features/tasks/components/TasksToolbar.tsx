import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSegment } from '@/app/segmentStore';
import { Field, Input, Select } from '@/ui';
import type { TaskPageState } from '../filters';
import type { TaskOwnerOption } from '../types';
import { IconFilter, IconSearch } from './icons';
import { canOwnTasks } from './ownerOptions';

/** Filtr paneli (maket `.filtr`): qidiruv, mas'ul va (doskada) ko'rinish chiplari. */
export function TasksToolbar({
  state,
  update,
  rawQ,
  setRawQ,
  owners,
  children,
}: {
  state: TaskPageState;
  update: (patch: Partial<TaskPageState>) => void;
  rawQ: string;
  setRawQ: (v: string) => void;
  /** Mas'ul tanlovi — faqat `tasks.readAll` va xodimlar ro'yxati bo'lsa; aks holda `null`. */
  owners: TaskOwnerOption[] | null;
  children?: ReactNode;
}) {
  const { t } = useTranslation('tasks');
  const segment = useSegment();
  // D-11: faqat shu bo'limda vazifa egasi bo'la oladigan xodimlar (usta, kuryer, boshqa bo'lim — yo'q);
  // URL'dagi tanlangan xodim ro'yxatdan chiqib ketgan bo'lsa ham ko'rinib turadi.
  const ownerOptions = useMemo(() => {
    if (!owners) return null;
    return owners
      .filter((o) => o.id === state.owner || canOwnTasks(o, segment))
      .map((o) => ({ value: o.id, label: o.name }));
  }, [owners, segment, state.owner]);
  return (
    <form
      role="search"
      aria-label={t('filters.title')}
      className="tasks-toolbar"
      onSubmit={(e) => e.preventDefault()}
    >
      <span className="tasks-toolbar__label" aria-hidden="true">
        <IconFilter />
        {t('filters.label')}
      </span>
      <div className="tasks-toolbar__search">
        <IconSearch />
        <Field label={t('filters.search')}>
          <Input
            type="search"
            placeholder={t('filters.searchPlaceholder')}
            value={rawQ}
            onChange={(e) => {
              setRawQ(e.target.value);
              update({ q: e.target.value });
            }}
          />
        </Field>
      </div>
      {ownerOptions && (
        <div className="tasks-toolbar__owner">
          <Field label={t('filters.owner')}>
            <Select
              options={ownerOptions}
              placeholder={t('filters.allOwners')}
              value={state.owner ?? ''}
              onChange={(e) => update({ owner: e.target.value || undefined })}
            />
          </Field>
        </div>
      )}
      {children && (
        <>
          <span className="tasks-toolbar__sep" aria-hidden="true" />
          {children}
        </>
      )}
    </form>
  );
}
