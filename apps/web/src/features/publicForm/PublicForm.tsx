import type { Locale } from '@azauto/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { appLogoUrl } from '@/app/brand';
import { Banner, Button, ErrorState, Field, Input, Spinner, Textarea } from '@/ui';
import { Icon } from '@/ui/icons';
import { submitPublicForm } from './api';
import {
  buildBody,
  detectFormLocale,
  fieldErrorsFromDetails,
  HONEYPOT,
  initialValues,
  MAX_LENGTH,
  validate,
  type FieldErrorCode,
  type PublicFormView,
} from './model';
import { usePublicForm } from './usePublicForm';
import './publicForm.css';

type Props = {
  slug: string | undefined;
  /** Berilmasa brauzer tilidan (F.8.4). */
  locale?: Locale;
};

type Notice = 'tooMany' | 'failed' | null;

function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  return navigator.languages.length > 0 ? navigator.languages : [navigator.language];
}

/**
 * Ochiq forma (`/f/:slug`, F.8.4, manba 3.4): login talab qilinmaydi. Router'ga bog'liq emas —
 * alohida kirish nuqtasidan (`slug` URL'dan) ham shu komponent chiziladi. Faqat `@/api/client`ning
 * ochiq varianti, `@/ui` va i18n; Shell, auth holati, socket va TanStack Query yo'q.
 */
export function PublicForm({ slug, locale }: Props) {
  const lng = locale ?? detectFormLocale(browserLanguages());
  // Xodim tanlagan til (storage) emas, brauzer tili: `lng` bilan qat'iy tarjima (global til o'zgarmaydi).
  const { t } = useTranslation('publicForm', { lng });
  const { state, retry, markNotFound } = usePublicForm(slug);

  // Tab sarlavhasi forma nomidan (FormView); forma yo'q bo'lsa — «Forma topilmadi».
  const notFoundTitle = t('notFound.title');
  useEffect(() => {
    if (state.status === 'notFound') document.title = notFoundTitle;
  }, [state.status, notFoundTitle]);

  let content;
  if (state.status === 'loading') {
    content = <Spinner label={t('loading')} />;
  } else if (state.status === 'notFound') {
    content = (
      <div className="pf-card" role="status">
        <h1 className="pf-title">{t('notFound.title')}</h1>
        <p className="pf-muted">{t('notFound.hint')}</p>
      </div>
    );
  } else if (state.status === 'error') {
    content = <ErrorState message={t('loadError')} onRetry={retry} />;
  } else {
    content = <FormView slug={slug ?? ''} form={state.form} lng={lng} onGone={markNotFound} />;
  }

  return (
    <main className="pf-page" lang={lng}>
      {content}
    </main>
  );
}

function FormView({
  slug,
  form,
  lng,
  onGone,
}: {
  slug: string;
  form: PublicFormView;
  lng: Locale;
  onGone: () => void;
}) {
  const { t } = useTranslation('publicForm', { lng });
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(form.fields));
  const [errors, setErrors] = useState<Record<string, FieldErrorCode>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [sending, setSending] = useState(false);
  // Ikki marta tez bosish: holat (`sending`) keyingi chizishgacha eski — ref darhol to'sadi.
  const sendingRef = useRef(false);
  const [done, setDone] = useState(false);
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  // Yuborishdagi xatodan keyin fokus birinchi xato maydonga (klaviatura/ekran o'qish moslamasi).
  const [focusError, setFocusError] = useState(0);

  useEffect(() => {
    if (focusError === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusError]);

  useEffect(() => {
    if (done) successRef.current?.focus();
  }, [done]);

  useEffect(() => {
    document.title = form.title;
  }, [form.title]);

  const setValue = (key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    // Xato qiymat o'zgarishi bilan yo'qoladi; qayta yuborishda yana tekshiriladi.
    setErrors((e) => {
      if (!(key in e)) return e;
      const next = { ...e };
      delete next[key];
      return next;
    });
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sendingRef.current) return;
    setNotice(null);
    const found = validate(form.fields, values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFocusError((n) => n + 1);
      return;
    }
    sendingRef.current = true;
    setSending(true);
    try {
      await submitPublicForm(slug, buildBody(form.fields, values, honeypot.current?.value ?? ''));
      setDone(true);
    } catch (err) {
      if (isApiError(err) && err.code === 'VALIDATION_ERROR') {
        setErrors(fieldErrorsFromDetails(err.details));
        setFocusError((n) => n + 1);
      } else if (isApiError(err) && err.status === 404) {
        onGone(); // forma shu orada to'xtatilgan yoki o'chirilgan
      } else if (isApiError(err) && err.status === 429) {
        setNotice('tooMany');
      } else {
        setNotice('failed');
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  // Maket kirish sahifasidagi logotip plitkasi uslubida: logotip yoki kompaniya nomi.
  // Logotip: forma javobidagi (sozlama) → deploy logotipi (`VITE_APP_LOGO`); yuklanmasa — nom.
  const logoUrl = form.logoUrl ?? appLogoUrl();
  const header =
    logoUrl && logoUrl !== failedLogo ? (
      <img
        className="pf-logo"
        src={logoUrl}
        alt={form.companyName ?? ''}
        onError={() => setFailedLogo(logoUrl)}
      />
    ) : form.companyName ? (
      <p className="pf-company">{form.companyName}</p>
    ) : null;

  if (done) {
    return (
      <div className="pf-card pf-card--done" ref={successRef} tabIndex={-1}>
        {header}
        <Icon name="success" className="pf-success__icon" />
        <h1 className="pf-title">{form.title}</h1>
        <p className="pf-muted" role="status">
          {t('success')}
        </p>
      </div>
    );
  }

  return (
    <form ref={formRef} className="pf-card" onSubmit={(e) => void onSubmit(e)} noValidate>
      {header}
      <div className="pf-head">
        <h1 className="pf-title">{form.title}</h1>
        {form.description && <p className="pf-muted">{form.description}</p>}
      </div>
      {notice && (
        <Banner tone="danger" role="alert">
          {t(`notice.${notice}`)}
        </Banner>
      )}
      {form.fields.map((f) => {
        const error = errors[f.key];
        const common = {
          name: f.key,
          value: values[f.key] ?? '',
          maxLength: MAX_LENGTH[f.type],
          required: f.required,
        };
        return (
          <Field
            key={f.key}
            label={f.label}
            required={f.required}
            error={error ? t(`errors.${error}`) : undefined}
          >
            {f.type === 'TEXTAREA' ? (
              <Textarea {...common} rows={4} onChange={(e) => setValue(f.key, e.target.value)} />
            ) : (
              <Input
                {...common}
                type={f.type === 'PHONE' ? 'tel' : 'text'}
                inputMode={f.type === 'PHONE' ? 'tel' : undefined}
                autoComplete={f.type === 'PHONE' ? 'tel' : undefined}
                onChange={(e) => setValue(f.key, e.target.value)}
              />
            )}
          </Field>
        );
      })}
      {/* Bot tuzog'i (1.11.3): odamga ko'rinmaydi va fokus olmaydi; to'ldirilsa server jim tashlaydi. */}
      <div className="pf-hp" aria-hidden="true">
        <label>
          {t('honeypot')}
          <Input ref={honeypot} name={HONEYPOT} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <Button type="submit" variant="primary" className="pf-submit" loading={sending}>
        {form.buttonText}
      </Button>
    </form>
  );
}
