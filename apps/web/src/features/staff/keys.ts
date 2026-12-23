// F.5.2: kalitlar faqat shu yerda. Ro'yxat `['users']` ostida — `/settings/users` dagi o'zgarish
// (`userKeys.all` bekor qilinishi) bu sahifani ham yangilaydi.
export const staffKeys = {
  all: ['users'] as const,
  team: ['users', 'staff-team'] as const,
  schedule: ['staff-schedule'] as const,
};
