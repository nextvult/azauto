import type { Role } from '@azauto/shared';
import { useState } from 'react';
import type { UserListFilters } from '@/api/keys';
import { useFlatItems, useInfiniteScroll } from '@/lib/infinite';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { useUsersList } from './queries';
import type { StaffUser } from './schemas';

export type StatusFilter = '' | 'active' | 'inactive';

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
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [status, setStatus] = useState<StatusFilter>('');
  const [dialog, setDialog] = useState<UsersDialog | null>(null);

  // 2 belgidan qisqa qidiruv — filtrsiz ro'yxat (so'rovga `q` qo'shilmaydi).
  const { term, enabled: searching } = useSearchTerm(search);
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
    list,
    users,
    sentinelRef,
    dialog,
    dialogUser,
    open: setDialog,
    close: () => setDialog(null),
  };
}
