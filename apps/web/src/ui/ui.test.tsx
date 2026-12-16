import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TestI18n } from '@/test';
import { Banner, Button, Checkbox, Dialog, Field, Input, Toaster, toast } from '@/ui';

const wrap = (ui: React.ReactNode) => render(<TestI18n>{ui}</TestI18n>);

describe('ui o’ramlari (F.1.2)', () => {
  it('F.10.1: Button loading — band, aria-busy, onClick e’tiborsiz', async () => {
    const onClick = vi.fn();
    const { rerender } = wrap(
      <Button loading onClick={onClick}>
        Saqla
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Saqla' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();

    rerender(
      <TestI18n>
        <Button onClick={onClick}>Saqla</Button>
      </TestI18n>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Saqla' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('Field: xato matni aria-describedby va aria-invalid bilan', () => {
    wrap(
      <Field label="Login" error="Majburiy maydon" hint="Kichik harf">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Login');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Majburiy maydon Kichik harf');
    expect(screen.getByRole('alert')).toHaveTextContent('Majburiy maydon');
  });

  it('F.12.5: Dialog Esc bilan yopiladi, ichma-ich bo’lsa faqat ustkisi', async () => {
    function Nested() {
      const [outer, setOuter] = useState(true);
      const [inner, setInner] = useState(true);
      return (
        <>
          <Dialog open={outer} onClose={() => setOuter(false)} title="Tashqi">
            <p>tashqi</p>
          </Dialog>
          <Dialog open={inner} onClose={() => setInner(false)} title="Ichki">
            <p>ichki</p>
          </Dialog>
        </>
      );
    }
    wrap(<Nested />);
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    expect(screen.getByRole('dialog', { name: 'Ichki' })).toHaveAttribute('aria-modal', 'true');

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Ichki' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Tashqi' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Dialog yopish tugmasi i18n nomi bilan', async () => {
    const onClose = vi.fn();
    wrap(
      <Dialog open onClose={onClose} title="Oyna">
        <p>x</p>
      </Dialog>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Yopish' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('Dialog: Tab/Shift+Tab oyna ichida aylanadi (fokus tuzog‘i), yopilganda fokus qaytadi', async () => {
    const user = userEvent.setup();
    function Demo() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Ochish</button>
          <button>Orqadagi</button>
          <Dialog open={open} onClose={() => setOpen(false)} title="Oyna">
            <Input aria-label="Ism" />
            <Button>Saqlash</Button>
          </Dialog>
        </>
      );
    }
    wrap(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Ochish' }));
    expect(screen.getByRole('textbox', { name: 'Ism' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Saqlash' })).toHaveFocus();
    await user.tab(); // oxirgisidan — birinchisiga («×»)
    expect(screen.getByRole('button', { name: 'Yopish' })).toHaveFocus();
    await user.tab({ shift: true }); // birinchisidan — oxirgisiga
    expect(screen.getByRole('button', { name: 'Saqlash' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ochish' })).toHaveFocus();
  });

  it('Dialog dirty: Esc, fon va «×» bitta yo‘ldan — avval tasdiq, keyin yopiladi', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    wrap(
      <Dialog open dirty onClose={onClose} title="Forma">
        <Input aria-label="Ism" />
      </Dialog>,
    );
    // Esc → tasdiq; «Davom etish» → forma ochiq qoladi
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: "O'zgarishlar saqlanmagan" })).toBeInTheDocument();
    await user.keyboard('{Escape}'); // tasdiqning o'zini yopadi (stek), forma qoladi
    expect(
      screen.queryByRole('dialog', { name: "O'zgarishlar saqlanmagan" }),
    ).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // «×» → tasdiq → «Davom etish»
    await user.click(
      within(screen.getByRole('dialog', { name: 'Forma' })).getByRole('button', { name: 'Yopish' }),
    );
    await user.click(screen.getByRole('button', { name: 'Davom etish' }));
    expect(onClose).not.toHaveBeenCalled();
    // Fon → tasdiq → «Yopish»
    await user.pointer({
      keys: '[MouseLeft]',
      target: document.querySelector('.ui-dialog-overlay')!,
    });
    const confirm = screen.getByRole('dialog', { name: "O'zgarishlar saqlanmagan" });
    // Footer'dagi «Yopish» (sarlavhadagi «×» ham shu nomda, lekin matnsiz).
    await user.click(within(confirm).getByText('Yopish', { selector: 'button' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Dialog dirty=false: Esc darhol yopadi', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    wrap(
      <Dialog open onClose={onClose} title="Forma">
        <Input aria-label="Ism" />
      </Dialog>,
    );
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Toast: xato — alert, muvaffaqiyat — status, vaqt o’tib yopiladi', () => {
    vi.useFakeTimers();
    wrap(<Toaster />);
    act(() => {
      toast.error('Xato bo’ldi');
      toast.success('Saqlandi');
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Xato bo’ldi');
    expect(screen.getByRole('status')).toHaveTextContent('Saqlandi');
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("Toast: bir vaqtda ko'pi bilan 3 ta, qolgani navbatda; yopilgach navbatdagisi chiqadi", () => {
    vi.useFakeTimers();
    wrap(<Toaster />);
    act(() => {
      for (let i = 1; i <= 5; i++) toast.info(`Xabar ${i}`, { durationMs: 1000 * i });
    });
    const texts = () => screen.getAllByRole('status').map((e) => e.textContent);
    expect(texts()).toEqual(['Xabar 1', 'Xabar 2', 'Xabar 3']);
    act(() => {
      vi.advanceTimersByTime(1000); // 1-si yopiladi → 4-si chiqadi (o'z vaqti shundan boshlanadi)
    });
    expect(texts()).toEqual(['Xabar 2', 'Xabar 3', 'Xabar 4']);
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });

  it('Toast: bir xil matn ketma-ket ikki marta — bitta toast (vaqti yangilanadi)', () => {
    vi.useFakeTimers();
    wrap(<Toaster />);
    act(() => {
      toast.success('Sizga biriktirildi');
    });
    act(() => {
      vi.advanceTimersByTime(4000);
      toast.success('Sizga biriktirildi');
    });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(4000); // birinchisidan 8 s, ikkinchisidan 4 s — hali ko'rinadi
    });
    expect(screen.getByRole('status')).toHaveTextContent('Sizga biriktirildi');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("Toast: 3 ta ma'lumot ko'rinib turganda xato navbatda qolmaydi", () => {
    vi.useFakeTimers();
    wrap(<Toaster />);
    act(() => {
      toast.info('A');
      toast.info('B');
      toast.info('C');
      toast.error('Xato bo’ldi');
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Xato bo’ldi');
    expect(screen.getAllByRole('status').map((e) => e.textContent)).toEqual(['B', 'C']);
  });

  it('Toast: pastdagi panel (data-toast-avoid) bo‘lsa uning ustiga ko‘tariladi (G-12)', () => {
    vi.useFakeTimers();
    const bar = document.createElement('div');
    bar.setAttribute('data-toast-avoid', '');
    const h = window.innerHeight;
    bar.getBoundingClientRect = () =>
      ({ top: h - 60, bottom: h - 10, height: 50, left: 0, right: 100, width: 100 }) as DOMRect;
    document.body.append(bar);
    const { container } = wrap(<Toaster />);
    act(() => {
      toast.success('Saqlandi');
    });
    expect(container.querySelector<HTMLElement>('.ui-toaster')!.style.bottom).toBe('68px');
    bar.remove();
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
  });

  it('Banner: danger — alert, yopish tugmasi ixtiyoriy', async () => {
    const onClose = vi.fn();
    wrap(
      <>
        <Banner tone="danger">Majburiy</Banner>
        <Banner tone="info" onClose={onClose}>
          Yangi versiya
        </Banner>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Majburiy');
    expect(screen.getAllByRole('button', { name: 'Yopish' })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Yopish' }));
    expect(onClose).toHaveBeenCalled();
  });
  it('Checkbox appearance="switch": rol checkbox, nom label’dan, bosilganda almashadi', async () => {
    function Demo() {
      const [on, setOn] = useState(false);
      return (
        <Checkbox
          appearance="switch"
          label="Qorong‘i fon"
          checked={on}
          onChange={() => setOn((v) => !v)}
        />
      );
    }
    const { container } = wrap(<Demo />);
    const box = screen.getByRole('checkbox', { name: 'Qorong‘i fon' });
    expect(box).not.toBeChecked();
    expect(container.querySelector('.ui-switch-track')).toHaveAttribute('aria-hidden', 'true');
    await userEvent.click(screen.getByText('Qorong‘i fon'));
    expect(box).toBeChecked();
    box.focus();
    await userEvent.keyboard(' ');
    expect(box).not.toBeChecked();
  });
});
