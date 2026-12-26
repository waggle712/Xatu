import {
  createReportSchema,
  MAX_REPORT_DETAILS,
  REPORT_REASONS,
  type ReportReason,
  parseShareLink,
} from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Circle } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { EmptyState } from '../src/components/States';
import { TextField } from '../src/components/TextField';
import { useServerFlag } from '../src/features/flags/api';
import { useReport, useSocialEnabled } from '../src/features/social/api';
import { track } from '../src/lib/analytics';
import { errorMessage } from '../src/lib/errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What can be wrong with something a person wrote: nothing there is for sale. */
const WORDS_REASONS: readonly ReportReason[] = ['offensive', 'scam', 'other'];

/**
 * Report a listing (?productId=), a shop (?handle=), a reel (?reelId=), a comment under one
 * (?commentId=) or a shop-chat conversation (?conversationId=). The target comes from route params, so it is checked like an
 * incoming link before anything is sent.
 */
export default function ReportScreen() {
  const params = useLocalSearchParams<{
    productId?: string;
    handle?: string;
    conversationId?: string;
    reelId?: string;
    commentId?: string;
  }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const socialEnabled = useSocialEnabled();
  const shopChat = useServerFlag('shop_chat');
  const reels = useServerFlag('reels');
  const parsed = params.productId
    ? parseShareLink(`/p/${params.productId}`)
    : params.handle
      ? parseShareLink(`/s/${params.handle}`)
      : params.reelId
        ? parseShareLink(`/r/${params.reelId}`)
        : null;
  // Products, shops, reels and shop-chat conversations can be reported here.
  const conversationId =
    params.conversationId && UUID.test(params.conversationId) ? params.conversationId : null;
  const commentId = params.commentId && UUID.test(params.commentId) ? params.commentId : null;
  const target = conversationId
    ? ({ type: 'conversation', id: conversationId } as const)
    : commentId
      ? ({ type: 'reel_comment', id: commentId } as const)
      : parsed && parsed.type !== 'group'
        ? parsed
        : null;
  // A shop-chat report depends on shop chat alone, a reel on reels; listings and shops on
  // social + catalog.
  const enabled =
    target?.type === 'conversation'
      ? shopChat
      : target?.type === 'reel' || target?.type === 'reel_comment'
        ? reels
        : socialEnabled;
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sent, setSent] = useState<null | { already: boolean }>(null);
  const report = useReport();

  if (!enabled || !target) {
    return (
      <SimplePage title={t('social.reportTitle')}>
        <EmptyState
          title={t('catalog.page.notAvailable')}
          body={t('catalog.page.notAvailableBody')}
        />
      </SimplePage>
    );
  }

  const words = target.type === 'conversation' || target.type === 'reel_comment';
  const apiTarget =
    target.type === 'shop'
      ? { type: 'shop' as const, handle: target.handle }
      : { type: target.type, id: target.id };
  const input = { target: apiTarget, reason, details: details.trim() || undefined };
  const valid = reason !== null && createReportSchema.safeParse(input).success;

  if (sent) {
    return (
      <SimplePage title={t('social.reportTitle')}>
        <View style={{ alignItems: 'center', gap: theme.space[4], paddingTop: theme.space[6] }}>
          <CheckCircle2 size={48} strokeWidth={1.5} color={theme.colors.sage} />
          <Text variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>
            {t(sent.already ? 'social.reportAlready' : 'social.reportThanks')}
          </Text>
          <Text color="inkMuted" style={{ textAlign: 'center' }}>
            {t('social.reportThanksBody')}
          </Text>
        </View>
        <Button label={t('social.done')} onPress={() => router.back()} />
      </SimplePage>
    );
  }

  const submit = () => {
    if (!reason || !valid) return;
    report.mutate(
      { target: apiTarget, reason, ...(input.details ? { details: input.details } : {}) },
      {
        onSuccess: (receipt) => {
          track('report_submitted', { target_type: target.type, reason });
          setSent({ already: receipt.alreadyReported });
        },
      },
    );
  };

  return (
    <SimplePage
      title={t(
        target.type === 'product'
          ? 'social.reportProduct'
          : target.type === 'conversation'
            ? 'shopChat.report'
            : target.type === 'reel_comment'
              ? 'reels.comments.report'
              : target.type === 'reel'
                ? 'reels.report'
                : 'social.reportShop',
      )}
      subtitle={t(words ? 'social.reportIntroWords' : 'social.reportIntro')}
    >
      <View accessibilityRole="radiogroup" style={{ gap: theme.space[2] }}>
        {(words ? WORDS_REASONS : REPORT_REASONS).map((r) => {
          const selected = r === reason;
          return (
            <Pressable
              key={r}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`social.reasons.${r}`)}
              onPress={() => setReason(r)}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[3],
                paddingHorizontal: theme.space[4],
                paddingVertical: theme.space[3],
                borderRadius: theme.radius.md,
                borderWidth: selected ? 1.5 : 1,
                borderColor: selected ? theme.colors.brandFill : theme.colors.line,
                backgroundColor: selected ? theme.colors.blush : theme.colors.surfaceRaised,
              }}
            >
              {selected ? (
                <CheckCircle2 size={22} strokeWidth={1.75} color={theme.colors.ink} />
              ) : (
                <Circle size={22} strokeWidth={1.75} color={theme.colors.inkMuted} />
              )}
              <Text style={{ flex: 1 }}>{t(`social.reasons.${r}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextField
        label={t(reason === 'other' ? 'social.detailsRequired' : 'social.details')}
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={MAX_REPORT_DETAILS}
        placeholder={t('social.detailsHint')}
        style={{ minHeight: 96, textAlignVertical: 'top' }}
      />
      {report.isError ? (
        <Text color="critical" accessibilityLiveRegion="polite">
          {errorMessage(report.error, t)}
        </Text>
      ) : null}
      <Button
        label={t('social.sendReport')}
        disabled={!valid}
        loading={report.isPending}
        onPress={submit}
      />
    </SimplePage>
  );
}
