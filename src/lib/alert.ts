import { Alert as RNAlert } from 'react-native';

export type AlertButton = {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

type Handler = (title: string, message: string | undefined, buttons: AlertButton[]) => void;

// AlertHost registers itself here at app startup and renders every alert in
// the app's own style. If nothing is registered yet (an error before the app
// shell mounts), the system alert is used so the message is never lost.
let handler: Handler | null = null;

export function setAlertHandler(fn: Handler | null) {
  handler = fn;
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    if (!handler) {
      RNAlert.alert(title, message, buttons as any);
      return;
    }
    handler(title, message, buttons && buttons.length > 0 ? buttons : [{ text: 'موافق' }]);
  },
};
