'use client';

import {
  type AdminCollectionView,
  type AdminProductRow,
  type Category,
  COLLECTION_BODY_MAX,
  COLLECTION_MAX_PRODUCTS,
  COLLECTION_MIN_PRODUCTS,
  COLLECTION_PHOTO_MAX_BYTES,
  COLLECTION_TITLE_MAX,
  type Image,
  type MediaAsset,
} from '@xatu/shared';
import { ImagePlus, Package, Plus, X } from 'lucide-react';
import { type CSSProperties, type MouseEvent, useCallback, useRef, useState } from 'react';
import { apiGet, apiPost, newKey } from '@/lib/client/api';
import { SearchField, withQuery } from './ui/filters';
import { Button, Card, ErrorState, Loading, Notice, Thumb } from './ui/primitives';
import { useToast } from './ui/toast';
import { useData, useList } from './use-list';

export interface Dot {
  id: string;
  title: string | null;
  imageUrl: string | null;
  x: number | null;
  y: number | null;
}

/** Where on the photo someone pressed, as a share of its width and height (4 decimals). */
export function shareAt(
  box: { left: number; top: number; width: number; height: number },
  at: { clientX: number; clientY: number },
): { x: number; y: number } {
  const part = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000;
  return {
    x: part((at.clientX - box.left) / box.width),
    y: part((at.clientY - box.top) / box.height),
  };
}

const STEP = 0.01;
/** Arrow keys move the chosen dot a little, so it can be placed without a mouse. */
export function nudge(d: { x: number; y: number }, key: string): { x: number; y: number } | null {
  const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (!by) return null;
  const move = (v: number, n: number) =>
    Math.round(Math.min(1, Math.max(0, v + n * STEP)) * 10_000) / 10_000;
  return { x: move(d.x, by[0]!), y: move(d.y, by[1]!) };
}

export function DotPhoto(props: {
  src: string;
  dots: Dot[];
  chosen?: string | null;
  onPlace?: (at: { x: number; y: number }) => void;
  onChoose?: (id: string) => void;
}) {
  const { onPlace, onChoose } = props;
  const press = (e: MouseEvent<HTMLDivElement>) =>
    onPlace?.(shareAt(e.currentTarget.getBoundingClientRect(), e));
  return (
    <div className={onPlace ? 'dot-photo placing' : 'dot-photo'} onClick={press}>
      <img src={props.src} alt="" draggable={false} />
      {props.dots.map((d, i) =>
        d.x === null || d.y === null ? null : (
          <button
            key={d.id}
            type="button"
            className="dot"
            aria-label={`Dot ${i + 1}: ${d.title ?? 'Untitled'}. Arrow keys move it.`}
            aria-pressed={props.chosen === d.id}
            style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%` } as CSSProperties}
            onClick={(e) => {
              e.stopPropagation();
              onChoose?.(d.id);
            }}
            onKeyDown={(e) => {
              const to = nudge({ x: d.x!, y: d.y! }, e.key);
              if (!to || !onPlace) return;
              e.preventDefault();
              onChoose?.(d.id);
              onPlace(to);
            }}
          >
            {i + 1}
          </button>
        ),
      )}
    </div>
  );
}

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const base64 = (f: File) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => fail(new Error('This photo could not be read.'));
    r.readAsDataURL(f);
  });

/** Sends the photo, then waits for the same checks and clean-up every photo in Varor gets. */
async function sendPhoto(f: File): Promise<Image> {
  if (!TYPES.includes(f.type)) throw new Error('Use a JPG, PNG or WebP photo.');
  if (f.size > COLLECTION_PHOTO_MAX_BYTES) throw new Error('The photo can be at most 5 MB.');
  let asset = await apiPost<MediaAsset>(
    'collections/photo',
    { contentType: f.type, data: await base64(f) },
    newKey(),
  );
  for (let i = 0; i < 40 && asset.status !== 'ready'; i++) {
    if (asset.status === 'rejected')
      throw new Error(asset.rejectReason ?? 'This photo can’t be used.');
    await new Promise((r) => setTimeout(r, 750));
    asset = await apiGet<MediaAsset>(`collections/photo/${asset.id}`);
  }
  if (!asset.image) throw new Error('The photo is still being prepared. Try again in a minute.');
  return asset.image;
}

/** Makes or changes a collection. The photo of a saved one stays: its dots belong to it. */
export function CollectionEditor(props: {
  saved?: AdminCollectionView;
  onSaved: (c: AdminCollectionView) => void;
}) {
  const { saved } = props;
  const toast = useToast();
  const [photo, setPhoto] = useState<Image | null>(saved?.photo ?? null);
  const [sending, setSending] = useState(false);
  const [dots, setDots] = useState<Dot[]>(saved?.products ?? []);
  const [chosen, setChosen] = useState<string | null>(null);
  const [text, setText] = useState({
    titleEn: saved?.titleEn ?? '',
    titleTa: saved?.titleTa ?? '',
    bodyEn: saved?.bodyEn ?? '',
    bodyTa: saved?.bodyTa ?? '',
    categoryId: saved?.categoryId ?? '',
    position: String(saved?.position ?? 100),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(newKey);
  const file = useRef<HTMLInputElement>(null);
  const categories = useData<{ items: Category[] }>('collections/categories');

  const set = (k: keyof typeof text) => (e: { target: { value: string } }) =>
    setText((t) => ({ ...t, [k]: e.target.value }));
  const place = (at: { x: number; y: number }) => {
    if (chosen) setDots((ds) => ds.map((d) => (d.id === chosen ? { ...d, ...at } : d)));
  };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setSending(true);
    setError('');
    try {
      setPhoto(await sendPhoto(f));
      setDots((ds) => ds.map((d) => ({ ...d, x: null, y: null })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo was not sent.');
    } finally {
      setSending(false);
      if (file.current) file.current.value = '';
    }
  };
  const save = async () => {
    const position = Number(text.position);
    if (!photo) return setError('Choose a photo first.');
    if (text.titleEn.trim().length < 3) return setError('Write a title in English.');
    if (dots.length < COLLECTION_MIN_PRODUCTS) return setError('Pick at least two products.');
    if (!Number.isInteger(position) || position < 0 || position > 1000)
      return setError('The place in the list is a number from 0 to 1000.');
    setBusy(true);
    setError('');
    try {
      const out = await apiPost<AdminCollectionView>(
        saved ? `collections/${saved.id}` : 'collections',
        {
          ...(saved ? {} : { photoId: photo.id }),
          titleEn: text.titleEn.trim(),
          titleTa: text.titleTa.trim() || null,
          bodyEn: text.bodyEn.trim(),
          bodyTa: text.bodyTa.trim() || null,
          categoryId: text.categoryId || null,
          products: dots.map((d) => ({ productId: d.id, x: d.x, y: d.y })),
          position,
        },
        key,
      );
      setKey(newKey());
      toast('The collection is saved');
      props.onSaved(out);
    } catch (e) {
      // The same key would replay this answer, so a corrected form needs a new one.
      setKey(newKey());
      setError(e instanceof Error ? e.message : 'It was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const unplaced = dots.filter((d) => d.x === null).length;
  return (
    <div className="grid main-side">
      <div className="stack loose">
        <Card
          title="Photo and dots"
          note={
            photo && dots.length > 0
              ? chosen
                ? 'Press the photo where the chosen product is.'
                : 'Choose a product, then press the photo where it is.'
              : undefined
          }
        >
          <div className="stack">
            {photo ? (
              <DotPhoto
                src={photo.urls.full}
                dots={dots}
                chosen={chosen}
                onPlace={chosen ? place : undefined}
                onChoose={setChosen}
              />
            ) : (
              <p className="muted">A photo that shows two or more products together.</p>
            )}
            {!saved && (
              <div>
                <input
                  ref={file}
                  type="file"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Photo"
                  accept={TYPES.join(',')}
                  onChange={(e) => void pick(e.target.files?.[0])}
                />
                <Button icon={ImagePlus} busy={sending} onClick={() => file.current?.click()}>
                  {sending ? 'Preparing the photo…' : photo ? 'Change the photo' : 'Choose a photo'}
                </Button>
              </div>
            )}
          </div>
        </Card>
        <Card title="Products in it" note={`${dots.length} of ${COLLECTION_MAX_PRODUCTS}`} flush>
          {dots.length > 0 && (
            <ol className="mini-list">
              {dots.map((d, i) => (
                <li key={d.id}>
                  <span className="row tight">
                    <span className="dot-no">{i + 1}</span>
                    <Thumb src={d.imageUrl} icon={Package} />
                    <span className="strong">{d.title ?? 'Untitled'}</span>
                  </span>
                  <span className="row tight">
                    {photo && (
                      <Button
                        size="sm"
                        variant={chosen === d.id ? 'primary' : undefined}
                        onClick={() => setChosen(chosen === d.id ? null : d.id)}
                      >
                        {d.x === null ? 'Place the dot' : 'Move the dot'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      icon={X}
                      aria-label={`Take out ${d.title ?? 'this product'}`}
                      onClick={() => {
                        setDots(dots.filter((x) => x.id !== d.id));
                        if (chosen === d.id) setChosen(null);
                      }}
                    />
                  </span>
                </li>
              ))}
            </ol>
          )}
          {dots.length < COLLECTION_MAX_PRODUCTS && (
            <ProductPicker
              {...(saved?.shop ? { shop: saved.shop.handle } : {})}
              taken={dots.map((d) => d.id)}
              onPick={(p) => {
                setDots([
                  ...dots,
                  { id: p.id, title: p.title, imageUrl: p.photoUrl, x: null, y: null },
                ]);
                setChosen(p.id);
              }}
            />
          )}
        </Card>
      </div>
      <Card title="Words">
        <div className="stack">
          <label className="field">
            Title in English
            <input
              className="input"
              maxLength={COLLECTION_TITLE_MAX}
              value={text.titleEn}
              onChange={set('titleEn')}
            />
          </label>
          <label className="field">
            Title in Tamil
            <input
              className="input"
              lang="ta"
              maxLength={COLLECTION_TITLE_MAX}
              value={text.titleTa}
              onChange={set('titleTa')}
            />
            <span className="hint">Left empty, Tamil readers see the English one.</span>
          </label>
          <label className="field">
            A line about it in English
            <textarea
              className="input"
              maxLength={COLLECTION_BODY_MAX}
              value={text.bodyEn}
              onChange={set('bodyEn')}
            />
          </label>
          <label className="field">
            A line about it in Tamil
            <textarea
              className="input"
              lang="ta"
              maxLength={COLLECTION_BODY_MAX}
              value={text.bodyTa}
              onChange={set('bodyTa')}
            />
          </label>
          <label className="field">
            Category
            <select className="input" value={text.categoryId} onChange={set('categoryId')}>
              <option value="">None</option>
              {categories.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameEn}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Place in the list
            <input
              className="input"
              inputMode="numeric"
              value={text.position}
              onChange={set('position')}
            />
            <span className="hint">Smaller numbers come first.</span>
          </label>
          {unplaced > 0 && dots.length > 0 && (
            <Notice>
              {unplaced === 1 ? 'One product has no dot' : `${unplaced} products have no dot`}.
              Buyers still see it in the list under the photo.
            </Notice>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            {saved ? 'Save changes' : 'Save the collection'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** Finds live products by name. A maker's own collection only takes that shop's products. */
function ProductPicker(props: {
  shop?: string;
  taken: string[];
  onPick: (p: AdminProductRow) => void;
}) {
  const [q, setQ] = useState('');
  const search = useCallback((v: string) => setQ(v), []);
  const list = useList<AdminProductRow>(
    q.length >= 2 ? withQuery('products', { moderation: 'live', q }) : null,
  );
  const found = list.items.filter(
    (p) =>
      p.status === 'active' &&
      !props.taken.includes(p.id) &&
      (!props.shop || p.shop.handle === props.shop),
  );
  return (
    <div className="card-body stack">
      <SearchField
        label="Add a product"
        placeholder="Product or shop name"
        value={q}
        onChange={search}
      />
      {q.length < 2 ? null : list.state === 'error' ? (
        <ErrorState message={list.error} retry={list.reload} />
      ) : list.state === 'loading' ? (
        <Loading rows={2} />
      ) : found.length === 0 ? (
        <p className="muted">No live product matches.</p>
      ) : (
        <ul className="mini-list bare">
          {found.slice(0, 8).map((p) => (
            <li key={p.id}>
              <span className="row tight">
                <Thumb src={p.photoUrl} icon={Package} />
                <span>
                  <span className="strong">{p.title}</span>
                  <span className="muted small"> from {p.shop.businessName}</span>
                </span>
              </span>
              <Button
                size="sm"
                icon={Plus}
                onClick={() => {
                  props.onPick(p);
                  // The next product has another name.
                  setQ('');
                }}
              >
                Add
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
