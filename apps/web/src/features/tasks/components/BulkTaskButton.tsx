import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/ui';
import '../tasks.css';
import { BulkTaskDialog } from './BulkTaskDialog';
import { IconList } from './icons';

export type BulkTaskButtonProps = {
  clientIds: readonly string[];
  /** Vazifalar qo'yilgach (tanlovni tozalash uchun). */
  onDone?: () => void;
};

/**
 * Mijozlar ro'yxatidagi ommaviy amal «Vazifa qo'yish» (3.9, `tasks.bulk`): tugma va oyna. Ruxsat
 * bo'lmasa oyna ochilmaydi (`BulkTaskDialog` o'zi tekshiradi); tugmani ko'rsatishni ro'yxat hal qiladi.
 */
export function BulkTaskButton({ clientIds, onDone }: BulkTaskButtonProps) {
  const { t } = useTranslation('tasks');
  const [open, setOpen] = useState(false);
  // Tanlov oyna yopilgandan keyin tozalanadi: o'tkazib yuborilganlar ro'yxati oynada ko'rinib tursin.
  // `ref`: oyna muvaffaqiyatdan so'ng darhol yopiladi (`onDone` va `onClose` bir vaqtda).
  const done = useRef(false);
  const close = () => {
    setOpen(false);
    if (done.current) {
      done.current = false;
      onDone?.();
    }
  };
  return (
    <>
      <Button variant="secondary" className="task-bulk__button" onClick={() => setOpen(true)}>
        <IconList />
        {t('bulk.button')}
      </Button>
      <BulkTaskDialog
        open={open}
        onClose={close}
        clientIds={clientIds}
        onDone={() => {
          done.current = true;
        }}
      />
    </>
  );
}
