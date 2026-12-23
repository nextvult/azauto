import type { MetaOauthResponse, Segment } from '@azauto/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Button, Checkbox, Dialog } from '@/ui';
import { metaConnectSelected, metaOauthCallback } from '../api';
import { useIntegrationMutation, useIntegrationSettings, useMetaApp } from '../queries';
import { SegmentField } from './fields';
import { ErrorText } from './parts';

/** Meta qaytaradigan manzil — shu sahifaning o'zi (`?code=` bilan qaytadi). */
function oauthRedirectUri(pathname: string): string {
  return `${window.location.origin}${pathname}`;
}

/**
 * «Facebook bilan ulash» (9.6.2, manba 4.15): Meta oynasi `config_id` bilan ochiladi → `code` →
 * `POST /meta/oauth/callback` → sahifa va Instagram akkauntlarini tanlash → `POST /meta/connect`.
 * Meta ilovasi (App ID va Login configuration ID) kiritilmaguncha tugma o'chiq.
 */
export function FacebookConnect({ pathname }: { pathname: string }) {
  const { t } = useTranslation('integrations');
  const app = useMetaApp();
  const settings = useIntegrationSettings();
  const [params, setParams] = useSearchParams();
  const [picked, setPicked] = useState<MetaOauthResponse | null>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [instagram, setInstagram] = useState<string[]>([]);
  const [segment, setSegment] = useState<Segment>('RETAIL');
  const started = useRef(false);

  const callback = useIntegrationMutation(metaOauthCallback, {
    onSuccess: (r) => {
      setPicked(r);
      setPages(r.pages.map((p) => p.id));
      setInstagram(r.instagram.map((i) => i.id));
    },
  });
  const connect = useIntegrationMutation(metaConnectSelected, { onSuccess: () => setPicked(null) });

  const code = params.get('code');
  useEffect(() => {
    if (!code || started.current) return;
    started.current = true;
    const next = new URLSearchParams(params);
    next.delete('code');
    next.delete('state');
    setParams(next, { replace: true });
    callback.mutate({ code, redirectUri: oauthRedirectUri(pathname) });
  }, [code, params, setParams, callback, pathname]);

  const cfg =
    app.data && 'webhookUrl' in app.data
      ? (app.data.integration.config as { appId?: string; loginConfigId?: string | null })
      : null;
  const version =
    (settings.data?.items.find((i) => i.key === 'meta.graphVersion')?.value as
      string | undefined) ?? 'v23.0';
  const open = () => {
    if (!cfg?.appId || !cfg.loginConfigId) return;
    const q = new URLSearchParams({
      client_id: cfg.appId,
      config_id: cfg.loginConfigId,
      redirect_uri: oauthRedirectUri(pathname),
      response_type: 'code',
      override_default_response_type: 'true',
    });
    window.location.assign(`https://www.facebook.com/${version}/dialog/oauth?${q.toString()}`);
  };
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  return (
    <>
      <Button
        variant="primary"
        disabled={!cfg?.appId || !cfg.loginConfigId}
        loading={callback.isPending}
        onClick={open}
      >
        {t('meta.facebookConnect')}
      </Button>
      <ErrorText error={callback.error} />
      <Dialog
        open={!!picked}
        onClose={() => setPicked(null)}
        title={t('meta.pickTitle')}
        footer={
          <>
            <Button onClick={() => setPicked(null)}>{t('action.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!pages.length && !instagram.length}
              loading={connect.isPending}
              onClick={() =>
                picked &&
                connect.mutate({
                  sessionKey: picked.sessionKey,
                  pageIds: pages,
                  instagramIds: instagram,
                  segment,
                })
              }
            >
              {t('action.connect')}
            </Button>
          </>
        }
      >
        <fieldset className="int-picks">
          <legend>{t('meta.pages')}</legend>
          {picked?.pages.map((p) => (
            <Checkbox
              key={p.id}
              label={p.name}
              checked={pages.includes(p.id)}
              onChange={() => setPages((l) => toggle(l, p.id))}
            />
          ))}
        </fieldset>
        <fieldset className="int-picks">
          <legend>{t('meta.instagram')}</legend>
          {picked?.instagram.map((i) => (
            <Checkbox
              key={i.id}
              label={i.username ? `@${i.username}` : i.id}
              checked={instagram.includes(i.id)}
              onChange={() => setInstagram((l) => toggle(l, i.id))}
            />
          ))}
        </fieldset>
        <SegmentField value={segment} onChange={setSegment} />
        <ErrorText error={connect.error} />
      </Dialog>
    </>
  );
}
