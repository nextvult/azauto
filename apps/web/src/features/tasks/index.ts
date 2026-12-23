// Tashqi feature'lar uchun ochiq API (`app/` qatlami va boshqa feature'lar shuni ulaydi).
export { TaskDialog, type TaskDialogProps } from './components/TaskDialog';
export { CompleteTaskDialog, type CompleteTaskDialogProps } from './components/CompleteTaskDialog';
export { BulkTaskDialog, type BulkTaskDialogProps } from './components/BulkTaskDialog';
export { BulkTaskButton, type BulkTaskButtonProps } from './components/BulkTaskButton';
export { DealMainTask, type DealMainTaskProps } from './components/DealMainTask';
export { DealTaskLegend } from './components/DealTaskLegend';
export { ClientTasksPanel, type ClientTasksPanelProps } from './components/ClientTasksPanel';
export { registerTasksRealtime } from './realtime';
export { registerTaskCardAction, type TaskCardAction } from './slots';
export { tasksRoutes } from './routes';
export { taskKeys } from './keys';
export { useClientTasks } from './queries';
export type { TaskCardData, TaskDetail, ClientTasks, DealPrimaryTask } from './types';
