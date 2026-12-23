import {
  settingDefault,
  SETTINGS_REGISTRY,
  type SettingKey,
  type SettingValue,
} from '@azauto/shared';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ZodType } from 'zod';
import { errorMessage, isApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { useUnsavedChangesGuard } from '@/lib/useUnsavedChangesGuard';
import {
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Reveal,
  SkeletonGroup,
  SkeletonSection,
  toast,
} from '@/ui';
import { useBannerMutations, useBanners, useSaveShopSettings, useShopSettings } from '../queries';
import '../shop.css';

const KEYS = [
  'shop.enabled',
  'shop.testMode',
  'shop.contacts',
  'shop.deliveryMethods',
  'shop.stockLabels',
  'shop.priceRoundTo',
  'shop.featuredCount',
  'shop.orderPrefix',
  'shop.orderLimitPerHour',
  'shop.sessionDays',
  'shop.otp',
  'shop.otpText',
  'shop.wholesaleLoginLimit',
  'shop.leadNames',
] as const satisfies readonly SettingKey[];
type ShopKey = (typeof KEYS)[number];
type Values = { [K in ShopKey]: SettingValue<K> };

/** 8.3.3: banner rasmi JPG/PNG/WEBP, ≤ 3 MB. */
export const BANNER_MAX_BYTES = 3 * 1024 * 1024;
const BANNER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * F.8.2 / tz/10 8.7: Sozlamalar → «Mobil do'kon» (`settings.manage`): `shop.*` sozlamalari va
 * bannerlar (8.3.3, `shop.manage`).
 */
export default function ShopSettingsPage() {
  const { t } = useTranslation('shop');
  const segment = useSegment();
  const canSettings = usePermission('settings.manage');
  const canBanners = usePermission('shop.manage');
  const query = useShopSettings(segment, canSettings);

  const parsed = useMemo(() => {
    const items = query.data?.items ?? [];
    const values = {} as Record<ShopKey, unknown>;
    const versions = {} as Record<ShopKey, number | undefined>;
    for (const key of KEYS) {
      const item = items.find((i) => i.key === key);
      const r = item ? (SETTINGS_REGISTRY[key].schema as ZodType).safeParse(item.value) : null;
      values[key] = r?.success ? r.data : settingDefault(key);
      versions[key] = item?.version;
    }
    return { values: values as Values, versions };
  }, [query.data]);

  return (
    <section className="shop-page settings-stack" aria-label={t('settings.title')}>
      {canSettings &&
        (query.isPending ? (
          <SkeletonGroup label={t('settings.title')} gap={16}>
            <SkeletonSection className="settings-card" body={360} />
          </SkeletonGroup>
        ) : query.isError ? (
          <ErrorState
            message={errorMessage(query.error)}
            requestId={isApiError(query.error) ? query.error.requestId : undefined}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <SettingsForm
            key={KEYS.map((k) => parsed.versions[k] ?? 0).join(':')}
            initial={parsed.values}
            versions={parsed.versions}
          />
        ))}
      {canBanners && <BannersCard />}
    </section>
  );
}

function SettingsForm({
  initial,
  versions,
}: {
  initial: Values;
  versions: Record<ShopKey, number | undefined>;
}) {
  const { t } = useTranslation('shop');
  const segment = useSegment();
  const save = useSaveShopSettings(segment);
  const [v, setV] = useState<Values>(initial);
  const [errors, setErrors] = useState<Partial<Record<ShopKey, string>>>({});
  const dirtyKeys = KEYS.filter((k) => JSON.stringify(v[k]) !== JSON.stringify(initial[k]));
  useUnsavedChangesGuard(dirtyKeys.length > 0 && !save.isPending, t('settings.unsaved'));
  const set = <K extends ShopKey>(key: K, value: Values[K]) =>
    setV((d) => ({ ...d, [key]: value }));
  const disabled = save.isPending;
  const err = (k: ShopKey) => errors[k];

  const num = (key: ShopKey, label: string, value: number, onChange: (n: number) => void) => (
    <Field label={label} error={err(key)}>
      <Input
        type="number"
        value={String(value)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      />
    </Field>
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const bad: Partial<Record<ShopKey, string>> = {};
    const items = [];
    for (const key of dirtyKeys) {
      const r = (SETTINGS_REGISTRY[key].schema as ZodType).safeParse(v[key]);
      if (!r.success) {
        const code = r.error.issues[0]?.message;
        bad[key] =
          code === 'MISSING_PLACEHOLDER'
            ? t('settings.needCode')
            : code === 'DUPLICATE_CODE'
              ? t('settings.duplicateCode')
              : t('settings.invalid');
      } else items.push({ key, value: r.data, version: versions[key] });
    }
    setErrors(bad);
    if (Object.keys(bad).length || items.length === 0) return;
    save.mutate(items, {
      onSuccess: () => toast.success(t('settings.saved')),
      onError: (er) => toast.error(errorMessage(er)),
    });
  };

  const dm = v['shop.deliveryMethods'];
  const setDm = (i: number, p: Partial<(typeof dm)[number]>) =>
    set(
      'shop.deliveryMethods',
      dm.map((m, j) => (j === i ? { ...m, ...p } : m)),
    );

  return (
    <Reveal>
      <form
        className="settings-stack"
        onSubmit={onSubmit}
        noValidate
        aria-label={t('settings.title')}
      >
        <section className="settings-card shop-form" aria-labelledby="shop-main">
          <header className="settings-card__head">
            <h2 id="shop-main" className="settings-card__title">
              {t('settings.main')}
            </h2>
          </header>
          <Checkbox
            appearance="switch"
            label={t('settings.enabled')}
            checked={v['shop.enabled']}
            disabled={disabled}
            onChange={(e) => set('shop.enabled', e.target.checked)}
          />
          <Checkbox
            appearance="switch"
            label={t('settings.testMode')}
            checked={v['shop.testMode']}
            disabled={disabled}
            onChange={(e) => set('shop.testMode', e.target.checked)}
          />
          <div className="shop-grid">
            <Field label={t('settings.phone')} error={err('shop.contacts')}>
              <Input
                type="tel"
                value={v['shop.contacts'].phone ?? ''}
                placeholder="+998901234567"
                disabled={disabled}
                onChange={(e) =>
                  set('shop.contacts', {
                    ...v['shop.contacts'],
                    phone: e.target.value.trim() || null,
                  })
                }
              />
            </Field>
            <Field label={t('settings.telegram')}>
              <Input
                value={v['shop.contacts'].telegram ?? ''}
                disabled={disabled}
                onChange={(e) =>
                  set('shop.contacts', {
                    ...v['shop.contacts'],
                    telegram: e.target.value.trim().replace(/^@/, '') || null,
                  })
                }
              />
            </Field>
            <Field label={t('settings.orderPrefix')} error={err('shop.orderPrefix')}>
              <Input
                value={v['shop.orderPrefix']}
                maxLength={3}
                disabled={disabled}
                onChange={(e) => set('shop.orderPrefix', e.target.value)}
              />
            </Field>
            {num('shop.priceRoundTo', t('settings.priceRoundTo'), v['shop.priceRoundTo'], (n) =>
              set('shop.priceRoundTo', n),
            )}
            {num('shop.featuredCount', t('settings.featuredCount'), v['shop.featuredCount'], (n) =>
              set('shop.featuredCount', n),
            )}
            {num('shop.stockLabels', t('settings.lowMax'), v['shop.stockLabels'].lowMax, (n) =>
              set('shop.stockLabels', { lowMax: n }),
            )}
          </div>
        </section>

        <section className="settings-card shop-form" aria-labelledby="shop-delivery">
          <header className="settings-card__head">
            <h2 id="shop-delivery" className="settings-card__title">
              {t('settings.delivery')}
            </h2>
          </header>
          {err('shop.deliveryMethods') && (
            <p className="shop-error" role="alert">
              {err('shop.deliveryMethods')}
            </p>
          )}
          <ul className="shop-list">
            {dm.map((m, i) => (
              <li key={i} className="shop-grid">
                <Field label={t('settings.code')}>
                  <Input
                    value={m.code}
                    maxLength={20}
                    disabled={disabled}
                    onChange={(e) => setDm(i, { code: e.target.value.toUpperCase() })}
                  />
                </Field>
                <Field label={t('settings.nameUz')}>
                  <Input
                    value={m.nameUz}
                    maxLength={100}
                    disabled={disabled}
                    onChange={(e) => setDm(i, { nameUz: e.target.value })}
                  />
                </Field>
                <Field label={t('settings.nameRu')}>
                  <Input
                    value={m.nameRu}
                    maxLength={100}
                    disabled={disabled}
                    onChange={(e) => setDm(i, { nameRu: e.target.value })}
                  />
                </Field>
                <Checkbox
                  label={t('settings.requiresAddress')}
                  checked={m.requiresAddress}
                  disabled={disabled}
                  onChange={(e) => setDm(i, { requiresAddress: e.target.checked })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={t('settings.removeMethod')}
                  disabled={disabled || dm.length <= 1}
                  onClick={() =>
                    set(
                      'shop.deliveryMethods',
                      dm.filter((_x, j) => j !== i),
                    )
                  }
                >
                  ✕
                </Button>
              </li>
            ))}
          </ul>
          <div className="shop-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={disabled || dm.length >= 10}
              onClick={() =>
                set('shop.deliveryMethods', [
                  ...dm,
                  { code: '', nameUz: '', nameRu: '', requiresAddress: true },
                ])
              }
            >
              {t('settings.addMethod')}
            </Button>
          </div>
        </section>

        <section className="settings-card shop-form" aria-labelledby="shop-auth">
          <header className="settings-card__head">
            <h2 id="shop-auth" className="settings-card__title">
              {t('settings.auth')}
            </h2>
          </header>
          <div className="shop-grid">
            {num('shop.sessionDays', t('settings.sessionDays'), v['shop.sessionDays'], (n) =>
              set('shop.sessionDays', n),
            )}
            {num(
              'shop.orderLimitPerHour',
              t('settings.orderLimitPerHour'),
              v['shop.orderLimitPerHour'],
              (n) => set('shop.orderLimitPerHour', n),
            )}
            {(
              [
                'ttlMinutes',
                'maxWrong',
                'perPhonePerMinute',
                'perPhonePerHour',
                'perDevicePerHour',
              ] as const
            ).map((f) => (
              <span key={f}>
                {num('shop.otp', t(`settings.otp.${f}`), v['shop.otp'][f], (n) =>
                  set('shop.otp', { ...v['shop.otp'], [f]: n }),
                )}
              </span>
            ))}
            {num(
              'shop.wholesaleLoginLimit',
              t('settings.loginMaxAttempts'),
              v['shop.wholesaleLoginLimit'].maxAttempts,
              (n) =>
                set('shop.wholesaleLoginLimit', {
                  ...v['shop.wholesaleLoginLimit'],
                  maxAttempts: n,
                }),
            )}
            {num(
              'shop.wholesaleLoginLimit',
              t('settings.loginWindowMinutes'),
              v['shop.wholesaleLoginLimit'].windowMinutes,
              (n) =>
                set('shop.wholesaleLoginLimit', {
                  ...v['shop.wholesaleLoginLimit'],
                  windowMinutes: n,
                }),
            )}
            <Field label={t('settings.otpTextUz')} error={err('shop.otpText')}>
              <Input
                value={v['shop.otpText'].uz}
                maxLength={160}
                disabled={disabled}
                onChange={(e) => set('shop.otpText', { ...v['shop.otpText'], uz: e.target.value })}
              />
            </Field>
            <Field label={t('settings.otpTextRu')}>
              <Input
                value={v['shop.otpText'].ru}
                maxLength={160}
                disabled={disabled}
                onChange={(e) => set('shop.otpText', { ...v['shop.otpText'], ru: e.target.value })}
              />
            </Field>
            <Field label={t('settings.leadSignup')} error={err('shop.leadNames')}>
              <Input
                value={v['shop.leadNames'].signup}
                maxLength={60}
                disabled={disabled}
                onChange={(e) =>
                  set('shop.leadNames', { ...v['shop.leadNames'], signup: e.target.value })
                }
              />
            </Field>
            <Field label={t('settings.leadOrder')}>
              <Input
                value={v['shop.leadNames'].order}
                maxLength={60}
                disabled={disabled}
                onChange={(e) =>
                  set('shop.leadNames', { ...v['shop.leadNames'], order: e.target.value })
                }
              />
            </Field>
          </div>
        </section>

        <div className="shop-actions">
          <Button
            type="submit"
            variant="primary"
            loading={save.isPending}
            disabled={dirtyKeys.length === 0}
          >
            {t('settings.save')}
          </Button>
        </div>
      </form>
    </Reveal>
  );
}

function BannersCard() {
  const { t } = useTranslation('shop');
  const query = useBanners();
  const m = useBannerMutations();
  const fileRef = useRef<HTMLInputElement>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (!BANNER_TYPES.includes(file.type)) return void toast.error(t('banners.badType'));
    if (file.size > BANNER_MAX_BYTES) return void toast.error(t('banners.tooBig'));
    m.upload.mutate(file, {
      onSuccess: (img) =>
        m.create.mutate(
          { imageFileId: img.fileId, position: query.data?.items.length ?? 0, isActive: true },
          {
            onSuccess: () => toast.success(t('banners.added')),
            onError: (e) => toast.error(errorMessage(e)),
          },
        ),
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const patch = (id: string, body: Parameters<typeof m.patch.mutate>[0]['body']) =>
    m.patch.mutate({ id, body }, { onError: (e) => toast.error(errorMessage(e)) });

  return (
    <section className="settings-card shop-form" aria-labelledby="shop-banners">
      <header className="settings-card__head">
        <h2 id="shop-banners" className="settings-card__title">
          {t('banners.title')}
        </h2>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept={BANNER_TYPES.join(',')}
            hidden
            aria-label={t('banners.add')}
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button
            variant="secondary"
            loading={m.upload.isPending || m.create.isPending}
            onClick={() => fileRef.current?.click()}
          >
            {t('banners.add')}
          </Button>
        </div>
      </header>
      {query.isPending ? (
        <SkeletonSection body={120} />
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.items.length === 0 ? (
        <EmptyState title={t('banners.empty')} />
      ) : (
        <ul className="shop-banners">
          {query.data.items.map((b) => (
            <li key={b.id} className="shop-banner">
              <img
                src={b.imageUrl}
                alt={b.title ?? ''}
                className="shop-banner__img"
                loading="lazy"
              />
              <div className="shop-grid">
                <Field label={t('banners.bannerTitle')}>
                  <Input
                    defaultValue={b.title ?? ''}
                    maxLength={100}
                    onBlur={(e) => {
                      const val = e.target.value.trim() || null;
                      if (val !== b.title) patch(b.id, { title: val });
                    }}
                  />
                </Field>
                <Field label={t('banners.query')}>
                  <Input
                    defaultValue={b.query ?? ''}
                    maxLength={100}
                    onBlur={(e) => {
                      const val = e.target.value.trim() || null;
                      if (val !== b.query) patch(b.id, { query: val });
                    }}
                  />
                </Field>
                <Field label={t('banners.position')}>
                  <Input
                    type="number"
                    min={0}
                    max={1000}
                    defaultValue={String(b.position)}
                    onBlur={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isInteger(n) && n !== b.position) patch(b.id, { position: n });
                    }}
                  />
                </Field>
                <Checkbox
                  appearance="switch"
                  label={t('banners.active')}
                  checked={b.isActive}
                  onChange={(e) => patch(b.id, { isActive: e.target.checked })}
                />
                <Button variant="danger-ghost" onClick={() => setRemoveId(b.id)}>
                  {t('banners.remove')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={removeId !== null}
        onClose={() => setRemoveId(null)}
        title={t('banners.remove')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoveId(null)}>
              {t('common:cancel')}
            </Button>
            <Button
              variant="danger"
              loading={m.remove.isPending}
              onClick={() =>
                removeId &&
                m.remove.mutate(removeId, {
                  onSuccess: () => setRemoveId(null),
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              {t('banners.remove')}
            </Button>
          </>
        }
      >
        <p>{t('banners.removeConfirm')}</p>
      </Dialog>
    </section>
  );
}
