import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, toast } from '@/ui';
import { AddWorkDialog, type NewWork } from './AddWorkDialog';
import { nextSeq, nowHm } from '../local';
import { WorksPanel } from './WorksPanel';
import { dayOf, money, monthOf } from '../format';
import { useDeliveryUpdate } from '../queries';
import type { DeliveryDemo, MasterWork } from '../types';

/** «Kuryer va usta» › Usta ishlari (`/delivery/works`): ustalar oyligi va ishlar — namuna. */
export function WorksView({ data }: { data: DeliveryDemo }) {
  const { t } = useTranslation('delivery');
  const update = useDeliveryUpdate();
  const [workOpen, setWorkOpen] = useState(false);
  const monthsLong = t('monthsLong').split(',');
  const todayLong = t('dateLong', {
    day: dayOf(data.today),
    month: monthsLong[monthOf(data.today)],
    year: data.today.slice(0, 4),
  });

  const [toDelete, setToDelete] = useState<MasterWork | null>(null);

  /** Ustaning oylik hisobiga ish qo'shadi (`sign` 1) yoki ayiradi (`sign` −1). */
  const credit = (
    d: DeliveryDemo,
    masterId: string,
    sum: number,
    sign: 1 | -1 = 1,
  ): DeliveryDemo['masters'] =>
    d.masters.map((m) =>
      m.id === masterId
        ? {
            ...m,
            monthCount: Math.max(0, m.monthCount + sign),
            monthSum: Math.max(0, m.monthSum + sign * sum),
          }
        : m,
    );

  const confirmWork = (w: MasterWork) => {
    update((d) => ({
      ...d,
      works: d.works.map((x) => (x.id === w.id ? { ...x, status: 'confirmed' } : x)),
      masters: credit(d, w.masterId, w.masterPay),
    }));
    toast.success(t('works.confirmedToast'));
  };

  // Tasdiqlangan ish oylikka qo'shilgan edi — o'chirilganda (shu oy ishi bo'lsa) ayiriladi (F-09).
  const deleteWork = (w: MasterWork) => {
    const counted = w.status === 'confirmed' && w.date.slice(0, 7) === data.today.slice(0, 7);
    update((d) => ({
      ...d,
      works: d.works.filter((x) => x.id !== w.id),
      ...(counted ? { masters: credit(d, w.masterId, w.masterPay, -1) } : {}),
    }));
    setToDelete(null);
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
        onDelete={setToDelete}
      />
      <Dialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        size="sm"
        title={t('works.deleteTitle')}
        description={
          toDelete
            ? t(
                toDelete.status === 'confirmed' ? 'works.deleteTextConfirmed' : 'works.deleteText',
                { title: toDelete.title, sum: money(toDelete.masterPay) },
              )
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setToDelete(null)}>
              {t('works.deleteCancel')}
            </Button>
            <Button variant="danger" onClick={() => toDelete && deleteWork(toDelete)}>
              {t('works.delete')}
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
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
