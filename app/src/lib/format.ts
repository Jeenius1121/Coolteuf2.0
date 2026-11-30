const dateFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** « sam. 6 déc. · 22:00 » */
export function formatPartyDate(iso: string): string {
  const d = new Date(iso);
  return `${dateFmt.format(d)} · ${timeFmt.format(d)}`;
}

export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

/** Âge à partir d'une date 'YYYY-MM-DD', ou null. */
export function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return age;
}

/** « 4,6 ★ (12) » ou « Pas encore noté » */
export function formatRating(avg: number | null, count: number): string {
  if (avg == null || count === 0) return 'Pas encore noté';
  return `${Number(avg).toFixed(1).replace('.', ',')} ★ (${count})`;
}

/** Message d'erreur lisible depuis une erreur Supabase/JS */
export function errorMessage(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}
