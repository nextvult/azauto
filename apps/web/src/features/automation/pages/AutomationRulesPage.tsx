import {
  RULE_GROUPS,
  type AutomationPreview,
  type AutomationRuleRow,
  type RuleHealth,
} from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import {
  Badge,
  Button,
  Checkbox,
  Drawer,
  EmptyState,
  ErrorState,
  Reveal,
  SkeletonGroup,
  SkeletonSection,
  Table,
  toast,
} from '@/ui';
import { ParamsEditor } from '../components/ParamsEditor';
import { isRunnable } from '../rules';
import { usePatchRule, usePreviewRule, useRule, useRules, useRunRule } from '../queries';
import { useFmt } from '../useFmt';
import '../automation.css';

const HEALTH_TONE: Record<RuleHealth, 'success' | 'warning' | 'danger' | 'neutral'> = {
  OK: 'success',
  WARN: 'warning',
  ERROR: 'danger',
  INACTIVE: 'neutral',
};

function useWarningText() {
  const { t } = useTranslation('automation');
  return (w: { code: string } & Record<string, unknown>) =>
    t(`warnings.${w.code}`, { ...w, defaultValue: w.code });
}

/**
 * tz/08 6.7: Sozlamalar → «Avtomatika» — qoidalar holati paneli (`automation.read`). Guruhlar
 * bo'yicha qatorlar: holat, yoqish, oxirgi ishga tushish, 24 soatlik hisob. Qator ochilganda —
 * parametrlar, oxirgi o'tishlar va harakatlar, «Hozir ishga tushirish», «Oldindan ko'rish»,
 * «Quruq rejim».
 */
export default function AutomationRulesPage() {
  const { t } = useTranslation('automation');
  const query = useRules();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [lastKey, setLastKey] = useState<string | null>(null);
  const open = (key: string | null) => {
    setOpenKey(key);
    if (key) setLastKey(key);
  };

  return (
    <section className="automation-page settings-stack" aria-label={t('title')}>
      {query.isPending ? (
        <SkeletonGroup label={t('title')} gap={16}>
          <SkeletonSection className="settings-card" body={320} />
          <SkeletonSection className="settings-card" body={240} />
        </SkeletonGroup>
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.items.length === 0 ? (
        <EmptyState title={t('empty')} />
      ) : (
        <Reveal className="settings-stack">
          {query.data.integrationsMode !== 'live' && (
            <p>
              <Badge tone="warning">
                {t(query.data.integrationsMode === 'off' ? 'integrationsOff' : 'sandbox')}
              </Badge>
            </p>
          )}
          {RULE_GROUPS.map((group) => {
            const rows = query.data.items.filter((r) => r.group === group);
            if (rows.length === 0) return null;
            return (
              <section key={group} className="settings-card" aria-labelledby={`auto-g-${group}`}>
                <header className="settings-card__head">
                  <h2 id={`auto-g-${group}`} className="settings-card__title">
                    {t(`groups.${group}`)}
                  </h2>
                </header>
                <ul className="automation-rules">
                  {rows.map((r) => (
                    <RuleRow key={r.key} row={r} onOpen={() => open(r.key)} />
                  ))}
                </ul>
              </section>
            );
          })}
        </Reveal>
      )}
      <RuleDrawer ruleKey={lastKey} open={openKey !== null} onClose={() => open(null)} />
    </section>
  );
}

function RuleRow({ row, onOpen }: { row: AutomationRuleRow; onOpen: () => void }) {
  const { t } = useTranslation('automation');
  const fmt = useFmt();
  const canManage = usePermission('automation.manage');
  const patch = usePatchRule();
  const warningText = useWarningText();
  const name = t(`rules.${row.key}`, { defaultValue: row.key });

  const toggle = (enabled: boolean) =>
    patch.mutate(
      { key: row.key, enabled, version: row.version },
      { onError: (e) => toast.error(errorMessage(e)) },
    );

  return (
    <li className="automation-rule" data-health={row.health}>
      <div className="automation-rule__main">
        <button
          type="button"
          className="automation-rule__name"
          onClick={onOpen}
          aria-label={t('row.open', { name })}
        >
          {name}
        </button>
        <span className="automation-rule__tags">
          <Badge tone={HEALTH_TONE[row.health]}>{t(`health.${row.health}`)}</Badge>
          {row.segments.map((s) => (
            <Badge key={s} variant="outline">
              {t(`segments.${s}`)}
            </Badge>
          ))}
          {row.dryRun && <Badge tone="warning">{t('row.dryRun')}</Badge>}
          {row.blockedBy.map((b) => (
            <Badge key={b} tone="warning">
              {t(`blockedBy.${b}`, { defaultValue: b })}
            </Badge>
          ))}
          {row.warnings.map((w, i) => (
            <Badge key={`${w.code}-${i}`} tone="warning">
              {warningText(w)}
            </Badge>
          ))}
        </span>
      </div>
      <dl className="automation-rule__stats">
        <div>
          <dt>{t('row.lastRun')}</dt>
          <dd>{row.lastRunAt ? fmt.dateTime(row.lastRunAt) : t('row.never')}</dd>
        </div>
        <div>
          <dt>{t('row.done')}</dt>
          <dd>{row.last24h.done}</dd>
        </div>
        <div>
          <dt>{t('row.skipped')}</dt>
          <dd>{row.last24h.skipped}</dd>
        </div>
        <div>
          <dt>{t('row.failed')}</dt>
          <dd>{row.last24h.failed}</dd>
        </div>
      </dl>
      <Checkbox
        appearance="switch"
        aria-label={`${t('row.enabled')}: ${name}`}
        checked={row.enabled}
        disabled={!canManage || !row.canDisable || patch.isPending}
        onChange={(e) => toggle(e.target.checked)}
      />
    </li>
  );
}

function RuleDrawer({
  ruleKey,
  open,
  onClose,
}: {
  ruleKey: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation('automation');
  const query = useRule(open ? ruleKey : null);
  const name = ruleKey ? t(`rules.${ruleKey}`, { defaultValue: ruleKey }) : '';
  return (
    <Drawer open={open} onClose={onClose} title={name} width={720}>
      {query.isPending ? (
        <SkeletonGroup label={name} gap={12}>
          <SkeletonSection body={200} />
        </SkeletonGroup>
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <RuleDetail detail={query.data} />
      )}
    </Drawer>
  );
}

function RuleDetail({ detail }: { detail: NonNullable<ReturnType<typeof useRule>['data']> }) {
  const { t } = useTranslation('automation');
  const fmt = useFmt();
  const segment = useSegment();
  const canManage = usePermission('automation.manage');
  const patch = usePatchRule();
  const run = useRunRule();
  const preview = usePreviewRule();
  const [previewResult, setPreviewResult] = useState<AutomationPreview | null>(null);
  const warningText = useWarningText();
  const reasons = Object.entries(detail.last24h.skipReasons);

  const set = (p: { enabled?: boolean; dryRun?: boolean }) =>
    patch.mutate(
      { key: detail.key, ...p, version: detail.version },
      {
        onSuccess: () => toast.success(t('detail.saved')),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  return (
    <div className="automation-detail">
      <dl className="automation-detail__facts">
        <div>
          <dt>{t('detail.status')}</dt>
          <dd>
            <Badge tone={HEALTH_TONE[detail.health]}>{t(`health.${detail.health}`)}</Badge>{' '}
            {t(`mechanism.${detail.mechanism}`)}
          </dd>
        </div>
        <div>
          <dt>{t('detail.enabledAt')}</dt>
          <dd>{fmt.dateTime(detail.enabledAt)}</dd>
        </div>
        {detail.nextRunAt && (
          <div>
            <dt>{t('detail.nextRunAt')}</dt>
            <dd>{fmt.dateTime(detail.nextRunAt)}</dd>
          </div>
        )}
        <div>
          <dt>{t('detail.lastSuccessAt')}</dt>
          <dd>{fmt.dateTime(detail.lastSuccessAt)}</dd>
        </div>
        <div>
          <dt>{t('detail.lastAffected')}</dt>
          <dd>{detail.lastAffected}</dd>
        </div>
        <div>
          <dt>{t('detail.queue')}</dt>
          <dd>{t('detail.queueValue', detail.queue)}</dd>
        </div>
        {detail.consecutiveFailures > 0 && (
          <div>
            <dt>{t('detail.failures')}</dt>
            <dd>{detail.consecutiveFailures}</dd>
          </div>
        )}
        {detail.suspendedUntil && (
          <div>
            <dt>{t('detail.suspendedUntil')}</dt>
            <dd>{fmt.dateTime(detail.suspendedUntil)}</dd>
          </div>
        )}
        {detail.lastError && (
          <div>
            <dt>{t('detail.lastError')}</dt>
            <dd>
              {detail.lastError} · {fmt.dateTime(detail.lastErrorAt)}
            </dd>
          </div>
        )}
      </dl>
      {(detail.blockedBy.length > 0 || detail.warnings.length > 0) && (
        <ul className="automation-detail__warnings">
          {detail.blockedBy.map((b) => (
            <li key={b}>{t(`blockedBy.${b}`, { defaultValue: b })}</li>
          ))}
          {detail.warnings.map((w, i) => (
            <li key={`${w.code}-${i}`}>{warningText(w)}</li>
          ))}
        </ul>
      )}

      {canManage && (
        <div className="automation-detail__controls">
          <Checkbox
            appearance="switch"
            label={t('row.enabled')}
            checked={detail.enabled}
            disabled={!detail.canDisable || patch.isPending}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          <Checkbox
            appearance="switch"
            label={t('row.dryRun')}
            checked={detail.dryRun}
            disabled={patch.isPending}
            onChange={(e) => set({ dryRun: e.target.checked })}
          />
          {isRunnable(detail) && (
            <Button
              loading={run.isPending}
              onClick={() =>
                run.mutate(detail.key, {
                  onSuccess: () => toast.success(t('detail.runStarted')),
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              {t('detail.runNow')}
            </Button>
          )}
          <Button
            variant="secondary"
            loading={preview.isPending}
            onClick={() =>
              preview.mutate(detail.key, {
                onSuccess: setPreviewResult,
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            {t('detail.preview')}
          </Button>
        </div>
      )}

      {previewResult && (
        <section aria-label={t('detail.preview')} className="automation-detail__block">
          <h3>{t('detail.previewTotal', { total: previewResult.total })}</h3>
          {previewResult.items.length === 0 ? (
            <EmptyState title={t('detail.previewEmpty')} />
          ) : (
            <ul className="automation-preview">
              {previewResult.items.map((p, i) => (
                <li key={`${p.clientId ?? 'x'}-${i}`}>
                  {t(`action.${p.action}`, { defaultValue: p.action })}
                  {p.step != null && ` · ${p.step}`}
                  {p.detail && ` · ${p.detail}`}
                  {p.clientId && (
                    <>
                      {' · '}
                      <Link to={`/clients/${p.clientId}`}>{t('detail.client')}</Link>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {reasons.length > 0 && (
        <section aria-label={t('detail.skipReasons')} className="automation-detail__block">
          <h3>{t('detail.skipReasons')}</h3>
          <ul className="automation-reasons">
            {reasons.map(([code, n]) => (
              <li key={code}>
                {t(`reason.${code}`, { defaultValue: code })}: {n}
              </li>
            ))}
          </ul>
        </section>
      )}

      {Object.keys(detail.params).length > 0 && (
        <section aria-label={t('detail.params')} className="automation-detail__block">
          <h3>{t('detail.params')}</h3>
          <ParamsEditor key={detail.version} params={detail.params} segment={segment} />
        </section>
      )}

      <section aria-label={t('detail.runs')} className="automation-detail__block">
        <h3>{t('detail.runs')}</h3>
        <Table
          rows={detail.runs}
          rowKey={(r) => r.id}
          empty={t('detail.runsEmpty')}
          columns={[
            { key: 'at', header: t('runCols.startedAt'), cell: (r) => fmt.dateTime(r.startedAt) },
            {
              key: 'trigger',
              header: t('runCols.trigger'),
              cell: (r) => t(`trigger.${r.trigger}`),
            },
            {
              key: 'status',
              header: t('runCols.status'),
              cell: (r) => (r.status ? t(`runStatus.${r.status}`) : '—'),
            },
            {
              key: 'counts',
              header: t('runCols.counts'),
              cell: (r) => `${r.scanned} / ${r.affected} / ${r.skipped} / ${r.failed}`,
            },
          ]}
        />
      </section>

      <section aria-label={t('detail.firings')} className="automation-detail__block">
        <h3>{t('detail.firings')}</h3>
        <FiringsTable firings={detail.firings} />
      </section>
    </div>
  );
}

export function FiringsTable({
  firings,
  showRule = false,
}: {
  firings: ReadonlyArray<{
    id: string;
    ruleKey: string;
    status: string;
    action: string | null;
    reason: string | null;
    clientId: string | null;
    firedAt: string;
  }>;
  showRule?: boolean;
}) {
  const { t } = useTranslation('automation');
  const fmt = useFmt();
  return (
    <Table
      rows={firings}
      rowKey={(f) => f.id}
      empty={t('detail.firingsEmpty')}
      columns={[
        { key: 'at', header: t('firingCols.firedAt'), cell: (f) => fmt.dateTime(f.firedAt) },
        ...(showRule
          ? [
              {
                key: 'rule',
                header: t('title'),
                cell: (f: { ruleKey: string }) =>
                  t(`rules.${f.ruleKey}`, { defaultValue: f.ruleKey }),
              },
            ]
          : []),
        {
          key: 'status',
          header: t('firingCols.status'),
          cell: (f) => t(`firingStatus.${f.status}`),
        },
        {
          key: 'action',
          header: t('firingCols.action'),
          cell: (f) => (f.action ? t(`action.${f.action}`, { defaultValue: f.action }) : '—'),
        },
        {
          key: 'reason',
          header: t('firingCols.reason'),
          cell: (f) => (f.reason ? t(`reason.${f.reason}`, { defaultValue: f.reason }) : '—'),
        },
        ...(showRule
          ? []
          : [
              {
                key: 'client',
                header: t('firingCols.client'),
                cell: (f: { clientId: string | null }) =>
                  f.clientId ? (
                    <Link to={`/clients/${f.clientId}`}>{t('detail.client')}</Link>
                  ) : (
                    '—'
                  ),
              },
            ]),
      ]}
    />
  );
}
