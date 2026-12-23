import { WHOLESALE_STAGES } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { toast } from '@/ui';
import { useChangeStage } from '../queries';
import type { StageSubject } from '../types';
import { orderErrorMessage } from './format';
import { PaidConfirmDialog, ReadyDialog } from './OrderDialogs';

type Flow = { order: StageSubject; step: 'ready' | 'paid'; debt: string } | null;

/**
 * Optom bosqichini o'zgartirish oqimi (4.9.3): bitta qadam oldinga/orqaga; «Tayyor» ga — xabar
 * oynasi; «To'landi» ga qarz bo'lsa — tasdiq (409 `ORDER_UNPAID_CONFIRM_REQUIRED`). Buyurtma oynasi
 * va optom doskasi bir xil oqimni ishlatadi.
 */
export function useStageFlow() {
  const { t } = useTranslation('orders');
  const stage = useChangeStage();
  // Oyna yopilganda ham ma'lumot qoladi (chiqish animatsiyasi uchun `open` alohida).
  const [flow, setFlowData] = useState<Flow>(null);
  const [open, setOpen] = useState(false);
  const setFlow = (f: Flow) => {
    if (f) setFlowData(f);
    setOpen(!!f);
  };

  const run = (
    order: StageSubject,
    direction: 'FORWARD' | 'BACK',
    extra?: { confirmUnpaid?: boolean; notify?: boolean; messageText?: string },
  ) =>
    stage.mutate(
      { order, body: { direction, ...extra } },
      {
        onSuccess: (r) => {
          setFlow(null);
          if (extra?.notify && r.notification && !r.notification.sent)
            toast.info(t('stage.notSent'));
          else
            toast.success(t('stage.moved', { stage: t(`stage.${r.order.wholesaleStage ?? ''}`) }));
        },
        onError: (e) => {
          if (isApiError(e) && e.code === 'ORDER_UNPAID_CONFIRM_REQUIRED') {
            const d = e.details as { debtUzs?: string } | undefined;
            setFlow({ order, step: 'paid', debt: d?.debtUzs ?? order.totals?.debtUzs ?? '0' });
          } else toast.error(orderErrorMessage(e));
        },
      },
    );

  const start = (order: StageSubject, direction: 'FORWARD' | 'BACK') => {
    const idx = order.wholesaleStage ? WHOLESALE_STAGES.indexOf(order.wholesaleStage) : -1;
    if (direction === 'FORWARD' && WHOLESALE_STAGES[idx + 1] === 'READY') {
      setFlow({ order, step: 'ready', debt: '' });
    } else run(order, direction);
  };

  const element = flow ? (
    <>
      <ReadyDialog
        open={open && flow.step === 'ready'}
        order={flow.order}
        pending={stage.isPending}
        onClose={() => setFlow(null)}
        onSubmit={(notify, messageText) =>
          run(flow.order, 'FORWARD', notify ? { notify, messageText } : { notify: false })
        }
      />
      <PaidConfirmDialog
        open={open && flow.step === 'paid'}
        debt={flow.debt}
        pending={stage.isPending}
        onClose={() => setFlow(null)}
        onConfirm={() => run(flow.order, 'FORWARD', { confirmUnpaid: true })}
      />
    </>
  ) : null;

  return { start, pending: stage.isPending, element };
}
