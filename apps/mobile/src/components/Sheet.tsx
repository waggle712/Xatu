import { Text, useTheme } from '@xatu/ui';
import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from './varor';

/** A panel from the bottom of the screen. The back key, the X and a tap outside all close it. */
export function Sheet({
  title,
  body,
  onClose,
  footer,
  children,
  testID,
}: {
  title: string;
  body?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  return (
    <Modal
      testID={testID}
      visible
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: 'flex-end' }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Tapping outside leaves too; the X is what screen readers use. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: theme.colors.scrim,
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight: '88%',
            backgroundColor: theme.colors.surfaceRaised,
            borderTopLeftRadius: theme.radius.xl,
            borderTopRightRadius: theme.radius.xl,
            paddingTop: theme.space[2],
            paddingBottom: Math.max(insets.bottom, theme.space[4]),
            paddingHorizontal: theme.space[4],
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: 56,
              marginRight: -12,
            }}
          >
            <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
              {title}
            </Text>
            <IconButton
              label={t('v.close')}
              icon={<X size={24} strokeWidth={2} color={theme.colors.ink} />}
              onPress={onClose}
            />
          </View>
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: theme.space[3], paddingBottom: theme.space[4] }}
            alwaysBounceVertical={false}
            keyboardShouldPersistTaps="handled"
          >
            {body ? <Text color="inkMuted">{body}</Text> : null}
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
