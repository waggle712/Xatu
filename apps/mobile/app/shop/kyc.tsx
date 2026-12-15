import { canTransitionKyc, type KycView, submitKycSchema } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { BadgeCheck, Lock } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../../src/components/SimplePage';
import { ErrorState, LoadingState } from '../../src/components/States';
import { TextField } from '../../src/components/TextField';
import { Card, IconBubble, Tag } from '../../src/components/varor';
import { useKyc, useSubmitKyc } from '../../src/features/trust/api';
import { errorMessage } from '../../src/lib/errors';

/**
 * Seller KYC: PAN, bank account and (for food makers) FSSAI. The full PAN and account number go
 * straight to the API, which sends them to the verification partner and keeps only the last 4.
 * Nothing here is saved on the phone.
 */
export default function KycScreen() {
  const { t } = useTranslation();
  const kyc = useKyc();

  if (kyc.isPending) {
    return (
      <SimplePage title={t('v.trust.kyc.title')}>
        <LoadingState />
      </SimplePage>
    );
  }
  if (kyc.isError) {
    return (
      <SimplePage title={t('v.trust.kyc.title')}>
        <ErrorState message={errorMessage(kyc.error, t)} onRetry={() => void kyc.refetch()} />
      </SimplePage>
    );
  }
  return <KycForm kyc={kyc.data} />;
}

function KycForm({ kyc }: { kyc: KycView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const submit = useSubmitKyc();
  const [legalName, setLegalName] = useState(kyc.legalName ?? '');
  const [pan, setPan] = useState('');
  const [account, setAccount] = useState('');
  const [ifsc, setIfsc] = useState(kyc.bankIfsc ?? '');
  const [fssai, setFssai] = useState(kyc.fssaiNumber ?? '');
  const [fssaiUntil, setFssaiUntil] = useState(kyc.fssaiValidUntil ?? '');
  const editable = canTransitionKyc(kyc.status, 'submitted', 'seller');
  const input = {
    legalName: legalName.trim(),
    pan: pan.trim().toUpperCase(),
    bankAccountNumber: account.trim(),
    ifsc: ifsc.trim().toUpperCase(),
    ...(fssai.trim() ? { fssaiNumber: fssai.trim(), fssaiValidUntil: fssaiUntil.trim() } : {}),
  };
  const parsed = submitKycSchema.safeParse(input);
  const valid = parsed.success && (!kyc.fssaiRequired || !!input.fssaiNumber);
  const fieldError = (name: string) =>
    !parsed.success && (input as Record<string, unknown>)[name]
      ? (parsed.error.issues.find((i) => i.path[0] === name)?.message ?? null)
      : null;

  const send = () =>
    valid &&
    parsed.success &&
    submit.mutate(parsed.data, {
      // Never keep the full numbers in memory longer than needed.
      onSuccess: () => {
        setPan('');
        setAccount('');
      },
    });

  return (
    <SimplePage
      title={t('v.trust.kyc.title')}
      subtitle={t('v.trust.kyc.subtitle')}
      footer={
        editable ? (
          <Button
            label={t(kyc.status === 'not_started' ? 'v.trust.kyc.submit' : 'v.trust.kyc.resubmit')}
            disabled={!valid}
            loading={submit.isPending}
            onPress={send}
          />
        ) : undefined
      }
    >
      <Card
        tone={kyc.status === 'approved' ? 'sage' : 'warm'}
        style={{ flexDirection: 'row', gap: theme.space[3] }}
      >
        <IconBubble tone={kyc.status === 'approved' ? 'sage' : 'warm'}>
          <BadgeCheck size={22} color={theme.colors.brand} />
        </IconBubble>
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <Tag
            label={t(`v.trust.kyc.status.${kyc.status}`)}
            tone={kyc.status === 'approved' ? 'sage' : 'warm'}
          />
          <Text color="inkMuted">{t(`v.trust.kyc.statusBody.${kyc.status}`)}</Text>
          {kyc.rejectionReason ? (
            <Text variant="label">{t('v.trust.kyc.reason', { reason: kyc.rejectionReason })}</Text>
          ) : null}
          {kyc.panLast4 && kyc.bankLast4 ? (
            <Text variant="caption" color="inkMuted">
              {t('v.trust.kyc.onFile', { pan: kyc.panLast4, account: kyc.bankLast4 })}
            </Text>
          ) : null}
        </View>
      </Card>

      {editable ? (
        <>
          <TextField
            label={t('v.trust.kyc.legalName')}
            value={legalName}
            onChangeText={setLegalName}
            autoComplete="name"
            error={fieldError('legalName')}
          />
          <TextField
            label={t('v.trust.kyc.pan')}
            value={pan}
            onChangeText={setPan}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            maxLength={10}
            error={fieldError('pan')}
          />
          <TextField
            label={t('v.trust.kyc.account')}
            value={account}
            onChangeText={setAccount}
            keyboardType="number-pad"
            autoComplete="off"
            maxLength={18}
            error={fieldError('bankAccountNumber')}
          />
          <TextField
            label={t('v.trust.kyc.ifsc')}
            value={ifsc}
            onChangeText={setIfsc}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={11}
            error={fieldError('ifsc')}
          />
          {kyc.fssaiRequired ? (
            <>
              <Text variant="caption" color="inkMuted">
                {t('v.trust.kyc.fssaiNeeded')}
              </Text>
              <TextField
                label={t('v.trust.kyc.fssai')}
                value={fssai}
                onChangeText={setFssai}
                keyboardType="number-pad"
                maxLength={14}
                error={fieldError('fssaiNumber')}
              />
              <TextField
                label={t('v.trust.kyc.fssaiUntil')}
                value={fssaiUntil}
                onChangeText={setFssaiUntil}
                placeholder="2028-03-31"
                maxLength={10}
                error={fieldError('fssaiValidUntil')}
              />
            </>
          ) : null}
          <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'flex-start' }}>
            <Lock size={16} color={theme.colors.inkMuted} style={{ marginTop: 2 }} />
            <Text variant="caption" color="inkMuted" style={{ flex: 1 }}>
              {t('v.trust.kyc.privacy')}
            </Text>
          </View>
          {submit.error ? <Text color="critical">{errorMessage(submit.error, t)}</Text> : null}
        </>
      ) : null}
    </SimplePage>
  );
}
