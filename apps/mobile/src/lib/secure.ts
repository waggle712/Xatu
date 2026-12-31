import * as SecureStore from 'expo-secure-store';

// Tokens live in the Keychain (iOS) / Keystore-backed storage (Android), never AsyncStorage.
const KEYS = {
  refreshToken: 'xatu.refreshToken',
  user: 'xatu.user',
  /** This phone's own secret for its login (see refreshAccessToken). Gone at sign-out. */
  loginKey: 'xatu.loginKey',
  language: 'xatu.language',
  /** This device's Expo push token, so sign-out can remove it from the account. */
  pushToken: 'xatu.pushToken',
  /** 'light' | 'dark' | 'system' (Settings → Appearance). */
  appearance: 'xatu.appearance',
  /** Set when the person chose to look around without an account. Gone at sign-out. */
  guest: 'xatu.guest',
  /** Set once the intro slides were seen on this phone. */
  onboarded: 'xatu.onboarded',
  /** A random id for this phone, so a signed-out viewer's reel views aren't repeated. */
  deviceId: 'xatu.deviceId',
} as const;
type Key = keyof typeof KEYS;

export async function readSecure(key: Key): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEYS[key]);
  } catch {
    return null;
  }
}

export async function writeSecure(key: Key, value: string | null): Promise<void> {
  if (value === null) await SecureStore.deleteItemAsync(KEYS[key]);
  else await SecureStore.setItemAsync(KEYS[key], value);
}
