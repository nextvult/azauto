import { settingDefault, type SettingKey } from '@azauto/shared';
import { type FormEvent, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { isSameValue } from '@/lib/conflict';
import { useUnsavedChangesGuard } from '@/lib/useUnsavedChangesGuard';
import { Banner, Button, Dialog, ErrorState } from '@/ui';
import type { SettingCodec } from '../form';
import { SettingsIcon } from '../icons';
import { SettingsPageSkeleton } from './SettingsSkeletons';
import { useSettingsQuery } from '../queries';
import type { SettingItem } from '../schemas';
import { useSettingsForm, type SettingsFormApi } from '../useSettingsForm';

type Props = {
  codecs: readonly SettingCodec[];
  children: (api: SettingsFormApi) => ReactNode;
};

/**
 * Sozlama bo'limi sahifasining umumiy qobig'i: `GET /settings` yuklanishi/xatosi, forma,
 * «Faqat ko'rish» rejimi va «Saqlash» tugmasi (F.11.1: sozlamalarda avtosaqlash yo'q).
 */
export function SettingsForm({ codecs, children }: Props) {
  const query = useSettingsQuery();

  if (query.isPending) return <SettingsPageSkeleton />;
  if (query.isError) {
    return (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={query.error.requestId}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return (
    <LoadedForm codecs={codecs} items={query.data.items}>
      {children}
    </LoadedForm>
  );
}

function LoadedForm({
  codecs,
  items,
  children,
}: Props & { items: Parameters<typeof useSettingsForm>[1] }) {
  const { t } = useTranslation('settings');
  const api = useSettingsForm(codecs, items);
  const { form, canManage, onSubmit, saving } = api;
  const rootError = form.formState.errors.root?.server?.message;
  useUnsavedChangesGuard(canManage && form.formState.isDirty && !saving, t('unsavedLeave'));
  const formRef = useRef<HTMLFormElement>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    await onSubmit(e);
    // RHF faqat ref'li maydonga fokus beradi; ro'yxat/obyekt darajasidagi xato (`DUPLICATE`,
    // `START_BEFORE_END`) yoki server banneri ko'rinmay qolmasin — birinchi xatoga o'tkaziladi.
    requestAnimationFrame(() => focusFirstError(formRef.current));
  };

  return (
    <form
      ref={formRef}
      // Skeletdan keyin yumshoq paydo bo'lish (faqat mount'da; saqlash/refetch'da takrorlanmaydi).
      className="settings-stack ui-reveal"
      noValidate
      onSubmit={(e) => void submit(e)}
      aria-busy={saving || undefined}
    >
      {!canManage && (
        <Banner tone="info" role="status">
          {t('readOnly')}
        </Banner>
      )}
      {rootError && (
        <Banner tone="danger" role="alert">
          {rootError}
        </Banner>
      )}
      <fieldset disabled={!canManage} className="settings-form__fields">
        {children(api)}
      </fieldset>
      {canManage && (
        // Maket «Saqlash paneli»: har bo'limda bir joyda — pastda, yopishqoq, o'ngda «Saqlash».
        <div className="settings-savebar">
          <span className="settings-savebar__text">
            {form.formState.isDirty && (
              <>
                <SettingsIcon name="history" />
                {t('unsaved')}
              </>
            )}
          </span>
          <Button
            disabled={!form.formState.isDirty || saving}
            onClick={() => form.reset(undefined, { keepDirtyValues: false })}
          >
            {t('common:cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={saving}
            disabled={!form.formState.isDirty}
          >
            {t('common:save')}
          </Button>
        </div>
      )}
    </form>
  );
}

function focusFirstError(root: HTMLElement | null): void {
  if (!root) return;
  const active = document.activeElement;
  if (active instanceof HTMLElement && active.getAttribute('aria-invalid') === 'true') return;
  const first = root.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
  if (!first) return;
  if (!first.matches('input, select, textarea, button') && !first.hasAttribute('tabindex')) {
    first.tabIndex = -1;
  }
  first.scrollIntoView?.({ block: 'center' });
  first.focus({ preventScroll: true });
}

/**
 * Kalit standart qiymatda: bazada qator yo'q YOKI saqlangan qiymat standart bilan bir xil (E-10:
 * bunda «standartga qaytarish» hech narsani ko'rinadigan darajada o'zgartirmaydi).
 */
function isAtDefault(item: SettingItem): boolean {
  if (item.isDefault) return true;
  const segment = item.scope === 'GLOBAL' ? undefined : item.scope;
  return isSameValue(item.value, settingDefault(item.key as SettingKey, segment));
}

/** «Standartga qaytarish» (`DELETE /settings/:key`), tasdiq oynasi bilan. Faqat o'zgartirilgan kalitda. */
export function ResetToDefault({
  api,
  settingKey,
  name,
}: {
  api: SettingsFormApi;
  settingKey: SettingKey;
  /** Sozlama nomi (tarjima qilingan) — tugma va oyna matnida. */
  name: string;
}) {
  const { t } = useTranslation('settings');
  const [open, setOpen] = useState(false);
  const item = api.item(settingKey);
  if (!api.canManage || !item || isAtDefault(item)) return null;
  const busy = api.resettingKey === settingKey;
  return (
    <>
      <Button
        variant="ghost"
        data-size="sm"
        className="settings-reset"
        onClick={() => setOpen(true)}
        loading={busy}
        aria-label={t('reset.buttonFor', { name })}
      >
        <SettingsIcon name="history" />
        {t('reset.button')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('reset.title')}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>{t('common:cancel')}</Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                setOpen(false);
                void api.resetToDefault(settingKey);
              }}
            >
              {t('reset.confirm')}
            </Button>
          </>
        }
      >
        <p>{t('reset.text', { name })}</p>
      </Dialog>
    </>
  );
}
