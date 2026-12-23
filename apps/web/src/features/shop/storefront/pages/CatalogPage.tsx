import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Field, Input, Select, Spinner } from '@/ui';
import { fetchHome, fetchProducts, fetchVehicles, type ProductFilters } from '../api';
import { ProductCard } from '../components/ProductCard';
import { useAddToCart, useShop } from '../context';
import { shopfrontKeys } from '../keys';
import { useShopRouter } from '../routing';
import { useErrorText } from '../session';

const FILTERS = ['q', 'vehicle', 'type', 'brand', 'quality'] as const;

/** URL → filtrlar (bo'sh qiymat tashlanadi). */
function filtersOf(search: URLSearchParams): ProductFilters {
  const f: ProductFilters = {};
  for (const k of FILTERS) {
    const v = search.get(k)?.trim();
    if (v) f[k] = v;
  }
  return f;
}

function toQuery(f: ProductFilters): string {
  const p = new URLSearchParams();
  for (const k of FILTERS) if (f[k]) p.set(k, f[k]);
  const s = p.toString();
  return s ? `catalog?${s}` : 'catalog';
}

/** Qidiruv va filtrlar (8.3.3): mashina, tur, brend, sifat; «Yana ko'rsatish». */
export default function CatalogPage() {
  const { t } = useTranslation('shopfront');
  const { session } = useShop();
  const { location, navigate } = useShopRouter();
  const errorText = useErrorText();
  const cart = useAddToCart();
  const filters = useMemo(() => filtersOf(location.search), [location.search]);
  const [q, setQ] = useState(filters.q ?? '');

  const home = useQuery({
    queryKey: shopfrontKeys.home(session.viewer),
    queryFn: ({ signal }) => fetchHome(signal),
    staleTime: 60_000,
  });
  const vehicles = useQuery({
    queryKey: shopfrontKeys.vehicles,
    queryFn: ({ signal }) => fetchVehicles(signal),
    staleTime: 60_000,
  });
  const list = useInfiniteQuery({
    queryKey: shopfrontKeys.products(session.viewer, filters),
    queryFn: ({ pageParam, signal }) => fetchProducts(filters, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 60_000,
  });

  const set = (patch: ProductFilters) =>
    navigate(toQuery({ ...filters, ...patch }), { replace: true });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    set({ q: q.trim() || undefined });
  };

  const vehicleOptions = (vehicles.data ?? []).flatMap((v) =>
    v.models.map((m) => ({ value: m.vehicleModelId, label: `${v.make} ${m.model}` })),
  );
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="sf-stack">
      <form role="search" className="sf-search" onSubmit={submit}>
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('search.placeholder')}
          aria-label={t('search.label')}
          maxLength={100}
        />
        <Button type="submit" variant="primary">
          {t('search.submit')}
        </Button>
      </form>

      <div className="sf-filters">
        <Field label={t('filters.vehicle')}>
          <Select
            value={filters.vehicle ?? ''}
            placeholder={t('filters.any')}
            options={vehicleOptions}
            onChange={(e) => set({ vehicle: e.target.value || undefined })}
          />
        </Field>
        <Field label={t('filters.type')}>
          <Select
            value={filters.type ?? ''}
            placeholder={t('filters.any')}
            options={(home.data?.types ?? []).map((c) => ({ value: c.id, label: c.name }))}
            onChange={(e) => set({ type: e.target.value || undefined })}
          />
        </Field>
        <Field label={t('filters.brand')}>
          <Select
            value={filters.brand ?? ''}
            placeholder={t('filters.any')}
            options={(home.data?.brands ?? []).map((b) => ({ value: b.id, label: b.name ?? '' }))}
            onChange={(e) => set({ brand: e.target.value || undefined })}
          />
        </Field>
        <Field label={t('filters.quality')}>
          <Select
            value={filters.quality ?? ''}
            placeholder={t('filters.any')}
            options={(home.data?.qualities ?? []).map((x) => ({ value: x, label: x }))}
            onChange={(e) => set({ quality: e.target.value || undefined })}
          />
        </Field>
      </div>

      {list.isPending ? (
        <Spinner label={t('loading')} />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <p className="sf-empty" role="status">
          {t('catalog.empty')}
        </p>
      ) : (
        <>
          <div className="sf-grid">
            {items.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                wholesale={session.wholesale}
                onAdd={(id) => void cart.add(id)}
              />
            ))}
          </div>
          {list.hasNextPage && (
            <Button
              loading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage({ cancelRefetch: false })}
            >
              {t('catalog.more')}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
