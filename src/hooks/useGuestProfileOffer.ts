import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';
import { saveForAccount } from '../lib/accountData';
import { Alert } from '../lib/alert';
import { ageApproxFromBirthDate } from '../lib/recommendations';

const askedKey = (userId: string) => `yalla-nsafer:guest-profile-asked:${userId}`;

/** Under 18 the page stays for members. The server says so too. */
export const isMinor = (birthDate: string | null) => (ageApproxFromBirthDate(birthDate) ?? 18) < 18;

/** For sending your own link: whoever has no account would find a closed page,
 * so it offers, once, to open it. `share` runs either way. */
export function useGuestProfileOffer() {
  const { profile, updateProfile } = useAuth();

  return async (share: () => void) => {
    if (!profile || profile.guestVisible !== false || isMinor(profile.birthDate)) return share();
    const key = askedKey(profile.id);
    if (await AsyncStorage.getItem(key).catch(() => '1')) return share();
    saveForAccount(profile.id, key, '1').catch(() => {});
    Alert.alert('يفتح للي ما عنده حساب؟', 'يطلع له اسمك الأول وصورتك ورحلاتك المنشورة بس. وتقدر تقفله من الإعدادات.', [
      { text: 'مو الحين', style: 'cancel', onPress: share },
      {
        text: 'افتحه',
        onPress: async () => {
          const { error } = await updateProfile({ guest_visible: true });
          if (error) Alert.alert('ما انحفظ اختيارك', 'تأكد من الاتصال وحاول مرة ثانية');
          else share();
        },
      },
    ]);
  };
}
