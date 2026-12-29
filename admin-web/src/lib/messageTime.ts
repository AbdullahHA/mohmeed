const LOCALE = 'ar-SA-u-ca-gregory-nu-latn';

/** When a message was sent, as the app writes it: اليوم 10:00 م، أمس 9:15 ص، الأحد 20 ديسمبر 9:15 ص. */
export function messageTime(at: string): string {
  const date = new Date(at);
  const now = new Date();
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((dayStart(now) - dayStart(date)) / 86_400_000);
  const clock = date.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit', hour12: true });
  if (days <= 0) return `اليوم ${clock}`;
  if (days === 1) return `أمس ${clock}`;
  const weekday = date.toLocaleDateString(LOCALE, { weekday: 'long' });
  const day = date.toLocaleDateString(LOCALE, {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === now.getFullYear() ? null : { year: 'numeric' }),
  });
  return `${weekday} ${day} ${clock}`;
}
