import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/ui';
import { AddWorkDialog, type NewWork } from '../components/AddWorkDialog';
import { DeliveryLayout } from '../components/DeliveryLayout';
import { nextSeq, nowHm } from '../local';
import { WorksPanel } from '../components/WorksPanel';
import { dayOf, monthOf } from '../format';
import { useDeliveryUpdate } from '../queries';
import type { DeliveryDemo, MasterWork } from '../types';

/** «Kuryer va usta» › Usta ishlari (`/delivery/works`): ustalar oyligi va ishlar — namuna. */
export default function DeliveryWorksPage() {
  return <DeliveryLayout>{(data) => <Works data={data} />}</DeliveryLayout>;
}

function Works({ data }: { data: DeliveryDemo }) {
  const { t } = useTranslation('delivery');
  const update = useDeliveryUpdate();
  const [workOpen, setWorkOpen] = useState(false);
  const monthsLong = t('monthsLong').split(',');
  const todayLong = t('dateLong', {
    day: dayOf(data.today),
    month: monthsLong[monthOf(data.today)],
    year: data.today.slice(0, 4),
  });

  const credit = (d: DeliveryDemo, masterId: string, sum: number): DeliveryDemo['masters'] =>
    d.masters.map((m) =>
      m.id === masterId ? { ...m, monthCount: m.monthCount + 1, monthSum: m.monthSum + sum } : m,
    );

  const confirmWork = (w: MasterWork) => {
    update((d) => ({
      ...d,
      works: d.works.map((x) => (x.id === w.id ? { ...x, status: 'confirmed' } : x)),
      masters: credit(d, w.masterId, w.masterPay),
    }));
    toast.success(t('works.confirmedToast'));
  };

  const deleteWork = (w: MasterWork) => {
    update((d) => ({ ...d, works: d.works.filter((x) => x.id !== w.id) }));
    toast.info(t('works.deletedToast'));
  };

  const addWork = (v: NewWork) => {
    const n = nextSeq();
    const m = /(\d{1,2})/.exec(v.dateText);
    const day = m ? Math.min(Math.max(Number(m[1]), 1), 31) : dayOf(data.today);
    const work: MasterWork = {
      id: `new-w${n}`,
      date: `${data.today.slice(0, 8)}${String(day).padStart(2, '0')}`,
      time: nowHm(),
      masterId: v.masterId,
      client: v.client,
      car: v.car,
      title: v.service ? v.service.title : t('workDialog.otherTitle'),
      price: v.amount,
      masterPay: v.amount,
      status: v.service ? 'confirmed' : 'pending',
      free: !v.service,
    };
    update((d) => ({
      ...d,
      works: [work, ...d.works],
      ...(v.service ? { masters: credit(d, v.masterId, v.amount) } : {}),
    }));
    setWorkOpen(false);
    toast.success(t('workDialog.added'));
  };

  return (
    <>
      <WorksPanel
        today={data.today}
        masters={data.masters}
        works={data.works}
        onAdd={() => setWorkOpen(true)}
        onConfirm={confirmWork}
        onDelete={deleteWork}
      />
      <AddWorkDialog
        open={workOpen}
        onClose={() => setWorkOpen(false)}
        masters={data.masters}
        services={data.services}
        defaultDate={todayLong}
        onSubmit={addWork}
      />
    </>
  );
}
