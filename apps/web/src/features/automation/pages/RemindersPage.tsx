import { settingDefault, SETTINGS_REGISTRY, type SettingValue } from '@azauto/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { useUnsavedChangesGuard } from '@/lib/useUnsavedChangesGuard';
import {
  Button,
  Checkbox,
  Dialog,
  ErrorState,
  Field,
  Input,
  Reveal,
  Select,
  SkeletonGroup,
  SkeletonSection,
  toast,
} from '@/ui';
import { fieldErrorsOf } from '../fieldErrors';
import { useCategories, useSaveSettings, useSettingsList } from '../queries';
import '../automation.css';

type PostSale = SettingValue<'orders.postSaleReminder'>;
type VehicleType = SettingValue<'vehicles.types'>[number];

type TypeDraft = {
  code: string;
  name: string;
  days: string;
  products: Array<{ categoryId: string; days: string }>;
};

type Draft = {
  enabled: boolean;
  time: string;
  textUz: string;
  textRu: string;
  types: TypeDraft[];
  ownerFirstRingSec: string;
};

type ReminderKey = 'orders.postSaleReminder' | 'vehicles.types' | 'telephony.ownerFirstRingSec';

function toDraft(post: PostSale, types: VehicleType[], ring: number): Draft {
  return {
    enabled: post.enabled,
    time: post.time,
    textUz: post.text.uz,
    textRu: post.text.ru,
    ownerFirstRingSec: String(ring),
    types: types.map((ty) => ({
      code: ty.code,
      name: ty.name,
      days: String(ty.days),
      products: post.categoryDays
        .filter((c) => c.vehicleTypeCode === ty.code)
        .map((c) => ({ categoryId: c.categoryId, days: String(c.days) })),
    })),
  };
}

/** Yangi tur kodi (`vehicles.types` `code`: `^[A-Z][A-Z0-9_]{1,49}$`). */
function newCode(existing: readonly string[]): string {
  let n = existing.length + 1;
  while (existing.includes(`TYPE_${n}`)) n += 1;
  return `TYPE_${n}`;
}

/**
 * F.8.2 `/settings/reminders` — «Eslatma va smena» (manba 01 4.5; `settings.manage`):
 * kolodka almashtirish eslatmasi (mashina turi kartochkalari: tur nomi, kun va mahsulotlar bo'yicha
 * kunlar — `vehicles.types`, `orders.postSaleReminder`), kiruvchi qo'ng'iroqda mas'ul operatorga
 * ustunlik (`telephony.ownerFirstRingSec`) va smena havolasi («Murojaatlarni taqsimlash»ga).
 */
export default function RemindersPage() {
  const { t } = useTranslation('automation');
  const segment = useSegment();
  const query = useSettingsList(segment);
  const canManage = usePermission('settings.manage');
  const categories = useCategories();

  const values = useMemo(() => {
    const items = query.data?.items ?? [];
    const get = <K extends ReminderKey>(key: K): SettingValue<K> => {
      const item = items.find((i) => i.key === key);
      const parsed = item ? SETTINGS_REGISTRY[key].schema.safeParse(item.value) : null;
      return (parsed?.success ? parsed.data : settingDefault(key)) as SettingValue<K>;
    };
    const version = (key: string) => items.find((i) => i.key === key)?.version;
    return {
      post: get('orders.postSaleReminder'),
      types: get('vehicles.types'),
      ring: get('telephony.ownerFirstRingSec'),
      version,
    };
  }, [query.data]);

  return (
    <section className="automation-page settings-stack" aria-label={t('reminders.title')}>
      {query.isPending ? (
        <SkeletonGroup label={t('reminders.title')} gap={16}>
          <SkeletonSection className="settings-card" body={360} />
          <SkeletonSection className="settings-card" body={120} />
        </SkeletonGroup>
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <RemindersForm
          key={`${values.version('orders.postSaleReminder')}:${values.version('vehicles.types')}:${values.version('telephony.ownerFirstRingSec')}`}
          initial={toDraft(values.post, values.types, values.ring)}
          version={values.version}
          canManage={canManage}
          categories={categories.data?.items ?? []}
          segment={segment}
        />
      )}
    </section>
  );
}

function RemindersForm({
  initial,
  version,
  canManage,
  categories,
  segment,
}: {
  initial: Draft;
  version: (key: string) => number | undefined;
  canManage: boolean;
  categories: ReadonlyArray<{ id: string; name: string }>;
  segment: 'RETAIL' | 'WHOLESALE';
}) {
  const { t } = useTranslation('automation');
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [removeIdx, setRemoveIdx] = useState<number | null>(null);
  const save = useSaveSettings(segment);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useUnsavedChangesGuard(dirty && !save.isPending, t('remindersPage.unsaved'));

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const setType = (i: number, p: Partial<TypeDraft>) =>
    setDraft((d) => ({ ...d, types: d.types.map((ty, j) => (j === i ? { ...ty, ...p } : ty)) }));
  const disabled = !canManage || save.isPending;
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const bad: Record<string, string> = {};
    draft.types.forEach((ty, i) => {
      const ids = ty.products.map((p) => p.categoryId);
      if (new Set(ids).size !== ids.length) bad[`types.${i}`] = t('remindersPage.duplicate');
    });
    setErrors(bad);
    if (Object.keys(bad).length) return;
    const post: PostSale = {
      enabled: draft.enabled,
      time: draft.time,
      text: { uz: draft.textUz, ru: draft.textRu },
      categoryDays: draft.types.flatMap((ty) =>
        ty.products
          .filter((p) => p.categoryId)
          .map((p) => ({
            vehicleTypeCode: ty.code,
            categoryId: p.categoryId,
            days: Number(p.days),
          })),
      ),
    };
    const types: VehicleType[] = draft.types.map((ty) => ({
      code: ty.code,
      name: ty.name.trim(),
      days: Number(ty.days),
    }));
    save.mutate(
      [
        {
          key: 'orders.postSaleReminder',
          value: post,
          version: version('orders.postSaleReminder'),
        },
        { key: 'vehicles.types', value: types, version: version('vehicles.types') },
        {
          key: 'telephony.ownerFirstRingSec',
          value: Number(draft.ownerFirstRingSec),
          version: version('telephony.ownerFirstRingSec'),
        },
      ],
      {
        onSuccess: () => toast.success(t('remindersPage.saved')),
        onError: (err) => {
          const fields = fieldErrorsOf(err);
          if (fields) setErrors(fields);
          toast.error(errorMessage(err));
        },
      },
    );
  };

  const removing = removeIdx !== null ? draft.types[removeIdx] : undefined;
  return (
    <Reveal>
      <form
        className="settings-stack"
        onSubmit={onSubmit}
        noValidate
        aria-label={t('reminders.title')}
      >
        <section className="settings-card automation-form" aria-labelledby="rem-post">
          <header className="settings-card__head">
            <h2 id="rem-post" className="settings-card__title">
              {t('remindersPage.postSale')}
            </h2>
          </header>
          <Checkbox
            appearance="switch"
            label={t('remindersPage.postSaleEnabled')}
            checked={draft.enabled}
            disabled={disabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          <div className="automation-grid">
            <Field label={t('remindersPage.time')}>
              <Input
                type="time"
                value={draft.time}
                disabled={disabled}
                onChange={(e) => set({ time: e.target.value })}
              />
            </Field>
            <Field label={t('remindersPage.textUz')}>
              <Input
                value={draft.textUz}
                maxLength={500}
                disabled={disabled}
                onChange={(e) => set({ textUz: e.target.value })}
              />
            </Field>
            <Field label={t('remindersPage.textRu')}>
              <Input
                value={draft.textRu}
                maxLength={500}
                disabled={disabled}
                onChange={(e) => set({ textRu: e.target.value })}
              />
            </Field>
          </div>
          <ul className="automation-types">
            {draft.types.map((ty, i) => (
              <li key={ty.code} className="automation-type">
                <div className="automation-grid">
                  <Field label={t('remindersPage.typeName')}>
                    <Input
                      value={ty.name}
                      maxLength={100}
                      disabled={disabled}
                      onChange={(e) => setType(i, { name: e.target.value })}
                    />
                  </Field>
                  <Field label={t('remindersPage.typeDays')}>
                    <Input
                      type="number"
                      min={1}
                      max={3650}
                      value={ty.days}
                      disabled={disabled}
                      onChange={(e) => setType(i, { days: e.target.value })}
                    />
                  </Field>
                </div>
                {errors[`types.${i}`] && (
                  <p className="automation-error" role="alert">
                    {errors[`types.${i}`]}
                  </p>
                )}
                <ul className="automation-products">
                  {ty.products.map((p, j) => (
                    <li key={j} className="automation-grid">
                      <Field label={t('remindersPage.product')}>
                        <Select
                          value={p.categoryId}
                          disabled={disabled}
                          options={[
                            ...(p.categoryId && !categories.some((c) => c.id === p.categoryId)
                              ? [{ value: p.categoryId, label: catName(p.categoryId) }]
                              : []),
                            ...categories.map((c) => ({ value: c.id, label: c.name })),
                          ]}
                          onChange={(e) =>
                            setType(i, {
                              products: ty.products.map((x, k) =>
                                k === j ? { ...x, categoryId: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      </Field>
                      <Field label={t('remindersPage.productDays')}>
                        <Input
                          type="number"
                          min={1}
                          max={3650}
                          value={p.days}
                          disabled={disabled}
                          onChange={(e) =>
                            setType(i, {
                              products: ty.products.map((x, k) =>
                                k === j ? { ...x, days: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      </Field>
                      {canManage && (
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={t('remindersPage.removeProduct')}
                          onClick={() =>
                            setType(i, { products: ty.products.filter((_x, k) => k !== j) })
                          }
                        >
                          ✕
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {canManage && (
                  <div className="automation-actions">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={categories.length === 0}
                      title={categories.length === 0 ? t('remindersPage.noCategories') : undefined}
                      onClick={() =>
                        setType(i, {
                          products: [
                            ...ty.products,
                            { categoryId: categories[0]?.id ?? '', days: ty.days },
                          ],
                        })
                      }
                    >
                      {t('remindersPage.addProduct')}
                    </Button>
                    <Button
                      type="button"
                      variant="danger-ghost"
                      disabled={draft.types.length <= 1}
                      title={draft.types.length <= 1 ? t('remindersPage.lastType') : undefined}
                      onClick={() => setRemoveIdx(i)}
                    >
                      {t('remindersPage.removeType')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {canManage && (
            <div className="automation-actions">
              <Button
                type="button"
                variant="secondary"
                disabled={draft.types.length >= 50}
                onClick={() =>
                  set({
                    types: [
                      ...draft.types,
                      {
                        code: newCode(draft.types.map((x) => x.code)),
                        name: t('remindersPage.newType'),
                        days: '100',
                        products: [],
                      },
                    ],
                  })
                }
              >
                {t('remindersPage.addType')}
              </Button>
            </div>
          )}
        </section>

        <section className="settings-card automation-form" aria-labelledby="rem-ring">
          <header className="settings-card__head">
            <h2 id="rem-ring" className="settings-card__title">
              {t('remindersPage.ownerFirst')}
            </h2>
          </header>
          <Field
            label={t('remindersPage.ownerFirstSec')}
            error={errors['telephony.ownerFirstRingSec']}
          >
            <Input
              type="number"
              min={1}
              max={120}
              value={draft.ownerFirstRingSec}
              disabled={disabled}
              onChange={(e) => set({ ownerFirstRingSec: e.target.value })}
            />
          </Field>
        </section>

        <section className="settings-card" aria-labelledby="rem-shift">
          <header className="settings-card__head">
            <h2 id="rem-shift" className="settings-card__title">
              <Link to="/settings/distribution">{t('remindersPage.shift')}</Link>
            </h2>
          </header>
        </section>

        {canManage && (
          <div className="automation-actions">
            <Button type="submit" variant="primary" loading={save.isPending} disabled={!dirty}>
              {t('remindersPage.save')}
            </Button>
          </div>
        )}
      </form>
      <Dialog
        open={removing !== undefined}
        onClose={() => setRemoveIdx(null)}
        title={t('remindersPage.removeType')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoveIdx(null)}>
              {t('common:cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (removeIdx !== null)
                  set({ types: draft.types.filter((_x, k) => k !== removeIdx) });
                setRemoveIdx(null);
              }}
            >
              {t('remindersPage.removeType')}
            </Button>
          </>
        }
      >
        <p>{t('remindersPage.removeTypeConfirm', { name: removing?.name ?? '' })}</p>
      </Dialog>
    </Reveal>
  );
}
