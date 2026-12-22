import { DELETION_COOLING_OFF_DAYS, type DeletionBlocker, formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { ErrorState, LoadingState } from '../src/components/States';
import { TextField } from '../src/components/TextField';
import { Card } from '../src/components/varor';
import { loginErrorMessage } from '../src/features/auth/errors';
import { useAuthMethods } from '../src/features/auth/methods';
import { sendCode } from '../src/features/auth/send';
import {
  CodeExpiredError,
  type OtpChannel,
  type PendingVerification,
  signOutOfFirebase,
  WrongCodeError,
} from '../src/features/auth/phone-auth';
import { requestDeletion, useDeletionStatus, useLegalInfo } from '../src/features/privacy/api';
import { setScheduledDeletion } from '../src/features/privacy/scheduled';
import { ApiRequestError } from '../src/lib/api';
import { errorMessage } from '../src/lib/errors';
import { formatIndianPhone, isOtpCode } from '../src/lib/phone';
import { useSession } from '../src/store/session';

const ORDER_BLOCKERS: string[] = [
  'open_orders',
  'open_shop_orders',
  'open_disputes',
  'refunds_in_progress',
];

type Step = { kind: 'explain' } | { kind: 'code'; pending: PendingVerification; fellBack: boolean };

/**
 * Account deletion (prompt 21): lists what must finish first; otherwise explains the 30-day
 * cooling-off and what is kept, confirms with a fresh SMS code, and signs out.
 */
export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const user = useSession((s) => s.user);
  const language = useSession((s) => s.language);
  const whatsappOn = useAuthMethods().whatsapp;
  const status = useDeletionStatus();
  const years = useLegalInfo().data?.retentionYears ?? 8;
  const [step, setStep] = useState<Step>({ kind: 'explain' });
  const [code, setCode] = useState('');
  const [left, setLeft] = useState(0);
  const sendingRef = useRef(false);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (channel: OtpChannel) => {
    if (!user || sendingRef.current) return;
    sendingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const { verification, fellBack } = await sendCode(user.phone, channel, language, {
        userChoice: channel === 'sms' && whatsappOn,
      });
      setStep({ kind: 'code', pending: verification, fellBack });
      setCode('');
      setLeft(verification.resendInSeconds);
    } catch (err) {
      setError(loginErrorMessage(err, t));
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (step.kind !== 'code') return;
    if (!isOtpCode(code)) return setError(t('verify.invalid'));
    setBusy(true);
    setError(null);
    try {
      const credential = await step.pending.confirm(code);
      const { dueAt } = await requestDeletion(credential);
      // Accepted: every session is already revoked on the server. Sign out here no matter
      // what (clears the cache, so nothing polls with a dead token), then show the date
      // outside the signed-in screens.
      setScheduledDeletion(dueAt);
      await signOutOfFirebase().catch(() => undefined);
      // signOut drops the tokens before anything that can fail.
      await useSession
        .getState()
        .signOut()
        .catch(() => undefined);
      setTimeout(() => router.replace('/deletion-scheduled' as never), 0);
    } catch (err) {
      setError(
        err instanceof WrongCodeError ||
          err instanceof CodeExpiredError ||
          (err instanceof ApiRequestError && err.code.startsWith('otp_'))
          ? loginErrorMessage(err, t)
          : errorMessage(err, t),
      );
      void status.refetch();
    } finally {
      setBusy(false);
    }
  };
  const blockers = status.data?.blockers ?? [];
  const footer =
    status.data && blockers.length === 0 ? (
      <View style={{ gap: theme.space[2] }}>
        {error ? (
          <Text color="critical" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        {step.kind === 'code' ? (
          <>
            <Button
              label={t('v.privacy.delete.confirm')}
              loading={busy}
              onPress={() => void confirm()}
            />
            {left <= 0 ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void send(step.pending.channel)}
                style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
                  {t('v.verify.resend')}
                </Text>
              </Pressable>
            ) : null}
            {left <= 0 && step.pending.channel === 'whatsapp' ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void send('sms')}
                style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
                  {t('login.verify.sendBySms')}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <Button
            variant="secondary"
            label={t('v.privacy.delete.sendCode', {
              phone: user ? formatIndianPhone(user.phone) : '',
            })}
            loading={busy}
            onPress={() => void send(whatsappOn ? 'whatsapp' : 'sms')}
          />
        )}
      </View>
    ) : undefined;

  return (
    <SimplePage
      title={t('v.privacy.delete.title')}
      subtitle={t('v.privacy.delete.subtitle')}
      footer={footer}
    >
      {status.isPending ? (
        <LoadingState lines={3} />
      ) : status.error ? (
        <ErrorState message={errorMessage(status.error, t)} onRetry={() => void status.refetch()} />
      ) : blockers.length > 0 ? (
        <Card tone="warm" style={{ gap: theme.space[2] }}>
          <Text variant="heading">{t('v.privacy.delete.blockedTitle')}</Text>
          {blockers.map((b) => (
            <Text key={b.kind}>• {blockerText(b, t)}</Text>
          ))}
          {blockers.some((b) => ORDER_BLOCKERS.includes(b.kind)) ? (
            <Button
              variant="tonal"
              size="small"
              label={t('v.privacy.delete.seeOrders')}
              onPress={() => router.push('/orders')}
            />
          ) : null}
        </Card>
      ) : (
        <>
          <Card style={{ gap: theme.space[2] }}>
            <Text variant="heading">{t('v.privacy.delete.whatHappens')}</Text>
            <Text>• {t('v.privacy.delete.step1')}</Text>
            <Text>• {t('v.privacy.delete.step2', { days: DELETION_COOLING_OFF_DAYS })}</Text>
            <Text>• {t('v.privacy.delete.step3', { years })}</Text>
          </Card>
          {step.kind === 'code' && step.pending.channel === 'whatsapp' && user ? (
            <Text color="inkMuted">
              {t('login.verify.sentWhatsapp')} {formatIndianPhone(user.phone)}
            </Text>
          ) : null}
          {step.kind === 'code' && step.fellBack ? (
            <Text color="inkMuted" accessibilityLiveRegion="polite">
              {t('login.verify.fellBack')}
            </Text>
          ) : null}
          {step.kind === 'code' ? (
            <TextField
              label={t('v.privacy.delete.codeLabel')}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              autoFocus
            />
          ) : null}
        </>
      )}
    </SimplePage>
  );
}

function blockerText(b: DeletionBlocker, t: TFunction): string {
  if (b.kind === 'payout_pending') {
    return t('v.privacy.delete.blocker.payout_pending', {
      amount: formatPaise(Number(b.amountPaise ?? 0)),
    });
  }
  return t(`v.privacy.delete.blocker.${b.kind}`, { count: b.count });
}
