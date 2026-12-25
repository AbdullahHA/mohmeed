import { Alert } from './alert';

/** For a switch or a list that changed on screen before the server took it:
 * put it back the way it was, then say so. */
export function alertNotSaved() {
  Alert.alert('ما انحفظ التغيير', 'رجّعناه مثل ما كان. تأكد من الاتصال وحاول مرة ثانية.');
}
