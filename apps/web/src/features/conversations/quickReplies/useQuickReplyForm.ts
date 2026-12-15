import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, type Path } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import type { QuickReply } from '../types';
import { useCreateQuickReply, useUpdateQuickReply } from './queries';
import {
  createBody,
  formFrom,
  patchBody,
  quickReplyForm,
  type QuickReplyFormInput,
  type QuickReplyFormValues,
} from './schemas';
import { variableToken } from './variables';

export type QuickReplyFormResult = 'created' | 'updated';
type TextField = 'textUz' | 'textRu';

/** Server biznes xatosi → forma maydoni (2.22). */
const FIELD_BY_CODE: Partial<Record<string, Path<QuickReplyFormInput>>> = {
  TEMPLATE_COMMAND_TAKEN: 'command',
  TEMPLATE_TEXT_REQUIRED: 'textUz',
};

/**
 * Tayyor javob formasi mantig'i (F.1.2: ko'rinishdan alohida). `reply` — tahrirlanayotgani
 * (`null` — yangi). Tahrirda faqat o'zgargan maydonlar `version` bilan yuboriladi (A.5.4).
 */
export function useQuickReplyForm(o: {
  reply: QuickReply | null;
  onDone: (r: QuickReplyFormResult) => void;
}) {
  const { reply, onDone } = o;
  const { t } = useTranslation('conversations');
  const create = useCreateQuickReply();
  const update = useUpdateQuickReply();
  const form = useForm<QuickReplyFormInput, unknown, QuickReplyFormValues>({
    resolver: zodResolver(quickReplyForm),
    defaultValues: formFrom(reply),
  });
  const { setError, setValue, getValues, formState } = form;

  // O'zgaruvchi oxirgi fokus olgan matn maydoniga qo'yiladi.
  const [textField, setTextField] = useState<TextField>('textUz');
  function applyServerError(e: unknown) {
    if (mapFieldErrors(e, setError)) return;
    const field = isApiError(e) ? FIELD_BY_CODE[e.code] : undefined;
    if (field) {
      setError(field, { type: 'server', message: errorMessage(e) }, { shouldFocus: true });
      return;
    }
    setError('root.server', { type: 'server', message: errorMessage(e) });
  }

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      if (!reply) {
        await create.mutateAsync(createBody(v));
        onDone('created');
        return;
      }
      const patch = patchBody(reply, v);
      if (patch) await update.mutateAsync({ id: reply.id, patch });
      onDone('updated');
    } catch (e) {
      applyServerError(e);
    }
  });

  /** Tarjima qilingan maydon xatosi: server matni o'zi, mijoz tekshiruvi — maydon qoidasi. */
  function fieldError(name: Exclude<Path<QuickReplyFormInput>, `channels${string}`>) {
    const err = formState.errors[name];
    if (!err) return undefined;
    if (err.type === 'server' && err.message) return err.message;
    if (name === 'textUz' || name === 'textRu') {
      const bothEmpty = getValues('textUz').trim() === '' && getValues('textRu').trim() === '';
      if (bothEmpty) return t('quickReplies.form.textRequired');
    }
    return t(`quickReplies.form.validation.${name}`);
  }

  function insertVariable(name: string) {
    const current = getValues(textField);
    setValue(textField, `${current}${variableToken(name)}`, {
      shouldDirty: true,
      shouldValidate: formState.isSubmitted,
    });
  }

  return {
    form,
    onSubmit,
    submitting: formState.isSubmitting,
    rootError: formState.errors.root?.server?.message,
    fieldError,
    insertVariable,
    setTextField,
  };
}
