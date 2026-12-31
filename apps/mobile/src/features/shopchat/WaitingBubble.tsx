import { maskContacts } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { errorMessage } from '../../lib/errors';
import { useIsOnline } from '../../lib/network';
import { MessageBubble } from '../messaging/MessageBubble';
import type { WaitingMessage } from './outbox';

/** My message before the server has it: on its way, held until there is internet, or not sent. */
export function WaitingBubble({
  message,
  onRetry,
  onDiscard,
}: {
  message: WaitingMessage;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const online = useIsOnline();
  const status = message.failed
    ? t('shopChat.notSent')
    : t(online ? 'shopChat.sending' : 'shopChat.waitingOnline');
  return (
    <View style={{ alignItems: 'flex-end', gap: theme.space[1] }}>
      <MessageBubble
        mine
        senderLabel={`${t('chat.you')}, ${status}`}
        // As it will be stored: numbers, UPI ids and links are hidden already.
        body={maskContacts(message.body ?? '')}
        time={status}
      >
        {message.photoIds?.length ? (
          <Text>{t('shopChat.photosAttached', { count: message.photoIds.length })}</Text>
        ) : null}
      </MessageBubble>
      {message.failed ? (
        <>
          {message.error ? (
            <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
              {errorMessage(message.error, t)}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
            <Button variant="tonal" label={t('shopChat.discard')} onPress={onDiscard} />
            <Button variant="secondary" label={t('shopChat.tryAgain')} onPress={onRetry} />
          </View>
        </>
      ) : null}
    </View>
  );
}
