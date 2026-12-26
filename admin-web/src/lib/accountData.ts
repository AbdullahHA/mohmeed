import { supabase } from './supabase';
import { downloadFile } from './csv';
import { friendlyDbError } from './friendlyError';

const FUNCTION_MISSING = 'PGRST202';

/** The ids of the account with exactly this email. Owner only. */
export async function findAccountByEmail(email: string): Promise<{ ids: string[]; error: string | null }> {
  const { data, error } = await supabase.rpc('admin_find_account', { _email: email });
  if (!error) return { ids: ((data ?? []) as { id: string }[]).map((r) => r.id), error: null };
  if (error.code === FUNCTION_MISSING) return { ids: [], error: 'البحث بالإيميل ما اشتغل للحين.' };
  return { ids: [], error: `ما قدرنا نبحث بالإيميل. ${friendlyDbError(error)}` };
}

/** Downloads everything we keep about someone, as one Arabic page. Returns what went wrong, or null. */
export async function downloadAccountData(userId: string, username: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('admin_export_account', { _id: userId });
  if (error?.code === FUNCTION_MISSING) return 'تنزيل النسخة ما اشتغل للحين.';
  if (error) return `ما نزلت النسخة. ${error.message.includes('not_owner') ? 'هذي لمالك النظام بس.' : friendlyDbError(error)}`;
  if (!data) return 'ما لقينا بيانات لهذا الحساب.';
  downloadFile(`yalla-nsafer-my-data-${username}.html`, new Blob([myDataPage(data as MyData)], { type: 'text/html;charset=utf-8' }));
  return null;
}

const DELETE_ERRORS: Record<string, string> = {
  forbidden: 'الحذف لمالك النظام بس.',
  is_staff: 'هذا الحساب من الفريق. أزله من صفحة الفريق أول.',
  not_found: 'ما لقينا هذا الحساب. أعد تحميل الصفحة.',
  files_delete_failed: 'ما قدرنا نحذف ملفات الحساب. حاول مرة ثانية.',
  delete_failed: 'حاول مرة ثانية.',
};

/** Deletes someone's account and everything in it. Returns what went wrong, or null. */
export async function deleteAccount(userId: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('admin-delete-account', { body: { userId } });
  if (!error && data?.success === true) return null;
  let code: unknown = data?.error;
  const response = (error as { context?: unknown } | null)?.context;
  if (response instanceof Response) {
    code = await response.json().then(
      (body) => body?.error,
      () => null
    );
  }
  const why = typeof code === 'string' ? DELETE_ERRORS[code] : undefined;
  return why ? `ما انحذف الحساب. ${why}` : 'ما انحذف الحساب. حاول بعد شوي.';
}

type Row = Record<string, unknown>;
type MyData = Record<string, Row[]>;

// Same as the app's src/lib/myData.ts, so the copy reads the same from both.
// Every part of it, in reading order.
const PARTS: [key: string, title: string][] = [
  ['account', 'حسابك'],
  ['profile', 'ملفك'],
  ['trips', 'رحلاتك'],
  ['schedule', 'جدول الرحلات'],
  ['expenses', 'مصاريف دفعتها'],
  ['settlements', 'تسوية الحساب'],
  ['trip_files', 'ملفات الرحلات'],
  ['trip_tasks', 'مهامك في الرحلات'],
  ['trip_family', 'أشخاص أضفتهم للرحلات'],
  ['date_votes', 'تصويتك على المواعيد'],
  ['announced_trips', 'رحلات تظهر لأصدقائك'],
  ['templates', 'قوالبك'],
  ['documents', 'وثائقك'],
  ['loyalty', 'عضويات الطيران'],
  ['visited', 'مدن زرتها'],
  ['visited_by_hand', 'أماكن أضفتها لجوازك'],
  ['check_ins', 'تسجيلات الوصول'],
  ['check_in_comments', 'تعليقاتك'],
  ['posts', 'منشوراتك'],
  ['ratings', 'تقييماتك للأماكن'],
  ['airline_reviews', 'تقييماتك للطيران'],
  ['guide_reviews', 'تقييماتك للمرشدين'],
  ['saved_places', 'أماكن حفظتها'],
  ['place_suggestions', 'أماكن اقترحتها'],
  ['favorite_cities', 'وجهاتك المفضلة'],
  ['wishlist', 'أمنياتك'],
  ['events', 'فعاليات تهمك'],
  ['friends', 'أصدقاؤك'],
  ['friend_requests', 'طلبات الصداقة'],
  ['following', 'تتابعهم'],
  ['followers', 'متابعينك'],
  ['person_alerts', 'تنبيهات فعّلتها لأشخاص'],
  ['blocked', 'المحظورون'],
  ['direct_messages', 'رسائل خاصة أرسلتها'],
  ['trip_messages', 'رسائلك في الرحلات'],
  ['polls', 'تصويتات سويتها'],
  ['communities', 'مجتمعاتك'],
  ['community_messages', 'رسائلك في المجتمعات'],
  ['community_requests', 'مجتمعات طلبتها'],
  ['sanad_messages', 'محادثتك مع سند'],
  ['guide_application', 'طلبك كمرشد'],
  ['guide_messages', 'رسائلك مع المرشدين'],
  ['support', 'طلبات الدعم'],
  ['support_messages', 'رسائل الدعم'],
  ['feedback', 'تقييمك للتطبيق'],
  ['reports_sent', 'بلاغات أرسلتها'],
  ['community_reports_sent', 'بلاغات المجتمعات'],
  ['suspension', 'إيقاف الحساب'],
  ['consent', 'موافقتك على العروض'],
  ['notifications', 'إشعاراتك'],
  ['push_devices', 'أجهزة مفعّل عليها الإشعارات'],
  ['usage', 'سجل الاستخدام'],
];

const FIELDS: Record<string, string> = {
  email: 'الإيميل',
  created_at: 'التاريخ',
  last_sign_in_at: 'آخر دخول',
  name: 'الاسم',
  username: 'اسم المستخدم',
  bio: 'النبذة',
  interests: 'الاهتمامات',
  gender: 'الجنس',
  birth_date: 'تاريخ الميلاد',
  nationality: 'الجنسية',
  marital_status: 'الحالة الاجتماعية',
  country_of_residence: 'بلد الإقامة',
  phone: 'الجوال',
  title: 'العنوان',
  first_name: 'الاسم الأول',
  last_name: 'الاسم الأخير',
  visited_visibility: 'مين يشوف مدنك',
  guest_visible: 'ملفك يطلع للي ما عنده حساب',
  avatar_url: 'صورتك',
  cover_url: 'الغلاف',
  destination: 'الوجهة',
  start_date: 'من',
  end_date: 'إلى',
  role: 'الدور',
  budget_total: 'الميزانية',
  currency: 'العملة',
  traveler_type: 'نوع الرحلة',
  needs: 'الاحتياجات',
  is_published: 'منشورة',
  joined_at: 'تاريخ الانضمام',
  trip: 'الرحلة',
  item_date: 'اليوم',
  day: 'رقم اليوم',
  time: 'الوقت',
  note: 'ملاحظة',
  notes: 'ملاحظات',
  label: 'البند',
  category: 'النوع',
  amount: 'المبلغ',
  direction: 'الاتجاه',
  kind: 'النوع',
  visibility: 'مين يشوفه',
  data: 'التفاصيل',
  starts_at: 'يبدأ',
  ends_at: 'ينتهي',
  group_name: 'القائمة',
  due_date: 'الموعد',
  done: 'تم',
  date: 'التاريخ المختار',
  days: 'عدد الأيام',
  expiry_date: 'تاريخ الانتهاء',
  airline: 'شركة الطيران',
  member_number: 'رقم العضوية',
  country: 'الدولة',
  visited_at: 'تاريخ الزيارة',
  venue_name: 'المكان',
  venue_address: 'العنوان',
  is_private: 'خاص',
  photo_url: 'الصورة',
  image_url: 'الصورة',
  image_path: 'الصورة',
  lat: 'خط العرض',
  lng: 'خط الطول',
  text: 'النص',
  caption: 'الوصف',
  place: 'المكان',
  stars: 'النجوم',
  rating: 'التقييم',
  tags: 'الكلمات',
  from_city: 'من مدينة',
  to_city: 'إلى مدينة',
  guide: 'المرشد',
  comment: 'التعليق',
  posts: 'المنشورات',
  trips: 'الرحلات',
  visits: 'الزيارات',
  sent_to: 'إلى',
  question: 'السؤال',
  community: 'المجتمع',
  tagline: 'الوصف',
  reason: 'السبب',
  city: 'المدينة',
  why: 'السبب',
  status: 'الحالة',
  from_whom: 'من',
  full_name: 'الاسم الكامل',
  languages: 'اللغات',
  specialties: 'التخصصات',
  price_label: 'السعر',
  license_number: 'رقم الرخصة',
  submitted_at: 'تاريخ الإرسال',
  subject: 'الموضوع',
  type: 'النوع',
  app_version: 'إصدار التطبيق',
  device: 'الجهاز',
  satisfaction: 'رضاك',
  from_admin: 'من فريقنا',
  reasons: 'الأسباب',
  content_kind: 'نوع المحتوى',
  email_opt_in: 'عروض بالإيميل',
  sms_opt_in: 'عروض بالرسائل',
  ad_audience_opt_in: 'إعلانات مخصصة',
  policy_version: 'نسخة النص',
  changed_at: 'التاريخ',
  body: 'النص',
  read: 'مقروء',
  platform: 'النظام',
  address: 'العنوان',
  airportFrom: 'من مطار',
  airportTo: 'إلى مطار',
  flightNumber: 'رقم الرحلة',
  startsAt: 'يبدأ',
};

// What is stored in English, as the app says it.
const VALUES: Record<string, string> = {
  owner: 'منظم',
  organizer: 'منظم',
  member: 'عضو',
  mod: 'مشرف',
  everyone: 'الكل',
  friends: 'الأصدقاء',
  me: 'أنت بس',
  pending: 'قيد المراجعة',
  approved: 'مقبول',
  accepted: 'مقبول',
  rejected: 'مرفوض',
  open: 'مفتوح',
  closed: 'مغلق',
  ios: 'iPhone',
};

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (Array.isArray(value)) return value.map(show).filter(Boolean).join('، ');
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, inner]) => (show(inner) ? `${escape(FIELDS[key] ?? key)}: ${show(inner)}` : ''))
      .filter(Boolean)
      .join('<br>');
  }
  const text = String(value);
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(text)) {
    const at = new Date(text);
    if (!Number.isNaN(at.getTime())) {
      const two = (n: number) => String(n).padStart(2, '0');
      return `<bdi>${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}</bdi>`;
    }
  }
  if (/^https:\/\/\S+$/.test(text)) return `<a href="${escape(text)}">فتح</a>`;
  return `<bdi>${escape(VALUES[text] ?? text)}</bdi>`;
}

function table(rows: Row[]): string {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((key) => rows.some((row) => show(row[key])));
  const name = (key: string) => escape(FIELDS[key] ?? key);
  // One row reads better as a list: your profile has twenty fields.
  if (rows.length === 1) {
    return `<table class="one">${keys.map((key) => `<tr><th>${name(key)}</th><td>${show(rows[0][key])}</td></tr>`).join('')}</table>`;
  }
  const head = keys.map((key) => `<th>${name(key)}</th>`).join('');
  const body = rows.map((row) => `<tr>${keys.map((key) => `<td>${show(row[key])}</td>`).join('')}</tr>`).join('');
  return `<div class="wide"><table><tr>${head}</tr>${body}</table></div>`;
}

/** The page someone gets: everything we keep about them, in Arabic. */
export function myDataPage(data: MyData, madeAt = new Date()): string {
  const known = new Set(PARTS.map(([key]) => key));
  const parts = [...PARTS, ...Object.keys(data).filter((key) => !known.has(key)).map((key): [string, string] => [key, key])];
  const sections = parts
    .filter(([key]) => data[key]?.length)
    .map(([key, title]) => `<h2>${escape(title)}${data[key].length > 1 ? ` <small>${data[key].length}</small>` : ''}</h2>${table(data[key])}`)
    .join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>نسخة من بياناتي في يلا نسافر</title><style>
body{font-family:-apple-system,"Segoe UI",Tahoma,sans-serif;color:#141a2b;background:#f6f8fb;margin:0;padding:20px;line-height:1.6}
main{max-width:860px;margin:auto}h1{color:#16245c;font-size:24px;margin:0 0 4px}p{color:#5b6378;margin:0 0 8px}
h2{color:#16245c;font-size:18px;margin:28px 0 8px}h2 small{color:#5b6378;font-weight:400}
.wide{overflow-x:auto;border:1px solid #e3e7f0;border-radius:12px;background:#fff}
table{border-collapse:collapse;width:100%;background:#fff;font-size:14px}.one{border:1px solid #e3e7f0;border-radius:12px;overflow:hidden;border-spacing:0;border-collapse:separate}
th,td{text-align:right;padding:9px 12px;border-bottom:1px solid #e3e7f0;vertical-align:top;overflow-wrap:anywhere}th{color:#5b6378;font-weight:600;white-space:nowrap}
.wide th{background:#ddecff;color:#16245c}td{min-width:80px}a{color:#0151e3}
</style></head><body><main><h1>نسخة من بياناتي في يلا نسافر</h1><p>تاريخ النسخة: ${show(madeAt.toISOString())}</p><p>فيها بياناتك أنت بس. الرسائل اللي أرسلها لك غيرك تخصهم، فما هي هنا. لأي سؤال: info@yalla.com.sa</p>${sections}</main></body></html>`;
}
