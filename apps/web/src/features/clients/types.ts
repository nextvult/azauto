import type { Channel, DealStatus, Segment, StageRole } from '@azauto/shared';

// Backend javob turlari (shared'da javob sxemalari yo'q — docs/frontend-sorovlar.md №1).
// Manba: apps/api/src/modules/clients/{clients.list,clients.service,clients.admin,requests.service}.ts.
// Sana maydonlari JSON'da ISO satr; `Decimal` maydonlar satr ("125000.00", A.4.5).

/** `GET /clients` elementi (clients.list.ts → listClients). */
export type ClientListItem = {
  id: string;
  number: number;
  name: string;
  avatarUrl: string | null;
  starred: boolean;
  primaryPhone: string | null;
  region: string | null;
  /** «Model · yil» — birinchi mashina. */
  firstVehicle: string | null;
  vehicleCount: number;
  channel: Channel | null;
  ownerId: string | null;
  ownerName: string | null;
  purchasesSumUzs: string;
  lastMessageAt: string | null;
  /** Faqat so'rov/shikoyat tablarida: shu holatdagi oxirgi so'rov yoki shikoyat matni. */
  text?: string | null;
};

/** `GET /clients/counts` (har tab sanog'i). */
export type ClientCounts = Record<
  | 'ALL'
  | 'BOUGHT'
  | 'NOT_BOUGHT'
  | 'REQUESTS_PENDING'
  | 'REQUESTS_RESOLVED'
  | 'COMPLAINTS_OPEN'
  | 'COMPLAINTS_RESOLVED',
  number
>;

/** `GET /clients/trash` elementi (clients.admin.ts → listTrash). */
export type TrashedClient = {
  id: string;
  number: number;
  name: string;
  deletedAt: string;
  deletedById: string | null;
  deletedByName: string | null;
  /** Birlashtirishda ikkinchi karta savatga tushgan bo'lsa — asosiy karta id'si. */
  mergedIntoId: string | null;
  primaryPhone: string | null;
};

export type ClientPhone = { id: string; e164: string; raw: string; isPrimary: boolean };

export type ClientIdentity = {
  id: string;
  channel: Channel;
  accountId: string;
  externalId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
};

export type ClientVehicle = {
  id: string;
  clientId: string;
  model: string;
  vehicleModelId: string | null;
  year: number | null;
  vehicleTypeCode: string | null;
  mileageKm: number | null;
  vin: string | null;
  plateNumber: string | null;
  createdAt: string;
};

export type ClientAddress = {
  id: string;
  clientId: string;
  lat: number;
  lng: number;
  label: string | null;
  createdAt: string;
};

export type ClientWholesaleProfile = {
  clientId: string;
  shopName: string | null;
  priceType: string | null;
  market: string | null;
  forVehicles: string | null;
  monthlyVolume: string | null;
  updatedAt: string;
};

/** Kartadagi murojaat (deals.service.ts → dealView + bosqich nomi). */
export type ClientCardDeal = {
  id: string;
  number: number;
  clientId: string;
  segment: Segment;
  status: DealStatus;
  stageId: string | null;
  vehicleId: string | null;
  amount: string | null;
  wonAmount: string | null;
  needsReply: boolean;
  note: string | null;
  lostReasonCode: string | null;
  lostComment: string | null;
  spamReason: string | null;
  closedAt: string | null;
  stageChangedAt: string | null;
  stageChangedManuallyAt: string | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  primaryTask: { id: string; dueAt: string | null; isOverdue: boolean } | null;
  stage: { nameUz: string; nameRu: string | null; role: StageRole | null } | null;
};

/**
 * To'liq karta: `GET /clients/:id`, `POST /clients` (201), `PATCH /clients/:id`,
 * `POST /clients/:id/restore`, `POST /clients/merge` javobi (clients.service.ts → getClientCard).
 */
export type ClientCard = {
  id: string;
  number: number;
  segment: Segment;
  name: string;
  ownerId: string | null;
  region: string | null;
  sourceCode: string | null;
  leadSourceId: string | null;
  locale: 'uz' | 'ru';
  contactHours: { start: string; end: string };
  telegramUsername: string | null;
  avatarUrl: string | null;
  /** Kalit — qo'shimcha maydon id'si; faqat joriy segmentda ko'rinadiganlari. */
  customFields: Record<string, unknown>;
  isBlocked: boolean;
  isHiddenNumberBucket: boolean;
  pausedUntil: string | null;
  waitingForProduct: boolean;
  purchasesCount: number;
  purchasesSumUzs: string;
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
  lastMessageAt: string | null;
  lastInboundPreview: string | null;
  lastInboundChannel: Channel | null;
  firstContactUserId: string | null;
  mergedIntoId: string | null;
  searchText: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedById: string | null;
  version: number;
  phones: ClientPhone[];
  identities: ClientIdentity[];
  vehicles: ClientVehicle[];
  addresses: ClientAddress[];
  wholesaleProfile: ClientWholesaleProfile | null;
  owner: { id: string; name: string } | null;
  starred: boolean;
  activeDeal: ClientCardDeal | null;
  closedDeals: ClientCardDeal[];
  counts: { purchases: number; openComplaints: number; pendingRequests: number };
};

/** `GET /clients/:id/events` elementi (clients.service.ts → listClientEvents). */
export type ClientEvent = {
  id: string;
  dealId: string | null;
  actorType: 'USER' | 'AI' | 'SYSTEM';
  actorId: string | null;
  type: string;
  data: Record<string, unknown>;
  createdAt: string;
};

/** `GET /clients/:id/complaints` elementi (Complaint modeli). */
export type ClientComplaint = {
  id: string;
  clientId: string;
  text: string;
  orderId: string | null;
  status: 'OPEN' | 'RESOLVED';
  resolution: 'REPLACED' | 'REFUNDED' | 'EXPLAINED' | 'OTHER' | null;
  resolutionComment: string | null;
  createdById: string | null;
  resolvedById: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

/** `GET /clients/:id/product-requests` elementi (ProductRequest modeli). */
export type ClientProductRequest = {
  id: string;
  clientId: string;
  dealId: string | null;
  vehicleId: string | null;
  text: string;
  status: 'PENDING' | 'RESOLVED';
  resolution: 'TOLD_CLIENT' | 'CLIENT_BOUGHT' | 'NOT_NEEDED' | 'OTHER' | 'FOUND' | null;
  resolutionComment: string | null;
  createdById: string | null;
  resolvedById: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

/** `POST /clients/assign` javobi. */
export type AssignResult = { updated: number };
/** `POST /clients/trash` javobi. */
export type TrashResult = { trashed: number };
