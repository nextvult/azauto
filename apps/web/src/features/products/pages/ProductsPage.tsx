import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Checkbox, ErrorState, PageHeader, Select, Spinner, toast } from '@/ui';
import { ImportDialog } from '../components/ImportDialog';
import { PageTabs } from '../components/PageTabs';
import { ProductDrawer } from '../components/ProductDrawer';
import { ProductsTable } from '../components/ProductsTable';
import { StatCards } from '../components/StatCards';
import { BRANDS } from '../demo';
import { EMPTY_FILTERS, filterProducts, toCsv, type ProductFilters } from '../filter';
import { Ico } from '../icons';
import { useProductsData } from '../queries';
import type { Product, ProductGroup, ProductsData } from '../types';
import '../products.css';

const GROUPS: readonly ProductGroup[] = ['pads', 'discs', 'filters'];

/** Tovar bazasi — maket `#/tovarlar` (10). Namuna ma'lumot bilan (backend 1C moduli yo'q). */
export default function ProductsPage() {
  const { data, isPending, isError, refetch } = useProductsData();
  if (isPending) return <Spinner />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  return <Products data={data} />;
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
  const [open, setOpen] = useState<Product | null>(null);
  const [selected, setSelected] = useState<string | null>(data.products[0]?.code ?? null);
  const [importOpen, setImportOpen] = useState(false);
  const rows = useMemo(() => filterProducts(data.products, filters), [data.products, filters]);
  const set = <K extends keyof ProductFilters>(k: K, v: ProductFilters[K]) =>
    setFilters((f) => ({ ...f, [k]: v }));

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
    <div className="pr-page">
      <PageHeader
        icon={<Ico name="quti" />}
        title={
          <>
            {t('page.title')}{' '}
            <span className="pr-demo" title={t('demoHint')}>
              <Badge tone="warning">{t('demo')}</Badge>
            </span>
          </>
        }
        description={t('page.description')}
        actions={
          <>
            <Button onClick={exportCsv}>
              <Ico name="yuklab-olish" />
              {t('page.export')}
            </Button>
            <Button variant="primary" onClick={() => setImportOpen(true)}>
              <Ico name="yuklash" />
              {t('page.import')}
            </Button>
          </>
        }
      />
      <PageTabs />
      <StatCards data={data} />
      <div className="pr-filters" role="search">
        <span className="pr-filters__label">
          <Ico name="filter" />
          {t('filters.label')}
        </span>
        <label className="pr-search">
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
          className="pr-select"
          aria-label={t('filters.brand')}
          value={filters.brand}
          onChange={(e) => set('brand', e.target.value)}
          placeholder={t('filters.allBrands')}
          options={BRANDS.map((b) => ({ value: b, label: b }))}
        />
        <Select
          className="pr-select"
          aria-label={t('filters.group')}
          value={filters.group}
          onChange={(e) => set('group', e.target.value as ProductGroup | '')}
          placeholder={t('filters.allGroups')}
          options={GROUPS.map((g) => ({ value: g, label: t(`group.${g}`) }))}
        />
        <span className="pr-sep" aria-hidden="true" />
        <span className="pr-switch">
          <Checkbox
            appearance="switch"
            label={t('filters.inStock')}
            checked={filters.inStock}
            onChange={(e) => set('inStock', e.target.checked)}
          />
        </span>
      </div>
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
      />
      <ProductDrawer data={data} product={open} onClose={() => setOpen(null)} />
      <ImportDialog data={data} open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
