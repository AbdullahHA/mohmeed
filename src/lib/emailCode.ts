/**
 * Signing in with an email and a 6 digit code. Off until the project's sign-in
 * settings in Supabase are ready, all of them:
 *  1. Authentication > Emails > SMTP: the app's own mail server. The built-in
 *     one sends a few emails an hour.
 *  2. Authentication > Sign In > Email: code length 6, and a short expiry (10
 *     minutes). New sign-ups stay allowed.
 *  3. Email templates «Magic Link» and «Confirm signup»: both show
 *     {{ .Token }}, with the same words, since a new email gets the second one.
 */
export const EMAIL_CODE_SIGN_IN: boolean = false;

export const EMAIL_CODE_LENGTH = 6;

/** Only the digits of what was typed or pasted, Arabic ones included. */
export function codeDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '')
    .slice(0, EMAIL_CODE_LENGTH);
}
