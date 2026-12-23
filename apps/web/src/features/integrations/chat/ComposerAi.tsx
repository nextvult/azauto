import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { Button, Dialog, toast } from '@/ui';
import { aiExtract, aiSuggest, aiSummarize } from './api';
import '../integrations.css';

export type ComposerAiProps = {
  clientId: string;
  /** Tanlangan kanal (`compose.targets[].key`) — taklif shu kanalga moslanadi (manba 03-5.1). */
  targetKey: string | null;
  /** Maydondagi matn — «istak/ishora» sifatida (✨). */
  text: string;
  onText: (text: string) => void;
};

/**
 * Yozish maydoni pastidagi AI tugmalari ✨ 📝 🔎 (manba 03-1.9, 03-5.1; tz/04 2.15.1, tz/11 9.12.6).
 * Faqat `compose.ai.available` bo'lsa ulanadi (chaqiruvchi tekshiradi) va `ai.use` ruxsati bilan.
 * AI hech narsani o'zi yubormaydi: taklif maydonga qo'yiladi, xulosa oynada, ma'lumot kartaga.
 */
export function ComposerAi(p: ComposerAiProps) {
  const { t } = useTranslation('integrations');
  const allowed = usePermission('ai.use');
  const [summary, setSummary] = useState<{ text: string; pending: number } | null>(null);
  const silent = { meta: { silent: true } } as const;
  const onError = (e: unknown) => toast.error(errorMessage(e));

  const suggest = useMutation({
    ...silent,
    mutationFn: () =>
      aiSuggest(p.clientId, {
        ...(p.text.trim() ? { hint: p.text.trim() } : {}),
        ...(p.targetKey ? { targetKey: p.targetKey } : {}),
      }),
    onSuccess: (r) => p.onText(r.text),
    onError,
  });
  const summarize = useMutation({
    ...silent,
    mutationFn: () => aiSummarize(p.clientId),
    onSuccess: (r) => setSummary({ text: r.text, pending: r.pendingTranscriptions ?? 0 }),
    onError,
  });
  const extract = useMutation({
    ...silent,
    mutationFn: () => aiExtract(p.clientId),
    onSuccess: (r) => {
      const parts = Object.entries(r.applied).map(([k, v]) => {
        const label = t(`chatAi.field.${k}`, { defaultValue: k });
        return typeof v === 'string' ? `${label}: ${v}` : label;
      });
      toast.success(
        parts.length
          ? t('chatAi.extracted', { fields: parts.join(', ') })
          : t('chatAi.nothingExtracted'),
      );
    },
    onError,
  });

  if (!allowed) return null;
  const busy = suggest.isPending || summarize.isPending || extract.isPending;
  const btn = (key: 'suggest' | 'summarize' | 'extract', icon: string, run: () => void) => (
    <Button
      variant="ghost"
      size="sm"
      data-icon-only
      className="int-ai-btn"
      aria-label={t(`chatAi.${key}`)}
      title={t(`chatAi.${key}`)}
      disabled={busy}
      loading={
        (key === 'suggest' && suggest.isPending) ||
        (key === 'summarize' && summarize.isPending) ||
        (key === 'extract' && extract.isPending)
      }
      onClick={run}
    >
      <span aria-hidden="true">{icon}</span>
    </Button>
  );

  return (
    <>
      <span role="group" aria-label={t('chatAi.group')} className="int-ai-tools">
        {btn('suggest', '✨', () => suggest.mutate())}
        {btn('summarize', '📝', () => summarize.mutate())}
        {btn('extract', '🔎', () => extract.mutate())}
      </span>
      <Dialog
        open={!!summary}
        onClose={() => setSummary(null)}
        title={t('chatAi.summaryTitle')}
        size="sm"
        footer={<Button onClick={() => setSummary(null)}>{t('action.close')}</Button>}
      >
        <p className="int-pre">{summary?.text}</p>
        {!!summary?.pending && (
          <p className="int-muted">{t('chatAi.pending', { count: summary.pending })}</p>
        )}
      </Dialog>
    </>
  );
}
