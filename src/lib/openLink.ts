import { Linking } from 'react-native';
import { Alert } from './alert';

/** Opens a link, map or phone number outside the app, and says so when the
 * phone can't (no maps app, no SIM, a broken address) instead of doing nothing. */
export async function openLink(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    if (url.startsWith('tel:')) Alert.alert('ما قدرنا نفتح الاتصال', `اتصل على الرقم من جوالك: ${url.slice(4)}`);
    else Alert.alert('ما قدرنا نفتح الرابط', 'تأكد من الاتصال وحاول مرة ثانية.');
  }
}

/** Calls the first number in `text`, which staff may have typed as "911 / 997". */
export function callNumber(text: string): Promise<void> {
  const first = text.match(/\+?\d[\d\s-]*/)?.[0] ?? text;
  return openLink(`tel:${first.replace(/[^\d+]/g, '')}`);
}
