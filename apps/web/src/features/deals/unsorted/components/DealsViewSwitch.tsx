import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { BoardIcon, IncomingIcon } from '../../icons';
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
 * F.8.6: sahifa tepasidagi «Doska | Yangi kelganlar» o'tishi (maketdagi sahifa tablari). Oddiy
 * havola (marshrut almashadi), joriy ko'rinish `aria-current="page"`. Doska sahifasi ham shuni
 * ishlatadi.
 */
export function DealsViewSwitch({ current, unsortedCount, unsortedLabel }: DealsViewSwitchProps) {
  const { t } = useTranslation('dealsUnsorted');
  const items: Array<{ view: DealsView; to: string; icon: ReactNode }> = [
    { view: 'board', to: '/deals', icon: <BoardIcon /> },
    { view: 'unsorted', to: '/deals/unsorted', icon: <IncomingIcon /> },
  ];
  return (
    <nav className="unsorted-switch" aria-label={t('switch.label')}>
      {items.map(({ view, to, icon }) => {
        const counted = view === 'unsorted' && unsortedCount !== undefined;
        return (
          <Link
            key={view}
            to={to}
            className="unsorted-switch__link"
            aria-current={view === current ? 'page' : undefined}
            aria-label={counted ? unsortedLabel : undefined}
          >
            {icon}
            {t(`switch.${view}`)}
            {counted && unsortedCount > 0 && (
              <span className="unsorted-switch__count" aria-hidden="true">
                {unsortedCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
