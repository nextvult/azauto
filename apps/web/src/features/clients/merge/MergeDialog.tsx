import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Banner, Button, Dialog, Field, Select } from '@/ui';
import type { ClientListItem } from '../types';
import { formatPhone } from '../list/format';
import { useMergeClients } from './queries';

// F.8.7 / 1.15 / manba 5.5: ikki karta → asosiysi tanlanadi («ID saqlanadi») → qaytarib
// bo'lmasligi haqida ogohlantirish → `POST /clients/merge`. Qaysi qiymat qolishini
// FOYDALANUVCHI TANLAMAYDI: qoidalar backendda (1.15.2), oynada faqat tushuntiriladi.

export type MergeDialogProps = {
  open: boolean;
  /** Aynan ikkita karta (tanlash tartibida; birinchisi standart asosiy). */
  clients: readonly [ClientListItem, ClientListItem] | null;
  onClose: () => void;
  onDone: (primaryId: string) => void;
};

export function MergeDialog({ open, clients, onClose, onDone }: MergeDialogProps) {
  const { t } = useTranslation('clients');
  const merge = useMergeClients();
  const [primaryId, setPrimaryId] = useState<string | null>(null);

  if (!clients) return null;
  const [a, b] = clients;
  const primary = primaryId === b.id ? b : a;
  const secondary = primary.id === a.id ? b : a;

  const close = () => {
    setPrimaryId(null);
    merge.reset();
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('merge.title')}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('common:cancel')}
          </Button>
          <Button
            variant="danger"
            loading={merge.isPending}
            onClick={() =>
              merge.mutate(
                { primaryId: primary.id, secondaryId: secondary.id },
                {
                  onSuccess: (card) => {
                    setPrimaryId(null);
                    merge.reset();
                    onDone(card.id);
                  },
                },
              )
            }
          >
            {t('merge.submit')}
          </Button>
        </>
      }
    >
      <div className="clients-form">
        <div className="clients-merge-cards">
          {[a, b].map((c) => (
            <div key={c.id} className="clients-merge-card" data-primary={c.id === primary.id}>
              <strong>{c.name}</strong>
              <div className="clients-muted">
                {t('merge.number', { number: c.number })} ·{' '}
                {c.primaryPhone ? formatPhone(c.primaryPhone) : t('row.noPhone')}
              </div>
              <div className="clients-muted">
                {t('columns.owner')}: {c.ownerName ?? '—'}
              </div>
              <div className="clients-muted">
                {c.id === primary.id ? t('merge.primaryBadge') : t('merge.secondaryBadge')}
              </div>
            </div>
          ))}
        </div>
        <Field label={t('merge.primary')}>
          <Select
            value={primary.id}
            onChange={(e) => setPrimaryId(e.currentTarget.value)}
            options={[a, b].map((c) => ({
              value: c.id,
              label: `${c.name} (${t('merge.number', { number: c.number })})`,
            }))}
          />
        </Field>
        <div>
          <p>{t('merge.rulesTitle')}</p>
          <ul>
            <li>{t('merge.rules.combined')}</li>
            <li>{t('merge.rules.ifEmpty')}</li>
            <li>{t('merge.rules.owner')}</li>
            <li>{t('merge.rules.name')}</li>
            <li>{t('merge.rules.moved')}</li>
            <li>{t('merge.rules.deals')}</li>
            <li>{t('merge.rules.secondary', { name: secondary.name })}</li>
          </ul>
        </div>
        <Banner tone="warning">{t('merge.warning')}</Banner>
        {merge.isError && (
          <Banner tone="danger" role="alert">
            {errorMessage(merge.error)}
          </Banner>
        )}
      </div>
    </Dialog>
  );
}
