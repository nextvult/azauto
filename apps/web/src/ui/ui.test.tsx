import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TestI18n } from '@/test';
import { Banner, Button, Dialog, Field, Input, Toaster, toast } from '@/ui';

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
});
