import type { FunnelItem, SourceItem } from '@azauto/shared';
import type { TFunction } from 'i18next';

/**
 * Foiz (tz/09 7.3.2, manba 05: 8.2): 0 dan katta va 10% dan kichik — 1 xona («0,3%»), aks holda
 * butun son; `null` (bo'luvchi 0) — «—».
 */
export function formatPct(v: number | null | undefined, locale: string): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const digits = v > 0 && v < 10 ? 1 : 0;
  const n = new Intl.NumberFormat(locale === 'ru' ? 'ru-RU' : 'uz-Latn-UZ', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(digits ? Math.round(v * 10) / 10 : Math.round(v));
  return `${n}%`;
}

/** Birinchi javob medianasi: soniya → «4 daq» / «45 s» / «1 soat 5 daq». */
export function formatDuration(sec: number, t: TFunction): string {
  const s = Math.round(sec);
  if (s < 60) return t('analytics:units.sec', { n: s });
  const m = Math.round(s / 60);
  if (m < 60) return t('analytics:units.min', { n: m });
  return t('analytics:units.hourMin', { h: Math.floor(m / 60), m: m % 60 });
}

type Named = { code: string; name: string };

/**
 * Manba nomi: guruh — `nameUz`/`nameRu`; guruhga tushmagan xom kalit (7.3.5, «o'z nomi bilan»):
 * `code:<kod>` → `clients.sources` dagi nom, `ls:<tur>` → lid manbasi turi, `unknown` → «Noma'lum».
 */
export function sourceName(
  s: Pick<SourceItem, 'key' | 'isGroup' | 'name' | 'nameUz' | 'nameRu'>,
  ctx: { locale: string; sources: readonly Named[]; t: TFunction },
): string {
  if (s.isGroup) return (ctx.locale === 'ru' ? s.nameRu || s.nameUz : s.nameUz) || s.key;
  const raw = s.name ?? s.key;
  if (raw === 'unknown') return ctx.t('analytics:sources.unknown');
  if (raw.startsWith('code:')) {
    const code = raw.slice(5);
    return ctx.sources.find((x) => x.code.toLowerCase() === code)?.name ?? code;
  }
  if (raw.startsWith('ls:')) {
    const kind = raw.slice(3);
    // `:` i18n kalitida nom maydoni ajratgichi — `_` bilan (`CHANNEL_TELEGRAM`).
    return ctx.t(`analytics:sources.ls.${kind.replace(/:/g, '_')}`, { defaultValue: kind });
  }
  return raw;
}

/** Voronka qatori nomi: «Yangi kelganlar», bosqich nomi (joriy tilda), «Sotildi», «Olmadi». */
export function funnelName(f: FunnelItem, locale: string, t: TFunction): string {
  if (f.kind !== 'STAGE') return t(`analytics:funnel.${f.kind}`);
  const name = locale === 'ru' ? f.nameRu || f.nameUz : f.nameUz;
  return name || t('analytics:funnel.deletedStage');
}
