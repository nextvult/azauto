import { useTranslation } from 'react-i18next';
import { PageTabs, type PageTabItem } from '@/ui';
import type { TaskCounts } from '../types';
import { IconCheck, IconList, IconWarning } from './icons';

/**
 * «Vazifalar» ichki sahifalari (havola-tablar, maket `.tabs-sahifa`): doska, bajarilganlar va
 * (hammaning vazifasini ko'radigan rahbar uchun) xodimlar bo'yicha muddati o'tganlar.
 */
export function TasksTabs({
  counts,
  showTeam,
  search = '',
}: {
  counts: TaskCounts | undefined;
  showTeam: boolean;
  /** Filtr (`?q=…&owner=…`) ichki sahifaga o'tganda saqlanadi. */
  search?: string;
}) {
  const { t } = useTranslation('tasks');
  const items: PageTabItem[] = [
    {
      to: `/tasks${search}`,
      label: t('pages.board'),
      icon: <IconList />,
      ...(counts?.overdue ? { count: counts.overdue, countTone: 'attention' as const } : {}),
    },
    {
      to: `/tasks/done${search}`,
      label: t('pages.done'),
      icon: <IconCheck />,
      ...(counts ? { count: counts.done } : {}),
    },
  ];
  if (showTeam) items.push({ to: '/tasks/team', label: t('pages.team'), icon: <IconWarning /> });
  return <PageTabs items={items} label={t('pages.label')} />;
}
