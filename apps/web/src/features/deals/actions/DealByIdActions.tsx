import { useEffect, useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Button, Menu, toast, usePresence, usePresenceValue } from '@/ui';
import { CheckIcon, ShieldIcon, XIcon } from '../icons';
import type { Deal, DealCard } from '../types';
import { useDealQuery } from './dealQuery';
import { LoseDialog, SpamDialog, WinDialog, type DealDialogProps } from './DealDialogs';
import '../deals.css';

// Doskadan tashqaridagi yopish amallari (vazifa kartochkasi «❌ Sotilmadi», chat sarlavhasi):
// faqat `dealId` ma'lum — `version` uchun murojaat `GET /deals/:id` dan olinadi, keyin doskadagi
// o'sha oynalar (F.8.5) ochiladi. Boshqa feature'lar bularni app qatlamidagi slot orqali oladi.

export type DealActionKind = 'win' | 'lose' | 'spam';

const DIALOGS: Record<DealActionKind, ComponentType<DealDialogProps>> = {
  win: WinDialog,
  lose: LoseDialog,
  spam: SpamDialog,
};

/** Oynalar kartochka shaklini kutadi: kerakli maydonlar murojaatdan. */
function toCard(deal: Deal, clientName: string): DealCard {
  return {
    dealId: deal.id,
    number: deal.number,
    clientId: deal.clientId,
    clientName,
    amount: deal.amount,
    needsReply: deal.needsReply,
    lastInboundText: null,
    channel: null,
    lastInboundAt: null,
    lastActivityAt: deal.lastActivityAt,
    primaryTask: deal.primaryTask
      ? { dueAt: deal.primaryTask.dueAt, isOverdue: deal.primaryTask.isOverdue }
      : null,
    version: deal.version,
  };
}

export type DealActionDialogProps = {
  kind: DealActionKind;
  dealId: string;
  clientName: string;
  onClose: () => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). */
  open?: boolean;
};

/** Murojaat yuklangach tegishli oyna; yuklanmasa xato toast'i va yopiladi. */
export function DealActionDialog({
  kind,
  dealId,
  clientName,
  onClose,
  open = true,
}: DealActionDialogProps) {
  const deal = useDealQuery(dealId);
  const failed = deal.isError ? deal.error : null;
  useEffect(() => {
    if (!failed) return;
    toast.error(errorMessage(failed));
    onClose();
  }, [failed, onClose]);
  if (!deal.data) return null;
  const Dialog = DIALOGS[kind];
  return <Dialog open={open} card={toCard(deal.data, clientName)} onClose={onClose} />;
}

/**
 * Chat sarlavhasidagi murojaat amallari (manba 2.1): «Sotildi», «Olmadi», «Spam». Faqat ochiq
 * murojaat uchun chiziladi (chaqiruvchi hal qiladi). Ruxsatni server tekshiradi (doskadagidek).
 */
export function DealQuickActions({ dealId, clientName }: { dealId: string; clientName: string }) {
  const { t } = useTranslation('deals');
  const [liveKind, setKind] = useState<DealActionKind | null>(null);
  const { value: kind, open } = usePresenceValue(liveKind);
  return (
    <>
      {/* Matnli tugma: chat sarlavhasidagi ikonka-menyu kengligi (28px) unga tegmasin. */}
      <span className="deal-quick-actions">
        <Menu
          trigger={t('actions.menu')}
          label={t('actions.menuFor', { name: clientName })}
          items={[
            {
              key: 'win',
              label: t('actions.win'),
              icon: <CheckIcon />,
              onSelect: () => setKind('win'),
            },
            {
              key: 'lose',
              label: t('actions.lose'),
              icon: <XIcon />,
              tone: 'danger',
              onSelect: () => setKind('lose'),
            },
            {
              key: 'spam',
              label: t('actions.spam'),
              icon: <ShieldIcon />,
              onSelect: () => setKind('spam'),
            },
          ]}
        />
      </span>
      {kind && (
        <DealActionDialog
          open={open}
          kind={kind}
          dealId={dealId}
          clientName={clientName}
          onClose={() => setKind(null)}
        />
      )}
    </>
  );
}

/** Vazifa kartochkasidagi «❌ Sotilmadi» (3.6.7 `actions: ['MARK_LOST']`): yo'qotish oynasi. */
export function MarkLostButton({ dealId, clientName }: { dealId: string; clientName: string }) {
  const { t } = useTranslation('deals');
  const [open, setOpen] = useState(false);
  const { mounted } = usePresence(open);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        {t('actions.markLost')}
      </Button>
      {mounted && (
        <DealActionDialog
          open={open}
          kind="lose"
          dealId={dealId}
          clientName={clientName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
