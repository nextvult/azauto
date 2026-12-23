import { loadTopBarSchemas } from './loadTopBarSchemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { ShellIcon } from '@/app/layout/icons';
import { usePermission } from '@/auth/usePermission';
import { i18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import { Button, Dialog, toast } from '@/ui';

// Yuqori paneldagi maket tugmalari (`.panel-ong`): «+ Buyurtma», davomat bloki, tizim holati
// belgisi. `TopBar.slots` ga ulanadi (manba 3.2 tartibi).

/** «+ Buyurtma» (maket `#yangi-buyurtma-tugma`): yangi buyurtma sahifasi. ≤1280 px faqat ikonka. */
export function OrderButton(): ReactNode {
  const { t } = useTranslation('shell');
  const navigate = useNavigate();
  const location = useLocation();
  // Marshrut `/orders/new` bilan bir xil ruxsat (ruxsatsiz xodimga 403 tugmasi ko'rinmasin).
  const allowed = usePermission('orders.create');
  // Buyurtmalar bo'limida sahifaning o'z «Yangi buyurtma» tugmasi bor — bir amal ikki joyda bo'lmasin.
  if (!allowed || location.pathname === '/orders' || location.pathname.startsWith('/orders/'))
    return null;
  return (
    <Button
      className="topbar__order"
      title={t('topbar.newOrder')}
      // `from`: «Yangi buyurtma» yopilganda kelgan sahifaga qaytiladi (NewOrderPage o'qiydi).
      onClick={() =>
        void navigate('/orders/new', {
          state: { from: location.pathname + location.search },
        })
      }
    >
      <ShellIcon name="plus" />
      <span className="topbar__order-text">{t('topbar.order')}</span>
    </Button>
  );
}

/**
 * `GET /attendance/me` kaliti. 5-modul feature'ining `staffKeys.me` bilan bir xil (app qatlami
 * feature'ni import qilmaydi, F.3.1): `attendance.state` socket hodisasi (features/staff/realtime.ts)
 * shu kalitni bekor qiladi.
 */
const ATTENDANCE_ME_KEY = ['staff', 'attendance-me'] as const;

type CheckBody = { lat?: number; lng?: number; accuracyM?: number };

/** Brauzer GPS (bir martalik). `null` — ruxsat yo'q yoki aniqlab bo'lmadi. */
function readPosition(): Promise<GeolocationPosition | null> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator))
    return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
      enableHighAccuracy: true,
      timeout: 15_000,
      maximumAge: 60_000,
    }),
  );
}

const toBody = (p: GeolocationPosition): CheckBody => ({
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  accuracyM: Math.round(p.coords.accuracy),
});

/** Joylashuv ruxsati AVVAL berilganmi (so'ralmaydi, 5.8.3). */
async function geolocationGranted(): Promise<boolean> {
  try {
    if (!('permissions' in navigator) || !('geolocation' in navigator)) return false;
    const st = await navigator.permissions.query({ name: 'geolocation' });
    return st.state === 'granted';
  } catch {
    return false;
  }
}

/**
 * Joylashuv ping'i (tz/07 5.8.3, manba 4.2): ruxsat avval berilgan bo'lsa, birinchi marta
 * `attendance.ping.firstDelaySeconds` (8) dan keyin, keyin har `intervalMinutes` (10) daqiqada
 * jimgina yuboriladi. Avtomatik so'rov — `X-User-Action: 0` (faollik emas, 5.7.2).
 */
function useLocationPing(enabled: boolean): void {
  const { data: settings } = usePublicSettingsQuery();
  // Sozlama kelguncha ping boshlanmaydi (standart qiymat uchun zod sxemalarini erta yuklamaslik — F.16.9).
  const cfg = settings?.['attendance.ping'];
  const firstDelaySeconds = cfg?.firstDelaySeconds;
  const intervalMinutes = cfg?.intervalMinutes;
  useEffect(() => {
    if (!enabled || firstDelaySeconds === undefined || intervalMinutes === undefined) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (stopped) return;
      if (await geolocationGranted()) {
        const pos = await readPosition();
        if (pos && !stopped) {
          const { pingBody } = await loadTopBarSchemas();
          await api
            .post('/attendance/ping', { body: pingBody.parse(toBody(pos)), userAction: false })
            .catch(() => undefined);
        }
      }
      if (!stopped) timer = setTimeout(() => void tick(), intervalMinutes * 60_000);
    };
    timer = setTimeout(() => void tick(), firstDelaySeconds * 1000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, firstDelaySeconds, intervalMinutes]);
}

/** 5-modul davomat xatosi → matn (`shell:attendance.errors.*`), qolgani umumiy (F.4.7). */
function attendanceError(e: unknown): string {
  if (isApiError(e)) {
    const key = `shell:attendance.errors.${e.code}`;
    const d = (e.details ?? {}) as { distanceM?: number };
    if (i18n.exists(key)) return i18n.t(key, { distance: d.distanceM ?? '' });
  }
  return errorMessage(e);
}

/**
 * Davomat (manba 05 § 4.3, tz/07 5.8.4, F.12.6): «Ishga keldim» / «● Ishdaman · 09:05 | Ketdim» /
 * «Qaytib keldim». Holat serverdan (`GET /attendance/me`). Avval do'kon internetidan yuboriladi;
 * server `ATTENDANCE_NOT_IN_ZONE` desa brauzer GPS'i so'raladi va qayta yuboriladi; GPS berilmasa
 * «Do'kon internetida emassiz…». «Ketdim» — tasdiq oynasi bilan. Faqat `attendance.self` (admin yo'q).
 */
export function AttendanceControl(): ReactNode {
  const { t } = useTranslation('shell');
  const qc = useQueryClient();
  const allowed = usePermission('attendance.self');
  const { data: settings } = usePublicSettingsQuery();
  // Sozlama kelguncha brauzer zonasi (ochiq sozlamalar boot'da yuklanadi — amalda darhol keladi).
  const timeZone =
    settings?.['company.timezone'] ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const me = useQuery({
    queryKey: ATTENDANCE_ME_KEY,
    queryFn: async ({ signal }) => {
      const { attendanceMeResponse } = await loadTopBarSchemas();
      return api.get('/attendance/me', { signal, schema: attendanceMeResponse });
    },
    staleTime: 30_000,
    enabled: allowed,
  });
  const tracked = allowed && me.data?.tracked === true;
  useLocationPing(tracked);
  const check = useMutation({
    mutationFn: async (kind: 'in' | 'out') => {
      const { checkBody, attendanceMarkSchema } = await loadTopBarSchemas();
      const send = (body: CheckBody) =>
        api.post(`/attendance/check-${kind}`, {
          body: checkBody.parse(body),
          schema: attendanceMarkSchema,
        });
      try {
        return await send({});
      } catch (e) {
        if (!isApiError(e) || e.code !== 'ATTENDANCE_NOT_IN_ZONE') throw e;
        const pos = await readPosition();
        if (!pos) throw e;
        return send(toBody(pos));
      }
    },
    meta: { silent: true },
    onSuccess: (mark, kind) => {
      const time = formatDate(mark.at, { locale: i18n.language, timeZone, style: 'time' });
      toast.success(
        kind === 'out'
          ? t('attendance.leftToast', { time })
          : me.data?.leftToday
            ? t('attendance.backToast', { time })
            : t('attendance.arrivedToast', { time }),
      );
    },
    onError: (e) => toast.error(attendanceError(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ATTENDANCE_ME_KEY }),
  });
  if (!tracked || !me.data) return null;
  const { open, since, leftToday } = me.data;
  const sinceTime = since
    ? formatDate(since, { locale: i18n.language, timeZone, style: 'time' })
    : '';

  return (
    <>
      <div
        className="attendance"
        data-state={open ? 'in' : leftToday ? 'left' : 'out'}
        role="group"
        aria-label={t('attendance.label')}
        aria-busy={check.isPending || undefined}
      >
        {open ? (
          <>
            <span className="attendance__status">
              <span className="attendance__dot" aria-hidden="true" />
              <span className="attendance__word">{t('attendance.working')} ·</span>{' '}
              <b className="attendance__time">{sinceTime}</b>
            </span>
            <button
              type="button"
              className="attendance__button"
              disabled={check.isPending}
              onClick={() => setConfirmOpen(true)}
            >
              {t('attendance.leave')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="attendance__button"
            disabled={check.isPending}
            onClick={() => check.mutate('in')}
          >
            <ShellIcon name="check" />
            {leftToday ? t('attendance.back') : t('attendance.arrive')}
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
        description={sinceTime ? t('attendance.confirmText', { time: sinceTime }) : undefined}
        footer={
          <>
            <Button onClick={() => setConfirmOpen(false)}>{t('attendance.cancel')}</Button>
            <Button
              variant="primary"
              disabled={check.isPending}
              onClick={() => {
                setConfirmOpen(false);
                check.mutate('out');
              }}
            >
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
