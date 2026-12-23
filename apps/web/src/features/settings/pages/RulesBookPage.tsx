import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Button, Field, Input, Textarea, toast } from '@/ui';
import { SettingsCard } from '../components/SettingsCard';
import { SettingsForm } from '../components/SettingsForm';
import { errorAt, objectCodec, type SettingCodec } from '../form';
import { downloadPrintFile, usePrintJob, useStartPrint } from '../opsQueries';
import type { SettingsFormApi } from '../useSettingsForm';

/**
 * `/settings/rules-book` — «Kelishilgan qoidalar kitobi» (manba 06: 3.9, 3.10; tz/09 7.10.4).
 * Matn `Setting print.rulesBook` (uz/ru: sarlavha + matn), «Chop etish» — `RULES_BOOK` PDF
 * (`POST /print/jobs`), tayyor bo'lgach yangi oynada ochiladi va brauzerning chop etish oynasi chaqiriladi.
 */
const CODECS: readonly SettingCodec[] = [objectCodec('print.rulesBook')];
const LANGS = ['uz', 'ru'] as const;

function PrintButton({ disabled }: { disabled: boolean }) {
  const { t, i18n } = useTranslation('settings');
  const start = useStartPrint();
  const [jobId, setJobId] = useState<string | null>(null);
  const job = usePrintJob(jobId);
  const win = useRef<Window | null>(null);

  // Tugagan ish bir marta ishlanadi (ref — faqat effekt ichida).
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const data = job.data;
    if (!jobId || !data || data.id !== jobId || handled.current === jobId) return;
    if (data.status === 'FAILED') {
      handled.current = jobId;
      win.current?.close();
      win.current = null;
      toast.error(t(`errors:${data.error ?? 'UNKNOWN'}`, { defaultValue: t('errors:UNKNOWN') }));
    } else if (data.status === 'DONE') {
      handled.current = jobId;
      void downloadPrintFile(jobId).then(
        (blob) => {
          const url = URL.createObjectURL(blob);
          const w = win.current;
          win.current = null;
          if (w && !w.closed) {
            w.location.href = url;
            w.addEventListener('load', () => w.print(), { once: true });
          } else {
            window.open(url, '_blank', 'noopener');
          }
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        },
        (e: unknown) => toast.error(errorMessage(e)),
      );
    }
  }, [job.data, jobId, t]);
  const waiting = !!jobId && job.data?.status !== 'DONE' && job.data?.status !== 'FAILED';

  const onPrint = () => {
    // Oyna bosish paytida ochiladi (keyin ochilsa brauzer qalqib chiquvchi oynani bloklaydi).
    win.current = window.open('', '_blank');
    start.mutate(
      { type: 'RULES_BOOK', params: {}, locale: i18n.language === 'ru' ? 'ru' : 'uz' },
      {
        onSuccess: (r) => setJobId(r.jobId),
        onError: (e) => {
          win.current?.close();
          win.current = null;
          toast.error(errorMessage(e));
        },
      },
    );
  };

  return (
    <Button
      size="sm"
      variant="secondary"
      loading={start.isPending || waiting}
      disabled={disabled}
      onClick={onPrint}
    >
      {t('rulesBook.print')}
    </Button>
  );
}

function Fields({ api }: { api: SettingsFormApi }) {
  const { t } = useTranslation('settings');
  const { register, formState } = api.form;
  const errors = formState.errors;
  return (
    <>
      {LANGS.map((lng) => (
        <SettingsCard
          key={lng}
          id={`rules-book-${lng}`}
          icon="list"
          title={t(`rulesBook.lang.${lng}`)}
          actions={lng === 'uz' ? <PrintButton disabled={formState.isDirty} /> : undefined}
        >
          <Field
            label={t('rulesBook.titleField')}
            error={errorAt(errors, `print.rulesBook.${lng}`)}
          >
            <Input {...register(`print.rulesBook.${lng}.title`)} maxLength={300} />
          </Field>
          <div className="settings-field settings-field--full">
            <Field label={t('rulesBook.body')}>
              <Textarea
                {...register(`print.rulesBook.${lng}.body`)}
                rows={16}
                maxLength={200_000}
              />
            </Field>
          </div>
        </SettingsCard>
      ))}
    </>
  );
}

export default function RulesBookPage() {
  return <SettingsForm codecs={CODECS}>{(api) => <Fields api={api} />}</SettingsForm>;
}
