import { useTheme } from '@xatu/ui';
import { useAudioPlayer } from 'expo-audio';
import { useLocalSearchParams } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, View } from 'react-native';
import chime from '../../../assets/sounds/new-order.wav';
import { EmptyState, ErrorState } from '../../../src/components/States';
import { Tabs } from '../../../src/components/Tabs';
import { Band, Block, Divider, PageTitle, Skeleton } from '../../../src/components/varor';
import {
  type SellerInboxFilter,
  useFulfilmentEnabled,
  useSellerOrders,
} from '../../../src/features/fulfilment/api';
import { registerForPush } from '../../../src/features/notifications/push';
import { MakerPage } from '../../../src/features/shop/MakerPage';
import { SellerOrderRow } from '../../../src/features/shop/SellerOrderRow';
import { errorMessage } from '../../../src/lib/errors';

const FILTERS: SellerInboxFilter[] = ['new', 'active', 'done'];

/**
 * The maker's orders: new (accept or reject by the deadline), active, done. Paid orders only.
 * Refreshes every 30 seconds; a chime plays (and a screen-reader announcement is made) when a
 * new order arrives while this screen is open, so it isn't missed when push can't reach the phone.
 */
export default function SellerOrdersScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useFulfilmentEnabled();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [filter, setFilter] = useState<SellerInboxFilter>(FILTERS.find((f) => f === tab) ?? 'new');
  // The page stays open behind the menu: a link to one list must still open that list.
  useEffect(() => {
    const asked = FILTERS.find((f) => f === tab);
    if (asked) setFilter(asked);
  }, [tab]);
  const list = useSellerOrders(filter);
  const fresh = useSellerOrders('new');
  const player = useAudioPlayer(chime);

  // The maker's order list is the moment alerts make sense: ask for notifications here.
  useEffect(() => {
    if (enabled) void registerForPush(true);
  }, [enabled]);

  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!fresh.data) return;
    const ids = new Set(fresh.data.map((o) => o.id));
    if (seen.current && [...ids].some((id) => !seen.current!.has(id))) {
      player.seekTo(0);
      player.play();
      AccessibilityInfo.announceForAccessibility(t('sellerOrders.newArrived'));
    }
    seen.current = ids;
  }, [fresh.data, player, t]);

  return (
    <MakerPage
      onRefresh={() => Promise.all([list.refetch(), fresh.refetch()])}
      header={() => (
        <View style={{ paddingVertical: theme.space[3] }}>
          <PageTitle title={t('sellerOrders.title')} />
        </View>
      )}
    >
      {() => (
        <>
          <View style={{ backgroundColor: theme.colors.surface }}>
            <Tabs
              tabs={FILTERS.map((f) => ({
                key: f,
                label: t(`sellerOrders.tabs.${f}`),
                count: f === 'new' ? fresh.data?.length : undefined,
              }))}
              value={filter}
              onChange={setFilter}
            />
          </View>
          {!enabled ? (
            <EmptyState
              art="orders"
              title={t('sellerOrders.noneTitle')}
              body={t('sellerOrders.none.new')}
            />
          ) : list.isPending ? (
            <Block>
              <Skeleton height={84} />
              <Skeleton height={84} />
            </Block>
          ) : list.isError ? (
            <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
          ) : list.data.length === 0 ? (
            <EmptyState
              art="orders"
              title={t('sellerOrders.noneTitle')}
              body={t(`sellerOrders.none.${filter}`)}
            />
          ) : (
            <Band style={{ paddingVertical: 0 }}>
              {list.data.map((o, i) => (
                <Fragment key={o.id}>
                  {i > 0 ? <Divider /> : null}
                  <SellerOrderRow order={o} />
                </Fragment>
              ))}
            </Band>
          )}
        </>
      )}
    </MakerPage>
  );
}
