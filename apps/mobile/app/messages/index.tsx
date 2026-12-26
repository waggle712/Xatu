import { useTheme } from '@xatu/ui';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { EmptyState, OfflineBanner } from '../../src/components/States';
import { useServerFlag } from '../../src/features/flags/api';
import { ConversationList } from '../../src/features/shopchat/ConversationList';

/** Messages inbox. `?role=seller` is the shop's inbox; otherwise the buyer's chats with shops. */
export default function MessagesScreen() {
  const { role } = useLocalSearchParams<{ role?: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useServerFlag('shop_chat');
  const seller = role === 'seller';
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View
        style={{
          flex: 1,
          paddingHorizontal: theme.space[4],
          paddingBottom: theme.space[4],
          gap: theme.space[3],
        }}
      >
        <ScreenHeader title={t(seller ? 'shopChat.shopInboxTitle' : 'shopChat.inboxTitle')} />
        <OfflineBanner />
        {enabled ? (
          <View style={{ flex: 1 }}>
            <ConversationList role={seller ? 'seller' : 'buyer'} />
          </View>
        ) : (
          <EmptyState title={t('shopChat.offTitle')} body={t('shopChat.offBody')} />
        )}
      </View>
    </SafeAreaView>
  );
}
