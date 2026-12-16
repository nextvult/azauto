/**
 * Tovar bazasi turlari. Backend moduli (1C almashinuvi) hali yo'q (maket `#/tovarlar`, 10):
 * ma'lumot `demo.ts` dan. Haqiqiy API kelganda `packages/shared` sxemasiga almashtiriladi.
 */

export type ProductGroup = 'pads' | 'discs' | 'filters';

export type Product = {
  code: string;
  name: string;
  brand: string;
  group: ProductGroup;
  /** Qisqa «Mos mashina». */
  fits: string;
  /** Qoldiq = jami − bron. */
  stock: number;
  /** Dona narx, so'm. */
  price: number;
  /** Optom narx, $. */
  wholesaleUsd: number;
  /** Bog'langan katalog raqami (FMSI); yo'q bo'lsa — bog'lanmagan. */
  catalogNo: string | null;
  /** «15-dek 09:15» — 1C dan olingan vaqt (namuna matni). */
  updated: string;
};

export type ProductSale = {
  order: string;
  client: string;
  date: string;
  kind: 'retail' | 'wholesale';
  qty: number;
};

export type ProductsData = {
  products: Product[];
  /** Jami tovar (1C dan). */
  total: number;
  outOfStock: number;
  /** 1 $ = so'm. */
  usdRate: number;
  lastSync: string;
  /** 1C almashinuvi yoqilganmi. */
  syncOn: boolean;
  pageCount: number;
  /** Tafsilotdagi omborlar (qoldiq ulushlari namuna). */
  warehouses: string[];
  /** Tafsilotdagi namuna sotuv tarixi va kross raqamlar. */
  sales: ProductSale[];
  cross: { label: string; linked: boolean }[];
  carsHint: string;
  /** Import oynasidagi namuna fayl. */
  importFile: { name: string; rows: number; cols: number; size: string };
  importColumns: { source: string; field: ImportField }[];
  importResult: {
    created: number;
    updated: number;
    skipped: number;
    errors: number;
    errorRows: number[];
  };
};

export type ImportField =
  'code' | 'name' | 'brand' | 'catalogNo' | 'price' | 'wholesaleUsd' | 'stock' | 'skip';
