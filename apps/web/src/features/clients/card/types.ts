import type { Segment } from '@azauto/shared';
import type { ClientCardDeal } from '../types';

// Kartaga xos turlar. Backend DTO'lari (ClientCard, ClientVehicle, …) `../types` da (F4-Royxat);
// bu yerda faqat u yerda yo'q javoblar va forma qiymatlari.

/** Murojaat amallari javobi (`deals.service.ts → dealView`): kartadagi murojaatdan `stage` siz. */
export type DealView = Omit<ClientCardDeal, 'stage'>;

/** `GET /vehicles/models?q=` elementi (clients.service.ts → searchVehicleModels). */
export type VehicleModelSuggestion = {
  id: string;
  make: string;
  model: string;
  name: string;
  imageUrl: string | null;
};

/** `POST /clients/:id/move-segment` javobi (clients.admin.ts → moveClientSegment). */
export type MoveSegmentResult = { id: string; segment: Segment; ownerId: string | null };

/** `GET /users` elementining kartaga kerakli qismi (`userBasicSelect`). */
export type CardStaff = { id: string; name: string };

export const WHOLESALE_FIELDS = [
  'shopName',
  'priceType',
  'market',
  'forVehicles',
  'monthlyVolume',
] as const;
export type WholesaleField = (typeof WHOLESALE_FIELDS)[number];

/**
 * Avtosaqlanadigan karta maydonlari (F.11.1). Har qo'shimcha maydon (`cf.<id>`) va optom profili
 * maydoni (`wp.<nom>`) alohida kalit: ziddiyat va «dirty» holati maydon bo'yicha (F.11.5.3).
 * Matn maydonlarida `''` — bo'sh (serverga `null` ketadi).
 */
export type ClientFormValues = {
  name: string;
  telegramUsername: string;
  region: string;
  sourceCode: string;
  locale: 'uz' | 'ru';
  isBlocked: boolean;
  phones: string[];
  [customField: `cf.${string}`]: unknown;
  [wholesale: `wp.${string}`]: string;
};

/** Mashina qatori (inputlar satr bilan ishlaydi; serverga yuborishda turga o'giriladi). */
export type VehicleFormValues = {
  model: string;
  year: string;
  vehicleTypeCode: string;
  mileageKm: string;
  vin: string;
  plateNumber: string;
};

/** Murojaat summasi (manba 6.3 «Summa»): avtosaqlash `PATCH /deals/:id` bilan. */
export type DealFormValues = { amount: string };
