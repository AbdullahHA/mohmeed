const LOCALE = 'ar-SA-u-ca-gregory-nu-latn';
const WEEKDAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function daysAgo(at: number): number {
  const date = new Date(at);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86400000);
}

export function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit', hour12: true });
}

/** A time still to come: 10:00 م، بكرة 10:00 م */
export function comingTime(at: number): string {
  return daysAgo(at) === -1 ? `بكرة ${clockTime(at)}` : clockTime(at);
}

/** The heading above a day's messages: اليوم، أمس، الأحد 20 ديسمبر. */
export function chatDay(at: number): string {
  const days = daysAgo(at);
  if (days <= 0) return 'اليوم';
  if (days === 1) return 'أمس';
  const date = new Date(at);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const written = date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${WEEKDAY_AR[date.getDay()]} ${written}`;
}

/** When a message in a support thread was sent: اليوم 10:00 م، الأحد 20 ديسمبر 9:15 ص. */
export function messageTime(at: string): string {
  const time = Date.parse(at);
  return `${chatDay(time)} ${clockTime(time)}`;
}

/** The short time beside a conversation in the list. */
export function chatListTime(at: number): string {
  const days = daysAgo(at);
  if (days <= 0) return clockTime(at);
  if (days === 1) return 'أمس';
  if (days < 7) return WEEKDAY_AR[new Date(at).getDay()];
  return new Date(at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'numeric' });
}
