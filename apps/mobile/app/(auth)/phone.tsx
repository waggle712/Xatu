import { Button, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Send } from 'lucide-react-native';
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
import { BackIcon, VarorLogo } from '../../src/components/varor';
import { DEMO_IMAGES } from '../../src/demo/images';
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

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[4] }}>
            <View style={{ marginLeft: -8 }}>
              <BackIcon />
            </View>
            <View style={{ alignItems: 'center', gap: theme.space[3] }}>
              <VarorLogo height={110} />
              <Text variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
                {t('v.phone.title')}
              </Text>
              <Text color="inkMuted" style={{ textAlign: 'center', maxWidth: 300 }}>
                {t('phone.subtitle')}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 60,
                borderRadius: 999,
                borderWidth: 1.5,
                borderColor: error ? theme.colors.critical : theme.colors.line,
                backgroundColor: theme.colors.surfaceRaised,
                paddingHorizontal: theme.space[4],
                gap: theme.space[3],
              }}
            >
              <Text variant="heading">+91</Text>
              <View
                style={{
                  width: 1,
                  alignSelf: 'stretch',
                  marginVertical: 12,
                  backgroundColor: theme.colors.line,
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
                  fontFamily: 'HindMadurai_500Medium',
                }}
              />
            </View>
            {error ? (
              <Text color="critical" accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
            <Button
              label={whatsapp ? t('login.phone.sendWhatsapp') : t('phone.send')}
              icon={<Send size={18} color={theme.colors.onMarigold} />}
              loading={sending}
              disabled={!agreed || number.length < 10}
              onPress={() => void submit()}
            />
            {whatsapp ? (
              <Pressable
                accessibilityRole="button"
                disabled={!agreed || number.length < 10 || sending}
                onPress={() => void submit('sms')}
                style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text
                  variant="label"
                  color={!agreed || number.length < 10 ? 'taupe' : 'brand'}
                  style={{ textDecorationLine: 'underline', textAlign: 'center' }}
                >
                  {t('login.phone.sendSms')}
                </Text>
              </Pressable>
            ) : null}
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
                gap: theme.space[2],
                minHeight: 48,
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: agreed ? theme.colors.marigold : 'transparent',
                  borderWidth: agreed ? 0 : 1.5,
                  borderColor: theme.colors.taupe,
                }}
              >
                {agreed ? (
                  <Check size={16} strokeWidth={3} color={theme.colors.onMarigold} />
                ) : null}
              </View>
              <Text variant="caption" style={{ flex: 1 }}>
                {t('v.phone.agree')}
              </Text>
            </Pressable>
          </View>
          <Image
            source={DEMO_IMAGES['i-still-life-2']}
            style={{ width: '100%', flex: 1, minHeight: 180, marginTop: theme.space[4] }}
            contentFit="cover"
            contentPosition="top"
            accessible={false}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
