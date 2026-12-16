// F.5.2: hamma key `['products']` ostida (haqiqiy API kelganda ham shu kalit).
export const productKeys = {
  all: ['products'] as const,
  data: () => ['products', 'demo'] as const,
};
