import { formatPaise, type PublicProduct } from '@xatu/shared';
import { Button, Chip, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  Bike,
  ChevronDown,
  ChevronUp,
  Hand,
  Leaf,
  MapPin,
  Minus,
  Palette,
  Plus,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trophy,
  X,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { HexAvatar } from '../../src/components/HexAvatar';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { toast } from '../../src/components/Toast';
import { Card, IconButton, RatingPill, Rise, Skeleton, Tag } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { makerExtras, productExtras } from '../../src/demo/extras';
import { demoImage } from '../../src/demo/fixtures';
import { usePublicProduct, useShopProducts } from '../../src/features/catalog/api';
import { useServerFlag } from '../../src/features/flags/api';
import { distanceText } from '../../src/features/discovery/FeedParts';
import { ProductTile } from '../../src/features/discovery/ProductTile';
import {
  otherSellerOf,
  useCart,
  useCheckoutEnabled,
  useSetCartItem,
} from '../../src/features/orders/api';
import { BagButton } from '../../src/features/orders/parts';
import { useIsSaved, useToggleSave } from '../../src/features/social/api';
import { AskSellerButton } from '../../src/features/shopchat/AskSellerButton';
import { ReportLink, SaveButton, ShareButton } from '../../src/features/social/SocialButtons';
import { track, useFeatureFlag } from '../../src/lib/analytics';
import { ApiRequestError } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { consumeLink } from '../../src/lib/pendingLink';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { useSession } from '../../src/store/session';
import { useProductReviews } from '../../src/features/trust/api';
import { ReviewList } from '../../src/features/trust/parts';

/**
 * Product page: photo gallery (tap to zoom), price, maker, options, quantity, Add to bag and
 * Buy now. Ratings show only where reviews exist (demo data for now; real reviews in prompt 19).
 * No "money held" copy until Protected Pay is confirmed with Razorpay and a lawyer.
 */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useFeatureFlag('catalog');
  const query = usePublicProduct(id);
  const pull = useRefreshByUser(query.refetch);
  const gone = query.error instanceof ApiRequestError && query.error.status === 404;
  useEffect(() => {
    const link = consumeLink(`/p/${id}`);
    if (link) track('share_link_opened', { target_type: 'product', signed_in: !link.afterSignIn });
  }, [id]);

  if (enabled && !gone && query.isSuccess) {
    return <ProductDetails product={query.data} pull={pull} />;
  }
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View
        style={{
          paddingHorizontal: theme.space[2],
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <IconButton
          label={t('a11y.back')}
          icon={<ArrowLeft size={24} color={theme.colors.ink} />}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        />
        <BagButton />
      </View>
      <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
        <OfflineBanner />
        {!enabled || gone ? (
          <EmptyState
            title={t('catalog.page.notAvailable')}
            body={t('catalog.page.notAvailableBody')}
          />
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <Skeleton height={300} radius={24} />
            <Skeleton height={28} width="70%" />
            <Skeleton height={18} width="90%" />
            <Skeleton height={80} radius={20} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function ProductDetails({
  product,
  pull,
}: {
  product: PublicProduct;
  pull: ReturnType<typeof useRefreshByUser>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.4;
  const language = useSession((s) => s.language);
  const checkout = useCheckoutEnabled();
  const cart = useCart();
  const setItem = useSetCartItem();
  const saved = useIsSaved(product.id);
  const toggleSave = useToggleSave(product.id);
  const [variantId, setVariantId] = useState(product.variants[0]!.id);
  const [qty, setQty] = useState(1);
  const [more, setMore] = useState(false);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0]!;
  const title = language === 'ta' ? product.titleTa || product.title : product.title;
  const description =
    language === 'ta'
      ? (product.descriptionTa ?? product.description)
      : (product.description ?? product.descriptionTa);
  const extras = productExtras(product.id);
  const reviews = useProductReviews(product.id);
  const rating = reviews.data?.summary;
  const maker = makerExtras(product.maker.handle);
  const shopProducts = useShopProducts(product.maker.handle, true);
  const others = (shopProducts.data?.pages.flatMap((p) => p.items) ?? [])
    .filter((p) => p.id !== product.id)
    .slice(0, 6);
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    track('product_viewed', { product_id: product.id, shop_handle: product.maker.handle });
  }, [product.id, product.maker.handle]);

  const soldOut = !product.madeToOrder && variant.stock <= 0;
  const canBuy = checkout && product.maker.acceptingOrders && !soldOut;
  // Made after asking, so it works even when the ready pieces are sold out.
  const customProducts = useServerFlag('custom_products');
  const canCustomise =
    checkout && customProducts && product.maker.acceptingOrders && !!product.customise;
  const maxQty = product.madeToOrder ? 10 : Math.max(1, Math.min(10, variant.stock));
  const inBag = cart.data?.lines.find((l) => l.variantId === variant.id)?.quantity ?? 0;
  const availability =
    product.madeToOrder && product.leadTimeDays
      ? t('catalog.madeToOrderDays', { count: product.leadTimeDays })
      : variant.stock > 0
        ? t('catalog.inStock', { count: variant.stock })
        : t('catalog.soldOut');
  const optionLabel = (v: (typeof product.variants)[number]) =>
    (language === 'ta' ? v.labelTa || v.label : v.label || v.labelTa) ?? '';

  const add = (then: 'stay' | 'bag', replaceCart = false) =>
    setItem.mutate(
      { variantId: variant.id, quantity: Math.min(inBag + qty, 99), replaceCart },
      {
        onSuccess: () => {
          track('cart_item_added', { product_id: product.id, quantity: qty });
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined,
          );
          if (then === 'bag') router.push('/bag');
          else
            toast(t('bag.added'), {
              action: { label: t('bag.view'), onPress: () => router.push('/bag') },
            });
        },
        onError: (err) => {
          const other = otherSellerOf(err);
          if (other) {
            Alert.alert(
              t('bag.otherMakerTitle'),
              t('bag.otherMakerBody', { name: other.businessName }),
              [
                { text: t('bag.keepBag'), style: 'cancel' },
                { text: t('bag.startNew'), style: 'destructive', onPress: () => add(then, true) },
              ],
            );
          } else {
            Alert.alert(t('bag.addFailed'), errorMessage(err, t));
          }
        },
      },
    );

  const features = [
    { icon: Hand, label: t('v.product.handmade') },
    { icon: ShieldCheck, label: t('v.product.checked') },
    ...(extras?.badges.includes('no_preservatives')
      ? [{ icon: Leaf, label: t('v.product.noPreservatives') }]
      : []),
    ...(product.fulfilmentModes.includes('local_delivery')
      ? [{ icon: Bike, label: t('v.product.delivery') }]
      : [{ icon: Store, label: t('v.product.pickup') }]),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <View>
          <Gallery product={product} title={title} width={width} />
          <View
            style={{
              position: 'absolute',
              top: insets.top + 4,
              left: theme.space[3],
              right: theme.space[3],
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[2],
            }}
          >
            <IconButton
              overlay
              label={t('a11y.back')}
              icon={<ArrowLeft size={22} color={theme.colors.ink} />}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
            />
            <View style={{ flex: 1 }} />
            <View style={{ borderRadius: 24, backgroundColor: theme.colors.surfaceRaised }}>
              <ShareButton
                subject={{
                  type: 'product',
                  id: product.id,
                  title,
                  makerName: product.maker.businessName,
                }}
              />
            </View>
            <View style={{ borderRadius: 24, backgroundColor: theme.colors.surfaceRaised }}>
              <SaveButton productId={product.id} title={title} source="product" />
            </View>
          </View>
          {(rating && rating.average !== null) || extras?.bestseller ? (
            <View
              style={{
                position: 'absolute',
                bottom: theme.space[4],
                left: theme.space[4],
                flexDirection: 'row',
                gap: theme.space[2],
              }}
              pointerEvents="none"
            >
              {rating && rating.average !== null ? (
                <RatingPill rating={rating.average} count={rating.count} />
              ) : null}
              {extras?.bestseller ? (
                <Tag
                  tone="brand"
                  label={t('v.product.topRated')}
                  icon={<Trophy size={12} color={theme.colors.onMarigold} />}
                />
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
          <OfflineBanner />
          <Rise style={{ gap: theme.space[2] }}>
            <Text variant="display" accessibilityRole="header">
              {title}
            </Text>
            {description ? (
              <Text color="inkMuted" numberOfLines={more ? undefined : 2}>
                {description}
              </Text>
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'baseline',
                flexWrap: 'wrap',
                gap: theme.space[2],
                marginTop: theme.space[1],
              }}
            >
              <Text variant="display" style={{ fontSize: 30 }}>
                {formatPaise(variant.pricePaise)}
              </Text>
              <Text variant="caption" color={soldOut ? 'critical' : 'inkMuted'}>
                {t('catalog.details.inclGst')} · {availability}
              </Text>
            </View>
          </Rise>

          {product.variants.length > 1 ? (
            <View style={{ gap: theme.space[2] }}>
              <Text variant="label" color="inkMuted">
                {t('catalog.page.chooseOption')}
              </Text>
              <View
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
                accessibilityRole="radiogroup"
              >
                {product.variants.map((v) => (
                  <Chip
                    key={v.id}
                    label={`${optionLabel(v)} · ${formatPaise(v.pricePaise)}`}
                    selected={v.id === variant.id}
                    onPress={() => {
                      setVariantId(v.id);
                      setQty(1);
                    }}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {/* Maker */}
          <Card
            style={{
              flexDirection: 'row',
              flexWrap: largeText ? 'wrap' : 'nowrap',
              alignItems: 'center',
              gap: theme.space[3],
            }}
          >
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                overflow: 'hidden',
                backgroundColor: theme.colors.surfaceWarm,
              }}
            >
              {maker?.portrait || maker?.logo ? (
                <XImage
                  image={demoImage((maker.portrait ?? maker.logo)!)}
                  aspectRatio={1}
                  accessibilityLabel=""
                />
              ) : (
                <HexAvatar name={product.maker.businessName} size={56} />
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {t('v.by', { name: product.maker.businessName })}
                </Text>
                {product.maker.verified ? (
                  <VerifiedIcon size={16} color={theme.colors.sage} />
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <MapPin size={13} color={theme.colors.inkMuted} />
                <Text variant="caption" color="inkMuted" numberOfLines={1}>
                  {[
                    product.maker.areaName ?? product.maker.city,
                    maker ? distanceText(maker.distanceKm, t) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>
            <Button
              size="small"
              variant="secondary"
              label={t('v.product.visitStore')}
              style={largeText ? { flexBasis: '100%' } : undefined}
              onPress={() => router.push(`/s/${product.maker.handle}`)}
            />
          </Card>

          <View
            style={{
              flexDirection: 'row',
              borderRadius: theme.radius.lg,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: theme.colors.surfaceRaised,
            }}
          >
            {features.map((f, i) => (
              <View
                key={f.label}
                accessible
                accessibilityLabel={f.label}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: theme.space[3],
                  paddingHorizontal: 4,
                  borderLeftWidth: i === 0 ? 0 : 1,
                  borderLeftColor: theme.colors.line,
                }}
              >
                <f.icon size={22} strokeWidth={1.6} color={theme.colors.brand} />
                <Text
                  variant="caption"
                  maxFontSizeMultiplier={1.3}
                  style={{ textAlign: 'center', lineHeight: 15 }}
                >
                  {f.label}
                </Text>
              </View>
            ))}
          </View>

          {!product.maker.acceptingOrders ? (
            <Card tone="coral">
              <Text>{t('catalog.page.notAccepting')}</Text>
            </Card>
          ) : null}

          {canCustomise ? (
            <Card tone="sage" style={{ gap: theme.space[3] }}>
              <Text>{t('customise.ctaBody')}</Text>
              <Button
                variant="secondary"
                label={t('customise.cta')}
                icon={<Palette size={20} color={theme.colors.brand} />}
                onPress={() => router.push(`/customise/${product.id}` as never)}
              />
            </Card>
          ) : null}

          {canBuy ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
              <Text variant="label">{t('v.product.quantity')}</Text>
              <View
                accessibilityLabel={t('bag.quantityOf', { title, count: qty })}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  backgroundColor: theme.colors.surfaceRaised,
                }}
              >
                <IconButton
                  label={t('bag.less')}
                  icon={<Minus size={18} color={theme.colors.ink} />}
                  onPress={() => setQty(Math.max(1, qty - 1))}
                />
                <Text variant="heading" style={{ minWidth: 24, textAlign: 'center' }}>
                  {String(qty)}
                </Text>
                <IconButton
                  label={t('bag.more')}
                  icon={<Plus size={18} color={theme.colors.ink} />}
                  onPress={() => setQty(Math.min(maxQty, qty + 1))}
                />
              </View>
              <Button
                style={{ flex: 1 }}
                label={t('v.product.addToBag')}
                icon={<ShoppingCart size={20} color={theme.colors.onMarigold} />}
                loading={setItem.isPending}
                onPress={() => add('stay')}
              />
            </View>
          ) : null}
          {inBag > 0 ? (
            <Text variant="caption" color="brand">
              {t('v.product.inBag', { count: inBag })}
            </Text>
          ) : null}

          {description ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: more }}
              onPress={() => setMore(!more)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 48,
                borderTopWidth: 1,
                borderTopColor: theme.colors.line,
              }}
            >
              <Text variant="title" style={{ flex: 1 }}>
                {t('v.product.highlights')}
              </Text>
              {more ? (
                <ChevronUp size={22} color={theme.colors.ink} />
              ) : (
                <ChevronDown size={22} color={theme.colors.ink} />
              )}
            </Pressable>
          ) : null}
          {more ? (
            <View style={{ gap: theme.space[2] }}>
              <Text>{description}</Text>
              <Text variant="caption" color="inkMuted">
                {t('catalog.page.handmadeIn', { city: product.maker.city })} ·{' '}
                {product.fulfilmentModes.map((m) => t(`catalog.details.modes.${m}`)).join(', ')}
              </Text>
            </View>
          ) : null}

          <View style={{ gap: theme.space[3] }}>
            <Text variant="title">{t('v.trust.review.section')}</Text>
            <ReviewList page={reviews.data} limit={3} />
          </View>

          {others.length > 0 ? (
            <View style={{ gap: theme.space[3] }}>
              <Text variant="title">
                {t('v.product.moreFrom', { name: product.maker.businessName })}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: theme.space[3] }}
              >
                {others.map((p, i) => (
                  <ProductTile
                    key={p.id}
                    width={160}
                    position={i}
                    source="product"
                    item={{
                      ...p,
                      maker: {
                        handle: product.maker.handle,
                        businessName: product.maker.businessName,
                        verified: product.maker.verified,
                      },
                    }}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}
          <AskSellerButton
            shopHandle={product.maker.handle}
            context={{ type: 'product', id: product.id }}
          />
          <ReportLink target={{ type: 'product', id: product.id }} />
        </View>
      </ScrollView>

      {/* Sticky actions */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          flexDirection: 'row',
          gap: theme.space[3],
          paddingHorizontal: theme.space[4],
          paddingTop: theme.space[3],
          paddingBottom: insets.bottom + theme.space[3],
          backgroundColor: theme.colors.surfaceRaised,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line,
        }}
      >
        {/* Large text: one full-width button; the heart on the photo still saves. */}
        {largeText ? null : (
          <Button
            style={{ flex: 1 }}
            variant="secondary"
            label={saved ? t('v.product.inWishlist') : t('v.product.addWishlist')}
            loading={toggleSave.isPending}
            onPress={() => toggleSave.mutate({ on: !saved })}
          />
        )}
        {canBuy ? (
          <Button
            style={{ flex: 1 }}
            label={t('v.product.buyNow')}
            icon={<ShoppingBag size={20} color={theme.colors.onMarigold} />}
            disabled={setItem.isPending}
            onPress={() => add('bag')}
          />
        ) : (
          <Button
            style={{ flex: 1 }}
            label={soldOut ? t('catalog.soldOut') : t('v.product.unavailable')}
            disabled
            onPress={() => undefined}
          />
        )}
      </View>
    </View>
  );
}

/** Swipeable photos with a 1/n counter and dots; tap opens a pinch-to-zoom view. */
function Gallery({
  product,
  title,
  width,
}: {
  product: PublicProduct;
  title: string;
  width: number;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  const height = Math.min(width * 0.95, 440);
  if (product.photos.length === 0) {
    return (
      <XImage
        image={null}
        aspectRatio={width / height}
        accessibilityLabel={title}
        borderRadius={0}
      />
    );
  }
  return (
    <View style={{ borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
      >
        {product.photos.map((photo, i) => (
          <Pressable
            key={photo.id}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${title}, ${t('catalog.photos.photo', { n: i + 1, count: product.photos.length })}. ${t('v.product.zoom')}`}
            onPress={() => setZoom(i)}
            style={{ width, height }}
          >
            <XImage
              image={photo}
              aspectRatio={width / height}
              borderRadius={0}
              accessibilityLabel=""
            />
          </Pressable>
        ))}
      </ScrollView>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: theme.space[4],
          bottom: theme.space[4],
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderRadius: 999,
          backgroundColor: 'rgba(15,26,19,0.55)',
        }}
      >
        <Text variant="caption" style={{ color: '#fff' }}>
          {index + 1} / {product.photos.length}
        </Text>
      </View>
      <ZoomModal
        photo={zoom !== null ? product.photos[zoom]! : null}
        title={title}
        onClose={() => setZoom(null)}
      />
    </View>
  );
}

function ZoomModal({
  photo,
  title,
  onClose,
}: {
  photo: PublicProduct['photos'][number] | null;
  title: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(1, Math.min(4, saved.value * e.scale));
    })
    .onEnd(() => {
      saved.value = scale.value;
    });
  const pan = Gesture.Pan()
    .averageTouches(true)
    .onUpdate((e) => {
      if (scale.value > 1) {
        tx.value = e.translationX;
        ty.value = e.translationY;
      }
    })
    .onEnd(() => {
      tx.value = withSpring(0);
      ty.value = withSpring(0);
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const next = scale.value > 1 ? 1 : 2.5;
      scale.value = withSpring(next);
      saved.value = next;
    });
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
  if (!photo) return null;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#0B120D' }}>
        <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
          <Animated.View style={[StyleSheet.absoluteFill, { justifyContent: 'center' }, style]}>
            <XImage
              image={photo}
              aspectRatio={photo.width / photo.height}
              borderRadius={0}
              accessibilityLabel={title}
            />
          </Animated.View>
        </GestureDetector>
        <View style={{ position: 'absolute', top: insets.top + 8, right: 12 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('v.close')}
            onPress={onClose}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(255,255,255,0.16)',
            }}
          >
            <X size={24} color="#fff" />
          </Pressable>
        </View>
        <Text
          variant="caption"
          style={{
            position: 'absolute',
            bottom: insets.bottom + 16,
            width,
            textAlign: 'center',
            color: '#ddd',
          }}
        >
          {t('v.product.zoomHint')}
        </Text>
      </GestureHandlerRootView>
    </Modal>
  );
}
