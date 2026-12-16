/**
 * Buyurtmalar turlari. Backendda buyurtmalar moduli hali yo'q (4-modul): ma'lumot `demo.ts` dan
 * (namuna), shakli kelajakdagi API javobiga yaqin qilib tanlangan — almashtirish `queries.ts` da.
 * Hamma summa so'mda (butun son); dollar faqat ko'rsatish uchun kurs bo'yicha hisoblanadi.
 */

/** Savdo turi: dona (chakana) yoki optom. */
export type OrderMode = 'retail' | 'wholesale';

/** Buyurtma holati: `notSent` — 1C ga yuborilmagan (filtrda «Jarayonda» ga qo'shiladi). */
export type OrderStatus = 'inProgress' | 'delivered' | 'notSent';

export type PaymentKind = 'usd' | 'cash' | 'card' | 'click' | 'transfer' | 'firm' | 'payme';

export type OrderPayment = {
  kind: PaymentKind;
  /** So'mda (dollar ham so'mga aylantirilgan holda saqlanadi). */
  amount: number;
  /** `firm` uchun firma nomi. */
  firm?: string;
  /** Online to'lov (Payme/Click havolasi orqali). */
  online?: boolean;
};

export type OrderItem = { name: string; qty: number; price: number };

/**
 * Yetkazish: `pickup` — mijoz olib ketadi, `pickedUp` — olib ketdi, `none` — yozuv yo'q;
 * kuryer holatlari `onRoad` / `delivered` / `returned`.
 */
export type DeliveryState = 'pickup' | 'pickedUp' | 'none' | 'onRoad' | 'delivered' | 'returned';

export type OrderDelivery = {
  state: DeliveryState;
  courier?: string;
  zone?: string;
  /** Kuryer olishi kerak bo'lgan pul (so'm). */
  collect?: number;
  returnReason?: string;
};

export type OrderClient = {
  name: string;
  phone: string;
  /** Haqiqiy mijoz (yangi buyurtmada qidiruvdan tanlangan) — kartasi ochiladi. */
  id?: string;
};

export type Order = {
  id: string;
  mode: OrderMode;
  /** Mahalliy sana-vaqt `YYYY-MM-DDTHH:mm`. */
  createdAt: string;
  warehouse: string;
  client: OrderClient;
  vehicle: string;
  seller: string;
  items: OrderItem[];
  payments: OrderPayment[];
  status: OrderStatus;
  delivery: OrderDelivery;
  /** 1C hujjat raqami (yuborilgan bo'lsa). */
  ext1c?: string;
  comment?: string;
};

/** Ombor qoldig'i: ombor nomi → dona. */
export type Stock = Record<string, number>;

/** Yangi buyurtma oynasidagi tovar (namuna katalog). */
export type Product = {
  id: string;
  mode: OrderMode;
  name: string;
  brand: string;
  code: string;
  quality: string;
  /** Mos mashina modellari. */
  models: string[];
  stock: Stock;
  /** Narx (so'm). Optomda `usd × kurs`. */
  price: number;
  /** Chegirmagacha narx (dona). */
  oldPrice?: number;
  /** Optom: dollar narxi va chakana narxi. */
  usd?: number;
  retail?: number;
};

/** Model plitkasi (marka ichidagi model). */
export type CarModel = { make: string; model: string };

export type Catalog = {
  rate: number;
  /** Omborlar: to'liq va qisqa nom (optom jadvalida). */
  warehouses: { name: string; short: string }[];
  firms: string[];
  models: CarModel[];
  products: Product[];
  couriers: string[];
  zones: { name: string; price: number; hint: string }[];
};
