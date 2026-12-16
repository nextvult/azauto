import { COMPLAINT_RESOLUTIONS } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  SkeletonList,
  toast,
  usePresence,
  usePresenceValue,
} from '@/ui';
import { useCardFormat } from '../format';
import {
  useComplaintsQuery,
  useCreateComplaintMutation,
  useResolveComplaintMutation,
} from '../queries';
import type { ClientComplaint } from '../../types';
import { ResolveDialog } from './ResolveDialog';
import { TextCreateDialog } from './TextCreateDialog';

const TEXT_MAX = 2000;
type Resolution = (typeof COMPLAINT_RESOLUTIONS)[number];

/** Manba 6.7 / 1.12.1: shikoyatlar — qo'shish va yopish (natija + izoh). */
export function ComplaintsTab({ clientId }: { clientId: string }) {
  const { t } = useTranslation(['clientCard', 'common']);
  const fmt = useCardFormat();
  const query = useComplaintsQuery(clientId);
  const create = useCreateComplaintMutation(clientId);
  const resolve = useResolveComplaintMutation(clientId);
  const [adding, setAdding] = useState(false);
  const [liveResolving, setResolving] = useState<ClientComplaint | null>(null);
  // Yopilgan oynalar chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const { value: resolving, open: resolveOpen } = usePresenceValue(liveResolving);
  const addingPresence = usePresence(adding);

  const closeAdd = () => {
    setAdding(false);
    create.reset();
  };
  const closeResolve = () => {
    setResolving(null);
    resolve.reset();
  };
  const options = COMPLAINT_RESOLUTIONS.map((r) => ({
    value: r,
    label: t(`complaint.resolution.${r}`),
  }));

  return (
    <div className="client-card__complaints">
      <Button onClick={() => setAdding(true)}>{t('complaint.add')}</Button>
      {query.isPending ? (
        <SkeletonList rows={3} avatar={false} rowHeight={60} />
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={query.error.requestId}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.length === 0 ? (
        <EmptyState title={t('complaint.empty')} />
      ) : (
        <ul className="client-card__records ui-stagger">
          {query.data.map((c) => (
            <li key={c.id}>
              <Badge tone={c.status === 'OPEN' ? 'warning' : 'success'}>
                {t(`complaint.status.${c.status}`)}
              </Badge>{' '}
              <time dateTime={c.createdAt}>{fmt.date(c.createdAt)}</time>
              <p>{c.text}</p>
              {c.resolution && (
                <p className="client-card__muted">
                  {t(`complaint.resolution.${c.resolution}`)}
                  {c.resolutionComment ? ` — ${c.resolutionComment}` : ''}
                </p>
              )}
              {c.status === 'OPEN' && (
                <Button variant="ghost" onClick={() => setResolving(c)}>
                  {t('complaint.resolve')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {addingPresence.mounted && (
        <TextCreateDialog
          open={adding}
          title={t('complaint.addTitle')}
          description={t('complaint.addHint')}
          label={t('complaint.text')}
          max={TEXT_MAX}
          pending={create.isPending}
          error={create.error}
          onClose={closeAdd}
          onSubmit={(text) =>
            create.mutate(
              { text },
              {
                onSuccess: () => {
                  toast.success(t('complaint.added'));
                  closeAdd();
                },
              },
            )
          }
        />
      )}
      {resolving && (
        <ResolveDialog<Resolution>
          key={resolving.id}
          open={resolveOpen}
          title={t('complaint.resolveTitle')}
          options={options}
          pending={resolve.isPending}
          error={resolve.error}
          onClose={closeResolve}
          onSubmit={(body) =>
            resolve.mutate(
              { id: resolving.id, body },
              {
                onSuccess: () => {
                  toast.success(t('complaint.resolved'));
                  closeResolve();
                },
              },
            )
          }
        />
      )}
    </div>
  );
}
