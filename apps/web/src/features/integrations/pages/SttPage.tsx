import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Field, Input, Select } from '@/ui';
import { connectStt, disconnectIntegration, putSecrets, putSttBalance } from '../api';
import {
  Card,
  ConfirmButton,
  ErrorText,
  FullRow,
  LoadError,
  Metric,
  Metrics,
  PageSkeleton,
  Stack,
  StatusBadge,
} from '../components/parts';
import { numOrNull, SaveRow, useSettingsDraft } from '../components/settingsDraft';
import { useAiStatus, useIntegrationMutation, useIntegrations, useSttStatus } from '../queries';
import { useFormat } from '../useFormat';

const STT_KEYS = [
  'stt.language',
  'stt.auto',
  'stt.dailyLimitMinutes',
  'stt.minCallSec',
  'stt.perUserDaily',
  'stt.pricePerMinute',
  'stt.balanceWarnMinutes',
] as const;
type Auto = { enabled: boolean; calls: boolean; voiceMessages: boolean };

/**
 * `/settings/stt` — Ovoz → matn (Aisha) (manba 4.20, tz/11 9.11): holat (ulanish, shu oy soni va
 * daqiqasi, bugungi daqiqa, balans, AI tahlil), kalit va asosiy til, avtomatik o'girish, kunlik
 * limitlar, balans (1 daqiqa narxi, kiritilgan, sarflangan, shu oy, qoldiq, ogohlantirish chegarasi),
 * «Kalitni o'chirish».
 */
export default function SttPage() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const status = useSttStatus();
  const ai = useAiStatus();
  const rows = useIntegrations('STT_AISHA');
  const draft = useSettingsDraft(STT_KEYS);
  const [apiKey, setApiKey] = useState('');
  const [credits, setCredits] = useState('');
  const row = rows.data?.items[0] ?? null;
  const connect = useIntegrationMutation(
    (key: string) => (row ? putSecrets(row.id, { apiKey: key }) : connectStt(key)),
    { onSuccess: () => setApiKey('') },
  );
  const remove = useIntegrationMutation(disconnectIntegration);
  const balance = useIntegrationMutation(putSttBalance, { onSuccess: () => setCredits('') });

  if (status.isPending) return <PageSkeleton />;
  if (status.isError)
    return <LoadError error={status.error} onRetry={() => void status.refetch()} />;
  const s = status.data;
  const b = s.balance;
  const auto = draft.value<Auto>('stt.auto');
  const num = (key: string) => (
    <Field label={t(`stt.${key.slice(4)}`)}>
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        value={draft.value<number | null>(key) ?? ''}
        onChange={(e) => draft.set(key, numOrNull(e.currentTarget.value))}
      />
    </Field>
  );
  const show = (v: number | null) => (v === null ? '—' : fmt.number(Math.round(v * 100) / 100));

  return (
    <Stack>
      <Card
        id="int-stt-status"
        title={t('stt.statusTitle')}
        actions={<StatusBadge status={s.status} />}
      >
        <Metrics>
          <Metric label={t('stt.monthCount')} value={fmt.number(s.monthCount)} />
          <Metric label={t('stt.monthMinutes')} value={fmt.number(s.monthMinutes)} />
          <Metric label={t('stt.todayMinutes')} value={fmt.number(s.todayMinutes)} />
          <Metric label={t('stt.balanceLeft')} value={show(b.credits)} />
          <Metric label={t('stt.aiAnalysis')} value={<StatusBadge status={ai.data?.status} />} />
        </Metrics>
      </Card>

      <Card id="int-stt-key" title={t('stt.keyTitle')}>
        <Field label={t('stt.apiKey')}>
          <Input
            type="password"
            autoComplete="off"
            value={apiKey}
            placeholder={row?.secrets.apiKey?.isSet ? t('secret.saved') : ''}
            onChange={(e) => setApiKey(e.currentTarget.value)}
          />
        </Field>
        <Field label={t('stt.language')}>
          <Select
            value={draft.value<string>('stt.language')}
            options={['uz', 'ru', 'en'].map((l) => ({ value: l, label: t(`lang.${l}`) }))}
            onChange={(e) => draft.set('stt.language', e.currentTarget.value)}
          />
        </Field>
        <FullRow>
          <Button
            variant="primary"
            disabled={apiKey.trim().length < 8}
            loading={connect.isPending}
            onClick={() => connect.mutate(apiKey.trim())}
          >
            {t('action.saveKey')}
          </Button>
          {row && (
            <ConfirmButton
              label={t('stt.deleteKey')}
              title={t('stt.deleteKey')}
              text={t('confirm.disconnectText')}
              onConfirm={() => remove.mutateAsync(row.id)}
            />
          )}
          <ErrorText error={connect.error ?? remove.error} />
        </FullRow>
      </Card>

      <Card id="int-stt-auto" title={t('stt.autoTitle')}>
        <div className="settings-field settings-field--full">
          <Checkbox
            appearance="switch"
            label={t('stt.autoEnabled')}
            checked={auto.enabled}
            onChange={(e) => draft.set('stt.auto', { ...auto, enabled: e.currentTarget.checked })}
          />
        </div>
        <div className="settings-field">
          <Checkbox
            appearance="switch"
            label={t('stt.autoCalls')}
            checked={auto.calls}
            onChange={(e) => draft.set('stt.auto', { ...auto, calls: e.currentTarget.checked })}
          />
        </div>
        <div className="settings-field">
          <Checkbox
            appearance="switch"
            label={t('stt.autoVoice')}
            checked={auto.voiceMessages}
            onChange={(e) =>
              draft.set('stt.auto', { ...auto, voiceMessages: e.currentTarget.checked })
            }
          />
        </div>
        {num('stt.dailyLimitMinutes')}
        {num('stt.minCallSec')}
        {num('stt.perUserDaily')}
        {num('stt.pricePerMinute')}
        {num('stt.balanceWarnMinutes')}
        <SaveRow draft={draft} />
      </Card>

      <Card id="int-stt-balance" title={t('stt.balanceTitle')}>
        <Metrics>
          <Metric label={t('stt.setCredits')} value={show(b.setCredits)} />
          <Metric label={t('stt.spentCredits')} value={show(b.spentCredits)} />
          <Metric label={t('stt.monthCredits')} value={show(s.monthCredits)} />
          <Metric label={t('stt.balanceLeft')} value={show(b.credits)} />
          <Metric label={t('stt.minutesLeft')} value={show(b.minutes)} />
          <Metric label={t('stt.balanceSetAt')} value={fmt.dateTime(b.balanceSetAt)} />
        </Metrics>
        <Field label={t('stt.newBalance')}>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            value={credits}
            onChange={(e) => setCredits(e.currentTarget.value)}
          />
        </Field>
        <FullRow>
          <Button
            variant="primary"
            disabled={!s.connected || numOrNull(credits) === null}
            loading={balance.isPending}
            onClick={() => balance.mutate(numOrNull(credits) ?? 0)}
          >
            {t('action.save')}
          </Button>
          <ErrorText error={balance.error} />
        </FullRow>
      </Card>
    </Stack>
  );
}
