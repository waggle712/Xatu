import { formatPaise, type PublicProduct } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Bike,
  ChevronRight,
  type LucideIcon,
  MapPin,
  Palette,
  Shapes,
  Store,
} from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from '../../src/components/BottomBar';
import { MakerAvatar } from '../../src/components/MakerAvatar';
import { PhotoPage } from '../../src/components/PhotoPage';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { SwingTag } from '../../src/components/SwingTag';
import { toast } from '../../src/components/Toast';
import {
  BackIcon,
  Band,
  Press,
  RatingPill,
  SectionTitle,
  Skeleton,
} from '../../src/components/varor';
import { openSignedIn } from '../../src/features/auth/afterSignIn';
import { usePublicProduct, useShopProducts } from '../../src/features/catalog/api';
import { Gallery, photoHeightFor } from '../../src/features/catalog/Gallery';
import { VariantPicker } from '../../src/features/catalog/VariantPicker';
import { useFeed } from '../../src/features/discovery/api';
import { ProductTile, type TileProduct } from '../../src/features/discovery/ProductTile';
import { rememberViewed } from '../../src/features/discovery/recentlyViewed';
import { useBuyerLocation } from '../../src/features/discovery/useBuyerLocation';
import { Rail } from '../../src/features/discovery/visuals';
import { BagButton, QuantityStepper } from '../../src/features/orders/parts';
import { useBuy } from '../../src/features/orders/useBuy';
import { useReelsOf } from '../../src/features/reels/api';
import { ReelRail } from '../../src/features/reels/ReelRail';
import { AskSellerButton, useCanAsk } from '../../src/features/shopchat/AskSellerButton';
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
  const buy = useBuy(product);
  const { variant, qty, setQty, maxQty, inBag, soldOut, canBuy, canCustomise, availability } = buy;
  const maker = product.maker;
  const canAsk = useCanAsk(maker.handle);
  const title = language === 'ta' ? product.titleTa || product.title : product.title;
  const description =
    language === 'ta'
      ? (product.descriptionTa ?? product.description)
      : (product.description ?? product.descriptionTa);
  const reviews = useProductReviews(product.id);
  const rating = reviews.data?.summary;
  const reels = useReelsOf({ productId: product.id });
  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    track('product_viewed', { product_id: product.id, shop_handle: maker.handle });
    void rememberViewed(product.id);
  }, [product.id, maker.handle]);

  const addToBag = () =>
    buy.add(() =>
      toast(t('bag.added'), {
        action: { label: t('bag.view'), onPress: () => router.push('/bag') },
      }),
    );

  const category = product.category;
  const facts: { icon: LucideIcon; label: string; value: string; to?: string }[] = [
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
      photo={<Gallery product={product} title={title} width={width} buy={buy} />}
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
        // Without ordering there is nothing to buy: asking the maker is the page's one action.
        buy.ordering ? (
          <BottomBar>
            {canBuy ? <BarPrice inline paise={variant.pricePaise} /> : null}
            <View style={{ flexDirection: largeText ? 'column' : 'row', gap: theme.space[3] }}>
              {canBuy ? (
                <>
                  <Button
                    style={largeText ? undefined : { flex: 1 }}
                    variant="secondary"
                    label={t('v.product.addToBag')}
                    loading={buy.adding}
                    onPress={addToBag}
                  />
                  <Button
                    style={largeText ? undefined : { flex: 1 }}
                    label={t('v.product.buyNow')}
                    disabled={buy.adding}
                    onPress={() => buy.add(() => router.push('/bag'))}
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
            </View>
          </BottomBar>
        ) : canAsk ? (
          <BottomBar row={!largeText}>
            <BarPrice paise={variant.pricePaise} />
            <AskSellerButton
              primary
              style={largeText ? undefined : { flex: 1 }}
              shopHandle={maker.handle}
              context={{ type: 'product', id: product.id }}
            />
          </BottomBar>
        ) : undefined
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

        <VariantPicker product={product} buy={buy} />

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

        {buy.ordering && !maker.acceptingOrders ? (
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
              onPress={() => openSignedIn(`/customise/${product.id}`, 'custom')}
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
        {buy.ordering ? (
          <AskSellerButton
            shopHandle={maker.handle}
            context={{ type: 'product', id: product.id }}
          />
        ) : null}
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

      <ReelRail title={t('reels.seenIn')} reels={reels.data ?? []} about={product.id} />

      <More product={product} />

      <View style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[4] }}>
        <ReportLink target={{ type: 'product', id: product.id }} />
      </View>
    </PhotoPage>
  );
}

/** The price of the chosen option, in sight beside the button however far the page is read. */
function BarPrice({
  paise,
  inline = false,
}: {
  paise: number;
  /** One line above two buttons, instead of a small block beside one. */
  inline?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessible
      style={
        inline
          ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }
          : { flexShrink: 0 }
      }
    >
      <Text variant="title" maxFontSizeMultiplier={1.6}>
        {formatPaise(paise)}
      </Text>
      <Text variant="caption" color="inkMuted" maxFontSizeMultiplier={1.6}>
        {t('catalog.details.inclGst')}
      </Text>
    </View>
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
