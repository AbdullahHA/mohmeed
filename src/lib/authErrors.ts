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
    return 'ما فيه اتصال. تأكد من الإنترنت وحاول مرة ثانية.';
  }
  if (result.code === 'server') return 'الخدمة ما ردّت الحين، وبياناتك ما لها علاقة. حاول بعد شوي.';
  if (result.code === 'username_wait') return 'محاولات كثيرة بهالاسم. ادخل بإيميلك الحين، أو انتظر ربع ساعة.';
  if (isRateLimitError(rawMessage)) {
    return 'طلبات كثيرة بوقت قصير. انتظر دقيقة وحاول مرة ثانية.';
  }
  if (result.code === 'wrong_password') return 'كلمة المرور الحالية غير صحيحة.';
  if (result.code === 'weak_password') return 'كلمة المرور سهلة التخمين. اختر كلمة أقوى.';
  if (result.code === 'same_password') return 'هذي نفس كلمة المرور الحالية. اختر كلمة ثانية.';
  if (result.code === 'email_address_invalid' || /validate email/i.test(rawMessage)) {
    return 'الإيميل مو مكتوب صح. مثال: name@example.com';
  }
  return fallback;
}
