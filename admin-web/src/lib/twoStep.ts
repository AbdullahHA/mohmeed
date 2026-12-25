import type { AuthError, Session } from '@supabase/supabase-js';

/** The authenticator app this account finished adding, if any. */
export function authenticatorOf(session: Session | null) {
  return session?.user.factors?.find((f) => f.factor_type === 'totp' && f.status === 'verified') ?? null;
}

/** Signed in with a password or Google, but the code from the phone is still missing. */
export function isWaitingForCode(session: Session | null): boolean {
  if (!session || !authenticatorOf(session)) return false;
  // Read from the token here, not with mfa.getAuthenticatorAssuranceLevel():
  // that one answers later, and a page could show in between.
  try {
    const payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).aal !== 'aal2';
  } catch {
    return true;
  }
}

/** The 6 digits, from an Arabic or English keyboard, with or without spaces. */
export function cleanCode(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '')
    .slice(0, 6);
}

export function twoStepError(error: AuthError): string {
  switch (error.code) {
    case 'mfa_verification_failed':
    case 'mfa_challenge_expired':
      return 'الرمز غير صحيح أو انتهى وقته. اكتب الرمز الظاهر الحين في تطبيق المصادقة.';
    case 'over_request_rate_limit':
      return 'محاولات كثيرة. انتظر دقيقة وحاول مرة ثانية.';
    case 'mfa_totp_enroll_not_enabled':
    case 'mfa_totp_verify_not_enabled':
      return 'الدخول بخطوتين مطفي من إعدادات الدخول في Supabase.';
    case 'session_not_found':
    case 'session_expired':
    case 'bad_jwt':
      return 'انتهت الجلسة. سجّل الدخول من جديد.';
  }
  if (error.name === 'AuthRetryableFetchError') return 'تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة ثانية.';
  return 'ما كملت العملية. حاول مرة ثانية.';
}
