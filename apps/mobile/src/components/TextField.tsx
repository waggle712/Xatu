import { Text, useTheme } from '@xatu/ui';
import { type ReactNode, useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

interface Props extends TextInputProps {
  label: string;
  error?: string | null;
  prefix?: ReactNode;
}

export function TextField({ label, error, prefix, style, defaultValue, ...rest }: Props) {
  const theme = useTheme();
  // Starting text only. React Native writes a changed defaultValue over what is being typed, so an
  // autosave answer would wipe the newest words. To load new text, give the field a new key.
  const [startText] = useState(defaultValue);
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="label" color="inkMuted">
        {label}
      </Text>
      <View
        style={[
          styles.box,
          {
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: error ? theme.colors.critical : theme.colors.line,
            paddingHorizontal: theme.space[4],
            gap: theme.space[2],
          },
        ]}
      >
        {prefix}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={theme.colors.inkMuted}
          style={[
            styles.input,
            { color: theme.colors.ink, fontFamily: 'HindMadurai_500Medium', fontSize: 18 },
            style,
          ]}
          defaultValue={startText}
          {...rest}
        />
      </View>
      {error ? (
        <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 56, borderWidth: 1, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minHeight: 54 },
});
