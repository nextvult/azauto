/** Kirish imkoniyati (F.15, B5): `ui/` o'ramlari ochiq holatda `axe-core` bilan tekshiriladi. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TestI18n } from '@/test';
import { findA11yViolations, formatA11y } from '@/test/axe';
import { setViewportWidth } from '@/test/polyfills';
import { Button, Checkbox, Dialog, Field, FilterBar, Input, Menu, Select } from '@/ui';

async function expectAccessible(): Promise<void> {
  const violations = await findA11yViolations();
  expect(violations, formatA11y(violations)).toEqual([]);
}

describe("Kirish imkoniyati (axe): ui o'ramlari", () => {
  it('Dialog: forma maydonlari, tugmalar', async () => {
    render(
      <TestI18n>
        <Dialog open onClose={() => {}} title="Yangi mijoz" footer={<Button>Saqlash</Button>}>
          <Field label="Ism" required>
            <Input />
          </Field>
          <Field label="Til">
            <Select options={[{ value: 'uz', label: "O'zbekcha" }]} />
          </Field>
          <Checkbox label="Bloklangan" />
        </Dialog>
      </TestI18n>,
    );
    await screen.findByRole('dialog', { name: 'Yangi mijoz' });
    await expectAccessible();
  });

  it('Menu ochiq', async () => {
    const user = userEvent.setup();
    render(
      <TestI18n>
        <Menu
          trigger="⋯"
          label="Amallar"
          items={[{ key: 'a', label: 'Tahrirlash', onSelect: () => {} }]}
        />
      </TestI18n>,
    );
    await user.click(screen.getByRole('button', { name: 'Amallar' }));
    await screen.findByRole('menu', { name: 'Amallar' });
    await expectAccessible();
  });

  it('telefon: FilterBar varag‘i ochiq', async () => {
    setViewportWidth(390);
    const user = userEvent.setup();
    render(
      <TestI18n>
        <FilterBar label="Mijozlar filtri" search={<Input aria-label="Qidiruv" />} activeCount={1}>
          <Select aria-label="Holat" options={[{ value: 'a', label: 'Faol' }]} />
        </FilterBar>
      </TestI18n>,
    );
    await user.click(screen.getByRole('button', { name: /Filtr/ }));
    await screen.findByRole('dialog');
    await expectAccessible();
  });
});
