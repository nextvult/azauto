import type { Segment } from '@azauto/shared';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Can } from '@/auth/Can';
import {
  Badge,
  Button,
  Checkbox,
  Field,
  Input,
  Select,
  VisuallyHidden,
  type SelectOption,
} from '@/ui';
import { ClientsIcon } from '../../icons';
import { channelIcon, initials } from '../../iconUtils';
import type { ClientCard } from '../../types';
import { useFieldError, type ClientFormProps } from '../fieldError';
import { MAX_PHONES, phonesToSend } from '../validation';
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
      <Input
        value={form.value(field)}
        placeholder="—"
        onChange={(e) => form.set(field, e.target.value)}
      />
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

/**
 * Manba 6.3: birinchi raqam «Telefon», qolganlari «Qo'shimcha»; har biri ✕ bilan o'chiriladi.
 * B-10: saqlangan raqamni tozalash uni serverdan O'CHIRMAYDI (faqat ✕); B-09: «+ Raqam qo'shish»
 * fokusni yangi maydonga o'tkazadi.
 */
function PhonesEditor({
  form,
  serverErrors,
  savedCount,
}: ClientFormProps & { savedCount: number }) {
  const { t } = useTranslation('clientCard');
  const error = useFieldError({ form, serverErrors })('phones');
  const takenId = serverErrors.phones?.clientId;
  const rows = form.value('phones');
  const list = rows.length ? rows : [''];
  const saved = list.map((_, j) => j < savedCount);
  const listRef = useRef<HTMLDivElement>(null);
  const focusLast = useRef(false);
  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    const inputs = listRef.current?.querySelectorAll<HTMLInputElement>('input[type="tel"]');
    inputs?.[inputs.length - 1]?.focus();
  }, [list.length]);
  const update = (i: number, v: string) => {
    const next = list.map((p, j) => (j === i ? v : p));
    form.set('phones', next, { send: phonesToSend(next, saved) });
  };
  const remove = (i: number) => {
    const next = list.filter((_, j) => j !== i);
    form.set('phones', next, {
      immediate: true,
      send: phonesToSend(
        next,
        saved.filter((_, j) => j !== i),
      ),
    });
  };
  return (
    <fieldset className="client-card__phones">
      {/* Blok sarlavhasi («Kontakt») ko'rinadi; «Telefonlar» faqat ekran o'quvchiga (takror bo'lmasin). */}
      <legend className="ui-visually-hidden">{t('field.phones')}</legend>
      <div className="client-card__phone-list" ref={listRef}>
        {list.map((phone, i) => (
          <div key={i} className="client-card__phone">
            <Field label={i === 0 ? t('field.phone') : t('field.extraPhone', { n: i })}>
              <Input
                type="tel"
                value={phone}
                placeholder="—"
                onChange={(e) => update(i, e.target.value)}
              />
            </Field>
            <span className="client-card__phone-actions">
              {phone && (
                <a
                  className="ui-button client-card__call"
                  data-variant="secondary"
                  data-size="sm"
                  data-icon-only=""
                  href={`tel:${phone.replace(/[^\d+]/g, '')}`}
                  aria-label={t('phone.callTo', { phone })}
                  title={t('phone.call')}
                >
                  <ClientsIcon name="phone" />
                </a>
              )}
              {list.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  data-icon-only=""
                  aria-label={t('phone.remove', { phone: phone || i + 1 })}
                  onClick={() => remove(i)}
                >
                  <ClientsIcon name="close" />
                </Button>
              )}
            </span>
          </div>
        ))}
      </div>
      {list.length < MAX_PHONES && (
        <Button
          variant="ghost"
          size="sm"
          className="client-card__add-phone"
          onClick={() => {
            focusLast.current = true;
            form.set('phones', [...list, ''], { local: true });
          }}
        >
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
  onMoved: (to: Segment) => void;
};

/** Manba 6.3 «Asosiy» tab: kontakt, mas'ul, bo'lim, manzil, summa, ro'yxatlar (kompaniya maydonlari — `ExtraTab`). */
export function MainTab({ card, form, serverErrors, onMoved }: MainTabProps) {
  const { t } = useTranslation('clientCard');
  const { data: settings } = usePublicSettingsQuery();
  const fieldError = useFieldError({ form, serverErrors });
  const props = { form, serverErrors };
  const ids = useId();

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
      <section className="client-card__block" aria-labelledby={`${ids}-contact`}>
        <h4 id={`${ids}-contact`} className="client-card__block-title">
          <ClientsIcon name="phone" />
          {t('section.contact')}
        </h4>
        <div className="client-card__rows">
          <TextField {...props} field="name" label={t('field.name')} required />
        </div>
        <PhonesEditor {...props} savedCount={card.phones.length} />
        <div className="client-card__rows">
          <TextField {...props} field="telegramUsername" label={t('field.telegram')} />
        </div>
        {card.identities.length > 0 && (
          <ul className="client-card__identities" aria-label={t('field.identities')}>
            {card.identities.map((i) => {
              const handle = i.username ? `@${i.username}` : (i.displayName ?? '');
              return (
                <li key={i.id}>
                  <ClientsIcon name={channelIcon(i.channel)} size="sm" />
                  {handle ? (
                    <>
                      <VisuallyHidden>{t(`channel.${i.channel}`)} </VisuallyHidden>
                      {handle}
                    </>
                  ) : (
                    t(`channel.${i.channel}`)
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="client-card__block" aria-labelledby={`${ids}-details`}>
        <h4 id={`${ids}-details`} className="client-card__block-title">
          <ClientsIcon name="info" />
          {t('section.details')}
        </h4>
        <dl className="client-card__facts">
          <dt>{t('field.owner')}</dt>
          <dd>
            {card.owner ? (
              <>
                <span className="client-card__mini-avatar" aria-hidden="true">
                  {initials(card.owner.name)}
                </span>
                {card.owner.name}
              </>
            ) : (
              t('owner.none')
            )}
          </dd>
          <dt>{t('field.segment')}</dt>
          <dd>
            <Badge tone="info">{t(`segment.${card.segment}`)}</Badge>{' '}
            <MoveSegmentAction card={card} onMoved={onMoved} />
          </dd>
          {card.addresses.length > 0 && (
            <>
              <dt>{t('field.addresses')}</dt>
              <dd>
                {card.addresses.slice(0, MAP_LINKS).map((a) => (
                  <a
                    key={a.id}
                    className="client-card__address"
                    href={mapUrl(a.lat, a.lng)}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <ClientsIcon name="pin" size="sm" />
                    {a.label ?? `${a.lat}, ${a.lng}`}
                  </a>
                ))}
                {extraAddresses > 0 && (
                  <Badge>{t('field.moreAddresses', { n: extraAddresses })}</Badge>
                )}
              </dd>
            </>
          )}
        </dl>

        <div className="client-card__rows">
          {card.activeDeal && <DealAmountField clientId={card.id} deal={card.activeDeal} />}
          <SelectField {...props} field="region" label={t('field.region')} options={regions} />
          <SelectField {...props} field="sourceCode" label={t('field.source')} options={sources} />
          <Field label={t('field.locale')} error={fieldError('locale')}>
            <Select
              value={form.value('locale')}
              options={locales}
              onChange={(e) =>
                form.set('locale', e.target.value as 'uz' | 'ru', { immediate: true })
              }
            />
          </Field>
        </div>
        <Can permission="clients.block">
          <Checkbox
            label={t('field.isBlocked')}
            checked={form.value('isBlocked')}
            onChange={(e) => form.set('isBlocked', e.target.checked, { immediate: true })}
          />
        </Can>
      </section>
    </div>
  );
}
