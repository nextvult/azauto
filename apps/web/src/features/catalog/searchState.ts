import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { Axle, CatalogData, SearchMode, VehicleFilter } from './types';

/** Maketdagi boshlang'ich so'rov (`#kt-q` qiymati). */
export const DEFAULT_QUERY = 'Cobalt';

const AXLES: readonly Axle[] = ['front', 'rear', 'hand'];

/**
 * Qidiruv holati URL'da (`?q=…&mode=vehicle&make=…&model=…&year=…&axle=…`): natijadan tafsilot
 * sahifasiga (`/catalog/item/:id`) o'tib qaytganda, F5 va «orqaga» da qidiruv saqlanadi.
 */
export function useCatalogSearch(data: CatalogData) {
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => {
    const make = params.get('make') ?? data.makes[0] ?? '';
    const axle = params.get('axle') as Axle | null;
    const vehicle: VehicleFilter = {
      make,
      model: params.get('model') ?? data.models[make]?.[0] ?? '',
      year: params.get('year') ?? String(data.years[0] ?? ''),
      axle: axle && AXLES.includes(axle) ? axle : 'front',
    };
    const mode: SearchMode = params.get('mode') === 'vehicle' ? 'vehicle' : 'number';
    return { query: params.get('q') ?? DEFAULT_QUERY, mode, vehicle };
  }, [params, data]);

  const write = useCallback(
    (next: { query: string; mode: SearchMode; vehicle: VehicleFilter }) => {
      const sp = new URLSearchParams({ q: next.query });
      if (next.mode === 'vehicle') {
        sp.set('mode', 'vehicle');
        sp.set('make', next.vehicle.make);
        sp.set('model', next.vehicle.model);
        sp.set('year', next.vehicle.year);
        sp.set('axle', next.vehicle.axle);
      }
      setParams(sp, { replace: true });
    },
    [setParams],
  );

  return {
    ...state,
    setQuery: (query: string) => write({ ...state, query }),
    setMode: (mode: SearchMode) => write({ ...state, mode }),
    setVehicle: (vehicle: VehicleFilter) => write({ ...state, vehicle }),
  };
}
