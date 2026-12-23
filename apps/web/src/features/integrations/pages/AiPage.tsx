import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Field, Input, Textarea } from '@/ui';
import { connectAi, testAi } from '../api';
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
import { numOrNull, RuleSwitch, SaveRow, useSettingsDraft } from '../components/settingsDraft';
import { useAiStatus, useIntegrationMutation, useIntegrations } from '../queries';
import { useFormat } from '../useFormat';

const AI_KEYS = ['ai.models', 'ai.companyInfo', 'ai.monthlyBudgetUsd', 'ai.receipts'] as const;
const NIGHT_KEYS = ['automation.nightAutoReply'] as const;
const NIGHT_CHANNELS = [
  'WHATSAPP',
  'TELEGRAM',
  'TELEGRAM_BUSINESS',
  'INSTAGRAM',
  'MESSENGER',
] as const;

type Night = { window: { start: string; end: string }; channels: string[] } & Record<
  string,
  unknown
>;

/**
 * `/settings/ai` — AI yordamchi (manba 4.19, tz/11 9.12): holat paneli (ulanish, bu oy so'rovlar,
 * taxminiy xarajat $, model, oxirgi xato), Anthropic kaliti (saqlangach ko'rsatilmaydi), model,
 * kompaniya haqida ma'lumot; «🌙 ish vaqtidan keyin avtojavob», «🔎 kartochkani to'ldirish» va
 * «Lid nazorati» almashtirgichlari — 6-modul qoidalari (tz/08 927).
 */
export default function AiPage() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const status = useAiStatus();
  const rows = useIntegrations('AI_CLAUDE');
  const draft = useSettingsDraft(AI_KEYS);
  const night = useSettingsDraft(NIGHT_KEYS);
  const [apiKey, setApiKey] = useState('');
  const connect = useIntegrationMutation(connectAi, { onSuccess: () => setApiKey('') });
  const test = useIntegrationMutation(testAi);

  if (status.isPending) return <PageSkeleton />;
  if (status.isError)
    return <LoadError error={status.error} onRetry={() => void status.refetch()} />;
  const s = status.data;
  const models = draft.value<{ main: string; fast: string }>('ai.models');
  const receipts = draft.value<{ enabled: boolean }>('ai.receipts');
  const n = night.value<Night>('automation.nightAutoReply');
  const keyFormatOk = apiKey === '' || apiKey.trim().startsWith('sk-ant-');

  return (
    <Stack>
      <Card
        id="int-ai-status"
        title={t('ai.statusTitle')}
        actions={<StatusBadge status={s.status} />}
      >
        <Metrics>
          <Metric label={t('ai.requests')} value={fmt.number(s.month.requests)} />
          <Metric label={t('ai.cost')} value={`$${s.month.costUsd.toFixed(2)}`} />
          <Metric label={t('ai.model')} value={s.models.main} />
          <Metric
            label={t('col.lastError')}
            value={s.lastError?.code ? codeText(t, s.lastError.code) : '—'}
          />
        </Metrics>
      </Card>

      <Card id="int-ai-connect" title={t('ai.connectTitle')}>
        <Field label={t('ai.apiKey')} error={keyFormatOk ? undefined : t('errors:AI_KEY_FORMAT')}>
          <Input
            type="password"
            autoComplete="off"
            value={apiKey}
            placeholder={s.connected ? t('secret.saved') : 'sk-ant-…'}
            onChange={(e) => setApiKey(e.currentTarget.value)}
          />
        </Field>
        <FullRow>
          <Button
            variant="primary"
            disabled={!apiKey.trim() || !keyFormatOk}
            loading={connect.isPending}
            onClick={() => connect.mutate(apiKey.trim())}
          >
            {t('action.save')}
          </Button>
          <Button disabled={!s.connected} loading={test.isPending} onClick={() => test.mutate()}>
            {t('action.testConnection')}
          </Button>
          {test.data && (
            <p className={test.data.ok ? 'int-ok' : 'int-error'} role="status">
              {test.data.ok
                ? t(test.data.sandbox ? 'verify.sandbox' : 'verify.ok')
                : codeText(t, test.data.code)}
            </p>
          )}
          <ErrorText error={connect.error ?? test.error} />
        </FullRow>
      </Card>

      {rows.data && rows.data.items.length > 0 && (
        <Card id="int-ai-list" title={t('section.connection')} flush>
          <IntegrationsTable items={rows.data.items} caption={t('section.connection')} />
        </Card>
      )}

      <Card id="int-ai-settings" title={t('ai.settingsTitle')}>
        <Field label={t('ai.modelMain')}>
          <Input
            value={models.main}
            onChange={(e) => draft.set('ai.models', { ...models, main: e.currentTarget.value })}
          />
        </Field>
        <Field label={t('ai.modelFast')}>
          <Input
            value={models.fast}
            onChange={(e) => draft.set('ai.models', { ...models, fast: e.currentTarget.value })}
          />
        </Field>
        <div className="settings-field settings-field--full">
          <Field label={t('ai.companyInfo')}>
            <Textarea
              rows={8}
              value={draft.value<string>('ai.companyInfo')}
              onChange={(e) => draft.set('ai.companyInfo', e.currentTarget.value)}
            />
          </Field>
        </div>
        <Field label={t('ai.budget')}>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            value={draft.value<number | null>('ai.monthlyBudgetUsd') ?? ''}
            onChange={(e) => draft.set('ai.monthlyBudgetUsd', numOrNull(e.currentTarget.value))}
          />
        </Field>
        <div className="settings-field">
          <Checkbox
            appearance="switch"
            label={t('ai.receipts')}
            checked={receipts.enabled}
            onChange={(e) => draft.set('ai.receipts', { enabled: e.currentTarget.checked })}
          />
        </div>
        <SaveRow draft={draft} />
      </Card>

      <Card id="int-ai-night" title={t('ai.nightTitle')}>
        <RuleSwitch ruleKey="night_autoreply" label={t('ai.nightEnabled')} />
        <Field label={t('ai.from')}>
          <Input
            type="time"
            value={n.window.start}
            onChange={(e) =>
              night.set('automation.nightAutoReply', {
                ...n,
                window: { ...n.window, start: e.currentTarget.value },
              })
            }
          />
        </Field>
        <Field label={t('ai.to')}>
          <Input
            type="time"
            value={n.window.end}
            onChange={(e) =>
              night.set('automation.nightAutoReply', {
                ...n,
                window: { ...n.window, end: e.currentTarget.value },
              })
            }
          />
        </Field>
        <fieldset className="settings-field settings-field--full int-picks">
          <legend>{t('ai.channels')}</legend>
          {NIGHT_CHANNELS.map((c) => (
            <Checkbox
              key={c}
              label={t(`channel.${c}`)}
              checked={n.channels.includes(c)}
              onChange={(e) =>
                night.set('automation.nightAutoReply', {
                  ...n,
                  channels: e.currentTarget.checked
                    ? [...n.channels, c]
                    : n.channels.filter((x) => x !== c),
                })
              }
            />
          ))}
        </fieldset>
        <SaveRow draft={night} />
      </Card>

      <Card id="int-ai-fill" title={t('ai.fillTitle')}>
        <RuleSwitch ruleKey="awaiting_reply_task" label={t('ai.awaitingReply')} />
        <RuleSwitch ruleKey="ai_extract" label={t('ai.extract')} />
      </Card>

      <Card id="int-ai-leads" title={t('ai.leadControlTitle')}>
        <RuleSwitch ruleKey="form_signal" label={t('ai.formSignal')} />
        <RuleSwitch ruleKey="follow_up_chain" label={t('ai.followUpChain')} />
      </Card>
    </Stack>
  );
}
