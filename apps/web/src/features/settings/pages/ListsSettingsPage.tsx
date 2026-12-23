import { useTranslation } from 'react-i18next';
import { ListEditor } from '../components/ListEditor';
import { SettingsForm } from '../components/SettingsForm';
import { objectListCodec, stringListCodec, type SettingCodec } from '../form';
import type { SettingsFormApi } from '../useSettingsForm';

// F.8.1 `/settings/lists`: kompaniyaga xos ro'yxatlar (F.1.3) — hammasi `GET/PATCH /settings`.
// Cheklovlar (max soni, kod formati, takrorlanmaslik) registr sxemasidan (`@azauto/shared`).
const LISTS_CODECS: readonly SettingCodec[] = [
  objectListCodec('deals.lostReasons', { blankToNull: ['nameRu'] }),
  stringListCodec('clients.regions'),
  objectListCodec('clients.sources'),
  objectListCodec('vehicles.types'),
  objectListCodec('wholesale.priceTypes'),
  stringListCodec('company.ownPhones'),
];

/** Registr sxemalaridagi `max` (shared/settings.ts). */
const MAX = {
  lostReasons: 50,
  regions: 200,
  sources: 100,
  vehicleTypes: 50,
  priceTypes: 50,
  ownPhones: 100,
} as const;

function ListsFields({ api }: { api: SettingsFormApi }) {
  const { t } = useTranslation('settings');
  const code = { name: 'code', label: t('lists.code'), hint: t('lists.codeHint') };
  const name = { name: 'name', label: t('lists.name') };
  const segments = api.item('company.segments')?.value;
  // F.9.4: optom o'chiq bo'lsa optom narx turlari bo'limi ko'rinmaydi (qiymati o'zgarmaydi).
  const wholesaleOn = !Array.isArray(segments) || segments.includes('WHOLESALE');

  return (
    <>
      <ListEditor
        api={api}
        path="deals.lostReasons"
        title={t('lists.lostReasons.title')}
        description={t('lists.lostReasons.description')}
        max={MAX.lostReasons}
        columns={[
          code,
          { name: 'nameUz', label: t('lists.nameUz') },
          { name: 'nameRu', label: t('lists.nameRu') },
          { name: 'requiresComment', label: t('lists.requiresComment'), kind: 'checkbox' },
          { name: 'requiresProduct', label: t('lists.requiresProduct'), kind: 'checkbox' },
        ]}
        newRow={() => ({
          code: '',
          nameUz: '',
          nameRu: '',
          requiresComment: false,
          requiresProduct: false,
        })}
      />
      <ListEditor
        api={api}
        path="clients.regions"
        title={t('lists.regions.title')}
        max={MAX.regions}
        columns={[{ name: 'value', label: t('lists.name') }]}
        newRow={() => ({ value: '' })}
      />
      <ListEditor
        api={api}
        path="clients.sources"
        title={t('lists.sources.title')}
        max={MAX.sources}
        columns={[code, name]}
        newRow={() => ({ code: '', name: '' })}
      />
      <ListEditor
        api={api}
        path="vehicles.types"
        title={t('lists.vehicleTypes.title')}
        description={t('lists.vehicleTypes.description')}
        max={MAX.vehicleTypes}
        columns={[code, name, { name: 'days', label: t('lists.days'), kind: 'number' }]}
        newRow={() => ({ code: '', name: '' })}
      />
      {wholesaleOn && (
        <ListEditor
          api={api}
          path="wholesale.priceTypes"
          title={t('lists.priceTypes.title')}
          max={MAX.priceTypes}
          columns={[
            code,
            name,
            { name: 'currency', label: t('lists.currency'), hint: t('lists.currencyHint') },
          ]}
          newRow={() => ({ code: '', name: '', currency: '' })}
        />
      )}
      <ListEditor
        api={api}
        path="company.ownPhones"
        title={t('lists.ownPhones.title')}
        description={t('lists.ownPhones.description')}
        max={MAX.ownPhones}
        columns={[{ name: 'value', label: t('lists.phone') }]}
        newRow={() => ({ value: '' })}
      />
    </>
  );
}

export default function ListsSettingsPage() {
  return <SettingsForm codecs={LISTS_CODECS}>{(api) => <ListsFields api={api} />}</SettingsForm>;
}
