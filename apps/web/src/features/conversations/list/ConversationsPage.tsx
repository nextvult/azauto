import { settingDefault } from '@azauto/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { usePermission } from '@/auth/usePermission';
import { useIsMobile } from '@/lib/useIsMobile';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Icon } from '../icons';
import { onConversationRemoved } from '../realtime';
import './conversations.css';
import {
  hasActiveFilters,
  parseFilters,
  serializeFilters,
  toRequestFilters,
  type InboxFilterState,
} from './filters';
import { ConversationList } from './ConversationList';
import { InboxFilters } from './InboxFilters';
import { useConversationCounts, useConversationList, useOwnerOptions } from './queries';

/**
 * F.8.2 `/inbox`: chapda suhbatlar ro'yxati, o'ngda `<Outlet/>` (`/inbox/:id` — chat). Telefonda
 * (≤ 680 px) ro'yxat va chat alohida ekran (F.14.4). Filtr holati URL query'sida.
 */
export default function ConversationsPage() {
  const { t } = useTranslation('conversations');
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const state = useMemo(() => parseFilters(searchParams), [searchParams]);

  const canReadAll = usePermission('clients.readAll');
  const canReadBasicUsers = usePermission('users.readBasic');
  const canReadAllUsers = usePermission('users.read');
  const canReadUsers = canReadBasicUsers || canReadAllUsers;
  const owners = useOwnerOptions(canReadAll && canReadUsers);

  // Qidiruv: yozilgan matn darhol ko'rinadi, URL va so'rov 250 ms kechikib yangilanadi (F.5.3).
  const [search, setSearch] = useState(state.q);
  const { term, enabled: searchEnabled } = useSearchTerm(search);

  const update = useCallback(
    (patch: Partial<InboxFilterState>) =>
      setSearchParams((prev) => serializeFilters({ ...parseFilters(prev), ...patch }), {
        replace: true,
      }),
    [setSearchParams],
  );

  useEffect(() => {
    const q = search.trim() === '' ? '' : term;
    if (q !== state.q) update({ q });
    // `state.q` ataylab yo'q: URL'dan kelgan o'zgarish qayta yozilmasin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term, search]);

  const reset = () => {
    setSearch('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const requestFilters = useMemo(
    () => toRequestFilters(state, { term, searchEnabled, canFilterOwner: canReadAll }),
    [state, term, searchEnabled, canReadAll],
  );
  const list = useConversationList(requestFilters);
  const counts = useConversationCounts();

  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');

  const query = location.search;
  const hrefFor = useCallback((clientId: string) => `/inbox/${clientId}${query}`, [query]);

  // `conversation.removed`: ochiq suhbat birlashtirilgan bo'lsa — yangisiga, aks holda ro'yxatga.
  useEffect(
    () =>
      onConversationRemoved(({ clientId, mergedInto }) => {
        if (clientId !== id) return;
        void navigate(mergedInto ? `/inbox/${mergedInto}${query}` : `/inbox${query}`, {
          replace: true,
        });
      }),
    [id, navigate, query],
  );

  const showList = !(isMobile && id);
  const showChat = !isMobile || !!id;

  return (
    <div className="conversations" data-has-chat={id ? 'true' : 'false'}>
      {showList && (
        <section className="conversations__list" aria-label={t('title')}>
          <header className="conversations__head">
            <span className="conversations__head-icon" aria-hidden>
              <Icon name="chat" />
            </span>
            <h2 className="conversations__title">{t('title')}</h2>
            {!!counts.data?.unread && (
              <span
                className="conversations__count"
                title={t('item.unread', { count: counts.data.unread })}
              >
                <span aria-hidden>{counts.data.unread}</span>
                <span className="ui-visually-hidden">
                  {t('item.unread', { count: counts.data.unread })}
                </span>
              </span>
            )}
          </header>
          <InboxFilters
            state={state}
            search={search}
            onSearchChange={setSearch}
            onChange={update}
            onReset={reset}
            counts={counts.data}
            owners={canReadAll ? (owners.data ?? []) : null}
          />
          <ConversationList
            list={list}
            selectedId={id}
            hrefFor={hrefFor}
            filtered={hasActiveFilters(state)}
            timeZone={timeZone}
          />
        </section>
      )}
      {showChat && (
        <section className="conversations__chat">
          {isMobile && id && (
            <Link className="conversations__back" to={`/inbox${query}`} title={t('page.back')}>
              <Icon name="back" />
              <span className="ui-visually-hidden">{t('page.back')}</span>
            </Link>
          )}
          <Outlet />
        </section>
      )}
    </div>
  );
}
