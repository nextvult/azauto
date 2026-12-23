/** «Chiroyli ko'rinish» (manba 06-1.2): `+998 90 123 45 67`; boshqa raqamlar o'zgarishsiz. */
export function prettyPhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  const full = d.length === 9 ? `998${d}` : d;
  const m = /^998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(full);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : raw;
}
