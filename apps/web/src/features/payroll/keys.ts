// F.5.2: kalitlar faqat shu yerda. Hozir namuna ma'lumot (oy bo'yicha).
export const payrollKeys = {
  all: ['payroll'] as const,
  month: (ym: string) => ['payroll', 'month', ym] as const,
};
