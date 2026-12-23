import type { TFunction } from 'i18next';
import type { IntegrationStatus, IntegrationView } from '@azauto/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Badge, Button, Dialog, ErrorState, SkeletonGroup, SkeletonSection, Table } from '@/ui';
import { disconnectIntegration, verifyIntegration } from '../api';
import { useIntegrationMutation } from '../queries';
import { useFormat } from '../useFormat';
import '../integrations.css';

/**
 * Bo'lim kartochkasi — sozlamalar umumiy qolipi (`settings.css`, `SettingsLayout` yuklaydi).
 * `settings` feature'i import qilinmaydi (F.3.1), faqat bir xil klasslar. Tavsif matni yo'q (F.1.5).
 */
export function Card({
  id,
  title,
  actions,
  flush,
  children,
}: {
  id: string;
  title: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="settings-card" aria-labelledby={id}>
      <header className="settings-card__head">
        <div className="settings-card__heading">
          <h2 id={id} className="settings-card__title">
            {title}
          </h2>
        </div>
        {actions && <div className="settings-card__actions">{actions}</div>}
      </header>
      <div className={flush ? 'settings-card__body' : 'settings-card__body settings-grid'}>
        {children}
      </div>
    </section>
  );
}

/** Forma qatori to'liq kenglikda (tugmalar, xato). */
export function FullRow({ children }: { children: ReactNode }) {
  return <div className="settings-field settings-field--full int-actions">{children}</div>;
}

export function Stack({ children }: { children: ReactNode }) {
  return <div className="settings-stack">{children}</div>;
}

/** Xato faqat xato bo'lganda (F.1.5.3). */
export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="int-error" role="alert">
      {errorMessage(error)}
    </p>
  );
}

const STATUS_TONE: Record<IntegrationStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  CONNECTED: 'success',
  CONNECTING: 'warning',
  ERROR: 'danger',
  LOGGED_OUT: 'danger',
  DISABLED: 'neutral',
};

/** «✓ Ulangan» / «Ulanmagan» (manba 4.12–4.18). `null` — ulanish yo'q. */
export function StatusBadge({ status }: { status: IntegrationStatus | null | undefined }) {
  const { t } = useTranslation('integrations');
  if (!status) {
    return (
      <Badge tone="neutral" dot>
        {t('status.NONE')}
      </Badge>
    );
  }
  return (
    <Badge tone={STATUS_TONE[status]} dot>
      {t(`status.${status}`)}
    </Badge>
  );
}

/** Ko'rsatkich (holat bloki): nom va qiymat. */
export function Metric({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="int-metric">
      <span className="int-metric__label">{label}</span>
      <span className="int-metric__value">{value}</span>
    </div>
  );
}

export function Metrics({ children }: { children: ReactNode }) {
  return <div className="int-metrics settings-field settings-field--full">{children}</div>;
}

export function PageSkeleton() {
  const { t } = useTranslation('common');
  return (
    <SkeletonGroup label={t('loading')} gap={16} className="settings-stack">
      <SkeletonSection className="settings-card" rows={3} rowHeight={48} />
      <SkeletonSection className="settings-card" rows={2} rowHeight={48} />
    </SkeletonGroup>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return <ErrorState message={errorMessage(error)} onRetry={onRetry} />;
}

/** Qaytarib bo'lmaydigan amal: tasdiq oynasi (bitta oqibat gapi, F.1.5.3). */
export function ConfirmButton({
  label,
  title,
  text,
  confirmLabel,
  onConfirm,
  variant = 'danger-ghost',
  size = 'sm',
}: {
  label: string;
  title: string;
  text: string;
  confirmLabel?: string;
  onConfirm: () => Promise<unknown>;
  variant?: 'danger-ghost' | 'secondary' | 'danger';
  size?: 'sm';
}) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        size="sm"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>{t('cancel')}</Button>
            <Button variant="danger" loading={busy} onClick={() => void run()}>
              {confirmLabel ?? label}
            </Button>
          </>
        }
      >
        <p>{text}</p>
        <ErrorText error={error} />
      </Dialog>
    </>
  );
}

/**
 * Ulanishlar jadvali (manba 4.12–4.18): nom, holat, oxirgi hodisa, oxirgi xato; «Tekshirish»
 * (`POST /integrations/:id/verify`) va «Uzish» (`DELETE /integrations/:id`, tasdiq bilan).
 */
export function IntegrationsTable({
  items,
  caption,
  extraColumns = [],
  disconnect,
}: {
  items: readonly IntegrationView[];
  caption: string;
  extraColumns?: Array<{
    key: string;
    header: ReactNode;
    cell: (row: IntegrationView) => ReactNode;
  }>;
  /** Uzishning o'z yo'li (masalan Telegram akkaunt `DELETE /telegram-accounts/:id`). */
  disconnect?: (id: string) => Promise<void>;
}) {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const verify = useIntegrationMutation(verifyIntegration);
  const remove = useIntegrationMutation(disconnect ?? disconnectIntegration);
  const verified = verify.data;
  return (
    <>
      <Table
        aria-label={caption}
        rows={items}
        rowKey={(r) => r.id}
        empty={t('empty.connections')}
        columns={[
          { key: 'name', header: t('col.name'), cell: (r) => r.name },
          {
            key: 'status',
            header: t('col.status'),
            cell: (r) => <StatusBadge status={r.status} />,
          },
          ...extraColumns,
          { key: 'event', header: t('col.lastEvent'), cell: (r) => fmt.dateTime(r.lastEventAt) },
          {
            key: 'error',
            header: t('col.lastError'),
            cell: (r) =>
              r.lastErrorCode ? (
                <span title={r.lastErrorText ?? undefined}>{codeText(t, r.lastErrorCode)}</span>
              ) : (
                '—'
              ),
          },
          {
            key: 'actions',
            header: <span className="ui-visually-hidden">{t('col.actions')}</span>,
            cell: (r) => (
              <span className="int-row-actions">
                <Button
                  size="sm"
                  loading={verify.isPending && verify.variables === r.id}
                  onClick={() => verify.mutate(r.id)}
                >
                  {t('action.verify')}
                </Button>
                <ConfirmButton
                  label={t('action.disconnect')}
                  title={t('confirm.disconnectTitle', { name: r.name })}
                  text={t('confirm.disconnectText')}
                  onConfirm={() => remove.mutateAsync(r.id)}
                />
              </span>
            ),
          },
        ]}
      />
      {verified && (
        <p className={verified.ok ? 'int-ok' : 'int-error'} role="status">
          {verified.ok ? t('verify.ok') : codeText(t, verified.code ?? 'INTEGRATION_VERIFY_FAILED')}
        </p>
      )}
      <ErrorText error={verify.error ?? remove.error} />
    </>
  );
}

/**
 * Holat/xato kodi matni: avval `errors:` (umumiy xato kodlari), keyin `integrations:code.*`
 * (holat tekshiruvi kodlari), topilmasa kodning o'zi.
 */
export function codeText(t: TFunction<'integrations'>, code: string): string {
  const err = String(t(`errors:${code}` as never, { defaultValue: '' }));
  if (err) return err;
  return String(t(`code.${code}` as never, { defaultValue: code }));
}
