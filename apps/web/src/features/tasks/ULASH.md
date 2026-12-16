# tasks — ulash (B3, sahifalarni bo'lish)

| Marshrut      | Ota (`NAV_PARENTS`) | Sarlavha kaliti    | Sahifa                    | Ruxsat          |
| ------------- | ------------------- | ------------------ | ------------------------- | --------------- |
| `/tasks`      | — (menyu punkti)    | `nav:tasks`        | `pages/TasksPage.tsx`     | —               |
| `/tasks/done` | `/tasks`            | `tasks:pages.done` | `pages/DoneTasksPage.tsx` | —               |
| `/tasks/team` | `/tasks`            | `tasks:pages.team` | `pages/TeamTasksPage.tsx` | `tasks.readAll` |

Eski `/tasks?view=done` — `/tasks/done` ga yo'naltiriladi. Sahifalar orasida `ui/PageTabs`.
