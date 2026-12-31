import { Text, Toggle, useTheme } from '@xatu/ui';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Children, type ReactNode, useContext } from 'react';
import { Pressable, View } from 'react-native';
import { Divider, PageInset } from './varor';

/** Rows that belong together on one white card, with an optional heading above it. */
export function MenuGroup({ title, children }: { title?: string; children: ReactNode }) {
  const theme = useTheme();
  const inset = useContext(PageInset);
  const rows = Children.toArray(children);
  if (rows.length === 0) return null;
  return (
    <View
      style={{
        marginHorizontal: theme.space[4] - inset,
        paddingTop: title ? theme.space[4] : theme.space[1],
        paddingBottom: theme.space[1],
        gap: theme.space[2],
      }}
    >
      {title ? (
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <View
        style={{
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.surfaceRaised,
          overflow: 'hidden',
        }}
      >
        {rows.map((row, i) => (
          <View key={i}>
            {i > 0 ? (
              <View style={{ paddingLeft: theme.space[4] }}>
                <Divider />
              </View>
            ) : null}
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Opens another page. */
export function MenuRow({
  icon: Icon,
  label,
  body,
  value,
  badge,
  onPress,
}: {
  icon?: LucideIcon;
  label: string;
  body?: string;
  /** What it is set to now. */
  value?: string;
  /** How many things wait behind it. */
  badge?: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, body, value, badge ? String(badge) : null]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[2],
        backgroundColor: pressed ? c.surface : 'transparent',
      })}
    >
      {Icon ? <Icon size={22} strokeWidth={1.9} color={c.brand} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={500}>{label}</Text>
        {body ? (
          <Text variant="caption" color="inkMuted">
            {body}
          </Text>
        ) : null}
      </View>
      {value ? <Text color="inkMuted">{value}</Text> : null}
      {badge ? <CountBadge count={badge} /> : null}
      <ChevronRight size={20} color={c.inkMuted} />
    </Pressable>
  );
}

/** How many things wait behind a button. */
export function CountBadge({ count }: { count: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        minWidth: 24,
        height: 24,
        borderRadius: 12,
        paddingHorizontal: 6,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.coral,
      }}
    >
      <Text variant="caption" weight={700} color="onCoral" maxFontSizeMultiplier={1.3}>
        {count > 99 ? '99+' : String(count)}
      </Text>
    </View>
  );
}

/** Turns one thing on or off, with a line on what that does. */
export function MenuToggle({
  label,
  body,
  value,
  onChange,
}: {
  label: string;
  body?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[2],
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={500}>{label}</Text>
        {body ? (
          <Text variant="caption" color="inkMuted">
            {body}
          </Text>
        ) : null}
      </View>
      <Toggle value={value} onChange={onChange} accessibilityLabel={label} />
    </View>
  );
}
