import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { NewOrderDialog } from '../components/NewOrderDialog';
import OrdersPage from './OrdersPage';

/** Oynani ochgan sahifa (`navigate('/orders/new', { state: { from } })`); faqat ilova ichidagi yo'l. */
function openerOf(state: unknown): string | null {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : null;
}

/**
 * `/orders/new` — «Yangi buyurtma». Maketda bu global oyna (07): ro'yxat ustida ochiladi, shuning
 * uchun sahifa Buyurtmalar ro'yxatini chizadi va oynani ustiga qo'yadi. Yopilsa — oynani ochgan
 * sahifaga (`state.from`, masalan Ish stoli), u noma'lum bo'lsa — `/orders`.
 */
export default function NewOrderPage() {
  const navigate = useNavigate();
  const location = useLocation();
  // Bosqich almashganda (`?step=N`) `state` yo'qoladi — ochilgan paytdagisi eslab qolinadi.
  const [from] = useState(() => openerOf(location.state));
  return (
    <OrdersPage>
      <NewOrderDialog
        onClose={() => navigate(from ?? '/orders')}
        onSaved={(id) => navigate('/orders', { state: { highlight: id } })}
      />
    </OrdersPage>
  );
}
