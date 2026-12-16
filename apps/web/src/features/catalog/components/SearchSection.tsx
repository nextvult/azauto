import { useTranslation } from 'react-i18next';
import { Button, Field, Select, Tabs, toast } from '@/ui';
import { Ico } from '../icons';
import type { Axle, CatalogData, SearchMode, VehicleFilter } from '../types';

const AXLES: readonly Axle[] = ['front', 'rear', 'hand'];

type Props = {
  data: CatalogData;
  mode: SearchMode;
  onMode: (m: SearchMode) => void;
  query: string;
  onQuery: (q: string) => void;
  /** Namuna chipi: URL darhol yoziladi. */
  onPick: (q: string) => void;
  vehicle: VehicleFilter;
  onVehicle: (v: VehicleFilter) => void;
};

/** «1. Qidiruv» bo'limi (maket `.kt-qidiruv-tana`). */
export function SearchSection({
  data,
  mode,
  onMode,
  query,
  onQuery,
  onPick,
  vehicle,
  onVehicle,
}: Props) {
  const { t } = useTranslation('catalog');
  const models = data.models[vehicle.make] ?? [];
  return (
    <section className="ct-section ct-mb" aria-labelledby="ct-search-title">
      <div className="ct-section__head">
        <span className="ct-section__icon">
          <Ico name="qidiruv" />
        </span>
        <div className="ct-section__title">
          <h3 id="ct-search-title">{t('search.title')}</h3>
          <p>{t('search.description')}</p>
        </div>
      </div>
      <div className="ct-search">
        <div className="ct-search__row">
          <Tabs
            variant="segment"
            label={t('search.mode')}
            value={mode}
            onChange={onMode}
            items={[
              { value: 'number', label: t('search.byNumber') },
              { value: 'vehicle', label: t('search.byVehicle') },
            ]}
          />
          <label className="ct-search__big">
            <Ico name="qidiruv" />
            <input
              className="ui-input"
              type="text"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={t('search.placeholder')}
              aria-label={t('search.label')}
            />
          </label>
          <Button
            variant="ghost"
            title={t('search.aiHint')}
            onClick={() => toast.info(t('search.aiToast'))}
          >
            <Ico name="robot" />
            {t('search.ai')}
          </Button>
        </div>
        <div className="ct-samples">
          {t('search.samples')}
          {data.samples.map((s) => (
            <button key={s} type="button" className="ct-chip" onClick={() => onPick(s)}>
              {s}
            </button>
          ))}
        </div>
        {mode === 'vehicle' && (
          <div className="ct-vehicle">
            <Field label={t('search.make')}>
              <Select
                value={vehicle.make}
                onChange={(e) => {
                  const make = e.target.value;
                  onVehicle({ ...vehicle, make, model: data.models[make]?.[0] ?? '' });
                }}
                options={data.makes.map((m) => ({ value: m, label: m }))}
              />
            </Field>
            <Field label={t('search.model')}>
              <Select
                value={vehicle.model}
                onChange={(e) => onVehicle({ ...vehicle, model: e.target.value })}
                options={models.map((m) => ({ value: m, label: m }))}
              />
            </Field>
            <Field label={t('search.year')}>
              <Select
                value={vehicle.year}
                onChange={(e) => onVehicle({ ...vehicle, year: e.target.value })}
                options={data.years.map((y) => ({ value: String(y), label: String(y) }))}
              />
            </Field>
            <Field label={t('search.axle')}>
              <Select
                value={vehicle.axle}
                onChange={(e) => onVehicle({ ...vehicle, axle: e.target.value as Axle })}
                options={AXLES.map((a) => ({ value: a, label: t(`axle.${a}`) }))}
              />
            </Field>
          </div>
        )}
        <div className="ct-help">
          <Ico name="info" />
          <span>
            <b>{t('search.helpTitle')}</b> {t('search.help')}
          </span>
        </div>
      </div>
    </section>
  );
}
