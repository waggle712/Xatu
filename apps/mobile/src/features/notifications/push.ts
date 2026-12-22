import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { apiRequest } from '../../lib/api';
import { readSecure, writeSecure } from '../../lib/secure';
import { track } from '../../lib/analytics';
import { queryClient } from '../../lib/queryClient';
import { notificationTarget } from './api';

// Shown while the app is open too (a maker may be on another screen when an order comes in).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type PushSetup = 'registered' | 'denied' | 'unavailable';

/**
 * Registers this device for order updates. `ask` shows the system prompt (only at a moment the
 * person understands: the maker's order list, or after paying). Never throws: without an EAS
 * project id (not set up yet), on a simulator, or offline, the in-app inbox still works.
 */
export async function registerForPush(ask: boolean): Promise<PushSetup> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('orders', {
        name: 'Orders',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && ask)
      status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return 'denied';
    // Simulators and emulators can't receive remote push.
    if (!Device.isDevice) return 'unavailable';
    const projectId =
      (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return 'unavailable';
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await apiRequest<void>('/me/push-token', {
      method: 'PUT',
      body: { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' },
    });
    await writeSecure('pushToken', token);
    return 'registered';
  } catch {
    return 'unavailable';
  }
}

/** Before signing out: this phone stops getting the account's notifications. */
export async function unregisterPush(): Promise<void> {
  const token = await readSecure('pushToken');
  if (!token) return;
  await apiRequest<void>('/me/push-token', { method: 'DELETE', body: { token } }).catch(
    () => undefined,
  );
  await writeSecure('pushToken', null).catch(() => undefined);
}

/** Tapping a notification opens its order (also when it launched the app). */
export function usePushRouting(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const open = (data: Record<string, unknown> | undefined) => {
      const target = notificationTarget({
        template: String(data?.template ?? ''),
        orderId: typeof data?.orderId === 'string' ? data.orderId : null,
        productId: typeof data?.productId === 'string' ? data.productId : null,
        requestId: typeof data?.requestId === 'string' ? data.requestId : null,
        conversationId: typeof data?.conversationId === 'string' ? data.conversationId : null,
      });
      if (typeof data?.batchId === 'string') track('batch_push_opened', { batch_id: data.batchId });
      if (target) setTimeout(() => router.push(target as never), 0);
    };
    // A chat message arriving while the app is open refreshes the inbox and the open thread.
    const received = Notifications.addNotificationReceivedListener((n) => {
      const tpl = n.request.content.data?.template;
      if (tpl === 'shop_chat_message' || tpl === 'shop_chat_message_seller')
        void queryClient.invalidateQueries({ queryKey: ['shopchat'] });
    });
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification.request.content.data);
    const sub = Notifications.addNotificationResponseReceivedListener((r) =>
      open(r.notification.request.content.data),
    );
    return () => {
      sub.remove();
      received.remove();
    };
  }, [enabled]);
}
