import {
  extensionField,
  loginField,
  nameField,
  passwordField,
  phoneField,
  roleField,
  ROLE_SEGMENT,
  type Role,
  type UserUpdateBody,
} from '@azauto/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { useForm, type Path } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import type { SelectOption } from '@/ui';
import { useSaveStaff } from './queries';
import type { StaffMember } from './types';

// Maket «Yangi xodim» oynasi: Ism, Rol, Ichki raqam, Holat, Login, Parol (+ telefon — backendda bor).
// Maydon qoidalari shared sxemalaridan (F.4.8).
const empty = z.literal('');
const schema = (passwordRequired: boolean) =>
  z.object({
    name: nameField,
    role: roleField,
    extension: z.union([empty, extensionField]),
    phone: z.union([empty, phoneField]),
    status: z.enum(['active', 'inactive']),
    login: loginField,
    password: passwordRequired ? passwordField : z.union([empty, passwordField]),
  });
const createSchema = schema(true);
const editSchema = schema(false);
export type StaffFormInput = z.input<typeof createSchema>;
type StaffFormValues = z.output<typeof createSchema>;

/** Maketdagi tartib: operator, optom, usta, kuryer, admin. */
const ROLE_ORDER: Role[] = ['OPERATOR', 'WHOLESALE_MANAGER', 'MASTER', 'COURIER', 'ADMIN'];
const FIELD_BY_CODE: Partial<Record<string, Path<StaffFormInput>>> = {
  USER_LOGIN_TAKEN: 'login',
  USER_EXTENSION_TAKEN: 'extension',
  USER_ROLE_NOT_ALLOWED: 'role',
};
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Maket «Parol yaratish»: 10 belgili tasodifiy parol (adashtiradigan belgilarsiz). */
export function generatePassword(length = 10): string {
  const limit = 256 - (256 % ALPHABET.length);
  let out = '';
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte >= limit) continue;
      out += ALPHABET[byte % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}

const orNull = (v: string): string | null => (v === '' ? null : v);

function buildPatch(user: StaffMember, v: StaffFormValues): UserUpdateBody | null {
  const next = {
    login: v.login,
    name: v.name,
    role: v.role,
    phone: orNull(v.phone),
    extension: orNull(v.extension),
    isActive: v.status === 'active',
  };
  const patch: UserUpdateBody = { version: user.version };
  let changed = false;
  for (const key of Object.keys(next) as (keyof typeof next)[]) {
    if (next[key] !== user[key]) {
      Object.assign(patch, { [key]: next[key] });
      changed = true;
    }
  }
  return changed ? patch : null;
}

export function useStaffDialogForm(user: StaffMember | null, onDone: () => void) {
  const { t } = useTranslation('staff');
  const settings = usePublicSettingsQuery();
  const save = useSaveStaff();
  const [shown, setShown] = useState(false);
  const form = useForm<StaffFormInput, unknown, StaffFormValues>({
    resolver: zodResolver(user ? editSchema : createSchema),
    defaultValues: user
      ? {
          name: user.name,
          role: user.role,
          extension: user.extension ?? '',
          phone: user.phone ?? '',
          status: user.isActive ? 'active' : 'inactive',
          login: user.login,
          password: '',
        }
      : {
          name: '',
          role: 'OPERATOR',
          extension: '',
          phone: '',
          status: 'active',
          login: '',
          password: '',
        },
  });
  const { setError, setValue, formState } = form;

  // 0.2.2: o'chiq segmentga tegishli rol tanlanmaydi (joriy rol tahrirda qoladi).
  const segments = settings.data?.['company.segments'];
  const roleOptions = useMemo<SelectOption[]>(
    () =>
      ROLE_ORDER.map((r) => {
        const seg = ROLE_SEGMENT[r];
        const allowed = !segments || seg === null || segments.includes(seg);
        return {
          value: r,
          label: allowed
            ? t(`dialog.roles.${r}`)
            : t('dialog.roleOff', { role: t(`dialog.roles.${r}`) }),
          disabled: !allowed && r !== user?.role,
        };
      }),
    [segments, t, user?.role],
  );

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      if (user) {
        await save.mutateAsync({
          mode: 'edit',
          id: user.id,
          patch: buildPatch(user, v),
          password: v.password === '' ? null : v.password,
        });
      } else {
        await save.mutateAsync({
          mode: 'create',
          isActive: v.status === 'active',
          body: {
            login: v.login,
            password: v.password,
            name: v.name,
            role: v.role,
            phone: orNull(v.phone),
            extension: orNull(v.extension),
          },
        });
      }
      onDone();
    } catch (e) {
      if (mapFieldErrors(e, setError)) return;
      const field = isApiError(e) ? FIELD_BY_CODE[e.code] : undefined;
      if (field)
        setError(field, { type: 'server', message: errorMessage(e) }, { shouldFocus: true });
      else setError('root.server', { type: 'server', message: errorMessage(e) });
    }
  });

  function fieldError(name: Exclude<Path<StaffFormInput>, 'status'>): string | undefined {
    const err = formState.errors[name];
    if (!err) return undefined;
    if (err.type === 'server' && err.message) return err.message;
    return t(`dialog.errors.${name}`);
  }

  return {
    form,
    onSubmit,
    submitting: formState.isSubmitting,
    rootError: formState.errors.root?.server?.message,
    roleOptions,
    fieldError,
    passwordShown: shown,
    generate: () => {
      setValue('password', generatePassword(), { shouldDirty: true, shouldValidate: true });
      setShown(true);
    },
  };
}
