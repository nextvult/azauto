import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, Link } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

function Page({ dirty }: { dirty: boolean }) {
  useUnsavedChangesGuard(dirty, 'Chiqilsinmi?');
  return (
    <>
      <Link to="/other">Boshqa</Link>
      <Link to="/form?tab=2">Shu sahifa</Link>
    </>
  );
}

function setup(dirty: boolean) {
  const router = createMemoryRouter(
    [
      { path: '/form', element: <Page dirty={dirty} /> },
      { path: '/other', element: <p>Boshqa sahifa</p> },
    ],
    { initialEntries: ['/form'] },
  );
  render(<RouterProvider router={router} />);
  return { router, user: userEvent.setup() };
}

afterEach(() => vi.restoreAllMocks());

describe('useUnsavedChangesGuard', () => {
  it("o'zgarish bor: tasdiq so'raladi, rad etilsa sahifada qoladi", async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { router, user } = setup(true);
    await user.click(screen.getByText('Boshqa'));
    expect(confirm).toHaveBeenCalledWith('Chiqilsinmi?');
    expect(router.state.location.pathname).toBe('/form');
  });

  it("tasdiqlansa o'tadi", async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { user } = setup(true);
    await user.click(screen.getByText('Boshqa'));
    expect(await screen.findByText('Boshqa sahifa')).toBeInTheDocument();
  });

  it("o'zgarish yo'q yoki faqat ?query o'zgarsa — so'ralmaydi", async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const dirty = setup(true);
    await dirty.user.click(screen.getByText('Shu sahifa'));
    expect(dirty.router.state.location.search).toBe('?tab=2');
    expect(confirm).not.toHaveBeenCalled();
  });

  it("o'zgarish bo'lsa tabni yopishda brauzer ogohlantiradi", () => {
    setup(true);
    const e = new Event('beforeunload', { cancelable: true });
    act(() => {
      window.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(true);
  });

  it("o'zgarish yo'q: hech narsa so'ralmaydi", async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { user } = setup(false);
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    await user.click(screen.getByText('Boshqa'));
    expect(await screen.findByText('Boshqa sahifa')).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });
});
