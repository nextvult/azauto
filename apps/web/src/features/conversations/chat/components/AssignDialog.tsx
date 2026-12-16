import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Button, Dialog, Field, Select, Textarea, toast } from '@/ui';
import { useAssignClient, useStaffBasic } from '../queries';
import type { Segment } from '@azauto/shared';

// Mas'ulni o'zgartirish (1.9.7, `clients.assign`): sabab majburiy, 1–500 belgi.

const NONE = 'none';

type Props = {
  open: boolean;
  clientId: string;
  segment: Segment;
  currentOwnerId: string | null;
  onClose: () => void;
};

export function AssignDialog(p: Props) {
  const { t } = useTranslation(['chat', 'common']);
  const staff = useStaffBasic(p.open);
  const assign = useAssignClient(p.clientId, p.segment);
  const [ownerId, setOwnerId] = useState('');
  const [reason, setReason] = useState('');
  const closeRef = useRef<(() => void) | null>(null);
  const [errors, setErrors] = useState<{ owner?: string; reason?: string; form?: string }>({});

  const submit = () => {
    const next: typeof errors = {};
    if (!ownerId) next.owner = t('common:required');
    if (!reason.trim()) next.reason = t('common:required');
    setErrors(next);
    if (next.owner || next.reason) return;
    assign.mutate(
      { ownerId: ownerId === NONE ? null : ownerId, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t('chat:assign.done'));
          setOwnerId('');
          setReason('');
          p.onClose();
        },
        onError: (e) => setErrors({ form: errorMessage(e) }),
      },
    );
  };

  return (
    <Dialog
      open={p.open}
      onClose={p.onClose}
      dirty={!!ownerId || !!reason.trim()}
      closeRef={closeRef}
      title={t('chat:assign.title')}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button variant="primary" loading={assign.isPending} onClick={submit}>
            {t('chat:assign.submit')}
          </Button>
        </>
      }
    >
      {errors.form && <p role="alert">{errors.form}</p>}
      <Field label={t('chat:assign.owner')} error={errors.owner} required>
        <Select
          value={ownerId}
          onChange={(e) => setOwnerId(e.target.value)}
          placeholder={t('chat:assign.placeholder')}
          options={[
            { value: NONE, label: t('chat:assign.none') },
            ...(staff.data ?? [])
              .filter((u) => u.isActive && u.id !== p.currentOwnerId)
              .map((u) => ({ value: u.id, label: u.name })),
          ]}
        />
      </Field>
      <Field label={t('chat:assign.reason')} error={errors.reason} required>
        <Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  );
}
