/** Hajm: bayt → «734 MB» (1024 asosida, 1 xona). */
export function formatBytes(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const n = new Intl.NumberFormat(locale === 'ru' ? 'ru-RU' : 'uz-Latn-UZ', {
    maximumFractionDigits: i === 0 ? 0 : 1,
  }).format(v);
  return `${n} ${units[i]}`;
}

/** Blob'ni fayl sifatida saqlash (vaqtinchalik havola; URL keyingi aylanishda bo'shatiladi). */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
