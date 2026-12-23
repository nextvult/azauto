import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import {
  Badge,
  Button,
  PageHeader,
  PageTabs,
  toast,
  usePresenceValue,
  type PageTabItem,
} from '@/ui';
import { Ico } from '../icons';
import type { StaffMember } from '../types';
import { StaffDialog } from './StaffDialog';
import '../staff.css';

type DialogState = { user: StaffMember | null } | null;

/**
 * Xodimlar bo'limining umumiy qobig'i: sarlavha, sahifa tablari (har biri — o'z marshruti) va
 * xodim qo'shish/tahrirlash oynasi. Ichki sahifa `children(edit)` orqali oynani ochadi.
 */
export function StaffLayout({
  demo,
  count,
  children,
}: {
  /** «Namuna ma'lumot» belgisi matni (i18n kaliti). */
  demo: 'demo' | 'demoTeam';
  /** «Jamoa» tabidagi sanoq (faqat jamoa sahifasida — boshqa sahifa `/users` so'ramaydi). */
  count?: number | undefined;
  children: (edit: (user: StaffMember) => void) => ReactNode;
}) {
  const { t } = useTranslation('staff');
  const canManage = usePermission('users.manage');
  const [liveDialog, setDialog] = useState<DialogState>(null);
  // Yopilgan oyna chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const { value: dialog, open: dialogOpen } = usePresenceValue(liveDialog);
  const tabs = useStaffTabs(count);
  return (
    <div className="st-page">
      <PageHeader
        icon={<Ico name="xodimlar" />}
        title={t('page.title')}
        description={t('page.description')}
        actions={
          <>
            <Badge variant="outline">{t(demo)}</Badge>
            {canManage && (
              <Button variant="primary" onClick={() => setDialog({ user: null })}>
                <Ico name="foydalanuvchi-plus" />
                {t('page.add')}
              </Button>
            )}
          </>
        }
      />
      <div className="st-tabs">
        <PageTabs label={t('page.sections')} items={tabs} />
      </div>

      {children((user) => setDialog({ user }))}

      {dialog && (
        <StaffDialog
          key={dialog.user?.id ?? 'new'}
          open={dialogOpen}
          user={dialog.user}
          onClose={() => setDialog(null)}
          onDone={(created) => {
            setDialog(null);
            toast.success(created ? t('dialog.created') : t('dialog.updated'));
          }}
        />
      )}
    </div>
  );
}

/**
 * Xodimlar ↔ Oylik bo'limi tablari (maket `.tabs-sahifa`). Ro'yxat `payroll` feature'idagi bilan
 * bir xil (feature'lar bir-birini import qilmaydi) — har tab ruxsat bo'yicha ko'rinadi.
 */
function useStaffTabs(count: number | undefined): PageTabItem[] {
  const { t } = useTranslation('staff');
  const canAll = usePermission('payroll.readAll');
  const canAttendance = usePermission('attendance.manage');
  return [
    {
      to: '/staff',
      label: t('tabs.team'),
      icon: <Ico name="xodimlar" />,
      ...(count !== undefined ? { count } : {}),
    },
    { to: '/staff/schedule', label: t('tabs.schedule'), icon: <Ico name="kalendar" /> },
    ...(canAll ? [{ to: '/payroll', label: t('tabs.payroll'), icon: <Ico name="pul" /> }] : []),
    ...(canAttendance
      ? [{ to: '/payroll/attendance', label: t('tabs.attendance'), icon: <Ico name="soat" /> }]
      : []),
    { to: '/payroll/my', label: t('tabs.mine'), icon: <Ico name="foydalanuvchi" /> },
    ...(canAll
      ? [{ to: '/payroll/closed', label: t('tabs.closed'), icon: <Ico name="arxiv" /> }]
      : []),
  ];
}
