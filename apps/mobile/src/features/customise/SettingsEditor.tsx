import {
  CUSTOMISE_MAX_CHOICES,
  CUSTOMISE_MAX_DAYS,
  CUSTOMISE_MAX_OPTIONS,
  CUSTOMISE_MAX_TEXT,
  type CustomiseOption,
  type CustomiseOptionKind,
  type CustomisePhoto,
  type CustomiseSettings,
  customiseSettingsSchema,
  type SellerProduct,
} from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ToggleRow } from '../../components/Rows';
import { TextField } from '../../components/TextField';
import { toast } from '../../components/Toast';
import { Card, IconButton, PageTitle } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { Stepper } from '../catalog/parts';
import { paiseToRupeesInput, rupeesToPaise } from '../catalog/price';
import { useSaveCustomise } from './api';
import { useTitle } from './parts';

const KINDS: CustomiseOptionKind[] = ['colour', 'size', 'material', 'other'];
const PHOTO: CustomisePhoto[] = ['off', 'optional', 'required'];
const PHOTO_LABEL = { off: 'photoOff', optional: 'photoOptional', required: 'photoRequired' };

/** What is being typed: money stays text until it is saved. */
interface Draft extends Omit<CustomiseSettings, 'options' | 'text' | 'feePaise'> {
  options: (Omit<CustomiseOption, 'choices'> & {
    choices: { id: string; label: string; extra: string }[];
  })[];
  hasText: boolean;
  text: { label: string; maxLength: number; required: boolean; extra: string };
  fee: string;
}

const newId = () => Math.random().toString(36).slice(2, 10) || 'x';
const money = (paise: number) => (paise === 0 ? '' : paiseToRupeesInput(paise));
/** '' and 0 mean nothing extra; null means it isn't a price. */
const toPaise = (text: string): number | null =>
  /^0*(\.0*)?$/.test(text.trim()) ? 0 : rupeesToPaise(text);

function toDraft(s: CustomiseSettings | null | undefined, leadTimeDays: number | null): Draft {
  const days = Math.min(leadTimeDays ?? 3, CUSTOMISE_MAX_DAYS);
  return {
    enabled: s?.enabled ?? true,
    description: s?.description ?? '',
    options: (s?.options ?? []).map((o) => ({
      ...o,
      choices: o.choices.map((c) => ({ id: c.id, label: c.label, extra: money(c.extraPaise) })),
    })),
    hasText: !!s?.text,
    text: {
      label: s?.text?.label ?? '',
      maxLength: s?.text?.maxLength ?? 20,
      required: s?.text?.required ?? false,
      extra: money(s?.text?.extraPaise ?? 0),
    },
    photo: s?.photo ?? 'off',
    allowNote: s?.allowNote ?? true,
    fee: money(s?.feePaise ?? 0),
    minDays: s?.minDays ?? days,
    maxDays: s?.maxDays ?? Math.min(days + 3, CUSTOMISE_MAX_DAYS),
    restrictions: s?.restrictions ?? '',
  };
}

type Problem = 'money' | 'option' | 'days' | 'nothing';

/** The settings to send, or what is still wrong, in the maker's words. */
export function fromDraft(d: Draft): { settings: CustomiseSettings } | { problem: Problem } {
  const fee = toPaise(d.fee);
  const textExtra = toPaise(d.text.extra);
  const extras = d.options.map((o) => o.choices.map((c) => toPaise(c.extra)));
  if (fee === null || (d.hasText && textExtra === null) || extras.flat().includes(null)) {
    return { problem: 'money' };
  }
  const words = (s: string | null) => s?.trim() || null;
  const parsed = customiseSettingsSchema.safeParse({
    enabled: d.enabled,
    description: words(d.description),
    options: d.options.map((o, i) => ({
      id: o.id,
      kind: o.kind,
      label: words(o.label),
      required: o.required,
      choices: o.choices.map((c, j) => ({
        id: c.id,
        label: c.label,
        extraPaise: extras[i]![j],
      })),
    })),
    text: d.hasText
      ? {
          label: words(d.text.label),
          maxLength: d.text.maxLength,
          required: d.text.required,
          extraPaise: textExtra,
        }
      : null,
    photo: d.photo,
    allowNote: d.allowNote,
    feePaise: fee,
    minDays: d.minDays,
    maxDays: d.maxDays,
    restrictions: words(d.restrictions),
  });
  if (parsed.success) return { settings: parsed.data };
  const at = parsed.error.issues[0]?.path[0];
  if (at === 'options') return { problem: 'option' };
  if (at === 'maxDays' || at === 'minDays') return { problem: 'days' };
  return { problem: at === 'enabled' ? 'nothing' : 'money' };
}

/** The maker sets what buyers can change on one product, the fee and the days. */
export function SettingsEditor({ product }: { product: SellerProduct }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const titleOf = useTitle();
  const save = useSaveCustomise(product.id);
  const [d, setDraft] = useState(() => toDraft(product.customise, product.leadTimeDays));
  const [problem, setProblem] = useState<Problem | null>(null);
  const set = (patch: Partial<Draft>) => {
    setProblem(null);
    setDraft((now) => ({ ...now, ...patch }));
  };
  const setOption = (id: string, patch: Partial<Draft['options'][number]>) =>
    set({ options: d.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  const rupee = <Text color="inkMuted">₹</Text>;

  const submit = () => {
    const result = fromDraft(d);
    if ('problem' in result) {
      setProblem(result.problem);
      return;
    }
    save.mutate(result.settings, {
      onSuccess: () => {
        toast(t('customise.set.saved'));
        router.back();
      },
    });
  };

  return (
    <>
      <PageTitle title={t('customise.set.title')} subtitle={t('customise.set.subtitle')} />
      <Text variant="heading">
        {titleOf({ title: product.title ?? t('catalog.untitled'), titleTa: product.titleTa })}
      </Text>
      <ToggleRow
        label={t('customise.set.enabled')}
        value={d.enabled}
        onChange={(enabled) => set({ enabled })}
      />

      <Text variant="heading">{t('customise.set.options')}</Text>
      {d.options.map((o) => (
        <Card key={o.id} style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
            {KINDS.map((k) => (
              <Chip
                key={k}
                label={t(`customise.kind.${k}`)}
                selected={o.kind === k}
                onPress={() => setOption(o.id, { kind: k, label: k === 'other' ? o.label : null })}
              />
            ))}
          </View>
          {o.kind === 'other' ? (
            <TextField
              label={t('customise.set.optionName')}
              value={o.label ?? ''}
              onChangeText={(label) => setOption(o.id, { label })}
              maxLength={40}
            />
          ) : null}
          {o.choices.map((c, i) => {
            const patch = (p: Partial<typeof c>) =>
              setOption(o.id, {
                choices: o.choices.map((x) => (x.id === c.id ? { ...x, ...p } : x)),
              });
            return (
              <View
                key={c.id}
                style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'flex-end' }}
              >
                <View style={{ flex: 3 }}>
                  <TextField
                    label={t('customise.set.choice', { number: i + 1 })}
                    value={c.label}
                    onChangeText={(label) => patch({ label })}
                    maxLength={40}
                  />
                </View>
                <View style={{ flex: 2 }}>
                  <TextField
                    label={t('customise.set.choiceExtra')}
                    value={c.extra}
                    placeholder="0"
                    onChangeText={(extra) => patch({ extra })}
                    keyboardType="decimal-pad"
                    maxLength={9}
                  />
                </View>
                {o.choices.length > 1 ? (
                  <IconButton
                    label={t('customise.set.removeChoice', { number: i + 1 })}
                    icon={<Trash2 size={18} color={theme.colors.critical} />}
                    onPress={() =>
                      setOption(o.id, { choices: o.choices.filter((x) => x.id !== c.id) })
                    }
                  />
                ) : null}
              </View>
            );
          })}
          <Button
            variant="tonal"
            size="small"
            label={t('customise.set.addChoice')}
            disabled={o.choices.length >= CUSTOMISE_MAX_CHOICES}
            icon={<Plus size={18} color={theme.colors.brand} />}
            onPress={() =>
              setOption(o.id, { choices: [...o.choices, { id: newId(), label: '', extra: '' }] })
            }
          />
          <ToggleRow
            label={t('customise.set.mustPick')}
            value={o.required}
            onChange={(required) => setOption(o.id, { required })}
          />
          <Button
            variant="secondary"
            size="small"
            label={t('customise.set.removeOption')}
            onPress={() => set({ options: d.options.filter((x) => x.id !== o.id) })}
          />
        </Card>
      ))}
      <Button
        variant="secondary"
        label={t('customise.set.addOption')}
        disabled={d.options.length >= CUSTOMISE_MAX_OPTIONS}
        icon={<Plus size={18} color={theme.colors.brand} />}
        onPress={() =>
          set({
            options: [
              ...d.options,
              {
                id: newId(),
                // The first kind not used yet, so two taps give colour, then size.
                kind: KINDS.find((k) => !d.options.some((o) => o.kind === k)) ?? 'other',
                label: null,
                required: true,
                choices: [{ id: newId(), label: '', extra: '' }],
              },
            ],
          })
        }
      />

      <Card style={{ gap: theme.space[3] }}>
        <ToggleRow
          label={t('customise.set.text')}
          value={d.hasText}
          onChange={(hasText) => set({ hasText })}
        />
        {d.hasText ? (
          <>
            <TextField
              label={t('customise.set.textLabel')}
              value={d.text.label}
              onChangeText={(label) => set({ text: { ...d.text, label } })}
              maxLength={40}
            />
            <Stepper
              label={t('customise.set.textMax')}
              value={d.text.maxLength}
              min={1}
              max={CUSTOMISE_MAX_TEXT}
              step={5}
              onChange={(maxLength) => set({ text: { ...d.text, maxLength } })}
            />
            <TextField
              label={t('customise.set.textExtra')}
              prefix={rupee}
              value={d.text.extra}
              placeholder="0"
              onChangeText={(extra) => set({ text: { ...d.text, extra } })}
              keyboardType="decimal-pad"
              maxLength={9}
            />
            <ToggleRow
              label={t('customise.set.textMust')}
              value={d.text.required}
              onChange={(required) => set({ text: { ...d.text, required } })}
            />
          </>
        ) : null}
      </Card>

      <View style={{ gap: theme.space[2] }}>
        <Text variant="label" color="inkMuted">
          {t('customise.set.photo')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {PHOTO.map((p) => (
            <Chip
              key={p}
              label={t(`customise.set.${PHOTO_LABEL[p]}`)}
              selected={d.photo === p}
              onPress={() => set({ photo: p })}
            />
          ))}
        </View>
      </View>
      <ToggleRow
        label={t('customise.set.note')}
        value={d.allowNote}
        onChange={(allowNote) => set({ allowNote })}
      />

      <TextField
        label={t('customise.set.fee')}
        prefix={rupee}
        value={d.fee}
        placeholder="0"
        onChangeText={(fee) => set({ fee })}
        keyboardType="decimal-pad"
        maxLength={9}
      />
      <Stepper
        label={t('customise.set.minDays')}
        value={d.minDays}
        min={1}
        max={CUSTOMISE_MAX_DAYS}
        onChange={(minDays) => set({ minDays, maxDays: Math.max(minDays, d.maxDays) })}
      />
      <Stepper
        label={t('customise.set.maxDays')}
        value={d.maxDays}
        min={d.minDays}
        max={CUSTOMISE_MAX_DAYS}
        onChange={(maxDays) => set({ maxDays })}
      />
      <TextField
        label={t('customise.set.description')}
        value={d.description ?? ''}
        onChangeText={(description) => set({ description })}
        multiline
        maxLength={500}
      />
      <TextField
        label={t('customise.set.restrictions')}
        placeholder={t('customise.set.restrictionsHint')}
        value={d.restrictions ?? ''}
        onChangeText={(restrictions) => set({ restrictions })}
        multiline
        maxLength={500}
      />

      {problem || save.isError ? (
        <Text color="critical" accessibilityLiveRegion="polite">
          {problem ? t(`customise.set.bad.${problem}`) : errorMessage(save.error, t)}
        </Text>
      ) : null}
      <Button label={t('customise.set.save')} loading={save.isPending} onPress={submit} />
    </>
  );
}
