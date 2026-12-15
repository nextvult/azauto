import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, type InputProps } from '@/ui';

/**
 * Parol maydoni + «ko'rsatish/yashirish» tugmasi (manba 1.1, F.4.8). `@/ui` da alohida o'ram yo'q,
 * shuning uchun `Input` va `Button` dan yig'ilgan. `Field` bergan `id/aria-*` `Input` ga uzatiladi.
 */
export function PasswordInput(props: Omit<InputProps, 'type'>): ReactNode {
  const { t } = useTranslation('account');
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-password">
      <Input {...props} type={visible ? 'text' : 'password'} />
      <Button
        variant="ghost"
        // Fokus maydondan ketmasin (tugmani bosish yozishni bo'lmasin).
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? t('login.hidePassword') : t('login.showPassword')}
      </Button>
    </div>
  );
}
