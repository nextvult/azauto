import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Textarea } from '@/ui';
import { parsePastedList } from '../draft';

/** Optom: mijoz yuborgan ro'yxatni matn sifatida qo'yish (har qatorda kod va soni). */
export function PasteListDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  /** Topilmagan kodlarni qaytaradi. */
  onSubmit: (lines: { code: string; qty: number }[]) => void;
}) {
  const { t } = useTranslation('orders');
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setText('');
      setError(undefined);
    }
  }
  // Yozilgan ro'yxat bo'lsa Esc/fon/«×»/«Bekor qilish» avval tasdiq so'raydi (ui/Dialog `dirty`).
  const closeRef = useRef<(() => void) | null>(null);
  const submit = () => {
    const lines = parsePastedList(text);
    if (!lines.length) {
      setError(t('new.paste.empty'));
      return;
    }
    onSubmit(lines);
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={text.trim() !== ''}
      closeRef={closeRef}
      width={460}
      title={t('new.paste.title')}
      description={t('new.paste.description')}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('new.cancel')}
          </Button>
          <Button variant="primary" onClick={submit}>
            {t('new.paste.add')}
          </Button>
        </>
      }
    >
      <Field label={t('new.paste.label')} error={error}>
        <Textarea
          rows={6}
          value={text}
          placeholder={'M1203 20\nM1205 10'}
          onChange={(e) => {
            setText(e.target.value);
            setError(undefined);
          }}
        />
      </Field>
    </Dialog>
  );
}
