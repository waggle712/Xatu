import { Button, Text, useTheme } from '@xatu/ui';
import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardRoom } from '../../src/components/KeyboardRoom';
import { toast } from '../../src/components/Toast';
import { BackIcon } from '../../src/components/varor';
import { DEMO_MODE, DEMO_OTP } from '../../src/demo/config';
import { decideAfterSignIn } from '../../src/features/auth/afterSignIn';
import { signInAgreed } from '../../src/features/auth/api';
import { loginErrorMessage } from '../../src/features/auth/errors';
import { getPendingVerification, setPendingVerification } from '../../src/features/auth/pending';
import type { OtpChannel } from '../../src/features/auth/phone-auth';
import { sendCode } from '../../src/features/auth/send';
import { AUTH_MODE } from '../../src/lib/config';
import { formatIndianPhone, isOtpCode } from '../../src/lib/phone';
import { useSession } from '../../src/store/session';

export default function VerifyScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const signIn = useSession((s) => s.signIn);
  const language = useSession((s) => s.language);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [focused, setFocused] = useState(true);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const busy = useRef(false); // set synchronously: state is stale between two quick calls
  const sendingRef = useRef(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  // Kept by the page itself: it is still drawn for a moment after the code was right, and without
  // this it would then send the person to the phone page instead of back to where they were.
  const [pending, setPending] = useState(getPendingVerification);
  const [left, setLeft] = useState(pending?.verification.resendInSeconds ?? 30);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);

  if (!pending) return <Redirect href="/phone" />;
  const whatsapp = pending.verification.channel === 'whatsapp';

  const submit = async (value = code) => {
    if (busy.current) return;
    if (!isOtpCode(value)) {
      setError(whatsapp ? t('login.verify.invalidWhatsapp') : t('verify.invalid'));
      return;
    }
    busy.current = true;
    setError(null);
    setVerifying(true);
    try {
      const credential = await pending.verification.confirm(value);
      const session = await signInAgreed({ ...credential, language, deviceName: 'phone' });
      setPendingVerification(null);
      decideAfterSignIn(session);
      await signIn(session); // the root layout switches to the tabs
      if (session.deletionCancelled) toast(t('v.privacy.cancelled'));
    } catch (err) {
      busy.current = false;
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
  const sendAgain = async (channel: OtpChannel) => {
    if (sendingRef.current || busy.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      await doSendAgain(channel);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };
  const doSendAgain = async (channel: OtpChannel) => {
    let next;
    try {
      next = await sendCode(pending.phone, channel, language, {
        userChoice: channel === 'sms' && whatsapp,
      });
    } catch (err) {
      setError(loginErrorMessage(err, t));
      return;
    }
    if (busy.current) return; // signed in (or confirming) meanwhile: keep that state
    const resentCode = { phone: pending.phone, ...next };
    setPendingVerification(resentCode);
    setPending(resentCode);
    setLeft(next.verification.resendInSeconds);
    setCode('');
    setError(null);
    setResent(true);
  };

  const demo = !whatsapp && (AUTH_MODE === 'dev' || DEMO_MODE);
  const note = pending.fellBack
    ? t('login.verify.fellBack')
    : demo
      ? t('v.verify.demoHint', { code: DEMO_OTP })
      : resent
        ? t('v.verify.sent')
        : null;
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <KeyboardRoom>
        <View style={{ paddingHorizontal: theme.space[1] }}>
          <BackIcon />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, padding: theme.space[4], gap: theme.space[5] }}
        >
          <View>
            <Text variant="display" accessibilityRole="header">
              {t('v.verify.title')}
            </Text>
            <Text color="inkMuted" style={{ marginTop: theme.space[1] }}>
              {whatsapp ? t('login.verify.sentWhatsapp') : t('v.verify.sentTo')}
            </Text>
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                columnGap: theme.space[3],
              }}
            >
              <Text variant="heading">{formatIndianPhone(pending.phone)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('verify.changeNumber')}
                onPress={() => router.back()}
                style={{ minHeight: 48, justifyContent: 'center' }}
              >
                <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
                  {t('v.verify.edit')}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={{ gap: theme.space[3] }}>
            <Pressable accessible={false} onPress={() => input.current?.focus()}>
              <Animated.View style={[{ flexDirection: 'row', gap: theme.space[2] }, shakeStyle]}>
                {Array.from({ length: 6 }, (_, i) => {
                  const active = focused && i === Math.min(code.length, 5);
                  return (
                    <View
                      key={i}
                      style={{
                        flex: 1,
                        maxWidth: 56,
                        height: 60,
                        borderRadius: theme.radius.md,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: 2,
                        borderColor: error
                          ? theme.colors.critical
                          : active || code[i]
                            ? theme.colors.brand
                            : theme.colors.line,
                        backgroundColor: theme.colors.surfaceRaised,
                      }}
                    >
                      <Text variant="display" maxFontSizeMultiplier={1.2}>
                        {code[i] ?? ''}
                      </Text>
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
              <Text variant="label" color="critical" accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : note ? (
              <Text variant="label" color="midnight" accessibilityLiveRegion="polite">
                {note}
              </Text>
            ) : null}
          </View>

          <View>
            <Text color="inkMuted">{t('v.verify.noCode')}</Text>
            {left > 0 ? (
              <Text variant="label" style={{ minHeight: 48, paddingVertical: 14 }}>
                {t('v.verify.resendIn', { time: `00:${String(left).padStart(2, '0')}` })}
              </Text>
            ) : (
              <>
                <LinkButton
                  label={t('v.verify.resend')}
                  disabled={sending}
                  onPress={() => void sendAgain(pending.verification.channel)}
                />
                {whatsapp ? (
                  <LinkButton
                    label={t('login.verify.sendBySms')}
                    disabled={sending}
                    onPress={() => void sendAgain('sms')}
                  />
                ) : null}
              </>
            )}
          </View>
        </ScrollView>
        <View style={{ padding: theme.space[4] }}>
          <Button
            label={t('v.verify.continue')}
            loading={verifying}
            disabled={code.length !== 6}
            onPress={() => void submit()}
          />
        </View>
      </KeyboardRoom>
    </SafeAreaView>
  );
}

function LinkButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 48, justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}
    >
      <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
        {label}
      </Text>
    </Pressable>
  );
}
