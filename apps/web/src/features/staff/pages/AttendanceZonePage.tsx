import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  Input,
  Section,
  Select,
  SkeletonList,
  toast,
} from '@/ui';
import { staffApi } from '../api';
import { useStaffFormat } from '../format';
import { Ico } from '../icons';
import { usePatchSettings, useZone, useZoneMutation } from '../queries';
import { TwoStepButton } from '../components/parts';
import '../staff.css';

const RADIUS_OPTIONS = [100, 200, 300, 500];

/** Brauzer GPS (bir martalik, aniq): `null` — ruxsat berilmadi yoki aniqlab bo'lmadi. */
function currentPosition(): Promise<GeolocationPosition | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
      enableHighAccuracy: true,
      timeout: 15_000,
    }),
  );
}

/**
 * Sozlamalar → «Davomat (do'kon IP/GPS)» (tz/07 5.6, manba 05 § 4.1): hozirgi internet va uning
 * holati, do'kon internetlari (Wi-Fi), bugun o'rganilgan manzillar (5.8.2), do'kon joylashuvlari
 * (GPS) va qabul qilish masofasi (100/200/300/500 m).
 */
export default function AttendanceZonePage() {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const zone = useZone();
  const addNet = useZoneMutation((label: string) => staffApi.addCurrentNetwork(label || undefined));
  const removeNet = useZoneMutation((ip: string) => staffApi.removeNetwork(ip));
  const addLoc = useZoneMutation((b: { name: string; lat: number; lng: number }) =>
    staffApi.addLocation(b),
  );
  const removeLoc = useZoneMutation((id: string) => staffApi.removeLocation(id));
  const patch = usePatchSettings();
  const [netLabel, setNetLabel] = useState('');
  const [locDialog, setLocDialog] = useState(false);

  if (zone.isPending) return <SkeletonList rows={6} label={t('loading')} />;
  if (zone.isError) return <ErrorState onRetry={() => void zone.refetch()} />;
  const z = zone.data;
  const radiusOptions = [...new Set([...RADIUS_OPTIONS, z.radiusMeters])].sort((a, b) => a - b);

  return (
    <div className="st-stack st-zone">
      <Section
        icon={<Ico name="wifi" />}
        title={t('zone.current')}
        actions={
          z.currentIsOffice ? (
            <Badge tone="success" dot>
              {t('zone.inOffice')}
            </Badge>
          ) : (
            <Badge tone="warning">{t('zone.notOffice')}</Badge>
          )
        }
      >
        <b className="st-mono">{z.currentIp ?? '—'}</b>
      </Section>

      <Section icon={<Ico name="wifi" />} title={t('zone.networks')}>
        {z.networks.length ? (
          <ul className="st-zone__list">
            {z.networks.map((n) => (
              <li key={n.ip}>
                <span className="st-mono">{n.ip}</span>
                {n.label && <span>{n.label}</span>}
                {z.currentIp === n.ip && <Badge tone="success">{t('zone.youAreHere')}</Badge>}
                <span className="st-muted">{f.date(n.addedAt)}</span>
                <TwoStepButton
                  size="sm"
                  variant="ghost"
                  aria-label={t('zone.removeNetwork', { ip: n.ip })}
                  label="✕"
                  confirmLabel={t('zone.confirmRemove')}
                  onConfirm={() => removeNet.mutate(n.ip)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="st-muted">{t('zone.noNetworks')}</p>
        )}
        <div className="st-zone__add">
          <Input
            aria-label={t('zone.networkLabel')}
            placeholder={t('zone.networkLabel')}
            maxLength={60}
            value={netLabel}
            onChange={(e) => setNetLabel(e.target.value)}
          />
          <Button
            disabled={addNet.isPending}
            onClick={() =>
              addNet.mutate(netLabel.trim(), {
                onSuccess: () => {
                  setNetLabel('');
                  toast.success(t('zone.networkAdded'));
                },
              })
            }
          >
            <Ico name="plus" />
            {t('zone.addCurrent')}
          </Button>
        </div>
        {!!z.learnedToday.length && (
          <div className="st-zone__learned">
            <h4>{t('zone.learnedToday')}</h4>
            <ul className="st-zone__list">
              {z.learnedToday.map((l) => (
                <li key={l.ip}>
                  <span className="st-mono">{l.ip}</span>
                  <span className="st-muted">
                    {t(`zone.reason.${l.reason}`, { defaultValue: l.reason })} ·{' '}
                    {f.time(l.learnedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section icon={<Ico name="joy" />} title={t('zone.locations')}>
        {z.locations.length ? (
          <ul className="st-zone__list">
            {z.locations.map((l) => (
              <li key={l.id}>
                <b>{l.name}</b>
                <a
                  href={`https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=17/${l.lat}/${l.lng}`}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {t('zone.onMap')}
                </a>
                <TwoStepButton
                  size="sm"
                  variant="ghost"
                  aria-label={t('zone.removeLocation', { name: l.name })}
                  label="✕"
                  confirmLabel={t('zone.confirmRemove')}
                  onConfirm={() => removeLoc.mutate(l.id)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="st-muted">{t('zone.noLocations')}</p>
        )}
        <div className="st-zone__add">
          <Button onClick={() => setLocDialog(true)}>
            <Ico name="joy" />
            {t('zone.addHere')}
          </Button>
          <Field label={t('zone.radius')}>
            <Select
              value={String(z.radiusMeters)}
              options={radiusOptions.map((r) => ({
                value: String(r),
                label: t('zone.meters', { n: r }),
              }))}
              disabled={patch.isPending}
              onChange={(e) =>
                patch.mutate([
                  {
                    key: 'attendance.radiusMeters',
                    scope: 'GLOBAL',
                    value: Number(e.target.value),
                  },
                ])
              }
            />
          </Field>
        </div>
      </Section>
      {locDialog && (
        <LocationDialog
          onClose={() => setLocDialog(false)}
          onSave={(b) =>
            addLoc.mutate(b, {
              onSuccess: () => {
                toast.success(t('zone.locationAdded'));
                setLocDialog(false);
              },
            })
          }
          busy={addLoc.isPending}
        />
      )}
    </div>
  );
}

/** «＋ Turgan joyimni qo'shish»: nom so'raladi, joylashuv brauzer GPS'idan. */
function LocationDialog({
  onClose,
  onSave,
  busy,
}: {
  onClose: () => void;
  onSave: (b: { name: string; lat: number; lng: number }) => void;
  busy: boolean;
}) {
  const { t } = useTranslation('staff');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [locating, setLocating] = useState(false);
  const save = async () => {
    if (!name.trim()) return setError(t('zone.nameRequired'));
    setLocating(true);
    const pos = await currentPosition();
    setLocating(false);
    if (!pos) return setError(t('zone.gpsDenied'));
    onSave({ name: name.trim(), lat: pos.coords.latitude, lng: pos.coords.longitude });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={t('zone.addHere')}
      footer={
        <>
          <Button onClick={onClose}>{t('form.cancel')}</Button>
          <Button variant="primary" disabled={busy || locating} onClick={() => void save()}>
            {t('form.save')}
          </Button>
        </>
      }
    >
      <Field label={t('zone.locationName')} required error={error}>
        <Input
          autoFocus
          maxLength={60}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
        />
      </Field>
    </Dialog>
  );
}
