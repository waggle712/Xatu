import type { DiscoverySort } from '@xatu/shared';
import { Chip, useTheme } from '@xatu/ui';
import { ArrowUpDown, SlidersHorizontal, X } from 'lucide-react-native';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChoiceSheet } from '../../components/ChoiceSheet';
import { IconButton } from '../../components/varor';
import { useSession } from '../../store/session';
import { useCategories } from '../shop/api';
import type { Refine } from './api';
import { FilterSheet } from './FilterSheet';
import { activeFilters } from './filters';
import { Rail } from './visuals';

const SORTS: (DiscoverySort | undefined)[] = [
  undefined,
  'popular',
  'newest',
  'nearest',
  'rating',
  'price_low',
  'price_high',
];

/** Sort, filters, and the filters in use (each comes off with one tap). */
export function RefineBar({
  value,
  onChange,
  open,
  setOpen,
  fixedCategory = false,
}: {
  value: Refine;
  onChange: (r: Refine) => void;
  /** Which sheet is up. The page keeps it, so a button outside this row can open the filters. */
  open: 'sort' | 'filter' | null;
  setOpen: (open: 'sort' | 'filter' | null) => void;
  fixedCategory?: boolean;
}) {
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const categories = useCategories();
  const active = activeFilters(value, t, (slug) => {
    const c = categories.data?.find((x) => x.slug === slug);
    return c ? (language === 'ta' ? c.nameTa : c.nameEn) : slug;
  });
  const sort = t(`v.sort.${value.sort ?? 'best'}`);
  return (
    <>
      <Rail gap={8}>
        <Chip
          label={sort}
          accessibilityLabel={`${t('v.sort.title')}, ${sort}`}
          icon={(c) => <ArrowUpDown size={16} color={c} />}
          onPress={() => setOpen('sort')}
        />
        <Chip
          label={
            active.length ? t('v.filter.titleCount', { count: active.length }) : t('v.filter.title')
          }
          icon={(c) => <SlidersHorizontal size={16} color={c} />}
          onPress={() => setOpen('filter')}
        />
        {active.map((f) => (
          <Chip
            key={f.key}
            selected
            label={f.label}
            accessibilityLabel={t('v.filter.takeOff', { name: f.label })}
            icon={(c) => <X size={16} strokeWidth={2.4} color={c} />}
            onPress={() => onChange(f.without)}
          />
        ))}
        {/* The two most used ones, until they are on. */}
        {value.inStock ? null : (
          <Chip
            label={t('v.filter.inStock')}
            onPress={() => onChange({ ...value, inStock: true })}
          />
        )}
        {value.verified ? null : (
          <Chip
            label={t('v.filter.verified')}
            onPress={() => onChange({ ...value, verified: true })}
          />
        )}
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
        <FilterSheet
          value={value}
          onChange={onChange}
          onClose={() => setOpen(null)}
          fixedCategory={fixedCategory}
        />
      ) : null}
    </>
  );
}

/** Opens the filters from the top of the page, however far the list was scrolled. */
export function FilterButton({ count, onPress }: { count: number; onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View>
      <IconButton
        label={count ? t('v.filter.titleCount', { count }) : t('v.filter.title')}
        icon={<SlidersHorizontal size={24} strokeWidth={2} color={theme.colors.ink} />}
        onPress={onPress}
      />
      {count ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 9,
            right: 8,
            width: 11,
            height: 11,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: theme.colors.surface,
            backgroundColor: theme.colors.coral,
          }}
        />
      ) : null}
    </View>
  );
}
