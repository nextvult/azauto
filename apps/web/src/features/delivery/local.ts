/** Lokal qo'shilgan yozuvlar tartib raqami (namuna; sahifalar orasida umumiy). */
let seq = 0;
export function nextSeq(): number {
  seq += 1;
  return seq;
}

export function nowHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
