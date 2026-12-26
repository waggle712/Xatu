import { Button, Text, useTheme } from '@xatu/ui';
import { RefreshCw } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import type { UploadState } from './useImageUpload';

export const isUploading = (state: UploadState) =>
  state.step === 'preparing' || state.step === 'uploading' || state.step === 'processing';

/** What a photo upload is doing now, or why it stopped, with a way to send it again. */
export function UploadProgress({ state, onRetry }: { state: UploadState; onRetry: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (state.step === 'failed') {
    const again =
      state.reason === 'network' || state.reason === 'timeout' || state.reason === 'unknown';
    return (
      <View style={{ gap: theme.space[2] }} accessibilityLiveRegion="polite">
        <Text variant="label" color="critical">
          {state.reason === 'rejected' && state.rejectReason
            ? t(`media.rejectReasons.${state.rejectReason}`, {
                defaultValue: t('media.failed.rejected'),
              })
            : t(`media.failed.${state.reason}`)}
        </Text>
        {again ? (
          <Button
            variant="secondary"
            label={t('media.retry')}
            icon={<RefreshCw size={18} strokeWidth={1.75} color={theme.colors.ink} />}
            onPress={onRetry}
          />
        ) : null}
      </View>
    );
  }
  if (!isUploading(state)) return null;
  const percent = state.step === 'uploading' ? Math.round(state.progress * 100) : null;
  return (
    <View style={{ gap: theme.space[1] }} accessibilityLiveRegion="polite">
      <Text variant="label">
        {percent !== null ? t('media.uploading', { percent }) : t(`media.${state.step}`)}
      </Text>
      {percent !== null ? (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={{
            height: 6,
            borderRadius: 3,
            backgroundColor: theme.colors.line,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: `${percent}%`,
              height: '100%',
              backgroundColor: theme.colors.brandFill,
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
