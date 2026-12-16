import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { Badge, Button, Drawer } from '@/ui';
import { money, usd } from '../filter';
import { Ico } from '../icons';
import type { Product, ProductsData } from '../types';

/** Maketdagi hisob: eski narx (−8 %), omborlar bo'yicha taqsimot (namuna ulushlari). */
function derive(p: Product, data: ProductsData) {
  const q = p.stock;
  const shop = Math.round(q * 0.48);
  const index = Math.round(q * 0.21);
  const split = [shop, index, q - shop - index, 0];
  return {
    oldPrice: p.price * 1.086,
    usdEq: p.price / data.usdRate,
    wholesaleSum: p.wholesaleUsd * data.usdRate,
    warehouses: data.warehouses.map((name, i) => ({
      name,
      qty: split[i] ?? 0,
      pct: q ? Math.round(((split[i] ?? 0) / q) * 100) : 0,
      /** Namunada oxirgi ombor bo'sh (maket `.xira`). */
      idle: i === 3,
    })),
  };
}

type Props = { data: ProductsData; product: Product | null; onClose: () => void };

/** Tovar tafsiloti (maket `#drawer-tovar`: o'ngdan chiqadigan panel, 480 px). */
export function ProductDrawer({ data, product: current, onClose }: Props) {
  const { t } = useTranslation('products');
  const navigate = useNavigate();
  // Yopilayotganda (chiqish animatsiyasi) oxirgi tovar ko'rinib tursin.
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const product = current ?? last;
  if (!product) return null;
  const d = derive(product, data);
  const inStock = product.stock > 0;
  return (
    <Drawer
      open={current !== null}
      onClose={onClose}
      title={product.name}
      description={`${product.code} · ${product.brand} · ${t('drawer.unit')}`}
      footer={
        <>
          <Button onClick={onClose}>{t('drawer.close')}</Button>
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              void navigate(`/catalog?q=${encodeURIComponent(product.catalogNo ?? product.code)}`);
            }}
          >
            <Ico name="katalog" />
            {t('drawer.openCatalog')}
          </Button>
        </>
      }
    >
      <div className="pd-drawer">
        <div className="pd-d-top">
          <div className="pd-d-img">
            <Ico name="rasm" />
          </div>
          <div className="pd-d-meta">
            <div className="pd-d-chips pd-dot">
              <Badge tone={inStock ? 'neutral' : 'danger'}>
                {t(inStock ? 'drawer.inStock' : 'drawer.outOfStock')}
              </Badge>
              <Badge>{t('drawer.discount')}</Badge>
            </div>
            <div className="pd-d-muted">{t('drawer.cars', { cars: product.fits })}</div>
          </div>
        </div>

        <section className="pd-d-block">
          <h4>
            <Ico name="pul" />
            {t('drawer.prices')}
            <small>{t('drawer.pricesSub')}</small>
          </h4>
          <dl className="pd-d-pairs">
            <div>
              <dt>{t('drawer.retail')}</dt>
              <dd>
                <s className="pd-d-old">{money(d.oldPrice)}</s>
                {money(product.price)} {t('drawer.sum')}
              </dd>
            </div>
            <div>
              <dt>{t('drawer.usdEq')}</dt>
              <dd>{usd(d.usdEq)}</dd>
            </div>
            <div>
              <dt>{t('drawer.wholesale')}</dt>
              <dd>{usd(product.wholesaleUsd)}</dd>
            </div>
            <div>
              <dt>{t('drawer.wholesaleSum')}</dt>
              <dd>
                {money(d.wholesaleSum)} {t('drawer.sum')}
              </dd>
            </div>
          </dl>
        </section>

        <section className="pd-d-block">
          <h4>
            <Ico name="ombor" />
            {t('drawer.stock')}
            <small>{t('drawer.stockSub')}</small>
          </h4>
          <ul className="pd-d-stock">
            {d.warehouses.map((w) => (
              <li key={w.name} data-idle={w.idle || undefined}>
                <span className="pd-d-wname">{w.name}</span>
                <span className="pd-progress" style={{ '--v': `${w.pct}%` } as CSSProperties} />
                <span className="pd-d-qty">{w.qty}</span>
              </li>
            ))}
          </ul>
          <div className="pd-d-muted pd-d-total">
            {t('drawer.stockTotal', { total: product.stock })} <b>{product.stock}</b>
          </div>
        </section>

        <section className="pd-d-block">
          <h4>
            <Ico name="havola" />
            {t('drawer.cross')}
            <small>{t('drawer.crossSub')}</small>
          </h4>
          <div className="pd-d-cross">
            {data.cross.map((c) => (
              <Badge key={c.label} variant={c.linked ? undefined : 'outline'}>
                {c.label}
              </Badge>
            ))}
          </div>
        </section>

        <section className="pd-d-block">
          <h4>
            <Ico name="tarix" />
            {t('drawer.sales')}
            <small>{t('drawer.salesSub')}</small>
          </h4>
          <table className="pd-d-sales">
            <tbody>
              {data.sales.map((s) => (
                <tr key={s.order}>
                  <td>
                    {s.order} · {s.client}
                    <br />
                    <span className="pd-d-muted">
                      {s.date} ·{' '}
                      {t(s.kind === 'retail' ? 'drawer.retailKind' : 'drawer.wholesaleKind')}
                    </span>
                  </td>
                  <td>
                    {s.qty} ×{' '}
                    {s.kind === 'retail' ? money(product.price) : usd(product.wholesaleUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div className="pd-d-lock">
          <Ico name="qulf" />
          {t('drawer.readonly')}
        </div>
      </div>
    </Drawer>
  );
}
