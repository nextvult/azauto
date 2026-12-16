import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge, Button, Menu, VisuallyHidden, type MenuItem } from '@/ui';
import { DUE_PRESETS, dueLabel, type DueContext, type DuePreset } from '../due';
import { renderTaskCardActions } from '../slots';
import type { TaskCardData } from '../types';
import { taskText } from './format';
import {
  IconCheck,
  IconClock,
  IconMessage,
  IconPencil,
  IconPhone,
  IconRepeat,
  IconRobot,
} from './icons';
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

/** Mas'ul avatari uchun bosh harflar (ism-familiya → «IF»); faqat bezak, to'liq ism yonida. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0]];
  return letters
    .map((p) => (p ? Array.from(p)[0] : ''))
    .join('')
    .toUpperCase();
}

/**
 * Vazifa qatori (maket «Vazifalar» `.vz-qator`): chapda «bajarildi» katakchasi, o'rtada matn va
 * mijoz · tur · belgilar, o'ngda muddat, mas'ul va amallar (ko'chirish, tahrirlash, slotlar).
 */
export const TaskCard = memo(function TaskCard({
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
      data-overdue={(!isDone && task.isOverdue) || undefined}
      data-done={isDone || undefined}
      aria-label={text}
      draggable={draggable && !isDone}
      onDragStart={(e) => {
        e.dataTransfer.setData(TASK_DRAG_TYPE, task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <div className="task-card__check">
        {isDone ? (
          <span className="task-card__box" data-checked="true" aria-hidden="true">
            <IconCheck />
          </span>
        ) : (
          onComplete && (
            <button
              type="button"
              className="task-card__complete"
              aria-label={t('card.complete')}
              title={t('card.complete')}
              onClick={() => onComplete(task)}
            >
              <span className="task-card__box" aria-hidden="true">
                <IconCheck />
              </span>
            </button>
          )
        )}
      </div>

      <div className="task-card__main">
        <p className="task-card__text">{text}</p>
        <div className="task-card__meta">
          <Link className="task-card__client" to={`/clients/${task.client.id}`}>
            {clientName}
          </Link>
          <span className="task-card__dot" aria-hidden="true" />
          <span className="task-card__type">{t(`types.${task.type}`)}</span>
          {task.origin === 'AUTO' && (
            <Badge>
              <IconRobot />
              {t('card.auto')}
            </Badge>
          )}
          {task.isRecontact && (
            <Badge tone="warning">
              <IconRepeat />
              {t('card.recontact')}
            </Badge>
          )}
          {task.closeOnlyByCall && (
            <Badge>
              <IconPhone />
              {t('card.callOnly')}
            </Badge>
          )}
          {task.hasPreparedMessage && (
            <Badge>
              <IconMessage />
              {t('card.prepared')}
            </Badge>
          )}
          {isDone && (
            <span className="task-card__result">
              {task.result ? t(`results.${task.result}`) : t('card.doneNoResult')}
            </span>
          )}
        </div>
        {isDone && task.resultComment && <p className="task-card__comment">{task.resultComment}</p>}
      </div>

      {!isDone && (
        <div className="task-card__due" data-overdue={task.isOverdue || undefined}>
          {dueText}
        </div>
      )}

      {task.owner && (
        <span className="task-card__owner">
          <span className="task-card__avatar" aria-hidden="true" title={task.owner.name}>
            {initials(task.owner.name)}
          </span>
          <VisuallyHidden>{task.owner.name}</VisuallyHidden>
        </span>
      )}

      <div className="task-card__actions">
        {!isDone && renderTaskCardActions(task)}
        {!isDone && onMove && (
          <Menu
            trigger={
              <span className="task-card__icon-btn" title={t('card.move')}>
                <IconClock />
              </span>
            }
            label={t('card.moveLabel', { name: clientName })}
            items={moveItems}
          />
        )}
        {isDone ? (
          <Button variant="ghost" className="task-card__open" onClick={() => onEdit(task)}>
            {t('card.open')}
          </Button>
        ) : (
          <Button
            variant="ghost"
            className="task-card__edit"
            aria-label={t('card.edit')}
            title={t('card.edit')}
            onClick={() => onEdit(task)}
          >
            <IconPencil />
          </Button>
        )}
      </div>
    </article>
  );
});
