/** F.8.2 / 2.5.2: «preview 70 belgigacha qirqishni frontend qiladi». */
export const PREVIEW_MAX = 70;

export function truncatePreview(text: string, max = PREVIEW_MAX): string {
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : chars.join('');
}
