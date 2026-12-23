import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Card, CountUp, Segmented, Tabs } from '@/ui';
import { setExitAnimationForTests } from './presence';

/** jsdom'da layout yo'q: tanlangan elementga o'lcham beramiz (indikator o'lchanishi uchun). */
function fakeLayout() {
  const w = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.getAttribute('role') === 'tab' || this.getAttribute('role') === 'radio' ? 60 : 0;
  });
  const l = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return [...(this.parentElement?.children ?? [])].indexOf(this) * 80;
  });
  return () => {
    w.mockRestore();
    l.mockRestore();
  };
}

afterEach(() => setExitAnimationForTests(null));

describe('B6 harakat', () => {
  it('Tabs: bitta indikator tanlangan tabga o‘lchanadi va tanlov bilan suriladi', async () => {
    const restore = fakeLayout();
    function Demo() {
      const [v, setV] = useState<'a' | 'b'>('a');
      return (
        <Tabs
          label="Bo‘limlar"
          value={v}
          onChange={setV}
          items={[
            { value: 'a', label: 'Bir' },
            { value: 'b', label: 'Ikki' },
          ]}
        />
      );
    }
    render(<Demo />);
    const list = screen.getByRole('tablist');
    expect(list).toHaveAttribute('data-ind');
    expect(list.style.getPropertyValue('--ind-x')).toBe('0px');
    expect(list.style.getPropertyValue('--ind-w')).toBe('60');
    await userEvent.click(screen.getByRole('tab', { name: 'Ikki' }));
    expect(list.style.getPropertyValue('--ind-x')).toBe('80px');
    restore();
  });

  it('Segmented: «thumb» tanlangan variantga suriladi; o‘lcham yo‘q bo‘lsa indikator yo‘q', async () => {
    function Demo() {
      const [v, setV] = useState<'d' | 'w'>('d');
      return (
        <Segmented
          label="Davr"
          value={v}
          onChange={setV}
          options={[
            { value: 'd', label: 'Kun' },
            { value: 'w', label: 'Hafta' },
          ]}
        />
      );
    }
    const { unmount } = render(<Demo />);
    expect(screen.getByRole('radiogroup')).not.toHaveAttribute('data-ind');
    unmount();
    const restore = fakeLayout();
    render(<Demo />);
    const group = screen.getByRole('radiogroup');
    await userEvent.click(screen.getByRole('radio', { name: 'Hafta' }));
    expect(group).toHaveAttribute('data-ind');
    expect(group.style.getPropertyValue('--ind-x')).toBe('80px');
    restore();
  });

  it('CountUp: test/reduced-motion da darhol yakuniy qiymat (formatlangan)', () => {
    render(<CountUp value={1234} format={(n) => `${n} ta`} />);
    expect(screen.getByText('1234 ta')).toBeInTheDocument();
  });

  it('CountUp: harakat yoqilganda 0 dan qiymatgacha sanaydi', () => {
    setExitAnimationForTests(true);
    let now = 0;
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
    render(<CountUp value={100} />);
    expect(screen.getByText('0')).toBeInTheDocument();
    const step = (t: number) =>
      act(() => {
        now = t;
        frames.splice(0).forEach((cb) => cb(t));
      });
    // rAF vaqti boshlanishdan oldin bo'lsa ham «-0» chiqmaydi
    step(-10);
    expect(screen.getByText('0')).toBeInTheDocument();
    step(300);
    const mid = Number(screen.getByText(/^\d+$/).textContent);
    expect(mid).toBeGreaterThan(50);
    expect(mid).toBeLessThan(100);
    step(700);
    expect(screen.getByText('100')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('Card interactive — data-interactive belgisi', () => {
    render(
      <Card interactive aria-label="KPI">
        x
      </Card>,
    );
    expect(screen.getByLabelText('KPI')).toHaveAttribute('data-interactive');
  });
});
