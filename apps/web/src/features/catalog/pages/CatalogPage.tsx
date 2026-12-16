import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { Badge, Button, ErrorState, PageHeader, Spinner, toast } from '@/ui';
import { PadDialog } from '../components/PadDialog';
import { PageTabs } from '../components/PageTabs';
import { ResultsSection } from '../components/ResultsSection';
import { SearchSection } from '../components/SearchSection';
import { Ico } from '../icons';
import { catalogKeys } from '../keys';
import { useCatalogData } from '../queries';
import { filterCatalog, findOeLink } from '../search';
import { useCatalogSearch } from '../searchState';
import type { CatalogData, CatalogItem } from '../types';
import '../catalog.css';

/**
 * Katalog (FMSI) — maket `#/katalog` (09). Namuna ma'lumot bilan (backend moduli yo'q).
 * Bu sahifa — qidiruv va natijalar; qator bosilsa tafsilot o'z sahifasida (`/catalog/item/:id`).
 */
export default function CatalogPage() {
  const { data, isPending, isError, refetch } = useCatalogData();
  if (isPending) return <Spinner />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  return <Catalog data={data} />;
}

function Catalog({ data }: { data: CatalogData }) {
  const { t } = useTranslation('catalog');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { mode, setMode, query, setQuery, vehicle, setVehicle } = useCatalogSearch(data);
  const [adding, setAdding] = useState(false);

  const items = useMemo(
    () => filterCatalog(data.items, mode, query, vehicle),
    [data.items, mode, query, vehicle],
  );
  const oeLink = findOeLink(data.oeLinks, query);

  const open = (id: string, s = search) => void navigate(`/catalog/item/${id}${s}`);

  const add = (item: CatalogItem) => {
    queryClient.setQueryData<CatalogData>(catalogKeys.data(), (old) =>
      old ? { ...old, items: [item, ...old.items] } : old,
    );
    setAdding(false);
    toast.success(t('form.added', { code: item.code }));
    open(item.id, `?${new URLSearchParams({ q: item.code }).toString()}`);
  };

  return (
    <div className="ct-page">
      <PageHeader
        icon={<Ico name="katalog" />}
        title={
          <>
            {t('page.title')}{' '}
            <span className="ct-demo" title={t('demoHint')}>
              <Badge tone="warning">{t('demo')}</Badge>
            </span>
          </>
        }
        description={t('page.description')}
        actions={
          <>
            <Button onClick={() => toast.info(t('page.allDataToast'))}>
              <Ico name="baza" />
              {t('page.allData')}
            </Button>
            <Button onClick={() => toast.info(t('page.oeNumbersToast'))}>
              <Ico name="havola" />
              {t('page.oeNumbers')}
            </Button>
            <Button onClick={() => setAdding(true)}>
              <Ico name="plus" />
              {t('page.add')}
            </Button>
          </>
        }
      />
      <PageTabs />
      <SearchSection
        data={data}
        mode={mode}
        onMode={setMode}
        query={query}
        onQuery={setQuery}
        vehicle={vehicle}
        onVehicle={setVehicle}
      />
      <ResultsSection
        data={data}
        items={items}
        selectedId={null}
        onSelect={(id) => open(id)}
        oeLink={oeLink}
      />
      <PadDialog
        open={adding}
        item={null}
        existingCodes={data.items.map((i) => i.code)}
        onClose={() => setAdding(false)}
        onSave={add}
      />
    </div>
  );
}
