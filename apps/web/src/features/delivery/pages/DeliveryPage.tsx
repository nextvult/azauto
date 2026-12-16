import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/ui';
import { AddDeliveryDialog, type NewDelivery } from '../components/AddDeliveryDialog';
import { CashDialog } from '../components/CashDialog';
import { DeliveriesPanel } from '../components/DeliveriesPanel';
import { DeliveryLayout } from '../components/DeliveryLayout';
import { nextSeq, nowHm } from '../local';
import { useDeliveryUpdate } from '../queries';
import type { Courier, DeliveryDemo } from '../types';

/**
 * «Kuryer va usta» › Yetkazishlar (maket `#/kuryer-usta`). Backend moduli yo'q — namuna ma'lumot,
 * amallar lokal. Usta ishlari — `/delivery/works`.
 */
export default function DeliveryPage() {
  return <DeliveryLayout>{(data) => <Deliveries data={data} />}</DeliveryLayout>;
}

function Deliveries({ data }: { data: DeliveryDemo }) {
  const { t } = useTranslation('delivery');
  const update = useDeliveryUpdate();
  const [addOpen, setAddOpen] = useState(false);
  const [cashFor, setCashFor] = useState<Courier | null>(null);

  const addDelivery = (v: NewDelivery) => {
    const n = nextSeq();
    const code = n === 1 ? 'D9E4C' : `D${(0x9e4c + n).toString(16).toUpperCase()}`;
    const zone = data.zones.find((z) => z.id === v.zone);
    update((d) => ({
      ...d,
      deliveries: [
        {
          id: `new-${n}`,
          order: d.nextOrder.order,
          code,
          time: nowHm(),
          client: d.nextOrder.client,
          address: v.note ? `${v.address} · ${v.note}` : v.address,
          courierId: v.courierId,
          zone: v.zone,
          collect: v.collect > 0 ? v.collect : null,
          fee: zone?.price ?? 0,
          status: 'onWay',
        },
        ...d.deliveries,
      ],
    }));
    setAddOpen(false);
    toast.success(t('addDialog.created', { code }));
  };

  const acceptCash = (courier: Courier, amount: number) => {
    update((d) => ({
      ...d,
      couriers: d.couriers.map((c) =>
        c.id === courier.id
          ? {
              ...c,
              cash: c.cash - amount,
              cashFromYesterday: c.cash - amount > 0 && c.cashFromYesterday,
            }
          : c,
      ),
    }));
    setCashFor(null);
    toast.success(t('cashDialog.accepted'));
  };

  return (
    <>
      <DeliveriesPanel
        deliveries={data.deliveries}
        couriers={data.couriers}
        onAdd={() => setAddOpen(true)}
        onAcceptCash={setCashFor}
      />
      <AddDeliveryDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        couriers={data.couriers}
        zones={data.zones}
        order={data.nextOrder}
        onSubmit={addDelivery}
      />
      <CashDialog courier={cashFor} onClose={() => setCashFor(null)} onSubmit={acceptCash} />
    </>
  );
}
