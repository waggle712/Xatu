import { Button, fontFor, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackIcon } from '../../src/components/varor';
import { setWantsShop } from '../../src/features/auth/afterSignIn';
import { loginErrorMessage } from '../../src/features/auth/errors';
import { setPendingVerification } from '../../src/features/auth/pending';
import { useAuthMethods } from '../../src/features/auth/methods';
import type { OtpChannel } from '../../src/features/auth/phone-auth';
import { sendCode } from '../../src/features/auth/send';
import { localDigits, toIndianE164 } from '../../src/lib/phone';
import { useSession } from '../../src/store/session';

export default function PhoneScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const whatsapp = useAuthMethods().whatsapp;
  const { maker } = useLocalSearchParams<{ maker?: string }>();
  const [number, setNumber] = useState('');
  // Starts unticked: consent has to be the person's own action (DPDP).
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  useEffect(() => setWantsShop(maker === '1'), [maker]);

  const submit = async (channel: OtpChannel = whatsapp ? 'whatsapp' : 'sms') => {
    const phone = toIndianE164(number);
    if (!phone) {
      setError(t('phone.invalid'));
      return;
    }
    if (!agreed) {
      setError(t('login.phone.agreeFirst'));
      return;
    }
    if (sendingRef.current) return;
    setError(null);
    sendingRef.current = true;
    setSending(true);
    try {
      const { verification, fellBack } = await sendCode(phone, channel, language, {
        userChoice: channel === 'sms' && whatsapp,
      });
      setPendingVerification({ phone, verification, fellBack });
      router.push('/verify');
    } catch (err) {
      setError(loginErrorMessage(err, t));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const ready = agreed && number.length >= 10;
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ paddingHorizontal: theme.space[1] }}>
          <BackIcon />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            padding: theme.space[4],
            gap: theme.space[5],
          }}
        >
          <View style={{ gap: theme.space[1] }}>
            <Text variant="display" accessibilityRole="header">
              {t('v.phone.title')}
            </Text>
            <Text color="inkMuted">{t('phone.subtitle')}</Text>
          </View>
          <View style={{ gap: theme.space[2] }}>
            <Text variant="label">{t('phone.label')}</Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 60,
                borderRadius: theme.radius.md,
                borderWidth: 2,
                borderColor: error ? theme.colors.critical : theme.colors.brand,
                backgroundColor: theme.colors.surfaceRaised,
                paddingHorizontal: theme.space[4],
                gap: theme.space[3],
              }}
            >
              <Text variant="title">+91</Text>
              <View
                style={{
                  width: 1,
                  alignSelf: 'stretch',
                  marginVertical: 14,
                  backgroundColor: theme.colors.taupe,
                }}
              />
              <TextInput
                accessibilityLabel={t('phone.label')}
                value={number}
                onChangeText={(v) => {
                  setNumber(localDigits(v));
                  if (error) setError(null);
                }}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                maxLength={16}
                autoFocus
                placeholder="98765 43210"
                placeholderTextColor={theme.colors.taupe}
                onSubmitEditing={() => void submit()}
                style={{
                  flex: 1,
                  minHeight: 56,
                  fontSize: 20,
                  letterSpacing: 1,
                  color: theme.colors.ink,
                  fontFamily: fontFor(600, number),
                }}
              />
            </View>
            {error ? (
              <Text variant="label" color="critical" accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
          </View>
          <View>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreed }}
              onPress={() => {
                setAgreed(!agreed);
                setError(null);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[3],
                minHeight: 48,
              }}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: agreed ? theme.colors.marigold : theme.colors.surfaceRaised,
                  borderWidth: agreed ? 0 : 2,
                  borderColor: theme.colors.inkMuted,
                }}
              >
                {agreed ? (
                  <Check size={18} strokeWidth={3} color={theme.colors.onMarigold} />
                ) : null}
              </View>
              <Text style={{ flex: 1 }}>{t('v.phone.agree')}</Text>
            </Pressable>
            {/* Both can be read before agreeing. */}
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                columnGap: theme.space[4],
                paddingLeft: 26 + theme.space[3],
              }}
            >
              {(['terms', 'privacy'] as const).map((page) => (
                <Pressable
                  key={page}
                  accessibilityRole="link"
                  onPress={() => router.push(`/legal/${page}` as never)}
                  style={{ minHeight: 48, justifyContent: 'center' }}
                >
                  <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
                    {t(`v.phone.read.${page}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
        <View style={{ padding: theme.space[4], gap: theme.space[2] }}>
          <Button
            label={whatsapp ? t('login.phone.sendWhatsapp') : t('phone.send')}
            loading={sending}
            disabled={!ready}
            onPress={() => void submit()}
          />
          {whatsapp ? (
            <Button
              variant="secondary"
              label={t('login.phone.sendSms')}
              disabled={!ready || sending}
              onPress={() => void submit('sms')}
            />
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
