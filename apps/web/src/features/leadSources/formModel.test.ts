import { DEFAULT_LEAD_FORM, leadSourceCreateBody } from '@azauto/shared';
import { describe, expect, it } from 'vitest';
import { makeCustomField } from '@/test';
import {
  addField,
  draftErrorsFromDetails,
  draftFromSource,
  eligibleOwners,
  mapTargets,
  moveField,
  newFormDraft,
  nextFieldKey,
  removeField,
  toCreateBody,
  toPatchBody,
  updateField,
  validateDraft,
} from './formModel';
import { makeLeadSource, makeOwner } from './testing/factories';

describe('formModel', () => {
  it('yangi forma standart ko‘rinishi shared DEFAULT_LEAD_FORM dan', () => {
    const d = newFormDraft();
    expect(d.form?.title).toBe(DEFAULT_LEAD_FORM.title);
    expect(d.form?.fields.map((f) => f.key)).toEqual(['name', 'phone', 'vehicle']);
    expect(d.targetStage).toBe('DEFAULT');
  });

  it("savol qo'shish: takrorlanmaydigan kalit, oxiriga", () => {
    const form = newFormDraft().form!;
    const next = addField(updateField(form, 0, { key: 'field4' }));
    expect(next.fields.at(-1)?.key).toBe('field5');
    expect(nextFieldKey([])).toBe('field1');
  });

  it('tartib: chegarada o‘zgarmaydi, o‘rtada almashadi', () => {
    const form = newFormDraft().form!;
    expect(moveField(form, 0, -1)).toBe(form);
    expect(moveField(form, 2, 1)).toBe(form);
    expect(moveField(form, 2, -1).fields.map((f) => f.key)).toEqual(['name', 'vehicle', 'phone']);
    expect(removeField(form, 0).fields.map((f) => f.key)).toEqual(['phone', 'vehicle']);
  });

  it('validatsiya: shared leadFormSchema chegaralari bilan bir xil', () => {
    const d = newFormDraft();
    expect(validateDraft(d)).toEqual({ name: 'REQUIRED' });
    const form = d.form!;
    const bad = {
      ...d,
      name: 'x'.repeat(101),
      form: {
        ...form,
        title: ' ',
        buttonText: 'y'.repeat(51),
        fields: [
          { ...form.fields[0]!, key: '1abc' },
          { ...form.fields[1]!, key: 'website' },
          { ...form.fields[2]!, key: 'name', label: '' },
        ],
      },
    };
    expect(validateDraft(bad)).toEqual({
      name: 'TOO_LONG',
      'form.title': 'REQUIRED',
      'form.buttonText': 'TOO_LONG',
      'form.fields.0.key': 'KEY_INVALID',
      'form.fields.1.key': 'KEY_RESERVED',
      'form.fields.2.label': 'REQUIRED',
    });
    expect(
      validateDraft({
        ...d,
        name: 'a',
        form: { ...form, fields: [form.fields[0]!, { ...form.fields[1]!, key: 'name' }] },
      }),
    ).toEqual({ 'form.fields.1.key': 'KEY_DUPLICATE' });
    expect(validateDraft({ ...d, name: 'a', form: { ...form, fields: [] } })).toEqual({
      'form.fields': 'FIELDS_MIN',
    });
  });

  it("tana: shared sxemadan o'tadi; bo'sh mapTo yuborilmaydi; bo'sh mas'ul → null", () => {
    const d = { ...newFormDraft(), name: '  Sayt  ' };
    const form = addField(d.form!);
    const body = toCreateBody({ ...d, form: updateField(form, 3, { label: 'Izoh' }) }, 'WHOLESALE');
    expect(leadSourceCreateBody.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ name: 'Sayt', segment: 'WHOLESALE', defaultOwnerId: null });
    expect(body.form?.fields[3]).toEqual({
      key: 'field4',
      label: 'Izoh',
      type: 'TEXT',
      required: false,
    });
  });

  it('kanal manbasi: forma yo‘q, PATCH tanasida form kaliti yo‘q', () => {
    const src = makeLeadSource({ type: 'CHANNEL', channel: 'TELEGRAM', form: null, kind: 'OLX' });
    const d = draftFromSource(src);
    expect(d.form).toBeNull();
    expect(toPatchBody(d)).not.toHaveProperty('form');
    expect(toPatchBody(d).kind).toBe('OLX');
  });

  it("server details.fields → yo'llar", () => {
    expect(draftErrorsFromDetails({ fields: { name: ['X'], 'form.title': ['Y'] } })).toEqual({
      name: 'SERVER',
      'form.title': 'SERVER',
    });
    expect(draftErrorsFromDetails(null)).toEqual({});
    expect(draftErrorsFromDetails({ fields: 'x' })).toEqual({});
  });

  it("mas'ul: rol segmenti mos yoki clients.readAll; nofaol chiqmaydi", () => {
    const op = makeOwner({ role: 'OPERATOR' });
    const wm = makeOwner({ role: 'WHOLESALE_MANAGER' });
    const admin = makeOwner({ role: 'ADMIN' });
    const off = makeOwner({ role: 'OPERATOR', isActive: false });
    expect(eligibleOwners([op, wm, admin, off], 'RETAIL')).toEqual([op, admin]);
    expect(eligibleOwners([op, wm, admin], 'WHOLESALE')).toEqual([wm, admin]);
  });

  it("mapTo ro'yxati: segment maydonlari va o'chirilgan maydon", () => {
    const both = makeCustomField({ segment: null, name: 'A' });
    const ws = makeCustomField({ segment: 'WHOLESALE', name: 'B' });
    const values = mapTargets([both, ws], 'RETAIL', ['custom:gone', '']).map((t) => t.value);
    expect(values).toContain(`custom:${both.id}`);
    expect(values).not.toContain(`custom:${ws.id}`);
    expect(values.at(-1)).toBe('custom:gone');
    expect(values[0]).toBe('');
  });
});
