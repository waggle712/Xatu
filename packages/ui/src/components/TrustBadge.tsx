import { View } from 'react-native';
import { VerifiedIcon } from '../icons/TrustIcons.tsx';
import { useTheme } from '../ThemeProvider.tsx';
import { Text } from './Text.tsx';

/** Midnight-blue badge with the verified icon. Midnight blue is kept for facts Varor has checked. */
export function TrustBadge({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: theme.space[1],
        paddingHorizontal: theme.space[2],
        paddingVertical: 2,
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.midnightSoft,
      }}
    >
      <VerifiedIcon size={16} color={theme.colors.midnight} />
      <Text variant="caption" color="midnight" weight={600}>
        {label}
      </Text>
    </View>
  );
}
