import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Field, Input, Spinner } from '@/ui';
import { fetchReconciliation } from '../api';
import { SignInPrompt } from '../components/SignInPrompt';
import { useShop } from '../context';
import { dateOnly, uzs } from '../format';
import { shopfrontKeys } from '../keys';
import { isAuthRequired, useErrorText } from '../session';
import { useShopLocale } from '../useShopLocale';

/** Akt sverka (8.3.6, optom): davr tanlanadi; `rows: []` — bo'sh holat. */
export default function ReconciliationPage() {
  const { t } = useTranslation('shopfront');
  const locale = useShopLocale();
  const { session } = useShop();
  const errorText = useErrorText();
  const [period, setPeriod] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [draft, setDraft] = useState(period);
  const q = useQuery({
    queryKey: shopfrontKeys.reconciliation(period.from, period.to),
    queryFn: ({ signal }) =>
      fetchReconciliation(
        { ...(period.from ? { from: period.from } : {}), ...(period.to ? { to: period.to } : {}) },
        signal,
      ),
    enabled: session.signedIn && session.wholesale,
    placeholderData: keepPreviousData,
  });

  if (!session.signedIn || isAuthRequired(q.error)) return <SignInPrompt next="reconciliation" />;
  if (!session.me) return <Spinner label={t('loading')} />;
  if (!session.wholesale)
    return (
      <p className="sf-empty" role="status">
        {t('errors.FORBIDDEN')}
      </p>
    );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPeriod(draft);
  };
  const shownFrom = draft.from || q.data?.from || '';
  const shownTo = draft.to || q.data?.to || '';

  return (
    <div className="sf-stack">
      <h2>{t('reconciliation.title')}</h2>
      <form className="sf-filters" onSubmit={submit}>
        <Field label={t('reconciliation.from')}>
          <Input
            type="date"
            value={shownFrom}
            onChange={(e) => setDraft({ ...draft, from: e.target.value, to: shownTo })}
          />
        </Field>
        <Field label={t('reconciliation.to')}>
          <Input
            type="date"
            value={shownTo}
            onChange={(e) => setDraft({ ...draft, to: e.target.value, from: shownFrom })}
          />
        </Field>
        <Button type="submit" variant="primary" loading={q.isFetching}>
          {t('reconciliation.show')}
        </Button>
      </form>
      {q.isPending ? (
        <Spinner label={t('loading')} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data.rows.length === 0 ? (
        <p className="sf-empty" role="status">
          {t('reconciliation.empty')}
        </p>
      ) : (
        <div className="sf-table-wrap">
          <table className="sf-table">
            <thead>
              <tr>
                <th scope="col">{t('reconciliation.date')}</th>
                <th scope="col">{t('reconciliation.doc')}</th>
                <th scope="col">{t('reconciliation.amount')}</th>
                <th scope="col">{t('reconciliation.balance')}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.rows.map((r, i) => (
                <tr key={`${r.date}-${r.docNumber ?? r.docType}-${i}`}>
                  <td>{dateOnly(r.date, locale)}</td>
                  <td>
                    {t(`docType.${r.docType}`)}
                    {r.docNumber ? ` ${r.docNumber}` : ''}
                  </td>
                  <td className="sf-num">
                    {r.docType === 'OPENING' ? '' : uzs(r.amountUzs, locale)}
                  </td>
                  <td className="sf-num">{uzs(r.balanceUzs, locale)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  {t('reconciliation.closing')}
                </th>
                <td className="sf-num">{uzs(q.data.closingBalanceUzs, locale)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
