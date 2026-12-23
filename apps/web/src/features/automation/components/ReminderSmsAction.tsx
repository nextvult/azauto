import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { Badge, Button, toast } from '@/ui';
import { useReminderSms, useSendReminderSms } from '../queries';
import { useFmt } from '../useFmt';

/** 3-modul avto-vazifa turi (S.4.4): «Xariddan keyingi aloqa» (4-modul qo'yadi). */
export const PURCHASE_REMINDER = 'PURCHASE_REMINDER';

/** `REMINDER_SMS_NOT_ALLOWED` `details.reason` → i18n kaliti; boshqa xato — `null`. */
function notAllowedReason(e: unknown): string | null {
  if (isApiError(e) && e.code === 'REMINDER_SMS_NOT_ALLOWED') {
    const reason = (e.details as { reason?: string } | undefined)?.reason;
    if (reason) return reason;
  }
  return null;
}

/**
 * F.8.2: vazifa oynasidagi «SMS eslatma» (6.6.16). Faqat «Xariddan keyingi aloqa» vazifasida va
 * `automation.reminderSms` ruxsatida. Yuborilgan bo'lsa «📨 SMS yuborilgan» belgisi (vaqti `title`da).
 */
export function ReminderSmsAction({ taskId }: { taskId: string }) {
  const { t } = useTranslation('automation');
  const fmt = useFmt();
  const allowed = usePermission('automation.reminderSms');
  const status = useReminderSms(taskId, allowed);
  const send = useSendReminderSms(taskId);
  if (!allowed || !status.data) return null;
  if (status.data.status === 'SENT') {
    return (
      <span title={t('reminderSms.sentAt', { at: fmt.dateTime(status.data.sentAt) })}>
        <Badge tone="success">{t('reminderSms.sent')}</Badge>
      </span>
    );
  }
  const failed = status.data.status === 'FAILED';
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={send.isPending}
      title={failed ? t('reminderSms.failed') : undefined}
      onClick={() =>
        send.mutate(undefined, {
          onSuccess: () => toast.success(t('reminderSms.done')),
          onError: (e) => {
            const reason = notAllowedReason(e);
            toast.error(
              reason
                ? t(`reminderSms.notAllowed.${reason}`, { defaultValue: errorMessage(e) })
                : errorMessage(e),
            );
          },
        })
      }
    >
      {failed ? t('reminderSms.retry') : t('reminderSms.send')}
    </Button>
  );
}
