import {
  LEAD_FORM_FIELD_TARGETS,
  type LeadFormFieldTarget,
  type MetaLeadForm,
  type Segment,
} from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Select, Table } from '@/ui';
import { connectMetaManual, patchLeadForm, runPermissionChecks } from '../api';
import {
  useIntegrationMutation,
  useLeadForms,
  useLeadSourceOptions,
  usePermissionChecks,
} from '../queries';
import { useFormat } from '../useFormat';
import { SegmentField, YesNo } from './fields';
import { Card, codeText, ErrorText, FullRow } from './parts';

/** Qo'lda ulash (manba 4.15 / 4.16): token + bo'lim → `POST /meta/manual`. */
export function ManualConnectCard({ kind }: { kind: 'INSTAGRAM_ACCOUNT' | 'FACEBOOK_PAGE' }) {
  const { t } = useTranslation('integrations');
  const [token, setToken] = useState('');
  const [segment, setSegment] = useState<Segment>('RETAIL');
  const connect = useIntegrationMutation(connectMetaManual, { onSuccess: () => setToken('') });
  const id = `int-manual-${kind}`;
  return (
    <Card id={id} title={t(kind === 'FACEBOOK_PAGE' ? 'meta.pageToken' : 'meta.manualTitle')}>
      <Field label={t('meta.accessToken')}>
        <Input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.currentTarget.value)}
        />
      </Field>
      <SegmentField value={segment} onChange={setSegment} />
      <FullRow>
        <Button
          variant="primary"
          disabled={token.trim().length < 10}
          loading={connect.isPending}
          onClick={() => connect.mutate({ kind, accessToken: token.trim(), segment })}
        >
          {t('action.connect')}
        </Button>
        <ErrorText error={connect.error} />
      </FullRow>
    </Card>
  );
}

/**
 * Meta App Review bloki (manba 4.15, tz/11 9.20.1): har ruxsat bo'yicha oxirgi sinov natijasi
 * (kuniga avtomatik) va «Hozir tekshirish». Sinov rejimida server `ran: false` qaytaradi.
 */
export function PermissionChecksCard() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const checks = usePermissionChecks();
  const run = useIntegrationMutation(runPermissionChecks);
  return (
    <Card
      id="int-meta-review"
      title={t('meta.reviewTitle')}
      flush
      actions={
        <Button size="sm" loading={run.isPending} onClick={() => run.mutate()}>
          {t('action.checkNow')}
        </Button>
      }
    >
      <Table
        aria-label={t('meta.reviewTitle')}
        rows={checks.data?.items ?? []}
        rowKey={(r) => r.permission}
        empty={t('empty.checks')}
        columns={[
          {
            key: 'permission',
            header: t('col.permission'),
            cell: (r) => <code>{r.permission}</code>,
          },
          { key: 'ok', header: t('col.result'), cell: (r) => <YesNo value={r.ok} /> },
          {
            key: 'error',
            header: t('col.lastError'),
            cell: (r) =>
              r.latest
                .filter((l) => !l.ok)
                .map((l) => l.errorCode ?? String(l.httpStatus ?? ''))
                .join(', ') || '—',
          },
          { key: 'at', header: t('col.checkedAt'), cell: (r) => fmt.dateTime(r.checkedAt) },
        ]}
      />
      {run.data && !run.data.ran && (
        <p className="int-error" role="status">
          {codeText(t, run.data.reason ?? 'NOT_CONNECTED')}
        </p>
      )}
      <ErrorText error={checks.error ?? run.error} />
    </Card>
  );
}

/**
 * Facebook reklama formalari (9.15.2): forma → lid manbasi va maydonlar qayerga tushishi
 * (`PATCH /meta/lead-forms/:formId { fieldMap?, leadSourceId? }`).
 */
export function LeadFormsCard() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const forms = useLeadForms();
  const retail = useLeadSourceOptions('RETAIL');
  const wholesale = useLeadSourceOptions('WHOLESALE');
  const patch = useIntegrationMutation(
    (v: { formId: string; body: Parameters<typeof patchLeadForm>[1] }) =>
      patchLeadForm(v.formId, v.body),
  );
  const sources = [...(retail.data?.items ?? []), ...(wholesale.data?.items ?? [])].filter(
    (s) => s.type === 'LEAD_ADS',
  );
  const targets = LEAD_FORM_FIELD_TARGETS.map((v) => ({
    value: v,
    label: t(`leadForms.target.${v}`),
  }));
  return (
    <Card id="int-lead-forms" title={t('leadForms.title')} flush>
      <Table
        aria-label={t('leadForms.title')}
        rows={forms.data?.items ?? []}
        rowKey={(f) => f.formId}
        empty={t('empty.leadForms')}
        columns={[
          { key: 'name', header: t('col.name'), cell: (f) => f.name },
          { key: 'status', header: t('col.status'), cell: (f) => f.status },
          {
            key: 'source',
            header: t('leadForms.source'),
            cell: (f) => (
              <Select
                aria-label={t('leadForms.source')}
                value={f.leadSourceId}
                options={sources
                  .filter((s) => s.id === f.leadSourceId || s.type === 'LEAD_ADS')
                  .map((s) => ({ value: s.id, label: `${s.name} · ${t(`segment.${s.segment}`)}` }))}
                onChange={(e) =>
                  patch.mutate({ formId: f.formId, body: { leadSourceId: e.currentTarget.value } })
                }
              />
            ),
          },
          {
            key: 'fields',
            header: t('leadForms.fields'),
            cell: (f) => (
              <FieldMap
                form={f}
                targets={targets}
                onChange={(fieldMap) => patch.mutate({ formId: f.formId, body: { fieldMap } })}
              />
            ),
          },
          {
            key: 'last',
            header: t('leadForms.lastLead'),
            cell: (f) => fmt.dateTime(f.lastLeadTime),
          },
        ]}
      />
      <ErrorText error={forms.error ?? patch.error} />
    </Card>
  );
}

function FieldMap({
  form,
  targets,
  onChange,
}: {
  form: MetaLeadForm;
  targets: Array<{ value: string; label: string }>;
  onChange: (m: Record<string, LeadFormFieldTarget>) => void;
}) {
  const entries = Object.entries(form.fieldMap);
  if (!entries.length) return <>—</>;
  return (
    <div className="int-fieldmap">
      {entries.map(([field, target]) => (
        <label key={field} className="int-fieldmap__row">
          <code>{field}</code>
          <Select
            value={target}
            options={targets}
            onChange={(e) => onChange({ [field]: e.currentTarget.value as LeadFormFieldTarget })}
          />
        </label>
      ))}
    </div>
  );
}
