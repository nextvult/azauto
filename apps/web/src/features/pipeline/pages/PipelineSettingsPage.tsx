import type { Segment, StageRole } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePipelineStagesQuery, type PipelineStage } from '@/app/bootQueries';
import {
  Banner,
  Button,
  Dialog,
  ErrorState,
  Field,
  Input,
  Select,
  Spinner,
  toast,
  VisuallyHidden,
} from '@/ui';
import { SegmentTabs } from '../components/SegmentTabs';
import { useSaveStages } from '../queries';
import {
  fromStages,
  isDirty,
  MAX_STAGES,
  moveRow,
  newRow,
  STAGE_NAME_MAX,
  STAGE_ROLE_OPTIONS,
  toBody,
  updateRow,
  usedRoles,
  validateRows,
  type StageRow,
} from '../stageDraft';
import { useSettingsSegment } from '../useSettingsSegment';
import '../pipeline.css';

type SaveFailure =
  | { kind: 'notEmpty'; stage: PipelineStage | null; count: number | null }
  | { kind: 'other'; message: string };

function detailsOf(e: unknown): Record<string, unknown> {
  return isApiError(e) && e.details && typeof e.details === 'object'
    ? (e.details as Record<string, unknown>)
    : {};
}

/** F.8.1 `/settings/pipeline` — Voronka bosqichlari (`settings.manage`), manba 4.1. */
export default function PipelineSettingsPage() {
  const { t } = useTranslation('pipeline');
  const { segment, canSwitch, setSegment } = useSettingsSegment();
  const query = usePipelineStagesQuery(segment);
  const save = useSaveStages(segment);

  const [draft, setDraft] = useState<StageRow[] | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  const [pendingSegment, setPendingSegment] = useState<Segment | null>(null);

  const stages = query.data;
  const rows = draft ?? (stages ? fromStages(stages) : []);
  const dirty = draft !== null && stages !== undefined && isDirty(draft, stages);
  const errors = validateRows(rows);

  const edit = (fn: (rows: StageRow[]) => StageRow[]) => {
    if (!stages) return;
    setFailure(null);
    setDraft((prev) => fn(prev ?? fromStages(stages)));
  };
  const discard = () => {
    setDraft(null);
    setShowErrors(false);
    setFailure(null);
  };

  const switchSegment = (next: Segment) => {
    if (next === segment) return;
    if (dirty) setPendingSegment(next);
    else {
      discard();
      setSegment(next);
    }
  };

  const submit = () => {
    if (!dirty) return;
    if (errors.size > 0) {
      setShowErrors(true);
      return;
    }
    setFailure(null);
    save.mutate(toBody(rows), {
      onSuccess: () => {
        discard();
        toast.success(t('saved'));
      },
      onError: (e) => {
        if (isApiError(e) && e.code === 'STAGE_NOT_EMPTY') {
          const d = detailsOf(e);
          const id = typeof d.stageId === 'string' ? d.stageId : null;
          setFailure({
            kind: 'notEmpty',
            stage: stages?.find((s) => s.id === id) ?? null,
            count: typeof d.count === 'number' ? d.count : null,
          });
        } else if (isApiError(e) && e.code === 'VALIDATION_ERROR' && hasDuplicateRole(e)) {
          setFailure({ kind: 'other', message: t('errors.duplicateRole') });
        } else {
          setFailure({ kind: 'other', message: errorMessage(e) });
        }
      },
    });
  };

  const blockedId = failure?.kind === 'notEmpty' ? failure.stage?.id : undefined;

  return (
    <section className="pipeline-page" aria-labelledby="pipeline-title">
      <h2 id="pipeline-title">{t('title')}</h2>
      <p>{t('description')}</p>

      {canSwitch && <SegmentTabs value={segment} onChange={switchSegment} />}

      {query.isPending ? (
        <Spinner label={t('loading')} />
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          {failure && (
            <Banner tone="danger" role="alert">
              {failure.kind === 'notEmpty'
                ? t('errors.notEmpty', {
                    name: failure.stage?.nameUz ?? t('errors.unknownStage'),
                    count: failure.count ?? 0,
                  })
                : failure.message}
            </Banner>
          )}

          <ol className="pipeline-stages" aria-label={t('list.label')}>
            {rows.map((row, i) => {
              const rowErrors = showErrors ? errors.get(row.key) : undefined;
              const n = i + 1;
              const taken = usedRoles(rows, row.key);
              const nameError = rowErrors?.nameUz
                ? t(
                    rowErrors.nameUz === 'required'
                      ? 'validation.nameRequired'
                      : 'validation.nameTooLong',
                    {
                      max: STAGE_NAME_MAX,
                    },
                  )
                : undefined;
              const ruError = rowErrors?.nameRu
                ? t('validation.nameTooLong', { max: STAGE_NAME_MAX })
                : undefined;
              return (
                <li key={row.key} className="pipeline-stage" data-blocked={row.id === blockedId}>
                  <span className="pipeline-stage__index" aria-hidden>
                    {n}
                  </span>
                  <Field
                    label={
                      <>
                        {t('row.color')}
                        <VisuallyHidden> {n}</VisuallyHidden>
                      </>
                    }
                  >
                    <Input
                      type="color"
                      className="pipeline-stage__color"
                      value={row.color}
                      onChange={(e) =>
                        edit((r) => updateRow(r, row.key, { color: e.target.value }))
                      }
                    />
                  </Field>
                  <Field
                    required
                    error={nameError}
                    label={
                      <>
                        {t('row.nameUz')}
                        <VisuallyHidden> {n}</VisuallyHidden>
                      </>
                    }
                  >
                    <Input
                      value={row.nameUz}
                      maxLength={STAGE_NAME_MAX}
                      onChange={(e) =>
                        edit((r) => updateRow(r, row.key, { nameUz: e.target.value }))
                      }
                    />
                  </Field>
                  <Field
                    error={ruError}
                    hint={t('row.nameRuHint')}
                    label={
                      <>
                        {t('row.nameRu')}
                        <VisuallyHidden> {n}</VisuallyHidden>
                      </>
                    }
                  >
                    <Input
                      value={row.nameRu}
                      maxLength={STAGE_NAME_MAX}
                      onChange={(e) =>
                        edit((r) => updateRow(r, row.key, { nameRu: e.target.value }))
                      }
                    />
                  </Field>
                  <Field
                    label={
                      <>
                        {t('row.role')}
                        <VisuallyHidden> {n}</VisuallyHidden>
                      </>
                    }
                  >
                    <Select
                      value={row.role ?? ''}
                      placeholder={t('role.none')}
                      options={STAGE_ROLE_OPTIONS.map((role) => ({
                        value: role,
                        label: t(`role.${role}`),
                        disabled: taken.has(role),
                      }))}
                      onChange={(e) =>
                        edit((r) =>
                          updateRow(r, row.key, {
                            role: (e.target.value || null) as StageRole | null,
                          }),
                        )
                      }
                    />
                  </Field>
                  <div className="pipeline-stage__actions">
                    <Button
                      variant="ghost"
                      disabled={i === 0}
                      aria-label={t('row.moveUp', { n })}
                      onClick={() => edit((r) => moveRow(r, i, -1))}
                    >
                      ↑
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={i === rows.length - 1}
                      aria-label={t('row.moveDown', { n })}
                      onClick={() => edit((r) => moveRow(r, i, 1))}
                    >
                      ↓
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={rows.length <= 1}
                      aria-label={t('row.remove', { n })}
                      onClick={() => edit((r) => r.filter((x) => x.key !== row.key))}
                    >
                      ✕
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
          {rows.length <= 1 && <p>{t('list.minOne')}</p>}

          <div className="pipeline-actions">
            <Button
              disabled={rows.length >= MAX_STAGES}
              onClick={() => edit((r) => [...r, newRow(t('row.newName'))])}
            >
              {t('actions.add')}
            </Button>
            <Button variant="primary" loading={save.isPending} disabled={!dirty} onClick={submit}>
              {t('actions.save')}
            </Button>
            <Button disabled={!dirty || save.isPending} onClick={discard}>
              {t('actions.cancel')}
            </Button>
          </div>

          <h3>{t('system.title')}</h3>
          <ul className="pipeline-system">
            <li>
              <strong>{t('system.won')}</strong>: {t('system.wonHint')}
            </li>
            <li>
              <strong>{t('system.lost')}</strong>: {t('system.lostHint')}
            </li>
          </ul>
        </>
      )}

      <Dialog
        open={pendingSegment !== null}
        onClose={() => setPendingSegment(null)}
        title={t('unsaved.title')}
        footer={
          <>
            <Button onClick={() => setPendingSegment(null)}>{t('unsaved.stay')}</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (pendingSegment) {
                  discard();
                  setSegment(pendingSegment);
                }
                setPendingSegment(null);
              }}
            >
              {t('unsaved.discard')}
            </Button>
          </>
        }
      >
        <p>{t('unsaved.body')}</p>
      </Dialog>
    </section>
  );
}

function hasDuplicateRole(e: unknown): boolean {
  const fields = detailsOf(e).fields;
  if (!fields || typeof fields !== 'object') return false;
  const stages = (fields as Record<string, unknown>).stages;
  return Array.isArray(stages) && stages.includes('DUPLICATE_ROLE');
}
