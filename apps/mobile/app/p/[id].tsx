import { formatPaise, type PublicProduct } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Bike,
  ChevronRight,
  Clock,
  type LucideIcon,
  MapPin,
  Palette,
  Shapes,
  Store,
  X,
} from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomBar } from '../../src/components/BottomBar';
import { MakerAvatar } from '../../src/components/MakerAvatar';
import { PhotoPage } from '../../src/components/PhotoPage';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { SwingTag } from '../../src/components/SwingTag';
import { toast } from '../../src/components/Toast';
import {
  BackIcon,
  Band,
  IconButton,
  Press,
  RatingPill,
  SectionTitle,
  Skeleton,
} from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { usePublicProduct, useShopProducts } from '../../src/features/catalog/api';
import { useServerFlag } from '../../src/features/flags/api';
import { useFeed } from '../../src/features/discovery/api';
import { ProductTile, type TileProduct } from '../../src/features/discovery/ProductTile';
import { rememberViewed } from '../../src/features/discovery/recentlyViewed';
import { useBuyerLocation } from '../../src/features/discovery/useBuyerLocation';
import { Rail } from '../../src/features/discovery/visuals';
import {
  otherSellerOf,
  useCart,
  useCheckoutEnabled,
  useSetCartItem,
} from '../../src/features/orders/api';
import { BagButton, QuantityStepper } from '../../src/features/orders/parts';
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

const photoHeightFor = (width: number) => Math.min(Math.round(width * 1.08), 520);

/**
 * Product page: the photos first, then name, price and choices, the maker, the real details,
 * reviews and more to look at. It states only what the maker entered or buyers wrote.
 * No "money held" copy until Protected Pay is confirmed with Razorpay and a lawyer.
 */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const enabled = useFeatureFlag('catalog');
  const query = usePublicProduct(id);
  const pull = useRefreshByUser(query.refetch);
  const gone = query.error instanceof ApiRequestError && query.error.status === 404;
  useEffect(() => {
    const link = consumeLink(`/p/${id}`);
    if (link) track('share_link_opened', { target_type: 'product', signed_in: !link.afterSignIn });
  }, [id]);

  if (enabled && !gone && query.isSuccess) {
    return <ProductDetails key={id} product={query.data} pull={pull} />;
  }
  if (enabled && query.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <Skeleton height={photoHeightFor(width)} radius={0} />
        <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
          <Skeleton height={28} width="75%" />
          <Skeleton height={18} width="40%" />
          <Skeleton height={26} width="30%" />
          <Skeleton height={96} />
        </View>
        <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 4, left: 8 }}>
          <BackIcon overlay />
        </SafeAreaView>
      </View>
    );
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
        <BackIcon />
        <BagButton />
      </View>
      <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
        <OfflineBanner />
        {!enabled || gone ? (
          <EmptyState
            title={t('catalog.page.notAvailable')}
            body={t('catalog.page.notAvailableBody')}
            action={
              <Button label={t('v.product.browse')} onPress={() => router.navigate('/discover')} />
            }
          />
        ) : (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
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
  const { width, fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.4;
  const language = useSession((s) => s.language);
  const checkout = useCheckoutEnabled();
  const cart = useCart();
  const setItem = useSetCartItem();
  const [variantId, setVariantId] = useState(product.variants[0]!.id);
  const [qty, setQty] = useState(1);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0]!;
  const maker = product.maker;
  const title = language === 'ta' ? product.titleTa || product.title : product.title;
  const description =
    language === 'ta'
      ? (product.descriptionTa ?? product.description)
      : (product.description ?? product.descriptionTa);
  const reviews = useProductReviews(product.id);
  const rating = reviews.data?.summary;
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    track('product_viewed', { product_id: product.id, shop_handle: maker.handle });
    void rememberViewed(product.id);
  }, [product.id, maker.handle]);

  const soldOut = !product.madeToOrder && variant.stock <= 0;
  const canBuy = checkout && maker.acceptingOrders && !soldOut;
  // Made after asking, so it works even when the ready pieces are sold out.
  const customProducts = useServerFlag('custom_products');
  const canCustomise = checkout && customProducts && maker.acceptingOrders && !!product.customise;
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

  const category = product.category;
  const facts: { icon: LucideIcon; label: string; value: string; to?: string }[] = [
    ...(product.madeToOrder && product.leadTimeDays
      ? [
          {
            icon: Clock,
            label: t('v.product.fact.time'),
            value: t('v.product.readyIn', { count: product.leadTimeDays }),
          },
        ]
      : []),
    {
      icon: product.fulfilmentModes.includes('local_delivery') ? Bike : Store,
      label: t('catalog.page.howToGet'),
      value: product.fulfilmentModes.map((m) => t(`v.product.mode.${m}`)).join('\n'),
    },
    { icon: MapPin, label: t('v.product.fact.madeIn'), value: maker.areaName ?? maker.city },
    ...(category
      ? [
          {
            icon: Shapes,
            label: t('catalog.details.category'),
            value: language === 'ta' ? category.nameTa : category.nameEn,
            to: `/category/${category.slug}`,
          },
        ]
      : []),
  ];

  return (
    <PhotoPage
      title={title}
      pull={pull}
      photoHeight={photoHeightFor(width)}
      photo={<Gallery product={product} title={title} width={width} />}
      actions={
        <>
          <ShareButton
            overlay
            subject={{
              type: 'product',
              id: product.id,
              title,
              makerName: maker.businessName,
            }}
          />
          <BagButton overlay />
        </>
      }
      footer={
        <BottomBar row={!largeText}>
          {canBuy ? (
            <>
              <Button
                style={largeText ? undefined : { flex: 1 }}
                variant="secondary"
                label={t('v.product.addToBag')}
                loading={setItem.isPending}
                onPress={() => add('stay')}
              />
              <Button
                style={largeText ? undefined : { flex: 1 }}
                label={t('v.product.buyNow')}
                disabled={setItem.isPending}
                onPress={() => add('bag')}
              />
            </>
          ) : (
            <Button
              style={largeText ? undefined : { flex: 1 }}
              label={soldOut ? t('catalog.soldOut') : t('v.product.unavailable')}
              disabled
              onPress={() => undefined}
            />
          )}
        </BottomBar>
      }
    >
      <Band style={{ paddingHorizontal: theme.space[4], gap: theme.space[4] }}>
        <OfflineBanner />
        <View style={{ gap: theme.space[1] }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <Text variant="display" accessibilityRole="header" style={{ flex: 1 }}>
              {title}
            </Text>
            <View style={{ marginRight: -12, marginTop: -6 }}>
              <SaveButton productId={product.id} title={title} source="product" />
            </View>
          </View>
          {rating && rating.average !== null ? (
            <RatingPill rating={rating.average} count={rating.count} overlay={false} />
          ) : null}
        </View>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <Text variant="display">{formatPaise(variant.pricePaise)}</Text>
            <Text variant="caption" color="inkMuted">
              {t('catalog.details.inclGst')}
            </Text>
          </View>
          <Text variant="label" color={soldOut ? 'critical' : 'sage'}>
            {availability}
          </Text>
        </View>

        {product.variants.length > 1 ? (
          <View style={{ gap: theme.space[2] }}>
            <Text variant="heading">{t('catalog.page.chooseOption')}</Text>
            <View
              style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
              accessibilityRole="radiogroup"
            >
              {product.variants.map((v) => (
                <Option
                  key={v.id}
                  label={optionLabel(v)}
                  detail={formatPaise(v.pricePaise)}
                  soldOut={!product.madeToOrder && v.stock <= 0}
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

        {canBuy ? (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: theme.space[3],
            }}
          >
            <View>
              <Text variant="heading">{t('v.product.quantity')}</Text>
              {inBag > 0 ? (
                <Text variant="caption" color="inkMuted">
                  {t('v.product.inBag', { count: inBag })}
                </Text>
              ) : null}
            </View>
            <QuantityStepper label={title} value={qty} min={1} max={maxQty} onChange={setQty} />
          </View>
        ) : null}

        {!maker.acceptingOrders ? (
          <Notice>
            <Text>{t('catalog.page.notAccepting')}</Text>
          </Notice>
        ) : null}

        {canCustomise ? (
          <Notice>
            <Text>{t('customise.ctaBody')}</Text>
            <Button
              variant="secondary"
              label={t('customise.cta')}
              icon={<Palette size={20} color={theme.colors.brand} />}
              onPress={() => router.push(`/customise/${product.id}` as never)}
            />
          </Notice>
        ) : null}
      </Band>

      <Band tone="plain" style={{ paddingHorizontal: theme.space[4] }}>
        <Press
          accessibilityRole="link"
          accessibilityLabel={`${t('catalog.page.maker', { name: maker.businessName })}. ${t('v.product.visitStore')}`}
          onPress={() => router.push(`/s/${maker.handle}`)}
          haptic={false}
        >
          <SwingTag>
            <MakerAvatar name={maker.businessName} size={52} />
            <View style={{ flex: 1 }}>
              <Text variant="caption" weight={600} color="inkMuted">
                {t('v.product.madeBy')}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="heading" numberOfLines={2} style={{ flexShrink: 1 }}>
                  {maker.businessName}
                </Text>
                {maker.verified ? <VerifiedIcon size={16} color={theme.colors.midnight} /> : null}
              </View>
              <Text variant="caption" color="inkMuted" numberOfLines={1}>
                {[maker.areaName, maker.city].filter(Boolean).join(', ')}
              </Text>
            </View>
            <ChevronRight size={22} color={theme.colors.ink} />
          </SwingTag>
        </Press>
        <AskSellerButton shopHandle={maker.handle} context={{ type: 'product', id: product.id }} />
      </Band>

      <Band style={{ paddingHorizontal: theme.space[4], gap: theme.space[4] }}>
        <SectionTitle title={t('catalog.page.about')} />
        {description ? <Description text={description} /> : null}
        <View>
          {facts.map((f, i) => (
            <Fact key={f.label} first={i === 0} {...f} />
          ))}
        </View>
      </Band>

      <Band tone="plain" style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle title={t('v.trust.review.section')} />
        <ReviewList page={reviews.data} limit={3} />
      </Band>

      <More product={product} />

      <View style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[4] }}>
        <ReportLink target={{ type: 'product', id: product.id }} />
      </View>
    </PhotoPage>
  );
}

function Notice({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        gap: theme.space[3],
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.coralSoft,
      }}
    >
      {children}
    </View>
  );
}

/** One size, flavour or weight, with its own price. */
function Option({
  label,
  detail,
  soldOut,
  selected,
  onPress,
}: {
  label: string;
  detail: string;
  soldOut: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={[label, detail, soldOut ? t('catalog.soldOut') : null]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={{
        minWidth: 92,
        minHeight: 56,
        justifyContent: 'center',
        paddingHorizontal: theme.space[3],
        paddingVertical: theme.space[2],
        borderRadius: theme.radius.md,
        borderWidth: 2,
        borderColor: selected ? theme.colors.brand : theme.colors.line,
        backgroundColor: selected ? theme.colors.blush : theme.colors.surfaceRaised,
      }}
    >
      <Text variant="label">{label}</Text>
      <Text variant="caption" color="inkMuted">
        {soldOut ? t('catalog.soldOut') : detail}
      </Text>
    </Pressable>
  );
}

/** The maker's own words: the first lines, and all of it on request. */
function Description({ text }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split('\n').length > 5;
  return (
    <View>
      <Text numberOfLines={long && !open ? 5 : undefined}>{text}</Text>
      {long ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={{ minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' }}
        >
          <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
            {t(open ? 'v.product.less' : 'v.product.more')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
  to,
  first,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  to?: string;
  first: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessible
      accessibilityRole={to ? 'link' : undefined}
      accessibilityLabel={`${label}, ${value}`}
      disabled={!to}
      onPress={() => to && router.push(to as never)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        minHeight: 56,
        paddingVertical: theme.space[2],
        borderTopWidth: first ? 0 : 1,
        borderTopColor: theme.colors.line,
      }}
    >
      <Icon size={22} strokeWidth={1.7} color={theme.colors.brand} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="inkMuted">
          {label}
        </Text>
        <Text weight={600}>{value}</Text>
      </View>
      {to ? <ChevronRight size={20} color={theme.colors.inkMuted} /> : null}
    </Pressable>
  );
}

/** More from this shop, then the same kind of thing from other makers nearby. */
function More({ product }: { product: PublicProduct }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { maker } = product;
  const shop = useShopProducts(maker.handle, true);
  const location = useBuyerLocation();
  const feed = useFeed(location.point, product.category?.slug ?? null);
  const own: TileProduct[] = (shop.data?.pages[0]?.items ?? [])
    .filter((p) => p.id !== product.id)
    .slice(0, 8);
  const similar = product.category
    ? (feed.data?.pages[0]?.items ?? []).filter((p) => p.maker.handle !== maker.handle).slice(0, 8)
    : [];
  const rail = (title: string, items: TileProduct[], onAll: () => void) =>
    items.length === 0 ? null : (
      <Band>
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <SectionTitle title={title} action={t('v.seeAll')} onAction={onAll} />
        </View>
        <Rail>
          {items.map((p, i) => (
            <ProductTile key={p.id} width={148} position={i} source="product" item={p} />
          ))}
        </Rail>
      </Band>
    );
  return (
    <>
      {rail(t('v.product.moreFrom', { name: maker.businessName }), own, () =>
        router.push(`/s/${maker.handle}`),
      )}
      {rail(t('v.product.similar'), similar, () =>
        router.push(`/category/${product.category!.slug}` as never),
      )}
    </>
  );
}

/** Swipeable photos with a counter and small photos to jump to; a tap opens pinch-to-zoom. */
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
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  const height = photoHeightFor(width);
  const count = product.photos.length;
  if (count === 0) {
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
    <View style={{ backgroundColor: theme.colors.surfaceRaised }}>
      <View>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onScroll}
        >
          {product.photos.map((photo, i) => (
            <Pressable
              key={photo.id}
              accessibilityRole="imagebutton"
              accessibilityLabel={`${title}, ${t('catalog.photos.photo', { n: i + 1, count })}. ${t('v.product.zoom')}`}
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
        {count > 1 ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: theme.space[4],
              bottom: theme.space[4],
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: theme.colors.scrim,
            }}
          >
            <Text variant="caption" weight={600} color="onPhoto" maxFontSizeMultiplier={1.4}>
              {index + 1} / {count}
            </Text>
          </View>
        ) : null}
      </View>
      {count > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: theme.space[2],
            paddingHorizontal: theme.space[4],
            paddingTop: theme.space[3],
          }}
          // The big photos already read out one by one.
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {product.photos.map((photo, i) => (
            <Pressable
              key={photo.id}
              onPress={() => {
                setIndex(i);
                pager.current?.scrollTo({ x: i * width, animated: true });
              }}
              style={{
                width: 58,
                padding: 2,
                borderRadius: 10,
                borderWidth: 2,
                borderColor: i === index ? theme.colors.brand : 'transparent',
              }}
            >
              <XImage image={photo} aspectRatio={1} borderRadius={6} accessibilityLabel="" />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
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
  const theme = useTheme();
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
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.photoBlack }}>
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
          <IconButton
            overlay
            label={t('v.close')}
            icon={<X size={22} strokeWidth={2} color={theme.colors.ink} />}
            onPress={onClose}
          />
        </View>
        <Text
          variant="caption"
          color="onPhoto"
          style={{
            position: 'absolute',
            bottom: insets.bottom + 16,
            width,
            textAlign: 'center',
          }}
        >
          {t('v.product.zoomHint')}
        </Text>
      </GestureHandlerRootView>
    </Modal>
  );
}
