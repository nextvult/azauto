import { Fragment } from 'react';
/** `**qalin**` belgili namuna matni → `<b>`. */
export function RichText({ text }: { text: string }) {
  const parts = text.split('**');
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>{i % 2 === 1 ? <b>{p}</b> : p}</Fragment>
      ))}
    </>
  );
}
