import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { TestI18n } from '@/test';
import { Badge, Chip, Drawer, PageTabs, Section, StatCard } from '@/ui';

describe('ui: sahifa bloklari', () => {
  it('PageTabs: havolalar, faoli aria-current, sanoq', () => {
    const router = createMemoryRouter(
      [
        {
          path: '*',
          element: (
            <PageTabs
              label="Bo'limlar"
              items={[
                { to: '/staff', label: 'Xodimlar' },
                { to: '/payroll', label: 'Oylik', count: 3, countTone: 'attention' },
              ]}
            />
          ),
        },
      ],
      { initialEntries: ['/payroll'] },
    );
    render(<RouterProvider router={router} />);
    const nav = screen.getByRole('navigation', { name: "Bo'limlar" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Oylik/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Xodimlar' })).not.toHaveAttribute('aria-current');
    expect(screen.getByText('3')).toHaveAttribute('data-tone', 'attention');
  });

  it('PageTabs: tab bosilib sahifa (va tablar) qayta mount bo`lsa fokus o`sha tabga qaytadi', async () => {
    const tabs = (
      <PageTabs
        label="Analitika bo'limlari"
        items={[
          { to: '/a', label: 'Savdo' },
          { to: '/b', label: 'Voronka' },
        ]}
      />
    );
    // Har marshrut o'z PageTabs nusxasini chizadi (alohida sahifa) — o'tishda qayta mount.
    const router = createMemoryRouter(
      [
        { path: '/a', element: <section key="a">{tabs}</section> },
        { path: '/b', element: <div key="b">{tabs}</div> },
      ],
      { initialEntries: ['/a'] },
    );
    render(<RouterProvider router={router} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: 'Voronka' }));
    expect(router.state.location.pathname).toBe('/b');
    const link = screen.getByRole('link', { name: 'Voronka' });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveFocus();
  });

  it('Section: h3, izoh, amallar, oyoq; StatCard qiymat va birlik', () => {
    render(
      <>
        <Section
          title="Vazifalar"
          titleId="s1"
          hint="izoh"
          actions={<button>Qo'shish</button>}
          footer="oyoq"
        >
          tana
        </Section>
        <StatCard label="Sotuv" value="2 495 000" unit="so'm" footer="4 ta" tone="attention" />
      </>,
    );
    expect(screen.getByRole('region', { name: 'Vazifalar' })).toHaveTextContent('tana');
    expect(screen.getByText('izoh')).toBeInTheDocument();
    expect(screen.getByText("so'm").parentElement).toHaveAttribute('data-tone', 'attention');
  });

  it('Chip: aria-pressed va sanoq; Badge dot/primary', async () => {
    const onClick = vi.fn();
    render(
      <>
        <Chip pressed count={5} onClick={onClick}>
          Yangi
        </Chip>
        <Badge tone="primary" dot>
          Faol
        </Badge>
      </>,
    );
    const chip = screen.getByRole('button', { name: /Yangi/ });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(chip);
    expect(onClick).toHaveBeenCalled();
    const badge = screen.getByText('Faol');
    expect(badge).toHaveAttribute('data-tone', 'primary');
    expect(badge).toHaveAttribute('data-dot');
  });

  it("Drawer: o'ngdan panel, headerExtra, Esc yopadi", async () => {
    function Demo() {
      const [open, setOpen] = useState(true);
      return (
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Tovar"
          headerExtra={<span>Dona</span>}
        >
          ichi
        </Drawer>
      );
    }
    render(
      <TestI18n>
        <Demo />
      </TestI18n>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Tovar' });
    expect(dialog).toHaveAttribute('data-placement', 'right');
    expect(dialog).toHaveStyle({ maxWidth: '480px' });
    expect(screen.getByText('Dona')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
