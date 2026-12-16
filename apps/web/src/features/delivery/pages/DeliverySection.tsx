import { useLocation } from 'react-router';
import { Reveal } from '@/ui';
import { DeliveriesView } from '../components/DeliveriesView';
import { DeliveryLayout } from '../components/DeliveryLayout';
import { WorksView } from '../components/WorksView';

/**
 * «Kuryer va usta» bo'limi (`/delivery`, `/delivery/works`) — ikkala marshrut SHU komponentni
 * beradi (`DeliveryPage`, `DeliveryWorksPage` qayta eksport qiladi): tab almashganda sarlavha va
 * tablar qayta mount bo'lmaydi, faqat pastki mazmun yumshoq almashadi (`Reveal`).
 */
export default function DeliverySection() {
  const works = /\/works\/?$/.test(useLocation().pathname);
  return (
    <DeliveryLayout works={works}>
      {(data) => (
        <Reveal key={works ? 'works' : 'deliveries'}>
          {works ? <WorksView data={data} /> : <DeliveriesView data={data} />}
        </Reveal>
      )}
    </DeliveryLayout>
  );
}
