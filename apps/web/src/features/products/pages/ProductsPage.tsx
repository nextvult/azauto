import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Badge,
  Button,
  Checkbox,
  ErrorState,
  PageHeader,
  Refreshing,
  Reveal,
  Select,
  toast,
} from '@/ui';
import { usePermission } from '@/auth/usePermission';
import { ImportDialog } from '../components/ImportDialog';
import { PageTabs } from '../components/PageTabs';
import { ProductDrawer } from '../components/ProductDrawer';
import { ProductsSkeleton } from '../components/ProductsSkeleton';
import { ProductsTable } from '../components/ProductsTable';
import { StatCards } from '../components/StatCards';
import { BRANDS } from '../demo';
import {
  EMPTY_FILTERS,
  filterProducts,
  nextSort,
  NO_SORT,
  sortProducts,
  toCsv,
  type ProductFilters,
  type ProductSort,
} from '../filter';
import { Ico } from '../icons';
import { useProductsData } from '../queries';
import type { Product, ProductGroup, ProductsData } from '../types';
import '../products.css';

const GROUPS: readonly ProductGroup[] = ['pads', 'discs', 'filters'];

/** Tovar bazasi — maket `#/tovarlar` (10). Namuna ma'lumot bilan (backend 1C moduli yo'q). */
export default function ProductsPage() {
  const { data, isPending, isError, refetch } = useProductsData();
  if (data) return <Products data={data} />;
  // Sarlavha va tablar joyida; mazmun o'rnida unga teng skelet (yoki xato).
  return (
    <div className="pd-page">
      <ProductsHeader />
      <PageTabs />
      {isPending ? <ProductsSkeleton /> : isError && <ErrorState onRetry={() => void refetch()} />}
    </div>
  );
}

/**
 * «Import» (tayyor prays faylini yuklash) — faqat admin (01-hujjat, rollar jadvali). Alohida kalit
 * yo'q: `settings.manage` (BACKENDGA: `products.import` kaliti kerak).
 */
function ProductsHeader({ onExport, onImport }: { onExport?: () => void; onImport?: () => void }) {
  const { t } = useTranslation('products');
  const canImport = usePermission('settings.manage');
  return (
    <PageHeader
      icon={<Ico name="quti" />}
      title={
        <>
          {t('page.title')}{' '}
          <span className="pd-demo" title={t('demoHint')}>
            <Badge tone="warning">{t('demo')}</Badge>
          </span>
        </>
      }
      description={t('page.description')}
      actions={
        <>
          <Button onClick={onExport} disabled={!onExport}>
            <Ico name="yuklab-olish" />
            {t('page.export')}
          </Button>
          {canImport && (
            <Button variant="primary" onClick={onImport} disabled={!onImport}>
              <Ico name="yuklash" />
              {t('page.import')}
            </Button>
          )}
        </>
      }
    />
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Products({ data }: { data: ProductsData }) {
  const { t } = useTranslation('products');
  const [filters, setFilters] = useState<ProductFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ProductSort>(NO_SORT);
  const canImport = usePermission('settings.manage');
  const [open, setOpen] = useState<Product | null>(null);
  const [selected, setSelected] = useState<string | null>(data.products[0]?.code ?? null);
  const [importOpen, setImportOpen] = useState(false);
  // Qidiruv maydoni darhol yangilanadi, jadval past ustuvorlikda (yozish qotmasin).
  const deferredFilters = useDeferredValue(filters);
  const rows = useMemo(
    () => sortProducts(filterProducts(data.products, deferredFilters), sort),
    [data.products, deferredFilters, sort],
  );
  const set = <K extends keyof ProductFilters>(k: K, v: ProductFilters[K]) => {
    setFilters((f) => ({ ...f, [k]: v }));
    setPage(1);
  };

  const exportCsv = () => {
    const header = (
      [
        'code',
        'name',
        'brand',
        'fits',
        'stock',
        'price',
        'wholesale',
        'catalogNo',
        'updated',
      ] as const
    ).map((k) => t(`list.${k}`));
    download('tovarlar.csv', toCsv(rows, header));
    toast.success(t('page.exported'));
  };

  return (
    <div className="pd-page">
      <ProductsHeader
        onExport={exportCsv}
        onImport={canImport ? () => setImportOpen(true) : undefined}
      />
      <PageTabs />
      <Reveal>
        <StatCards data={data} />
        <div className="pd-filters" role="search">
          <span className="pd-filters__label">
            <Ico name="filter" />
            {t('filters.label')}
          </span>
          <label className="pd-search">
            <Ico name="qidiruv" />
            <input
              className="ui-input"
              type="search"
              value={filters.q}
              placeholder={t('filters.search')}
              aria-label={t('filters.search')}
              onChange={(e) => set('q', e.target.value)}
            />
          </label>
          <Select
            className="pd-select"
            aria-label={t('filters.brand')}
            value={filters.brand}
            onChange={(e) => set('brand', e.target.value)}
            placeholder={t('filters.allBrands')}
            options={BRANDS.map((b) => ({ value: b, label: b }))}
          />
          <Select
            className="pd-select"
            aria-label={t('filters.group')}
            value={filters.group}
            onChange={(e) => set('group', e.target.value as ProductGroup | '')}
            placeholder={t('filters.allGroups')}
            options={GROUPS.map((g) => ({ value: g, label: t(`group.${g}`) }))}
          />
          <span className="pd-sep" aria-hidden="true" />
          <span className="pd-switch">
            <Checkbox
              appearance="switch"
              label={t('filters.inStock')}
              checked={filters.inStock}
              onChange={(e) => set('inStock', e.target.checked)}
            />
          </span>
        </div>
        <Refreshing busy={deferredFilters !== filters}>
          <ProductsTable
            data={data}
            rows={rows}
            selected={selected}
            onOpen={(p) => {
              setSelected(p.code);
              setOpen(p);
            }}
            page={page}
            onPage={setPage}
            sort={sort}
            onSort={(key) => setSort((s) => nextSort(s, key))}
          />
        </Refreshing>
      </Reveal>
      <ProductDrawer data={data} product={open} onClose={() => setOpen(null)} />
      {canImport && (
        <ImportDialog data={data} open={importOpen} onClose={() => setImportOpen(false)} />
      )}
    </div>
  );
}
