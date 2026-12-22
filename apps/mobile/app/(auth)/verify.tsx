import { Button, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { ArrowRight, MessageSquareText, Pencil } from 'lucide-react-native';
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
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toast } from '../../src/components/Toast';
import { BackIcon, VarorLogo } from '../../src/components/varor';
import { DEMO_MODE, DEMO_OTP } from '../../src/demo/config';
import { DEMO_IMAGES } from '../../src/demo/images';
import { decideAfterSignIn } from '../../src/features/auth/afterSignIn';
import { createSession } from '../../src/features/auth/api';
import { loginErrorMessage } from '../../src/features/auth/errors';
import { getPendingVerification, setPendingVerification } from '../../src/features/auth/pending';
import { sendVerificationCode } from '../../src/features/auth/phone-auth';
import { AUTH_MODE } from '../../src/lib/config';
import { formatIndianPhone, isOtpCode } from '../../src/lib/phone';
import { useSession } from '../../src/store/session';

const RESEND_AFTER = 30;

export default function VerifyScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const signIn = useSession((s) => s.signIn);
  const language = useSession((s) => s.language);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [left, setLeft] = useState(RESEND_AFTER);
  const [focused, setFocused] = useState(true);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const pending = getPendingVerification();
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);

  if (!pending) return <Redirect href="/phone" />;

  const submit = async (value = code) => {
    if (!isOtpCode(value)) {
      setError(t('verify.invalid'));
      return;
    }
    setError(null);
    setVerifying(true);
    try {
      const firebaseIdToken = await pending.verification.confirm(value);
      const session = await createSession({ firebaseIdToken, language, deviceName: 'phone' });
      setPendingVerification(null);
      decideAfterSignIn(session.isNewUser);
      await signIn(session); // the root layout switches to the tabs
      if (session.deletionCancelled) toast(t('v.privacy.cancelled'));
    } catch (err) {
      setError(loginErrorMessage(err, t));
      setVerifying(false);
      shake.value = withSequence(
        withTiming(-10, { duration: 50 }),
        withTiming(10, { duration: 50 }),
        withTiming(-6, { duration: 50 }),
        withTiming(0, { duration: 50 }),
      );
    }
  };
  const resend = async () => {
    try {
      const verification = await sendVerificationCode(pending.phone);
      setPendingVerification({ phone: pending.phone, verification });
      setLeft(RESEND_AFTER);
      setCode('');
    } catch (err) {
      setError(loginErrorMessage(err, t));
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
            <View style={{ alignItems: 'center', gap: theme.space[2] }}>
              <VarorLogo height={96} />
              <Text variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
                {t('v.verify.title')}
              </Text>
              <Text color="inkMuted" style={{ textAlign: 'center' }}>
                {t('v.verify.sentTo')}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
                <Text variant="heading">{formatIndianPhone(pending.phone)}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('verify.changeNumber')}
                  onPress={() => router.back()}
                  style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4 }}
                >
                  <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
                    {t('v.verify.edit')}
                  </Text>
                  <Pencil size={14} color={theme.colors.brand} />
                </Pressable>
              </View>
            </View>

            <Pressable accessible={false} onPress={() => input.current?.focus()}>
              <Animated.View
                style={[
                  { flexDirection: 'row', justifyContent: 'center', gap: theme.space[2] },
                  shakeStyle,
                ]}
              >
                {Array.from({ length: 6 }, (_, i) => {
                  const active = focused && i === Math.min(code.length, 5);
                  return (
                    <View
                      key={i}
                      style={{
                        width: 48,
                        height: 58,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: active ? 2 : 1.5,
                        borderColor: error
                          ? theme.colors.critical
                          : active
                            ? theme.colors.brand
                            : theme.colors.line,
                        backgroundColor: theme.colors.surfaceRaised,
                      }}
                    >
                      <Text variant="title">{code[i] ?? ''}</Text>
                    </View>
                  );
                })}
              </Animated.View>
              <TextInput
                ref={input}
                value={code}
                accessibilityLabel={t('verify.label')}
                onChangeText={(v) => {
                  const digits = v.replace(/\D/g, '').slice(0, 6);
                  setCode(digits);
                  if (error) setError(null);
                  if (digits.length === 6) void submit(digits);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                // No maxLength: a pasted "123 456" would be cut before the space is removed.
                autoFocus
                caretHidden
                style={{ position: 'absolute', opacity: 0.01, width: '100%', height: '100%' }}
              />
            </Pressable>

            {error ? (
              <Text
                color="critical"
                style={{ textAlign: 'center' }}
                accessibilityLiveRegion="polite"
              >
                {error}
              </Text>
            ) : (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: theme.space[2],
                  padding: theme.space[3],
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.sageSoft,
                }}
              >
                <MessageSquareText size={18} color={theme.colors.brand} />
                <Text variant="caption" color="brand">
                  {AUTH_MODE === 'dev' || DEMO_MODE
                    ? t('v.verify.demoHint', { code: DEMO_OTP })
                    : t('v.verify.sent')}
                </Text>
              </View>
            )}
            <Text variant="label" style={{ textAlign: 'center' }}>
              {left > 0
                ? t('v.verify.resendIn', { time: `00:${String(left).padStart(2, '0')}` })
                : ' '}
            </Text>
            <Button
              label={t('v.verify.continue')}
              trailingIcon={<ArrowRight size={22} color={theme.colors.onMarigold} />}
              loading={verifying}
              disabled={code.length !== 6}
              onPress={() => void submit()}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
              <Text variant="caption" color="inkMuted">
                {t('v.verify.noCode')}{' '}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={left > 0}
                onPress={() => void resend()}
                style={{ minHeight: 48, justifyContent: 'center' }}
              >
                <Text
                  variant="label"
                  color={left > 0 ? 'taupe' : 'brand'}
                  style={{ textDecorationLine: 'underline' }}
                >
                  {t('v.verify.resend')}
                </Text>
              </Pressable>
            </View>
          </View>
          <Image
            source={DEMO_IMAGES['i-still-life-3']}
            style={{ width: '100%', flex: 1, minHeight: 160, marginTop: theme.space[2] }}
            contentFit="cover"
            contentPosition="top"
            accessible={false}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
