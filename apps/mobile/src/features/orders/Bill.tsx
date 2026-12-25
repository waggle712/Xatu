import { Text, useTheme } from '@xatu/ui';
import { View } from 'react-native';
import { Divider } from '../../components/varor';

/** The price breakdown: each amount on its own line, then the total. */
export function Bill({
  rows,
  total,
  note,
}: {
  rows: { label: string; value: string }[];
  total?: { label: string; value: string };
  note?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      {rows.map((r) => (
        <Line key={r.label} label={r.label} value={r.value} />
      ))}
      {total ? (
        <>
          <Divider />
          <View
            accessible
            accessibilityLabel={`${total.label}: ${total.value}`}
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              columnGap: theme.space[3],
              paddingTop: theme.space[1],
            }}
          >
            <Text variant="heading">{total.label}</Text>
            <Text variant="title">{total.value}</Text>
          </View>
        </>
      ) : null}
      {note ? (
        <Text variant="caption" color="inkMuted">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[3] }}
    >
      <Text color="inkMuted" style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Text>{value}</Text>
    </View>
  );
}
