import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Select, Textarea } from '@/ui';
import { Icon } from '../../icons';
import type { InterventionReason } from '../types';

// Boshqa xodim mijoziga yozish — sabab oynasi (TZ 2.8, manba 3.10). Sabab mijozga yuborilmaydi,
// mas'ul o'zgarmaydi; kuniga bir marta (2.8.2).

export type ReasonValue = { code: string; comment?: string };

type Props = {
  open: boolean;
  ownerName: string | null;
  reasons: readonly InterventionReason[];
  locale: string;
  onConfirm: (r: ReasonValue) => void;
  onCancel: () => void;
};

export function InterventionDialog(p: Props) {
  const { t } = useTranslation(['chat', 'common']);
  const [code, setCode] = useState('');
  const [comment, setComment] = useState('');
  const closeRef = useRef<(() => void) | null>(null);
  const [errors, setErrors] = useState<{ code?: string; comment?: string }>({});
  const reason = p.reasons.find((r) => r.code === code);

  const label = (r: InterventionReason) => (p.locale === 'ru' && r.nameRu ? r.nameRu : r.nameUz);

  const confirm = () => {
    const next: typeof errors = {};
    if (!reason) next.code = t('common:required');
    if (reason?.requiresComment && !comment.trim()) next.comment = t('chat:reason.commentRequired');
    setErrors(next);
    if (next.code || next.comment) return;
    p.onConfirm({ code, ...(comment.trim() ? { comment: comment.trim() } : {}) });
    setCode('');
    setComment('');
  };

  return (
    <Dialog
      open={p.open}
      onClose={p.onCancel}
      dirty={!!code || !!comment.trim()}
      closeRef={closeRef}
      title={t('chat:reason.title', { name: p.ownerName ?? '' })}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button variant="primary" onClick={confirm}>
            {t('chat:reason.submit')}
          </Button>
        </>
      }
    >
      <p className="chat-reason-note">
        <Icon name="lock" />
        {t('chat:reason.staffOnly')}
      </p>
      <Field label={t('chat:reason.label')} error={errors.code} required>
        <Select
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={t('chat:reason.placeholder')}
          options={p.reasons.map((r) => ({ value: r.code, label: label(r) }))}
        />
      </Field>
      <Field
        label={t('chat:reason.comment')}
        error={errors.comment}
        required={!!reason?.requiresComment}
      >
        <Textarea value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} />
      </Field>
    </Dialog>
  );
}
