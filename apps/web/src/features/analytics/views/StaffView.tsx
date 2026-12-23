import type { AnalyticsView } from '../components/AnalyticsLayout';
import { StaffTable } from '../components/StaffTable';

/** `/analytics/staff` — Xodimlar: murojaat, sotuv, konversiya, birinchi javob (namuna). */
export function StaffView({ view }: { view: AnalyticsView }) {
  const { data, filter } = view;
  return (
    <div className="an-grid">
      <StaffTable
        span="an-span-12"
        rows={data.staffRows.filter((r) => !filter.staffId || r.id === filter.staffId)}
        filtered={Boolean(filter.staffId)}
      />
    </div>
  );
}
