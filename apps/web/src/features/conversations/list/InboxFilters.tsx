import { CHANNELS, INBOX_FILTERS, type Channel, type InboxFilter } from '@azauto/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEscStack } from '@/lib/hotkeys';
import {
  Button,
  Field,
  Input,
  Segmented,
  Select,
  type SegmentedOption,
  type SelectOption,
} from '@/ui';
import { Icon } from '../icons';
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

/**
 * Maket 03 `sh-royxat-bosh`: qidiruv + filtr tugmasi (kanal, mas'ul — ochiladigan panelda),
 * ostida segmentli almashtirgich (Hammasi / Yangi / Javobsiz / Meniki / ★ Muhim, `ui/Segmented`).
 */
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
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  useEscStack(close, open);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Tablar bitta qatorda; tor ekranda yonga aylanadi — tanlangan tab doim ko'rinishda bo'lsin
  // (sanoqlar kelganda tablar kengayadi — qayta tekshiriladi).
  useEffect(() => {
    const tab = rootRef.current?.querySelector<HTMLElement>(
      '.inbox-filters__tabs [role="radio"][aria-checked="true"]',
    );
    const list = tab?.parentElement;
    if (!tab || !list || list.scrollWidth <= list.clientWidth) return;
    const l = list.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    if (r.left < l.left) list.scrollLeft -= l.left - r.left;
    else if (r.right > l.right) list.scrollLeft += r.right - l.right;
  }, [state.filter, counts]);

  const badgeOf = (f: InboxFilter): number | undefined => {
    if (f === 'NEEDS_REPLY') return counts?.needsReply;
    if (f === 'UNSORTED') return counts?.unsorted;
    return undefined;
  };
  const tabs: SegmentedOption<InboxFilter>[] = INBOX_FILTERS.map((f) => {
    const n = badgeOf(f);
    const name = t(`filters.tab.${f}`);
    if (f === 'STARRED')
      return { value: f, label: null, icon: <Icon name="star" />, ariaLabel: name };
    return { value: f, label: name, ...(n ? { count: n } : {}) };
  });

  const channelOptions: SelectOption[] = CHANNELS.map((c) => ({
    value: c,
    label: t(`channels.${c}`),
  }));
  const ownerOptions: SelectOption[] = [
    { value: 'none', label: t('filters.ownerNone') },
    ...(owners ?? []).map((o) => ({ value: o.id, label: o.name })),
  ];
  const extraActive = !!state.channel || !!state.owner;

  return (
    <div className="inbox-filters" role="search" aria-label={t('filters.label')} ref={rootRef}>
      <div className="inbox-filters__search">
        <div className="inbox-filters__input">
          <Icon name="search" className="inbox-filters__search-icon" />
          <Field label={t('filters.search')}>
            <Input
              type="search"
              value={search}
              placeholder={t('filters.searchPlaceholder')}
              autoComplete="off"
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </Field>
        </div>
        <Button
          ref={buttonRef}
          variant="ghost"
          data-icon-only
          className="inbox-filters__more"
          aria-label={t('filters.more')}
          title={t('filters.more')}
          aria-expanded={open}
          aria-controls={panelId}
          data-active={extraActive || undefined}
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name="filter" />
        </Button>
        <div className="inbox-filters__panel" id={panelId} hidden={!open}>
          <p className="inbox-filters__panel-title">{t('filters.more')}</p>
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
          <Field label={t('filters.channel')}>
            <Select
              value={state.channel ?? ''}
              options={channelOptions}
              placeholder={t('filters.channelAll')}
              onChange={(e) => onChange({ channel: (e.target.value || null) as Channel | null })}
            />
          </Field>
          {hasActiveFilters(state) && (
            <Button variant="ghost" size="sm" className="inbox-filters__reset" onClick={onReset}>
              {t('filters.reset')}
            </Button>
          )}
        </div>
      </div>
      <div className="inbox-filters__tabs">
        <Segmented
          label={t('filters.tabs')}
          options={tabs}
          value={state.filter}
          onChange={(filter) => onChange({ filter })}
          size="sm"
        />
      </div>
    </div>
  );
}
