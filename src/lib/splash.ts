import { AccessibilityInfo } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';

let hidden = false;

/** Fades out the navy launch screen (app.json) once there is something behind it. */
export async function hideSplash(): Promise<void> {
  if (hidden) return;
  hidden = true;
  const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
  SplashScreen.setOptions({ duration: reduceMotion ? 0 : 250, fade: !reduceMotion });
  await SplashScreen.hideAsync().catch(() => {});
}
