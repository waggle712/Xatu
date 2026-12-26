import { Button, Chip, fontFor, Text, useTheme } from '@xatu/ui';
import { formatPaise } from '@xatu/shared';
import { Check, ChevronRight } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, TextInput, View } from 'react-native';
import { RangeSlider } from '../../components/RangeSlider';
import { ToggleRow } from '../../components/Rows';
import { Sheet, useCloseSheet } from '../../components/Sheet';
import { useSession } from '../../store/session';
import { useCategories } from '../shop/api';
import type { Refine } from './api';
import {
  DISTANCES_KM,
  inOrder,
  PRICE_STEP,
  PRICE_TOP,
  priceText,
  RATINGS,
  typedPrice,
} from './filters';
import { categoryLook } from './visuals';

/**
 * Every filter in one sheet. Nothing changes behind it until "Show products"; Reset empties the
 * draft. Choosing a category is a page inside the same sheet.
 */
export function FilterSheet({
  value,
  onChange,
  onClose,
  fixedCategory = false,
}: {
  value: Refine;
  onChange: (r: Refine) => void;
  onClose: () => void;
  /** On a category's own page there is no category to choose. */
  fixedCategory?: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const categories = useCategories();
  const [draft, setDraft] = useState(value);
  const [page, setPage] = useState<'all' | 'category'>('all');
  const set = (part: Partial<Refine>) => setDraft({ ...draft, ...part });
  const nameOf = (c: { nameEn: string; nameTa: string }) =>
    language === 'ta' ? c.nameTa : c.nameEn;
  const chosen = categories.data?.find((c) => c.slug === draft.category);
  const used = Object.entries(draft).some(([k, v]) => k !== 'sort' && v !== undefined);

  if (page === 'category') {
    const pick = (slug: string | undefined) => {
      set({ category: slug });
      setPage('all');
    };
    return (
      <Sheet
        key="filters"
        testID="filter-sheet"
        title={t('v.filter.category')}
        onBack={() => setPage('all')}
        onClose={onClose}
      >
        <View>
          <CategoryLine
            label={t('v.filter.allCategories')}
            selected={!draft.category}
            onPress={() => pick(undefined)}
          />
          {(categories.data ?? []).map((c) => (
            <CategoryLine
              key={c.slug}
              slug={c.slug}
              label={nameOf(c)}
              selected={draft.category === c.slug}
              onPress={() => pick(c.slug)}
            />
          ))}
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet
      key="filters"
      testID="filter-sheet"
      title={t('v.filter.title')}
      onClose={onClose}
      action={
        used ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setDraft({ sort: draft.sort })}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: theme.space[2] }}
          >
            <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
              {t('v.filter.reset')}
            </Text>
          </Pressable>
        ) : null
      }
      footer={<Apply onApply={() => onChange(inOrder(draft))} />}
    >
      {fixedCategory ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('v.filter.category')}, ${chosen ? nameOf(chosen) : t('v.filter.allCategories')}`}
          onPress={() => setPage('category')}
          style={({ pressed }) => ({
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[2],
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text variant="heading" style={{ flex: 1 }}>
            {t('v.filter.category')}
          </Text>
          <Text color="inkMuted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {chosen ? nameOf(chosen) : t('v.filter.allCategories')}
          </Text>
          <ChevronRight size={20} color={theme.colors.inkMuted} />
        </Pressable>
      )}

      <Price draft={draft} set={set} />

      <Options
        title={t('v.filter.distance')}
        value={draft.radiusKm}
        options={DISTANCES_KM.map((km) => ({ value: km, label: t('v.filter.within', { km }) }))}
        onPick={(radiusKm) => set({ radiusKm })}
      />
      <Options
        title={t('v.filter.making.title')}
        value={draft.making}
        options={(['ready', 'to_order'] as const).map((v) => ({
          value: v,
          label: t(`v.filter.making.${v}`),
        }))}
        onPick={(making) => set({ making })}
      />
      <Options
        title={t('v.filter.personalised.title')}
        value={draft.personalised}
        options={(['yes', 'no'] as const).map((v) => ({
          value: v,
          label: t(`v.filter.personalised.${v}`),
        }))}
        onPick={(personalised) => set({ personalised })}
      />
      <Options
        title={t('catalog.page.howToGet')}
        value={draft.delivery}
        options={(['pickup', 'local_delivery'] as const).map((v) => ({
          value: v,
          label: t(`v.product.mode.${v}`),
        }))}
        onPick={(delivery) => set({ delivery })}
      />
      <Options
        title={t('v.filter.rating')}
        value={draft.minRating}
        options={RATINGS.map((n) => ({ value: n, label: t('v.filter.stars', { count: n }) }))}
        onPick={(minRating) => set({ minRating })}
      />
      <View>
        <ToggleRow
          label={t('v.filter.inStock')}
          value={!!draft.inStock}
          onChange={(on) => set({ inStock: on || undefined })}
        />
        <ToggleRow
          label={t('v.filter.verified')}
          value={!!draft.verified}
          onChange={(on) => set({ verified: on || undefined })}
        />
      </View>
    </Sheet>
  );
}

function Apply({ onApply }: { onApply: () => void }) {
  const { t } = useTranslation();
  const close = useCloseSheet();
  return (
    <Button
      label={t('v.filter.show')}
      onPress={() => {
        onApply();
        close();
      }}
    />
  );
}

/** One question with a few answers. Tapping the chosen answer again takes it off. */
function Options<T extends string | number>({
  title,
  value,
  options,
  onPick,
}: {
  title: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onPick: (value: T | undefined) => void;
}) {
  const theme = useTheme();
  return (
    <Part title={title}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {options.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={value === o.value}
            onPress={() => onPick(value === o.value ? undefined : o.value)}
          />
        ))}
      </View>
    </Part>
  );
}

function Part({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2], paddingTop: theme.space[2] }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[2] }}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        {detail ? <Text color="inkMuted">{detail}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Price({ draft, set }: { draft: Refine; set: (part: Partial<Refine>) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const from = draft.minPaise ?? 0;
  const to = draft.maxPaise ?? PRICE_TOP;
  return (
    <Part title={t('v.filter.priceTitle')} detail={priceText(draft, t) ?? t('v.filter.price.any')}>
      <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
        <PriceField
          label={t('v.filter.from')}
          paise={draft.minPaise}
          onChange={(minPaise) => set({ minPaise })}
        />
        <PriceField
          label={t('v.filter.to')}
          paise={draft.maxPaise}
          onChange={(maxPaise) => set({ maxPaise })}
        />
      </View>
      <RangeSlider
        max={PRICE_TOP}
        step={PRICE_STEP}
        from={from}
        to={to}
        labels={{ from: t('v.filter.from'), to: t('v.filter.to') }}
        text={(v) => formatPaise(v)}
        onChange={(a, b) =>
          set({
            minPaise: a > 0 ? a : undefined,
            // Dragging the left handle leaves a typed price above the slider's end alone.
            maxPaise: b >= PRICE_TOP && b !== draft.maxPaise ? undefined : b,
          })
        }
      />
    </Part>
  );
}

/** A price in whole rupees. */
function PriceField({
  label,
  paise,
  onChange,
}: {
  label: string;
  paise: number | undefined;
  onChange: (paise: number | undefined) => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: theme.space[3],
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      <Text color="inkMuted">{label}</Text>
      <Text weight={600}>₹</Text>
      <TextInput
        accessibilityLabel={label}
        value={paise === undefined ? '' : String(Math.round(paise / 100))}
        onChangeText={(v) => onChange(typedPrice(v))}
        keyboardType="number-pad"
        returnKeyType="done"
        maxLength={7}
        selectTextOnFocus
        style={{
          flex: 1,
          minHeight: 48,
          fontSize: 16,
          color: theme.colors.ink,
          fontFamily: fontFor(600, '0'),
        }}
      />
    </View>
  );
}

function CategoryLine({
  slug,
  label,
  selected,
  onPress,
}: {
  slug?: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const Icon = slug ? categoryLook(slug)[0] : null;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View style={{ width: 24 }}>
        {Icon ? <Icon size={22} strokeWidth={1.7} color={theme.colors.brand} /> : null}
      </View>
      <Text weight={selected ? 700 : 500} style={{ flex: 1 }}>
        {label}
      </Text>
      {selected ? <Check size={20} strokeWidth={2.4} color={theme.colors.brand} /> : null}
    </Pressable>
  );
}
