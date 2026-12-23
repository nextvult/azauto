import type { Segment } from '@azauto/shared';
import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Badge, Button, Spinner } from '@/ui';
import { availableQty, type CartLine } from '../draft';
import {
  IconBox,
  IconCar,
  IconCheck,
  IconChevronRight,
  IconFile,
  IconInfo,
  IconPlus,
  IconSearch,
} from '../icons';
import { formatSum, formatUsd } from '../money';
import { useFacets, useProducts, useVehicleTree } from '../queries';
import type { Product, Warehouse } from '../types';
import { Stepper } from './Stepper';
import '../picker.css';

export type ProductPickerProps = {
  segment: Segment;
  clientId: string | null;
  vehicleId: string | null;
  cart: readonly CartLine[];
  warehouses: readonly Warehouse[];
  priceType: string | null;
  onAdd: (p: Product, qty: number) => void;
  onQty: (productId: string, qty: number) => void;
  onPaste: () => void;
};

/**
 * 2-qadam: tovar qidiruvi (`GET /products`, 4.5.5) — nom, brend, kod, katalog raqami, mos mashinalar;
 * filtrlar brend va sifat (`/products/facets`); Marka → Model (`/products/vehicle-tree`). Narx
 * mijozga qarab serverda (4.6). Qidiruv yozilsa mashina cheklovi ishlamaydi (manba 2.2).
 */
export function ProductPicker({
  segment,
  clientId,
  vehicleId,
  cart,
  warehouses,
  priceType,
  onAdd,
  onQty,
  onPaste,
}: ProductPickerProps) {
  const { t } = useTranslation('orders');
  const wholesale = segment === 'WHOLESALE';
  const [raw, setRaw] = useState('');
  const { term, enabled } = useSearchTerm(raw);
  const q = enabled ? term : '';
  const [brandId, setBrandId] = useState('');
  const [quality, setQuality] = useState('');
  const [showModels, setShowModels] = useState(!wholesale);
  const [make, setMake] = useState('');
  const [modelId, setModelId] = useState<string | null>(null);
  const tree = useVehicleTree();
  const facets = useFacets(q);
  const products = useProducts(
    {
      q: q || undefined,
      brandId: brandId || undefined,
      quality: quality || undefined,
      fitVehicleModelId: !q && modelId ? modelId : undefined,
      clientVehicleId: vehicleId ?? undefined,
      clientId: clientId ?? undefined,
    },
    true,
  );
  const results = products.data?.items ?? [];
  const makes = tree.data ?? [];
  const currentMake = makes.find((m) => m.make === make) ?? makes[0];
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const qtyOf = (id: string) => Math.max(1, Math.floor(Number(qtys[id] ?? 1)) || 1);
  const shownWarehouses = warehouses.filter((w) => w.isActive);

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !wholesale) return;
    e.preventDefault();
    const first = results.find((p) => p.price);
    if (first) onAdd(first, qtyOf(first.id));
  };

  return (
    <div className="no-block">
      <div className="no-block__head">
        <h3 className="no-block__name">
          <span className="no-step">2</span>
          {t('new.step2')}
        </h3>
        {!wholesale && <span className="no-block__hint">{t('new.step2Hint')}</span>}
        <span className="no-block__actions">
          <Button
            size="sm"
            aria-pressed={showModels}
            onClick={() => {
              setShowModels((v) => !v);
              setModelId(null);
            }}
          >
            <IconCar />
            {t('new.byMake')}
          </Button>
          {wholesale && (
            <Button size="sm" onClick={onPaste} disabled={!clientId}>
              <IconFile />
              {t('new.pasteList')}
            </Button>
          )}
        </span>
      </div>

      {showModels && makes.length > 0 && (
        <div className="no-tiles" role="group" aria-label={t('new.models')}>
          <span className="no-make">
            <IconCar />
            <select
              className="ui-input"
              aria-label={t('new.make')}
              value={currentMake?.make ?? ''}
              onChange={(e) => {
                setMake(e.target.value);
                setModelId(null);
              }}
            >
              {makes.map((m) => (
                <option key={m.make}>{m.make}</option>
              ))}
            </select>
            <IconChevronRight />
          </span>
          {currentMake?.models.map((m) => (
            <button
              key={m.vehicleModelId}
              type="button"
              className="no-tile"
              aria-pressed={modelId === m.vehicleModelId}
              onClick={() => setModelId(m.vehicleModelId)}
            >
              <span className="no-tile__img" aria-hidden="true">
                <IconCar />
              </span>
              {m.model}
              <small>{m.productCount}</small>
            </button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={modelId === null}
            onClick={() => setModelId(null)}
          >
            {t('new.allProducts')}
          </Button>
        </div>
      )}

      <div className="no-search-row">
        <div className="no-input-ico">
          <IconSearch />
          <input
            className="ui-input"
            type="search"
            autoComplete="off"
            aria-label={t('new.searchLabel')}
            placeholder={t(wholesale ? 'new.searchPlaceholderWholesale' : 'new.searchPlaceholder')}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            onKeyDown={onSearchKey}
          />
          {wholesale && (
            <span className="no-kbd" aria-hidden="true">
              {t('new.enterHint')}
            </span>
          )}
        </div>
        <select
          className="ui-input"
          aria-label={t('new.brand')}
          value={brandId}
          onChange={(e) => setBrandId(e.target.value)}
        >
          <option value="">{t('new.brandAll')}</option>
          {facets.data?.brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name ?? '—'} ({b.count})
            </option>
          ))}
        </select>
        <select
          className="ui-input"
          aria-label={t('new.quality')}
          value={quality}
          onChange={(e) => setQuality(e.target.value)}
        >
          <option value="">{t('new.qualityAll')}</option>
          {facets.data?.qualities.map((x) => (
            <option key={x.quality} value={x.quality}>
              {x.quality} ({x.count})
            </option>
          ))}
        </select>
      </div>

      <div className="no-results" data-mode={wholesale ? 'wholesale' : 'retail'}>
        <div className="no-results__head">
          <b>{t('new.results', { count: results.length })}</b>
          <span className="no-results__order">
            {wholesale
              ? t('new.resultsWholesale', { type: priceType ?? t('new.wholesale') })
              : vehicleId
                ? t('new.resultsFitsFirst')
                : t('new.resultsStock')}
          </span>
          <span className="no-results__note">
            <IconInfo />
            {t(wholesale ? 'new.wholesaleNote' : 'new.searchNote')}
          </span>
        </div>
        {products.isPending && <Spinner label={t('common:loading')} size="sm" />}
        {products.isSuccess && results.length === 0 && (
          <p className="no-results__empty">{t('new.noResults')}</p>
        )}
        {results.map((p) => (
          <ProductRow
            key={p.id}
            p={p}
            wholesale={wholesale}
            warehouses={shownWarehouses}
            line={cart.find((l) => l.productId === p.id)}
            qty={qtys[p.id] ?? '1'}
            onQtyInput={(v) => setQtys((s) => ({ ...s, [p.id]: v }))}
            onAdd={() => onAdd(p, wholesale ? qtyOf(p.id) : 1)}
            onQty={(n) => onQty(p.id, n)}
          />
        ))}
      </div>
    </div>
  );
}

function ProductRow({
  p,
  wholesale,
  warehouses,
  line,
  qty,
  onQtyInput,
  onAdd,
  onQty,
}: {
  p: Product;
  wholesale: boolean;
  warehouses: readonly Warehouse[];
  line: CartLine | undefined;
  qty: string;
  onQtyInput: (v: string) => void;
  onAdd: () => void;
  onQty: (n: number) => void;
}) {
  const { t } = useTranslation('orders');
  const available = availableQty(p.available);
  const noPrice = !p.price;
  // Donada qoldiq tugagan tovar xira va «Qolmagan» (manba 2.2, 4-qadam); optomda cheklov yo'q.
  const out = !wholesale && available <= 0;
  const stockOf = (wid: string) => p.stocks.find((s) => s.warehouseId === wid)?.quantity ?? '0';
  const fits =
    p.fitsNames.names.join(', ') + (p.fitsNames.total > p.fitsNames.names.length ? '…' : '');
  const meta = [p.catalogNumber ?? p.code, p.quality, fits].filter(Boolean);
  return (
    <div className="no-product" data-out={out || noPrice || undefined}>
      {wholesale && (
        <span className="no-product__img" aria-hidden="true">
          <IconBox />
        </span>
      )}
      <div className="no-product__main">
        <div className="no-product__name">
          <span>{p.name}</span>
          {p.fits && <Badge>{t('new.fits')}</Badge>}
        </div>
        <div className="no-product__meta">
          <b>{p.brand?.name ?? '—'}</b> · {meta.join(' · ')}
        </div>
      </div>
      <div className="no-product__stock">
        <dl className="no-stock" aria-label={t('new.stockLabel')}>
          {warehouses.map((w) => {
            const n = stockOf(w.id);
            return (
              <div key={w.id} data-zero={Number(n) <= 0 || undefined}>
                <dt>{w.name}</dt>
                <dd>{n}</dd>
              </div>
            );
          })}
        </dl>
        <div className="no-stock__total">{t('new.stockTotal', { count: available })}</div>
      </div>
      <div className="no-price">
        {p.price ? (
          <>
            <b>{t('drawer.som', { sum: formatSum(p.price.unitPriceUzs) })}</b>
            {p.price.discountPercent > 0 && (
              <>
                <s>{formatSum(p.price.listPriceUzs)}</s>
                <span className="no-pct">−{p.price.discountPercent}%</span>
              </>
            )}
            {wholesale && <small>{formatUsd(p.price.priceUsd)}</small>}
            {p.price.retailPriceUzs && (
              <small>{t('new.retailPrice', { sum: formatSum(p.price.retailPriceUzs) })}</small>
            )}
          </>
        ) : (
          <small>{t('new.noPrice')}</small>
        )}
      </div>
      <div className="no-product__action">
        {noPrice ? null : out ? (
          <Badge variant="outline">{t('new.outOfStock')}</Badge>
        ) : wholesale ? (
          <>
            <input
              className="ui-input no-qty-input"
              type="number"
              min={1}
              inputMode="numeric"
              aria-label={t('new.qty')}
              value={qty}
              onChange={(e) => onQtyInput(e.target.value)}
            />
            <Button
              size="sm"
              variant="soft"
              aria-label={t('new.addLabel', { name: `${p.name} ${p.code}` })}
              onClick={onAdd}
            >
              {line ? <IconCheck /> : <IconPlus />}
              {line ? t('new.inList', { count: line.qty }) : t('new.add')}
            </Button>
          </>
        ) : line ? (
          <Stepper value={line.qty} onChange={onQty} />
        ) : (
          <Button
            size="sm"
            variant="soft"
            aria-label={t('new.addLabel', { name: `${p.name} ${p.code}` })}
            onClick={onAdd}
          >
            <IconPlus />
            {t('new.add')}
          </Button>
        )}
      </div>
    </div>
  );
}
