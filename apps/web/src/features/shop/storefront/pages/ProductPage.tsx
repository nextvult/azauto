import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { safeImageUrl } from '@/lib/safeUrl';
import { Button, ErrorState, Spinner } from '@/ui';
import { fetchProduct } from '../api';
import { PriceView, StockLabel } from '../components/Price';
import { QtyInput } from '../components/QtyInput';
import { useAddToCart, useShop } from '../context';
import { shopfrontKeys } from '../keys';
import { useErrorText } from '../session';

/** Tovar kartochkasi (8.3.3). */
export default function ProductPage({ id }: { id: string }) {
  const { t } = useTranslation('shopfront');
  const { session } = useShop();
  const errorText = useErrorText();
  const cart = useAddToCart();
  const [qty, setQty] = useState(1);
  const q = useQuery({
    queryKey: shopfrontKeys.product(session.viewer, id),
    queryFn: ({ signal }) => fetchProduct(id, signal),
    staleTime: 60_000,
  });
  if (q.isPending) return <Spinner label={t('loading')} />;
  if (q.isError)
    return <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} />;
  const p = q.data;
  const img = safeImageUrl(p.imageUrl);
  const rows: Array<[string, string | null]> = [
    [t('product.catalogNumber'), p.catalogNumber],
    [t('product.code'), p.code],
    [t('product.brand'), p.brand?.name ?? null],
    [t('product.quality'), p.quality],
    [t('product.manufacturer'), p.manufacturer],
    [t('product.type'), p.category?.name ?? null],
  ];
  return (
    <article className="sf-product" aria-labelledby="sf-product-name">
      {img && <img className="sf-product-img" src={img} alt={p.name} width={480} height={360} />}
      <div className="sf-stack">
        <h2 id="sf-product-name">{p.fullName ?? p.name}</h2>
        <PriceView offer={p} wholesale={session.wholesale} />
        <StockLabel offer={p} wholesale={session.wholesale} />
        <div className="sf-row">
          <QtyInput value={qty} onChange={setQty} label={t('cart.qty')} />
          <Button variant="primary" loading={cart.saving} onClick={() => void cart.add(p.id, qty)}>
            {t('cart.add')}
          </Button>
        </div>
        <dl className="sf-props">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
        {p.fits.length > 0 && (
          <section aria-labelledby="sf-fits">
            <h3 id="sf-fits">{t('product.fits')}</h3>
            <ul className="sf-list">
              {p.fits.map((f) => (
                <li key={f.rawName}>{f.rawName}</li>
              ))}
            </ul>
          </section>
        )}
        {p.description && <p className="sf-text">{p.description}</p>}
        {p.characteristics && <p className="sf-text">{p.characteristics}</p>}
      </div>
    </article>
  );
}
