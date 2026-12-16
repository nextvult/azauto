import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Badge, EmptyState, ErrorState, PageHeader, Reveal, toast } from '@/ui';
import { CatalogItemSkeleton } from '../components/CatalogSkeleton';
import { DetailSection } from '../components/DetailSection';
import { PadDialog } from '../components/PadDialog';
import { PageTabs } from '../components/PageTabs';
import { Ico } from '../icons';
import { catalogKeys } from '../keys';
import { useCatalogData } from '../queries';
import { FROM_LIST } from '../searchState';
import type { CatalogData, CatalogItem } from '../types';
import '../catalog.css';

/**
 * `/catalog/item/:itemId` — tanlangan kolodka tafsiloti (avval natijalar yonidagi panel). Qidiruv
 * (`?q=…`) URL'da qoladi: «Natijalarga» havolasi aynan o'sha ro'yxatga qaytaradi. Namuna ma'lumot.
 */
export default function CatalogItemPage() {
  const { data, isPending, isError, refetch } = useCatalogData();
  if (isPending || isError) {
    // Sarlavha, «Natijalarga» va tablar joyida; tafsilot o'rnida skelet (yoki xato).
    return (
      <div className="ct-page">
        <ItemHeader item={undefined} />
        <PageTabs />
        {isPending ? <CatalogItemSkeleton /> : <ErrorState onRetry={() => void refetch()} />}
      </div>
    );
  }
  return <ItemView data={data} />;
}

function ItemHeader({ item }: { item: CatalogItem | undefined }) {
  const { t } = useTranslation('catalog');
  const location = useLocation();
  const { search } = location;
  const navigate = useNavigate();
  const state = location.state as Record<string, unknown> | null;
  const fromList = Boolean(state?.[FROM_LIST]);
  return (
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
        <Link
          to={`/catalog${search}`}
          className="ui-button ct-back"
          data-variant="secondary"
          onClick={(e) => {
            // Ro'yxatdan kelingan bo'lsa — tarixda orqaga: brauzer ro'yxatning scroll joyini tiklaydi.
            if (!fromList || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            void navigate(-1);
          }}
        >
          {t('detailPage.back')}
        </Link>
      }
    />
  );
}

function ItemView({ data }: { data: CatalogData }) {
  const { t } = useTranslation('catalog');
  const { itemId } = useParams<{ itemId: string }>();
  const { search } = useLocation();
  const queryClient = useQueryClient();
  // Tahrirlanadigan — doim shu sahifadagi kolodka; alohida `open` — yopilish animatsiyasida oyna
  // sarlavhasi «qo'shish» ga almashib ketmasin.
  const [editing, setEditing] = useState(false);
  const item = data.items.find((i) => i.id === itemId);
  const back = `/catalog${search}`;

  const save = (next: CatalogItem) => {
    queryClient.setQueryData<CatalogData>(catalogKeys.data(), (old) =>
      old ? { ...old, items: old.items.map((i) => (i.id === next.id ? next : i)) } : old,
    );
    setEditing(false);
    toast.success(t('form.saved', { code: next.code }));
  };

  return (
    <div className="ct-page">
      <ItemHeader item={item} />
      <PageTabs />
      {item ? (
        <Reveal>
          <DetailSection item={item} onEdit={() => setEditing(true)} />
        </Reveal>
      ) : (
        <EmptyState
          title={t('detailPage.notFound')}
          action={<Link to={back}>{t('detailPage.back')}</Link>}
        />
      )}
      <PadDialog
        open={editing}
        item={item ?? null}
        existingCodes={data.items.map((i) => i.code)}
        onClose={() => setEditing(false)}
        onSave={save}
      />
    </div>
  );
}
