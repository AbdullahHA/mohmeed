/** A link as the app can open it: "www.visitsaudi.com" gets its https://.
 * Null when nothing was typed, and undefined when it isn't a web address. */
export function webLink(text: string | null | undefined): string | null | undefined {
  const typed = (text ?? '').trim();
  if (!typed) return null;
  const link = /^[a-z][a-z\d+.-]*:/i.test(typed) && !/^[^/]*\.[^/]*:\d/.test(typed) ? typed : `https://${typed.replace(/^\/+/, '')}`;
  try {
    const { protocol, hostname, username } = new URL(link);
    return /^https?:$/.test(protocol) && /[^.]\.[^.]/.test(hostname) && !username && !/\s/.test(link) ? link : undefined;
  } catch {
    return undefined;
  }
}

export const BAD_LINK = 'الرابط غير صحيح. اكتبه مثل https://www.visitsaudi.com';
