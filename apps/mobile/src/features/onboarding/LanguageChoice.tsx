import type { Language } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useSession } from '../../store/session';

/** Each language in its own letters first, so nobody needs to read the other one to find theirs. */
const LANGUAGES: { code: Language; own: string; other: string }[] = [
  { code: 'ta', own: 'தமிழ்', other: 'Tamil' },
  { code: 'en', own: 'English', other: 'ஆங்கிலம்' },
];

/** The two languages, the one in use marked. A tap changes the whole app at once. */
export function LanguageChoice() {
  const theme = useTheme();
  const c = theme.colors;
  const language = useSession((s) => s.language);
  const choose = useSession((s) => s.chooseLanguage);
  return (
    <View accessibilityRole="radiogroup" style={{ gap: theme.space[3] }}>
      {LANGUAGES.map((l) => {
        const on = l.code === language;
        return (
          <Pressable
            key={l.code}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${l.own}, ${l.other}`}
            onPress={() => void choose(l.code)}
            style={{
              minHeight: 84,
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[3],
              paddingHorizontal: theme.space[4],
              paddingVertical: theme.space[3],
              borderRadius: theme.radius.md,
              borderWidth: 2,
              borderColor: on ? c.brand : c.line,
              backgroundColor: on ? c.blush : c.surfaceRaised,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text variant="title">{l.own}</Text>
              <Text variant="label" weight={500} color="inkMuted">
                {l.other}
              </Text>
            </View>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: on ? 0 : 2,
                borderColor: c.taupe,
                backgroundColor: on ? c.marigold : 'transparent',
              }}
            >
              {on ? <Check size={18} strokeWidth={3} color={c.onMarigold} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
