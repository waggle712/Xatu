import * as Crypto from 'expo-crypto';
import { useEffect, useState } from 'react';
import { readSecure, writeSecure } from '../../lib/secure';

/** The API accepts 8 to 64 characters (reelFeedQuerySchema). */
const VALID = /^[A-Za-z0-9_-]{8,64}$/;

let pending: Promise<string> | null = null;
/** A rotation in progress; a new id is only read or made after it. */
let rotation: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

/**
 * A random id for this phone, made once and kept in secure storage. It goes with the reels feed,
 * views and product taps, so reels already watched aren't shown again and views count once. It
 * names no person, and it is replaced on sign-out (rotateDeviceId), so two accounts used on one
 * phone are never linked by it. One promise for the app session, so two screens starting at once
 * can't make two ids. Made from the platform's secure random source (never Math.random).
 */
export function getDeviceId(): Promise<string> {
  pending ??= (async () => {
    await rotation;
    const saved = await readSecure('deviceId');
    if (saved && VALID.test(saved)) return saved;
    const id = Crypto.randomUUID();
    await writeSecure('deviceId', id).catch(() => undefined);
    return id;
  })();
  return pending;
}

/**
 * Sign-out (account deletion signs out too): forget this phone's id; the next reel request makes
 * a new one. Waits for an id still being made, so it can't be saved after the delete.
 */
export function rotateDeviceId(): Promise<void> {
  const inFlight = pending;
  pending = null;
  rotation = (async () => {
    await inFlight?.catch(() => undefined);
    await writeSecure('deviceId', null).catch(() => undefined);
  })();
  listeners.forEach((l) => l());
  return rotation;
}

/** The phone's id, or undefined for the moment it takes to read it. Follows a rotation. */
export function useDeviceId(): string | undefined {
  const [id, setId] = useState<string>();
  useEffect(() => {
    let live = true;
    const load = () => {
      void getDeviceId().then((v) => {
        if (live) setId(v);
      });
    };
    load();
    listeners.add(load);
    return () => {
      live = false;
      listeners.delete(load);
    };
  }, []);
  return id;
}
