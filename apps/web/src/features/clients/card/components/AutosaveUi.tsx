import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError, isTransientError } from '@/api/errors';
import type { AutosaveConflict, AutosaveStatus } from '@/lib/autosave';
import { Banner, Button, Dialog, Spinner } from '@/ui';
import { ClientsIcon } from '../../icons';

// Avtosaqlash ko'rinishi (F.11): holat ko'rsatkichi, 409 tanlov oynasi, F.11.4 taklifi.

export type SaveStatusProps = {
  status: AutosaveStatus;
  serverError: unknown;
  onRetry: () => Promise<void>;
  /** Holat qaysi forma haqida (tarjima qilingan); standart — mijoz ma'lumotlari. */
  label?: string;
};

/** F.11.2: «Saqlanmoqda… / Saqlandi / Xato». Aloqa xatosida navbat 5 s da o'zi qayta uradi (F.11.4). */
export function SaveStatus({ status, serverError, onRetry, label }: SaveStatusProps) {
  const { t } = useTranslation(['clientCard', 'common']);
  let text = '';
  let retry = false;
  if (status === 'dirty' || status === 'saving') text = t('status.saving');
  else if (status === 'saved') text = t('status.saved');
  else if (status === 'conflict') text = t('status.conflict');
  else if (status === 'error') {
    retry = serverError !== null;
    // B-06: javob kelmagan (aloqa yo'q) va server 5xx — boshqa-boshqa holat; ikkalasida ham navbat qayta uradi.
    if (isApiError(serverError) && serverError.status >= 500) text = t('status.serverError');
    else if (isTransientError(serverError)) text = t('status.offline');
    else if (serverError) text = errorMessage(serverError);
    else text = t('status.invalid');
  }
  return (
    <div
      className="client-card__save-status"
      role="status"
      aria-label={label ?? t('status.label')}
      data-status={status}
    >
      {status === 'saved' && <ClientsIcon name="check" size="sm" />}
      {(status === 'error' || status === 'conflict') && <ClientsIcon name="warning" size="sm" />}
      {(status === 'dirty' || status === 'saving') && <Spinner size="sm" decorative />}
      {text}
      {retry && (
        <Button variant="ghost" size="sm" onClick={() => void onRetry()}>
          {t('common:retry')}
        </Button>
      )}
    </div>
  );
}

export type ConflictDialogProps<T extends object> = {
  conflicts: Array<AutosaveConflict<T>>;
  /** Maydon nomi (tarjima qilingan). */
  label: (field: keyof T) => string;
  /** Qiymat ko'rinishi (tarjima qilingan). */
  format: (field: keyof T, value: unknown) => string;
  onResolve: (field: keyof T, choice: 'mine' | 'theirs') => void;
};

/**
 * F.11.5.3: forma yopilmaydi, har maydon uchun «Sizniki / Serverdagi» tanlovi. Oyna yopilsa ham
 * ziddiyat qoladi — ogohlantirish va qayta ochish tugmasi ko'rinadi.
 */
export function ConflictDialog<T extends object>({
  conflicts,
  label,
  format,
  onResolve,
}: ConflictDialogProps<T>) {
  const { t } = useTranslation('clientCard');
  const key = conflicts.map((c) => String(c.field)).join('|');
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (!conflicts.length) return null;
  const open = dismissed !== key;
  return (
    <>
      {!open && (
        <Banner
          tone="warning"
          role="alert"
          action={{ label: t('conflict.open'), onClick: () => setDismissed(null) }}
        >
          {t('conflict.pending')}
        </Banner>
      )}
      <Dialog
        open={open}
        onClose={() => setDismissed(key)}
        title={t('conflict.title')}
        dismissOnOverlay={false}
      >
        <p className="client-card__conflict-intro">{t('conflict.description')}</p>
        {conflicts.map((c) => {
          const name = label(c.field);
          return (
            <section key={String(c.field)} className="client-card__conflict" aria-label={name}>
              <h3>{name}</h3>
              <dl>
                <div className="client-card__conflict-value" data-side="mine">
                  <dt>{t('conflict.mineValue')}</dt>
                  <dd>{format(c.field, c.mine)}</dd>
                </div>
                <div className="client-card__conflict-value" data-side="theirs">
                  <dt>{t('conflict.theirsValue')}</dt>
                  <dd>{format(c.field, c.theirs)}</dd>
                </div>
              </dl>
              <div className="client-card__conflict-actions">
                <Button variant="primary" size="sm" onClick={() => onResolve(c.field, 'mine')}>
                  {t('conflict.mine')}
                </Button>
                <Button size="sm" onClick={() => onResolve(c.field, 'theirs')}>
                  {t('conflict.theirs')}
                </Button>
              </div>
            </section>
          );
        })}
      </Dialog>
    </>
  );
}

/** F.11.4: «Kiritilmay qolgan o'zgarishlar bor: Qo'llash | Bekor qilish». */
export function PendingChangesBanner({
  onApply,
  onDiscard,
}: {
  onApply: () => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation(['clientCard', 'common']);
  return (
    <Banner tone="warning" role="alert">
      {t('pending.message')}{' '}
      <Button variant="primary" onClick={onApply}>
        {t('common:apply')}
      </Button>{' '}
      <Button onClick={onDiscard}>{t('common:cancel')}</Button>
    </Banner>
  );
}
