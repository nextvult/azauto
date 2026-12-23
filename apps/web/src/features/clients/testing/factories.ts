// Mijozlar moduli test fabrikalari (F.15.0.2). Shakl backend DTO'siga aynan mos (`../types`).
import { uuid } from '@/lib/uuid';
import type { ClientCard, ClientCounts, ClientListItem, TrashedClient } from '../types';

let seq = 0;
const next = () => ++seq;

export function makeClientListItem(over: Partial<ClientListItem> = {}): ClientListItem {
  const n = next();
  return {
    id: uuid(),
    number: 1000 + n,
    name: `Mijoz ${n}`,
    avatarUrl: null,
    starred: false,
    primaryPhone: `+99890${String(1_000_000 + n).slice(-7)}`,
    region: null,
    firstVehicle: null,
    vehicleCount: 0,
    channel: null,
    ownerId: null,
    ownerName: null,
    purchasesSumUzs: '0.00',
    lastMessageAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

export function makeClientCounts(over: Partial<ClientCounts> = {}): ClientCounts {
  return {
    ALL: 0,
    BOUGHT: 0,
    NOT_BOUGHT: 0,
    REQUESTS_PENDING: 0,
    REQUESTS_RESOLVED: 0,
    COMPLAINTS_OPEN: 0,
    COMPLAINTS_RESOLVED: 0,
    ...over,
  };
}

export function makeTrashedClient(over: Partial<TrashedClient> = {}): TrashedClient {
  const n = next();
  return {
    id: uuid(),
    number: 2000 + n,
    name: `O'chirilgan ${n}`,
    deletedAt: '2026-12-10T09:30:00.000Z',
    deletedById: null,
    deletedByName: 'Admin',
    mergedIntoId: null,
    primaryPhone: `+99891${String(1_000_000 + n).slice(-7)}`,
    ...over,
  };
}

export function makeClientCard(over: Partial<ClientCard> = {}): ClientCard {
  const n = next();
  const id = over.id ?? uuid();
  return {
    id,
    number: 3000 + n,
    segment: 'RETAIL',
    name: `Karta ${n}`,
    ownerId: null,
    region: null,
    sourceCode: 'PHONE',
    leadSourceId: null,
    locale: 'uz',
    contactHours: { start: '09:00', end: '19:00' },
    telegramUsername: null,
    avatarUrl: null,
    customFields: {},
    isBlocked: false,
    isHiddenNumberBucket: false,
    pausedUntil: null,
    waitingForProduct: false,
    purchasesCount: 0,
    purchasesSumUzs: '0.00',
    lastInboundAt: null,
    lastOutboundAt: null,
    lastMessageAt: null,
    lastInboundPreview: null,
    lastInboundChannel: null,
    firstContactUserId: null,
    mergedIntoId: null,
    searchText: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    deletedAt: null,
    deletedById: null,
    version: 0,
    phones: [],
    identities: [],
    vehicles: [],
    addresses: [],
    wholesaleProfile: null,
    owner: null,
    starred: false,
    activeDeal: null,
    closedDeals: [],
    counts: { purchases: 0, openComplaints: 0, pendingRequests: 0 },
    ...over,
  };
}
