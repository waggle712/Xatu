import { GIFT_CARD_MAX } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Mic, Square, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { TextField } from '../../components/TextField';
import { Card } from '../../components/varor';
import { VoiceNotePlayer } from '../customs/VoiceNotePlayer';
import type { useVoiceNote } from '../media/useVoiceNote';

export type GiftDraft = { recipientName: string; recipientPhone: string; cardText: string };

/** A 10-digit Indian mobile number (the server checks it again). */
export const validPhone = (v: string) => /^[6-9]\d{9}$/.test(v.replace(/\D/g, '').slice(-10));

/**
 * Gift in Trichy (prompt 28): who it's for, and a card or a voice note (30 s). The recipient
 * gives their own address on a web page; the sender never sees it.
 */
export function GiftForm(props: {
  draft: GiftDraft;
  onChange: (d: GiftDraft) => void;
  voice: ReturnType<typeof useVoiceNote>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { draft, voice } = props;
  const set = (k: keyof GiftDraft) => (v: string) => props.onChange({ ...draft, [k]: v });
  const saving = ['uploading', 'processing'].includes(voice.upload.step);
  const seconds = Math.floor(voice.elapsedMs / 1000);
  return (
    <View style={{ gap: theme.space[3] }}>
      <Text variant="caption" color="inkMuted">
        {t('gift.howItWorks')}
      </Text>
      <TextField
        label={t('gift.name')}
        value={draft.recipientName}
        onChangeText={set('recipientName')}
        maxLength={60}
        autoComplete="name"
      />
      <TextField
        label={t('gift.phone')}
        prefix="+91"
        keyboardType="phone-pad"
        value={draft.recipientPhone}
        onChangeText={set('recipientPhone')}
        maxLength={10}
        error={
          draft.recipientPhone.length >= 10 && !validPhone(draft.recipientPhone)
            ? t('gift.phoneInvalid')
            : undefined
        }
      />
      <TextField
        label={t('gift.card')}
        value={draft.cardText}
        onChangeText={set('cardText')}
        multiline
        maxLength={GIFT_CARD_MAX}
      />
      <Card style={{ gap: theme.space[2] }}>
        <Text variant="label">{t('gift.voiceTitle', { seconds: voice.maxMs / 1000 })}</Text>
        {voice.recording ? (
          <Button
            label={t('custom.voice.stop', { seconds, max: voice.maxMs / 1000 })}
            icon={<Square size={18} color={theme.colors.onBrand} />}
            onPress={() => void voice.stop()}
          />
        ) : voice.mediaId && voice.localUri ? (
          <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <VoiceNotePlayer uri={voice.localUri} />
            </View>
            <Button
              variant="tonal"
              label={t('custom.voice.remove')}
              icon={<Trash2 size={18} color={theme.colors.brand} />}
              onPress={voice.clear}
            />
          </View>
        ) : (
          <Button
            variant="secondary"
            label={saving ? t('custom.voice.saving') : t('custom.voice.record')}
            loading={saving}
            icon={<Mic size={18} color={theme.colors.brand} />}
            onPress={() => void voice.start()}
          />
        )}
        {voice.denied ? (
          <Text variant="caption" color="critical">
            {t('custom.voice.denied')}
          </Text>
        ) : null}
        {voice.upload.step === 'failed' ? (
          <Text variant="caption" color="critical">
            {voice.upload.rejectReason === 'too_long'
              ? t('custom.voice.tooLong', { seconds: voice.maxMs / 1000 })
              : t('custom.voice.failed')}
          </Text>
        ) : null}
      </Card>
    </View>
  );
}
