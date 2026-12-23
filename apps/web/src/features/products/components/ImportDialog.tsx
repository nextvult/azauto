import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Select, toast } from '@/ui';
import { Ico } from '../icons';
import { fileKind, guessFields, parseCsv, planImport } from '../importCsv';
import { productKeys } from '../keys';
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

/** CSV fayl hajmi chegarasi (brauzerda o'qiladi). */
const MAX_BYTES = 5 * 1024 * 1024;

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;
}

type Picked = { name: string; size: string; headers: string[]; body: string[][] };

type Props = { data: ProductsData; open: boolean; onClose: () => void };

/**
 * «Tovarlarni import qilish» (maket `#modal-tovar-import`): fayl → ustunlarni moslash → natija.
 * Namuna rejimi: CSV brauzerda o'qiladi va natija sahifadagi ro'yxatga qo'shiladi (serverga
 * yuborilmaydi). Excel fayllar backend moduli bilan o'qiladi — hozircha tushunarli xabar.
 */
export function ImportDialog({ data, open, onClose }: Props) {
  const { t } = useTranslation('products');
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<(() => void) | null>(null);
  const [file, setFile] = useState<Picked | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [map, setMap] = useState<ImportField[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setFile(null);
      setFileError(null);
      setMap([]);
      setSubmitted(false);
    }
  }

  const dupes = new Set(map.filter((f, i) => f !== 'skip' && map.indexOf(f) !== i));
  const noCode = !map.includes('code');
  const valid = file !== null && dupes.size === 0 && !noCode;
  const plan = useMemo(
    () =>
      file && valid ? planImport(file.body, map, data.products, t('import.updatedNow')) : null,
    [file, valid, map, data.products, t],
  );

  const pick = async (f: File) => {
    setSubmitted(false);
    const kind = fileKind(f.name);
    if (kind !== 'csv') {
      setFileError(kind === 'excel' ? t('import.excelLater') : t('import.badType'));
      return;
    }
    if (f.size > MAX_BYTES) {
      setFileError(t('import.tooBig'));
      return;
    }
    const rows = parseCsv(await f.text());
    const [headers, ...body] = rows;
    if (!headers || body.length === 0) {
      setFileError(t('import.empty'));
      return;
    }
    setFileError(null);
    setFile({ name: f.name, size: formatSize(f.size), headers, body });
    setMap(guessFields(headers));
  };

  const submit = () => {
    setSubmitted(true);
    if (!plan) return;
    queryClient.setQueryData<ProductsData>(productKeys.data(), (old) =>
      old ? { ...old, products: plan.products } : old,
    );
    toast.success(t('import.done', { count: plan.created + plan.updated, errors: plan.errors }));
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      // Fayl tanlangan, lekin import qilinmagan — yopishda tasdiq.
      dirty={file !== null}
      closeRef={closeRef}
      title={t('import.title')}
      description={t('import.description')}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('import.cancel')}
          </Button>
          <Button variant="primary" onClick={submit} disabled={!file}>
            <Ico name="yuklash" />
            {t('import.submit')}
          </Button>
        </>
      }
    >
      <div className="pd-import">
        <section className="pd-i-group">
          <h4>
            <b>1</b>
            {t('import.step1')}
          </h4>
          <p className="pd-i-hint">{t('import.step1Hint')}</p>
          <div className="pd-i-file">
            <Ico name="fayl" />
            <div className="pd-i-grow">
              <b>{file ? file.name : t('import.noFile')}</b>
              <div className="pd-i-muted">
                {file
                  ? t('import.fileMeta', {
                      rows: file.body.length,
                      cols: file.headers.length,
                      size: file.size,
                    })
                  : t('import.formats')}
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
              {file ? t('import.otherFile') : t('import.chooseFile')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept=".csv,.xlsx,.xls"
              aria-label={t('import.chooseFile')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void pick(f);
              }}
            />
          </div>
          {fileError && (
            <p className="pd-i-error" role="alert">
              {fileError}
            </p>
          )}
        </section>
        {file && (
          <>
            <section className="pd-i-group">
              <h4>
                <b>2</b>
                {t('import.step2')}
              </h4>
              <p className="pd-i-hint">{t('import.step2Hint')}</p>
              <div className="pd-i-map">
                <span className="pd-i-head">{t('import.source')}</span>
                <span />
                <span className="pd-i-head">{t('import.target')}</span>
                {file.headers.map((h, i) => (
                  <div key={`${i}-${h}`} className="pd-i-row">
                    <div className="pd-i-src">{h || '—'}</div>
                    <Ico name="ong" />
                    <Select
                      aria-label={t('import.mapFor', { column: h || i + 1 })}
                      aria-invalid={submitted && dupes.has(map[i] ?? 'skip') ? true : undefined}
                      value={map[i]}
                      onChange={(e) =>
                        setMap((m) =>
                          m.map((v, j) => (j === i ? (e.target.value as ImportField) : v)),
                        )
                      }
                      options={FIELDS.map((f) => ({ value: f, label: t(`field.${f}`) }))}
                    />
                  </div>
                ))}
              </div>
              {!valid && (submitted || noCode) && (
                <p className="pd-i-error" role="alert">
                  {noCode ? t('import.codeRequired') : t('import.duplicate')}
                </p>
              )}
            </section>
            {plan && (
              <section className="pd-i-group">
                <h4>
                  <b>3</b>
                  {t('import.step3')}
                </h4>
                <p className="pd-i-hint">{t('import.step3Hint')}</p>
                <dl className="pd-i-result">
                  <div>
                    <dt>{t('import.created')}</dt>
                    <dd>{plan.created}</dd>
                  </div>
                  <div>
                    <dt>{t('import.updated')}</dt>
                    <dd>{plan.updated}</dd>
                  </div>
                  <div>
                    <dt>{t('import.skipped')}</dt>
                    <dd>{plan.skipped}</dd>
                  </div>
                  <div>
                    <dt>{t('import.errors')}</dt>
                    <dd data-tone="danger">{plan.errors}</dd>
                  </div>
                </dl>
                {plan.errorRows.length > 0 && (
                  <p className="pd-i-muted pd-i-note">
                    {t('import.errorText', {
                      rows: plan.errorRows.slice(0, 10).join(', '),
                    })}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
