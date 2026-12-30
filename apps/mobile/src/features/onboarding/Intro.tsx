import { APP_NAME } from '@xatu/config/brand';
import type { FeedItem, Image } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { ArrowLeft } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SwingTag } from '../../components/SwingTag';
import { IconButton, VarorLogo } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { useSession } from '../../store/session';
import { useFeed, useHome } from '../discovery/api';
import { itemTitle } from '../discovery/FeedParts';

const PAGES = ['makers', 'products', 'local', 'journey'] as const;

/**
 * Four pages for a new person. The photos are of things really on sale here, taken by the makers
 * themselves. Before they arrive each page is plain brand colour; without internet it is the logo.
 */
export function Intro({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const language = useSession((s) => s.language);
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const home = useHome(null);
  const feed = useFeed(null, null);
  const last = index === PAGES.length - 1;
  const noPhotos = !feed.data && (feed.isError || feed.fetchStatus === 'paused');

  const items = (feed.data?.pages[0]?.items ?? []).filter((i) => i.photo);
  // One photo per category, so the pages show how different the things are.
  const shelves = (home.data?.categories ?? []).flatMap((s) => (s.photo ? [s.photo] : []));
  const signed = items[0];
  // Three other makers, each with one thing they make.
  const others = items
    .filter(
      (i, n) =>
        i.maker.handle !== signed?.maker.handle &&
        items.findIndex((x) => x.maker.handle === i.maker.handle) === n,
    )
    .slice(0, 3);

  const go = (to: number) => {
    pager.current?.scrollTo({ x: to * width, animated: !reduced });
    setIndex(to);
  };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));

  const picture = (page: (typeof PAGES)[number]) => {
    if (page === 'journey' || noPhotos) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <VarorLogo height={190} onDark />
        </View>
      );
    }
    if (page === 'products') return <Mosaic photos={shelves.slice(0, 6)} />;
    if (page === 'local') return <Makers items={others} />;
    const photo = signed?.photo;
    const tag = signed
      ? {
          title: itemTitle(signed, language),
          by: t('v.by', { name: signed.maker.businessName }),
          verified: signed.maker.verified,
        }
      : null;
    return (
      <View style={{ flex: 1 }}>
        {photo ? <Fill photo={photo} /> : null}
        {tag ? (
          <SwingTag
            style={{ position: 'absolute', left: 16, right: 48, bottom: 20, minHeight: 72 }}
          >
            <View style={{ flex: 1 }}>
              <Text variant="heading" numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {tag.title}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text
                  variant="caption"
                  color="inkMuted"
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.4}
                  style={{ flexShrink: 1 }}
                >
                  {tag.by}
                </Text>
                {tag.verified ? <VerifiedIcon size={14} color={c.midnight} /> : null}
              </View>
            </View>
          </SwingTag>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onEnd}
        style={{ flex: 1 }}
      >
        {PAGES.map((page, i) => (
          <View
            key={page}
            style={{ width, flex: 1 }}
            // Only the page on screen is read out.
            accessibilityElementsHidden={i !== index}
            importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}
          >
            <View
              style={{ flex: 1, minHeight: 180, overflow: 'hidden', backgroundColor: c.plum }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {picture(page)}
            </View>
            <View
              style={{
                paddingHorizontal: theme.space[4],
                paddingTop: theme.space[5],
                gap: theme.space[2],
                minHeight: 148,
              }}
            >
              <Text variant="hero" accessibilityRole="header" maxFontSizeMultiplier={1.6}>
                {t(`v.intro.${page}.title`, { app: APP_NAME })}
              </Text>
              <Text color="inkMuted" maxFontSizeMultiplier={1.8}>
                {t(`v.intro.${page}.body`)}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>
      <SafeAreaView edges={['bottom']} style={{ paddingHorizontal: theme.space[4] }}>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t('v.hero.position', { n: index + 1, count: PAGES.length })}
          style={{ flexDirection: 'row', gap: 6, paddingVertical: theme.space[4] }}
        >
          {PAGES.map((page, i) => (
            <View
              key={page}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: i <= index ? c.brand : c.line,
              }}
            />
          ))}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[2],
            paddingBottom: theme.space[3],
          }}
        >
          {index > 0 ? (
            <IconButton
              label={t('v.intro.previous')}
              icon={<ArrowLeft size={24} strokeWidth={2} color={c.ink} />}
              onPress={() => go(index - 1)}
            />
          ) : null}
          <Button
            style={{ flex: 1 }}
            label={last ? t('v.intro.start') : t('v.intro.next')}
            onPress={() => (last ? onDone() : go(index + 1))}
          />
        </View>
      </SafeAreaView>
      {last ? null : (
        <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 8, right: 16 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('v.intro.skip')}
            onPress={onDone}
            style={({ pressed }) => ({
              minHeight: 48,
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View
              style={{
                paddingHorizontal: theme.space[3],
                paddingVertical: theme.space[2],
                borderRadius: theme.radius.sm,
                backgroundColor: c.surfaceRaised,
              }}
            >
              <Text variant="label" maxFontSizeMultiplier={1.5}>
                {t('v.intro.skip')}
              </Text>
            </View>
          </Pressable>
        </SafeAreaView>
      )}
    </View>
  );
}

/** One photo over the whole space, whatever its shape. */
function Fill({ photo }: { photo: Image }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      onLayout={(e) => setSize(e.nativeEvent.layout)}
    >
      {size.height > 0 ? (
        <XImage
          image={photo}
          aspectRatio={size.width / size.height}
          borderRadius={0}
          accessibilityLabel=""
        />
      ) : null}
    </View>
  );
}

/** One strip per maker: something they make, and their name. */
function Makers({ items }: { items: FeedItem[] }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, gap: 3 }}>
      {items.map((i) => (
        <View key={i.id} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Fill photo={i.photo!} />
          <View
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              margin: theme.space[4],
              paddingHorizontal: theme.space[3],
              paddingVertical: theme.space[2],
              borderRadius: theme.radius.sm,
              backgroundColor: theme.colors.surfaceRaised,
            }}
          >
            <Text variant="label" maxFontSizeMultiplier={1.4}>
              {i.maker.businessName}
            </Text>
            {i.maker.verified ? <VerifiedIcon size={14} color={theme.colors.midnight} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Up to six photos edge to edge, two across. */
function Mosaic({ photos }: { photos: Image[] }) {
  const even = photos.slice(0, photos.length - (photos.length % 2));
  const rows = [];
  for (let i = 0; i < even.length; i += 2) rows.push(even.slice(i, i + 2));
  return (
    <View style={{ flex: 1, gap: 3 }}>
      {rows.map((row) => (
        <View key={row[0]!.id} style={{ flex: 1, flexDirection: 'row', gap: 3 }}>
          {row.map((p) => (
            <View key={p.id} style={{ flex: 1 }}>
              <Fill photo={p} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
