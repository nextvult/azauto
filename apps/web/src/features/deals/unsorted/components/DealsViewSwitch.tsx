import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export type DealsView = 'board' | 'unsorted';

/**
 * F.8.6: sahifa sarlavhasi yonidagi «Doska | Yangi kelganlar» o'tishi. Oddiy havola (marshrut
 * almashadi), joriy ko'rinish `aria-current="page"`. Doska sahifasi ham shuni ishlatadi.
 */
export function DealsViewSwitch({ current }: { current: DealsView }) {
  const { t } = useTranslation('dealsUnsorted');
  const items: Array<{ view: DealsView; to: string }> = [
    { view: 'board', to: '/deals' },
    { view: 'unsorted', to: '/deals/unsorted' },
  ];
  return (
    <nav className="unsorted-switch" aria-label={t('switch.label')}>
      {items.map(({ view, to }) => (
        <Link
          key={view}
          to={to}
          className="unsorted-switch__link"
          aria-current={view === current ? 'page' : undefined}
        >
          {t(`switch.${view}`)}
        </Link>
      ))}
    </nav>
  );
}
