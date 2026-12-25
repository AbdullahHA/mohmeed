import { useCallback, useRef } from 'react';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { Alert } from '../lib/alert';

/** Asks before leaving a page with something written on it, whether by the
 * back button or by swiping. Call the returned function once it is saved, just
 * before leaving. */
export function useUnsavedChanges(dirty: boolean, message = 'اللي كتبته ما انحفظ، ولو طلعت بيروح.') {
  const navigation = useNavigation();
  const saved = useRef(false);
  usePreventRemove(dirty, ({ data }) => {
    const leave = () => navigation.dispatch(data.action);
    if (saved.current) {
      leave();
      return;
    }
    Alert.alert('تطلع بدون حفظ؟', message, [
      { text: 'كمّل التعديل', style: 'cancel' },
      { text: 'اطلع بدون حفظ', style: 'destructive', onPress: leave },
    ]);
  });
  return useCallback(() => {
    saved.current = true;
  }, []);
}
