import { useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Badge, Button, Spinner } from '@/ui';
import type { Segment } from '@azauto/shared';
import type { Draft, PickedClient } from '../draft';
import {
  IconCar,
  IconChat,
  IconInstagram,
  IconPhone,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTelegram,
  IconUser,
  IconUserPlus,
} from '../icons';
import { initials } from '../money';
import { useClientSearch } from '../queries';
import type { ClientDetail } from '../types';

const CHANNEL_ICON: Record<string, ComponentType> = {
  INSTAGRAM: IconInstagram,
  TELEGRAM: IconTelegram,
  PHONE: IconPhone,
};
const CHANNEL_NAME: Record<string, string> = {
  INSTAGRAM: 'Instagram',
  TELEGRAM: 'Telegram',
  WHATSAPP: 'WhatsApp',
  FACEBOOK: 'Facebook',
};

export type ClientBlockProps = {
  segment: Segment;
  draft: Draft;
  detail: ClientDetail | undefined;
  error?: string | undefined;
  onPick: (c: PickedClient) => void;
  onToggleSearch: () => void;
  onVehicle: (id: string) => void;
};

/**
 * 1-qadam: mijoz (`GET /clients?q=`, eng ko'pi 5 ta) va mashina (`GET /clients/:id`). Donada
 * telefonsiz mijozni tanlab bo'lmaydi (4.8.1, 2-tekshiruv); optomda telefon majburiy emas (4.9.1).
 */
export function ClientBlock({
  segment,
  draft,
  detail,
  error,
  onPick,
  onToggleSearch,
  onVehicle,
}: ClientBlockProps) {
  const { t } = useTranslation('orders');
  const wholesale = segment === 'WHOLESALE';
  const c = draft.client;
  const shop = detail?.wholesaleProfile?.shopName;
  const priceType = detail?.wholesaleProfile?.priceType;
  const ChannelIcon = c?.channel ? CHANNEL_ICON[c.channel] : undefined;

  return (
    <div className="no-block">
      <div className="no-block__head">
        <h3 className="no-block__name">
          <span className="no-step">1</span>
          {t(wholesale ? 'new.step1Wholesale' : 'new.step1')}
        </h3>
        <span className="no-block__hint">
          {t(wholesale ? 'new.step1WholesaleHint' : 'new.step1Hint')}
        </span>
        <span className="no-block__actions">
          {wholesale && (
            <Link
              className="ui-button no-ghost-link"
              data-variant="ghost"
              data-size="sm"
              to="/clients"
            >
              <IconPlus />
              {t('new.newWholesaleClient')}
            </Link>
          )}
          {c && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={draft.searching}
              onClick={onToggleSearch}
            >
              <IconRefresh />
              {t('new.change')}
            </Button>
          )}
        </span>
      </div>

      {c && (
        <div className="no-client">
          <span className="no-avatar" aria-hidden="true">
            {initials(shop ?? c.name)}
          </span>
          <div className="no-grow">
            <div className="no-client__name">
              {wholesale && shop ? `«${shop}»` : c.name}
              {wholesale ? (
                <>
                  {priceType && (
                    <Badge tone="info">{t('new.priceType', { type: priceType })}</Badge>
                  )}
                </>
              ) : (
                <Badge variant="outline">{t('new.clientId', { n: c.number })}</Badge>
              )}
            </div>
            <div className="no-client__meta">
              {wholesale && shop && (
                <span>
                  <IconUser />
                  {c.name}
                </span>
              )}
              {c.phone && (
                <span>
                  <IconPhone />
                  <span className="no-num">{c.phone}</span>
                </span>
              )}
              {!wholesale && c.channel && (
                <span>
                  {ChannelIcon ? <ChannelIcon /> : <IconChat />}
                  {CHANNEL_NAME[c.channel] ?? c.channel}
                </span>
              )}
              {!wholesale && c.ownerName && (
                <span>
                  <IconUser />
                  {t('new.owner', { name: c.ownerName })}
                </span>
              )}
            </div>
          </div>
          {!wholesale && (
            <div className="no-cars" role="radiogroup" aria-label={t('new.vehicles')}>
              {detail?.vehicles.length === 0 && (
                <span className="no-faint">{t('new.noVehicles')}</span>
              )}
              {detail?.vehicles.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={draft.vehicleId === v.id}
                  className="no-car"
                  onClick={() => onVehicle(v.id)}
                >
                  <IconCar />
                  {v.year ? `${v.model} · ${v.year}` : v.model}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {(draft.searching || !c) && (
        <ClientSearch wholesale={wholesale} onPick={onPick} autoFocus={!!c && draft.searching} />
      )}
      {error && (
        <div className="ui-field-error no-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

function ClientSearch({
  wholesale,
  onPick,
  autoFocus,
}: {
  wholesale: boolean;
  onPick: (c: PickedClient) => void;
  autoFocus: boolean;
}) {
  const { t } = useTranslation('orders');
  const [raw, setRaw] = useState('');
  const { term, enabled } = useSearchTerm(raw);
  const search = useClientSearch(term, enabled);
  const items = search.data?.items ?? [];
  return (
    <div className="no-client-search">
      <div className="no-row">
        <div className="no-input-ico no-grow">
          <IconSearch />
          <input
            className="ui-input"
            type="search"
            autoComplete="off"
            aria-label={t('new.clientSearch')}
            placeholder={t('new.clientSearchPlaceholder')}
            value={raw}
            autoFocus={autoFocus}
            onChange={(e) => setRaw(e.target.value)}
          />
        </div>
        <Link className="ui-button" data-variant="soft" to="/clients">
          <IconUserPlus />
          {t('new.newClient')}
        </Link>
      </div>
      {enabled && search.isFetching && !search.data && (
        <Spinner label={t('common:loading')} size="sm" />
      )}
      {enabled && search.isError && <p className="no-faint">{t('new.clientError')}</p>}
      {enabled && search.isSuccess && items.length === 0 && (
        <p className="no-faint">{t('new.clientNone')}</p>
      )}
      {items.length > 0 && (
        <ul className="no-client-results" aria-label={t('new.clientResults')}>
          {items.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="no-client-result"
                disabled={!wholesale && !c.primaryPhone}
                onClick={() =>
                  (wholesale || c.primaryPhone) &&
                  onPick({
                    id: c.id,
                    number: c.number,
                    name: c.name,
                    phone: c.primaryPhone,
                    ownerName: c.ownerName,
                    channel: c.channel,
                  })
                }
              >
                <span className="no-avatar" data-size="sm" aria-hidden="true">
                  {initials(c.name)}
                </span>
                <span className="no-grow">
                  {c.name} <span className="no-faint">· {t('new.clientId', { n: c.number })}</span>
                </span>
                <span className="no-num no-faint">{c.primaryPhone ?? t('new.clientNoPhone')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="no-hint">{t(wholesale ? 'new.clientHintWholesale' : 'new.clientHint')}</p>
    </div>
  );
}
