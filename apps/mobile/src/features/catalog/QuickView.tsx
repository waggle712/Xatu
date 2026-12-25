import { formatPaise, type PublicProduct } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CheckCircle2, ChevronRight, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { Handle, Sheet, useCloseSheet } from '../../components/Sheet';
import { EmptyState, ErrorState } from '../../components/States';
import { IconButton, RatingPill, Skeleton, useAnnounce } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { track } from '../../lib/analytics';
import { ApiRequestError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { QuantityStepper } from '../orders/parts';
import { type Buy, useBuy } from '../orders/useBuy';
import { SaveButton } from '../social/SocialButtons';
import { useProductReviews } from '../trust/api';
import { usePublicProduct } from './api';
import { VariantPicker } from './VariantPicker';

/** What the reel or photo already knows about the product, shown at once while the rest loads. */
export interface QuickViewSubject {
  id: string;
  title: string;
  titleTa: string | null;
  imageUrl: string | null;
  priceFromPaise: string;
}

/**
 * A product over the reel or photo it was seen in: look, choose, put it in the bag, and pull the
 * sheet down to carry on where you were. The whole product page is one tap further.
 */
export function ProductQuickView({
  subject,
  source,
  onClose,
}: {
  subject: QuickViewSubject;
  source: 'reel' | 'collection';
  onClose: () => void;
}) {
  const query = usePublicProduct(subject.id);
  useEffect(() => {
    track('quick_view_opened', { product_id: subject.id, source });
  }, [subject.id, source]);
  return query.data ? (
    <Loaded product={query.data} onClose={onClose} />
  ) : (
    <Waiting subject={subject} query={query} onClose={onClose} />
  );
}

function Loaded({ product, onClose }: { product: PublicProduct; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const language = useSession((s) => s.language);
  const buy = useBuy(product);
  const rating = useProductReviews(product.id).data?.summary;
  const [added, setAdded] = useState(false);
  useAnnounce(added ? t('bag.added') : null);
  const { maker } = product;
  const title = (language === 'ta' && product.titleTa) || product.title;
  return (
    <Sheet
      testID="quick-view"
      title={title}
      onClose={onClose}
      hero={
        <Photos product={product} title={title}>
          <SaveButton overlay productId={product.id} title={title} source="product" />
        </Photos>
      }
      footer={
        <Actions
          buy={buy}
          added={added}
          onAdd={(signIn) => {
            setAdded(false);
            buy.add(() => setAdded(true), signIn);
          }}
        />
      }
    >
      <View style={{ gap: theme.space[1], paddingTop: theme.space[3] }}>
        <MakerLine name={maker.businessName} handle={maker.handle} verified={maker.verified}>
          {rating && rating.average !== null ? (
            <RatingPill rating={rating.average} count={rating.count} overlay={false} />
          ) : null}
        </MakerLine>
        <View
          style={{
            flexDirection: fontScale >= 1.4 ? 'column' : 'row',
            columnGap: theme.space[3],
          }}
        >
          <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
            {title}
          </Text>
          <Text variant="title">{formatPaise(buy.variant.pricePaise)}</Text>
        </View>
        <Text variant="label" color={buy.soldOut ? 'critical' : 'sage'}>
          {maker.acceptingOrders ? buy.availability : t('catalog.page.notAccepting')}
        </Text>
      </View>
      <VariantPicker product={product} buy={buy} />
      {buy.canBuy ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: theme.space[2],
          }}
        >
          <Text variant="heading">{t('v.product.quantity')}</Text>
          <QuantityStepper
            label={title}
            value={buy.qty}
            min={1}
            max={buy.maxQty}
            onChange={buy.setQty}
          />
        </View>
      ) : null}
      <DetailsLink id={product.id} />
    </Sheet>
  );
}

/** Before the product is here: what the reel knew, then loading, a problem, or "it's gone". */
function Waiting({
  subject,
  query,
  onClose,
}: {
  subject: QuickViewSubject;
  query: ReturnType<typeof usePublicProduct>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const title = (language === 'ta' && subject.titleTa) || subject.title;
  const gone = query.error instanceof ApiRequestError && query.error.status === 404;
  return (
    <Sheet testID="quick-view" title={title} onClose={onClose}>
      {gone ? (
        <EmptyState
          title={t('catalog.page.notAvailable')}
          body={t('catalog.page.notAvailableBody')}
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
            {subject.imageUrl ? (
              <Image
                source={{ uri: subject.imageUrl }}
                style={{ width: 96, height: 96, borderRadius: theme.radius.sm }}
                contentFit="cover"
                accessible={false}
              />
            ) : null}
            <Text variant="heading" style={{ flex: 1 }}>
              {t('reels.priceFrom', { price: formatPaise(Number(subject.priceFromPaise)) })}
            </Text>
          </View>
          {query.isError ? (
            <ErrorState
              message={errorMessage(query.error, t)}
              onRetry={() => void query.refetch()}
            />
          ) : (
            <View accessibilityLabel={t('v.quick.loading')} style={{ gap: theme.space[3] }}>
              <Skeleton height={18} width="50%" />
              <Skeleton height={56} />
              <Skeleton height={48} />
            </View>
          )}
        </>
      )}
    </Sheet>
  );
}

function Photos({
  product,
  title,
  children,
}: {
  product: PublicProduct;
  title: string;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const close = useCloseSheet();
  const { width, height: windowHeight } = useWindowDimensions();
  const height = Math.min(Math.round(width * 0.82), Math.round(windowHeight * 0.4));
  const [index, setIndex] = useState(0);
  const count = product.photos.length;
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  return (
    <View>
      {count === 0 ? (
        <XImage
          image={null}
          aspectRatio={width / height}
          accessibilityLabel={title}
          borderRadius={0}
        />
      ) : (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onScroll}
        >
          {product.photos.map((photo, i) => (
            <View key={photo.id} style={{ width, height }}>
              <XImage
                image={photo}
                aspectRatio={width / height}
                borderRadius={0}
                accessibilityLabel={`${title}, ${t('catalog.photos.photo', { n: i + 1, count })}`}
              />
            </View>
          ))}
        </ScrollView>
      )}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <Handle overlay />
      </View>
      <View
        style={{
          position: 'absolute',
          top: theme.space[3],
          right: theme.space[2],
          flexDirection: 'row',
        }}
      >
        {children}
        <IconButton
          overlay
          label={t('v.close')}
          icon={<X size={22} strokeWidth={2} color={theme.colors.ink} />}
          onPress={() => close()}
        />
      </View>
      {count > 1 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: theme.space[3],
            alignSelf: 'center',
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: 8,
            paddingVertical: 6,
            borderRadius: 10,
            backgroundColor: theme.colors.scrim,
          }}
        >
          {product.photos.map((photo, i) => (
            <View
              key={photo.id}
              style={{
                width: i === index ? 16 : 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: theme.colors.onPhoto,
                opacity: i === index ? 1 : 0.55,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The maker, one tap from their shop, with the product's stars on the right. */
function MakerLine({
  name,
  handle,
  verified,
  children,
}: {
  name: string;
  handle: string;
  verified: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const close = useCloseSheet();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${t('catalog.page.maker', { name })}. ${t('v.product.visitStore')}`}
        onPress={() => close(() => router.push(`/s/${handle}`))}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          minHeight: 48,
        }}
      >
        <Text variant="label" color="inkMuted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {name}
        </Text>
        {verified ? <VerifiedIcon size={16} color={theme.colors.midnight} /> : null}
      </Pressable>
      {children}
    </View>
  );
}

function DetailsLink({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const close = useCloseSheet();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => close(() => router.push(`/p/${id}`))}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 52,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text weight={600} color="brand">
        {t('v.quick.details')}
      </Text>
      <ChevronRight size={20} color={theme.colors.brand} />
    </Pressable>
  );
}

function Actions({
  buy,
  added,
  onAdd,
}: {
  buy: Buy;
  added: boolean;
  onAdd: (signIn: () => void) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const close = useCloseSheet();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= 1.4;
  const wide = large ? undefined : { flex: 1 };
  const signIn = () => close(() => router.push('/welcome' as never));
  return (
    <View style={{ gap: theme.space[2] }}>
      {added ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <CheckCircle2 size={22} strokeWidth={2} color={theme.colors.sage} />
          <Text variant="label" style={{ flex: 1 }}>
            {t('bag.added')}
          </Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => close(() => router.push('/bag'))}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: theme.space[2] }}
          >
            <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
              {t('bag.view')}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {buy.canBuy ? (
        <View style={{ flexDirection: large ? 'column' : 'row', gap: theme.space[3] }}>
          <Button
            style={wide}
            variant="secondary"
            label={t('v.product.addToBag')}
            loading={buy.adding}
            onPress={() => onAdd(signIn)}
          />
          <Button
            style={wide}
            label={t('v.product.buyNow')}
            disabled={buy.adding}
            onPress={() => buy.add(() => close(() => router.push('/bag')), signIn)}
          />
        </View>
      ) : (
        <Button
          disabled
          label={buy.soldOut ? t('catalog.soldOut') : t('v.product.unavailable')}
          onPress={() => undefined}
        />
      )}
    </View>
  );
}
