import { ROLES, type Role } from '@azauto/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { UserListFilters } from '@/api/keys';
import { useFlatItems, useInfiniteScroll } from '@/lib/infinite';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { SEARCH_DEBOUNCE_MS, useSearchTerm } from '@/lib/useSearchQuery';
import { useUsersList } from './queries';
import type { StaffUser } from './schemas';

export type StatusFilter = '' | 'active' | 'inactive';

/** URL'dagi noma'lum qiymat tashlanadi (backend 400 qaytarmasin). */
function parseRole(v: string | null): Role | '' {
  return v && (ROLES as readonly string[]).includes(v) ? (v as Role) : '';
}
function parseStatus(v: string | null): StatusFilter {
  return v === 'active' || v === 'inactive' ? v : '';
}

export type UsersDialog =
  | { kind: 'create' }
  | { kind: 'edit'; id: string }
  | { kind: 'delete'; id: string }
  | { kind: 'sessions'; id: string };

/**
 * «Xodimlar va loginlar» ro'yxati mantig'i (F.1.2): qidiruv (F.5.3: ≥ 2 belgi, 250 ms),
 * rol va holat filtrlari (backend `userListQuery`), kursorli sahifalash (F.5.4) va oynalar holati.
 */
export function useUsersPage() {
  // Filtrlar URL'da (`?q=&role=&status=`): sahifa yangilanganda va havola ulashilganda saqlanadi.
  const [searchParams, setSearchParams] = useSearchParams();
  const role = parseRole(searchParams.get('role'));
  const status = parseStatus(searchParams.get('status'));
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [dialog, setDialog] = useState<UsersDialog | null>(null);

  // `setSearchParams((prev) => …)` dagi `prev` — oxirgi chizilgan holat: ikki o'zgarish bir
  // chizilishdan oldin kelsa (qidiruv debounce'i + tanlov), birinchisi yo'qolardi. Shuning uchun
  // hali chizilmagan oxirgi qiymat ref'da saqlanadi va URL yangilanganda tozalanadi.
  const pending = useRef<URLSearchParams | null>(null);
  useEffect(() => {
    pending.current = null;
  }, [searchParams]);
  const setParam = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(pending.current ?? searchParams);
      if (value) next.set(key, value);
      else next.delete(key);
      pending.current = next;
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );
  const setRole = useCallback((v: Role | '') => setParam('role', v), [setParam]);
  const setStatus = useCallback((v: StatusFilter) => setParam('status', v), [setParam]);
  /** «Filtrni tozalash»: qidiruv, rol va holat bir yo'la (URL bitta yozuv). */
  const resetFilters = useCallback(() => {
    setSearch('');
    const next = new URLSearchParams(pending.current ?? searchParams);
    for (const key of ['q', 'role', 'status']) next.delete(key);
    pending.current = next;
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // 2 belgidan qisqa qidiruv — filtrsiz ro'yxat (so'rovga `q` qo'shilmaydi).
  const { term, enabled: searching } = useSearchTerm(search);
  // Qidiruv matni URL'ga kechikib (debounce bilan) yoziladi: har harf tarixni to'ldirmasin.
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const urlQ = searchParams.get('q') ?? '';
  useEffect(() => {
    if (debouncedSearch !== urlQ) setParam('q', debouncedSearch);
    // urlQ/setParam ataylab yo'q: faqat kiritilgan matn o'zgarganda URL yoziladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const filters: UserListFilters = {
    q: searching ? term : undefined,
    role: role || undefined,
    isActive: status === '' ? undefined : status === 'active',
  };
  const filtered = filters.q !== undefined || role !== '' || status !== '';

  const list = useUsersList(filters);
  const users = useFlatItems(list.data);
  const sentinelRef = useInfiniteScroll({
    hasNextPage: list.hasNextPage,
    isFetchingNextPage: list.isFetchingNextPage,
    fetchNextPage: list.fetchNextPage,
  });

  // Oyna id bo'yicha: ro'yxat qayta olinganda (masalan 409 dan keyin) yangi `version` oynaga o'tadi.
  const dialogUser: StaffUser | undefined =
    dialog && dialog.kind !== 'create' ? users.find((u) => u.id === dialog.id) : undefined;

  return {
    search,
    setSearch,
    role,
    setRole,
    status,
    setStatus,
    filtered,
    resetFilters,
    list,
    users,
    sentinelRef,
    dialog,
    dialogUser,
    open: setDialog,
    close: () => setDialog(null),
  };
}
