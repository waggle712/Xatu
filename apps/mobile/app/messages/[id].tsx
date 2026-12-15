import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../../src/components/BackButton';
import { EmptyState } from '../../src/components/States';
import { useServerFlag } from '../../src/features/flags/api';
import { UUID } from '../../src/features/shopchat/api';
import { Thread } from '../../src/features/shopchat/Thread';

export default function MessageThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const enabled = useServerFlag('shop_chat');
  // The id comes from a link or a push: anything but a uuid is "not found", with no request.
  if (!enabled || !UUID.test(String(id)))
    return (
      <SafeAreaView style={{ flex: 1, padding: 16 }}>
        <BackButton />
        <EmptyState
          title={t(enabled ? 'shopChat.goneTitle' : 'shopChat.offTitle')}
          body={t(enabled ? 'shopChat.goneBody' : 'shopChat.offBody')}
        />
      </SafeAreaView>
    );
  return <Thread key={id} conversationId={id} />;
}
