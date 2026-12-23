import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Checkbox, ErrorState, SkeletonGroup, SkeletonSection, toast } from '@/ui';
import { LEAD_SETTING_KEYS, type LeadSettingKey } from '../api';
import { LsIcon } from '../icons';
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

  if (settings.isPending) {
    return (
      <SkeletonGroup label={t('common:loading')} gap={16}>
        <SkeletonSection className="settings-card" rows={2} rowHeight={76} />
      </SkeletonGroup>
    );
  }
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
    <section className="ls-toggles settings-card" aria-labelledby="ls-toggles-title">
      <header className="settings-card__head">
        <div className="settings-card__heading">
          <h2 id="ls-toggles-title" className="settings-card__title">
            <LsIcon name="filter" />
            {t('toggles.title')}
          </h2>
          <p className="settings-card__hint">{t('toggles.hint')}</p>
        </div>
      </header>
      {LEAD_SETTING_KEYS.map((key) => {
        const current = settings.data[key];
        const busy = patch.isPending && patch.variables.key === key;
        const id = `ls-toggle-${key.replace('.', '-')}`;
        return (
          <div key={key} className="settings-row ls-toggles__item">
            <div className="settings-row__text">
              <label htmlFor={id} className="settings-row__name">
                {t(LABELS[key].label)}
              </label>
              <p id={`${id}-hint`} className="settings-row__hint">
                {t(LABELS[key].hint)}
              </p>
            </div>
            <div className="settings-row__control">
              <Checkbox
                appearance="switch"
                id={id}
                aria-describedby={`${id}-hint`}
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
            </div>
          </div>
        );
      })}
    </section>
  );
}
