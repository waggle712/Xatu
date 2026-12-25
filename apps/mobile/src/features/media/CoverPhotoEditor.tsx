import type { MyShop } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Camera, ImagePlus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { XImage } from '../../components/XImage';
import { errorMessage } from '../../lib/errors';
import { useUpdateShop } from '../shop/api';
import { isUploading, UploadProgress } from './UploadProgress';
import { useImageUpload } from './useImageUpload';

/** Cover photo for My shop: pick or shoot, crop 16:9, upload with progress, then attach to the shop. */
export function CoverPhotoEditor({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const upload = useImageUpload('shop_cover', [16, 9]);
  const update = useUpdateShop(shop.id);
  const { state } = upload;
  const busy = isUploading(state) || update.isPending;

  const choose = async (source: 'library' | 'camera') => {
    const asset = await upload.pick(source);
    if (asset) update.mutate({ coverMediaId: asset.id }, { onSuccess: () => upload.reset() });
  };

  return (
    <View style={{ gap: theme.space[3] }}>
      <Text variant="title" accessibilityRole="header">
        {t('media.cover')}
      </Text>
      {shop.cover ? (
        <XImage
          image={shop.cover}
          aspectRatio={16 / 9}
          borderRadius={theme.radius.sm}
          accessibilityLabel={t('media.cover')}
        />
      ) : (
        <View
          style={{
            minHeight: 132,
            padding: theme.space[5],
            gap: theme.space[2],
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.radius.sm,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: theme.colors.taupe,
            backgroundColor: theme.colors.surface,
          }}
        >
          <ImagePlus size={28} strokeWidth={1.75} color={theme.colors.brand} />
          <Text variant="label" weight={400} style={{ textAlign: 'center' }}>
            {t('media.coverHint')}
          </Text>
        </View>
      )}

      <UploadProgress
        state={state}
        onRetry={() =>
          void upload.retry().then((asset) => asset && update.mutate({ coverMediaId: asset.id }))
        }
      />
      {update.isError ? (
        <Text variant="label" color="critical">
          {errorMessage(update.error, t)}
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
        <Button
          variant="secondary"
          label={t('media.library')}
          disabled={busy}
          icon={<ImagePlus size={18} strokeWidth={1.75} color={theme.colors.ink} />}
          onPress={() => void choose('library')}
          style={{ flexGrow: 1 }}
        />
        <Button
          variant="secondary"
          label={t('media.camera')}
          disabled={busy}
          icon={<Camera size={18} strokeWidth={1.75} color={theme.colors.ink} />}
          onPress={() => void choose('camera')}
          style={{ flexGrow: 1 }}
        />
      </View>
    </View>
  );
}
