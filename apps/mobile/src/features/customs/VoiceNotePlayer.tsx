import { Button } from '@xatu/ui';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pause, Play } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@xatu/ui';

/** Plays a voice note from a short-lived private link or a local recording. */
export function VoiceNotePlayer({ uri }: { uri: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);
  const seconds = Math.round(status.duration || 0);
  return (
    <Button
      variant="secondary"
      label={
        status.playing
          ? t('custom.voice.pause')
          : t('custom.voice.play', { seconds: seconds > 0 ? seconds : '' })
      }
      icon={
        status.playing ? (
          <Pause size={18} color={theme.colors.brand} />
        ) : (
          <Play size={18} color={theme.colors.brand} />
        )
      }
      onPress={() => {
        if (status.playing) {
          player.pause();
          return;
        }
        if (
          status.didJustFinish ||
          (status.duration > 0 && status.currentTime >= status.duration)
        ) {
          void player.seekTo(0);
        }
        player.play();
      }}
    />
  );
}
