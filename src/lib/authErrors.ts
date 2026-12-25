import type { AuthResult } from '../context/AuthContext';

/** A name or username kept for the app's team. The same words as the database's. */
export const RESERVED_NAME_MESSAGE = 'هذا الاسم محجوز، اختر اسم ثاني';

/** For a new password. A shorter one someone already has still signs them in. */
export const MIN_PASSWORD = 8;
/** Spelled out: a digit jumps to the wrong side in a left-to-right box. */
export const PASSWORD_HINT = 'ثمانية أحرف على الأقل';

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
  if (result.code === 'wrong_password') return 'كلمة المرور الحالية غير صحيحة.';
  if (result.code === 'weak_password') return 'كلمة المرور سهلة التخمين. اختر كلمة أقوى.';
  if (result.code === 'same_password') return 'هذي نفس كلمة المرور الحالية. اختر كلمة ثانية.';
  return fallback;
}
