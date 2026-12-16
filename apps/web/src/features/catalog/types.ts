/**
 * Katalog (FMSI) turlari. Backend moduli hali yo'q (maket `#/katalog`, 09): ma'lumot `demo.ts` dan.
 * Haqiqiy API kelganda shu turlar `packages/shared` sxemasiga almashtiriladi.
 */

/** Natijalar guruhi: xodimlar qo'shgan kartochka, zavod katalogi (FMSI), 1C tovari. */
export type CatalogGroup = 'own' | 'factory' | 'erp';

/** O'q: old, orqa, ruchnoy (qo'l tormozi). */
export type Axle = 'front' | 'rear' | 'hand';

/** Kod turi yorlig'i (FMSI, MONAER, SP, XL, OE …) — katalog ma'lumoti, tarjima qilinmaydi. */
export type CodeRef = { kind: string; code: string };

export type CrossRef = CodeRef & {
  /** Belgi: asosiy kod yoki OE bog'lanishi. */
  mark?: 'primary' | 'oeLink';
};

/** Mos mashina: «Chevrolet Cobalt 2013-2024». Yil berilmasa — hamma yillar. */
export type Vehicle = { make: string; model: string; from?: number; to?: number };

export type CatalogItem = {
  id: string;
  group: CatalogGroup;
  /** Asosiy kod (jadvaldagi «Kod»). */
  code: string;
  /** Jadvaldagi «Brend» ustuni (brend + kod). */
  brand: string;
  /** Jadvaldagi qisqa «Mos mashinalar». */
  fits: string;
  axle: Axle;
  /** Qoldiq (dona). 0 — qolmagan. */
  stock: number;
  /** Narx, so'm. */
  price: number;
  /** Tafsilot sarlavhasi. */
  name: string;
  codes: CodeRef[];
  /** Eni, bo'yi, qalinligi (mm). */
  size: [number, number, number];
  cross: CrossRef[];
  vehicles: Vehicle[];
};

/** Xodim qo'lda bog'lagan OE raqami (oyoqdagi belgi). */
export type OeLink = { oe: string; code: string; by: string };

export type CatalogData = {
  items: CatalogItem[];
  /** Katalogdagi jami qatorlar soni. */
  total: number;
  /** Mashina nomlari lotinga o'girilgan qatorlar. */
  transliterated: number;
  oeLinks: OeLink[];
  /** Namuna qidiruv so'rovlari (chiplar). */
  samples: string[];
  /** Mashina bo'yicha qidiruv ro'yxatlari. */
  makes: string[];
  models: Record<string, string[]>;
  years: number[];
};

export type SearchMode = 'number' | 'vehicle';

export type VehicleFilter = { make: string; model: string; year: string; axle: Axle };
