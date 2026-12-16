import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Axle, CatalogData, SearchMode, VehicleFilter } from './types';

/** Maketdagi boshlang'ich so'rov (`#kt-q` qiymati). */
export const DEFAULT_QUERY = 'Cobalt';

/** Qidiruv matni URL'ga shuncha jimlikdan keyin yoziladi (har harfda emas). */
export const QUERY_URL_DELAY_MS = 300;

/** Ro'yxatdan ochilganini bildiruvchi `location.state` kaliti («Natijalarga» — tarixda orqaga). */
export const FROM_LIST = 'catalogFromList';

const AXLES: readonly Axle[] = ['front', 'rear', 'hand'];

type SearchState = { query: string; mode: SearchMode; vehicle: VehicleFilter };

function toParams(next: SearchState): URLSearchParams {
  const sp = new URLSearchParams({ q: next.query });
  if (next.mode === 'vehicle') {
    sp.set('mode', 'vehicle');
    sp.set('make', next.vehicle.make);
    sp.set('model', next.vehicle.model);
    sp.set('year', next.vehicle.year);
    sp.set('axle', next.vehicle.axle);
  }
  return sp;
}

/**
 * Qidiruv holati URL'da (`?q=…&mode=vehicle&make=…&model=…&year=…&axle=…`): natijadan tafsilot
 * sahifasiga (`/catalog/item/:id`) o'tib qaytganda, F5 va «orqaga» da qidiruv saqlanadi.
 *
 * Qidiruv maydoni LOKAL holatda: har harfda URL qayta yozilsa, kursor oxiriga sakraydi va tez
 * kiritishda (shtrix-kod skaneri) harflar yo'qoladi. Matn URL'ga jimlikdan keyin `replace` bilan
 * yoziladi; URL tashqaridan o'zgarsa («orqaga/oldinga», havola) maydon URL'dagi qiymatni oladi.
 */
export function useCatalogSearch(data: CatalogData) {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get('q') ?? DEFAULT_QUERY;
  const base = useMemo(() => {
    const make = params.get('make') ?? data.makes[0] ?? '';
    const axle = params.get('axle') as Axle | null;
    const vehicle: VehicleFilter = {
      make,
      model: params.get('model') ?? data.models[make]?.[0] ?? '',
      year: params.get('year') ?? String(data.years[0] ?? ''),
      axle: axle && AXLES.includes(axle) ? axle : 'front',
    };
    const mode: SearchMode = params.get('mode') === 'vehicle' ? 'vehicle' : 'number';
    return { mode, vehicle };
  }, [params, data]);

  const [input, setInput] = useState(urlQuery);
  // Oxirgi ko'rilgan URL qiymati va o'zimiz yozib, hali URL'ga yetib kelmagan qiymat.
  const [seenUrl, setSeenUrl] = useState(urlQuery);
  const [pending, setPending] = useState<string | null>(null);
  if (urlQuery !== seenUrl) {
    setSeenUrl(urlQuery);
    setPending(null);
    // O'zimiz yozgan qiymat qaytdi — maydonga tegilmaydi (shu orada yozilgan harflar saqlanadi).
    // Boshqa qiymat — tashqi o'zgarish («orqaga/oldinga», havola): maydon URL'ni oladi.
    if (urlQuery !== pending) setInput(urlQuery);
  }

  const write = useCallback(
    (next: SearchState) => {
      if (next.query !== urlQuery) setPending(next.query);
      setParams(toParams(next), { replace: true });
    },
    [setParams, urlQuery],
  );

  // Matn jim turgach URL'ga yoziladi.
  useEffect(() => {
    if (input === urlQuery) return;
    const id = setTimeout(() => write({ ...base, query: input }), QUERY_URL_DELAY_MS);
    return () => clearTimeout(id);
  }, [input, urlQuery, base, write]);

  const state: SearchState = { ...base, query: input };
  return {
    ...state,
    /** Hozirgi holat (yozilmagan matn bilan) query satri — tafsilotga o'tishda URL'ga. */
    search: `?${toParams(state).toString()}`,
    /** URL maydondagi matn bilan bir xilmi (yozish kutilmayapti). */
    synced: input === urlQuery,
    setQuery: setInput,
    /** Bir martalik tanlov (namuna chipi): maydon va URL darhol. */
    pickQuery: (query: string) => {
      setInput(query);
      write({ ...state, query });
    },
    setMode: (mode: SearchMode) => write({ ...state, mode }),
    setVehicle: (vehicle: VehicleFilter) => write({ ...state, vehicle }),
  };
}
