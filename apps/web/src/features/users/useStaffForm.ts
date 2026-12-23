import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  ROLES,
  ROLE_SEGMENT,
  type Role,
  type UserUpdateBody,
} from '@azauto/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { useForm, type DefaultValues, type Path } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import type { SelectOption } from '@/ui';
import { generatePassword } from './password';
import { useCreateUser, useSaveUser } from './queries';
import {
  createStaffForm,
  editStaffForm,
  type StaffFormInput,
  type StaffFormValues,
  type StaffUser,
} from './schemas';

export type StaffFormResult = 'created' | 'updated';

/** Server biznes xatosi → forma maydoni (manba 4.11: «login band» maydon yonida). */
const FIELD_BY_CODE: Partial<Record<string, Path<StaffFormInput>>> = {
  USER_LOGIN_TAKEN: 'login',
  USER_EXTENSION_TAKEN: 'extension',
  USER_ROLE_NOT_ALLOWED: 'role',
};

const toNullable = (v: string): string | null => (v === '' ? null : v);

/** Tahrirda faqat o'zgargan maydonlar yuboriladi (+ `version`, A.5.4). Hech narsa o'zgarmasa `null`. */
export function buildPatch(user: StaffUser, v: StaffFormValues): UserUpdateBody | null {
  const next = {
    login: v.login,
    name: v.name,
    role: v.role,
    phone: toNullable(v.phone),
    extension: toNullable(v.extension),
    locale: v.locale,
    isActive: v.isActive,
  };
  const patch: UserUpdateBody = { version: user.version };
  let changed = false;
  for (const key of Object.keys(next) as Array<keyof typeof next>) {
    if (next[key] !== user[key]) {
      Object.assign(patch, { [key]: next[key] });
      changed = true;
    }
  }
  return changed ? patch : null;
}

/**
 * Xodim formasi mantig'i (F.1.2: ko'rinishdan alohida). `user` — tahrirlanayotgan xodim
 * (`null` — yangi). Login shared `loginField` orqali normallashtiriladi (0.5.2, F.4.8).
 */
export function useStaffForm(o: { user: StaffUser | null; onDone: (r: StaffFormResult) => void }) {
  const { user, onDone } = o;
  const { t } = useTranslation(['users', 'shell']);
  const settings = usePublicSettingsQuery();
  const create = useCreateUser();
  const save = useSaveUser();
  const [passwordVisible, setPasswordVisible] = useState(false);

  const defaultValues: DefaultValues<StaffFormInput> = user
    ? {
        login: user.login,
        name: user.name,
        role: user.role,
        phone: user.phone ?? '',
        extension: user.extension ?? '',
        locale: user.locale,
        isActive: user.isActive,
        password: '',
      }
    : {
        login: '',
        name: '',
        phone: '',
        extension: '',
        locale: settings.data?.['company.defaultLocale'] ?? 'uz',
        isActive: true,
        password: '',
      };

  const form = useForm<StaffFormInput, unknown, StaffFormValues>({
    resolver: zodResolver(user ? editStaffForm : createStaffForm),
    defaultValues,
  });
  const { setError, setValue, formState } = form;

  // 0.2.2: o'chiq segmentga tegishli rol tanlanmaydi (segment roldan, ROLE_SEGMENT). Joriy rol
  // tanlovda qoladi — tahrirda boshqa maydonlarni saqlash mumkin bo'lsin.
  const segments = settings.data?.['company.segments'];
  const roleOptions = useMemo<SelectOption[]>(
    () =>
      ROLES.map((r: Role) => {
        const seg = ROLE_SEGMENT[r];
        const allowed = !segments || seg === null || segments.includes(seg);
        return {
          value: r,
          label: allowed
            ? t(`shell:roles.${r}`)
            : t('form.roleUnavailable', { role: t(`shell:roles.${r}`) }),
          disabled: !allowed && r !== user?.role,
        };
      }),
    [segments, t, user?.role],
  );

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
      if (!user) {
        await create.mutateAsync({
          login: v.login,
          password: v.password,
          name: v.name,
          role: v.role,
          phone: toNullable(v.phone),
          extension: toNullable(v.extension),
          locale: v.locale,
        });
        onDone('created');
        return;
      }
      await save.mutateAsync({
        id: user.id,
        patch: buildPatch(user, v),
        password: v.password === '' ? null : v.password,
      });
      onDone('updated');
    } catch (e) {
      applyServerError(e);
    }
  });

  /** Tarjima qilingan maydon xatosi: server matni o'zi, mijoz tekshiruvi — maydon qoidasi. */
  function fieldError(name: Exclude<Path<StaffFormInput>, 'isActive'>): string | undefined {
    const err = formState.errors[name];
    if (!err) return undefined;
    if (err.type === 'server' && err.message) return err.message;
    return t(`validation.${name}`, { min: PASSWORD_MIN, max: PASSWORD_MAX });
  }

  return {
    form,
    onSubmit,
    submitting: formState.isSubmitting,
    rootError: formState.errors.root?.server?.message,
    roleOptions,
    fieldError,
    passwordVisible,
    togglePasswordVisible: () => setPasswordVisible((v) => !v),
    /** Manba 4.11: tasodifiy parol maydonga yoziladi va ko'rinadi (nusxalab xodimga beriladi). */
    fillGeneratedPassword: () => {
      setValue('password', generatePassword(), { shouldDirty: true, shouldValidate: true });
      setPasswordVisible(true);
    },
  };
}
