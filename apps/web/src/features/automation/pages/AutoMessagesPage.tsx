import type { AutoMessageRuleView, AutoMessageTarget } from '@azauto/shared';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { useLocale } from '@/app/preferences';
import { usePermission } from '@/auth/usePermission';
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Reveal,
  SkeletonGroup,
  SkeletonSection,
  Tabs,
  Textarea,
  toast,
} from '@/ui';
import { SegmentTabs, usePageSegment } from '../components/SegmentTabs';
import { fieldErrorsOf } from '../fieldErrors';
import { SettingsSlot } from '../components/SettingsSlot';
import { useAutoMessages, useSaveAutoMessage, useUploadAttachment } from '../queries';
import '../automation.css';

/** 6.6.14: ilova fayli 2 MB gacha. */
export const ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024;

type Draft = {
  enabled: boolean;
  delayHours: string;
  maxPerDeal: string;
  sendFrom: string;
  sendTo: string;
  textUz: string;
  textRu: string;
  attachment: { id: string; name: string } | null;
};

const DEFAULT_DRAFT: Draft = {
  enabled: false,
  delayHours: '12',
  maxPerDeal: '1',
  sendFrom: '09:00',
  sendTo: '19:00',
  textUz: '',
  textRu: '',
  attachment: null,
};

function toDraft(r: AutoMessageRuleView | null): Draft {
  if (!r) return DEFAULT_DRAFT;
  return {
    enabled: r.enabled,
    delayHours: String(r.delayHours),
    maxPerDeal: String(r.maxPerDeal),
    sendFrom: r.sendFrom,
    sendTo: r.sendTo,
    textUz: r.textUz,
    textRu: r.textRu,
    attachment: r.attachment ? { id: r.attachment.id, name: r.attachment.name } : null,
  };
}

const targetId = (t: AutoMessageTarget) => (t.type === 'STAGE' ? t.stageId : t.dealStatus);

/**
 * F.8.2 `/settings/auto-messages` — Avtoxabarlar (manba 01 4.3, tz/08 6.6.14; `automation.manage`).
 * Tepada bosqich tugmalari (voronka + «Sotildi» + «Sotilmadi»), tanlangan bosqich formasi va
 * «Shu bosqichni saqlash». Dona | Optom — sahifaning o'z segmenti.
 */
export default function AutoMessagesPage() {
  const { t } = useTranslation('automation');
  const { locale } = useLocale();
  const { segment, canSwitch, setSegment } = usePageSegment();
  const query = useAutoMessages(segment);
  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const [selected, setSelected] = useState<string | null>(null);
  const current = items.find((i) => targetId(i.target) === selected) ?? items[0] ?? null;

  const targetName = (tg: AutoMessageTarget) =>
    tg.type === 'STATUS'
      ? t(tg.dealStatus === 'WON' ? 'form.won' : 'form.lost')
      : locale === 'ru' && tg.nameRu
        ? tg.nameRu
        : tg.nameUz;

  return (
    <section className="automation-page settings-stack" aria-label={t('autoMessages.title')}>
      {canSwitch && (
        <SettingsSlot name="headerActions">
          <SegmentTabs
            value={segment}
            onChange={(s) => {
              setSegment(s);
              setSelected(null);
            }}
          />
        </SettingsSlot>
      )}
      {query.isPending ? (
        <SkeletonGroup label={t('autoMessages.title')} gap={16}>
          <SkeletonSection className="settings-card" body={420} />
        </SkeletonGroup>
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : !current ? (
        <EmptyState title={t('empty')} />
      ) : (
        <Reveal className="settings-stack">
          <div className="settings-card">
            <Tabs
              variant="pills"
              label={t('form.targets')}
              value={targetId(current.target)}
              onChange={setSelected}
              items={items.map((i) => ({
                value: targetId(i.target),
                label: targetName(i.target),
                badge: i.rule?.enabled ? '●' : undefined,
              }))}
            />
          </div>
          <AutoMessageForm
            key={`${segment}:${targetId(current.target)}:${current.rule?.version ?? 'new'}`}
            segment={segment}
            target={current.target}
            title={targetName(current.target)}
            rule={current.rule}
          />
        </Reveal>
      )}
    </section>
  );
}

function AutoMessageForm({
  segment,
  target,
  title,
  rule,
}: {
  segment: 'RETAIL' | 'WHOLESALE';
  target: AutoMessageTarget;
  title: string;
  rule: AutoMessageRuleView | null;
}) {
  const { t } = useTranslation('automation');
  const canManage = usePermission('automation.manage');
  const [draft, setDraft] = useState<Draft>(() => toDraft(rule));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSaveAutoMessage(segment);
  const upload = useUploadAttachment();
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setErrors((e) => ({ ...e, attachment: t('form.fileTooLarge') }));
      return;
    }
    setErrors(({ attachment: _drop, ...rest }) => rest);
    upload.mutate(file, {
      onSuccess: (f) => set({ attachment: { id: f.id, name: f.name } }),
      onError: (e) => setErrors((x) => ({ ...x, attachment: errorMessage(e) })),
    });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (draft.sendFrom === draft.sendTo) {
      setErrors({ sendTo: t('form.rangeInvalid') });
      return;
    }
    setErrors({});
    const fields = {
      enabled: draft.enabled,
      delayHours: Number(draft.delayHours),
      maxPerDeal: Number(draft.maxPerDeal),
      sendFrom: draft.sendFrom,
      sendTo: draft.sendTo,
      textUz: draft.textUz,
      textRu: draft.textRu,
      attachmentFileId: draft.attachment?.id ?? null,
    };
    const ref =
      target.type === 'STAGE' ? { stageId: target.stageId } : { dealStatus: target.dealStatus };
    save.mutate(
      rule
        ? { kind: 'update', id: rule.id, body: { ...fields, version: rule.version } }
        : { kind: 'create', body: { ...ref, ...fields } },
      {
        onSuccess: () => toast.success(t('form.saved')),
        onError: (err) => {
          const fieldErrors = fieldErrorsOf(err);
          if (fieldErrors) setErrors(fieldErrors);
          else toast.error(errorMessage(err));
        },
      },
    );
  };

  const disabled = !canManage || save.isPending;
  return (
    <form
      className="settings-card automation-form"
      aria-label={title}
      onSubmit={onSubmit}
      noValidate
    >
      <Checkbox
        appearance="switch"
        label={t('form.enabled')}
        checked={draft.enabled}
        disabled={disabled}
        onChange={(e) => set({ enabled: e.target.checked })}
      />
      <div className="automation-grid">
        <Field label={t('form.delayHours')} error={errors.delayHours}>
          <Input
            type="number"
            min={0}
            max={720}
            value={draft.delayHours}
            disabled={disabled}
            onChange={(e) => set({ delayHours: e.target.value })}
          />
        </Field>
        <Field label={t('form.maxPerDeal')} error={errors.maxPerDeal}>
          <Input
            type="number"
            min={1}
            max={100}
            value={draft.maxPerDeal}
            disabled={disabled}
            onChange={(e) => set({ maxPerDeal: e.target.value })}
          />
        </Field>
        <Field label={t('form.sendFrom')} error={errors.sendFrom}>
          <Input
            type="time"
            value={draft.sendFrom}
            disabled={disabled}
            onChange={(e) => set({ sendFrom: e.target.value })}
          />
        </Field>
        <Field label={t('form.sendTo')} error={errors.sendTo}>
          <Input
            type="time"
            value={draft.sendTo}
            disabled={disabled}
            onChange={(e) => set({ sendTo: e.target.value })}
          />
        </Field>
      </div>
      <Field label={t('form.textRu')} error={errors.textRu}>
        <Textarea
          rows={4}
          maxLength={4096}
          value={draft.textRu}
          disabled={disabled}
          onChange={(e) => set({ textRu: e.target.value })}
        />
      </Field>
      <Field label={t('form.textUz')} error={errors.textUz}>
        <Textarea
          rows={4}
          maxLength={4096}
          value={draft.textUz}
          disabled={disabled}
          onChange={(e) => set({ textUz: e.target.value })}
        />
      </Field>
      <Field label={t('form.attachment')} error={errors.attachment ?? errors.attachmentFileId}>
        {draft.attachment ? (
          <div className="automation-file">
            <span>{draft.attachment.name}</span>
            {canManage && (
              <Button type="button" variant="ghost" onClick={() => set({ attachment: null })}>
                {t('form.removeAttachment')}
              </Button>
            )}
          </div>
        ) : (
          <input
            ref={fileRef}
            type="file"
            disabled={disabled || upload.isPending}
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        )}
      </Field>
      {canManage && (
        <div className="automation-actions">
          <Button type="submit" variant="primary" loading={save.isPending || upload.isPending}>
            {t('form.save')}
          </Button>
        </div>
      )}
    </form>
  );
}
