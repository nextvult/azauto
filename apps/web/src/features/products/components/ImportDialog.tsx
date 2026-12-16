import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Select, toast } from '@/ui';
import { Ico } from '../icons';
import type { ImportField, ProductsData } from '../types';

const FIELDS: readonly ImportField[] = [
  'code',
  'name',
  'brand',
  'catalogNo',
  'price',
  'wholesaleUsd',
  'stock',
  'skip',
];

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;
}

type Props = { data: ProductsData; open: boolean; onClose: () => void };

/**
 * «Tovarlarni import qilish» (maket `#modal-tovar-import`): fayl → ustunlarni moslash → natija.
 * Namuna rejimi: fayl serverga yuborilmaydi, natija raqamlari namuna.
 */
export function ImportDialog({ data, open, onClose }: Props) {
  const { t, i18n } = useTranslation('products');
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState(data.importFile);
  const [map, setMap] = useState<ImportField[]>(() => data.importColumns.map((c) => c.field));
  const [submitted, setSubmitted] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setFile(data.importFile);
      setMap(data.importColumns.map((c) => c.field));
      setSubmitted(false);
    }
  }

  const dupes = new Set(map.filter((f, i) => f !== 'skip' && map.indexOf(f) !== i));
  const noCode = !map.includes('code');
  const valid = dupes.size === 0 && !noCode;
  const r = data.importResult;

  const submit = () => {
    setSubmitted(true);
    if (!valid) return;
    toast.success(t('import.done', { count: r.created + r.updated, errors: r.errors }));
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('import.title')}
      description={t('import.description')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('import.cancel')}
          </Button>
          <Button variant="primary" onClick={submit}>
            <Ico name="yuklash" />
            {t('import.submit')}
          </Button>
        </>
      }
    >
      <div className="pr-import">
        <section className="pr-i-group">
          <h4>
            <b>1</b>
            {t('import.step1')}
          </h4>
          <p className="pr-i-hint">{t('import.step1Hint')}</p>
          <div className="pr-i-file">
            <Ico name="fayl" />
            <div className="pr-i-grow">
              <b>{file.name}</b>
              <div className="pr-i-muted">
                {t('import.fileMeta', { rows: file.rows, cols: file.cols, size: file.size })}
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
              {t('import.otherFile')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept=".xlsx,.xls,.csv"
              aria-label={t('import.chooseFile')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setFile({ ...file, name: f.name, size: formatSize(f.size) });
              }}
            />
          </div>
        </section>
        <section className="pr-i-group">
          <h4>
            <b>2</b>
            {t('import.step2')}
          </h4>
          <p className="pr-i-hint">{t('import.step2Hint')}</p>
          <div className="pr-i-map">
            <span className="pr-i-head">{t('import.source')}</span>
            <span />
            <span className="pr-i-head">{t('import.target')}</span>
            {data.importColumns.map((c, i) => (
              <div key={c.source} className="pr-i-row">
                <div className="pr-i-src">{c.source}</div>
                <Ico name="ong" />
                <Select
                  aria-label={t('import.mapFor', { column: c.source })}
                  aria-invalid={submitted && dupes.has(map[i] ?? 'skip') ? true : undefined}
                  value={map[i]}
                  onChange={(e) =>
                    setMap((m) => m.map((v, j) => (j === i ? (e.target.value as ImportField) : v)))
                  }
                  options={FIELDS.map((f) => ({ value: f, label: t(`field.${f}`) }))}
                />
              </div>
            ))}
          </div>
          {submitted && !valid && (
            <p className="pr-i-error" role="alert">
              {noCode ? t('import.codeRequired') : t('import.duplicate')}
            </p>
          )}
        </section>
        <section className="pr-i-group">
          <h4>
            <b>3</b>
            {t('import.step3')}
          </h4>
          <p className="pr-i-hint">{t('import.step3Hint')}</p>
          <dl className="pr-i-result">
            <div>
              <dt>{t('import.created')}</dt>
              <dd>{r.created}</dd>
            </div>
            <div>
              <dt>{t('import.updated')}</dt>
              <dd>{r.updated}</dd>
            </div>
            <div>
              <dt>{t('import.skipped')}</dt>
              <dd>{r.skipped}</dd>
            </div>
            <div>
              <dt>{t('import.errors')}</dt>
              <dd data-tone="danger">{r.errors}</dd>
            </div>
          </dl>
          <p className="pr-i-muted pr-i-note">
            {t('import.errorText', {
              rows: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(
                r.errorRows.map(String),
              ),
            })}
          </p>
        </section>
      </div>
    </Dialog>
  );
}
