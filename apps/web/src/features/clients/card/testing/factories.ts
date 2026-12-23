import { uuid } from '@/lib/uuid';
import type {
  ClientCard,
  ClientCardDeal,
  ClientComplaint,
  ClientEvent,
  ClientProductRequest,
  ClientVehicle,
} from '../../types';

// Karta testlari uchun fabrikalar (F.15.0.3): backend javob shakli (clients.service.ts).

let n = 0;
const next = () => ++n;
const AT = '2026-12-01T10:00:00.000Z';

export function makeCardDeal(over: Partial<ClientCardDeal> = {}): ClientCardDeal {
  const i = next();
  return {
    id: uuid(),
    number: 100 + i,
    clientId: uuid(),
    segment: 'RETAIL',
    status: 'OPEN',
    stageId: null,
    vehicleId: null,
    amount: null,
    wonAmount: null,
    needsReply: false,
    note: null,
    lostReasonCode: null,
    lostComment: null,
    spamReason: null,
    closedAt: null,
    stageChangedAt: null,
    stageChangedManuallyAt: null,
    lastActivityAt: AT,
    createdAt: AT,
    updatedAt: AT,
    version: 0,
    primaryTask: null,
    stage: null,
    ...over,
  };
}

export function makeVehicle(over: Partial<ClientVehicle> = {}): ClientVehicle {
  return {
    id: uuid(),
    clientId: uuid(),
    model: 'Cobalt',
    vehicleModelId: null,
    year: 2020,
    vehicleTypeCode: null,
    mileageKm: null,
    vin: null,
    plateNumber: null,
    createdAt: AT,
    ...over,
  };
}

export function makeCard(over: Partial<ClientCard> = {}): ClientCard {
  const i = next();
  return {
    id: uuid(),
    number: 5000 + i,
    segment: 'RETAIL',
    name: `Mijoz ${i}`,
    ownerId: null,
    region: null,
    sourceCode: null,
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
    purchasesSumUzs: '0',
    lastInboundAt: null,
    lastOutboundAt: null,
    lastMessageAt: null,
    lastInboundPreview: null,
    lastInboundChannel: null,
    firstContactUserId: null,
    mergedIntoId: null,
    searchText: '',
    createdAt: AT,
    updatedAt: AT,
    deletedAt: null,
    deletedById: null,
    version: 1,
    phones: [{ id: uuid(), e164: '+998901234567', raw: '901234567', isPrimary: true }],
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

export function makeComplaint(over: Partial<ClientComplaint> = {}): ClientComplaint {
  return {
    id: uuid(),
    clientId: uuid(),
    text: 'Tovar singan keldi',
    orderId: null,
    status: 'OPEN',
    resolution: null,
    resolutionComment: null,
    createdById: null,
    resolvedById: null,
    createdAt: AT,
    resolvedAt: null,
    ...over,
  };
}

export function makeProductRequest(over: Partial<ClientProductRequest> = {}): ClientProductRequest {
  return {
    id: uuid(),
    clientId: uuid(),
    dealId: null,
    vehicleId: null,
    text: 'Oldingi fara',
    status: 'PENDING',
    resolution: null,
    resolutionComment: null,
    createdById: null,
    resolvedById: null,
    createdAt: AT,
    resolvedAt: null,
    ...over,
  };
}

export function makeClientEvent(over: Partial<ClientEvent> = {}): ClientEvent {
  return {
    id: uuid(),
    dealId: null,
    actorType: 'USER',
    actorId: null,
    type: 'client.updated',
    data: {},
    createdAt: AT,
    ...over,
  };
}
