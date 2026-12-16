import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import { Badge, EmptyState, ErrorState, PageHeader, Spinner, toast } from '@/ui';
import { DetailSection } from '../components/DetailSection';
import { PadDialog } from '../components/PadDialog';
import { PageTabs } from '../components/PageTabs';
import { Ico } from '../icons';
import { catalogKeys } from '../keys';
import { useCatalogData } from '../queries';
import type { CatalogData, CatalogItem } from '../types';
import '../catalog.css';

/**
 * `/catalog/item/:itemId` — tanlangan kolodka tafsiloti (avval natijalar yonidagi panel). Qidiruv
 * (`?q=…`) URL'da qoladi: «Natijalarga» havolasi aynan o'sha ro'yxatga qaytaradi. Namuna ma'lumot.
 */
export default function CatalogItemPage() {
  const { data, isPending, isError, refetch } = useCatalogData();
  if (isPending) return <Spinner />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  return <ItemView data={data} />;
}

function ItemView({ data }: { data: CatalogData }) {
  const { t } = useTranslation('catalog');
  const { itemId } = useParams<{ itemId: string }>();
  const { search } = useLocation();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const item = data.items.find((i) => i.id === itemId);
  const back = `/catalog${search}`;

  const save = (next: CatalogItem) => {
    queryClient.setQueryData<CatalogData>(catalogKeys.data(), (old) =>
      old ? { ...old, items: old.items.map((i) => (i.id === next.id ? next : i)) } : old,
    );
    setEditing(null);
    toast.success(t('form.saved', { code: next.code }));
  };

  return (
    <div className="ct-page">
      <PageHeader
        icon={<Ico name="katalog" />}
        title={
          <>
            {item ? `${item.code} · ${item.name}` : t('detailPage.title')}{' '}
            <span className="ct-demo" title={t('demoHint')}>
              <Badge tone="warning">{t('demo')}</Badge>
            </span>
          </>
        }
        description={t('detailPage.description')}
        actions={
          <Link to={back} className="ui-button ct-back" data-variant="secondary">
            {t('detailPage.back')}
          </Link>
        }
      />
      <PageTabs />
      {item ? (
        <DetailSection item={item} onEdit={setEditing} />
      ) : (
        <EmptyState
          title={t('detailPage.notFound')}
          action={<Link to={back}>{t('detailPage.back')}</Link>}
        />
      )}
      <PadDialog
        open={editing !== null}
        item={editing}
        existingCodes={data.items.map((i) => i.code)}
        onClose={() => setEditing(null)}
        onSave={save}
      />
    </div>
  );
}
