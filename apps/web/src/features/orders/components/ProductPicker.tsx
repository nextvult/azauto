import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button } from '@/ui';
import { formatSum, totalStock } from '../calc';
import { fits, type CartLine, type Draft } from '../draft';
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
import type { Catalog, OrderMode, Product } from '../types';
import { Stepper } from './Stepper';
import '../picker.css';

export type ProductPickerProps = {
  mode: OrderMode;
  draft: Draft;
  catalog: Catalog;
  results: Product[];
  fitModel: string | null;
  priceType: string;
  onChange: (patch: Partial<Draft>) => void;
  onAdd: (p: Product, qty: number) => void;
  onQty: (id: string, qty: number) => void;
  onPaste: () => void;
};

/** 2-qadam: model plitkalari, qidiruv, natijalar (maket `.nb-tanlagich`, `.nb-natijalar`). */
export function ProductPicker({
  mode,
  draft,
  catalog,
  results,
  fitModel,
  priceType,
  onChange,
  onAdd,
  onQty,
  onPaste,
}: ProductPickerProps) {
  const { t } = useTranslation('orders');
  const wholesale = mode === 'wholesale';
  const inMode = catalog.products.filter((p) => p.mode === mode);
  const brands = [...new Set(inMode.map((p) => p.brand))];
  const qualities = [...new Set(inMode.map((p) => p.quality))];
  const make = catalog.models[0]?.make;
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const qtyOf = (id: string) => Math.max(1, Math.floor(Number(qtys[id] ?? 1)) || 1);

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !wholesale) return;
    e.preventDefault();
    const first = results.find((p) => totalStock(p) > 0) ?? results[0];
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
        {wholesale && (
          <span className="no-block__actions">
            <Button
              size="sm"
              aria-pressed={draft.showModels}
              onClick={() => onChange({ showModels: !draft.showModels, tile: null })}
            >
              <IconCar />
              {t('new.byMake')}
            </Button>
            <Button size="sm" onClick={onPaste}>
              <IconFile />
              {t('new.pasteList')}
            </Button>
          </span>
        )}
      </div>

      {draft.showModels && (
        <div className="no-tiles" role="group" aria-label={t('new.models')}>
          {make && (
            <span className="no-make">
              <IconCar />
              <b>{make}</b>
              <IconChevronRight />
            </span>
          )}
          {catalog.models.map((m) => (
            <button
              key={m.model}
              type="button"
              className="no-tile"
              aria-pressed={draft.tile === m.model}
              onClick={() => onChange({ tile: m.model })}
            >
              <span className="no-tile__img" aria-hidden="true">
                <IconCar />
              </span>
              {m.model}
              <small>{inMode.filter((p) => fits(p, m.model)).length}</small>
            </button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={draft.tile === null}
            onClick={() => onChange({ tile: null })}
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
            value={draft.q}
            onChange={(e) => onChange({ q: e.target.value })}
            onKeyDown={onSearchKey}
          />
          {wholesale && (
            <span className="no-kbd" aria-hidden="true">
              {t('new.enterHint')}
            </span>
          )}
        </div>
        {!wholesale && (
          <>
            <select
              className="ui-input"
              aria-label={t('new.brand')}
              value={draft.brand}
              onChange={(e) => onChange({ brand: e.target.value })}
            >
              <option value="">{t('new.brandAll')}</option>
              {brands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
            <select
              className="ui-input"
              aria-label={t('new.quality')}
              value={draft.quality}
              onChange={(e) => onChange({ quality: e.target.value })}
            >
              <option value="">{t('new.qualityAll')}</option>
              {qualities.map((q) => (
                <option key={q}>{q}</option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="no-results" data-mode={mode}>
        <div className="no-results__head">
          <b>{t('new.results', { count: results.length })}</b>
          <span className="no-results__order">
            {wholesale
              ? t('new.resultsWholesale', { type: priceType })
              : fitModel
                ? t('new.resultsOrder', { model: fitModel })
                : t('new.resultsStock')}
          </span>
          <span className="no-results__note">
            <IconInfo />
            {t(wholesale ? 'new.wholesaleNote' : 'new.searchNote')}
          </span>
        </div>
        {results.length === 0 && <p className="no-results__empty">{t('new.noResults')}</p>}
        {results.map((p) => (
          <ProductRow
            key={p.id}
            p={p}
            mode={mode}
            catalog={catalog}
            fitsModel={!wholesale && fits(p, fitModel)}
            line={draft.cart.find((l) => l.id === p.id)}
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
  mode,
  catalog,
  fitsModel,
  line,
  qty,
  onQtyInput,
  onAdd,
  onQty,
}: {
  p: Product;
  mode: OrderMode;
  catalog: Catalog;
  fitsModel: boolean;
  line: CartLine | undefined;
  qty: string;
  onQtyInput: (v: string) => void;
  onAdd: () => void;
  onQty: (n: number) => void;
}) {
  const { t } = useTranslation('orders');
  const wholesale = mode === 'wholesale';
  const total = totalStock(p);
  const out = !wholesale && total === 0;
  const meta = wholesale
    ? [p.brand, p.quality, p.models.join(', ')]
    : [p.code, p.quality, p.models.join(', ')];
  return (
    <div className="no-product" data-out={out || undefined}>
      {wholesale && (
        <span className="no-product__img" aria-hidden="true">
          <IconBox />
        </span>
      )}
      <div className="no-product__main">
        <div className="no-product__name">
          <span>{p.name}</span>
          {fitsModel && <Badge>{t('new.fits')}</Badge>}
        </div>
        <div className="no-product__meta">
          <b>{wholesale ? p.code : p.brand}</b> · {meta.join(' · ')}
        </div>
      </div>
      <div className="no-product__stock">
        <dl className="no-stock" aria-label={t('new.stockLabel')}>
          {catalog.warehouses.map((w) => (
            <div key={w.name} data-zero={!p.stock[w.name] || undefined}>
              <dt>{wholesale ? w.short : w.name}</dt>
              <dd>{p.stock[w.name] ?? 0}</dd>
            </div>
          ))}
        </dl>
        {wholesale && (
          <div className="no-stock__total">{t('new.stockTotal', { count: total })}</div>
        )}
      </div>
      <div className="no-price">
        <b>{t('drawer.som', { sum: formatSum(p.price) })}</b>
        {!wholesale && p.oldPrice && (
          <>
            <s>{formatSum(p.oldPrice)}</s>
            <span className="no-pct">−{Math.round((1 - p.price / p.oldPrice) * 100)}%</span>
          </>
        )}
        {wholesale && (
          <>
            <small>{t('new.usdPrice', { usd: (p.usd ?? 0).toFixed(2) })}</small>
            <small>{t('new.retailPrice', { sum: formatSum(p.retail ?? 0) })}</small>
          </>
        )}
      </div>
      <div className="no-product__action">
        {out ? (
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
