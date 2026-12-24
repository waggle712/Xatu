import { roundPoint } from '@xatu/shared';
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { currentPosition } from '../../lib/location';
import { decision, useConsents, useDecideConsents } from '../privacy/api';
import type { Point } from './api';

type Status = 'checking' | 'granted' | 'denied' | 'undetermined';

/** Remembered for the app session, so tabs don't ask the GPS again on every visit. */
let lastPoint: Point = null;

/**
 * The buyer's position, rounded to about 1 km before it leaves this hook (it goes into URLs).
 * Never asks for permission by itself: the feed starts from Trichy until the buyer taps
 * "Use my location".
 */
export function useBuyerLocation() {
  const [point, setPoint] = useState<Point>(lastPoint);
  const [status, setStatus] = useState<Status>(lastPoint ? 'granted' : 'checking');

  const locate = useCallback(async (mayAsk: boolean) => {
    const known = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
    lastPoint = roundPoint(
      known
        ? { lat: known.coords.latitude, lng: known.coords.longitude }
        : await currentPosition({ mayAsk }),
    );
    setPoint(lastPoint);
  }, []);

  // Location is an optional consent (prompt 21): read it only once the buyer turned it on.
  // undefined while the consents load, so a remembered point isn't dropped on every mount.
  const consents = useConsents();
  const consented = consents.data
    ? (consents.data.find((c) => c.purpose === 'location')?.granted ?? false)
    : undefined;
  const decide = useDecideConsents();

  useEffect(() => {
    if (consented === undefined) return;
    if (!consented) {
      // Withdrawn (or never given): forget the remembered point too.
      lastPoint = null;
      setPoint(null);
      setStatus('undetermined');
      return;
    }
    if (lastPoint) return;
    void Location.getForegroundPermissionsAsync().then(async (perm) => {
      if (perm.granted) {
        setStatus('granted');
        await locate(false).catch(() => undefined);
      } else {
        setStatus(perm.canAskAgain ? 'undetermined' : 'denied');
      }
    });
  }, [locate, consented]);

  /** "Use my location": turning it on here is the consent (the same switch as in Settings). */
  const request = useCallback(async () => {
    if (!consented) {
      // Never read the GPS unless the consent was saved.
      try {
        await decide.mutateAsync([decision('location', true)]);
      } catch {
        setStatus('undetermined');
        return;
      }
    }
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      setStatus('denied');
      return;
    }
    setStatus('granted');
    await locate(true).catch(() => undefined);
  }, [locate, consented, decide]);

  return { point, status, request };
}
