import {
  CUSTOMISE_MAX_NOTE,
  CUSTOMISE_MAX_QUANTITY,
  customiseEstimate,
  customiseLines,
  customiseProblems,
  type CustomiseSettings,
  formatPaise,
  type PublicProduct,
} from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Camera, X } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { TextField } from '../../components/TextField';
import { Card, Divider, PageTitle } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { ApiRequestError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { uuidv4 } from '../../lib/uuid';
import { useSession } from '../../store/session';
import { Stepper, UploadProgress } from '../catalog/parts';
import { dayFromToday } from '../customs/api';
import { useImageUpload } from '../media/useImageUpload';
import { useCreateCustomisation } from './api';
import { AskedLines, daysText, Line, lineLabel, useTitle } from './parts';

const NEEDED_IN = [7, 14, 30, 60];

/**
 * "Customise this product": pick, write, add a photo, see the estimate, check it, send it. Nothing
 * is paid here. The estimate uses the same sums as the server, which has the last word.
 */
export function CustomiseForm({
  product,
  settings,
  onPriceChanged,
}: {
  product: PublicProduct;
  settings: CustomiseSettings;
  /** The maker changed a price meanwhile: load the product again. */
  onPriceChanged: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const titleOf = useTitle();
  const language = useSession((s) => s.language);
  const photo = useImageUpload('request_photo', [4, 3]);
  const create = useCreateCustomisation();
  const [key, setKey] = useState(uuidv4);
  const [variantId, setVariantId] = useState(product.variants[0]!.id);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [neededIn, setNeededIn] = useState<number | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [priceMoved, setPriceMoved] = useState(false);

  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0]!;
  const photoAsset = photo.state.step === 'ready' ? photo.state.asset : null;
  const uploading = ['preparing', 'uploading', 'processing'].includes(photo.state.step);
  const picks = {
    choices,
    ...(text.trim() ? { text: text.trim() } : {}),
    ...(note.trim() ? { note: note.trim() } : {}),
    ...(photoAsset ? { photoId: photoAsset.id } : {}),
  };
  const lines = customiseLines(settings, picks, variant.label);
  const each = customiseEstimate(variant.pricePaise, settings.feePaise, lines, 1);
  const total = each * quantity;
  const missing = customiseProblems(settings, picks).map((p) => {
    const option = settings.options.find((o) => p.field === `option:${o.id}`);
    if (option) return lineLabel(option, t);
    return p.field === 'text'
      ? lineLabel({ kind: 'text', label: settings.text?.label ?? null }, t)
      : t('customise.photo');
  });
  const optional = (label: string, required: boolean) =>
    required ? label : t('customise.optional', { label });

  const send = () =>
    create.mutate(
      {
        key,
        input: {
          productId: product.id,
          variantId: variant.id,
          quantity,
          ...picks,
          ...(neededIn === null ? {} : { neededBy: dayFromToday(neededIn) }),
          expectedTotalPaise: total,
        },
      },
      {
        onSuccess: (r) => router.replace(`/customisation/${r.id}` as never),
        onError: (err) => {
          setKey(uuidv4());
          if (err instanceof ApiRequestError && err.code === 'price_changed') {
            setPriceMoved(true);
            setReviewing(false);
            onPriceChanged();
          }
        },
      },
    );

  const price = (
    <Card tone="sage" style={{ gap: theme.space[2] }}>
      <Line label={titleOf(product)} value={formatPaise(variant.pricePaise)} />
      {settings.feePaise > 0 ? (
        <Line label={t('customise.fee')} value={`+${formatPaise(settings.feePaise)}`} />
      ) : null}
      {lines
        .filter((l) => l.extraPaise > 0)
        .map((l) => (
          <Line
            key={`${l.kind}${l.value}`}
            label={`${lineLabel(l, t)}: ${l.value}`}
            value={`+${formatPaise(l.extraPaise)}`}
          />
        ))}
      {quantity > 1 ? (
        <Line label={t('customise.times', { count: quantity })} value={`× ${quantity}`} />
      ) : null}
      <Divider />
      <Line label={t('customise.estimate')} value={formatPaise(total)} strong />
      <Text>{t('customise.about', { time: daysText(t, settings.minDays, settings.maxDays) })}</Text>
      <Text variant="caption" color="inkMuted">
        {t('customise.estimateNote')}
      </Text>
    </Card>
  );

  if (reviewing) {
    return (
      <>
        <PageTitle title={t('customise.review')} subtitle={titleOf(product)} />
        <Card style={{ gap: theme.space[2] }}>
          <AskedLines
            lines={lines}
            quantity={quantity}
            note={note.trim() || null}
            neededBy={neededIn === null ? null : dayFromToday(neededIn)}
          />
          {photoAsset?.image ? (
            <XImage
              image={photoAsset.image}
              aspectRatio={4 / 3}
              accessibilityLabel={t('customise.photo')}
            />
          ) : null}
        </Card>
        {price}
        {create.isError ? (
          <Text color="critical" accessibilityLiveRegion="polite">
            {errorMessage(create.error, t)}
          </Text>
        ) : null}
        <Text>{t('customise.nothingToPay')}</Text>
        <Button label={t('customise.send')} loading={create.isPending} onPress={send} />
        <Button
          variant="secondary"
          label={t('customise.edit')}
          disabled={create.isPending}
          onPress={() => setReviewing(false)}
        />
      </>
    );
  }

  return (
    <>
      <View style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}>
        <View style={{ width: 72 }}>
          <XImage
            image={product.photos[0] ?? null}
            aspectRatio={1}
            borderRadius={theme.radius.md}
            accessibilityLabel=""
          />
        </View>
        <View style={{ flex: 1 }}>
          <PageTitle title={t('customise.title')} />
          <Text color="inkMuted">
            {titleOf(product)} · {product.maker.businessName}
          </Text>
        </View>
      </View>
      {priceMoved ? (
        <Card tone="coral">
          <Text accessibilityLiveRegion="polite">{t('customise.priceMoved')}</Text>
        </Card>
      ) : null}
      {settings.description ? <Text>{settings.description}</Text> : null}
      {settings.restrictions ? (
        <Card tone="warm" style={{ gap: theme.space[1] }}>
          <Text variant="label">{t('customise.limits')}</Text>
          <Text>{settings.restrictions}</Text>
        </Card>
      ) : null}

      {product.variants.length > 1 ? (
        <Choices label={t('customise.size')}>
          {product.variants.map((v) => (
            <Chip
              key={v.id}
              label={`${(language === 'ta' ? v.labelTa || v.label : v.label || v.labelTa) ?? ''} · ${formatPaise(v.pricePaise)}`}
              selected={v.id === variant.id}
              onPress={() => setVariantId(v.id)}
            />
          ))}
        </Choices>
      ) : null}

      {settings.options.map((o) => (
        <Choices key={o.id} label={optional(lineLabel(o, t), o.required)}>
          {o.choices.map((c) => {
            const selected = choices[o.id] === c.id;
            return (
              <Chip
                key={c.id}
                label={
                  c.extraPaise > 0
                    ? `${c.label} · ${t('customise.extra', { price: formatPaise(c.extraPaise) })}`
                    : c.label
                }
                selected={selected}
                onPress={() => {
                  const { [o.id]: _, ...rest } = choices;
                  setChoices(selected && !o.required ? rest : { ...rest, [o.id]: c.id });
                }}
              />
            );
          })}
        </Choices>
      ))}

      {settings.text ? (
        <View style={{ gap: theme.space[1] }}>
          <TextField
            label={
              optional(
                lineLabel({ kind: 'text', label: settings.text.label }, t),
                settings.text.required,
              ) +
              (settings.text.extraPaise > 0
                ? ` · ${t('customise.extra', { price: formatPaise(settings.text.extraPaise) })}`
                : '')
            }
            placeholder={t('customise.textHint')}
            value={text}
            onChangeText={setText}
            maxLength={settings.text.maxLength}
          />
          <Text variant="caption" color="inkMuted">
            {t('customise.letters', { used: text.length, max: settings.text.maxLength })}
          </Text>
        </View>
      ) : null}

      {settings.photo !== 'off' ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="label" color="inkMuted">
            {optional(t('customise.photo'), settings.photo === 'required')}
          </Text>
          {photoAsset?.image ? (
            <XImage
              image={photoAsset.image}
              aspectRatio={4 / 3}
              accessibilityLabel={t('customise.photo')}
            />
          ) : null}
          {uploading ? <UploadProgress state={photo.state} /> : null}
          {photo.state.step === 'failed' ? (
            <Text color="critical" accessibilityLiveRegion="polite">
              {t('customise.photoFailed')}
            </Text>
          ) : null}
          <Button
            variant="secondary"
            label={t(photoAsset ? 'customise.photoChange' : 'customise.photoAdd')}
            disabled={uploading}
            icon={<Camera size={18} color={theme.colors.brand} />}
            onPress={() => void photo.pick('library')}
          />
          {photoAsset ? (
            <Button
              variant="tonal"
              size="small"
              label={t('customise.photoRemove')}
              icon={<X size={18} color={theme.colors.brand} />}
              onPress={photo.reset}
            />
          ) : null}
        </View>
      ) : null}

      {settings.allowNote ? (
        <TextField
          label={optional(t('customise.note'), false)}
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={CUSTOMISE_MAX_NOTE}
        />
      ) : null}

      <Stepper
        label={t('customise.quantity')}
        value={quantity}
        min={1}
        max={CUSTOMISE_MAX_QUANTITY}
        onChange={setQuantity}
      />
      <Choices label={t('customise.neededBy')}>
        <Chip
          label={t('customise.noHurry')}
          selected={neededIn === null}
          onPress={() => setNeededIn(null)}
        />
        {/* Never a day the maker has already said is too soon. */}
        {NEEDED_IN.filter((d) => d >= settings.minDays).map((d) => (
          <Chip
            key={d}
            label={t('customise.days', { count: d })}
            selected={neededIn === d}
            onPress={() => setNeededIn(d)}
          />
        ))}
      </Choices>

      {price}
      {missing.length > 0 ? (
        <Text accessibilityLiveRegion="polite">
          {t('customise.missing', { items: missing.join(', ') })}
        </Text>
      ) : null}
      <Button
        label={t('customise.review')}
        disabled={missing.length > 0 || uploading}
        onPress={() => {
          setPriceMoved(false);
          create.reset();
          setReviewing(true);
        }}
      />
    </>
  );
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="label" color="inkMuted">
        {label}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
      >
        {children}
      </View>
    </View>
  );
}
