import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { create } from 'zustand';
import { ShellIcon } from '@/app/layout/icons';
import { onSessionEnd } from '@/auth/session';
import { usePermission } from '@/auth/usePermission';
import { Button, Dialog, toast, VisuallyHidden } from '@/ui';

// Yuqori paneldagi maket tugmalari (`.panel-ong`): «+ Buyurtma», davomat bloki, tizim holati
// belgisi. `TopBar.slots` ga ulanadi (manba 3.2 tartibi).

/** Hozirgi vaqt «09:12» (xodim brauzeri vaqti). */
function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** «+ Buyurtma» (maket `#yangi-buyurtma-tugma`): yangi buyurtma sahifasi. ≤1280 px faqat ikonka. */
export function OrderButton(): ReactNode {
  const { t } = useTranslation('shell');
  const navigate = useNavigate();
  // Marshrut `/orders/new` bilan bir xil ruxsat (ruxsatsiz xodimga 403 tugmasi ko'rinmasin).
  const allowed = usePermission('orders.create');
  if (!allowed) return null;
  return (
    <Button
      variant="primary"
      className="topbar__order"
      title={t('topbar.newOrder')}
      onClick={() => void navigate('/orders/new')}
    >
      <ShellIcon name="plus" />
      <span className="topbar__order-text">{t('topbar.order')}</span>
    </Button>
  );
}

/**
 * Davomat (maket `.davomat`, manba 5-modul). Backendda davomat API hali yo'q, shuning uchun holat
 * faqat shu tabning xotirasida (zustand, brauzer xotirasiga yozilmaydi — sahifa yangilansa
 * boshlang'ich holatga qaytadi): «Keldim» bosilsa kelgan vaqt yoziladi → «Ishdaman · 09:12 |
 * Ketdim»; «Ketdim» tasdiq oynasidan keyin → «Qaytib keldim». Davomat API kelganda shu store
 * so'rov/javobga almashtiriladi (komponent o'zgarmaydi).
 */
type AttendanceState = { status: 'out' | 'in' | 'left'; since: string | null };
const useAttendanceStore = create<AttendanceState>(() => ({ status: 'out', since: null }));
// Xavfsizlik (audit X-4): chiqishda/sessiya tugaganda tozalanadi — shu tabda boshqa xodim kirsa
// oldingi xodimning «Ishdaman · 09:12» holati ko'rinmasin.
onSessionEnd(() => useAttendanceStore.setState({ status: 'out', since: null }));

export function AttendanceControl(): ReactNode {
  const { t } = useTranslation('shell');
  const { status, since } = useAttendanceStore();
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Manba 01 § 2: admin davomat belgilamaydi — blok faqat `attendance.self` bilan (operator, optom).
  const allowed = usePermission('attendance.self');
  if (!allowed) return null;

  const arrive = (message: string) => {
    useAttendanceStore.setState({ status: 'in', since: hhmm(new Date()) });
    toast.success(message);
  };
  const leave = () => {
    const time = hhmm(new Date());
    useAttendanceStore.setState({ status: 'left', since: time });
    setConfirmOpen(false);
    toast.success(t('attendance.leftToast', { time }));
  };

  return (
    <>
      <div
        className="attendance"
        data-state={status}
        role="group"
        aria-label={t('attendance.label')}
      >
        {status === 'in' ? (
          <>
            <span className="attendance__status">
              <span className="attendance__dot" aria-hidden="true" />
              <span className="attendance__word">{t('attendance.working')} ·</span>{' '}
              <b className="attendance__time">{since}</b>
            </span>
            <button
              type="button"
              className="attendance__button"
              onClick={() => setConfirmOpen(true)}
            >
              {t('attendance.leave')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="attendance__button"
            onClick={() =>
              arrive(
                status === 'left'
                  ? t('attendance.backToast')
                  : t('attendance.arrivedToast', { time: hhmm(new Date()) }),
              )
            }
          >
            <ShellIcon name="check" />
            {status === 'left' ? t('attendance.back') : t('attendance.arrive')}
          </button>
        )}
      </div>
      {/* Maket `.panel-ajratgich`: davomat va belgilar orasida. */}
      <span className="topbar__divider" aria-hidden="true" />
      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        size="sm"
        title={t('attendance.confirmTitle')}
        description={t('attendance.confirmText', { time: since ?? '' })}
        footer={
          <>
            <Button onClick={() => setConfirmOpen(false)}>{t('attendance.cancel')}</Button>
            <Button variant="primary" onClick={leave}>
              {t('attendance.confirm')}
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </>
  );
}

/** Tizim holati sahifasi — belgi shu yerga olib boradi. */
const SYSTEM_STATUS_PATH = '/control/system';

/**
 * Tizim holati belgisi (maket `.tizim-belgi`). Ko'rinishi sahifa ruxsati bilan bir xil
 * (`analytics.read`). Tizim holati API hali yo'q: ogohlantirishlar soni ko'rsatilmaydi (soxta raqam
 * yo'q).
 */
export function SystemStatusButton(): ReactNode {
  const { t } = useTranslation('shell');
  const navigate = useNavigate();
  const allowed = usePermission('analytics.read');
  if (!allowed) return null;
  return (
    <button
      type="button"
      className="system-status"
      title={t('topbar.systemStatus')}
      onClick={() => void navigate(SYSTEM_STATUS_PATH)}
    >
      <ShellIcon name="warning" />
      <VisuallyHidden>{t('topbar.systemStatus')}</VisuallyHidden>
    </button>
  );
}
