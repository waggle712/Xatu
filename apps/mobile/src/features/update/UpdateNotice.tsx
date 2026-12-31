import { useQuery } from '@tanstack/react-query';
import { APP_NAME } from '@xatu/config/brand';
import type { LatestApp } from '@xatu/shared';
import { Button, useTheme } from '@xatu/ui';
import { nativeBuildVersion } from 'expo-application';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, View } from 'react-native';
import { Sheet, useCloseSheet } from '../../components/Sheet';
import { toast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { apiRequest } from '../../lib/api';
import { useLaunch } from '../../lib/launch';
import { fileStorage } from '../../lib/queryClient';

/** "Later" holds this long, or until an even newer build. */
const ASK_AGAIN_MS = 3 * 24 * 60 * 60 * 1000;
const SAVED = 'update-later';

type Later = { build: number; at: number };

async function putOff(build: number): Promise<boolean> {
  try {
    const later = JSON.parse((await fileStorage.getItem(SAVED)) ?? 'null') as Later | null;
    return !!later && later.build >= build && Date.now() - later.at < ASK_AGAIN_MS;
  } catch {
    return false;
  }
}

/**
 * On Home: "a new version is ready", when the server says there is a newer build than this one
 * (GET /app/latest). It can always be put off; nobody is locked out.
 */
export function UpdateNotice() {
  const { t } = useTranslation();
  const covered = useLaunch((s) => s.covered);
  const focused = useIsFocused();
  const mine = Number(nativeBuildVersion);
  const { data } = useQuery({
    queryKey: ['app-latest'],
    enabled: !covered && Platform.OS !== 'web' && mine > 0,
    staleTime: 60 * 60 * 1000,
    queryFn: () => apiRequest<LatestApp>(`/app/latest?platform=${Platform.OS}`, { auth: false }),
  });
  const newer = data?.storeUrl && data.build > mine ? data.build : 0;

  const [showing, setShowing] = useState(0);
  const toStore = useRef(false);
  useEffect(() => {
    if (!newer || !focused) return;
    let gone = false;
    void putOff(newer).then((later) => {
      if (later || gone) return;
      toStore.current = false;
      setShowing(newer);
      track('app_update', { action: 'shown', build: mine, latest_build: newer });
    });
    return () => {
      gone = true;
    };
  }, [newer, focused, mine]);

  if (!showing || !data?.storeUrl) return null;
  const { storeUrl } = data;

  // However the sheet goes away: the X, a pull, the back key or a button.
  const leave = () => {
    if (!toStore.current) {
      track('app_update', { action: 'later', build: mine, latest_build: showing });
    }
    setShowing(0);
    const seen: Later = { build: showing, at: Date.now() };
    void fileStorage.setItem(SAVED, JSON.stringify(seen)).catch(() => undefined);
  };
  const open = () => {
    track('app_update', { action: 'opened_store', build: mine, latest_build: showing });
    Linking.openURL(storeUrl).catch(() =>
      toast(t('update.failed', { app: APP_NAME }), { tone: 'info' }),
    );
  };
  return (
    <Sheet
      testID="update-sheet"
      title={t('update.title')}
      body={t('update.body')}
      onClose={leave}
      footer={
        <Buttons
          onOpen={() => {
            toStore.current = true;
          }}
          then={open}
        />
      }
    >
      {null}
    </Sheet>
  );
}

function Buttons({ onOpen, then }: { onOpen: () => void; then: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const close = useCloseSheet();
  return (
    <View style={{ gap: theme.space[2] }}>
      <Button
        label={t('update.open')}
        onPress={() => {
          onOpen();
          close(then);
        }}
      />
      <Button variant="secondary" label={t('update.later')} onPress={() => close()} />
    </View>
  );
}
