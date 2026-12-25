import type { GiftView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Gift, Share2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Share, View } from 'react-native';
import { Block, Tag } from '../../components/varor';
import { useSlotText } from '../fulfilment/parts';

/** The sender's view of their gift (prompt 28): never the recipient's address. */
export function GiftStatusCard({ gift }: { gift: GiftView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const slotText = useSlotText();
  const tone =
    gift.status === 'confirmed' ? 'sage' : gift.status === 'cancelled' ? 'warm' : 'coral';
  return (
    <Block style={{ gap: theme.space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        <Gift size={20} color={theme.colors.brand} />
        <Text variant="heading" style={{ flex: 1 }}>
          {t('gift.forName', { name: gift.recipientName })}
        </Text>
        <Tag label={t(`gift.status.${gift.status}`)} tone={tone} />
      </View>
      {gift.status === 'confirmed' && gift.deliverySlot ? (
        <Text>{t('gift.arrives', { slot: slotText(gift.deliverySlot) })}</Text>
      ) : null}
      {gift.status === 'awaiting_recipient' ? (
        <>
          <Text color="inkMuted">{t('gift.waiting')}</Text>
          {gift.shareUrl ? (
            <Button
              variant="secondary"
              label={t('gift.shareLink')}
              icon={<Share2 size={18} color={theme.colors.brand} />}
              onPress={() =>
                void Share.share({
                  message: t('gift.shareMessage', { name: gift.recipientName, url: gift.shareUrl }),
                })
              }
            />
          ) : null}
        </>
      ) : null}
      <Text variant="caption" color="inkMuted">
        {t('gift.privacy')}
      </Text>
    </Block>
  );
}
