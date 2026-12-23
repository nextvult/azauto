import type { ApkApp, PairingCodeResponse, Segment } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Banner, Button, Field, Input, Select, Table } from '@/ui';
import { connectPbx, createPairingCode, revokeDevice, uploadApk } from '../api';
import { SegmentField } from '../components/fields';
import {
  Card,
  ConfirmButton,
  ErrorText,
  FullRow,
  IntegrationsTable,
  LoadError,
  Metric,
  Metrics,
  PageSkeleton,
  Stack,
} from '../components/parts';
import { numOrNull, SaveRow, useSettingsDraft } from '../components/settingsDraft';
import {
  useApk,
  useDevices,
  useIntegrationMutation,
  useIntegrations,
  useStaffOptions,
} from '../queries';
import { useFormat } from '../useFormat';

const PHONE_KEYS = [
  'telephony.deviceMonitorHours',
  'telephony.deviceOfflineMinutes',
  'telephony.ownerFirstRingSec',
] as const;
type Window = { start: string; end: string };

/**
 * `/settings/phone` — Telefon ilovasi (Android) (manba 4.23, 5.2; tz/11 9.10.4) va ofis stansiyasi
 * (PBX agent, 9.10.3): ilova faylini yuklab olish (yig'ilmagan bo'lsa ogohlantirish), ulangan
 * telefonlar (xodim, liniya, model, oxirgi aloqa, «Ajratish»), yangi telefon ulash formasi
 * (xodim, liniya, bo'lim → 6 xonali kod, 15 daqiqa).
 */
export default function PhonePage() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const canManage = usePermission('integrations.manage');
  const canSettings = usePermission('settings.manage');
  const devices = useDevices();
  const apk = useApk();
  const staff = useStaffOptions();
  const draft = useSettingsDraft(PHONE_KEYS);
  const [userId, setUserId] = useState('');
  const [line, setLine] = useState('');
  const [segment, setSegment] = useState<Segment>('RETAIL');
  const [code, setCode] = useState<PairingCodeResponse | null>(null);
  const pair = useIntegrationMutation(createPairingCode, { onSuccess: setCode });
  const revoke = useIntegrationMutation(revokeDevice);

  if (devices.isPending) return <PageSkeleton />;
  if (devices.isError)
    return <LoadError error={devices.error} onRetry={() => void devices.refetch()} />;
  const notBuilt = apk.error?.code === 'TEL_APK_NOT_BUILT';
  const hours = draft.value<Window>('telephony.deviceMonitorHours');

  return (
    <Stack>
      <Card
        id="int-phone-apk"
        title={t('phone.appTitle')}
        actions={
          apk.data ? (
            <a className="ui-button" data-size="sm" href={apk.data.url} download={apk.data.name}>
              {t('phone.download')}
            </a>
          ) : undefined
        }
      >
        {notBuilt && (
          <div className="settings-field settings-field--full">
            <Banner tone="warning">{t('errors:TEL_APK_NOT_BUILT')}</Banner>
          </div>
        )}
        {apk.data && (
          <Metrics>
            <Metric label={t('phone.apkName')} value={apk.data.name} />
            <Metric label={t('phone.apkUploaded')} value={fmt.dateTime(apk.data.uploadedAt)} />
          </Metrics>
        )}
        {apk.error && !notBuilt && <ErrorText error={apk.error} />}
        {canManage && <ApkUpload />}
      </Card>

      <Card id="int-phone-devices" title={t('phone.devicesTitle')} flush>
        <Table
          aria-label={t('phone.devicesTitle')}
          rows={devices.data.items}
          rowKey={(d) => d.id}
          empty={t('empty.devices')}
          columns={[
            { key: 'user', header: t('col.staff'), cell: (d) => d.userName ?? '—' },
            { key: 'line', header: t('phone.line'), cell: (d) => d.line },
            { key: 'segment', header: t('col.segment'), cell: (d) => t(`segment.${d.segment}`) },
            { key: 'model', header: t('phone.model'), cell: (d) => d.model ?? '—' },
            { key: 'seen', header: t('phone.lastSeen'), cell: (d) => fmt.ago(d.lastSeenAt) },
            {
              key: 'actions',
              header: <span className="ui-visually-hidden">{t('col.actions')}</span>,
              cell: (d) => (
                <ConfirmButton
                  label={t('phone.revoke')}
                  title={t('phone.revokeTitle', { name: d.userName ?? d.line })}
                  text={t('phone.revokeText')}
                  onConfirm={() => revoke.mutateAsync(d.id)}
                />
              ),
            },
          ]}
        />
        <ErrorText error={revoke.error} />
      </Card>

      <Card id="int-phone-pair" title={t('phone.pairTitle')}>
        <Field label={t('col.staff')}>
          <Select
            value={userId}
            placeholder={t('phone.pickStaff')}
            options={(staff.data?.items ?? []).map((u) => ({ value: u.id, label: u.name }))}
            onChange={(e) => setUserId(e.currentTarget.value)}
          />
        </Field>
        <Field label={t('phone.line')}>
          <Input type="tel" value={line} onChange={(e) => setLine(e.currentTarget.value)} />
        </Field>
        <SegmentField value={segment} onChange={setSegment} />
        <FullRow>
          <Button
            variant="primary"
            disabled={!userId || !line.trim()}
            loading={pair.isPending}
            onClick={() => pair.mutate({ userId, line: line.trim(), segment })}
          >
            {t('phone.getCode')}
          </Button>
          <ErrorText error={pair.error} />
        </FullRow>
        {code && (
          <Metrics>
            <Metric
              label={t('phone.code')}
              value={<strong className="int-code">{code.code}</strong>}
            />
            <Metric label={t('phone.expiresAt')} value={fmt.dateTime(code.expiresAt)} />
          </Metrics>
        )}
      </Card>

      {canSettings && (
        <Card id="int-phone-settings" title={t('phone.monitorTitle')}>
          <Field label={t('phone.monitorFrom')}>
            <Input
              type="time"
              value={hours.start}
              onChange={(e) =>
                draft.set('telephony.deviceMonitorHours', {
                  ...hours,
                  start: e.currentTarget.value,
                })
              }
            />
          </Field>
          <Field label={t('phone.monitorTo')}>
            <Input
              type="time"
              value={hours.end}
              onChange={(e) =>
                draft.set('telephony.deviceMonitorHours', { ...hours, end: e.currentTarget.value })
              }
            />
          </Field>
          <Field label={t('phone.offlineMinutes')}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              value={draft.value<number | null>('telephony.deviceOfflineMinutes') ?? ''}
              onChange={(e) =>
                draft.set('telephony.deviceOfflineMinutes', numOrNull(e.currentTarget.value))
              }
            />
          </Field>
          <Field label={t('phone.ownerFirstRingSec')}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              value={draft.value<number | null>('telephony.ownerFirstRingSec') ?? ''}
              onChange={(e) =>
                draft.set('telephony.ownerFirstRingSec', numOrNull(e.currentTarget.value))
              }
            />
          </Field>
          <SaveRow draft={draft} />
        </Card>
      )}

      {canManage && <PbxCard />}
    </Stack>
  );
}

/** APK yuklash (9.19: `PUT /integrations/apps/:app/apk`, `sim-phone` | `crm-shell`). */
function ApkUpload() {
  const { t } = useTranslation('integrations');
  const [app, setApp] = useState<ApkApp>('sim-phone');
  const [file, setFile] = useState<File | null>(null);
  const upload = useIntegrationMutation(
    (v: { app: ApkApp; file: File }) => uploadApk(v.app, v.file),
    {
      onSuccess: () => setFile(null),
    },
  );
  return (
    <>
      <Field label={t('phone.apkApp')}>
        <Select
          value={app}
          options={[
            { value: 'sim-phone', label: t('phone.app.sim-phone') },
            { value: 'crm-shell', label: t('phone.app.crm-shell') },
          ]}
          onChange={(e) => setApp(e.currentTarget.value as ApkApp)}
        />
      </Field>
      <Field label={t('phone.apkFile')}>
        <Input
          type="file"
          accept=".apk,application/vnd.android.package-archive"
          onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
        />
      </Field>
      <FullRow>
        <Button
          disabled={!file}
          loading={upload.isPending}
          onClick={() => file && upload.mutate({ app, file })}
        >
          {t('phone.upload')}
        </Button>
        <ErrorText error={upload.error} />
      </FullRow>
    </>
  );
}

/** Ofis stansiyasi agenti (9.10.3): nom, ruxsat etilgan IP, liniyalar → bir martalik `agentKey`. */
function PbxCard() {
  const { t } = useTranslation('integrations');
  const list = useIntegrations('PBX');
  const [name, setName] = useState('');
  const [ips, setIps] = useState('');
  const [lines, setLines] = useState<Array<{ number: string; segment: Segment }>>([]);
  const [key, setKey] = useState<string | null>(null);
  const connect = useIntegrationMutation(connectPbx, {
    onSuccess: (r) => {
      setKey(r.agentKey);
      setName('');
      setIps('');
      setLines([]);
    },
  });
  const ipList = ips
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return (
    <Card id="int-pbx" title={t('pbx.title')}>
      <Field label={t('pbx.name')}>
        <Input value={name} onChange={(e) => setName(e.currentTarget.value)} />
      </Field>
      <Field label={t('pbx.ips')}>
        <Input
          value={ips}
          placeholder="10.0.0.5, 10.0.0.6"
          onChange={(e) => setIps(e.currentTarget.value)}
        />
      </Field>
      {lines.map((l, i) => (
        <div key={i} className="settings-field settings-field--full int-line">
          <Field label={t('pbx.line', { n: i + 1 })}>
            <Input
              value={l.number}
              onChange={(e) => {
                const v = e.currentTarget.value;
                setLines((ls) => ls.map((x, j) => (j === i ? { ...x, number: v } : x)));
              }}
            />
          </Field>
          <SegmentField
            value={l.segment}
            onChange={(s) =>
              setLines((ls) => ls.map((x, j) => (j === i ? { ...x, segment: s } : x)))
            }
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
          >
            {t('action.remove')}
          </Button>
        </div>
      ))}
      <FullRow>
        <Button
          size="sm"
          onClick={() => setLines((ls) => [...ls, { number: '', segment: 'RETAIL' }])}
        >
          {t('pbx.addLine')}
        </Button>
        <Button
          variant="primary"
          disabled={!name.trim() || !ipList.length || lines.some((l) => !l.number.trim())}
          loading={connect.isPending}
          onClick={() =>
            connect.mutate({
              name: name.trim(),
              allowedIps: ipList,
              lines: lines.map((l) => ({
                number: l.number.trim(),
                segment: l.segment,
                isWholesale: l.segment === 'WHOLESALE',
              })),
            })
          }
        >
          {t('action.connect')}
        </Button>
        <ErrorText error={connect.error} />
      </FullRow>
      {key && (
        <div className="settings-field settings-field--full">
          <Field label={t('pbx.agentKey')}>
            <Input readOnly value={key} onFocus={(e) => e.currentTarget.select()} />
          </Field>
        </div>
      )}
      {list.data && list.data.items.length > 0 && (
        <div className="settings-field settings-field--full">
          <IntegrationsTable items={list.data.items} caption={t('pbx.title')} />
        </div>
      )}
    </Card>
  );
}
