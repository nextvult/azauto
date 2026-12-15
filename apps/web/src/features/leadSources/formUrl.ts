// Ochiq forma havolasi (manba 3.4: «🔗 Nusxalash» / «Ochish ↗»). Web va API bir domenda (F.16.1),
// shuning uchun havola joriy sayt manzilidan quriladi — kompaniya domeni kodga yozilmaydi.

export function publicFormUrl(slug: string): string {
  return `${window.location.origin}/f/${slug}`;
}

/** Clipboard API bo'lmasa yoki rad etilsa `false` (chaqiruvchi xato toast ko'rsatadi). */
export async function copyText(value: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false;
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
