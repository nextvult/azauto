import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Checkbox, ErrorState, Spinner, toast } from '@/ui';
import { LEAD_SETTING_KEYS, type LeadSettingKey } from '../api';
import { useLeadSettings, usePatchLeadSetting } from '../queries';

const LABELS: Record<LeadSettingKey, { label: string; hint: string }> = {
  'leads.unsortedEnabled': { label: 'toggles.unsorted', hint: 'toggles.unsortedHint' },
  'leads.duplicateControl': { label: 'toggles.duplicate', hint: 'toggles.duplicateHint' },
};

/**
 * Manba 4.9 «Umumiy tumblerlar»: Saralanmagan va Dublikat nazorati (1.11.4, segmentli kalitlar —
 * joriy segment uchun). Bosilganda darhol saqlanadi (`version` bilan); optimistic emas (F.5.5).
 */
export function LeadToggles({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation('leadSources');
  const settings = useLeadSettings(true);
  const patch = usePatchLeadSetting();

  if (settings.isPending) return <Spinner label={t('common:loading')} />;
  if (settings.isError) {
    return (
      <ErrorState
        message={errorMessage(settings.error)}
        requestId={settings.error.requestId}
        onRetry={() => void settings.refetch()}
      />
    );
  }

  return (
    <section className="ls-toggles" aria-labelledby="ls-toggles-title">
      <h2 id="ls-toggles-title">{t('toggles.title')}</h2>
      {LEAD_SETTING_KEYS.map((key) => {
        const current = settings.data[key];
        const busy = patch.isPending && patch.variables.key === key;
        return (
          <div key={key} className="ls-toggles__item">
            <Checkbox
              label={t(LABELS[key].label)}
              checked={current.value}
              disabled={!canEdit || busy}
              aria-busy={busy || undefined}
              onChange={(e) =>
                patch.mutate(
                  { key, value: e.target.checked, version: current.version },
                  {
                    onSuccess: () => toast.success(t('toggles.saved')),
                    onError: (err) => toast.error(errorMessage(err)),
                  },
                )
              }
            />
            <p className="ls-hint">{t(LABELS[key].hint)}</p>
          </div>
        );
      })}
    </section>
  );
}
