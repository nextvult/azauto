import type { SettingKey } from '@azauto/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Banner, Button, Dialog, ErrorState, Spinner } from '@/ui';
import type { SettingCodec } from '../form';
import { useSettingsQuery } from '../queries';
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
  const { t } = useTranslation('settings');
  const query = useSettingsQuery();

  if (query.isPending) return <Spinner label={t('common:loading')} />;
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

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} aria-busy={saving || undefined}>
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
        <div className="settings-form__actions">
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
  if (!api.canManage || !item || item.isDefault) return null;
  const busy = api.resettingKey === settingKey;
  return (
    <>
      <Button
        variant="ghost"
        onClick={() => setOpen(true)}
        loading={busy}
        aria-label={t('reset.buttonFor', { name })}
      >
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
