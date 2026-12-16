import { CHANNELS, SEGMENTS } from '@azauto/shared';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Checkbox, Dialog, Field, Input, Select, Textarea } from '@/ui';
import type { QuickReply } from '../types';
import { useQuickReplyForm, type QuickReplyFormResult } from './useQuickReplyForm';
import { QUICK_REPLY_VARIABLES, variableToken } from './variables';

export type QuickReplyFormDialogProps = {
  /** `null` — yangi tayyor javob. */
  reply: QuickReply | null;
  onClose: () => void;
  onDone: (r: QuickReplyFormResult) => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). Standart `true`. */
  open?: boolean;
};

/** Tayyor javob qo'shish/tahrirlash oynasi (2.12). */
export function QuickReplyFormDialog({
  reply,
  onClose,
  onDone,
  open = true,
}: QuickReplyFormDialogProps) {
  const { t } = useTranslation(['conversations', 'common']);
  const f = useQuickReplyForm({ reply, onDone });
  const { register } = f.form;
  // Saqlanmagan o'zgarish bo'lsa Esc/fon/«×»/«Bekor qilish» avval tasdiq so'raydi (ui/Dialog `dirty`).
  const closeRef = useRef<(() => void) | null>(null);
  const formId = reply ? `quick-reply-form-${reply.id}` : 'quick-reply-form-new';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={f.form.formState.isDirty}
      closeRef={closeRef}
      title={
        reply
          ? t('quickReplies.form.editTitle', { command: reply.command })
          : t('quickReplies.form.createTitle')
      }
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" loading={f.submitting}>
            {t('common:save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="quick-reply-form"
        noValidate
        onSubmit={(e) => void f.onSubmit(e)}
      >
        {f.rootError && (
          <Banner tone="danger" role="alert">
            {f.rootError}
          </Banner>
        )}
        <div className="quick-reply-form__row">
          <Field
            label={t('quickReplies.form.command')}
            error={f.fieldError('command')}
            hint={t('quickReplies.form.commandHint')}
            required
          >
            <Input autoComplete="off" {...register('command')} />
          </Field>
          <Field label={t('quickReplies.form.name')} error={f.fieldError('name')} required>
            <Input autoComplete="off" {...register('name')} />
          </Field>
        </div>
        <Field label={t('quickReplies.form.segment')} error={f.fieldError('segment')}>
          <Select
            options={[
              { value: '', label: t('quickReplies.segmentAll') },
              ...SEGMENTS.map((s) => ({ value: s, label: t(`quickReplies.segments.${s}`) })),
            ]}
            {...register('segment')}
          />
        </Field>
        <Field
          label={t('quickReplies.form.textUz')}
          error={f.fieldError('textUz')}
          hint={t('quickReplies.form.textHint')}
        >
          <Textarea rows={4} {...register('textUz')} onFocus={() => f.setTextField('textUz')} />
        </Field>
        <Field label={t('quickReplies.form.textRu')} error={f.fieldError('textRu')}>
          <Textarea rows={4} {...register('textRu')} onFocus={() => f.setTextField('textRu')} />
        </Field>
        <fieldset>
          <legend>{t('quickReplies.form.variables')}</legend>
          <p>{t('quickReplies.form.variablesHint')}</p>
          <ul className="quick-reply-variables">
            {QUICK_REPLY_VARIABLES.map((name) => (
              <li key={name}>
                <Button
                  aria-label={t('quickReplies.form.insertVariable', { name: variableToken(name) })}
                  onClick={() => f.insertVariable(name)}
                >
                  <code>{variableToken(name)}</code>
                </Button>{' '}
                {t(`quickReplies.variables.${name}`)}
              </li>
            ))}
          </ul>
        </fieldset>
        <fieldset>
          <legend>{t('quickReplies.form.channels')}</legend>
          <p>{t('quickReplies.form.channelsHint')}</p>
          {CHANNELS.map((c) => (
            <Checkbox key={c} label={t(`channels.${c}`)} value={c} {...register('channels')} />
          ))}
        </fieldset>
      </form>
    </Dialog>
  );
}
