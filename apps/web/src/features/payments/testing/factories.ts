import { uuid } from '@/lib/uuid';
import type { ClientOrderOption, Receipt } from '../types';

// Test fabrikalari: shakl backend `receipts.service.ts` `views()` javobiga aynan mos.

let seq = 0;
/** Har chaqiruvda biroz eskiroq: ro'yxat tartibi (`createdAt desc`) bilan mos. */
const BASE_TIME = Date.parse('2026-12-15T09:00:00.000Z');

export function makeReceipt(over: Partial<Receipt> = {}): Receipt {
  const n = ++seq;
  const clientId = over.clientId ?? over.client?.id ?? uuid();
  return {
    id: uuid(),
    clientId,
    segment: 'RETAIL',
    messageId: uuid(),
    fileId: uuid(),
    file: {
      url: '/api/v1/files/f/content?t=x',
      previewUrl: '/api/v1/files/f/content?t=x&v=preview',
      mime: 'image/jpeg',
    },
    amount: '300000.00',
    currency: 'UZS',
    paidAt: new Date(BASE_TIME - n * 60_000).toISOString(),
    payerName: `To'lovchi ${n}`,
    payeeName: 'Dokon MChJ',
    cardLast4: '1234',
    service: 'PAYME',
    isSuccessful: true,
    orderId: null,
    matchStatus: 'NO_ORDER',
    matchedBy: null,
    status: 'NEW',
    confirmedById: null,
    confirmedAt: null,
    createdAt: new Date(BASE_TIME - n * 60_000).toISOString(),
    version: 0,
    client: { id: clientId, name: `Mijoz ${n}` },
    order: null,
    ...over,
  };
}

export function makeClientOrder(over: Partial<ClientOrderOption> = {}): ClientOrderOption {
  const n = ++seq;
  return { id: uuid(), label: `Z${1200 + n}`, totalUzs: '460000.00', status: 'NEW', ...over };
}
