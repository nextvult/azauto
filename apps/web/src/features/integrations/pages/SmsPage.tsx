import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Field, Input, Table, Textarea } from '@/ui';
import { connectSms, sendTestSms } from '../api';
import {
  Card,
  codeText,
  ErrorText,
  FullRow,
  IntegrationsTable,
  LoadError,
  Metric,
  Metrics,
  PageSkeleton,
  Stack,
  StatusBadge,
} from '../components/parts';
import { numOrNull, SaveRow, useSettingsDraft } from '../components/settingsDraft';
import { useIntegrationMutation, useIntegrations, useSmsStats, useSmsStatus } from '../queries';
import { useFormat } from '../useFormat';

const SMS_KEYS = [
  'sms.templates',
  'sms.limits',
  'sms.tgNotFoundEnabled',
  'sms.adQuietHours',
  'sms.balanceWarnUzs',
] as const;

type Templates = {
  formDay: string;
  formNight: string;
  tgNotFound: string;
  orderDelivered: string;
  padReminder: string;
};
type Limits = {
  formLeadDaily: number;
  formLeadPerPhoneHours: number;
  padReminderPerTick: number;
  tgNotFoundPerClientPerDay: number;
};
type Window = { start: string; end: string };

const TEMPLATE_KEYS: ReadonlyArray<keyof Templates> = [
  'orderDelivered',
  'padReminder',
  'formDay',
  'formNight',
  'tgNotFound',
];
const LIMIT_KEYS: ReadonlyArray<keyof Limits> = [
  'formLeadDaily',
  'formLeadPerPhoneHours',
  'padReminderPerTick',
  'tgNotFoundPerClientPerDay',
];

/**
 * `/settings/channels/sms` — SMS (Eskiz) (manba 4.17, tz/11 9.9): hisob (email, parol, jo'natuvchi),
 * holat bloklari (balans, bu oy yuborilgani, jo'natuvchi), avtomatik SMS matnlari va pul himoyasi
 * limitlari (`sms.templates`, `sms.limits`), sinov SMS. Turlarni yoqish — 6-modul qoidalari.
 */
export default function SmsPage() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const status = useSmsStatus();
  const stats = useSmsStats();
  const rows = useIntegrations('SMS_ESKIZ');
  const draft = useSettingsDraft(SMS_KEYS);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [from, setFrom] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [testText, setTestText] = useState('');
  const connect = useIntegrationMutation(connectSms, { onSuccess: () => setPassword('') });
  const test = useIntegrationMutation(sendTestSms);

  if (status.isPending) return <PageSkeleton />;
  if (status.isError)
    return <LoadError error={status.error} onRetry={() => void status.refetch()} />;
  const s = status.data;
  const templates = draft.value<Templates>('sms.templates');
  const limits = draft.value<Limits>('sms.limits');
  const quiet = draft.value<Window>('sms.adQuietHours');

  return (
    <Stack>
      <Card
        id="int-sms-status"
        title={t('sms.statusTitle')}
        actions={<StatusBadge status={s.status} />}
      >
        <Metrics>
          <Metric
            label={t('sms.balance')}
            value={s.balanceUzs === null ? '—' : t('sms.sum', { value: fmt.number(s.balanceUzs) })}
          />
          <Metric label={t('sms.sentThisMonth')} value={fmt.number(s.sentThisMonth)} />
          <Metric label={t('sms.from')} value={s.from ?? '—'} />
          <Metric
            label={t('col.lastError')}
            value={s.lastError ? codeText(t, s.lastError.code) : '—'}
          />
        </Metrics>
      </Card>

      {!s.connected && (
        <Card id="int-sms-connect" title={t('sms.accountTitle')}>
          <Field label={t('sms.email')}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          </Field>
          <Field label={t('sms.password')}>
            <Input
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
            />
          </Field>
          <Field label={t('sms.fromName')}>
            <Input maxLength={20} value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
          </Field>
          <FullRow>
            <Button
              variant="primary"
              disabled={email.trim().length < 3 || !password || !from.trim()}
              loading={connect.isPending}
              onClick={() => connect.mutate({ email: email.trim(), password, from: from.trim() })}
            >
              {t('action.save')}
            </Button>
            <ErrorText error={connect.error} />
          </FullRow>
        </Card>
      )}

      {rows.data && rows.data.items.length > 0 && (
        <Card id="int-sms-list" title={t('section.connection')} flush>
          <IntegrationsTable items={rows.data.items} caption={t('section.connection')} />
        </Card>
      )}

      {s.templates.length > 0 && (
        <Card id="int-sms-approved" title={t('sms.approvedTitle')} flush>
          <Table
            aria-label={t('sms.approvedTitle')}
            rows={s.templates}
            rowKey={(r) => r.id}
            columns={[
              { key: 'text', header: t('sms.text'), cell: (r) => r.text },
              { key: 'status', header: t('col.status'), cell: (r) => r.status },
            ]}
          />
        </Card>
      )}

      <Card id="int-sms-auto" title={t('sms.autoTitle')}>
        {TEMPLATE_KEYS.map((key) => (
          <div key={key} className="settings-field settings-field--full">
            <Field label={t(`sms.template.${key}`)}>
              <Textarea
                rows={2}
                value={templates[key]}
                onChange={(e) =>
                  draft.set('sms.templates', { ...templates, [key]: e.currentTarget.value })
                }
              />
            </Field>
          </div>
        ))}
        <div className="settings-field settings-field--full">
          <Checkbox
            appearance="switch"
            label={t('sms.tgNotFoundEnabled')}
            checked={draft.value<boolean>('sms.tgNotFoundEnabled')}
            onChange={(e) => draft.set('sms.tgNotFoundEnabled', e.currentTarget.checked)}
          />
        </div>
        {LIMIT_KEYS.map((key) => (
          <Field key={key} label={t(`sms.limit.${key}`)}>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              value={limits[key]}
              onChange={(e) =>
                draft.set('sms.limits', { ...limits, [key]: numOrNull(e.currentTarget.value) })
              }
            />
          </Field>
        ))}
        <Field label={t('sms.quietStart')}>
          <Input
            type="time"
            value={quiet.start}
            onChange={(e) =>
              draft.set('sms.adQuietHours', { ...quiet, start: e.currentTarget.value })
            }
          />
        </Field>
        <Field label={t('sms.quietEnd')}>
          <Input
            type="time"
            value={quiet.end}
            onChange={(e) =>
              draft.set('sms.adQuietHours', { ...quiet, end: e.currentTarget.value })
            }
          />
        </Field>
        <Field label={t('sms.balanceWarn')}>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            value={draft.value<number>('sms.balanceWarnUzs')}
            onChange={(e) => draft.set('sms.balanceWarnUzs', numOrNull(e.currentTarget.value))}
          />
        </Field>
        <SaveRow draft={draft} />
      </Card>

      {stats.data && (
        <Card id="int-sms-today" title={t('sms.todayTitle')}>
          <Metrics>
            <Metric label={t('sms.sent')} value={fmt.number(stats.data.sent)} />
            <Metric label={t('sms.parts')} value={fmt.number(stats.data.parts)} />
            {Object.entries(stats.data.skipped).map(([reason, n]) => (
              <Metric
                key={reason}
                label={t(`sms.skip.${reason}`, { defaultValue: reason })}
                value={fmt.number(n)}
              />
            ))}
          </Metrics>
        </Card>
      )}

      <Card id="int-sms-test" title={t('sms.testTitle')}>
        <Field label={t('sms.phone')}>
          <Input
            type="tel"
            value={testPhone}
            placeholder="+998"
            onChange={(e) => setTestPhone(e.currentTarget.value)}
          />
        </Field>
        <div className="settings-field settings-field--full">
          <Field label={t('sms.text')}>
            <Textarea
              rows={2}
              value={testText}
              onChange={(e) => setTestText(e.currentTarget.value)}
            />
          </Field>
        </div>
        <FullRow>
          <Button
            variant="primary"
            disabled={testPhone.trim().length < 5 || !testText.trim()}
            loading={test.isPending}
            onClick={() => test.mutate({ phone: testPhone.trim(), text: testText.trim() })}
          >
            {t('action.send')}
          </Button>
          {test.data && (
            <p className={test.data.status === 'QUEUED' ? 'int-ok' : 'int-error'} role="status">
              {test.data.status === 'QUEUED'
                ? t('sms.queued')
                : t(`sms.skip.${test.data.reason ?? 'UNKNOWN'}`, {
                    defaultValue: test.data.reason,
                  })}
            </p>
          )}
          <ErrorText error={test.error} />
        </FullRow>
      </Card>
    </Stack>
  );
}
