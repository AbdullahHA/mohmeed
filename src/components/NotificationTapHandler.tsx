import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useAppLocked } from '../lib/appLock';
import { openNotification } from '../navigation/openNotification';
import type { RootStackParamList } from '../navigation/types';

/**
 * Takes the user to what a phone notification is about when they tap it,
 * including when the tap is what launched the app. Native only.
 */
export default function NotificationTapHandler({
  navigationRef,
}: {
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>;
}) {
  const { session } = useAuth();
  const { markNotificationRead } = useAppState();
  const locked = useAppLocked();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!response || !session || locked) return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    // Cleared so the same tap isn't replayed on the next launch.
    Notifications.clearLastNotificationResponse();
    const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
    if (typeof data.notificationId === 'string') markNotificationRead(data.notificationId);
    if (typeof data.type === 'string') {
      openNotification((name, params) => (navigationRef.navigate as any)(name, params, { pop: true }), data.type, data);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response, session, locked]);

  return null;
}
