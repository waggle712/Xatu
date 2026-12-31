import { APP_NAME } from '@xatu/config/brand';
import { productSharePath, shareUrl, shopSharePath } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Flag, Heart, Share2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Platform,
  Pressable,
  Share,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated from 'react-native-reanimated';
import { IconButton, PhotoPill, usePop } from '../../components/varor';
import { track } from '../../lib/analytics';
import { WEB_URL } from '../../lib/config';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { askSignIn, openSignedIn, useResume } from '../auth/afterSignIn';
import { useMyShop } from '../shop/api';
import {
  useIsFollowing,
  useIsSaved,
  useSocialEnabled,
  useToggleFollow,
  useToggleSave,
} from './api';

type SaveSource = 'feed' | 'search' | 'product' | 'saved';

/**
 * The heart. `overlay` sits on a photo (round raised background so it reads on any image);
 * `plain` sits in a header row. Always a 48dp target.
 */
export function SaveButton({
  productId,
  title,
  source,
  overlay = false,
  size = 36,
}: {
  productId: string;
  title: string;
  source: SaveSource;
  overlay?: boolean;
  /** Of the round button on a photo. */
  size?: number;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useSocialEnabled();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const saved = useIsSaved(productId);
  const toggle = useToggleSave(productId);
  const heart = usePop();
  const button = `save:${productId}`;

  const save = (on: boolean) => {
    if (on) heart.pop();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    toggle.mutate(
      { on },
      {
        onSuccess: () =>
          on
            ? track('product_saved', { product_id: productId, source })
            : track('product_unsaved', { product_id: productId }),
        onError: (err) => Alert.alert(t('social.saveFailed'), errorMessage(err, t)),
      },
    );
  };
  useResume(button, () => save(true));
  if (!enabled) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(saved ? 'social.unsaveLabel' : 'social.saveLabel', { title })}
      accessibilityState={{ selected: saved }}
      hitSlop={4}
      onPress={() => (signedIn ? save(!saved) : askSignIn({ reason: 'save', button }))}
      style={{
        width: 48,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={[
          {
            width: overlay ? size : 48,
            height: overlay ? size : 48,
            borderRadius: 24,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: overlay ? theme.colors.surfaceRaised : 'transparent',
          },
          heart.style,
        ]}
      >
        <Heart
          size={overlay ? Math.round(size * 0.56) : 24}
          strokeWidth={1.9}
          // The outline stays dark, so a saved heart is clear without telling the colours apart.
          color={theme.colors.ink}
          fill={saved ? theme.colors.coral : 'transparent'}
        />
      </Animated.View>
    </Pressable>
  );
}

/**
 * Follow / Following button for a shop page or a reel. Hidden on your own shop. `sourceReelId`
 * tells the shop which reel the follow came from. Signed out, it opens sign-in.
 */
export function FollowButton({
  handle,
  businessName,
  sourceReelId,
  size,
  onPhoto,
  style,
}: {
  handle: string;
  businessName: string;
  sourceReelId?: string;
  size?: 'small';
  /** The small light kind, for on top of a video. */
  onPhoto?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const enabled = useSocialEnabled();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const following = useIsFollowing(handle);
  const toggle = useToggleFollow(handle);
  const myShop = useMyShop();
  const button = `follow:${handle}`;

  const follow = (on: boolean) => {
    toggle.mutate(
      { on, ...(on && sourceReelId ? { sourceReelId } : {}) },
      {
        onSuccess: () => track(on ? 'shop_followed' : 'shop_unfollowed', { shop_handle: handle }),
        onError: (err) => Alert.alert(t('social.followFailed'), errorMessage(err, t)),
      },
    );
  };
  useResume(button, () => follow(true));
  if (!enabled || myShop.data?.handle === handle) return null;
  const onPress = () => (signedIn ? follow(!following) : askSignIn({ reason: 'follow', button }));

  const label = t(following ? 'social.following' : 'social.follow');
  const spoken = t(following ? 'social.unfollowLabel' : 'social.followLabel', {
    name: businessName,
  });
  if (onPhoto) {
    return <PhotoPill label={label} accessibilityLabel={spoken} on={following} onPress={onPress} />;
  }
  return (
    <Button
      size={size}
      variant={following ? 'secondary' : 'primary'}
      label={label}
      accessibilityLabel={spoken}
      accessibilityState={{ selected: following }}
      onPress={onPress}
      style={style}
    />
  );
}

export type ShareSubject =
  | { type: 'product'; id: string; title: string; makerName: string }
  | { type: 'shop'; handle: string; businessName: string };

/** Opens the system share sheet with the web link (opens the app when installed). */
export function ShareButton({ subject, overlay }: { subject: ShareSubject; overlay?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useSocialEnabled();
  if (!enabled) return null;

  const onPress = () => {
    const path =
      subject.type === 'product' ? productSharePath(subject.id) : shopSharePath(subject.handle);
    const url = shareUrl(WEB_URL, path);
    const text =
      subject.type === 'product'
        ? t('social.shareProductText', {
            title: subject.title,
            maker: subject.makerName,
            app: APP_NAME,
          })
        : t('social.shareShopText', { name: subject.businessName, app: APP_NAME });
    track('share_tapped', { target_type: subject.type });
    // iOS shows the url as a rich link; Android only sends `message`, so the link goes in it.
    void Share.share(
      Platform.OS === 'ios' ? { message: text, url } : { message: `${text}\n${url}` },
    ).catch(() => undefined);
  };

  return (
    <IconButton
      overlay={overlay}
      label={t('social.share')}
      icon={<Share2 size={overlay ? 20 : 23} strokeWidth={1.9} color={theme.colors.ink} />}
      onPress={onPress}
    />
  );
}

/** Quiet "Report" row at the bottom of a product or shop page. */
export function ReportLink({
  target,
}: {
  target: { type: 'product'; id: string } | { type: 'shop'; handle: string };
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useSocialEnabled();
  if (!enabled) return null;
  const label = t(target.type === 'product' ? 'social.reportProduct' : 'social.reportShop');
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() =>
          openSignedIn(
            target.type === 'product'
              ? `/report?productId=${target.id}`
              : `/report?handle=${encodeURIComponent(target.handle)}`,
            'report',
          )
        }
        style={{
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[2],
        }}
      >
        <Flag size={18} strokeWidth={1.75} color={theme.colors.inkMuted} />
        <Text variant="label" color="inkMuted">
          {label}
        </Text>
      </Pressable>
    </View>
  );
}
