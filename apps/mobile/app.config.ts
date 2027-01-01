/// <reference types="node" />
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { APP_ID, APP_NAME, APP_SCHEME } from '@xatu/config/brand';

// Firebase native config files are git-ignored; each developer downloads their own
// (docs/firebase-setup.md). Without them the app builds in development login mode.
// An Expo cloud build gets no git-ignored files: there the two come from EAS file variables,
// which hold the path of the file on the build machine (docs/release.md).
const androidFirebase =
  process.env.GOOGLE_SERVICES_JSON || resolve(__dirname, 'google-services.json');
const iosFirebase =
  process.env.GOOGLE_SERVICE_INFO_PLIST || resolve(__dirname, 'GoogleService-Info.plist');
const hasFirebase = existsSync(androidFirebase) && existsSync(iosFirebase);
// Store builds must sign in through the live project: the test project has fixed login codes.
const LIVE_FIREBASE_PROJECT = 'varor-live';
const isLiveFirebase = () =>
  readFileSync(androidFirebase, 'utf8').includes(`"project_id": "${LIVE_FIREBASE_PROJECT}"`) &&
  new RegExp(`<key>PROJECT_ID</key>\\s*<string>${LIVE_FIREBASE_PROJECT}</string>`).test(
    readFileSync(iosFirebase, 'utf8'),
  );

const BUNDLE_ID = APP_ID;
// Shown by the iPhone when the app asks for the location.
const LOCATION_TEXT =
  'Your location is used to show makers near you. If you run a shop, it also sets your pickup point, which buyers see only after you accept their order.';

// Google Maps on Android needs an API key (Maps SDK for Android, restricted to this app).
// Without it the pickup picker falls back to "use my current location". iOS uses Apple Maps.
const googleMapsAndroidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? '';

// Share links (prompt 13): https://<domain>/p/<id> and /s/<handle> open the app once the domain
// serves /.well-known/apple-app-site-association and assetlinks.json (the API does, from
// APPLE_TEAM_ID and ANDROID_CERT_SHA256). Unset until the domain is chosen: links then open the
// web preview page, which has an "Open in app" button (varor://).
const linkHost = (() => {
  const url = process.env.EXPO_PUBLIC_WEB_URL ?? '';
  try {
    return url ? new URL(url).host : '';
  } catch {
    return '';
  }
})();

// EAS (prompt 30): the owner's Expo project (@varor/varor). Not a secret: every app carries it.
const easProjectId = (() => {
  const id = process.env.EAS_PROJECT_ID || 'dcfc8a6e-145b-4198-9ddd-d92f525ab6a4';
  if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    throw new Error('EAS_PROJECT_ID must be the project UUID from `eas init`.');
  }
  return id;
})();
// Update signing: the public certificate lives in the repo, the private key never does (it signs
// updates on the release machine). Updates are enabled only with the certificate present, and
// the app then refuses any update not signed with that key. Make them with `npx expo-updates codesigning:generate` (docs/release.md).
const updatesCert = resolve(__dirname, 'certs/certificate.pem');
const hasUpdatesCert = existsSync(updatesCert);

// A store build that would ship broken stops here with the whole list (`eas build --profile
// production`, in the cloud or with --local), and so does `production-apk`, the same app as a file
// to install by hand. Other builds are not affected.
if (process.env.EAS_BUILD_PROFILE?.startsWith('production')) {
  const api = process.env.EXPO_PUBLIC_API_URL ?? '';
  const problems = [
    !/^https:\/\//.test(api) && 'EXPO_PUBLIC_API_URL must be the live https address',
    /staging|localhost|test/.test(api) && 'EXPO_PUBLIC_API_URL points at a test server',
    process.env.EXPO_PUBLIC_APP_ENV !== 'production' && 'EXPO_PUBLIC_APP_ENV must be production',
    !linkHost && 'EXPO_PUBLIC_WEB_URL is missing (share links, privacy policy)',
    !process.env.EXPO_PUBLIC_SUPPORT_EMAIL && 'EXPO_PUBLIC_SUPPORT_EMAIL is missing',
    !easProjectId && 'EAS_PROJECT_ID is missing (notifications and updates)',
    !hasUpdatesCert && 'certs/certificate.pem is missing (signed updates, docs/release.md)',
    !hasFirebase && 'the live Firebase files are missing (sign-in)',
    hasFirebase &&
      !isLiveFirebase() &&
      `the Firebase files are not from the live project (${LIVE_FIREBASE_PROJECT})`,
    process.env.VAROR_LAPTOP_SIGNIN === 'true' && 'VAROR_LAPTOP_SIGNIN must be off',
    process.env.EXPO_PUBLIC_DEMO_MODE === 'true' && 'EXPO_PUBLIC_DEMO_MODE must be off',
  ].filter((p): p is string => !!p);
  if (problems.length > 0) throw new Error(`Not ready for the stores:\n- ${problems.join('\n- ')}`);
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: APP_NAME,
  slug: 'varor',
  owner: 'varor',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: APP_SCHEME,
  userInterfaceStyle: 'automatic',
  // An update only reaches builds of the same app version (native code can't change over the air).
  runtimeVersion: { policy: 'appVersion' },
  // Fail closed: over-the-air updates are on only when updates are signed. Without the
  // certificate the build accepts no updates at all (fixes ship as a new store build instead).
  updates:
    easProjectId && hasUpdatesCert
      ? {
          url: `https://u.expo.dev/${easProjectId}`,
          enabled: true,
          checkAutomatically: 'ON_LOAD',
          // Start with what's on the phone; a new update applies at the next launch.
          fallbackToCacheTimeout: 0,
          codeSigningCertificate: './certs/certificate.pem',
          codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
        }
      : { enabled: false },
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: false,
    // Only standard HTTPS and the phone's own encryption: no export papers to file with Apple.
    config: { usesNonExemptEncryption: false },
    ...(linkHost ? { associatedDomains: [`applinks:${linkHost}`] } : {}),
    ...(hasFirebase ? { googleServicesFile: iosFirebase } : {}),
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      backgroundColor: '#F6E9DA',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Added by libraries but not used: each would need a Play Console declaration (prompt 30).
    // No drawing over other apps, no writing shared storage.
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      // From the payment library, for card taps and network checks. Online payment is off; test
      // paying again with these still blocked before it opens.
      'android.permission.NFC',
      'android.permission.READ_BASIC_PHONE_STATE',
    ],
    ...(linkHost
      ? {
          intentFilters: [
            {
              action: 'VIEW',
              autoVerify: true,
              data: [
                { scheme: 'https', host: linkHost, pathPrefix: '/p/' },
                { scheme: 'https', host: linkHost, pathPrefix: '/s/' },
                { scheme: 'https', host: linkHost, pathPrefix: '/r/' },
                { scheme: 'https', host: linkHost, pathPrefix: '/together/' },
              ],
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ],
        }
      : {}),
    ...(googleMapsAndroidKey ? { config: { googleMaps: { apiKey: googleMapsAndroidKey } } } : {}),
    ...(hasFirebase ? { googleServicesFile: androidFirebase } : {}),
  },
  web: {
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    './plugins/with-gradle-memory.js',
    'expo-router',
    // Face ID is not used: no permission text for it.
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-localization',
    [
      'expo-location',
      {
        locationWhenInUsePermission: LOCATION_TEXT,
        // The app asks only while it is open. The library still contains the other request, and
        // Apple wants a text for it, so these say the same instead of the library's stock text.
        locationAlwaysAndWhenInUsePermission: LOCATION_TEXT,
        locationAlwaysPermission: LOCATION_TEXT,
        locationFullAccuracyPermission:
          'Your exact location puts your shop\u2019s pickup point in the right place and sorts makers by how near they are.',
        // Not used: leaves the motion code out of the iPhone build.
        motionUsagePermission: false,
      },
    ],
    ['expo-maps', { requestLocationPermission: true }],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Your photos and videos are used for your shop, product pictures and the reels you post.',
        cameraPermission:
          'The camera is used to photograph your products and shop, and to record your reels.',
        // Not `false`: that removes RECORD_AUDIO from the Android build, which voice notes
        // (expo-audio, below) and recording a reel with sound need. iOS asks for the
        // microphone with the text set for expo-audio.
      },
    ],
    // Order updates (prompt 17). Android tints the small icon; the "orders" channel is made in code.
    ['expo-notifications', { color: '#0A3323' }],
    // New-order chime; voice notes buyers choose to record for custom requests and gifts.
    [
      'expo-audio',
      {
        microphonePermission:
          'The microphone records voice notes you choose to send, like a custom request or a gift message, and the sound of reels you record.',
        // Voice notes play only while the screen is open: no background audio (Apple rejects an
        // unused "audio" background mode; Android would need a foreground-service declaration).
        enableBackgroundPlayback: false,
      },
    ],
    // Seller reels: playback only while on screen (no background audio, no picture-in-picture).
    ['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: false }],
    // Compresses reel videos on the phone. Its plugin currently changes nothing in the native
    // projects; it is listed as the library documents so a future version's changes apply.
    'react-native-compressor',
    // Native crash reporting. Source maps upload only when SENTRY_AUTH_TOKEN is set (EAS secrets).
    [
      '@sentry/react-native/expo',
      { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT },
    ],
    [
      'expo-splash-screen',
      {
        // The launch moment (AnimatedSplash) starts from this picture: same colour, same width.
        backgroundColor: '#0A3323',
        image: './assets/images/splash-icon.png',
        imageWidth: 160,
        // No dark version: the phone would pick it by its own setting, the app opens in Light.
      },
    ],
    [
      'expo-build-properties',
      {
        // React Native Firebase resolves the Firebase Apple SDK with SPM, which needs dynamic frameworks.
        ios: { useFrameworks: 'dynamic' },
        // Firebase Android SDK (BoM 35) ships Kotlin 2.4 metadata; the default 2.2 cannot read it.
        android: { kotlinVersion: '2.4.0' },
      },
    ],
    ...(hasFirebase ? ['@react-native-firebase/app', '@react-native-firebase/auth'] : []),
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    /** 'firebase' when the native Firebase files are present, otherwise 'dev' (API AUTH_DEV_BYPASS). */
    // VAROR_LAPTOP_SIGNIN=true uses the second on a laptop that has the files too: any test number
    // against a local API. No server outside a laptop accepts such a sign-in.
    authMode: hasFirebase && process.env.VAROR_LAPTOP_SIGNIN !== 'true' ? 'firebase' : 'dev',
    googleMapsConfigured: googleMapsAndroidKey !== '',
    ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
  },
});
