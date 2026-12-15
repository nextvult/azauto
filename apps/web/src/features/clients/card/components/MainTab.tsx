import type { Segment } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePublicSettingsQuery, type CustomField } from '@/app/bootQueries';
import { Can } from '@/auth/Can';
import { Badge, Button, Checkbox, Field, Input, Select, type SelectOption } from '@/ui';
import type { ClientCard } from '../../types';
import { useCardFormat } from '../format';
import { useFieldError, type ClientFormProps } from '../fieldError';
import { MAX_PHONES } from '../validation';
import { CustomFieldInput } from './CustomFieldInput';
import { DealAmountField } from './DealAmountField';
import { MoveSegmentAction } from './MoveSegmentAction';

type TextKey = 'name' | 'telegramUsername' | `wp.${string}`;

export function TextField({
  form,
  serverErrors,
  field,
  label,
  required,
}: ClientFormProps & { field: TextKey; label: string; required?: boolean }) {
  const error = useFieldError({ form, serverErrors })(field);
  return (
    <Field label={label} error={error} required={required}>
      <Input value={form.value(field)} onChange={(e) => form.set(field, e.target.value)} />
    </Field>
  );
}

/** Ro'yxatda yo'q joriy qiymat ham tanlovda qoladi (manba 6.3: «+ mijozning hozirgi manbasi»). */
function withCurrent(options: SelectOption[], current: string): SelectOption[] {
  return current && !options.some((o) => o.value === current)
    ? [...options, { value: current, label: current }]
    : options;
}

type SelectKey = 'region' | 'sourceCode' | `wp.${string}`;

export function SelectField({
  form,
  serverErrors,
  field,
  label,
  options,
}: ClientFormProps & { field: SelectKey; label: string; options: SelectOption[] }) {
  const { t } = useTranslation('clientCard');
  const error = useFieldError({ form, serverErrors })(field);
  const value = form.value(field);
  return (
    <Field label={label} error={error}>
      <Select
        value={value}
        placeholder={t('field.notSelected')}
        options={withCurrent(options, value)}
        onChange={(e) => form.set(field, e.target.value, { immediate: true })}
      />
    </Field>
  );
}

/** Manba 6.3: birinchi raqam «Telefon», qolganlari «Qo'shimcha»; har biri ✕ bilan o'chiriladi. */
function PhonesEditor({ form, serverErrors }: ClientFormProps) {
  const { t } = useTranslation('clientCard');
  const error = useFieldError({ form, serverErrors })('phones');
  const takenId = serverErrors.phones?.clientId;
  const rows = form.value('phones');
  const list = rows.length ? rows : [''];
  const update = (i: number, v: string) =>
    form.set(
      'phones',
      list.map((p, j) => (j === i ? v : p)),
    );
  const remove = (i: number) =>
    form.set(
      'phones',
      list.filter((_, j) => j !== i),
      { immediate: true },
    );
  return (
    <fieldset className="client-card__phones">
      <legend>{t('field.phones')}</legend>
      {list.map((phone, i) => (
        <div key={i} className="client-card__phone">
          <Field label={i === 0 ? t('field.phone') : t('field.extraPhone', { n: i })}>
            <Input type="tel" value={phone} onChange={(e) => update(i, e.target.value)} />
          </Field>
          {phone && <a href={`tel:${phone}`}>{t('phone.call')}</a>}
          {list.length > 1 && (
            <Button
              variant="ghost"
              aria-label={t('phone.remove', { phone: phone || i + 1 })}
              onClick={() => remove(i)}
            >
              ✕
            </Button>
          )}
        </div>
      ))}
      {list.length < MAX_PHONES && (
        <Button variant="ghost" onClick={() => form.set('phones', [...list, ''], { local: true })}>
          {t('phone.add')}
        </Button>
      )}
      {error && (
        <div className="ui-field-error" role="alert">
          {error}
          {takenId && (
            <>
              {' '}
              <Link to={`/clients/${takenId}`}>{t('phone.openTaken')}</Link>
            </>
          )}
        </div>
      )}
    </fieldset>
  );
}

const MAP_LINKS = 2;
const mapUrl = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

export type MainTabProps = ClientFormProps & {
  card: ClientCard;
  defs: readonly CustomField[];
  onMoved: (to: Segment) => void;
};

/** Manba 6.3 «Asosiy» tab: kontakt, mas'ul, bo'lim, manzil, summa, ro'yxatlar, qo'shimcha maydonlar. */
export function MainTab({ card, defs, form, serverErrors, onMoved }: MainTabProps) {
  const { t } = useTranslation('clientCard');
  const fmt = useCardFormat();
  const { data: settings } = usePublicSettingsQuery();
  const fieldError = useFieldError({ form, serverErrors });
  const props = { form, serverErrors };

  const regions = (settings?.['clients.regions'] ?? []).map((r) => ({ value: r, label: r }));
  const sources = (settings?.['clients.sources'] ?? []).map((s) => ({
    value: s.code,
    label: s.name,
  }));
  const locales: SelectOption[] = [
    { value: 'uz', label: t('locale.uz') },
    { value: 'ru', label: t('locale.ru') },
  ];
  const extraAddresses = card.addresses.length - MAP_LINKS;

  return (
    <div className="client-card__main">
      <section aria-label={t('section.contact')}>
        <TextField {...props} field="name" label={t('field.name')} required />
        <PhonesEditor {...props} />
        <TextField {...props} field="telegramUsername" label={t('field.telegram')} />
        {card.identities.length > 0 && (
          <ul className="client-card__identities" aria-label={t('field.identities')}>
            {card.identities.map((i) => (
              <li key={i.id}>
                <Badge tone="info">{t(`channel.${i.channel}`)}</Badge>{' '}
                {i.username ? `@${i.username}` : (i.displayName ?? '')}
              </li>
            ))}
          </ul>
        )}
      </section>

      <dl className="client-card__facts">
        <dt>{t('field.owner')}</dt>
        <dd>{card.owner?.name ?? t('owner.none')}</dd>
        <dt>{t('field.segment')}</dt>
        <dd>
          <Badge>{t(`segment.${card.segment}`)}</Badge>{' '}
          <MoveSegmentAction card={card} onMoved={onMoved} />
        </dd>
        {card.addresses.length > 0 && (
          <>
            <dt>{t('field.addresses')}</dt>
            <dd>
              {card.addresses.slice(0, MAP_LINKS).map((a) => (
                <a key={a.id} href={mapUrl(a.lat, a.lng)} target="_blank" rel="noreferrer noopener">
                  {a.label ?? `${a.lat}, ${a.lng}`}
                </a>
              ))}
              {extraAddresses > 0 && (
                <span> {t('field.moreAddresses', { n: extraAddresses })}</span>
              )}
            </dd>
          </>
        )}
        <dt>{t('field.createdAt')}</dt>
        <dd>{fmt.date(card.createdAt, 'date')}</dd>
      </dl>

      {card.activeDeal && <DealAmountField clientId={card.id} deal={card.activeDeal} />}

      <SelectField {...props} field="region" label={t('field.region')} options={regions} />
      <SelectField {...props} field="sourceCode" label={t('field.source')} options={sources} />
      <Field label={t('field.locale')} error={fieldError('locale')}>
        <Select
          value={form.value('locale')}
          options={locales}
          onChange={(e) => form.set('locale', e.target.value as 'uz' | 'ru', { immediate: true })}
        />
      </Field>
      <Can permission="clients.block">
        <Checkbox
          label={t('field.isBlocked')}
          checked={form.value('isBlocked')}
          onChange={(e) => form.set('isBlocked', e.target.checked, { immediate: true })}
        />
      </Can>

      {defs.length > 0 && (
        <section aria-label={t('section.customFields')} className="client-card__custom">
          {defs.map((def) => {
            const key = `cf.${def.id}` as const;
            return (
              <CustomFieldInput
                key={def.id}
                def={def}
                value={form.value(key)}
                error={fieldError(key)}
                onChange={(v, immediate) => form.set(key, v, { immediate })}
              />
            );
          })}
        </section>
      )}
    </div>
  );
}
