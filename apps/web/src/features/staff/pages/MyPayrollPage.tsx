import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useAuthStore } from '@/auth/authStore';
import { PageHeader, Reveal, Section, Tabs } from '@/ui';
import { ClosuresSection } from '../components/ClosuresSection';
import { DaysOffEditor } from '../components/DaysOffEditor';
import { DaysView } from '../components/DaysView';
import { MonthPicker } from '../components/parts';
import { PayCard } from '../components/PayCard';
import { useMonthParam } from '../month';
import '../staff.css';

type MyTab = 'pay' | 'attendance';

/**
 * «Mening oyligim» (`/staff/payroll`, tz/12 F.8.2; manba 05 § 3: oddiy xodimda ikki bo'lim —
 * «Mening oyligim» va «Davomatim»). Faqat o'ziniki (5.16): oylik kartasi, yopilgan oylar va CSV,
 * kunma-kun davomat, dam olish kunini tanlash (5.4.3).
 */
export default function MyPayrollPage() {
  const { t } = useTranslation('payroll');
  const [params, setParams] = useSearchParams();
  const [month, setMonth] = useMonthParam();
  const me = useAuthStore((s) => s.user);
  const tab: MyTab = params.get('tab') === 'attendance' ? 'attendance' : 'pay';
  if (!me) return null;
  return (
    <div className="st-page">
      <PageHeader actions={<MonthPicker month={month} onChange={setMonth} />}>
        <Tabs
          label={t('my.tabs')}
          items={[
            { value: 'pay', label: t('my.pay') },
            { value: 'attendance', label: t('my.attendance') },
          ]}
          value={tab}
          onChange={(v) =>
            setParams((p) => {
              const q = new URLSearchParams(p);
              if (v === 'attendance') q.set('tab', v);
              else q.delete('tab');
              return q;
            })
          }
        />
      </PageHeader>
      <Reveal key={tab}>
        {tab === 'pay' ? (
          <div className="st-stack">
            <PayCard userId={me.id} name={me.name} month={month} />
            <ClosuresSection userId={me.id} />
          </div>
        ) : (
          <div className="st-stack">
            <Section>
              <DaysView userId={null} month={month} />
            </Section>
            <DaysOffEditor userId={me.id} />
          </div>
        )}
      </Reveal>
    </div>
  );
}
