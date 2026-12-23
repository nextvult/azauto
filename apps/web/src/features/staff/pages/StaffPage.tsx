import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import { Button, PageHeader, Reveal, Tabs, type TabItem } from '@/ui';
import { AttendanceTab } from '../components/AttendanceTab';
import { MonthPicker } from '../components/parts';
import { PayrollTab } from '../components/PayrollTab';
import { ScheduleTab } from '../components/ScheduleTab';
import { TeamTab } from '../components/TeamTab';
import { Ico } from '../icons';
import { useMonthParam } from '../month';
import { useAttendanceSummary } from '../queries';
import '../staff.css';

type StaffTab = 'team' | 'payroll' | 'attendance' | 'schedule';

/**
 * «Xodimlar» (manba 05 § 3, tz/12 F.8.2 `/staff`): admin uchun 4 bo'lim — Jamoa, Oylik, Davomat,
 * Jadval va stavkalar (har biri o'z ruxsati bilan). Bo'lim `?tab=`, oy `?oy=`, tanlangan xodim
 * `?xodim=` da (F5 da saqlanadi). Oylik va Davomatda o'ngda oy tanlash.
 */
export default function StaffPage() {
  const { t } = useTranslation('staff');
  const [params, setParams] = useSearchParams();
  const [month, setMonth] = useMonthParam();
  const can = {
    team: usePermission('dashboard.team'),
    payroll: usePermission('payroll.readAll'),
    attendance: usePermission('attendance.manage'),
    schedule: usePermission('schedule.manage'),
  };
  const items: TabItem<StaffTab>[] = (
    [
      { value: 'team', label: t('tabs.team') },
      { value: 'payroll', label: t('tabs.payroll') },
      { value: 'attendance', label: t('tabs.attendance') },
      { value: 'schedule', label: t('tabs.schedule') },
    ] as const
  ).filter((i) => can[i.value]);
  const raw = params.get('tab') as StaffTab | null;
  const tab: StaffTab = items.find((i) => i.value === raw)?.value ?? items[0]?.value ?? 'team';
  const selected = params.get('xodim');

  const go = (next: { tab?: StaffTab; xodim?: string | null }) =>
    setParams(
      (p) => {
        const q = new URLSearchParams(p);
        if (next.tab) q.set('tab', next.tab);
        if (next.xodim !== undefined) {
          if (next.xodim) q.set('xodim', next.xodim);
          else q.delete('xodim');
        }
        return q;
      },
      { replace: !next.tab },
    );

  const monthly = tab === 'payroll' || tab === 'attendance';
  // «Qo'lda belgilash» (5.8.6) — tablar qatorida; faqat davomatda xodim bo'lsa (kesh AttendanceTab bilan bir).
  const [mark, setMark] = useState(false);
  const summary = useAttendanceSummary(month, tab === 'attendance');
  const canMark = tab === 'attendance' && !!summary.data?.items.length;
  return (
    <div className="st-page">
      <PageHeader
        fab={false}
        actions={
          monthly ? (
            <>
              {canMark && (
                <Button size="sm" onClick={() => setMark(true)}>
                  <Ico name="tahrir" />
                  {t('attendance.manualMark')}
                </Button>
              )}
              <MonthPicker month={month} onChange={setMonth} />
            </>
          ) : undefined
        }
      >
        <Tabs label={t('tabs.label')} items={items} value={tab} onChange={(v) => go({ tab: v })} />
      </PageHeader>
      <Reveal key={tab}>
        {tab === 'team' && <TeamTab onOpen={(id) => go({ tab: 'payroll', xodim: id })} />}
        {tab === 'payroll' && (
          <PayrollTab month={month} selected={selected} onSelect={(id) => go({ xodim: id })} />
        )}
        {tab === 'attendance' && (
          <AttendanceTab month={month} mark={mark} onMarkClose={() => setMark(false)} />
        )}
        {tab === 'schedule' && (
          <ScheduleTab selected={selected} onSelect={(id) => go({ xodim: id })} />
        )}
      </Reveal>
    </div>
  );
}
