const NBSP = ' ';

/**
 * Formatlangan pul (`formatMoney` natijasi): raqam qalin, valyuta nomi («so'm», «$») kichik va
 * xira (maket `.sv-summa small`). Matn o'zgarmaydi — faqat oxirgi bo'lak alohida `<small>` da.
 */
export function MoneyText({ value }: { value: string }) {
  const i = value.lastIndexOf(NBSP);
  if (i <= 0 || /\d/.test(value.slice(i + 1))) return <>{value}</>;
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
