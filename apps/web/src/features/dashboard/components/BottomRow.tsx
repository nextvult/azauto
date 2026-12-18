import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import type { DashboardDemo } from '../demo';
import { groupDigits } from '../format';
import { DashIcon } from '../icons';
import { Donut } from './charts';

/** Donut ranglari (maket: chart-1, chart-2, chart-3, border-strong, chart-5). */
const CHANNEL_COLORS = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
  'var(--color-border-strong)',
  'var(--color-chart-n)',
];

const comma = (n: number) => n.toFixed(1).replace('.', ',');

/** Pastki qator (maket `.grid-3`): haftalik savdo, murojaat kanallari, oxirgi buyurtmalar — namuna. */
export function BottomRow({ demo, todayWeekday }: { demo: DashboardDemo; todayWeekday: number }) {
  const { t } = useTranslation('dashboard');
  const navigate = useNavigate();
  const short = t('weekdaysShort', { returnObjects: true }) as string[];
  const sales = demo.weeklySales;
  const max = Math.max(...sales, 1);
  const total = sales.reduce((a, b) => a + b, 0);
  const chTotal = demo.channels.reduce((a, c) => a + c.count, 0) || 1;

  return (
    <div className="db-grid-3">
      <section className="db-card" aria-labelledby="db-weekly-title">
        <div className="db-card__head">
          <span className="db-card__icon">
            <DashIcon name="chart" />
          </span>
          <div className="db-card__title">
            <h3 id="db-weekly-title">{t('weekly.title')}</h3>
            <div className="db-card__hint">{t('weekly.hint', { total: comma(total) })}</div>
          </div>
        </div>
        <div className="db-card__body">
          <div className="db-bars">
            {sales.map((v, i) => {
              const isToday = i === sales.length - 1;
              const wd = (todayWeekday - (sales.length - 1 - i) + 7) % 7;
              return (
                <div key={i} className="db-bar">
                  <div
                    className="db-bar__col"
                    data-active={isToday || undefined}
                    style={{ '--h': `${Math.round((v / max) * 100)}%` } as CSSProperties}
                  >
                    <span className="db-bar__value">{comma(v)}</span>
                  </div>
                  <span className="db-bar__label" data-active={isToday || undefined}>
                    {isToday ? t('weekly.today') : short[wd]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="db-card" aria-labelledby="db-channels-title">
        <div className="db-card__head">
          <span className="db-card__icon">
            <DashIcon name="chat" />
          </span>
          <div className="db-card__title">
            <h3 id="db-channels-title">{t('channels.title')}</h3>
            <div className="db-card__hint">{t('channels.hint', { total: chTotal })}</div>
          </div>
        </div>
        <div className="db-card__body db-channels">
          <Donut values={demo.channels.map((c) => c.count)} colors={CHANNEL_COLORS}>
            <b>{chTotal}</b>
            <small>{t('channels.center')}</small>
          </Donut>
          <ul className="db-legend">
            {demo.channels.map((c, i) => (
              <li key={c.key}>
                <span
                  className="db-legend__swatch"
                  style={{ '--r': CHANNEL_COLORS[i % CHANNEL_COLORS.length] } as CSSProperties}
                />
                {c.label}
                <span className="db-num">{Math.round((c.count / chTotal) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="db-card" aria-labelledby="db-orders-title">
        <div className="db-card__head">
          <span className="db-card__icon">
            <DashIcon name="box" />
          </span>
          <div className="db-card__title">
            <h3 id="db-orders-title">{t('orders.title')}</h3>
            <div className="db-card__hint">{t('orders.hint')}</div>
          </div>
          <div className="db-card__actions">
            <Link className="db-link" to="/orders">
              {t('orders.all')}
              <DashIcon name="chevronRight" />
            </Link>
          </div>
        </div>
        <div className="db-list">
          {/* Namuna buyurtmada haqiqiy `id` yo'q: `state.open` (uuid) berilmaydi — faqat ro'yxatga
              o'tiladi; haqiqiy id bilan ochish F10 da (ish stoli API'ga ulanganda). */}
          {demo.recentOrders.map((o) => (
            <div
              key={o.id}
              className="db-row db-row--click"
              onClick={() => void navigate('/orders')}
            >
              <div className="db-row__main">
                <Link
                  to="/orders"
                  className="db-row__name db-row__name--md"
                  onClick={(e) => e.stopPropagation()}
                >
                  {o.number} · {o.client}
                </Link>
                <div className="db-row__note">{o.detail}</div>
              </div>
              <div className="db-order__side">
                <b className="db-num">{groupDigits(o.amount)}</b>
                <span
                  className={o.status === 'delivered' ? 'db-badge db-badge--success' : 'db-badge'}
                >
                  {t(`orders.${o.status}`)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
