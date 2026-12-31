import { createGrievanceSchema, GRIEVANCE_CATEGORIES, type GrievanceView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { TextField } from '../src/components/TextField';
import { Card, Divider, Tag } from '../src/components/varor';
import { askSignIn } from '../src/features/auth/afterSignIn';
import {
  useCreateGrievance,
  useGrievanceOfficer,
  useMyGrievances,
} from '../src/features/trust/api';
import { Choice } from '../src/features/trust/parts';
import { errorMessage } from '../src/lib/errors';
import { useSession } from '../src/store/session';

type Category = (typeof GRIEVANCE_CATEGORIES)[number];

/** The grievance officer, the grievance form (?orderId= to attach an order) and my grievances. */
export default function GrievanceScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const officer = useGrievanceOfficer();
  const mine = useMyGrievances();
  const create = useCreateGrievance();
  const [category, setCategory] = useState<Category | null>(orderId ? 'order' : null);
  const [description, setDescription] = useState('');
  const input = { category, description: description.trim(), ...(orderId ? { orderId } : {}) };
  const valid = category !== null && createGrievanceSchema.safeParse(input).success;
  const o = officer.data;

  return (
    <SimplePage
      title={t('v.trust.grievance.title')}
      subtitle={t('v.trust.grievance.subtitle')}
      footer={
        // Anyone may see who the officer is; a grievance needs an account, so it can be answered.
        !signedIn ? (
          <Button
            label={t('v.guest.signIn')}
            onPress={() => askSignIn({ reason: 'grievance', button: 'grievance' })}
          />
        ) : (
          <Button
            label={t('v.trust.grievance.submit')}
            disabled={!valid}
            loading={create.isPending}
            onPress={() =>
              valid &&
              category &&
              create.mutate({ ...input, category }, { onSuccess: () => setDescription('') })
            }
          />
        )
      }
    >
      <Card tone="sage" style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.trust.grievance.officer')}</Text>
        {o?.configured ? (
          <>
            <Text variant="label">
              {o.name}, {o.designation}
            </Text>
            <Text selectable>{o.email}</Text>
            <Text selectable>{o.phone}</Text>
            <Text selectable color="inkMuted">
              {o.address}
            </Text>
          </>
        ) : (
          <Text color="inkMuted">{t('v.trust.grievance.notConfigured')}</Text>
        )}
        <Text variant="caption" color="inkMuted">
          {t('v.trust.grievance.promise')}
        </Text>
      </Card>

      {create.data ? (
        <Card
          tone="warm"
          accessibilityLabel={t('v.trust.grievance.sent', { ticket: create.data.ticket })}
        >
          <Text variant="label">{t('v.trust.grievance.sent', { ticket: create.data.ticket })}</Text>
        </Card>
      ) : null}

      {signedIn ? (
        <>
          <Text variant="label" color="inkMuted">
            {t('v.trust.grievance.category')}
          </Text>
          <View
            accessibilityRole="radiogroup"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
          >
            {GRIEVANCE_CATEGORIES.map((c) => (
              <Choice
                key={c}
                label={t(`v.trust.grievance.categories.${c}`)}
                selected={c === category}
                onPress={() => setCategory(c)}
              />
            ))}
          </View>
          <TextField
            label={t('v.trust.grievance.description')}
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={2000}
            style={{ minHeight: 140, textAlignVertical: 'top' }}
          />
          <Text variant="caption" color="inkMuted">
            {t('v.trust.grievance.descriptionHint')}
          </Text>
        </>
      ) : (
        <Text>{t('v.guest.why.grievance')}</Text>
      )}
      {create.error ? <Text color="critical">{errorMessage(create.error, t)}</Text> : null}

      {mine.data && mine.data.items.length > 0 ? (
        <Card style={{ padding: 0, gap: 0 }}>
          <Text variant="heading" style={{ padding: theme.space[4] }}>
            {t('v.trust.grievance.mine')}
          </Text>
          {mine.data.items.map((g) => (
            <View key={g.id}>
              <Divider />
              <GrievanceRow g={g} />
            </View>
          ))}
        </Card>
      ) : null}
    </SimplePage>
  );
}

function GrievanceRow({ g }: { g: GrievanceView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Kolkata',
    });
  return (
    <View style={{ padding: theme.space[4], gap: theme.space[1] }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[2] }}>
        <Text variant="label" style={{ flexShrink: 1 }}>
          {t('v.trust.grievance.ticket', { ticket: g.ticket })}
        </Text>
        <Tag
          label={t(`v.trust.grievance.status.${g.status}`)}
          tone={g.status === 'resolved' ? 'sage' : 'warm'}
        />
      </View>
      <Text numberOfLines={2} color="inkMuted">
        {g.description}
      </Text>
      {g.status === 'open' ? (
        <Text variant="caption" color="inkMuted">
          {t('v.trust.grievance.ackBy', { date: date(g.acknowledgeBy) })}
        </Text>
      ) : null}
      {g.status !== 'resolved' ? (
        <Text variant="caption" color="inkMuted">
          {t('v.trust.grievance.resolveBy', { date: date(g.resolveBy) })}
        </Text>
      ) : g.resolution ? (
        <Text variant="caption">{t('v.trust.grievance.resolution', { text: g.resolution })}</Text>
      ) : null}
    </View>
  );
}
