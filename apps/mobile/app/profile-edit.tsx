import { useQueryClient } from '@tanstack/react-query';
import type { Me } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { TextField } from '../src/components/TextField';
import { toast } from '../src/components/Toast';
import { apiRequest } from '../src/lib/api';
import { errorMessage } from '../src/lib/errors';
import { formatIndianPhone } from '../src/lib/phone';
import { useSession } from '../src/store/session';

/** Edit your name. The phone number is your login, so it is shown but not editable here. */
export default function EditProfileScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const [name, setName] = useState(user?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim();
  const valid = trimmed.length >= 2 && trimmed.length <= 60;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const me = await apiRequest<Me>('/me', { method: 'PATCH', body: { name: trimmed } });
      useSession.setState({ user: me });
      qc.setQueryData(['me'], me);
      toast(t('v.profile.saved'));
      router.back();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SimplePage
      title={t('v.profile.edit')}
      subtitle={t('v.profile.editSubtitle')}
      footer={
        <Button
          label={t('v.save')}
          disabled={!valid}
          loading={saving}
          onPress={() => void save()}
        />
      }
    >
      <View style={{ alignItems: 'center', paddingVertical: theme.space[2] }}>
        <View
          style={{
            width: 96,
            height: 96,
            borderRadius: 48,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.marigold,
          }}
        >
          <Text variant="display" color="onMarigold">
            {(trimmed[0] ?? '🙂').toUpperCase()}
          </Text>
        </View>
      </View>
      <TextField
        label={t('v.profile.name')}
        value={name}
        onChangeText={setName}
        autoComplete="name"
        textContentType="name"
        maxLength={60}
        error={name && !valid ? t('v.profile.nameInvalid') : null}
      />
      <View style={{ gap: theme.space[2] }}>
        <Text variant="label" color="inkMuted">
          {t('profile.phone')}
        </Text>
        <Text variant="heading">{user ? formatIndianPhone(user.phone) : ''}</Text>
        <Text variant="caption" color="inkMuted">
          {t('v.profile.phoneNote')}
        </Text>
      </View>
      {error ? (
        <Text color="critical" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </SimplePage>
  );
}
