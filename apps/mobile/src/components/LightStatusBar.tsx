import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

/**
 * White clock and battery, for a page that is dark at the top. Only while the page is in front: a
 * page left open underneath would otherwise turn them white on the light pages above it.
 */
export function LightStatusBar() {
  return useIsFocused() ? <StatusBar style="light" /> : null;
}
