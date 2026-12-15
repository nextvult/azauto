// Global «Ma'lumot yuklanmoqda…» belgisi, pastki chapda (F.5.6). Joylashuvi dizayn qatlamida.
import { useIsFetching } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

export function GlobalFetchIndicator() {
  const { t } = useTranslation('banners');
  const fetching = useIsFetching();
  // Qayta urinish paytida (`retry`, F.5.1) query hali `fetching`, lekin `fetchFailureCount > 0`.
  const retrying = useIsFetching({ predicate: (q) => q.state.fetchFailureCount > 0 });
  if (fetching === 0) return null;
  return (
    <div role="status" aria-live="polite" data-fetch-indicator="">
      {t(retrying > 0 ? 'fetch.retrying' : 'fetch.loading')}
    </div>
  );
}
