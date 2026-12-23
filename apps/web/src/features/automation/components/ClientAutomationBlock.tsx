import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { Badge, ErrorState, Section, SkeletonSection } from '@/ui';
import { FiringsTable } from '../pages/AutomationRulesPage';
import { useClientAutomation } from '../queries';
import { useFmt } from '../useFmt';
import '../automation.css';

/**
 * 6.7: mijoz kartasidagi (admin, `automation.read`) «Avtomatika» bloki — shu mijozga qaysi qoida
 * qachon nima qildi va nima uchun o'tkazib yubordi (oxirgi 50), faol «Lid zanjiri» holati.
 */
export function ClientAutomationBlock({ clientId }: { clientId: string }) {
  const allowed = usePermission('automation.read');
  if (!allowed) return null;
  return <Block clientId={clientId} />;
}

function Block({ clientId }: { clientId: string }) {
  const { t } = useTranslation('automation');
  const fmt = useFmt();
  const query = useClientAutomation(clientId);
  if (query.isPending) return <SkeletonSection body={120} />;
  if (query.isError)
    return (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={isApiError(query.error) ? query.error.requestId : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  const { chain, firings } = query.data;
  return (
    <Section title={t('client.title')} titleId={`client-automation-${clientId}`} flush>
      {chain && (
        <p className="automation-client-chain">
          {t('client.chain')}: <Badge tone="info">{t(`client.chainStatus.${chain.status}`)}</Badge>{' '}
          {chain.step > 0 && t('chain.step', { step: chain.step })}{' '}
          <span title={t('chain.next', { at: fmt.dateTime(chain.nextStepAt) })}>
            {fmt.dateTime(chain.nextStepAt)}
          </span>
        </p>
      )}
      <FiringsTable firings={firings} showRule />
    </Section>
  );
}
