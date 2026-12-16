import { LEAD_SOURCE_KINDS, type Segment } from '@azauto/shared';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { useCustomFieldsQuery, usePipelineStagesQuery } from '@/app/bootQueries';
import { usePermission } from '@/auth/usePermission';
import { Banner, Button, Checkbox, Dialog, Field, Input, Select, Textarea, toast } from '@/ui';
import {
  draftErrorsFromDetails,
  draftFromSource,
  eligibleOwners,
  LIMITS,
  mapTargets,
  newFormDraft,
  toCreateBody,
  toPatchBody,
  validateDraft,
  type DraftErrors,
  type FormDraft,
  type SourceDraft,
} from '../formModel';
import { useCreateLeadSource, useLeadOwners, useUpdateLeadSource } from '../queries';
import type { LeadSource } from '../schemas';
import { stageLabel } from '../stageLabel';
import { FormFieldsEditor } from './FormFieldsEditor';
import { FormPreview } from './FormPreview';

type Props = {
  /** `false` — yopilmoqda (chiqish animatsiyasi); standart `true`. */
  open?: boolean;
  /** Berilmasa — yangi forma («＋ Forma qo'shish»). */
  source?: LeadSource;
  segment: Segment;
  onClose: () => void;
};

/** `TOO_LONG` xatosi uchun chegara (yo'l bo'yicha). */
function maxFor(path: string): number {
  if (path === 'name') return LIMITS.name;
  if (path === 'form.title') return LIMITS.title;
  if (path === 'form.description') return LIMITS.description;
  if (path === 'form.buttonText') return LIMITS.buttonText;
  return LIMITS.label;
}

/**
 * «Forma tahriri» / «Manba sozlamasi» oynasi (manba 4.9): nom, qaysi bosqichga, mas'ul, faollik;
 * `FORM` turida — forma maydonlari konstruktori, forma ko'rinishi va oldindan ko'rish.
 * Saqlash optimistic emas (F.5.5): tugma band, server javobidan keyin yopiladi.
 */
export function LeadSourceEditor({ open = true, source, segment, onClose }: Props) {
  const { t, i18n } = useTranslation('leadSources');
  const formId = useId();
  // Boshlang'ich qoralama alohida saqlanadi: o'zgarish bormi — shu bilan solishtiriladi (E-01).
  const [initialDraft] = useState<SourceDraft>(() =>
    source ? draftFromSource(source) : newFormDraft(),
  );
  const [draft, setDraft] = useState<SourceDraft>(initialDraft);
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const create = useCreateLeadSource();
  const update = useUpdateLeadSource();
  const saving = create.isPending || update.isPending;
  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(initialDraft),
    [draft, initialDraft],
  );
  // E-01: savollar, kalitlar va ko'rinish matnlari bitta xato Esc bilan yo'qolmasin — Dialog avval
  // so'raydi; «Bekor qilish» ham shu yo'ldan (`closeRef`).
  const closeRef = useRef<(() => void) | null>(null);

  const stages = usePipelineStagesQuery(segment);
  const customFields = useCustomFieldsQuery();
  const canReadUsers = usePermission('users.read');
  const canReadBasic = usePermission('users.readBasic');
  const owners = useLeadOwners(canReadUsers || canReadBasic);

  const clientErrors = useMemo(() => (submitted ? validateDraft(draft) : {}), [draft, submitted]);
  const errors: DraftErrors = { ...serverErrors, ...clientErrors };
  const error = (path: string): string | undefined => {
    const code = errors[path];
    return code ? t(`validation.${code}`, { max: maxFor(path) }) : undefined;
  };

  const change = (patch: Partial<SourceDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    // Server xatosi shu maydon o'zgargach eskiradi (F.4.6: qayta yuborishda yana tekshiriladi).
    setServerErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
  };
  const changeForm = (form: FormDraft) => {
    setDraft((d) => ({ ...d, form }));
    setServerErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith('form'))),
    );
  };

  const stageOptions = [
    { value: 'DEFAULT', label: t('target.DEFAULT') },
    { value: 'UNSORTED', label: t('target.UNSORTED') },
    ...(stages.data ?? []).map((s) => ({ value: s.id, label: stageLabel(s, i18n.language) })),
  ];
  if (!stageOptions.some((o) => o.value === draft.targetStage)) {
    stageOptions.push({ value: draft.targetStage, label: t('target.deletedStage') });
  }

  const ownerOptions = [
    { value: '', label: t('target.autoOwner') },
    ...eligibleOwners(owners.data ?? [], segment).map((o) => ({ value: o.id, label: o.name })),
  ];
  if (draft.defaultOwnerId && !ownerOptions.some((o) => o.value === draft.defaultOwnerId)) {
    ownerOptions.push({ value: draft.defaultOwnerId, label: t('target.unknownOwner') });
  }

  const kindOptions = [
    { value: '', label: t('kind.none') },
    ...LEAD_SOURCE_KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) })),
  ];

  const targets = useMemo(
    () =>
      mapTargets(
        customFields.data ?? [],
        source?.segment ?? segment,
        draft.form?.fields.map((f) => f.mapTo) ?? [],
      ),
    [customFields.data, source?.segment, segment, draft.form?.fields],
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setFormError(null);
    setServerErrors({});
    const found = validateDraft(draft);
    if (Object.keys(found).length > 0) {
      setFormError(t('editor.invalid'));
      return;
    }
    const onError = (err: unknown) => {
      if (isApiError(err) && err.code === 'VALIDATION_ERROR') {
        setServerErrors(draftErrorsFromDetails(err.details));
        setFormError(t('editor.invalid'));
      } else if (isApiError(err) && err.code === 'STAGE_INVALID') {
        setServerErrors({ targetStage: 'SERVER' });
        setFormError(errorMessage(err));
      } else if (isApiError(err) && err.code === 'CLIENT_OWNER_INVALID') {
        setServerErrors({ defaultOwnerId: 'SERVER' });
        setFormError(errorMessage(err));
      } else {
        setFormError(errorMessage(err));
      }
    };
    if (source) {
      update.mutate(
        { id: source.id, patch: toPatchBody(draft) },
        {
          onSuccess: (row) => {
            toast.success(t('editor.saved', { name: row.name }));
            onClose();
          },
          onError,
        },
      );
    } else {
      create.mutate(toCreateBody(draft, segment), {
        onSuccess: (row) => {
          toast.success(t('editor.created', { name: row.name }));
          onClose();
        },
        onError,
      });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty && !saving}
      closeRef={closeRef}
      size={draft.form ? 'lg' : 'md'}
      title={source ? t('editor.editTitle', { name: source.name }) : t('editor.createTitle')}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" loading={saving}>
            {t('common:save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="ls-editor" onSubmit={onSubmit} noValidate>
        <div className="ls-editor__main">
          {formError && (
            <Banner tone="danger" role="alert">
              {formError}
            </Banner>
          )}
          <fieldset className="ls-editor__group">
            <legend className="ls-editor__legend">{t('editor.main')}</legend>
            <Field label={t('editor.name')} required error={error('name')}>
              <Input
                value={draft.name}
                maxLength={LIMITS.name}
                onChange={(e) => change({ name: e.target.value })}
              />
            </Field>
            <Field label={t('editor.kind')}>
              <Select
                value={draft.kind}
                options={kindOptions}
                onChange={(e) => change({ kind: e.target.value as SourceDraft['kind'] })}
              />
            </Field>
            <Field label={t('editor.targetStage')} error={error('targetStage')}>
              <Select
                value={draft.targetStage}
                options={stageOptions}
                onChange={(e) => change({ targetStage: e.target.value })}
              />
            </Field>
            <Field label={t('editor.owner')} error={error('defaultOwnerId')}>
              <Select
                value={draft.defaultOwnerId}
                options={ownerOptions}
                onChange={(e) => change({ defaultOwnerId: e.target.value })}
              />
            </Field>
            <Checkbox
              label={t('editor.active')}
              checked={draft.isActive}
              onChange={(e) => change({ isActive: e.target.checked })}
            />
          </fieldset>

          {draft.form && (
            <>
              <fieldset className="ls-editor__group">
                <legend className="ls-editor__legend">{t('editor.fieldsTitle')}</legend>
                <FormFieldsEditor
                  form={draft.form}
                  onChange={changeForm}
                  mapTargets={targets}
                  error={error}
                />
              </fieldset>
              <fieldset className="ls-editor__group">
                <legend className="ls-editor__legend">{t('editor.appearance')}</legend>
                <Field label={t('editor.formTitle')} required error={error('form.title')}>
                  <Input
                    value={draft.form.title}
                    maxLength={LIMITS.title}
                    onChange={(e) =>
                      draft.form && changeForm({ ...draft.form, title: e.target.value })
                    }
                  />
                </Field>
                <Field label={t('editor.description')} error={error('form.description')}>
                  <Textarea
                    value={draft.form.description}
                    maxLength={LIMITS.description}
                    rows={3}
                    onChange={(e) =>
                      draft.form && changeForm({ ...draft.form, description: e.target.value })
                    }
                  />
                </Field>
                <Field label={t('editor.buttonText')} required error={error('form.buttonText')}>
                  <Input
                    value={draft.form.buttonText}
                    maxLength={LIMITS.buttonText}
                    onChange={(e) =>
                      draft.form && changeForm({ ...draft.form, buttonText: e.target.value })
                    }
                  />
                </Field>
              </fieldset>
            </>
          )}
        </div>
        {draft.form && <FormPreview form={draft.form} />}
      </form>
    </Dialog>
  );
}
