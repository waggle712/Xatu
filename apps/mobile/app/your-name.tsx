import { personNameSchema } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from '../src/components/BottomBar';
import { KeyboardRoom } from '../src/components/KeyboardRoom';
import { TextField } from '../src/components/TextField';
import { takeNextRoute } from '../src/features/auth/afterSignIn';
import { updateMe } from '../src/features/privacy/session';
import { errorMessage } from '../src/lib/errors';

/** Once, right after a new account's first sign-in. It can be left for later (Edit profile). */
export default function YourNameScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = personNameSchema.safeParse(name).success;

  const go = () => {
    const next = takeNextRoute();
    if (next) router.replace(next as never);
    else router.back();
  };
  const save = async () => {
    if (saving) return;
    if (!valid) {
      setError(t('v.profile.nameInvalid'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateMe({ name: name.trim() });
      go();
    } catch (err) {
      setError(errorMessage(err, t));
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <KeyboardRoom>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            padding: theme.space[4],
            paddingTop: theme.space[8],
            gap: theme.space[5],
          }}
        >
          <View style={{ gap: theme.space[1] }}>
            <Text variant="display" accessibilityRole="header">
              {t('v.yourName.title')}
            </Text>
            <Text color="inkMuted">{t('v.yourName.body')}</Text>
          </View>
          <TextField
            label={t('v.profile.name')}
            value={name}
            onChangeText={(v) => {
              setName(v);
              if (error) setError(null);
            }}
            autoFocus
            autoComplete="name"
            textContentType="name"
            autoCapitalize="words"
            returnKeyType="done"
            maxLength={60}
            onSubmitEditing={() => void save()}
            error={error}
          />
        </ScrollView>
        <BottomBar>
          <Button
            label={t('v.yourName.continue')}
            disabled={!name.trim()}
            loading={saving}
            onPress={() => void save()}
          />
          <Button
            variant="secondary"
            label={t('v.location.notNow')}
            disabled={saving}
            onPress={go}
          />
        </BottomBar>
      </KeyboardRoom>
    </SafeAreaView>
  );
}
