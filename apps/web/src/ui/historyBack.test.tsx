import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestI18n } from '@/test';
import { setViewportWidth } from '@/test/polyfills';
import { Dialog } from '@/ui';
import { setNavigationProbe } from './historyBack';

/** jsdom'da `history.back()` `popstate` ni asinxron chiqaradi — kelguncha kutamiz. */
function nextPop(): Promise<void> {
  return new Promise((resolve) =>
    window.addEventListener('popstate', () => resolve(), { once: true }),
  );
}

async function pressBack(): Promise<void> {
  const pop = nextPop();
  window.history.back();
  await act(() => pop);
}

/** Yopilgandan keyingi `go(-n)` (setTimeout 0) va uning `popstate` i tugashini kutish. */
async function settle(): Promise<void> {
  await act(() => new Promise((r) => setTimeout(r, 30)));
}

function Sheets({ dirty = false }: { dirty?: boolean }) {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <TestI18n>
      <button type="button" onClick={() => setOuter(true)}>
        Ochish
      </button>
      <Dialog open={outer} onClose={() => setOuter(false)} title="Tashqi" dirty={dirty}>
        <button type="button" onClick={() => setInner(true)}>
          Ichki
        </button>
      </Dialog>
      <Dialog open={inner} onClose={() => setInner(false)} title="Ichki oyna">
        <p>ichki</p>
      </Dialog>
    </TestI18n>
  );
}

describe('B4: telefonda «Orqaga» oynani yopadi (ui/historyBack)', () => {
  let startLength = 0;
  beforeEach(() => {
    setViewportWidth(390);
    startLength = window.history.length;
  });
  afterEach(() => setNavigationProbe(null));

  it('ochilganda tarixga belgi qo‘yiladi, «Orqaga» oynani yopadi, sahifa o‘zgarmaydi', async () => {
    const user = userEvent.setup();
    render(<Sheets />);
    const href = window.location.href;
    await user.click(screen.getByRole('button', { name: 'Ochish' }));
    expect(screen.getByRole('dialog', { name: 'Tashqi' })).toBeInTheDocument();
    expect(window.history.length).toBe(startLength + 1);

    await pressBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.href).toBe(href);
  });

  it('✕ bilan yopilsa o‘z yozuvini olib tashlaydi (bir marta qaytadi)', async () => {
    const user = userEvent.setup();
    render(<Sheets />);
    const before = window.history.state as unknown;
    await user.click(screen.getByRole('button', { name: 'Ochish' }));
    expect(window.history.state).toHaveProperty('__azSheet');

    const pop = nextPop();
    await user.click(screen.getByRole('button', { name: 'Yopish' }));
    await act(() => pop);
    expect(window.history.state).toEqual(before);
    await settle();
    expect(window.history.state).toEqual(before); // ikkinchi marta qaytilmadi
  });

  it('ichma-ich: «Orqaga» faqat ustkisini yopadi, ikkinchisi tashqisini', async () => {
    const user = userEvent.setup();
    render(<Sheets />);
    await user.click(screen.getByRole('button', { name: 'Ochish' }));
    await user.click(screen.getByRole('button', { name: 'Ichki' }));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);

    await pressBack();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Ichki oyna' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('dialog', { name: 'Tashqi' })).toBeInTheDocument();

    await pressBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('saqlanmagan forma: «Orqaga» tasdiq so‘raydi, oyna ochiq qoladi va belgisi qaytadi', async () => {
    const user = userEvent.setup();
    render(<Sheets dirty />);
    await user.click(screen.getByRole('button', { name: 'Ochish' }));
    await pressBack();
    await settle();
    expect(screen.getByRole('dialog', { name: 'Tashqi' })).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: /saqlanmagan/i })).toBeInTheDocument();
    expect(window.history.state).toHaveProperty('__azSheet');
  });

  it('router navigatsiya qilayotganda qaytmaydi; yangi yozuv qo‘shilgan bo‘lsa umuman qaytmaydi', async () => {
    let busy = true;
    const subs = new Set<() => void>();
    setNavigationProbe({
      busy: () => busy,
      subscribe: (cb) => {
        subs.add(cb);
        return () => subs.delete(cb);
      },
    });
    const user = userEvent.setup();
    render(<Sheets />);
    await user.click(screen.getByRole('button', { name: 'Ochish' }));
    await user.click(screen.getByRole('button', { name: 'Yopish' }));
    await settle();
    // Router «havola bosildi» deb yangi yozuv qo'shadi va bo'shaydi.
    window.history.pushState({ key: 'yangi' }, '');
    busy = false;
    for (const cb of subs) cb();
    await settle();
    expect(window.history.state).toEqual({ key: 'yangi' });
  });

  it('kompyuterda tarixga tegmaydi', async () => {
    setViewportWidth(1280);
    const user = userEvent.setup();
    render(<Sheets />);
    await user.click(screen.getByRole('button', { name: 'Ochish' }));
    expect(window.history.length).toBe(startLength);
    expect(window.history.state).not.toHaveProperty('__azSheet');
  });
});
