import { useEffect, useState } from 'react';

/** Qiymat `ms` jim turgandan keyingina yangilanadi (qidiruv maydoni uchun, F.5.3). */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}
