import { type CustomRequestView } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Camera, Mic, Square, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../../src/components/SimplePage';
import { EmptyState } from '../../src/components/States';
import { TextField } from '../../src/components/TextField';
import { Card } from '../../src/components/varor';
import { dayFromToday, newKey, useCreateRequest } from '../../src/features/customs/api';
import { VoiceNotePlayer } from '../../src/features/customs/VoiceNotePlayer';
import { useBuyerLocation } from '../../src/features/discovery/useBuyerLocation';
import { useServerFlag } from '../../src/features/flags/api';
import { PhotoPreview } from '../../src/features/customise/parts';
import { useImageUpload } from '../../src/features/media/useImageUpload';
import { useVoiceNote } from '../../src/features/media/useVoiceNote';
import { useCategories } from '../../src/features/shop/api';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';

const BUDGETS = [
  [200_00, 500_00],
  [500_00, 1_000_00],
  [1_000_00, 2_500_00],
  [2_500_00, 5_000_00],
  [5_000_00, 10_000_00],
] as const;
const NEEDED_IN_DAYS = [3, 7, 14, 30];

/** Request a Custom (prompt 26): what you need, in words or a Tamil voice note. */
export default function NewCustomRequest() {
  const { t } = useTranslation();
  const theme = useTheme();
  const on = useServerFlag('custom_requests');
  const language = useSession((s) => s.language);
  const categories = useCategories();
  const location = useBuyerLocation();
  const voice = useVoiceNote('request_voice_note');
  const photo = useImageUpload('request_photo', [4, 3]);
  const create = useCreateRequest();
  const [key] = useState(newKey);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [budget, setBudget] = useState(1);
  const [neededIn, setNeededIn] = useState(7);

  if (!on) {
    return (
      <SimplePage title={t('custom.new.title')}>
        <EmptyState title={t('states.notOpenTitle')} body={t('custom.unavailable')} />
      </SimplePage>
    );
  }

  const busy = voice.recording || ['uploading', 'processing'].includes(voice.upload.step);
  const photoReady = photo.state.step === 'ready' ? photo.state.asset : null;
  const saysSomething = text.trim().length >= 10 || !!voice.mediaId;
  const canSend = !!categoryId && saysSomething && !!location.point && !busy && !create.isPending;
  const seconds = Math.floor(voice.elapsedMs / 1000);

  const submit = () => {
    if (!canSend || !location.point) return;
    const [min, max] = BUDGETS[budget]!;
    create.mutate(
      {
        key,
        input: {
          categoryId: categoryId!,
          ...(text.trim() ? { text: text.trim() } : {}),
          ...(voice.mediaId ? { voiceNoteId: voice.mediaId } : {}),
          ...(photoReady ? { photoId: photoReady.id } : {}),
          budgetMinPaise: min,
          budgetMaxPaise: max,
          neededBy: dayFromToday(neededIn),
          lat: location.point.lat,
          lng: location.point.lng,
        },
      },
      {
        onSuccess: (r: CustomRequestView) => router.replace(`/custom/${r.id}` as never),
      },
    );
  };

  return (
    <SimplePage
      title={t('custom.new.title')}
      subtitle={t('custom.new.subtitle')}
      footer={
        <View style={{ gap: theme.space[2] }}>
          {create.isError ? <Text color="critical">{errorMessage(create.error, t)}</Text> : null}
          <Button
            label={t('custom.new.send')}
            disabled={!canSend}
            loading={create.isPending}
            onPress={submit}
          />
        </View>
      }
    >
      <Card style={{ gap: theme.space[3] }}>
        <Text variant="heading">{t('custom.new.category')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {(categories.data ?? []).map((c) => (
            <Chip
              key={c.id}
              label={language === 'ta' ? c.nameTa : c.nameEn}
              selected={categoryId === c.id}
              onPress={() => setCategoryId(c.id)}
            />
          ))}
        </View>
      </Card>

      <Card style={{ gap: theme.space[3] }}>
        <Text variant="heading">{t('custom.new.voiceTitle')}</Text>
        <Text variant="caption" color="inkMuted">
          {t('custom.new.voiceBody', { seconds: voice.maxMs / 1000 })}
        </Text>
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
            label={
              ['uploading', 'processing'].includes(voice.upload.step)
                ? t('custom.voice.saving')
                : t('custom.voice.record')
            }
            loading={['uploading', 'processing'].includes(voice.upload.step)}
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

      <Card style={{ gap: theme.space[4] }}>
        <TextField
          label={t('custom.new.text')}
          placeholder={t('custom.new.textHint')}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={1000}
        />

        <View style={{ gap: theme.space[2] }}>
          <Text variant="label">{t('custom.new.photo')}</Text>
          {photo.state.step === 'ready' ? (
            <PhotoPreview uri={photo.state.uri} label={t('custom.new.photo')} />
          ) : null}
          <Button
            variant="secondary"
            label={photoReady ? t('custom.new.photoChange') : t('custom.new.photoAdd')}
            loading={['preparing', 'uploading', 'processing'].includes(photo.state.step)}
            icon={<Camera size={18} color={theme.colors.brand} />}
            onPress={() => void photo.pick('library')}
          />
        </View>
      </Card>

      <Card style={{ gap: theme.space[3] }}>
        <Text variant="heading">{t('custom.new.budget')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {BUDGETS.map(([min, max], i) => (
            <Chip
              key={min}
              label={t('custom.new.range', { min: min / 100, max: max / 100 })}
              selected={budget === i}
              onPress={() => setBudget(i)}
            />
          ))}
        </View>
      </Card>

      <Card style={{ gap: theme.space[3] }}>
        <Text variant="heading">{t('custom.new.neededBy')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {NEEDED_IN_DAYS.map((d) => (
            <Chip
              key={d}
              label={t('custom.new.inDays', { count: d })}
              selected={neededIn === d}
              onPress={() => setNeededIn(d)}
            />
          ))}
        </View>
      </Card>

      {!location.point ? (
        <Card style={{ gap: theme.space[2] }}>
          <Text>{t('custom.new.needsLocation')}</Text>
          <Button
            variant="tonal"
            label={t('custom.new.setLocation')}
            onPress={() => router.push('/location' as never)}
          />
        </Card>
      ) : null}
      <Text variant="caption" color="inkMuted">
        {t('custom.new.privacy')}
      </Text>
    </SimplePage>
  );
}
