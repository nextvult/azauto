import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import {
  Badge,
  Button,
  ErrorState,
  Input,
  PageHeader,
  Reveal,
  Skeleton,
  SkeletonGroup,
  VisuallyHidden,
  toast,
} from '@/ui';
import { findTariff, formatSum, formatWeight, parseWeight, stepWeight } from '../calc';
import {
  IconBox,
  IconCatalog,
  IconCopy,
  IconInfo,
  IconMinus,
  IconMoney,
  IconPlus,
  IconPost,
  IconSettings,
} from '../icons';
import { usePostCalcData } from '../queries';
import type { PostCalcData } from '../types';
import '../postCalc.css';

const STEP = 0.5;

/** Maket «Pochta hisoblash» (`#/pochta`): og'irlik → tarif oralig'i → narx. */
export default function PostCalcPage() {
  const { t } = useTranslation('postCalc');
  const query = usePostCalcData();

  return (
    <div className="pc-page">
      <PageHeader
        icon={<IconPost />}
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Badge variant="outline">{t('demoBadge')}</Badge>
            {/* Sozlamalarda tariflar bo'limi hali yo'q (backend moduli kelganda havola bo'ladi). */}
            <Button disabled title={t('editTariffsSoon')}>
              <IconSettings />
              {t('editTariffs')}
            </Button>
          </>
        }
      />
      {query.data ? (
        <Calculator data={query.data} />
      ) : query.isError ? (
        <ErrorState message={t('loadError')} onRetry={() => void query.refetch()} />
      ) : (
        <PostCalcSkeleton />
      )}
    </div>
  );
}

function Calculator({ data }: { data: PostCalcData }) {
  const { t } = useTranslation('postCalc');
  const { locale } = useLocale();
  const [raw, setRaw] = useState(() => formatWeight(data.initialWeight));

  const weight = parseWeight(raw);
  const tariff = findTariff(data.tariffs, weight);
  const rangeText = (from: number, to: number) =>
    t('table.rangeValue', { from: formatWeight(from), to: formatWeight(to) });
  const currentRange = tariff ? rangeText(tariff.from, tariff.to) : null;
  const sum = (n: number) => t('table.priceValue', { price: formatSum(n) });

  const step = (delta: number) => setRaw(formatWeight(stepWeight(weight, delta)));

  const copy = () => {
    if (!tariff) {
      toast.info(t('price.enterWeight'));
      return;
    }
    const text = t('price.copyText', {
      weight: formatWeight(weight),
      price: formatSum(tariff.price),
    });
    // «Nusxalandi» faqat haqiqatan nusxalanganda (soxta muvaffaqiyat yo'q).
    const done = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'));
    done.then(
      () => toast.success(t('price.copied')),
      () => toast.error(t('price.copyFailed', { text })),
    );
  };

  return (
    <Reveal>
      <div className="pc-top">
        <section className="pc-section" aria-labelledby="pc-weight-title">
          <SectionHead
            icon={<IconBox />}
            id="pc-weight-title"
            title={t('weight.title')}
            hint={t('weight.hint')}
          />
          <div className="pc-section__body">
            <div className="pc-weight">
              <Button
                data-icon-only=""
                aria-label={t('weight.decrease')}
                title={t('weight.decreaseTip')}
                onClick={() => step(-STEP)}
              >
                <IconMinus />
              </Button>
              <Input
                className="pc-weight__input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label={t('weight.input')}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
              />
              <span className="pc-weight__unit" aria-hidden="true">
                {t('weight.unit')}
              </span>
              <Button
                data-icon-only=""
                aria-label={t('weight.increase')}
                title={t('weight.increaseTip')}
                onClick={() => step(STEP)}
              >
                <IconPlus />
              </Button>
            </div>
            <div className="pc-quick-label" id="pc-quick-label">
              {t('weight.quick')}
            </div>
            <div className="pc-chips" role="group" aria-labelledby="pc-quick-label">
              {data.quickWeights.map((w) => (
                <button
                  key={w}
                  type="button"
                  className="pc-chip"
                  aria-pressed={weight === w}
                  onClick={() => setRaw(formatWeight(w))}
                >
                  {t('weight.quickItem', { weight: formatWeight(w) })}
                </button>
              ))}
            </div>
            <p className="pc-help">
              <IconInfo />
              <span>{t('weight.boundaryHelp')}</span>
            </p>
          </div>
        </section>

        <section className="pc-section" aria-labelledby="pc-price-title">
          <SectionHead
            icon={<IconMoney />}
            id="pc-price-title"
            title={t('price.title')}
            hint={t('price.hint')}
            action={<Badge>{currentRange ?? '—'}</Badge>}
          />
          <div className="pc-section__body">
            <div className="pc-price-label">{t('price.label')}</div>
            <div className="pc-price" aria-live="polite">
              {/* Narx almashganda yangi qiymat yumshoq kiradi (kalit — qiymat). */}
              <span key={tariff?.price ?? '—'} className="pc-price__value ui-reveal">
                {tariff ? formatSum(tariff.price) : '—'}
              </span>
              <small>{t('price.currency')}</small>
            </div>
            <dl className="pc-rows">
              <div className="pc-row">
                <dt>{t('price.weight')}</dt>
                <dd>{weight > 0 ? `${formatWeight(weight)} ${t('weight.unit')}` : '—'}</dd>
              </div>
              <div className="pc-row">
                <dt>{t('price.range')}</dt>
                <dd>{currentRange ?? t('price.outOfRange')}</dd>
              </div>
              <div className="pc-row">
                <dt>{t('price.rangePrice')}</dt>
                <dd>{tariff ? sum(tariff.price) : '—'}</dd>
              </div>
              <div className="pc-row">
                <dt>{t('price.term')}</dt>
                <dd>{data.deliveryTerm[locale]}</dd>
              </div>
            </dl>
            <div className="pc-action">
              <Button variant="primary" onClick={copy}>
                <IconCopy />
                {t('price.copy')}
              </Button>
            </div>
          </div>
        </section>
      </div>

      <section className="pc-section" aria-labelledby="pc-table-title">
        <SectionHead
          icon={<IconCatalog />}
          id="pc-table-title"
          title={
            <>
              {t('table.title')} <Badge>{t('table.count', { n: data.tariffs.length })}</Badge>
            </>
          }
          hint={t('table.hint')}
        />
        <div className="pc-table-wrap">
          <table className="ui-table pc-table">
            <thead>
              <tr>
                <th scope="col">{t('table.range')}</th>
                <th scope="col" className="pc-num">
                  {t('table.price')}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.tariffs.map((row) => {
                const active = row === tariff;
                return (
                  <tr key={`${row.from}-${row.to}`} data-active={active || undefined}>
                    <td>
                      {rangeText(row.from, row.to)}
                      {active && <VisuallyHidden>{` (${t('table.current')})`}</VisuallyHidden>}
                    </td>
                    <td className="pc-num">{sum(row.price)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </Reveal>
  );
}

/**
 * Tariflar kelguncha: ikki yuqori bo'lim (og'irlik, narx; 384 px) va tariflar jadvali (388 px) —
 * haqiqiy bloklar balandligida, mazmun kelganda siljish yo'q.
 */
function PostCalcSkeleton() {
  const head = (
    <div className="pc-section__head">
      <Skeleton shape="block" width={30} height={30} />
      <div style={{ display: 'grid', gap: 6, flex: 1 }}>
        <Skeleton width={120} height={14} />
        <Skeleton width="60%" height={10} />
      </div>
    </div>
  );
  return (
    <SkeletonGroup gap={0}>
      <div className="pc-top">
        {[0, 1].map((i) => (
          <div key={i} className="pc-section" style={{ minHeight: 384 }}>
            {head}
            <div className="pc-section__body" style={{ display: 'grid', gap: 14 }}>
              <Skeleton width="70%" height={44} />
              <Skeleton width="90%" height={12} />
              <Skeleton width="80%" height={12} />
              <Skeleton width="60%" height={12} />
            </div>
          </div>
        ))}
      </div>
      <div className="pc-section" style={{ minHeight: 388 }}>
        {head}
        <div className="pc-section__body" style={{ display: 'grid', gap: 16 }}>
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} width={i % 2 ? '85%' : '95%'} />
          ))}
        </div>
      </div>
    </SkeletonGroup>
  );
}

function SectionHead({
  icon,
  id,
  title,
  hint,
  action,
}: {
  icon: ReactNode;
  id: string;
  title: ReactNode;
  hint: string;
  action?: ReactNode;
}) {
  return (
    <div className="pc-section__head">
      <span className="pc-section__icon" aria-hidden="true">
        {icon}
      </span>
      <div className="pc-section__name">
        <h3 id={id}>{title}</h3>
        <div className="pc-section__hint">{hint}</div>
      </div>
      {action && <div className="pc-section__action">{action}</div>}
    </div>
  );
}
