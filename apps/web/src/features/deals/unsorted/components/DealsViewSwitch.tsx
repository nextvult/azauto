import { useTranslation } from 'react-i18next';
import { PageTabs, VisuallyHidden, type PageTabItem } from '@/ui';
import '../../deals.css';

export type DealsView = 'board' | 'unsorted';

export type DealsViewSwitchProps = {
  current: DealsView;
  /**
   * «Yangi kelganlar» soni (doskada ma'lum): yorliq yonida urg'uli sanoq, havola nomi esa
   * `unsortedLabel` (masalan «Yangi kelganlar: 3») — ekran o'qish moslamasi uchun to'liq.
   */
  unsortedCount?: number | undefined;
  unsortedLabel?: string | undefined;
};

/**
 * F.8.6: sahifa tepasidagi «Doska | Yangi kelganlar» o'tishi — umumiy sahifa tablari (`PageTabs`,
 * dizayn tizimi §4.6). Har tab — marshrut, joriysi `aria-current="page"`.
 */
export function DealsViewSwitch({ unsortedCount, unsortedLabel }: DealsViewSwitchProps) {
  const { t } = useTranslation('dealsUnsorted');
  const unsorted = t('switch.unsorted');
  const counted = unsortedCount !== undefined && !!unsortedLabel;
  const items: PageTabItem[] = [
    { to: '/deals', label: t('switch.board') },
    {
      to: '/deals/unsorted',
      // Ko'rinishda «Yangi kelganlar ③», ekran o'quvchiga «Yangi kelganlar: 3».
      label: counted ? (
        <>
          <span aria-hidden="true">{unsorted}</span>
          <VisuallyHidden>{unsortedLabel}</VisuallyHidden>
          {unsortedCount > 0 && (
            <span className="ui-tab-badge" data-tone="attention" aria-hidden="true">
              {unsortedCount}
            </span>
          )}
        </>
      ) : (
        unsorted
      ),
    },
  ];
  return <PageTabs items={items} label={t('switch.label')} />;
}
