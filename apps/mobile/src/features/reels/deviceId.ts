import { useEffect, useState } from 'react';
import { readSecure, writeSecure } from '../../lib/secure';
import { uuidv4 } from '../../lib/uuid';

/** The API accepts 8 to 64 characters (reelFeedQuerySchema). */
const VALID = /^[A-Za-z0-9_-]{8,64}$/;

let pending: Promise<string> | null = null;

/**
 * A random id for this phone, made once and kept in secure storage. Signed-out viewers send it
 * with the reels feed, views and product taps, so they aren't shown the same reels again and
 * their views count once. It names no person. One promise for the app session, so two screens
 * starting at once can't make two ids.
 */
export function getDeviceId(): Promise<string> {
  pending ??= (async () => {
    const saved = await readSecure('deviceId');
    if (saved && VALID.test(saved)) return saved;
    const id = uuidv4();
    await writeSecure('deviceId', id).catch(() => undefined);
    return id;
  })();
  return pending;
}

/** The phone's id, or undefined for the moment it takes to read it. */
export function useDeviceId(): string | undefined {
  const [id, setId] = useState<string>();
  useEffect(() => {
    let live = true;
    void getDeviceId().then((v) => {
      if (live) setId(v);
    });
    return () => {
      live = false;
    };
  }, []);
  return id;
}
