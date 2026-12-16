import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { channelIcon } from '../iconNames';
import { Icon } from '../icons';
import { useConversationDetail } from '../chat/queries';

/**
 * Maket 03 o'ng ustuni «Mijoz haqida» (`sh-mijoz`) — suhbat ma'lumotidan bor qismi: ID, karta
 * havolasi, murojaat (raqam, holat, mas'ul, bo'lim) va aloqa manzillari. Mashina, vazifa, buyurtma,
 * belgilar boshqa feature'larniki — bu yerga app sloti orqali qo'shiladi (hozir yo'q).
 */
export function ClientAside({ clientId }: { clientId: string }) {
  const { t } = useTranslation('conversations');
  // Chat bilan bir xil kalit — so'rov qayta ketmaydi.
  const detail = useConversationDetail(clientId);
  const d = detail.data;
  // Xato (masalan 404, C-07): bo'sh oq ustun qolmasin — chat kengayadi.
  if (!d && detail.isError) return null;
  if (!d) return <aside className="conv-aside" aria-label={t('aside.title')} />;
  const { client, owner, activeDeal, compose } = d;

  const contacts = new Map<
    string,
    { channel: (typeof compose.targets)[number]['channel']; address: string; account: string }
  >();
  for (const x of compose.targets) {
    const k = `${x.channel}|${x.address}`;
    if (!contacts.has(k))
      contacts.set(k, { channel: x.channel, address: x.address, account: x.accountName });
  }

  return (
    <aside className="conv-aside" aria-label={t('aside.title')}>
      <header className="conv-aside__head">
        <span className="conversations__head-icon" aria-hidden>
          <Icon name="user" />
        </span>
        <div className="conversations__head-text">
          <h2 className="conversations__title">{t('aside.title')}</h2>
          {client.number !== null && (
            <p className="conversations__hint">{t('aside.id', { number: client.number })}</p>
          )}
        </div>
      </header>
      <div className="conv-aside__actions">
        <Link className="ui-button" data-size="sm" to={`/clients/${client.id}`}>
          <Icon name="user" />
          {t('aside.card')}
        </Link>
      </div>
      {activeDeal && (
        <details className="conv-aside__section" open>
          <summary>
            <Icon name="chevronRight" className="conv-aside__chev" />
            {t('aside.deal')}
            <span className="conv-aside__num">
              {t('aside.dealNo', { number: activeDeal.number })}
            </span>
          </summary>
          <dl className="conv-aside__kv">
            <dt>{t('aside.status')}</dt>
            <dd>{t(`aside.dealStatus.${activeDeal.status}`)}</dd>
            <dt>{t('aside.owner')}</dt>
            <dd>{owner?.name ?? t('item.unassigned')}</dd>
            <dt>{t('aside.segment')}</dt>
            <dd>{t(`quickReplies.segments.${client.segment}`)}</dd>
          </dl>
        </details>
      )}
      {contacts.size > 0 && (
        <details className="conv-aside__section" open>
          <summary>
            <Icon name="chevronRight" className="conv-aside__chev" />
            {t('aside.contacts')}
          </summary>
          <ul className="conv-aside__contacts">
            {[...contacts.values()].map((c) => (
              <li key={`${c.channel}|${c.address}`}>
                <Icon name={channelIcon(c.channel)} />
                <span>
                  {c.address}
                  <small>
                    {t(`channels.${c.channel}`)} · {c.account}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}
