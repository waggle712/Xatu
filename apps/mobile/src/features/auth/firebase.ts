/** Loaded lazily so development builds without Firebase files never touch the native module. */
export const loadFirebaseAuth = () => import('@react-native-firebase/auth');
