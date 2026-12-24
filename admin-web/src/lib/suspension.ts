import { supabase, HANDLED_READ_HEADER } from './supabase';
import { friendlyDbError } from './friendlyError';

/** Profile ids that are suspended now. Empty before 0090_release_102.sql is run. */
export async function fetchSuspended(): Promise<Map<string, string>> {
  const { data } = await supabase.from('suspended_users').select('profile_id,reason').setHeader(HANDLED_READ_HEADER, '1');
  return new Map((data ?? []).map((r) => [r.profile_id as string, (r.reason as string) ?? '']));
}

/** Suspends or restores an account. Says so when only part of it worked. */
export async function setSuspended(userId: string, suspend: boolean, reason = ''): Promise<{ error: string | null; warning: string | null }> {
  const { data, error } = await supabase.rpc('admin_set_suspended', { _user_id: userId, _suspend: suspend, _reason: reason });
  if (error) {
    if (error.message.includes('staff_account')) return { error: 'هذا حساب موظف. شِل صلاحياته أول من صفحة الفريق.', warning: null };
    if (error.message.includes('not_allowed')) return { error: 'دورك ما يسمح بإيقاف الحسابات.', warning: null };
    return { error: friendlyDbError(error), warning: null };
  }
  return {
    error: null,
    warning: data === false ? (suspend ? 'توقف عن النشر والمراسلة، لكن الدخول للتطبيق ما انقفل.' : 'رجع الحساب، لكن الدخول ما انفتح.') : null,
  };
}

export const SUSPEND_DESCRIPTION = 'ما يقدر يدخل ولا ينشر ولا يراسل، وتختفي منشوراته ورحلاته المنشورة. تقدر ترجّع حسابه من صفحة المستخدمين.';
