const NBSP = ' ';

/**
 * Formatlangan pul (`formatMoney` natijasi): raqam qalin, valyuta nomi («so'm», «$») kichik va
 * xira (maket `.sv-summa small`). Matn o'zgarmaydi — faqat oxirgi bo'lak alohida `<small>` da.
 */
export function MoneyText({ value, strong }: { value: string; strong?: boolean }) {
  const i = value.lastIndexOf(NBSP);
  if (i <= 0 || /\d/.test(value.slice(i + 1))) return <>{value}</>;
  // Ustun summasi (maket `.kanban-summa`): raqam `<b>`, valyuta oddiy matn.
  if (strong)
    return (
      <>
        <b>{value.slice(0, i)}</b>
        {NBSP}
        {value.slice(i + 1)}
      </>
    );
  return (
    <>
      {value.slice(0, i)}
      <small className="deal-money-unit">
        {NBSP}
        {value.slice(i + 1)}
      </small>
    </>
  );
}
