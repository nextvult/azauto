import type { CoachMistakesResponse } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Button, Checkbox, Field, Input, Table } from '@/ui';
import { createTelegramLinkToken, fetchCoachMistakes, unlinkTelegram } from '../api';
import { YesNo } from '../components/fields';
import {
  Card,
  ConfirmButton,
  ErrorText,
  FullRow,
  LoadError,
  PageSkeleton,
  Stack,
} from '../components/parts';
import { numOrNull, SaveRow, useSettingsDraft } from '../components/settingsDraft';
import { useCoachMonthly, useIntegrationMutation, useTelegramLinks } from '../queries';
import { useFormat } from '../useFormat';

const COACH_KEYS = ['coach.enabled', 'coach.dailyReportAt', 'coach.minTalkSec'] as const;

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

/**
 * `/settings/coach` — Suhbat murabbiyi (manba 4.22, tz/11 9.13–9.14): xodimlarning Telegram
 * botiga ulanishi («📲 Havola» — 15 daqiqa, «O'zimni Telegram'ga ulash», ✅/⚪, N/M), oylik
 * ko'rsatkichlar (gaplashilgan %, suhbat vaqti, ball, baholangan, xabarlar, sotuv) va
 * «✨ AI: takrorlanuvchi xatolar».
 */
export default function CoachPage() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const canLinkOthers = usePermission('telegram.linkOthers');
  const [month, setMonth] = useState(currentMonth);
  const links = useTelegramLinks(canLinkOthers);
  const monthly = useCoachMonthly(month);
  const draft = useSettingsDraft(COACH_KEYS);
  const [link, setLink] = useState<{ userId: string | null; url: string } | null>(null);
  const token = useIntegrationMutation(
    (userId: string | null) => createTelegramLinkToken(userId ?? undefined),
    { onSuccess: (r, userId) => setLink({ userId, url: r.url }) },
  );
  const unlink = useIntegrationMutation(unlinkTelegram);
  const [mistakes, setMistakes] = useState<CoachMistakesResponse | null>(null);
  const ai = useIntegrationMutation(fetchCoachMistakes, { onSuccess: setMistakes });

  if (monthly.isPending) return <PageSkeleton />;
  if (monthly.isError)
    return <LoadError error={monthly.error} onRetry={() => void monthly.refetch()} />;

  const names = new Map(monthly.data.items.map((i) => [i.userId, i.name]));
  for (const l of links.data?.items ?? []) names.set(l.userId, l.name);
  const mistakeItems =
    (
      mistakes?.data as {
        items?: Array<{ userId: string | null; mistakes: Array<{ text: string; count: number }> }>;
      } | null
    )?.items ?? [];

  return (
    <Stack>
      <Card id="int-coach-settings" title={t('coach.settingsTitle')}>
        <div className="settings-field settings-field--full">
          <Checkbox
            appearance="switch"
            label={t('coach.enabled')}
            checked={draft.value<boolean>('coach.enabled')}
            onChange={(e) => draft.set('coach.enabled', e.currentTarget.checked)}
          />
        </div>
        <Field label={t('coach.dailyReportAt')}>
          <Input
            type="time"
            value={draft.value<string>('coach.dailyReportAt')}
            onChange={(e) => draft.set('coach.dailyReportAt', e.currentTarget.value)}
          />
        </Field>
        <Field label={t('coach.minTalkSec')}>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            value={draft.value<number | null>('coach.minTalkSec') ?? ''}
            onChange={(e) => draft.set('coach.minTalkSec', numOrNull(e.currentTarget.value))}
          />
        </Field>
        <SaveRow draft={draft} />
      </Card>

      <Card
        id="int-coach-links"
        title={
          links.data
            ? t('coach.linksTitleCount', { linked: links.data.linked, total: links.data.total })
            : t('coach.linksTitle')
        }
        flush
        actions={
          <Button
            size="sm"
            loading={token.isPending && token.variables === null}
            onClick={() => token.mutate(null)}
          >
            {t('coach.linkSelf')}
          </Button>
        }
      >
        {canLinkOthers && (
          <Table
            aria-label={t('coach.linksTitle')}
            rows={links.data?.items ?? []}
            rowKey={(r) => r.userId}
            empty={t('empty.staff')}
            columns={[
              { key: 'name', header: t('col.staff'), cell: (r) => r.name },
              { key: 'linked', header: t('coach.linked'), cell: (r) => <YesNo value={r.linked} /> },
              {
                key: 'username',
                header: t('coach.username'),
                cell: (r) => (r.username ? `@${r.username}` : '—'),
              },
              {
                key: 'actions',
                header: <span className="ui-visually-hidden">{t('col.actions')}</span>,
                cell: (r) =>
                  r.linked ? (
                    <ConfirmButton
                      label={t('action.disconnect')}
                      title={t('confirm.disconnectTitle', { name: r.name })}
                      text={t('confirm.unlinkText')}
                      onConfirm={() => unlink.mutateAsync(r.userId)}
                    />
                  ) : (
                    <Button
                      size="sm"
                      loading={token.isPending && token.variables === r.userId}
                      onClick={() => token.mutate(r.userId)}
                    >
                      {t('coach.link')}
                    </Button>
                  ),
              },
            ]}
          />
        )}
        {link && (
          <FullRow>
            <Field
              label={
                link.userId ? (names.get(link.userId) ?? t('coach.linkUrl')) : t('coach.linkUrl')
              }
            >
              <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
            </Field>
            <a
              className="ui-button"
              data-size="sm"
              href={link.url}
              target="_blank"
              rel="noreferrer"
            >
              {t('action.open')}
            </a>
          </FullRow>
        )}
        <ErrorText error={links.error ?? token.error ?? unlink.error} />
      </Card>

      <Card
        id="int-coach-monthly"
        title={t('coach.monthlyTitle')}
        flush
        actions={
          <>
            <Input
              type="month"
              aria-label={t('coach.month')}
              value={month}
              max={currentMonth()}
              onChange={(e) => e.currentTarget.value && setMonth(e.currentTarget.value)}
            />
            {canLinkOthers && (
              <Button size="sm" loading={ai.isPending} onClick={() => ai.mutate(month)}>
                {t('coach.aiMistakes')}
              </Button>
            )}
          </>
        }
      >
        <Table
          aria-label={t('coach.monthlyTitle')}
          rows={monthly.data.items}
          rowKey={(r) => r.userId}
          empty={t('empty.coach')}
          columns={[
            { key: 'name', header: t('col.staff'), cell: (r) => r.name ?? '—' },
            {
              key: 'talked',
              header: t('coach.talkedPct'),
              cell: (r) => (r.talkedPct === null ? '—' : `${r.talkedPct}%`),
            },
            {
              key: 'talk',
              header: t('coach.talkMin'),
              cell: (r) => fmt.number(Math.round(r.talkSec / 60)),
            },
            {
              key: 'score',
              header: t('coach.score'),
              cell: (r) =>
                r.avgScore === null ? (
                  '—'
                ) : (
                  <span
                    data-tone={r.avgScore >= 80 ? 'good' : r.avgScore < 60 ? 'low' : undefined}
                    className="int-score"
                  >
                    {r.avgScore}
                  </span>
                ),
            },
            {
              key: 'evaluated',
              header: t('coach.evaluated'),
              cell: (r) => fmt.number(r.evaluated),
            },
            { key: 'messages', header: t('coach.messages'), cell: (r) => fmt.number(r.messages) },
            { key: 'sales', header: t('coach.sales'), cell: (r) => fmt.number(r.salesCount) },
          ]}
        />
        <ErrorText error={ai.error} />
      </Card>

      {mistakes && (
        <Card id="int-coach-mistakes" title={t('coach.mistakesTitle')} flush>
          <Table
            aria-label={t('coach.mistakesTitle')}
            rows={mistakeItems}
            rowKey={(r) => r.userId ?? 'all'}
            empty={t('empty.coach')}
            columns={[
              {
                key: 'name',
                header: t('col.staff'),
                cell: (r) => (r.userId ? (names.get(r.userId) ?? '—') : '—'),
              },
              {
                key: 'mistakes',
                header: t('coach.mistakes'),
                cell: (r) => (
                  <ol className="int-list">
                    {r.mistakes.slice(0, 3).map((m) => (
                      <li key={m.text}>
                        {m.text} ({m.count})
                      </li>
                    ))}
                  </ol>
                ),
              },
            ]}
          />
        </Card>
      )}
    </Stack>
  );
}
