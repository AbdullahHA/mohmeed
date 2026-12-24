import type { AuthResult } from '../context/AuthContext';

/** A name or username kept for the app's team. The same words as the database's. */
export const RESERVED_NAME_MESSAGE = 'هذا الاسم محجوز، اختر اسم ثاني';

function isRateLimitError(message: string) {
  return /security purposes|rate limit|after \d+ seconds/i.test(message);
}

/** `fallback` is for anything that isn't the connection or too many tries. */
export function friendlyAuthError(result: AuthResult, fallback: string) {
  const rawMessage = result.error ?? '';
  if (result.errorKind === 'network') {
    return 'تعذّر الاتصال بالخادم. تأكد من اتصالك بالإنترنت وحاول مرة ثانية.';
  }
  if (isRateLimitError(rawMessage)) {
    return 'طلبات كثيرة بوقت قصير. انتظر دقيقة وحاول مرة ثانية.';
  }
  return fallback;
}
