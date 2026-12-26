import { Button, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';
import { useRef } from 'react';
import { Alert, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PhotoPill } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { useServerFlag } from '../flags/api';
import { useMyShop } from '../shop/api';
import { useOpenConversation } from './api';

/**
 * "Ask the seller": opens (or gets) the buyer's conversation with this shop, then shows it.
 * Hidden when shop_chat is off and on your own shop. Only buyers start a chat. A double tap
 * makes one request.
 */
export function AskSellerButton({
  shopHandle,
  context,
  onPhoto,
  short,
  style,
}: {
  shopHandle: string;
  context?: { type: 'product' | 'reel'; id: string };
  /** The small light kind, for on top of a video. */
  onPhoto?: boolean;
  /** A shorter label, for half a row. Screen readers still hear the whole one. */
  short?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useServerFlag('shop_chat');
  const signedIn = useSession((s) => !!s.user);
  const open = useOpenConversation();
  const busy = useRef(false);
  const mine = useMyShop();
  if (!enabled || mine.data?.handle === shopHandle) return null;

  const onPress = async () => {
    if (!signedIn) {
      router.push('/welcome' as never);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    try {
      const conv = await open.mutateAsync({ shopHandle, ...(context ? { context } : {}) });
      router.push(`/messages/${conv.id}` as never);
    } catch (err) {
      Alert.alert(t('shopChat.openFailed'), errorMessage(err, t));
    } finally {
      busy.current = false;
    }
  };

  if (onPhoto) {
    return (
      <PhotoPill
        label={t('shopChat.ask')}
        icon={<MessageCircle size={16} strokeWidth={2} color={theme.colors.onPhoto} />}
        busy={open.isPending}
        onPress={() => void onPress()}
      />
    );
  }
  return (
    <Button
      style={style}
      variant="secondary"
      label={t(short ? 'shopChat.askShort' : 'shopChat.ask')}
      accessibilityLabel={t('shopChat.ask')}
      icon={<MessageCircle size={20} strokeWidth={1.9} color={theme.colors.brand} />}
      loading={open.isPending}
      onPress={() => void onPress()}
    />
  );
}
