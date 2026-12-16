/** «Kuryer va usta» sahifasi turlari. Backend moduli hali yo'q — ma'lumot `demo.ts` dan (namuna). */

export type DeliveryStatus = 'onWay' | 'delivered' | 'returned' | 'cancelled';
export type DeliveryZone = 'near' | 'mid' | 'far';
export type Period = 'today' | 'week' | 'month';

export type Courier = {
  id: string;
  name: string;
  /** Jadvaldagi qisqa ism («Sardor R.»). */
  short: string;
  initials: string;
  /** Kelgan vaqti, «08:02». */
  arrivedAt: string;
  presence: 'online' | 'busy';
  /** Qo'lidagi topshirilmagan naqd (so'm). */
  cash: number;
  /** Naqd kechagidan qolgan (qarz sifatida ko'rsatiladi). */
  cashFromYesterday?: boolean;
};

export type Delivery = {
  id: string;
  /** Kuryerga berilgan kun (ISO, «2026-12-15») — «Bugun / 7 kun / Shu oy» filtri shu bo'yicha. */
  date: string;
  order: string;
  code: string;
  time: string;
  client: string;
  address: string;
  courierId: string;
  zone: DeliveryZone;
  /** Mijozdan yig'iladigan summa; `null` — oldindan to'langan. */
  collect: number | null;
  /** Kuryer olgan naqd (yetkazilganda). */
  collected?: number;
  /** Kuryer haqi (zona narxi; qaytsa 50 %). */
  fee: number;
  status: DeliveryStatus;
  /** Qaytish sababi. */
  reason?: string;
};

export type Master = {
  id: string;
  name: string;
  short: string;
  initials: string;
  /** Shu oydagi tasdiqlangan xizmatlar (sessiyadagi tasdiqlarsiz). */
  monthCount: number;
  monthSum: number;
  /** Ustaga to'lanadigan ulush, %. */
  percent: number;
  fines: number;
};

export type WorkStatus = 'confirmed' | 'pending';

export type MasterWork = {
  id: string;
  /** ISO sana, «2026-12-15». */
  date: string;
  time: string;
  masterId: string;
  client: string;
  car: string;
  title: string;
  price: number;
  masterPay: number;
  status: WorkStatus;
  /** Erkin ish (ro'yxatda yo'q xizmat): admin tasdiqlaydi. */
  free: boolean;
};

export type ServiceOption = { id: string; title: string; price: number };

export type ZoneOption = { id: DeliveryZone; label: string; price: number };

export type DeliveryDemo = {
  /** Namuna «bugun»i (ISO sana). */
  today: string;
  couriers: Courier[];
  deliveries: Delivery[];
  zones: ZoneOption[];
  /** «Kuryerga berish» oynasidagi buyurtma (namuna). */
  nextOrder: { order: string; client: string; address: string; phone: string };
  masters: Master[];
  works: MasterWork[];
  services: ServiceOption[];
};
