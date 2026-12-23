import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import { Button, Field, Select } from '@/ui';
import { IconChat, IconCheck, IconLink, IconRobot } from '../icons';
import { formatAmount, serviceKey } from '../logic';
import { useClientOrders } from '../queries';
import type { ClientOrderOption, Receipt, ReceiptFile } from '../types';
import { useFormat } from '../useFormat';
import { MatchBadge, StatusBadge } from './StatusBadge';

type Props = {
  receipt: Receipt;
  /** Shu chek ustida amal ketmoqda (tugmalar band). */
  busy: boolean;
  onConfirm: () => void;
  onUnconfirm: () => void;
  onLink: (orderId: string | null) => void;
  onClient: (name: string) => void;
};

/** O'ngdagi «Chek tafsiloti» (maket `.tl-tafsilot`). */
export function ReceiptDetail({
  receipt: r,
  busy,
  onConfirm,
  onUnconfirm,
  onLink,
  onClient,
}: Props) {
  const { t } = useTranslation('payments');
  const fmt = useFormat();
  // Buyurtmalar ro'yxati `orders.create` bilan (4.8.7); ruxsat bo'lmasa faqat joriy bog'lanish ko'rinadi.
  const canListOrders = usePermission('orders.create');
  const orders = useClientOrders(r.client?.id ?? r.clientId, canListOrders);
  const options = orderOptions(orders.data ?? [], r);
  const service = serviceKey(r.service);
  const dash = '—';
  return (
    <aside className="pay-section pay-detail" aria-labelledby="pay-detail-title">
      <div className="pay-section__head">
        <span className="pay-section__icon" aria-hidden="true">
          <IconCheck />
        </span>
        <div className="pay-section__name">
          <h3 id="pay-detail-title">{t('detail.title')}</h3>
        </div>
        <div className="pay-section__actions">
          <StatusBadge receipt={r} />
        </div>
      </div>
      <div className="pay-detail__body">
        <div className="pay-detail__big">
          <div className="pay-detail__sum">
            <b className="ui-num">{formatAmount(r.amount)}</b>{' '}
            <small>{r.currency === 'USD' ? t('currencyUsd') : t('currency')}</small>
          </div>
        </div>
        {r.file && <ReceiptFileBox file={r.file} />}
        <div className="pay-box">
          <div className="pay-box__title">
            <IconRobot />
            {t('detail.ai')}
          </div>
          <dl className="pay-dl">
            <dt>{t('detail.amount')}</dt>
            <dd className="ui-num">{fmt.money(r.amount, r.currency)}</dd>
            <dt>{t('detail.paidAt')}</dt>
            <dd className="ui-num">{r.paidAt ? fmt.dateTime(r.paidAt) : dash}</dd>
            <dt>{t('detail.payer')}</dt>
            <dd>{r.payerName ?? dash}</dd>
            <dt>{t('detail.payee')}</dt>
            <dd>{r.payeeName ?? dash}</dd>
            <dt>{t('detail.card')}</dt>
            <dd className="ui-num">{r.cardLast4 ? `*${r.cardLast4}` : dash}</dd>
            <dt>{t('detail.service')}</dt>
            <dd>{service ? t(service) : (r.service ?? dash)}</dd>
            <dt>{t('detail.success')}</dt>
            <dd>{r.isSuccessful ? t('detail.successYes') : t('failed')}</dd>
            <dt>{t('detail.createdAt')}</dt>
            <dd className="ui-num">{fmt.dateTime(r.createdAt)}</dd>
            <dt>{t('detail.client')}</dt>
            <dd>
              {r.client ? (
                <Link className="pay-client" to={`/clients/${r.client.id}`}>
                  {r.client.name}
                </Link>
              ) : (
                dash
              )}
            </dd>
          </dl>
          {r.client && (
            <button
              type="button"
              className="pay-client pay-small"
              onClick={() => onClient(r.client?.name ?? '')}
            >
              {t('list.clientFilter', { name: r.client.name })}
            </button>
          )}
        </div>
        <div className="pay-box">
          <div className="pay-box__title">
            <IconLink />
            {t('detail.link')}
          </div>
          <Field label={t('detail.orderLabel')}>
            {(control) => (
              <Select
                {...control}
                value={r.orderId ?? ''}
                disabled={busy}
                placeholder={t('detail.noOrder')}
                options={options.map((o) => ({
                  value: o.id,
                  label: t('detail.orderOption', {
                    number: o.label,
                    sum: formatAmount(o.totalUzs),
                  }),
                }))}
                onChange={(e) => onLink(e.target.value || null)}
              />
            )}
          </Field>
          <div className="pay-detail__match">
            <MatchBadge receipt={r} />
            {r.matchedBy && (
              <span className="pay-small pay-muted">{t(`matchedBy.${r.matchedBy}`)}</span>
            )}
          </div>
          {r.order && (
            <Link className="pay-order__link pay-small" to="/orders" state={{ open: r.order.id }}>
              {t('detail.openOrder', { order: r.order.label })}
            </Link>
          )}
        </div>
        <div className="pay-detail__buttons">
          {r.status === 'NEW' ? (
            <Button variant="primary" loading={busy} onClick={onConfirm}>
              <IconCheck />
              {t('action.confirm')}
            </Button>
          ) : (
            <Button loading={busy} onClick={onUnconfirm}>
              {t('action.unconfirm')}
            </Button>
          )}
          <Link className="ui-button" data-variant="secondary" to={`/inbox/${r.clientId}`}>
            <IconChat />
            {t('detail.chat')}
          </Link>
        </div>
      </div>
    </aside>
  );
}

/** Tanlovda joriy bog'langan buyurtma albatta bo'lsin (ro'yxatda bo'lmasa ham: eski yoki boshqa xodimniki). */
function orderOptions(list: readonly ClientOrderOption[], r: Receipt): ClientOrderOption[] {
  if (!r.order || list.some((o) => o.id === r.order?.id)) return [...list];
  return [
    { id: r.order.id, label: r.order.label, totalUzs: r.order.totalUzs, status: 'NEW' },
    ...list,
  ];
}

/** Chek rasmi (4.11): rasm — kichik ko'rinish, bosilsa to'liq; PDF — alohida oynada ochiladigan havola. */
function ReceiptFileBox({ file }: { file: ReceiptFile }) {
  const { t } = useTranslation('payments');
  const isImage = file.mime.startsWith('image/');
  return (
    <div className="pay-box">
      <div className="pay-box__title">{t('detail.file')}</div>
      {isImage ? (
        <a
          className="pay-file"
          href={file.url}
          target="_blank"
          rel="noreferrer"
          aria-label={t('detail.fileOpen')}
        >
          <img className="pay-file__img" src={file.previewUrl ?? file.url} alt={t('detail.file')} />
        </a>
      ) : (
        <a className="pay-order__link pay-small" href={file.url} target="_blank" rel="noreferrer">
          {t('detail.filePdf')}
        </a>
      )}
    </div>
  );
}
