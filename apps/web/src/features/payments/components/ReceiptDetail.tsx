import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Field, Select } from '@/ui';
import { IconChat, IconCheck, IconLink, IconRobot, ReceiptThumb } from '../icons';
import { formatSum } from '../logic';
import type { OrderOption, PaymentReceipt } from '../types';
import { StatusBadge } from './StatusBadge';

type Props = {
  receipt: PaymentReceipt;
  orders: readonly OrderOption[];
  onConfirm: () => void;
  onUnconfirm: () => void;
  onLink: (order: string) => void;
  onClient: (name: string) => void;
};

/** O'ngdagi «Chek tafsiloti» (maket `.tl-tafsilot`). */
export function ReceiptDetail({
  receipt: r,
  orders,
  onConfirm,
  onUnconfirm,
  onLink,
  onClient,
}: Props) {
  const { t } = useTranslation('payments');
  const sum = formatSum(r.amount);
  const sourceLabel = r.source === 'chat' ? t('source.chat') : r.service;
  return (
    <aside className="pay-section pay-detail" aria-labelledby="pay-detail-title">
      <div className="pay-section__head">
        <span className="pay-section__icon" aria-hidden="true">
          <IconCheck />
        </span>
        <div className="pay-section__name">
          <h3 id="pay-detail-title">{t('detail.title')}</h3>
          <div className="pay-section__hint">{t('detail.hint')}</div>
        </div>
        <div className="pay-section__actions">
          <StatusBadge status={r.status} />
        </div>
      </div>
      <div className="pay-detail__body">
        <div className="pay-detail__big">
          <span className="pay-thumb">
            <ReceiptThumb />
          </span>
          <div className="pay-detail__sum">
            <b className="ui-num">{sum}</b> <small>{t('currency')}</small>
          </div>
        </div>
        <div className="pay-box">
          <div className="pay-box__title">
            <IconRobot />
            {t('detail.ai')}
          </div>
          <dl className="pay-dl">
            <dt>{t('detail.amount')}</dt>
            <dd className="ui-num">
              {sum} {t('currency')}
            </dd>
            <dt>{t('detail.when')}</dt>
            <dd>{t('when', { day: r.day, time: r.time })}</dd>
            <dt>{t('detail.payer')}</dt>
            <dd>{r.payer}</dd>
            <dt>{t('detail.card')}</dt>
            <dd className="ui-num">{r.card}</dd>
            <dt>{t('detail.service')}</dt>
            <dd>{r.service}</dd>
            <dt>{t('detail.source')}</dt>
            <dd>{sourceLabel}</dd>
            <dt>{t('detail.client')}</dt>
            <dd>
              <button
                type="button"
                className="pay-client"
                title={t('list.clientFilter', { name: r.client })}
                onClick={() => onClient(r.client)}
              >
                {r.client}
              </button>
            </dd>
          </dl>
        </div>
        <div className="pay-box">
          <div className="pay-box__title">
            <IconLink />
            {t('detail.link')}
          </div>
          <Field label={t('detail.orderLabel')}>
            <Select
              value={r.order}
              placeholder={t('detail.noOrder')}
              options={orders.map((o) => ({
                value: o.number,
                label: t('detail.orderOption', { number: o.number, sum: formatSum(o.amount) }),
              }))}
              onChange={(e) => onLink(e.target.value)}
            />
          </Field>
          <div className="pay-small pay-muted">{r.note}</div>
        </div>
        <div className="pay-detail__buttons">
          {r.status !== 'confirmed' && r.status !== 'failed' && (
            <Button variant="primary" onClick={onConfirm}>
              <IconCheck />
              {t('action.confirm')}
            </Button>
          )}
          {r.status === 'confirmed' && (
            <Button onClick={onUnconfirm}>{t('action.unconfirm')}</Button>
          )}
          <Link className="ui-button" data-variant="secondary" to="/inbox">
            <IconChat />
            {t('detail.chat')}
          </Link>
        </div>
        <div className="pay-small pay-muted">{t('detail.note')}</div>
      </div>
    </aside>
  );
}
