import { AnalyticsLayout } from '../components/AnalyticsLayout';
import { Funnel, Reasons, Sources } from '../components/Blocks';

/** `/analytics/funnel` — Voronka va manbalar: voronka, nega olmadi, mijozlar qayerdan keldi (namuna). */
export default function AnalyticsFunnelPage() {
  return (
    <AnalyticsLayout>
      {({ data }) => (
        <div className="an-grid">
          <Funnel funnel={data.funnel} span="an-span-5" />
          <Reasons reasons={data.reasons} lost={data.funnel.lost.count} span="an-span-7" />
          <Sources
            span="an-span-12"
            sources={data.sources}
            totals={{
              leads: data.kpi.leads.value,
              sold: data.kpi.sold.value,
              amount: data.kpi.revenue.value,
            }}
          />
        </div>
      )}
    </AnalyticsLayout>
  );
}
