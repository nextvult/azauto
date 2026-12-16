import type { CatalogGroup, CatalogItem, OeLink, SearchMode, VehicleFilter } from './types';

export const GROUP_ORDER: readonly CatalogGroup[] = ['own', 'factory', 'erp'];

/** Bo'sh joy va tire farq qilmaydi (maket: «58101 1MA00» = «58101-1MA00»). */
export function compact(s: string): string {
  return s.toLowerCase().replace(/[\s-]/g, '');
}

function haystack(item: CatalogItem): string {
  return [
    item.code,
    item.brand,
    item.fits,
    item.name,
    ...item.vehicles.map(vehicleLabel),
    ...item.cross.map((c) => c.code),
    ...item.codes.map((c) => c.code),
  ]
    .join(' ')
    .toLowerCase();
}

export function vehicleLabel(v: CatalogItem['vehicles'][number]): string {
  const years = v.from ? ` ${v.from}-${v.to ?? ''}` : '';
  return `${v.make} ${v.model}${years}`;
}

/** Raqam/nom bo'yicha: FMSI, MONAER, SP, XL, OE, brend yoki mashina nomi. */
export function matchesText(item: CatalogItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const h = haystack(item);
  return h.includes(q) || compact(h).includes(compact(q));
}

/** Mashina bo'yicha: model, yil (oraliq ichida) va o'q. */
export function matchesVehicle(item: CatalogItem, f: VehicleFilter): boolean {
  if (item.axle !== f.axle) return false;
  const year = Number(f.year);
  return item.vehicles.some(
    (v) =>
      v.model.toLowerCase() === f.model.toLowerCase() &&
      (!v.from || !year || (year >= v.from && year <= (v.to ?? 9999))),
  );
}

export function filterCatalog(
  items: readonly CatalogItem[],
  mode: SearchMode,
  query: string,
  vehicle: VehicleFilter,
): CatalogItem[] {
  return items.filter(
    (i) => matchesText(i, query) && (mode === 'number' || matchesVehicle(i, vehicle)),
  );
}

export function groupItems(items: readonly CatalogItem[]): [CatalogGroup, CatalogItem[]][] {
  return GROUP_ORDER.map(
    (g) => [g, items.filter((i) => i.group === g)] as [CatalogGroup, CatalogItem[]],
  ).filter(([, list]) => list.length > 0);
}

/** So'rov xodim bog'lagan OE raqamiga aynan teng bo'lsa — oyoqdagi belgi. */
export function findOeLink(links: readonly OeLink[], query: string): OeLink | undefined {
  const q = compact(query.trim());
  return q ? links.find((l) => compact(l.oe) === q) : undefined;
}

/** «185000» → «185 000». */
export function money(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
