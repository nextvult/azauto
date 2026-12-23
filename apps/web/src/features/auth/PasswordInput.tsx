import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input, type InputProps } from '@/ui';
import { Icon } from './icons';

/**
 * Parol maydoni + «ko'rsatish/yashirish» tugmasi (manba 1.1, F.4.8). `@/ui` da alohida o'ram yo'q,
 * shuning uchun `Input` va tugmadan yig'ilgan. `Field` bergan `id/aria-*` `Input` ga uzatiladi.
 */
export function PasswordInput(props: Omit<InputProps, 'type'>): ReactNode {
  const { t } = useTranslation('account');
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-password">
      <Input {...props} type={visible ? 'text' : 'password'} />
      <button
        type="button"
        className="auth-password__toggle"
        aria-label={visible ? t('login.hidePassword') : t('login.showPassword')}
        // Fokus maydondan ketmasin (tugmani bosish yozishni bo'lmasin).
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </div>
  );
}
