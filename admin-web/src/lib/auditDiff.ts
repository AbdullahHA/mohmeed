import { ROLE_LABELS } from './roles';

export type DiffRow = { label: string; before: string | null; after: string };

const FIELDS: Record<string, string> = {
  status: 'الحالة',
  admin_role: 'الدور',
  team_badge: 'شارة الفريق',
  decision: 'القرار',
  is_hidden: 'الظهور',
  is_active: 'الظهور',
  enabled: 'التفعيل',
  min_version: 'للنسخ الأقدم من',
  message: 'النص',
  question: 'السؤال',
  expires_at: 'تنتهي',
  segment: 'الجمهور',
  recipient_count: 'الأجهزة اللي وصلها',
  name: 'الاسم',
  starts_on: 'من يوم',
  ends_on: 'إلى يوم',
  email: 'البريد',
  phone: 'الجوال',
  whatsapp: 'واتساب',
  hours: 'أوقات الرد',
  instagram: 'إنستغرام',
  x: 'إكس',
  tiktok: 'تيك توك',
  snapchat: 'سناب شات',
  youtube: 'يوتيوب',
  linkedin: 'لينكدإن',
  facebook: 'فيسبوك',
};

const VALUES: Record<string, Record<string, string>> = {
  status: {
    none: 'بدون حالة',
    open: 'مفتوح',
    in_progress: 'قيد المتابعة',
    closed: 'مغلق',
    booking_ending: 'تنتهي الحجوزات قريبًا',
    closing_soon: 'يوشك الإغلاق',
    reviewed: 'تمت المراجعة',
    pending: 'قيد المراجعة',
    approved: 'معتمد',
    rejected: 'مرفوض',
    suspended: 'موقوف',
  },
  admin_role: ROLE_LABELS,
  decision: { restored: 'رجع يظهر', removed: 'بقى مخفي' },
  is_hidden: { true: 'مخفي', false: 'ظاهر' },
  is_active: { true: 'ظاهر', false: 'مخفي' },
  enabled: { true: 'مفعّل', false: 'مطفي' },
  team_badge: { true: 'عنده', false: 'ما عنده' },
  segment: { all: 'الكل', new_7d: 'سجّلوا آخر 7 أيام', has_trip: 'أنشأوا رحلة واحدة على الأقل' },
};

const EMPTY = 'فاضي';

function text(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return VALUES[field]?.false ?? EMPTY;
  const known = VALUES[field]?.[String(value)];
  if (known) return known;
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T|$)/.test(value)) {
    const day = new Date(value.length === 10 ? `${value}T00:00:00` : value);
    if (!Number.isNaN(day.getTime())) {
      return day.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
    }
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isChange = (value: unknown): value is { before?: unknown; after?: unknown } => isObject(value) && ('before' in value || 'after' in value);

/** What a log entry changed, in words. Most entries keep each field's before and after; the update notice kept
 * the whole notice twice, and a broadcast keeps plain facts (`before` is null for those). */
export function diffRows(diff: unknown): DiffRow[] {
  if (!isObject(diff)) return [];
  const whole = isObject(diff.after) && (diff.before === null || isObject(diff.before)) && Object.keys(diff).every((k) => k === 'before' || k === 'after');
  const fields: [string, unknown][] = whole
    ? Object.entries(diff.after as Record<string, unknown>).map(([key, after]) => [key, { before: (diff.before as Record<string, unknown> | null)?.[key], after }])
    : Object.entries(diff);
  return fields.flatMap(([key, value]): DiffRow[] => {
    const label = FIELDS[key] ?? key;
    if (!isChange(value)) return [{ label, before: null, after: text(key, value) }];
    const [before, after] = [text(key, value.before), text(key, value.after)];
    return before === after ? [] : [{ label, before, after }];
  });
}
