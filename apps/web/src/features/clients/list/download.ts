/**
 * Blob'ni fayl sifatida saqlash (eksport, 1.13.4). Vaqtinchalik havola orqali: brauzer
 * yuklab olish oynasini o'zi ko'rsatadi. URL keyingi aylanishda bo'shatiladi.
 */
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
