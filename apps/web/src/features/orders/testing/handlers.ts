// Buyurtmalar testlari uchun MSW handlerlari va fabrikalar — backend javob shakllari
// (`apps/api/src/modules/sales/*`) bo'yicha.
import { HttpResponse, http } from 'msw';
import { apiErrorOf } from '@/test';
import type {
  ClientDetail,
  ClientOption,
  Order,
  OrderCreateBody,
  OrderListItem,
  OrderPreview,
  Product,
  Warehouse,
} from '../types';

const API = '/api/v1';

export const TEST_CLIENT: ClientOption = {
  id: '0b7c4a8e-1111-4c2a-9d1e-000000000001',
  number: 4821,
  name: 'Sinov Mijoz',
  primaryPhone: '+998901234567',
  ownerName: 'Sinov Operator',
  channel: 'INSTAGRAM',
};

export const NO_PHONE_CLIENT: ClientOption = {
  ...TEST_CLIENT,
  id: '0b7c4a8e-1111-4c2a-9d1e-000000000002',
  number: 4822,
  name: 'Sinov Telefonsiz',
  primaryPhone: null,
};

export const WAREHOUSE: Warehouse = {
  id: '0b7c4a8e-2222-4c2a-9d1e-000000000001',
  code: 'MAIN',
  name: 'Magazin',
  position: 0,
  isActive: true,
  isDefaultRetail: true,
  isDefaultWholesale: true,
};

export const RATE = '12650.0000';

export const PRODUCT: Product = {
  id: '0b7c4a8e-3333-4c2a-9d1e-000000000001',
  code: 'M1203',
  catalogNumber: 'D1660',
  name: 'Kalodka old',
  brand: { id: '0b7c4a8e-4444-4c2a-9d1e-000000000001', name: 'Brembo' },
  quality: 'A',
  unit: 'dona',
  imageUrl: null,
  fitsNames: { names: ['Cobalt'], total: 1 },
  fits: true,
  stocks: [{ warehouseId: WAREHOUSE.id, quantity: '3' }],
  available: '3',
  price: {
    unitPriceUzs: '350000.00',
    listPriceUzs: '350000.00',
    discountPercent: 0,
    priceUsd: '27.67',
    source: 'RETAIL',
  },
};

let seq = 0;
const nextId = () => `0b7c4a8e-9999-4c2a-9d1e-${String(++seq).padStart(12, '0')}`;

export function makeOrder(over: Partial<Order> = {}): Order {
  const id = over.id ?? nextId();
  return {
    id,
    number: 1201,
    label: 'Z1201',
    segment: 'RETAIL',
    kind: 'STANDARD',
    status: 'NEW',
    wholesaleStage: null,
    wholesaleStageChangedAt: null,
    externalNumber: null,
    externalSource: null,
    isTest: false,
    client: { id: TEST_CLIENT.id, name: TEST_CLIENT.name, phone: '+998901234567', locale: 'uz' },
    dealId: null,
    vehicle: { id: 'v1', model: 'Cobalt', year: 2020, vehicleTypeCode: null },
    seller: { id: 'u1', name: 'Sinov Operator' },
    warehouse: { id: WAREHOUSE.id, code: WAREHOUSE.code, name: WAREHOUSE.name },
    rate: RATE,
    rateSource: 'MANUAL',
    itemsQuantity: '1',
    itemsSummary: 'Kalodka old ×1',
    note: null,
    quoteId: null,
    postSaleTaskId: null,
    items: [
      {
        id: nextId(),
        position: 0,
        productId: PRODUCT.id,
        productCode: PRODUCT.code,
        catalogNumber: PRODUCT.catalogNumber,
        name: PRODUCT.name,
        brandId: null,
        brandName: 'Brembo',
        categoryId: null,
        unit: 'dona',
        quantity: '1',
        unitPriceUzs: '350000.00',
        listPriceUzs: '350000.00',
        priceSource: 'RETAIL',
        priceOriginal: '350000.00',
        priceCurrency: 'UZS',
        lineTotalUzs: '350000.00',
      },
    ],
    payments: [
      {
        id: nextId(),
        method: 'CASH',
        methodName: 'Naqd',
        currency: 'UZS',
        amount: '300000.00',
        amountUzs: '300000.00',
        firmCode: null,
        source: 'MANUAL',
        status: 'PLANNED',
        invoiceId: null,
        createdAt: '2026-12-18T09:00:00.000Z',
        acceptedAt: null,
        voidedAt: null,
      },
    ],
    invoices: [],
    totals: {
      totalUzs: '350000.00',
      totalUsd: '27.67',
      paidUzs: '300000.00',
      acceptedUzs: '0.00',
      plannedUzs: '300000.00',
      unpaidUzs: '350000.00',
      overpaidUzs: '0.00',
      discountUzs: '50000.00',
    },
    steps: {
      created: '2026-12-18T09:00:00.000Z',
      confirmed: null,
      delivered: null,
      cancelled: null,
    },
    cancelReason: null,
    createdAt: '2026-12-18T09:00:00.000Z',
    updatedAt: '2026-12-18T09:00:00.000Z',
    version: 3,
    can: { deliver: true, cancel: true, createInvoice: true, moveStage: false },
    ...over,
  };
}

export function listItemOf(o: Order): OrderListItem {
  return {
    id: o.id,
    number: o.number,
    label: o.label,
    createdAt: o.createdAt,
    externalNumber: o.externalNumber,
    warehouse: o.warehouse ? { id: o.warehouse.id, name: o.warehouse.name } : null,
    client: { id: o.client.id, name: o.client.name },
    seller: o.seller,
    itemsSummary: o.itemsSummary,
    totalUzs: o.totals.totalUzs,
    totalUsd: o.totals.totalUsd,
    payments: o.payments
      .filter((p) => p.status !== 'VOIDED')
      .map(({ method, methodName, currency, amount, firmCode }) => ({
        method,
        methodName,
        currency,
        amount,
        firmCode,
      })),
    ...(o.totals.debtUzs !== undefined
      ? { debtUzs: o.totals.debtUzs }
      : { discountUzs: o.totals.discountUzs ?? '0.00' }),
    status: o.status,
    kind: o.kind,
  };
}

/** Ro'yxat, sanoq va buyurtma oynasi. `log` — kelgan so'rov URL'lari. */
export function orderListHandlers(orders: Order[], log?: URL[]) {
  return [
    http.get(`${API}/orders`, ({ request }) => {
      const url = new URL(request.url);
      log?.push(url);
      const tab = url.searchParams.get('tab') ?? 'ALL';
      const items = orders
        .filter((o) =>
          tab === 'ALL'
            ? o.status !== 'CANCELLED'
            : tab === 'IN_PROGRESS'
              ? o.status === 'NEW' || o.status === 'CONFIRMED'
              : o.status === tab,
        )
        .map(listItemOf);
      return HttpResponse.json({ items, nextCursor: null });
    }),
    http.get(`${API}/orders/counts`, () =>
      HttpResponse.json({
        all: orders.filter((o) => o.status !== 'CANCELLED').length,
        inProgress: orders.filter((o) => o.status === 'NEW' || o.status === 'CONFIRMED').length,
        delivered: orders.filter((o) => o.status === 'DELIVERED').length,
      }),
    ),
    http.get(`${API}/orders/:id`, ({ params }) => {
      const o = orders.find((x) => x.id === params.id);
      return o ? HttpResponse.json(o) : apiErrorOf('ORDER_NOT_FOUND');
    }),
  ];
}

/** Yangi buyurtma oynasi uchun: mijoz, tovar, ombor, kurs, preview. */
export function newOrderHandlers(o: { log?: URL[]; previews?: OrderCreateBody[] } = {}) {
  const detail: ClientDetail = {
    id: TEST_CLIENT.id,
    number: TEST_CLIENT.number,
    name: TEST_CLIENT.name,
    phones: [{ e164: TEST_CLIENT.primaryPhone ?? '', isPrimary: true }],
    vehicles: [{ id: 'v1', model: 'Cobalt', year: 2020 }],
    owner: { id: 'u1', name: 'Sinov Operator' },
    wholesaleProfile: null,
  };
  return [
    http.get(`${API}/clients`, ({ request }) => {
      o.log?.push(new URL(request.url));
      return HttpResponse.json({ items: [TEST_CLIENT, NO_PHONE_CLIENT], nextCursor: null });
    }),
    http.get(`${API}/clients/:id`, () => HttpResponse.json(detail)),
    http.get(`${API}/products`, ({ request }) => {
      o.log?.push(new URL(request.url));
      return HttpResponse.json({ items: [PRODUCT], nextCursor: null });
    }),
    http.get(`${API}/products/facets`, () =>
      HttpResponse.json({
        brands: [{ id: PRODUCT.brand!.id, name: 'Brembo', count: 1 }],
        qualities: [{ quality: 'A', count: 1 }],
      }),
    ),
    http.get(`${API}/products/vehicle-tree`, () => HttpResponse.json([])),
    http.get(`${API}/warehouses`, () => HttpResponse.json({ items: [WAREHOUSE] })),
    http.get(`${API}/exchange-rates/current`, () =>
      HttpResponse.json({ rate: RATE, source: 'MANUAL', effectiveAt: null }),
    ),
    http.post(`${API}/orders/preview`, async ({ request }) => {
      const body = (await request.json()) as OrderCreateBody;
      o.previews?.push(body);
      return HttpResponse.json(previewOf(body));
    }),
  ];
}

/** Server preview'ga o'xshash hisob (faqat `PRODUCT`, so'm to'lovlar). */
export function previewOf(body: OrderCreateBody): OrderPreview {
  const qty = Number(body.items[0]?.quantity ?? 0);
  const total = qty * 350000;
  const paid = (body.payments ?? []).reduce((s, p) => s + Number(p.amount), 0);
  const state =
    paid > total ? 'EXCEEDS' : paid === 0 ? 'EMPTY' : paid === total ? 'FULL' : 'PARTIAL';
  return {
    items: body.items.map((i) => ({
      productId: i.productId,
      name: PRODUCT.name,
      brandName: 'Brembo',
      quantity: i.quantity,
      unitPriceUzs: '350000.00',
      listPriceUzs: '350000.00',
      discountPercent: 0,
      priceSource: 'RETAIL',
      lineTotalUzs: `${Number(i.quantity) * 350000}.00`,
      available: '3',
      stockOk: Number(i.quantity) <= 3,
    })),
    rate: RATE,
    totalUzs: `${total}.00`,
    totalUsd: '27.67',
    paidUzs: `${paid}.00`,
    discountUzs: `${Math.max(0, total - paid)}.00`,
    paymentState: state,
    errors: [],
  };
}
