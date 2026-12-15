import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge, Button, Menu, type MenuItem } from '@/ui';
import { DUE_PRESETS, dueLabel, type DueContext, type DuePreset } from '../due';
import { renderTaskCardActions } from '../slots';
import type { TaskCardData } from '../types';
import { taskText } from './format';
import '../tasks.css';

/** Kartochkani ustunlar orasida sudrash uchun `dataTransfer` turi. */
export const TASK_DRAG_TYPE = 'application/x-azauto-task';

export type TaskCardProps = {
  task: TaskCardData;
  due: DueContext;
  /** «Bajarilganlar» ro'yxatida: natija ko'rsatiladi, «bajarildi» va «ko'chirish» yo'q. */
  variant?: 'open' | 'done';
  onComplete?: (task: TaskCardData) => void;
  onEdit: (task: TaskCardData) => void;
  onMove?: (task: TaskCardData, preset: DuePreset | 'custom') => void;
  /** HTML5 sudrash (faqat kompyuter, ochiq vazifa). */
  draggable?: boolean;
};

export function TaskCard({
  task,
  due,
  variant = 'open',
  onComplete,
  onEdit,
  onMove,
  draggable = false,
}: TaskCardProps) {
  const { t } = useTranslation('tasks');
  const isDone = variant === 'done';
  const label = dueLabel(task.dueAt, due);
  const dueText =
    label.kind === 'date'
      ? t('due.date', { date: label.date, time: label.time })
      : t(`due.${label.kind}`, { time: label.time });
  const text = taskText(task, t);
  const clientName = task.client.name
    ? `${task.client.number ? `#${task.client.number} ` : ''}${task.client.name}`
    : t('card.client');

  const moveItems: MenuItem[] = [
    ...DUE_PRESETS.map((p) => ({
      key: p,
      label: t(`move.${p}`),
      onSelect: () => onMove?.(task, p),
    })),
    { key: 'custom', label: t('move.custom'), onSelect: () => onMove?.(task, 'custom') },
  ];

  return (
    <article
      className="task-card"
      data-overdue={task.isOverdue || undefined}
      aria-label={text}
      draggable={draggable && !isDone}
      onDragStart={(e) => {
        e.dataTransfer.setData(TASK_DRAG_TYPE, task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <div className="task-card__badges">
        <Badge>{t(`types.${task.type}`)}</Badge>
        {task.origin === 'AUTO' && <Badge tone="info">{t('card.auto')}</Badge>}
        {task.isRecontact && <Badge tone="warning">{t('card.recontact')}</Badge>}
        {task.closeOnlyByCall && <Badge>{t('card.callOnly')}</Badge>}
        {task.hasPreparedMessage && <Badge>{t('card.prepared')}</Badge>}
      </div>
      <p className="task-card__text">{text}</p>
      <div className="task-card__meta">
        <Link to={`/clients/${task.client.id}`}>{clientName}</Link>
        {isDone ? (
          <span>{task.result ? t(`results.${task.result}`) : t('card.doneNoResult')}</span>
        ) : (
          <span className="task-card__due" data-overdue={task.isOverdue || undefined}>
            ⏰ {dueText}
          </span>
        )}
        {task.owner && <span>{task.owner.name}</span>}
      </div>
      {isDone && task.resultComment && <p className="task-card__text">{task.resultComment}</p>}
      <div className="task-card__actions">
        {!isDone && onComplete && (
          <Button variant="primary" onClick={() => onComplete(task)}>
            {t('card.complete')}
          </Button>
        )}
        {!isDone && onMove && (
          <Menu
            trigger={t('card.move')}
            label={t('card.moveLabel', { name: clientName })}
            items={moveItems}
          />
        )}
        <Button variant="ghost" onClick={() => onEdit(task)}>
          {isDone ? t('card.open') : t('card.edit')}
        </Button>
        {!isDone && renderTaskCardActions(task)}
      </div>
    </article>
  );
}
