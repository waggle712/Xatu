import { formatPaise, type StartPayment } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import {
  Building2,
  CheckCircle2,
  Circle,
  CreditCard,
  FlaskConical,
  Smartphone,
  X,
} from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { VarorLogo } from '../../components/varor';
import { demoCompletePayment } from '../../demo/server';
import type { CheckoutResult } from './checkout';

interface SheetState {
  start: StartPayment | null;
  resolve: ((r: CheckoutResult) => void) | null;
  open: (start: StartPayment) => Promise<CheckoutResult>;
  finish: (r: CheckoutResult) => void;
}

const useSheet = create<SheetState>((set, get) => ({
  start: null,
  resolve: null,
  open: (start) => new Promise((resolve) => set({ start, resolve })),
  finish: (r) => {
    get().resolve?.(r);
    set({ start: null, resolve: null });
  },
}));

/** Demo builds use this in place of Razorpay Checkout. Nothing is charged. */
export const openDemoPaymentSheet = (start: StartPayment) => useSheet.getState().open(start);

type Method = 'upi' | 'card' | 'netbanking';

/** A pretend payment sheet, mounted once at the root. Clearly marked as a test. */
export function DemoPaymentSheet() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { start, finish } = useSheet();
  const [method, setMethod] = useState<Method>('upi');
  const [busy, setBusy] = useState(false);
  if (!start) return null;

  const complete = (success: boolean) => {
    setBusy(true);
    setTimeout(() => {
      demoCompletePayment(start.paymentId, success);
      void Haptics.notificationAsync(
        success ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
      ).catch(() => undefined);
      setBusy(false);
      finish(success ? 'closed_after_success' : 'failed');
    }, 1200);
  };
  const methods: { key: Method; icon: typeof Smartphone; label: string; hint: string }[] = [
    { key: 'upi', icon: Smartphone, label: t('v.pay.upi'), hint: t('v.pay.upiHint') },
    { key: 'card', icon: CreditCard, label: t('v.pay.card'), hint: t('v.pay.cardHint') },
    {
      key: 'netbanking',
      icon: Building2,
      label: t('v.pay.netbanking'),
      hint: t('v.pay.netbankingHint'),
    },
  ];

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!busy) finish('cancelled');
      }}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.colors.scrim }}>
        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: theme.radius.xl,
            borderTopRightRadius: theme.radius.xl,
            padding: theme.space[4],
            paddingBottom: insets.bottom + theme.space[4],
            gap: theme.space[4],
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <VarorLogo layout="row" height={32} />
            <View style={{ flex: 1 }} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('v.close')}
              disabled={busy}
              onPress={() => finish('cancelled')}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={24} color={theme.colors.ink} />
            </Pressable>
          </View>
          <View
            style={{
              flexDirection: 'row',
              gap: theme.space[2],
              alignItems: 'center',
              padding: theme.space[3],
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.coralSoft,
            }}
          >
            <FlaskConical size={18} color={theme.colors.critical} />
            <Text variant="caption" style={{ flex: 1, color: theme.colors.critical }}>
              {t('v.pay.testBanner')}
            </Text>
          </View>
          <View style={{ gap: 2 }}>
            <Text variant="caption" color="inkMuted">
              {t('v.pay.orderCode', { code: start.orderCode })}
            </Text>
            <Text variant="display">{formatPaise(start.amountPaise)}</Text>
          </View>
          <View style={{ gap: theme.space[2] }} accessibilityRole="radiogroup">
            {methods.map((m) => {
              const on = m.key === method;
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setMethod(m.key)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space[3],
                    minHeight: 60,
                    paddingHorizontal: theme.space[4],
                    borderRadius: theme.radius.md,
                    borderWidth: on ? 1.5 : 1,
                    borderColor: on ? theme.colors.brand : theme.colors.line,
                    backgroundColor: on ? theme.colors.sageSoft : theme.colors.surfaceRaised,
                  }}
                >
                  <m.icon size={22} color={theme.colors.brand} />
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{m.label}</Text>
                    <Text variant="caption" color="inkMuted">
                      {m.hint}
                    </Text>
                  </View>
                  {on ? (
                    <CheckCircle2 size={22} color={theme.colors.brand} />
                  ) : (
                    <Circle size={22} color={theme.colors.taupe} />
                  )}
                </Pressable>
              );
            })}
          </View>
          <Button
            label={t('v.pay.payNow', { amount: formatPaise(start.amountPaise) })}
            loading={busy}
            onPress={() => complete(true)}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => complete(false)}
            style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text variant="label" color="critical">
              {t('v.pay.simulateFail')}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
