import { Alert } from '../lib/alert';
import { useAuth } from '../context/AuthContext';

const MESSAGES: Record<string, string> = {
  checkIn: 'تسجيل الوصول يحتاج حساب حقيقي عشان يظهر لأصدقائك.',
  visited: 'تسجيل الأماكن اللي زرتها يحتاج حساب عشان يُحفظ في ملفك الشخصي.',
  recommend: 'التوصية بمكان تحتاج حساب عشان تُنسب لك.',
  friend: 'إضافة الأصدقاء تحتاج حساب حقيقي.',
  trip: 'تخطيط أو الانضمام لرحلة يحتاج حساب عشان تقدر تتابعها.',
  saveTrip: 'عشان نحفظ رحلتك وترجع لها أي وقت. اختياراتك محفوظة، وتلقاها بعد التسجيل.',
  chat: 'المشاركة بالمحادثات تحتاج حساب حقيقي.',
  community: 'الانضمام للمجموعة يحتاج حساب، والتسجيل مجاني. بعد ما تسجّل نرجّعك لها.',
  template: 'مشاركة قالب رحلة تحتاج حساب عشان يُنسب لك.',
  review: 'إضافة تقييم تحتاج حساب حقيقي.',
  interests: 'اختيار اهتماماتك يحتاج حساب عشان تُحفظ في ملفك الشخصي.',
  favoriteDestination: 'إضافة وجهة مفضلة تحتاج حساب عشان تُحفظ في ملفك الشخصي.',
  loyalty: 'إضافة برنامج ولاء تحتاج حساب عشان يُحفظ في ملفك الشخصي.',
  wishlist: 'إضافة وجهة لقائمة أمنياتك تحتاج حساب عشان تُحفظ في ملفك الشخصي.',
  personalDocument: 'إضافة وثيقة شخصية تحتاج حساب عشان تُحفظ في ملفك الشخصي.',
  visitedPlace: 'إضافة ختم لجواز رحلاتك تحتاج حساب عشان يُحفظ في ملفك الشخصي.',
  follow: 'متابعة مستخدم تحتاج حساب حقيقي.',
  block: 'حظر مستخدم يحتاج حساب حقيقي.',
  report: 'الإبلاغ والحظر يحتاج حساب حقيقي عشان نقدر نتابع بلاغك.',
  travelPost: 'نشر مدونة سفر تحتاج حساب عشان تُنسب لك.',
  guideChat: 'بدء محادثة مع مرشد سياحي تحتاج حساب حقيقي.',
  guideApply: 'التسجيل كمرشد سياحي يحتاج حساب بالتطبيق عشان يراسلك المسافرين عليه.',
  translate: 'الترجمة تحتاج حساب، والتسجيل مجاني.',
  support: 'التواصل مع الدعم من داخل التطبيق يحتاج حساب عشان يوصلك الرد.',
  default: 'هذي الميزة تحتاج حساب حقيقي.',
};

export function useRequireAccount() {
  const { session, guestMode, exitGuestMode } = useAuth();
  const isGuest = !session && guestMode;

  function requireAccount(action: keyof typeof MESSAGES | string, onAllowed: () => void, onSignUp?: () => Promise<void>) {
    if (session) {
      onAllowed();
      return;
    }
    Alert.alert('سجّل حساب أول', MESSAGES[action] ?? MESSAGES.default, [
      { text: 'مو الحين', style: 'cancel' },
      {
        text: 'سجّل الآن',
        onPress: async () => {
          await onSignUp?.().catch(() => {});
          exitGuestMode();
        },
      },
    ]);
  }

  return { isGuest, requireAccount };
}
