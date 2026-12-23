import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Select,
  SkeletonList,
  toast,
  usePresence,
  usePresenceValue,
} from '@/ui';
import type { ClientCard, ClientProductRequest } from '../../types';
import { useCardFormat } from '../format';
import {
  useCreateProductRequestMutation,
  useProductRequestsQuery,
  useResolveProductRequestMutation,
} from '../queries';
import { ResolveDialog } from './ResolveDialog';
import { TextCreateDialog } from './TextCreateDialog';
import { vehicleTitle } from '../vehicle';

const TEXT_MAX = 500;
/** Xodim tanlaydigan natijalar (1.12.2); `FOUND` — tizim (omborda paydo bo'lganda) qo'yadi. */
const RESOLUTIONS = ['TOLD_CLIENT', 'CLIENT_BOUGHT', 'NOT_NEEDED', 'OTHER'] as const;
type Resolution = (typeof RESOLUTIONS)[number];

/** Yangi so'rov oynasi: matn + ixtiyoriy mashina; faol murojaatga bog'lanadi (1.12.2). */
export function ProductRequestDialog({
  card,
  onClose,
  open = true,
}: {
  card: ClientCard;
  onClose: () => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). */
  open?: boolean;
}) {
  const { t } = useTranslation('clientCard');
  const create = useCreateProductRequestMutation(card.id);
  const [vehicleId, setVehicleId] = useState(card.activeDeal?.vehicleId ?? '');
  return (
    <TextCreateDialog
      open={open}
      title={t('request.addTitle')}
      description={t('request.addHint')}
      label={t('request.text')}
      max={TEXT_MAX}
      pending={create.isPending}
      error={create.error}
      onClose={onClose}
      onSubmit={(text) =>
        create.mutate(
          {
            text,
            ...(card.activeDeal ? { dealId: card.activeDeal.id } : {}),
            ...(vehicleId ? { vehicleId } : {}),
          },
          {
            onSuccess: () => {
              toast.success(t('request.added'));
              onClose();
            },
          },
        )
      }
    >
      {card.vehicles.length > 0 && (
        <Field label={t('request.vehicle')}>
          <Select
            value={vehicleId}
            placeholder={t('field.notSelected')}
            options={card.vehicles.map((v) => ({ value: v.id, label: vehicleTitle(v) }))}
            onChange={(e) => setVehicleId(e.target.value)}
          />
        </Field>
      )}
    </TextCreateDialog>
  );
}

/** Manba 6.7 / 1.12.2: tovar so'rovlari («Kutilmoqda» / «Hal qilindi»). */
export function RequestsTab({ card }: { card: ClientCard }) {
  const { t } = useTranslation(['clientCard', 'common']);
  const fmt = useCardFormat();
  const query = useProductRequestsQuery(card.id);
  const resolve = useResolveProductRequestMutation(card.id);
  const [adding, setAdding] = useState(false);
  const [liveResolving, setResolving] = useState<ClientProductRequest | null>(null);
  // Yopilgan oynalar chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const { value: resolving, open: resolveOpen } = usePresenceValue(liveResolving);
  const addingPresence = usePresence(adding);
  const vehicles = new Map(card.vehicles.map((v) => [v.id, vehicleTitle(v)]));

  const closeResolve = () => {
    setResolving(null);
    resolve.reset();
  };
  const options = RESOLUTIONS.map((r) => ({ value: r, label: t(`request.resolution.${r}`) }));

  return (
    <div className="client-card__requests">
      <Button onClick={() => setAdding(true)}>{t('request.add')}</Button>
      {query.isPending ? (
        <SkeletonList rows={3} avatar={false} rowHeight={60} />
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={query.error.requestId}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.length === 0 ? (
        <EmptyState title={t('request.empty')} />
      ) : (
        <ul className="client-card__records ui-stagger">
          {query.data.map((r) => (
            <li key={r.id}>
              <Badge tone={r.status === 'PENDING' ? 'warning' : 'success'}>
                {t(`request.status.${r.status}`)}
              </Badge>{' '}
              <time dateTime={r.createdAt}>{fmt.date(r.createdAt)}</time>
              <p>{r.text}</p>
              {r.vehicleId && vehicles.has(r.vehicleId) && (
                <p className="client-card__muted">{vehicles.get(r.vehicleId)}</p>
              )}
              {r.resolution && (
                <p className="client-card__muted">
                  {t(`request.resolution.${r.resolution}`)}
                  {r.resolutionComment ? ` — ${r.resolutionComment}` : ''}
                </p>
              )}
              {r.status === 'PENDING' && (
                <Button variant="ghost" onClick={() => setResolving(r)}>
                  {t('request.resolve')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {addingPresence.mounted && (
        <ProductRequestDialog open={adding} card={card} onClose={() => setAdding(false)} />
      )}
      {resolving && (
        <ResolveDialog<Resolution>
          key={resolving.id}
          open={resolveOpen}
          title={t('request.resolveTitle')}
          options={options}
          pending={resolve.isPending}
          error={resolve.error}
          onClose={closeResolve}
          onSubmit={(body) =>
            resolve.mutate(
              { id: resolving.id, body },
              {
                onSuccess: () => {
                  toast.success(t('request.resolved'));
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
