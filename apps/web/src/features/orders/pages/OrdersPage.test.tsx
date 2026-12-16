import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAuthStore } from '@/auth/authStore';
import { makeUser, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { formatSum } from '../calc';
import { DEMO_CATALOG, DEMO_ORDERS } from '../demo';
import { clearSavedDraft, loadSavedDraft, saveDraft } from '../draft';
import { ordersRoutes } from '../routes';
import { orderClientHandlers, TEST_CLIENT } from '../testing/handlers';

const routeTree = ordersRoutes.map((r) => ({ ...r, path: `/${r.path}` }));

function rows() {
  return within(screen.getByRole('table')).getAllByRole('row').slice(1);
}

describe('OrdersPage', () => {
  it('namuna belgisi, filtrlar va qator tafsiloti', async () => {
    const { user } = renderRoutes(routeTree, { route: '/orders' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Buyurtmalar' })).toBeVisible();
    expect(screen.getByText("Namuna ma'lumot")).toBeVisible();
    await waitFor(() => expect(rows()).toHaveLength(DEMO_ORDERS.length));

    const delivered = DEMO_ORDERS.filter((o) => o.status === 'delivered').length;
    await user.click(screen.getByRole('button', { name: new RegExp(`^Berildi\\s*${delivered}`) }));
    expect(rows()).toHaveLength(delivered);
    await user.click(screen.getByRole('button', { name: /^Hammasi/ }));

    // Jarayondagi buyurtma: tafsilot oynasi va «Mijozga berildi».
    const open = DEMO_ORDERS.find((o) => o.status === 'inProgress')!;
    await user.click(screen.getByRole('button', { name: `Buyurtma ${open.id} tafsiloti` }));
    const drawer = await screen.findByRole('dialog', { name: new RegExp(`Buyurtma ${open.id}`) });
    await user.click(within(drawer).getByRole('button', { name: 'Mijozga berildi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const row = screen
      .getByRole('button', { name: `Buyurtma ${open.id} tafsiloti` })
      .closest('tr')!;
    expect(within(row).getByText('Berildi')).toBeVisible();
  });
});

describe('NewOrderPage (bosqichma-bosqich)', () => {
  beforeEach(() => clearSavedDraft());

  const product = DEMO_CATALOG.products.find(
    (p) => p.mode === 'retail' && p.models.includes('Cobalt'),
  )!;

  it('bosqichlar: mijozsiz o‘tmaydi, URL ?step=N, qoralama saqlanadi va buyurtma yaratiladi', async () => {
    const log: URL[] = [];
    server.use(...orderClientHandlers(log));
    const { user, router } = renderRoutes(routeTree, { route: '/orders/new' });
    const dialog = await screen.findByRole('dialog', { name: 'Yangi buyurtma' });
    const steps = await within(dialog).findByRole('navigation', { name: 'Buyurtma bosqichlari' });
    expect(within(steps).getByRole('button', { name: /Mijoz/ })).toHaveAttribute(
      'aria-current',
      'step',
    );
    // Keyingi bosqichlar yopiq.
    expect(within(steps).getByRole('button', { name: /Tovarlar/ })).toBeDisabled();

    // 1 → mijozsiz o'tmaydi.
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(await within(dialog).findByText('Mijozni tanlang')).toBeVisible();
    expect(router.state.location.search).toBe('');

    await user.type(within(dialog).getByRole('searchbox', { name: 'Mijozni qidirish' }), 'Sinov');
    const results = await within(dialog).findByRole('list', { name: 'Topilgan mijozlar' });
    expect(within(results).getByRole('button', { name: /Sinov Telefonsiz/ })).toBeDisabled();
    expect(log.at(-1)?.searchParams.get('limit')).toBe('5');
    await user.click(within(results).getByRole('button', { name: /Sinov Mijoz/ }));
    expect((await within(dialog).findAllByText(TEST_CLIENT.name)).length).toBeGreaterThan(0);
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(router.state.location.search).toBe('?step=2');

    // 2 → tovarsiz o'tmaydi.
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(await within(dialog).findByText("Kamida bitta tovar qo'shing")).toBeVisible();
    await user.click(
      await within(dialog).findByRole('button', {
        name: `${product.name} ${product.code} — qo'shish`,
      }),
    );
    // Qoralama sessionStorage'da (F5 dan keyin tiklanadi).
    expect(JSON.stringify(loadSavedDraft(useAuthStore.getState().user!.id))).toContain(product.id);
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(router.state.location.search).toBe('?step=3');
    expect(within(dialog).getByLabelText('Ombor')).toBeVisible();

    // «Orqaga» va bosqich chizig'idagi tugma.
    await user.click(within(dialog).getByRole('button', { name: 'Orqaga' }));
    expect(router.state.location.search).toBe('?step=2');
    await user.click(within(steps).getByRole('button', { name: /To.lov/ }));
    expect(router.state.location.search).toBe('?step=4');

    // 4: naqd avtomatik — to'liq to'langan; o'ngda doimiy «Jami».
    const total = formatSum(product.price);
    expect(within(dialog).getByRole('textbox', { name: 'Naqd' })).toHaveValue(total);
    expect(within(dialog).getByRole('complementary', { name: 'Jami' })).toHaveTextContent(total);
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(router.state.location.search).toBe('?step=5');
    expect(within(dialog).getByText('Buyurtmani tekshiring')).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: 'Buyurtmani saqlash' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders'));
    expect(await screen.findByText(/Buyurtma yaratildi: Z1299/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Buyurtma Z1299 tafsiloti' })).toBeVisible();
    expect(loadSavedDraft(useAuthStore.getState().user!.id)).toBeNull();
  });

  it('F5: ?step=5 qoralamasiz ochilsa — 1-bosqichga qaytaradi; saqlangan qoralama tiklanadi', async () => {
    server.use(...orderClientHandlers());
    const first = renderRoutes(routeTree, { route: '/orders/new?step=5' });
    await screen.findByRole('dialog', { name: 'Yangi buyurtma' });
    await waitFor(() => expect(first.router.state.location.search).toBe('?step=1'));
    first.unmount();

    const me = makeUser();
    saveDraft(me.id, {
      mode: 'retail',
      drafts: {
        retail: {
          client: {
            id: TEST_CLIENT.id,
            number: 1,
            name: TEST_CLIENT.name,
            phone: '+998901234567',
            ownerName: null,
            channel: null,
          },
          searching: false,
          vehicleId: null,
          tile: null,
          showModels: true,
          q: '',
          brand: '',
          quality: '',
          cart: [{ id: product.id, qty: 2 }],
          warehouse: DEMO_CATALOG.warehouses[0]!.name,
          comment: '',
          pay: { usd: '', cash: '', card: '', click: '', transfer: '', firm: '' },
          cashManual: false,
          firmName: '',
        },
        wholesale: {
          client: null,
          searching: true,
          vehicleId: null,
          tile: null,
          showModels: false,
          q: '',
          brand: '',
          quality: '',
          cart: [],
          warehouse: '',
          comment: '',
          pay: { usd: '', cash: '', card: '', click: '', transfer: '', firm: '' },
          cashManual: false,
          firmName: '',
        },
      },
    });
    const second = renderRoutes(routeTree, { route: '/orders/new?step=3', user: me });
    const dialog = await screen.findByRole('dialog', { name: 'Yangi buyurtma' });
    const aside = await within(dialog).findByRole('complementary', { name: 'Jami' });
    expect(second.router.state.location.search).toBe('?step=3');
    expect(aside).toHaveTextContent(formatSum(product.price * 2));
  });

  it('optom rejimi: ortiqcha to‘lov keyingi bosqichga o‘tkazmaydi', async () => {
    server.use(...orderClientHandlers());
    const { user, router } = renderRoutes(routeTree, { route: '/orders/new' });
    const dialog = await screen.findByRole('dialog', { name: 'Yangi buyurtma' });
    await user.click(within(dialog).getByRole('tab', { name: 'Optom' }));
    await user.type(within(dialog).getByRole('searchbox', { name: 'Mijozni qidirish' }), 'Sinov');
    const results = await within(dialog).findByRole('list', { name: 'Topilgan mijozlar' });
    await user.click(within(results).getByRole('button', { name: /Sinov Mijoz/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    const wp = DEMO_CATALOG.products.find((p) => p.mode === 'wholesale')!;
    await user.type(within(dialog).getByRole('searchbox', { name: 'Tovar qidirish' }), wp.code);
    await user.click(
      await within(dialog).findByRole('button', { name: `${wp.name} ${wp.code} — qo'shish` }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(router.state.location.search).toBe('?step=4');
    await user.type(within(dialog).getByRole('textbox', { name: 'Dollar' }), '100000');
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(await within(dialog).findByText("To'lov summasini to'g'rilang")).toBeVisible();
    expect(router.state.location.search).toBe('?step=4');
  });
});
