import type { Ionicons } from '@expo/vector-icons';
import { Alert as RNAlert } from 'react-native';

export type AlertButton = {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

export type AlertIcon = keyof typeof Ionicons.glyphMap;

type Handler = (title: string, message: string | undefined, buttons: AlertButton[], icon: AlertIcon | null) => void;

/** The picture at the top of the message, from what it says. Null for a list of actions. */
export function alertIcon(title: string, buttons: AlertButton[]): AlertIcon | null {
  if (/^(تسجيل الخروج|مغادرة|تطلع)/.test(title)) return 'log-out-outline';
  if (/^حظر/.test(title)) return 'ban-outline';
  if (/^حذف/.test(title)) return 'trash-outline';
  if (/^(سجّل حساب|إلغاء متابعة)/.test(title)) return title.startsWith('سجّل') ? 'person-add-outline' : 'person-remove-outline';
  if (/^فعّل الإشعارات/.test(title)) return 'notifications-outline';
  if (/^(تعذّر|فشل|ما |صار خطأ|ناقص|مصروف ما|انحفظت الرحلة)/.test(title)) return 'alert-circle-outline';
  if (/^(تم|انرسل|انحفظ|صرتوا|شكر)/.test(title)) return 'checkmark-circle-outline';
  const actions = buttons.filter((b) => b.style !== 'cancel');
  if (actions.length > 1) return null;
  return title.endsWith('؟') ? 'help-circle-outline' : 'information-circle-outline';
}

// AlertHost registers itself here at app startup and renders every alert in
// the app's own style. If nothing is registered yet (an error before the app
// shell mounts), the system alert is used so the message is never lost.
let handler: Handler | null = null;

export function setAlertHandler(fn: Handler | null) {
  handler = fn;
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    const shown = buttons && buttons.length > 0 ? buttons : [{ text: 'موافق' }];
    if (!handler) {
      RNAlert.alert(title, message, buttons as any);
      return;
    }
    handler(title, message, shown, alertIcon(title, shown));
  },
};
