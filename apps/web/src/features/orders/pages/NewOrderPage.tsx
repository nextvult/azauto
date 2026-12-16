import { useNavigate } from 'react-router';
import { NewOrderDialog } from '../components/NewOrderDialog';
import OrdersPage from './OrdersPage';

/**
 * `/orders/new` — «Yangi buyurtma». Maketda bu global oyna (07): ro'yxat ustida ochiladi, shuning
 * uchun sahifa Buyurtmalar ro'yxatini chizadi va oynani ustiga qo'yadi. Yopilsa — `/orders`.
 */
export default function NewOrderPage() {
  const navigate = useNavigate();
  return (
    <OrdersPage>
      <NewOrderDialog
        onClose={() => navigate('/orders')}
        onSaved={(id) => navigate('/orders', { state: { highlight: id } })}
      />
    </OrdersPage>
  );
}
