/** Pochta tarifi oralig'i: `from` < og'irlik ≤ `to` (kg) bo'lsa `price` (so'm) olinadi. */
export type PostTariff = { from: number; to: number; price: number };

export type PostCalcData = {
  tariffs: PostTariff[];
  /** Tez tanlash tugmalari (kg). */
  quickWeights: number[];
  /** Boshlang'ich og'irlik (kg). */
  initialWeight: number;
  /** Yetkazish muddati matni (kompaniya sozlamasi; hozircha namuna). */
  deliveryTerm: { uz: string; ru: string };
};
