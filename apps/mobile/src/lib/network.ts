import { focusManager, onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

/** Tells TanStack Query when the phone goes offline/online, so queries pause and resume. */
export function setupOnlineManager(): void {
  onlineManager.setEventListener((setOnline) => {
    const sub = Network.addNetworkStateListener((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    });
    return () => sub.remove();
  });
}

/**
 * Tells TanStack Query when the app is in the foreground (not just a browser tab), so polling
 * and refetch-on-focus pause while the app is in the background.
 */
export function setupFocusManager(): void {
  focusManager.setEventListener((handleFocus) => {
    const sub = AppState.addEventListener('change', (state) => handleFocus(state === 'active'));
    return () => sub.remove();
  });
}

/** True while the app is in the foreground. */
export function useAppActive(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const sub = AppState.addEventListener('change', cb);
      return () => sub.remove();
    },
    () => AppState.currentState === 'active',
  );
}

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
  );
}
