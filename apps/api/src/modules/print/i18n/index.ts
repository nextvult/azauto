import type { Locale } from '@azauto/shared';
import { ru } from './ru.js';
import { uz } from './uz.js';

export const printDict = (locale: Locale) => (locale === 'ru' ? ru : uz);
