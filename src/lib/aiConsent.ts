import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from './alert';

// سند and the translator send what the user writes to Anthropic. Nothing goes
// there before the account's owner agrees, once, on this phone. Raise the
// version if what is sent changes, so people are asked again.
const VERSION = 'v1';
const key = (userId: string) => `yalla-nsafer:ai-consent:${VERSION}:${userId}`;

export async function getAiConsent(userId: string): Promise<boolean> {
  return (await AsyncStorage.getItem(key(userId)).catch(() => null)) === 'yes';
}

export async function setAiConsent(userId: string, agreed: boolean): Promise<void> {
  if (agreed) await AsyncStorage.setItem(key(userId), 'yes').catch(() => {});
  else await AsyncStorage.removeItem(key(userId)).catch(() => {});
}

let asking: Promise<boolean> | null = null;

/** True when the user has agreed, asking them first if they haven't. */
export async function ensureAiConsent(userId: string): Promise<boolean> {
  if (await getAiConsent(userId)) return true;
  asking ??= new Promise<boolean>((resolve) => {
    Alert.alert(
      'قبل ما تبدأ',
      'سند والترجمة يستخدمون ذكاء اصطناعي من شركة خارجية اسمها Anthropic. نرسل لها اللي تكتبه لسند أو في الترجمة. ومع رسائل سند نرسل جنسك وجنسيتك وعمرك التقريبي لو عبّيتها، بدون اسمك.\n\nلا تكتب أرقام وثائقك أو معلومات خاصة. وتقدر توقف هذا من الإعدادات.',
      [
        { text: 'مو الحين', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'موافق',
          onPress: () => {
            void setAiConsent(userId, true);
            resolve(true);
          },
        },
      ]
    );
  }).finally(() => {
    asking = null;
  });
  return asking;
}
