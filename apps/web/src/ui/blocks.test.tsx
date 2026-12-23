/** Dizayn tizimi B2 (docs/dizayn-tizimi.md §4): Segmented, FilterBar, Card, Avatar, ListRow. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { TestI18n } from '@/test';
import { Avatar, Card, Chip, EmptyState, FilterBar, Input, ListRow, Segmented, Table } from '@/ui';
import { avatarInitials } from './avatarInitials';

const wrap = (ui: React.ReactNode) =>
  render(
    <TestI18n>
      <MemoryRouter>{ui}</MemoryRouter>
    </TestI18n>,
  );

describe('Segmented (§4.7)', () => {
  function Demo({ onChange }: { onChange?: (v: string) => void }) {
    const [v, setV] = useState<'retail' | 'wholesale' | 'all'>('retail');
    return (
      <Segmented
        label="Savdo turi"
        value={v}
        onChange={(next) => {
          setV(next);
          onChange?.(next);
        }}
        options={[
          { value: 'retail', label: 'Dona', count: 3 },
          { value: 'wholesale', label: 'Optom' },
          { value: 'all', label: 'Hammasi', disabled: true },
        ]}
      />
    );
  }

  it('radiogroup + radio: tanlangani aria-checked, bosish va strelkalar bilan almashadi', async () => {
    const onChange = vi.fn();
    wrap(<Demo onChange={onChange} />);
    const group = screen.getByRole('radiogroup', { name: 'Savdo turi' });
    expect(group).toBeInTheDocument();
    const retail = screen.getByRole('radio', { name: /Dona/ });
    const wholesale = screen.getByRole('radio', { name: 'Optom' });
    expect(retail).toHaveAttribute('aria-checked', 'true');
    expect(wholesale).toHaveAttribute('aria-checked', 'false');
    // Fokus faqat tanlangan variantda (roving tabindex)
    expect(retail).toHaveAttribute('tabindex', '0');
    expect(wholesale).toHaveAttribute('tabindex', '-1');

    await userEvent.click(wholesale);
    expect(onChange).toHaveBeenLastCalledWith('wholesale');
    expect(wholesale).toHaveAttribute('aria-checked', 'true');

    // O'chiq variant o'tkazib yuboriladi: Optom → (Hammasi o'chiq) → Dona
    wholesale.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(retail).toHaveAttribute('aria-checked', 'true');
    expect(retail).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Hammasi' })).toBeDisabled();
  });
});

describe('FilterBar (§4.8)', () => {
  it('role=search, qidiruv va filtrlar; «Tozalash» faqat filtr qo‘llanganda', async () => {
    const onClear = vi.fn();
    const { rerender } = wrap(
      <FilterBar
        label="Mijozlar filtri"
        search={<Input aria-label="Qidirish" />}
        onClear={onClear}
        clearLabel="Tozalash"
        activeCount={0}
      >
        <Chip pressed={false}>Yangi</Chip>
      </FilterBar>,
    );
    const bar = screen.getByRole('search', { name: 'Mijozlar filtri' });
    expect(bar).toContainElement(screen.getByRole('textbox', { name: 'Qidirish' }));
    expect(screen.getByRole('button', { name: 'Yangi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tozalash' })).toBeNull();

    rerender(
      <TestI18n>
        <MemoryRouter>
          <FilterBar
            label="Mijozlar filtri"
            onClear={onClear}
            clearLabel="Tozalash"
            activeCount={2}
          >
            <Chip pressed>Yangi</Chip>
          </FilterBar>
        </MemoryRouter>
      </TestI18n>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tozalash' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

describe('Card (§4.5)', () => {
  it('semantik teg va ichki chet', () => {
    wrap(
      <Card as="section" aria-label="KPI" padding="sm">
        <p>Mazmun</p>
      </Card>,
    );
    const card = screen.getByRole('region', { name: 'KPI' });
    expect(card).toHaveClass('ui-card');
    expect(card).toHaveAttribute('data-padding', 'sm');
    expect(card).toHaveTextContent('Mazmun');
  });
});

describe('Avatar (§4.15)', () => {
  it('bosh harflar; yolg‘iz bo‘lsa nomli rasm, aks holda bezak', () => {
    expect(avatarInitials('Ali Valiyev')).toBe('AV');
    expect(avatarInitials('  admin ')).toBe('AD');
    expect(avatarInitials('Сергей Иванов Петрович')).toBe('СП');
    expect(avatarInitials('')).toBe('?');

    wrap(
      <>
        <Avatar name="Ali Valiyev" label="Ali Valiyev (onlayn)" online size={40} />
        <span>
          <Avatar name="Sinov Mijoz" /> Sinov Mijoz
        </span>
      </>,
    );
    const img = screen.getByRole('img', { name: 'Ali Valiyev (onlayn)' });
    expect(img).toHaveTextContent('AV');
    expect(img).toHaveAttribute('data-size', '40');
    expect(screen.queryByRole('img', { name: /Sinov/ })).toBeNull();
  });

  it('rasm bo‘lsa — rasm (alt bo‘sh, nom tashqarida)', () => {
    const { container } = wrap(<Avatar name="Ali" src="/a.png" />);
    expect(container.querySelector('img')).toHaveAttribute('src', '/a.png');
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
  });
});

describe('ListRow (§4.12)', () => {
  it('havola, tugma va oddiy qator; tanlangani aria-current', async () => {
    const onClick = vi.fn();
    wrap(
      <ul>
        <li>
          <ListRow to="/inbox/1" title="Ali Valiyev" subtitle="Salom" meta="13:52" selected />
        </li>
        <li>
          <ListRow title="Sinov Mijoz" onClick={onClick} />
        </li>
        <li>
          <ListRow title="Oddiy" />
        </li>
      </ul>,
    );
    const link = screen.getByRole('link', { name: /Ali Valiyev/ });
    expect(link).toHaveAttribute('href', '/inbox/1');
    expect(link).toHaveAttribute('aria-current', 'true');
    expect(link).toHaveTextContent('13:52');

    await userEvent.click(screen.getByRole('button', { name: 'Sinov Mijoz' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Oddiy').closest('.ui-list-row')?.tagName).toBe('DIV');
  });
});

describe('B2 qo‘shimcha (API saqlangan holda)', () => {
  it('EmptyState: standart — inline, size=page — sahifa ko‘rinishi', () => {
    wrap(
      <>
        <EmptyState title="Murojaat yo'q" />
        <EmptyState title="Hech narsa topilmadi" size="page" />
      </>,
    );
    const [inline, page] = screen.getAllByRole('status');
    expect(inline).toHaveTextContent("Murojaat yo'q");
    expect(inline).not.toHaveAttribute('data-size');
    expect(page).toHaveAttribute('data-size', 'page');
  });

  it('Table: align=end va density=compact atributlari', () => {
    wrap(
      <Table
        aria-label="Buyurtmalar"
        density="compact"
        columns={[
          { key: 'name', header: 'Nomi', cell: (r: { name: string; sum: string }) => r.name },
          { key: 'sum', header: 'Summa', align: 'end', cell: (r) => r.sum },
        ]}
        rows={[{ name: 'Kolodka', sum: '300 000' }]}
        rowKey={(r) => r.name}
      />,
    );
    const table = screen.getByRole('table', { name: 'Buyurtmalar' });
    expect(table).toHaveAttribute('data-density', 'compact');
    expect(screen.getByRole('columnheader', { name: 'Summa' })).toHaveAttribute(
      'data-align',
      'end',
    );
    expect(screen.getByRole('cell', { name: '300 000' })).toHaveAttribute('data-align', 'end');
    expect(screen.getByRole('cell', { name: 'Kolodka' })).not.toHaveAttribute('data-align');
  });
});
