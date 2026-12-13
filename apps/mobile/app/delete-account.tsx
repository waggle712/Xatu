import { DELETION_COOLING_OFF_DAYS, type DeletionBlocker, formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { ErrorState, LoadingState } from '../src/components/States';
import { TextField } from '../src/components/TextField';
import { Card } from '../src/components/varor';
import { loginErrorMessage } from '../src/features/auth/errors';
import {
  type PendingVerification,
  sendVerificationCode,
  signOutOfFirebase,
} from '../src/features/auth/phone-auth';
import { requestDeletion, useDeletionStatus, useLegalInfo } from '../src/features/privacy/api';
import { errorMessage } from '../src/lib/errors';
import { formatIndianPhone, isOtpCode } from '../src/lib/phone';
import { useSession } from '../src/store/session';

const ORDER_BLOCKERS: string[] = [
  'open_orders',
  'open_shop_orders',
  'open_disputes',
  'refunds_in_progress',
];

type Step =
  | { kind: 'explain' }
  | { kind: 'code'; pending: PendingVerification }
  | { kind: 'done'; dueAt: string };

/**
 * Account deletion (prompt 21): lists what must finish first; otherwise explains the 30-day
 * cooling-off and what is kept, confirms with a fresh SMS code, and signs out.
 */
export default function DeleteAccountScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const user = useSession((s) => s.user);
  const status = useDeletionStatus();
  const years = useLegalInfo().data?.retentionYears ?? 8;
  const [step, setStep] = useState<Step>({ kind: 'explain' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      setStep({ kind: 'code', pending: await sendVerificationCode(user.phone) });
    } catch (err) {
      setError(loginErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (step.kind !== 'code') return;
    if (!isOtpCode(code)) return setError(t('verify.invalid'));
    setBusy(true);
    setError(null);
    try {
      const token = await step.pending.confirm(code);
      const { dueAt } = await requestDeletion(token);
      setStep({ kind: 'done', dueAt });
    } catch (err) {
      setError(
        err instanceof Error && err.name === 'WrongCodeError'
          ? loginErrorMessage(err, t)
          : errorMessage(err, t),
      );
      void status.refetch();
    } finally {
      setBusy(false);
    }
  };
  // Every session is already revoked on the server; this clears the phone.
  const finish = async () => {
    await signOutOfFirebase();
    await useSession.getState().signOut();
  };

  if (step.kind === 'done') {
    const date = new Date(step.dueAt).toLocaleDateString(
      i18n.language === 'ta' ? 'ta-IN' : 'en-IN',
      {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      },
    );
    return (
      <SimplePage
        title={t('v.privacy.delete.doneTitle')}
        footer={<Button label={t('v.privacy.delete.ok')} onPress={() => void finish()} />}
      >
        <Card tone="sage">
          <Text accessibilityLiveRegion="polite">{t('v.privacy.delete.done', { date })}</Text>
        </Card>
      </SimplePage>
    );
  }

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
          <Button
            label={t('v.privacy.delete.confirm')}
            loading={busy}
            onPress={() => void confirm()}
          />
        ) : (
          <Button
            variant="secondary"
            label={t('v.privacy.delete.sendCode', {
              phone: user ? formatIndianPhone(user.phone) : '',
            })}
            loading={busy}
            onPress={() => void sendCode()}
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
