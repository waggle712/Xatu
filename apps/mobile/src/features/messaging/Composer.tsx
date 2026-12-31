import { MAX_CHAT_MESSAGE } from '@xatu/shared';
import { fontFor, Text, useTheme } from '@xatu/ui';
import { Send } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

/**
 * The message box under a chat: a note, an error line, the text field and Send. `leading` is an
 * optional extra button (the shop chat's photo picker); `above` is extra content over the box.
 */
export function Composer({
  note,
  value,
  onChange,
  onSend,
  canSend,
  sending,
  error,
  maxLength = MAX_CHAT_MESSAGE,
  leading,
  above,
}: {
  /** Left out while there is no room for it. */
  note?: string;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  canSend: boolean;
  sending: boolean;
  error?: string | null;
  maxLength?: number;
  leading?: ReactNode;
  above?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View
      style={{
        padding: theme.space[4],
        gap: theme.space[2],
        borderTopWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      {note ? (
        <Text variant="caption" color="inkMuted">
          {note}
        </Text>
      ) : null}
      {above}
      {error ? (
        <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'flex-end' }}>
        {leading}
        <TextInput
          accessibilityLabel={t('chat.placeholder')}
          placeholder={t('chat.placeholder')}
          placeholderTextColor={theme.colors.inkMuted}
          value={value}
          onChangeText={onChange}
          multiline
          maxLength={maxLength}
          style={{
            flex: 1,
            minHeight: 48,
            maxHeight: 140,
            paddingHorizontal: theme.space[3],
            paddingVertical: theme.space[2],
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.surfaceRaised,
            color: theme.colors.ink,
            fontFamily: fontFor(500, value || t('chat.placeholder')),
            fontSize: 16,
          }}
        />
        {/* Round and without a word: the box beside it needs the width, most of all in Tamil. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('chat.send')}
          accessibilityState={{ disabled: !canSend || sending, busy: sending }}
          disabled={!canSend || sending}
          onPress={onSend}
          style={({ pressed }) => ({
            width: 48,
            height: 48,
            borderRadius: 24,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: canSend ? theme.colors.marigold : theme.colors.surfaceWarm,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          {sending ? (
            <ActivityIndicator size="small" color={theme.colors.onMarigold} />
          ) : (
            <Send
              size={20}
              strokeWidth={2}
              color={canSend ? theme.colors.onMarigold : theme.colors.inkMuted}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}
