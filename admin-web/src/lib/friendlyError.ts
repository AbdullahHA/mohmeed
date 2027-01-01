// Supabase/PostgREST surfaces raw Postgres error text straight from the
// database (e.g. `duplicate key value violates unique constraint
// "places_pkey"`), which is meaningless to a non-technical content editor.
// This maps the common, recurring error shapes (by Postgres SQLSTATE code
// when we have it, falling back to matching the English message text) to a
// short Arabic explanation — and only falls back to the raw message when we
// don't recognize the shape, so nothing is ever silently swallowed.
//
// Postgres error codes: https://www.postgresql.org/docs/current/errcodes-appendix.html

export type DbErrorLike = { code?: string | null; message?: string | null } | string | null | undefined;

export function friendlyDbError(err: DbErrorLike): string {
  if (!err) return 'حدث خطأ غير متوقع.';
  const code = typeof err === 'string' ? '' : err.code ?? '';
  const message = typeof err === 'string' ? err : err.message ?? '';

  if (code === '23505' || /duplicate key value violates unique constraint/i.test(message)) {
    return 'هذا المعرّف أو القيمة مستخدم مسبقًا — جرّب معرّفًا أو قيمة مختلفة.';
  }
  if (code === '23503' || /violates foreign key constraint/i.test(message)) {
    return 'ما تقدر تحفظ/تحذف هذا العنصر لأنه مرتبط ببيانات ثانية في النظام.';
  }
  if (code === '23502' || /null value in column .* violates not-null constraint/i.test(message)) {
    return 'فيه حقل مطلوب تُرك فاضي.';
  }
  if (code === '23514' || /violates check constraint/i.test(message)) {
    return 'إحدى القيم المُدخلة غير مسموحة لهذا الحقل.';
  }
  if (code === '22P02' || /invalid input syntax/i.test(message)) {
    return 'صيغة أحد الحقول غير صحيحة.';
  }
  if (code === '42501' || /permission denied|row-level security/i.test(message)) {
    return 'ما عندك صلاحية كافية لتنفيذ هذا الإجراء.';
  }
  if (code === 'PGRST116' || /multiple \(or no\) rows returned/i.test(message)) {
    return 'العنصر غير موجود أو تم حذفه.';
  }
  // The page shipped before its database update was run.
  if (['PGRST205', 'PGRST202', 'PGRST204', '42P01', '42883', '42703'].includes(code) || /in the schema cache/i.test(message)) {
    return 'هذي الميزة تحتاج تحديث قاعدة البيانات. شغّل آخر ملف SQL في Supabase ثم أعد التحميل.';
  }
  if (/failed to fetch|networkerror|network request failed/i.test(message)) {
    return 'تعذّر الاتصال بالخادم — تحقق من الإنترنت وحاول مرة ثانية.';
  }

  return message || 'حدث خطأ غير متوقع.';
}

/** Why a save didn't happen, or null when it did. An update that matches nothing comes back
 * without an error, so it has to ask for the changed rows with .select('id'). */
export function saveFailure({ data, error }: { data?: unknown[] | null; error: DbErrorLike }): string | null {
  if (error) return friendlyDbError(error);
  return data?.length === 0 ? 'ما انحفظ شي: يا انحذف من قبل، أو صلاحيتك ما تكفي. حدّث الصفحة وتأكد.' : null;
}
