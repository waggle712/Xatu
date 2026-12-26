import {
  COLLECTION_BODY_MAX,
  COLLECTION_MAX_PRODUCTS,
  COLLECTION_MIN_PRODUCTS,
  COLLECTION_TITLE_MAX,
  type CollectionSellerView,
} from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Camera, ImagePlus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { SimplePage } from '../../components/SimplePage';
import { ErrorState, LoadingState, OfflineBanner } from '../../components/States';
import { TextField } from '../../components/TextField';
import { errorMessage } from '../../lib/errors';
import { useIsOnline } from '../../lib/network';
import { useMyProducts } from '../catalog/api';
import { ProductTiles, type TileProduct } from '../catalog/ProductTiles';
import { useProductTitle } from '../catalog/useProductTitle';
import { isUploading, UploadProgress } from '../media/UploadProgress';
import { useImageUpload } from '../media/useImageUpload';
import { useMyCollections, useSaveCollection } from './api';
import { DotPlacer, type Marked } from './DotPlacer';

const close = () =>
  router.canGoBack() ? router.back() : router.replace('/my-collections' as never);

export function CollectionEditorScreen({ id }: { id: string | null }) {
  const { t } = useTranslation();
  const mine = useMyCollections(id !== null);
  const found = mine.data?.find((c) => c.id === id && c.status !== 'removed');
  if (id === null) return <Editor start={null} />;
  if (found) return <Editor key={found.id} start={found} />;
  return (
    <SimplePage title={t('collections.edit.title')}>
      {mine.isPending ? (
        <LoadingState lines={3} />
      ) : (
        <ErrorState
          message={mine.isError ? errorMessage(mine.error, t) : t('collections.gone')}
          onRetry={() => void mine.refetch()}
        />
      )}
    </SimplePage>
  );
}

/**
 * One photo, two to eight of the maker's own products, and a dot on each. A saved photo keeps its
 * picture (the dots belong to it); its words, products and dots can change, and are checked again.
 */
function Editor({ start }: { start: CollectionSellerView | null }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const online = useIsOnline();
  const width = useWindowDimensions().width - 2 * theme.space[4];
  const upload = useImageUpload('collection_photo', [4, 5]);
  const products = useMyProducts();
  const nameOf = useProductTitle();
  const save = useSaveCollection(start?.id ?? null);

  const [items, setItems] = useState<Marked[]>(
    () =>
      start?.products.map((p) => ({
        id: p.id,
        title: nameOf(p) || t('reels.post.untitled'),
        x: p.x,
        y: p.y,
      })) ?? [],
  );
  const [active, setActive] = useState<string | null>(null);
  const [titleEn, setTitleEn] = useState(start?.titleEn ?? '');
  const [titleTa, setTitleTa] = useState(start?.titleTa ?? '');
  const [body, setBody] = useState(start?.bodyEn ?? '');
  const [bodyTa, setBodyTa] = useState(start?.bodyTa ?? '');

  const asset = upload.state.step === 'ready' ? upload.state.asset : null;
  const photo = start ? start.photo : (asset?.image ?? null);
  const busy = isUploading(upload.state);

  const tiles: TileProduct[] = [
    ...(start?.products ?? []).map((p) => ({
      id: p.id,
      title: nameOf(p) || t('reels.post.untitled'),
      imageUrl: p.imageUrl,
    })),
    ...(products.data ?? [])
      .filter((p) => p.status === 'active' && p.moderationStatus === 'live')
      .map((p) => ({
        id: p.id,
        title: nameOf(p) || t('reels.post.untitled'),
        imageUrl: p.photo?.urls.thumb ?? null,
      })),
  ].filter((p, i, all) => all.findIndex((o) => o.id === p.id) === i);

  const pick = async (source: 'library' | 'camera') => {
    const picked = await upload.pick(source);
    if (!picked) return;
    // The dots were for the other photo.
    setItems((all) => all.map((i) => ({ ...i, x: null, y: null })));
    setActive(items[0]?.id ?? null);
  };
  const press = (id: string) => {
    if (!items.some((i) => i.id === id)) {
      const title = tiles.find((p) => p.id === id)?.title ?? '';
      setItems([...items, { id, title, x: null, y: null }]);
    }
    setActive(id);
  };
  const place = (x: number, y: number) => {
    const next = items.map((i) => (i.id === active ? { ...i, x, y } : i));
    setItems(next);
    // On to the next one without a dot; the last one stays chosen, to be moved.
    setActive(next.find((i) => i.x === null)?.id ?? active);
  };
  const takeOut = () => {
    setItems(items.filter((i) => i.id !== active));
    setActive(null);
  };

  const missing = !photo
    ? 'needPhoto'
    : items.length < COLLECTION_MIN_PRODUCTS
      ? 'needProducts'
      : titleEn.trim().length < 3 || (titleTa.trim() !== '' && titleTa.trim().length < 3)
        ? 'needTitle'
        : null;
  const submit = () => {
    if (missing || (!start && !asset)) return;
    save.mutate(
      {
        ...(start ? {} : { photoId: asset!.id }),
        titleEn: titleEn.trim(),
        titleTa: titleTa.trim() || null,
        bodyEn: body.trim(),
        bodyTa: bodyTa.trim() || null,
        categoryId: start?.categoryId ?? null,
        products: items.map((i) => ({ productId: i.id, x: i.x, y: i.y })),
      },
      { onSuccess: close },
    );
  };

  const source = start ? null : (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
      <Button
        variant="secondary"
        label={t(photo ? 'collections.edit.otherPhoto' : 'media.library')}
        disabled={busy || save.isPending}
        icon={<ImagePlus size={18} strokeWidth={1.75} color={theme.colors.ink} />}
        onPress={() => void pick('library')}
        style={{ flexGrow: 1 }}
      />
      <Button
        variant="secondary"
        label={t('media.camera')}
        disabled={busy || save.isPending}
        icon={<Camera size={18} strokeWidth={1.75} color={theme.colors.ink} />}
        onPress={() => void pick('camera')}
        style={{ flexGrow: 1 }}
      />
    </View>
  );

  const current = items.find((i) => i.id === active);
  const undotted = items.filter((i) => i.x === null).length;
  return (
    <SimplePage
      title={t(start ? 'collections.edit.title' : 'collections.edit.newTitle')}
      footer={
        <View style={{ gap: theme.space[2] }}>
          {save.isError ? (
            <Text color="critical" accessibilityRole="alert">
              {errorMessage(save.error, t)}
            </Text>
          ) : (
            <Text variant="caption" color="inkMuted" style={{ textAlign: 'center' }}>
              {t(`collections.edit.${missing ?? 'checked'}`)}
            </Text>
          )}
          <Button
            label={t(start ? 'collections.edit.save' : 'collections.edit.send')}
            loading={save.isPending}
            disabled={missing !== null || !online || busy}
            onPress={submit}
          />
        </View>
      }
    >
      <OfflineBanner />

      {photo ? (
        <View style={{ gap: theme.space[2] }}>
          <View
            accessibilityLiveRegion="polite"
            style={{
              minHeight: 48,
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[2],
            }}
          >
            <Text variant="label" weight={600} style={{ flex: 1 }}>
              {current
                ? t(current.x === null ? 'collections.edit.tap' : 'collections.edit.move', {
                    name: current.title,
                  })
                : t(items.length ? 'collections.edit.pressDot' : 'collections.edit.choose')}
            </Text>
            {current ? (
              <Button
                size="small"
                variant="secondary"
                label={t('collections.edit.takeOut')}
                accessibilityLabel={`${t('collections.edit.takeOut')}, ${current.title}`}
                onPress={takeOut}
              />
            ) : null}
          </View>
          <DotPlacer
            photo={photo}
            width={width}
            items={items}
            active={active}
            onActive={setActive}
            onPlace={place}
          />
        </View>
      ) : (
        <View
          style={{
            minHeight: 200,
            padding: theme.space[5],
            gap: theme.space[2],
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.radius.sm,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: theme.colors.taupe,
          }}
        >
          <ImagePlus size={28} strokeWidth={1.75} color={theme.colors.brand} />
          <Text style={{ textAlign: 'center' }}>{t('collections.edit.photoHint')}</Text>
        </View>
      )}
      <UploadProgress state={upload.state} onRetry={() => void upload.retry()} />
      {photo ? null : source}

      <View style={{ gap: theme.space[2] }}>
        <Text variant="label">{t('collections.edit.products')}</Text>
        <Text variant="caption" color="inkMuted" accessibilityLiveRegion="polite">
          {t('reels.post.productsCount', { count: items.length, max: COLLECTION_MAX_PRODUCTS })}
          {photo && undotted ? `. ${t('collections.edit.undotted', { count: undotted })}` : ''}
        </Text>
        {products.isPending && tiles.length === 0 ? (
          <ActivityIndicator color={theme.colors.brand} accessibilityLabel={t('states.loading')} />
        ) : products.isError && tiles.length === 0 ? (
          <ErrorState
            message={errorMessage(products.error, t)}
            onRetry={() => void products.refetch()}
          />
        ) : tiles.length < COLLECTION_MIN_PRODUCTS ? (
          <Text color="inkMuted">{t('collections.edit.fewProducts')}</Text>
        ) : (
          <ProductTiles
            products={tiles}
            chosen={items.map((i) => i.id)}
            active={active}
            full={items.length >= COLLECTION_MAX_PRODUCTS}
            numbered
            onPress={press}
          />
        )}
      </View>

      {photo ? source : null}

      <TextField
        label={t('collections.edit.name')}
        value={titleEn}
        onChangeText={setTitleEn}
        maxLength={COLLECTION_TITLE_MAX}
        placeholder={t('collections.edit.nameHint')}
      />
      <TextField
        label={t('collections.edit.nameTa')}
        value={titleTa}
        onChangeText={setTitleTa}
        maxLength={COLLECTION_TITLE_MAX}
      />
      <TextField
        label={t('collections.edit.line')}
        value={body}
        onChangeText={setBody}
        maxLength={COLLECTION_BODY_MAX}
        multiline
      />
      <TextField
        label={t('collections.edit.lineTa')}
        value={bodyTa}
        onChangeText={setBodyTa}
        maxLength={COLLECTION_BODY_MAX}
        multiline
      />
    </SimplePage>
  );
}
