import * as Location from 'expo-location';

const GPS_TIMEOUT_MS = 25_000;

/**
 * Where the phone is now. Android first offers to turn on Google's Location Accuracy; someone
 * who says "No thanks" still has GPS, so that is tried next instead of failing. Rejects when
 * location is off or no answer comes in time.
 */
export async function currentPosition(): Promise<{ lat: number; lng: number }> {
  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  }).catch(() =>
    withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        mayShowUserSettingsDialog: false,
      }),
    ),
  );
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Location timed out')), GPS_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
