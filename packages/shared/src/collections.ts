import { z } from 'zod';
import { imageSchema } from './media.ts';

/**
 * Collections: one photo with several products in it, each marked by a dot. Staff make them from
 * any live products; a maker makes them from their own, and buyers see those once staff approve.
 */
export const COLLECTION_MIN_PRODUCTS = 2;
export const COLLECTION_MAX_PRODUCTS = 8;
export const COLLECTION_TITLE_MAX = 60;
export const COLLECTION_BODY_MAX = 200;
export const COLLECTIONS_PAGE_SIZE = 20;
/** A maker's collections that are not deleted. */
export const COLLECTIONS_PER_SHOP = 20;
/** The largest photo the staff console sends (it goes through JSON). */
export const COLLECTION_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

const id = z.string().uuid();
const share = z.number().min(0).max(1);

/** x and y are where the dot sits, as a share of the photo's width and height. */
export const collectionProductInputSchema = z
  .strictObject({ productId: id, x: share.nullable(), y: share.nullable() })
  .refine((p) => (p.x === null) === (p.y === null), { message: 'A dot needs both x and y.' });
export type CollectionProductInput = z.infer<typeof collectionProductInputSchema>;

const products = z
  .array(collectionProductInputSchema)
  .min(COLLECTION_MIN_PRODUCTS)
  .max(COLLECTION_MAX_PRODUCTS)
  .refine((ps) => new Set(ps.map((p) => p.productId)).size === ps.length, {
    message: 'Each product only once.',
  });
const title = z.string().trim().min(3).max(COLLECTION_TITLE_MAX);
const body = z.string().trim().max(COLLECTION_BODY_MAX);

const shape = {
  titleEn: title,
  titleTa: title.nullable().default(null),
  bodyEn: body.default(''),
  bodyTa: body.nullable().default(null),
  categoryId: id.nullable().default(null),
  products,
};
/** POST /seller/collections and POST /admin/collections. photoId: a collection_photo upload. */
export const createCollectionSchema = z.strictObject({ photoId: id, ...shape });
export type CreateCollection = z.infer<typeof createCollectionSchema>;
/** Everything but the photo (dots belong to the photo they were placed on). */
export const updateCollectionSchema = z.strictObject(shape);
export type UpdateCollection = z.infer<typeof updateCollectionSchema>;

export const adminCreateCollectionSchema = createCollectionSchema.extend({
  position: z.number().int().min(0).max(1000).default(100),
});
export type AdminCreateCollection = z.infer<typeof adminCreateCollectionSchema>;
export const adminUpdateCollectionSchema = updateCollectionSchema.extend({
  position: z.number().int().min(0).max(1000).default(100),
});
export type AdminUpdateCollection = z.infer<typeof adminUpdateCollectionSchema>;

export const collectionProductSchema = z.object({
  id,
  title: z.string(),
  titleTa: z.string().nullable(),
  priceFromPaise: z.string(),
  /** More than one size or kind, so the price is where it starts. */
  hasOptions: z.boolean().optional(),
  imageUrl: z.string().nullable(),
  shopName: z.string(),
  x: z.number().nullable(),
  y: z.number().nullable(),
});
export const collectionSchema = z.object({
  id,
  titleEn: z.string(),
  titleTa: z.string().nullable(),
  bodyEn: z.string(),
  bodyTa: z.string().nullable(),
  photo: imageSchema,
  category: z.object({ slug: z.string() }).nullable(),
  /** The maker who made it; null for one made by staff. */
  shop: z
    .object({ handle: z.string(), businessName: z.string(), verified: z.boolean() })
    .nullable(),
  /** Only what buyers can see and buy now. */
  products: z.array(collectionProductSchema),
});
export type CollectionView = z.infer<typeof collectionSchema>;

/** GET /collections */
export const collectionsQuerySchema = z.strictObject({
  category: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
  shop: z.string().trim().toLowerCase().min(1).max(40).optional(),
});
export type CollectionsQuery = z.infer<typeof collectionsQuerySchema>;

export type CollectionStatus = 'pending' | 'live' | 'held' | 'removed';
/** The maker's own: with its state and, when hidden, why. */
export type CollectionSellerView = Omit<CollectionView, 'products' | 'photo'> & {
  photo: CollectionView['photo'] | null;
  categoryId: string | null;
  status: CollectionStatus;
  heldReason: string | null;
  /** Every product in it; `visible` is false for one buyers can't see now. */
  products: {
    id: string;
    title: string | null;
    titleTa: string | null;
    imageUrl: string | null;
    visible: boolean;
    x: number | null;
    y: number | null;
  }[];
  createdAt: string;
};
/** `updatedAt` names the version staff looked at; a decision sends it back as `seen`. */
export type AdminCollectionView = CollectionSellerView & { position: number; updatedAt: string };
export type AdminCollectionPage = { items: AdminCollectionView[]; nextCursor: string | null };

export const adminCollectionsQuerySchema = z.strictObject({
  status: z.enum(['pending', 'live', 'held', 'removed']).optional(),
  cursor: z.string().max(200).optional(),
});
export type AdminCollectionsQuery = z.infer<typeof adminCollectionsQuerySchema>;

export const collectionModerationSchema = z.strictObject({
  status: z.enum(['live', 'held', 'removed']),
  reason: z.string().trim().min(5).max(500),
  seen: z.iso.datetime(),
});
export type CollectionModeration = z.infer<typeof collectionModerationSchema>;

/** POST /admin/collections/photo: the photo itself, as base64. */
export const adminCollectionPhotoSchema = z.strictObject({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z
    .string()
    .min(1)
    .max(Math.ceil((COLLECTION_PHOTO_MAX_BYTES * 4) / 3) + 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
export type AdminCollectionPhoto = z.infer<typeof adminCollectionPhotoSchema>;
