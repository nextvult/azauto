/** To'lov cheklari (backend moduli hali yo'q — namuna ma'lumot shakli). */
export type PaymentStatus = 'confirmed' | 'pending' | 'mismatch' | 'noOrder' | 'failed';

/** Chek qayerdan kelgan: mijoz chatga tashlagan chek yoki onlayn to'lov xizmati. */
export type PaymentSource = 'chat' | 'payme' | 'click';

export type PaymentReceipt = {
  id: string;
  /** Mijoz nomi (CRM dagi). */
  client: string;
  /** Avatar bosh harflari. */
  initials: string;
  /** Chekdagi to'lovchi (AI o'qigan). */
  payer: string;
  card: string;
  /** Oy kuni (namuna: hammasi bir oy ichida). */
  day: number;
  time: string;
  source: PaymentSource;
  /** To'lov xizmati nomi (Payme, Click, bank…). */
  service: string;
  /** Summa, so'm. */
  amount: number;
  status: PaymentStatus;
  /** Bog'langan buyurtma raqami; bo'sh — bog'lanmagan. */
  order: string;
  note: string;
};

export type OrderOption = { number: string; amount: number };

export type PaymentsDemo = {
  /** Cheklar oyi (`YYYY-MM`): `day` shu oyning kuni — sana filtri to'liq sana bilan solishtiradi. */
  month: string;
  /** «Bugun» — statistikadagi kun; kecha = today - 1. */
  today: number;
  /** Sana filtri boshlang'ich qiymatlari (dd.mm.yyyy). */
  dateFrom: string;
  dateTo: string;
  /** Chek tafsilotida boshlang'ich tanlangan chek. */
  initialSelectedId: string;
  /** «Chekni topish» oynasidagi boshlang'ich summa. */
  findAmount: number;
  receipts: PaymentReceipt[];
  orders: OrderOption[];
};
