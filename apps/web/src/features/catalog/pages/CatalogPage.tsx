import { useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Badge, Button, Dialog, ErrorState, PageHeader, Refreshing, Reveal, toast } from '@/ui';
import { CatalogSkeleton } from '../components/CatalogSkeleton';
import { PadDialog } from '../components/PadDialog';
import { PageTabs } from '../components/PageTabs';
import { ResultsSection } from '../components/ResultsSection';
import { SearchSection } from '../components/SearchSection';
import { Ico } from '../icons';
import { catalogKeys } from '../keys';
import { useCatalogData } from '../queries';
import { filterCatalog, findOeLink } from '../search';
import { FROM_LIST, useCatalogSearch } from '../searchState';
import type { CatalogData, CatalogItem, OeLink } from '../types';
import '../catalog.css';

/**
 * Katalog (FMSI) — maket `#/katalog` (09). Namuna ma'lumot bilan (backend moduli yo'q).
 * Bu sahifa — qidiruv va natijalar; qator bosilsa tafsilot o'z sahifasida (`/catalog/item/:id`).
 */
export default function CatalogPage() {
  const { data, isPending, isError, refetch } = useCatalogData();
  const [adding, setAdding] = useState(false);
  const [oeOpen, setOeOpen] = useState(false);
  const navigate = useNavigate();
  // Sarlavha va tablar ma'lumotni kutmaydi: joyida turadi, faqat pastki qism skeletdan almashadi.
  return (
    <div className="ct-page">
      <CatalogHeader
        onAdd={data ? () => setAdding(true) : undefined}
        // «Barcha ma'lumotlar» — qidiruvsiz butun katalog (URL o'zgarsa maydon ham bo'shaydi).
        onAll={data ? () => void navigate('/catalog?q=') : undefined}
        onOe={data ? () => setOeOpen(true) : undefined}
      />
      <PageTabs />
      {isPending ? (
        <CatalogSkeleton />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <Catalog data={data} adding={adding} onAdding={setAdding} />
      )}
      {data && (
        <OeDialog
          open={oeOpen}
          links={data.oeLinks}
          onClose={() => setOeOpen(false)}
          onPick={(oe) => {
            setOeOpen(false);
            void navigate(`/catalog?${new URLSearchParams({ q: oe }).toString()}`);
          }}
        />
      )}
    </div>
  );
}

type HeaderProps = {
  onAdd: (() => void) | undefined;
  onAll: (() => void) | undefined;
  onOe: (() => void) | undefined;
};

function CatalogHeader({ onAdd, onAll, onOe }: HeaderProps) {
  const { t } = useTranslation('catalog');
  return (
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
          <Button onClick={onAll} disabled={!onAll} title={t('page.allDataHint')}>
            <Ico name="baza" />
            {t('page.allData')}
          </Button>
          <Button onClick={onOe} disabled={!onOe} title={t('page.oeNumbersHint')}>
            <Ico name="havola" />
            {t('page.oeNumbers')}
          </Button>
          <Button onClick={onAdd} disabled={!onAdd}>
            <Ico name="plus" />
            {t('page.add')}
          </Button>
        </>
      }
    />
  );
}

/** Xodimlar bog'lagan OE raqamlar ro'yxati (OE → katalog kodi); bosilsa shu OE qidiriladi. */
function OeDialog({
  open,
  links,
  onClose,
  onPick,
}: {
  open: boolean;
  links: readonly OeLink[];
  onClose: () => void;
  onPick: (oe: string) => void;
}) {
  const { t } = useTranslation('catalog');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('oe.title')}
      description={t('oe.description')}
    >
      {links.length === 0 ? (
        <p className="ct-muted">{t('oe.empty')}</p>
      ) : (
        <ul className="ct-oe-list">
          {links.map((l) => (
            <li key={l.oe}>
              <button type="button" className="ct-chip" onClick={() => onPick(l.oe)}>
                {t('results.oeLink', { oe: l.oe, code: l.code, by: l.by })}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function Catalog({
  data,
  adding,
  onAdding: setAdding,
}: {
  data: CatalogData;
  adding: boolean;
  onAdding: (v: boolean) => void;
}) {
  const { t } = useTranslation('catalog');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { mode, setMode, query, setQuery, pickQuery, vehicle, setVehicle, search, synced } =
    useCatalogSearch(data);
  // Yozish qotmasin: maydon darhol yangilanadi, natijalar keyinroq (past ustuvorlikda) hisoblanadi.
  const deferredQuery = useDeferredValue(query);

  const items = useMemo(
    () => filterCatalog(data.items, mode, deferredQuery, vehicle),
    [data.items, mode, deferredQuery, vehicle],
  );
  const oeLink = findOeLink(data.oeLinks, deferredQuery);

  // URL qidiruv bilan bir xil bo'lsa — «Natijalarga» tarixda orqaga qaytadi (scroll tiklanadi);
  // yozish hali kutilayotgan bo'lsa, oddiy havola (tafsilot URL'ida yangi `q` bor).
  const open = (id: string, s = search) =>
    void navigate(`/catalog/item/${id}${s}`, synced ? { state: { [FROM_LIST]: true } } : {});

  const add = (item: CatalogItem) => {
    queryClient.setQueryData<CatalogData>(catalogKeys.data(), (old) =>
      old ? { ...old, items: [item, ...old.items] } : old,
    );
    setAdding(false);
    toast.success(t('form.added', { code: item.code }));
    open(item.id, `?${new URLSearchParams({ q: item.code }).toString()}`);
  };

  return (
    <Reveal>
      <SearchSection
        data={data}
        mode={mode}
        onMode={setMode}
        query={query}
        onQuery={setQuery}
        onPick={pickQuery}
        vehicle={vehicle}
        onVehicle={setVehicle}
      />
      <Refreshing busy={deferredQuery !== query}>
        <ResultsSection
          data={data}
          items={items}
          selectedId={null}
          onSelect={(id) => open(id)}
          oeLink={oeLink}
        />
      </Refreshing>
      <PadDialog
        open={adding}
        item={null}
        existingCodes={data.items.map((i) => i.code)}
        onClose={() => setAdding(false)}
        onSave={add}
      />
    </Reveal>
  );
}
