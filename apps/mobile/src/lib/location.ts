import * as Location from 'expo-location';

const GPS_TIMEOUT_MS = 25_000;

/**
 * Where the phone is now. Android first offers to turn on Google's Location Accuracy; someone
 * who says "No thanks" still has GPS, so that is tried next instead of failing. Pass
 * `mayAsk: false` when the person did not just ask for their location (app start), so the offer
 * does not pop up by itself. Rejects when location is off or no answer comes in time.
 */
export async function currentPosition({ mayAsk = true } = {}): Promise<{
  lat: number;
  lng: number;
}> {
  const gpsOnly = () =>
    withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        mayShowUserSettingsDialog: false,
      }),
    );
  const pos = mayAsk
    ? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(
        gpsOnly,
      )
    : await gpsOnly();
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Location timed out')), GPS_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
