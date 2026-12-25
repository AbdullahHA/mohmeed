import { Linking, Share } from 'react-native';

/** Opens WhatsApp with the message written, or the share sheet on a phone without it. */
export async function sendMessage(message: string): Promise<void> {
  try {
    await Linking.openURL(`whatsapp://send?text=${encodeURIComponent(message)}`);
  } catch {
    await Share.share({ message }).catch(() => {});
  }
}
