import { useTranslation } from 'react-i18next';
import { IconClock, IconWarning } from './icons';
import '../tasks.css';

/**
 * Savdo doskasi ostidagi izoh uchun vazifa belgilari (maket `.sv-oyoq`): «Vazifa yo'q», «Muddati
 * o'tgan», «Keyingi vazifa» — `DealMainTask` chiplari bilan bir xil ko'rinish. Izoh qatori o'zi
 * `aria-hidden` (savdo doskasi), shuning uchun bu yerda faqat ko'rinish.
 */
export function DealTaskLegend() {
  const { t } = useTranslation('tasks');
  return (
    <>
      <span className="deal-task-legend">
        <span className="deal-task-chip" data-tone="empty">
          <IconWarning />
          {t('main.none')}
        </span>
      </span>
      <span className="deal-task-legend">
        <span className="deal-task-chip" data-tone="overdue">
          <IconClock />
        </span>
        {t('columns.overdue')}
      </span>
      <span className="deal-task-legend">
        <span className="deal-task-chip">
          <IconClock />
        </span>
        {t('main.legendNext')}
      </span>
    </>
  );
}
