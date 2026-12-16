// F.5.2: hamma key `['catalog']` ostida (haqiqiy API kelganda ham shu kalit).
export const catalogKeys = {
  all: ['catalog'] as const,
  data: () => ['catalog', 'demo'] as const,
};
