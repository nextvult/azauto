/**
 * Menyu: portal (A-01), Tab bilan yopilish (A-07), joylashuv va oyna yopilgach fokus qaytishi (A-03).
 * Brauzerdagi haqiqiy joylashuv (transform'li ajdod ichida) puppeteer skriptida tekshiriladi.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { TestI18n } from '@/test';
import { Button, Dialog, Menu } from '@/ui';
import { placeList } from './placement';

const wrap = (ui: React.ReactNode) => render(<TestI18n>{ui}</TestI18n>);

const items = (onA = () => {}) => [
  { key: 'a', label: 'Birinchi', onSelect: onA },
  { key: 'b', label: 'Ikkinchi', onSelect: () => {} },
];

describe('Menu', () => {
  it("ro'yxat body'ga portal orqali chiziladi (transform'li ajdod ichida ham fixed to'g'ri)", async () => {
    const user = userEvent.setup();
    wrap(
      <div data-testid="card" style={{ transform: 'translateY(0)' }}>
        <Menu trigger="…" label="Amallar" items={items()} />
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Amallar' }));
    const list = screen.getByRole('menu', { name: 'Amallar' });
    expect(screen.getByTestId('card')).not.toContainElement(list);
    expect(list.parentElement).toBe(document.body);
    expect(list.style.position).toBe('fixed');
    expect(screen.getByRole('menuitem', { name: 'Birinchi' })).toHaveFocus();
  });

  it("ro'yxat ichiga bosish uni yopmaydi, tashqariga bosish yopadi", async () => {
    const user = userEvent.setup();
    wrap(
      <>
        <Menu trigger="…" label="Amallar" items={items()} />
        <button>Tashqi</button>
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Amallar' }));
    await user.pointer({ keys: '[MouseLeft>]', target: screen.getByRole('menu') });
    await user.pointer({ keys: '[/MouseLeft]' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tashqi' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('Tab menyuni yopadi va fokus tugmadan keyingi elementga o`tadi (A-07)', async () => {
    const user = userEvent.setup();
    wrap(
      <>
        <Menu trigger="…" label="Amallar" items={items()} />
        <button>Keyingi</button>
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Amallar' }));
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Ikkinchi' })).toHaveFocus();
    await user.tab();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Amallar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Keyingi' })).toHaveFocus();
  });

  it('band ochgan oyna yopilganda fokus menyu tugmasiga qaytadi (A-03)', async () => {
    const user = userEvent.setup();
    function Demo() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Menu trigger="…" label="Amallar" items={items(() => setOpen(true))} />
          <Dialog open={open} onClose={() => setOpen(false)} title="Oyna">
            <Button>Saqlash</Button>
          </Dialog>
        </>
      );
    }
    wrap(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Amallar' }));
    await user.click(screen.getByRole('menuitem', { name: 'Birinchi' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Amallar' })).toHaveFocus();
  });

  it("ochgan element yo'qolsa fokus <body> ga emas, mantiqiy konteynerga qaytadi (A-03)", async () => {
    const user = userEvent.setup();
    function Demo() {
      const [open, setOpen] = useState(false);
      const [row, setRow] = useState(true);
      return (
        <main tabIndex={-1} data-testid="main">
          <section>{row && <button onClick={() => setOpen(true)}>Qabul qilish</button>}</section>
          <Dialog
            open={open}
            onClose={() => {
              setRow(false);
              setOpen(false);
            }}
            title="Oyna"
          >
            <Button>Saqlash</Button>
          </Dialog>
        </main>
      );
    }
    wrap(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Qabul qilish' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Qabul qilish' })).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByTestId('main')).toHaveFocus();
  });
});

describe('placeList', () => {
  const button = (top: number, bottom: number, right = 300) =>
    ({
      getBoundingClientRect: () => ({ top, bottom, right, left: right - 32 }),
    }) as unknown as HTMLElement;
  const list = (h: number, w = 200) =>
    ({
      scrollHeight: h,
      offsetHeight: h,
      clientHeight: h,
      offsetWidth: w,
    }) as unknown as HTMLElement;

  it("pastda joy bo'lsa tugma ostida", () => {
    window.innerHeight = 800;
    window.innerWidth = 1440;
    expect(placeList(button(100, 132), list(300))).toMatchObject({ top: 136, left: 100 });
  });

  it("pastda sig'masa tepaga ochiladi", () => {
    window.innerHeight = 800;
    expect(placeList(button(650, 682), list(400))).toMatchObject({ top: 650 - 4 - 400 });
  });

  it("ikkala tomonga ham sig'masa kattaroq tomonda, balandligi cheklanadi (390 px telefon)", () => {
    window.innerHeight = 700;
    window.innerWidth = 390;
    const s = placeList(button(200, 232, 380), list(900));
    expect(s.top).toBe(236);
    expect(s.maxHeight).toBe(700 - 232 - 4 - 8);
    expect(s.left).toBe(380 - 200);
  });
});
