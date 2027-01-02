import { useContext } from 'react';
import { NavigationContainerRefContext } from '@react-navigation/native';
import { Alert } from '../lib/alert';
import { storeReturnPages } from '../lib/pendingDeepLink';
import { useAuth } from '../context/AuthContext';

const MESSAGES: Record<string, string> = {
  checkIn: 'تسجيل الوصول يحتاج حساب حقيقي عشان يظهر لأصدقائك.',
  visited: 'تسجيل الأماكن اللي زرتها يحتاج حساب عشان يُحفظ في ملفك الشخصي.',
  recommend: 'المحفوظات تحتاج حساب عشان ما تضيع منك.',
  friend: 'إضافة الأصدقاء تحتاج حساب حقيقي.',
  trip: 'الرحلات تحتاج حساب عشان تنحفظ وتقدر تتابعها.',
  joinTrip: 'الانضمام للرحلة يحتاج حساب، والتسجيل مجاني. أول ما تسجّل نضمك لها.',
  saveTrip: 'عشان نحفظ رحلتك وترجع لها أي وقت. اختياراتك محفوظة، وتلقاها بعد التسجيل.',
  chat: 'المشاركة بالمحادثات تحتاج حساب حقيقي.',
  community: 'الانضمام للمجتمع يحتاج حساب، والتسجيل مجاني. بعد ما تسجّل نرجّعك له.',
  template: 'مشاركة قالب رحلة تحتاج حساب عشان يُنسب لك.',
  review: 'إضافة تقييم تحتاج حساب حقيقي.',
  interests: 'اختيار اهتماماتك يحتاج حساب عشان تُحفظ في ملفك الشخصي.',
  favoriteDestination: 'المحفوظات تحتاج حساب عشان ما تضيع منك.',
  loyalty: 'إضافة برنامج ولاء تحتاج حساب عشان يُحفظ في ملفك الشخصي.',
  personalDocument: 'إضافة وثيقة شخصية تحتاج حساب عشان تُحفظ في ملفك الشخصي.',
  visitedPlace: 'إضافة ختم لجواز رحلاتك تحتاج حساب عشان يُحفظ في ملفك الشخصي.',
  follow: 'متابعة مستخدم تحتاج حساب حقيقي.',
  block: 'حظر مستخدم يحتاج حساب حقيقي.',
  suggestPlace: 'اقتراح مكان يحتاج حساب، والتسجيل مجاني.',
  report: 'الإبلاغ والحظر يحتاج حساب حقيقي عشان نقدر نتابع بلاغك.',
  travelPost: 'نشر صور رحلاتك يحتاج حساب عشان تطلع باسمك.',
  guideChat: 'بدء محادثة مع مرشد سياحي تحتاج حساب حقيقي.',
  guideApply: 'التسجيل كمرشد سياحي يحتاج حساب بالتطبيق عشان يراسلك المسافرين عليه.',
  support: 'التواصل مع الدعم من داخل التطبيق يحتاج حساب عشان يوصلك الرد.',
  yearGoal: 'عشان نحفظ وجهتك وترجع لها. اللي كتبته محفوظ، وتلقاه بعد التسجيل.',
  default: 'هذي الميزة تحتاج حساب حقيقي.',
};

export function useRequireAccount() {
  const { session, guestMode, exitGuestMode } = useAuth();
  const isGuest = !session && guestMode;
  const container = useContext(NavigationContainerRefContext);

  /** To the sign-up page, and back to this one once there is an account.
   * `remember` keeps what else should happen then; a page of its own, such as
   * the trip being joined, opens instead of this one (see App.tsx). */
  async function signUp(remember?: () => Promise<void>) {
    await storeReturnPages(container?.getRootState()).catch(() => {});
    await remember?.().catch(() => {});
    exitGuestMode();
  }

  function requireAccount(action: keyof typeof MESSAGES | string, onAllowed: () => void, remember?: () => Promise<void>) {
    if (session) {
      onAllowed();
      return;
    }
    Alert.alert('سجّل حساب أول', MESSAGES[action] ?? MESSAGES.default, [
      { text: 'مو الحين', style: 'cancel' },
      {
        text: 'سجّل الآن',
        onPress: () => void signUp(remember),
      },
    ]);
  }

  return { isGuest, requireAccount, signUp };
}
