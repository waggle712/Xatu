import type { DiscoverySort } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { ArrowUpDown, SlidersHorizontal } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ChoiceSheet } from '../../components/ChoiceSheet';
import { ToggleRow } from '../../components/Rows';
import { Sheet } from '../../components/Sheet';
import type { Refine } from './api';
import { Rail } from './visuals';

const SORTS: (DiscoverySort | undefined)[] = [
  undefined,
  'nearest',
  'newest',
  'rating',
  'price_low',
  'price_high',
];

/** Price ranges in paise. */
const PRICES: { key: string; minPaise?: number; maxPaise?: number }[] = [
  { key: 'any' },
  { key: 'under300', maxPaise: 29_900 },
  { key: 'mid', minPaise: 30_000, maxPaise: 99_900 },
  { key: 'high', minPaise: 100_000 },
];

const count = (r: Refine) =>
  [r.minPaise !== undefined || r.maxPaise !== undefined, r.inStock, r.verified].filter(Boolean)
    .length;

/** Sort, filters, and the filters in use (each can be taken off with one tap). */
export function RefineBar({ value, onChange }: { value: Refine; onChange: (r: Refine) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<'sort' | 'filter' | null>(null);
  const price = PRICES.find((p) => p.minPaise === value.minPaise && p.maxPaise === value.maxPaise);
  const used = count(value);
  return (
    <>
      <Rail gap={8}>
        <Chip
          label={t(`v.sort.${value.sort ?? 'best'}`)}
          accessibilityLabel={`${t('v.sort.title')}, ${t(`v.sort.${value.sort ?? 'best'}`)}`}
          icon={(c) => <ArrowUpDown size={16} color={c} />}
          onPress={() => setOpen('sort')}
        />
        <Chip
          label={used ? t('v.filter.titleCount', { count: used }) : t('v.filter.title')}
          selected={used > 0}
          icon={(c) => <SlidersHorizontal size={16} color={c} />}
          onPress={() => setOpen('filter')}
        />
        <Chip
          label={t('v.filter.inStock')}
          selected={!!value.inStock}
          onPress={() => onChange({ ...value, inStock: value.inStock ? undefined : true })}
        />
        <Chip
          label={t('v.filter.verified')}
          selected={!!value.verified}
          onPress={() => onChange({ ...value, verified: value.verified ? undefined : true })}
        />
        {price && price.key !== 'any' ? (
          <Chip
            label={t(`v.filter.price.${price.key}`)}
            selected
            onPress={() => onChange({ ...value, minPaise: undefined, maxPaise: undefined })}
          />
        ) : null}
      </Rail>
      {open === 'sort' ? (
        <ChoiceSheet
          title={t('v.sort.title')}
          choices={SORTS.map((s) => ({
            label: t(`v.sort.${s ?? 'best'}`),
            selected: s === value.sort,
            onPress: () => onChange({ ...value, sort: s }),
          }))}
          closeLabel={t('v.cancel')}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open === 'filter' ? (
        <FilterSheet value={value} onChange={onChange} onClose={() => setOpen(null)} />
      ) : null}
    </>
  );
}

function FilterSheet({
  value,
  onChange,
  onClose,
}: {
  value: Refine;
  onChange: (r: Refine) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [draft, setDraft] = useState(value);
  return (
    <Sheet
      title={t('v.filter.title')}
      onClose={onClose}
      footer={
        <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
          <Button
            style={{ flex: 1 }}
            variant="secondary"
            label={t('v.filter.clear')}
            onPress={() => {
              onChange({ sort: value.sort });
              onClose();
            }}
          />
          <Button
            style={{ flex: 1 }}
            label={t('v.filter.show')}
            onPress={() => {
              onChange(draft);
              onClose();
            }}
          />
        </View>
      }
    >
      <Text variant="heading">{t('v.filter.priceTitle')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {PRICES.map((p) => (
          <Chip
            key={p.key}
            label={t(`v.filter.price.${p.key}`)}
            selected={draft.minPaise === p.minPaise && draft.maxPaise === p.maxPaise}
            onPress={() => setDraft({ ...draft, minPaise: p.minPaise, maxPaise: p.maxPaise })}
          />
        ))}
      </View>
      <View>
        <ToggleRow
          label={t('v.filter.inStock')}
          value={!!draft.inStock}
          onChange={(on) => setDraft({ ...draft, inStock: on || undefined })}
        />
        <ToggleRow
          label={t('v.filter.verified')}
          value={!!draft.verified}
          onChange={(on) => setDraft({ ...draft, verified: on || undefined })}
        />
      </View>
    </Sheet>
  );
}
