import { fontFor, Text, useTheme } from '@xatu/ui';
import { type ReactNode, useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

interface Props extends TextInputProps {
  label: string;
  error?: string | null;
  /** A short line under the box, for example what is allowed. An error takes its place. */
  hint?: string;
  prefix?: ReactNode;
}

export function TextField({
  label,
  error,
  hint,
  prefix,
  style,
  defaultValue,
  onFocus,
  onBlur,
  onChangeText,
  ...rest
}: Props) {
  const theme = useTheme();
  // Starting text only. React Native writes a changed defaultValue over what is being typed, so an
  // autosave answer would wipe the newest words. To load new text, give the field a new key.
  const [startText] = useState(defaultValue);
  const [typed, setTyped] = useState<string | undefined>(undefined);
  const [focused, setFocused] = useState(false);
  // The font follows what is in the box (or its placeholder): Figtree has no Tamil letters.
  const shown = (rest.value ?? typed ?? startText) || rest.placeholder;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      <View
        style={[
          styles.box,
          {
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: error
              ? theme.colors.critical
              : focused
                ? theme.colors.brand
                : theme.colors.line,
            paddingHorizontal: theme.space[4],
            gap: theme.space[2],
          },
        ]}
      >
        {prefix}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={theme.colors.inkMuted}
          selectionColor={theme.colors.brandFill}
          style={[
            styles.input,
            { color: theme.colors.ink, fontFamily: fontFor(500, shown), fontSize: 16 },
            style,
          ]}
          defaultValue={startText}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          onChangeText={(text) => {
            setTyped(text);
            onChangeText?.(text);
          }}
          {...rest}
        />
      </View>
      {error ? (
        <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="inkMuted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 54, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minHeight: 51 },
});
