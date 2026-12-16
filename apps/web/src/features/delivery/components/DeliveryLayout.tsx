import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Badge, Button, ErrorState, PageHeader, PageTabs, toast } from '@/ui';
import { DlIcon } from '../icons';
import { DeliverySkeleton } from './DeliverySkeleton';
import { useDeliveryDemo } from '../queries';
import type { DeliveryDemo } from '../types';
import '../delivery.css';

/**
 * «Kuryer va usta» ichki sahifalarining qobig'i: sarlavha, namuna belgisi va sahifa tablari
 * (Yetkazishlar `/delivery` | Usta ishlari `/delivery/works`, sanoqlari bilan).
 */
export function DeliveryLayout({
  works = false,
  children,
}: {
  /** Ochiq ichki sahifa (skelet tuzilishi uchun). */
  works?: boolean;
  children: (data: DeliveryDemo) => ReactNode;
}) {
  const { t } = useTranslation('delivery');
  // «Usta ishlari» marshruti `orders.deliver` talab qiladi: ruxsatsiz rolga tab ko'rinmaydi.
  const canWorks = usePermission('orders.deliver');
  const query = useDeliveryDemo();
  const data = query.data;
  const onWay = data?.deliveries.filter((d) => d.status === 'onWay').length;
  const pending = data?.works.filter((w) => w.status === 'pending').length;
  return (
    <div className="dl-page">
      <PageHeader
        icon={<DlIcon name="courier" />}
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Badge variant="outline">{t('demoBadge')}</Badge>
            <Button onClick={() => toast.success(t('refreshed'))}>
              <DlIcon name="refresh" />
              {t('refresh')}
            </Button>
          </>
        }
      />
      <div className="dl-tabs">
        <PageTabs
          label={t('tabs.label')}
          items={[
            {
              to: '/delivery',
              label: t('tabs.deliveries'),
              icon: <DlIcon name="courier" />,
              ...(onWay !== undefined ? { count: onWay, countTone: 'attention' as const } : {}),
            },
            ...(canWorks
              ? [
                  {
                    to: '/delivery/works',
                    label: t('tabs.works'),
                    icon: <DlIcon name="master" />,
                    ...(pending !== undefined ? { count: pending } : {}),
                  },
                ]
              : []),
          ]}
        />
      </div>
      {query.isPending ? (
        <DeliverySkeleton works={works} label={t('title')} />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : (
        children(query.data)
      )}
    </div>
  );
}
