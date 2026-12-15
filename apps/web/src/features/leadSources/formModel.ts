import {
  DEFAULT_LEAD_FORM,
  FORM_MAP_TARGETS,
  ROLE_PERMISSIONS,
  ROLE_SEGMENT,
  type LeadForm,
  type Role,
  type LeadSourceCreateBody,
  type LeadSourcePatchBody,
  type Segment,
} from '@azauto/shared';
import type { CustomField } from '@/app/bootQueries';
import { uuid } from '@/lib/uuid';
import type { LeadSource, LeadSourceKind } from './schemas';

// Forma konstruktori modeli (manba 4.9 «Forma tahriri», TZ 1.11.1). Sof funksiyalar: komponent
// faqat holatni chizadi. Cheklovlar shared'dagi `leadFormSchema` bilan bir xil (aniq matn bilan
// xato ko'rsatish uchun shu yerda takrorlanadi; yuborishda baribir shared sxema `parse` qiladi).

export const FORM_FIELD_TYPES = ['TEXT', 'PHONE', 'TEXTAREA'] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

/** Honeypot nomi (1.11.3): forma maydoni kaliti bo'la olmaydi. */
export const RESERVED_KEY = 'website';
const KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
export const LIMITS = {
  name: 100,
  title: 200,
  description: 1000,
  buttonText: 50,
  label: 100,
  maxFields: 20,
} as const;

export type FieldDraft = {
  /** Faqat React `key` uchun (tartib o'zgarganda qator holati adashmasin). */
  uid: string;
  key: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  /** `''` — moslashtirilmagan: backend nom bo'yicha taxmin qiladi (1.11.3, 2-qadam). */
  mapTo: string;
};

export type FormDraft = {
  title: string;
  description: string;
  buttonText: string;
  fields: FieldDraft[];
};

export type SourceDraft = {
  name: string;
  /** `''` — kichik tur yo'q. */
  kind: LeadSourceKind | '';
  targetStage: string;
  /** `''` — «Taqsimot bo'yicha (avtomatik)». */
  defaultOwnerId: string;
  isActive: boolean;
  /** Faqat `FORM` turida; boshqa turlarda `null`. */
  form: FormDraft | null;
};

function fieldDraft(f: LeadForm['fields'][number]): FieldDraft {
  return {
    uid: uuid(),
    key: f.key,
    label: f.label,
    type: f.type,
    required: f.required,
    mapTo: f.mapTo ?? '',
  };
}

function formDraft(form: LeadForm): FormDraft {
  return {
    title: form.title,
    description: form.description,
    buttonText: form.buttonText,
    fields: form.fields.map(fieldDraft),
  };
}

/** Yangi forma: standart ko'rinish shared'dagi `DEFAULT_LEAD_FORM` dan (1.11.1; kodda yagona joy). */
export function newFormDraft(): SourceDraft {
  return {
    name: '',
    kind: '',
    targetStage: 'DEFAULT',
    defaultOwnerId: '',
    isActive: true,
    form: formDraft(DEFAULT_LEAD_FORM),
  };
}

export function draftFromSource(src: LeadSource): SourceDraft {
  return {
    name: src.name,
    kind: src.kind ?? '',
    targetStage: src.targetStage,
    defaultOwnerId: src.defaultOwnerId ?? '',
    isActive: src.isActive,
    form: src.type === 'FORM' ? formDraft(src.form ?? DEFAULT_LEAD_FORM) : null,
  };
}

/** Takrorlanmaydigan kalit: `field4`, `field5`… (tashqi sayt shu nom bilan yuboradi). */
export function nextFieldKey(fields: readonly FieldDraft[]): string {
  const used = new Set(fields.map((f) => f.key));
  for (let n = fields.length + 1; ; n++) {
    const key = `field${n}`;
    if (!used.has(key)) return key;
  }
}

/** «Savol qo'shish». */
export function addField(form: FormDraft): FormDraft {
  const field: FieldDraft = {
    uid: uuid(),
    key: nextFieldKey(form.fields),
    label: '',
    type: 'TEXT',
    required: false,
    mapTo: '',
  };
  return { ...form, fields: [...form.fields, field] };
}

/** ↑ / ↓ — chegaradan chiqsa o'zgarmaydi. */
export function moveField(form: FormDraft, index: number, delta: -1 | 1): FormDraft {
  const to = index + delta;
  if (index < 0 || index >= form.fields.length || to < 0 || to >= form.fields.length) return form;
  const fields = [...form.fields];
  const [item] = fields.splice(index, 1);
  fields.splice(to, 0, item!);
  return { ...form, fields };
}

export function removeField(form: FormDraft, index: number): FormDraft {
  return { ...form, fields: form.fields.filter((_, i) => i !== index) };
}

export function updateField(form: FormDraft, index: number, patch: Partial<FieldDraft>): FormDraft {
  return { ...form, fields: form.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) };
}

/** Xato kodi → `leadSources:validation.<KOD>` (matn i18n'da). */
export type DraftErrorCode =
  | 'REQUIRED'
  | 'TOO_LONG'
  | 'KEY_INVALID'
  | 'KEY_DUPLICATE'
  | 'KEY_RESERVED'
  | 'FIELDS_MIN'
  | 'FIELDS_MAX'
  | 'SERVER';
/** Yo'l backend `details.fields` dagidek nuqtali: `name`, `form.title`, `form.fields.0.label`. */
export type DraftErrors = Record<string, DraftErrorCode>;

function text(errors: DraftErrors, path: string, value: string, max: number, required: boolean) {
  const v = value.trim();
  if (required && !v) errors[path] = 'REQUIRED';
  else if (v.length > max) errors[path] = 'TOO_LONG';
}

export function validateDraft(d: SourceDraft): DraftErrors {
  const errors: DraftErrors = {};
  text(errors, 'name', d.name, LIMITS.name, true);
  const form = d.form;
  if (!form) return errors;
  text(errors, 'form.title', form.title, LIMITS.title, true);
  text(errors, 'form.description', form.description, LIMITS.description, false);
  text(errors, 'form.buttonText', form.buttonText, LIMITS.buttonText, true);
  if (form.fields.length === 0) errors['form.fields'] = 'FIELDS_MIN';
  if (form.fields.length > LIMITS.maxFields) errors['form.fields'] = 'FIELDS_MAX';
  const seen = new Map<string, number>();
  form.fields.forEach((f, i) => {
    text(errors, `form.fields.${i}.label`, f.label, LIMITS.label, true);
    const key = f.key.trim();
    const path = `form.fields.${i}.key`;
    if (!key) errors[path] = 'REQUIRED';
    else if (!KEY_RE.test(key)) errors[path] = 'KEY_INVALID';
    else if (key === RESERVED_KEY) errors[path] = 'KEY_RESERVED';
    else if (seen.has(key)) errors[path] = 'KEY_DUPLICATE';
    else seen.set(key, i);
  });
  return errors;
}

function toForm(form: FormDraft): LeadForm {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    buttonText: form.buttonText.trim(),
    fields: form.fields.map((f) => ({
      key: f.key.trim(),
      label: f.label.trim(),
      type: f.type,
      required: f.required,
      ...(f.mapTo ? { mapTo: f.mapTo } : {}),
    })),
  };
}

/** «Forma qo'shish» (manba 4.9): UI'dan faqat o'z formamiz yaratiladi; segment — joriy. */
export function toCreateBody(d: SourceDraft, segment: Segment): LeadSourceCreateBody {
  return {
    type: 'FORM',
    segment,
    name: d.name.trim(),
    kind: d.kind || null,
    isActive: d.isActive,
    targetStage: d.targetStage,
    defaultOwnerId: d.defaultOwnerId || null,
    ...(d.form ? { form: toForm(d.form) } : {}),
  };
}

/** Tahrir: tahrirlanadigan hamma maydon yuboriladi (backend PATCH `version` so'ramaydi). */
export function toPatchBody(d: SourceDraft): LeadSourcePatchBody {
  return {
    name: d.name.trim(),
    kind: d.kind || null,
    isActive: d.isActive,
    targetStage: d.targetStage,
    defaultOwnerId: d.defaultOwnerId || null,
    ...(d.form ? { form: toForm(d.form) } : {}),
  };
}

/** Backend `VALIDATION_ERROR.details.fields` → konstruktor xatolari (yo'llar bir xil shaklda). */
export function draftErrorsFromDetails(details: unknown): DraftErrors {
  const out: DraftErrors = {};
  if (typeof details !== 'object' || details === null) return out;
  const fields = (details as { fields?: unknown }).fields;
  if (typeof fields !== 'object' || fields === null) return out;
  for (const path of Object.keys(fields)) out[path] = 'SERVER';
  return out;
}

/**
 * Mas'ul bo'la oladigan xodimlar: backend `assertOwnerValid` / `roleCanOwn` qoidasi bilan bir xil
 * (rol segmenti manba segmentiga mos yoki `clients.readAll` ruxsati bor). Rol nomi bilan emas,
 * shared'dagi rol → segment / ruxsat jadvallari orqali (F.2.2).
 */
export function eligibleOwners<T extends { role: Role; isActive: boolean }>(
  users: readonly T[],
  segment: Segment,
): T[] {
  return users.filter(
    (u) =>
      u.isActive &&
      (ROLE_SEGMENT[u.role] === segment || ROLE_PERMISSIONS[u.role].has('clients.readAll')),
  );
}

export type MapTarget = { value: string; labelKey: string; label?: string };

/**
 * «CRM'da qayerga yoziladi» (1.11.1 `mapTo`): Ism, Telefon, Mashina, Viloyat, Izoh, Saqlamaslik
 * va manba segmentiga tegishli mijoz maydonlari (`custom:{id}`). O'chirilgan maydonga bog'langan
 * qiymat ham ro'yxatda qoladi — select bo'sh ko'rinmasin.
 */
export function mapTargets(
  customFields: readonly CustomField[],
  segment: Segment,
  current: readonly string[] = [],
): MapTarget[] {
  const base: MapTarget[] = [
    { value: '', labelKey: 'mapTo.auto' },
    ...FORM_MAP_TARGETS.map((v) => ({ value: v, labelKey: `mapTo.${v}` })),
  ];
  const custom = customFields
    .filter((f) => f.segment === null || f.segment === segment)
    .map((f) => ({ value: `custom:${f.id}`, labelKey: 'mapTo.custom', label: f.name }));
  const known = new Set([...base, ...custom].map((t) => t.value));
  const missing = [...new Set(current.filter((v) => v && !known.has(v)))].map((v) => ({
    value: v,
    labelKey: 'mapTo.deleted',
  }));
  return [...base, ...custom, ...missing];
}
