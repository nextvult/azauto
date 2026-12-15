import { CHANNELS, INBOX_FILTERS, type Channel, type InboxFilter } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Select, Tabs, type SelectOption, type TabItem } from '@/ui';
import type { ConversationCounts } from '../types';
import { hasActiveFilters, type InboxFilterState } from './filters';
import type { OwnerOption } from './queries';

export type InboxFiltersProps = {
  state: InboxFilterState;
  /** Qidiruv matni (URL'ga kechikib yoziladi, shuning uchun alohida). */
  search: string;
  onSearchChange: (value: string) => void;
  onChange: (patch: Partial<InboxFilterState>) => void;
  onReset: () => void;
  counts: ConversationCounts | undefined;
  /** `null` — «Mas'ul» filtri ko'rsatilmaydi (faqat `clients.readAll`). */
  owners: readonly OwnerOption[] | null;
};

/** Tablar (Hammasi / Yangi / Javobsiz / Meniki / Muhim), qidiruv, kanal va mas'ul filtri (2.5.2). */
export function InboxFilters({
  state,
  search,
  onSearchChange,
  onChange,
  onReset,
  counts,
  owners,
}: InboxFiltersProps) {
  const { t } = useTranslation('conversations');

  const badgeOf = (f: InboxFilter): number | undefined => {
    if (f === 'NEEDS_REPLY') return counts?.needsReply;
    if (f === 'UNSORTED') return counts?.unsorted;
    return undefined;
  };
  const tabs: TabItem<InboxFilter>[] = INBOX_FILTERS.map((f) => {
    const n = badgeOf(f);
    return { value: f, label: t(`filters.tab.${f}`), ...(n ? { badge: n } : {}) };
  });

  const channelOptions: SelectOption[] = CHANNELS.map((c) => ({
    value: c,
    label: t(`channels.${c}`),
  }));
  const ownerOptions: SelectOption[] = [
    { value: 'none', label: t('filters.ownerNone') },
    ...(owners ?? []).map((o) => ({ value: o.id, label: o.name })),
  ];

  return (
    <div className="inbox-filters" role="search" aria-label={t('filters.label')}>
      <Tabs
        label={t('filters.tabs')}
        items={tabs}
        value={state.filter}
        onChange={(filter) => onChange({ filter })}
      />
      <Field label={t('filters.search')}>
        <Input
          type="search"
          value={search}
          placeholder={t('filters.searchPlaceholder')}
          autoComplete="off"
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </Field>
      <div className="inbox-filters__row">
        <Field label={t('filters.channel')}>
          <Select
            value={state.channel ?? ''}
            options={channelOptions}
            placeholder={t('filters.channelAll')}
            onChange={(e) => onChange({ channel: (e.target.value || null) as Channel | null })}
          />
        </Field>
        {owners && (
          <Field label={t('filters.owner')}>
            <Select
              value={state.owner ?? ''}
              options={ownerOptions}
              placeholder={t('filters.ownerAll')}
              onChange={(e) => onChange({ owner: e.target.value || null })}
            />
          </Field>
        )}
      </div>
      {hasActiveFilters(state) && (
        <Button variant="ghost" onClick={onReset}>
          {t('filters.reset')}
        </Button>
      )}
    </div>
  );
}
