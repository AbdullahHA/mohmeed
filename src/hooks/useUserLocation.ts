import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import * as Location from 'expo-location';
import { Alert } from '../lib/alert';
import type { Coordinate } from '../lib/geo';

/**
 * Real device GPS only — never a guessed or fixed coordinate. Screens that
 * show distance/"closest" must fall back to hiding that info when there are
 * no `coords`, not fabricate a number.
 */
export function useUserLocation() {
  const [locating, setLocating] = useState(false);
  const [coords, setCoords] = useState<Coordinate | null>(null);

  const locate = async () => {
    setLocating(true);
    const result = await readLocation();
    if (typeof result !== 'string') setCoords(result);
    setLocating(false);
    return result;
  };

  /** For a tap that needs the location. Says why nothing happened, and returns false, without it. */
  const requestLocation = async (): Promise<boolean> => {
    const result = await locate();
    if (typeof result !== 'string') return true;
    if (result === 'denied') {
      Alert.alert('شغّل الموقع عشان نرتبها لك', 'الموقع مقفل عن التطبيق. افتحه من إعدادات جوالك، ونعرض لك الأقرب.', [
        { text: 'مو الحين', style: 'cancel' },
        { text: 'افتح الإعدادات', onPress: () => void Linking.openSettings().catch(() => {}) },
      ]);
    } else {
      Alert.alert('ما قدرنا نحدد موقعك', 'تأكد إن الموقع شغال بجوالك وحاول مرة ثانية.');
    }
    return false;
  };

  useEffect(() => {
    let cancelled = false;
    Location.getForegroundPermissionsAsync()
      .then(({ status: existing }) => {
        if (!cancelled && existing === 'granted') void locate();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { locating, coords, requestLocation };
}

async function readLocation(): Promise<Coordinate | 'denied' | 'error'> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return 'denied';
    const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { latitude: coords.latitude, longitude: coords.longitude };
  } catch {
    return 'error';
  }
}
