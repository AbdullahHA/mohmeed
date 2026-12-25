import { Alert } from '../lib/alert';
import { CHANGES, countOf } from '../lib/arabicCount';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';

/** Asks first, and says so when something didn't reach the account yet. */
export function useSignOut() {
  const { countUnsentChanges } = useAppState();
  const { signOut } = useAuth();
  return () => {
    const unsent = countUnsentChanges();
    const message =
      unsent > 0
        ? `باقي ما انرفع لحسابك: ${countOf(unsent, CHANGES)} من المصاريف أو التجهيزات. لو سجّلت خروج الحين، بينحذف نهائيًا.`
        : 'بترجع تحتاج تسجّل دخولك مرة ثانية.';
    Alert.alert('تسجيل الخروج؟', message, [
      { text: unsent > 0 ? 'ارجع' : 'إلغاء', style: 'cancel' },
      { text: unsent > 0 ? 'سجّل خروج' : 'تسجيل الخروج', style: 'destructive', onPress: () => signOut() },
    ]);
  };
}
