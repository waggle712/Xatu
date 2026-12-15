import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../../src/components/BackButton';
import { EmptyState } from '../../src/components/States';
import { useServerFlag } from '../../src/features/flags/api';
import { Thread } from '../../src/features/shopchat/Thread';

export default function MessageThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const enabled = useServerFlag('shop_chat');
  if (!enabled)
    return (
      <SafeAreaView style={{ flex: 1, padding: 16 }}>
        <BackButton />
        <EmptyState title={t('shopChat.offTitle')} body={t('shopChat.offBody')} />
      </SafeAreaView>
    );
  return <Thread conversationId={id} />;
}
