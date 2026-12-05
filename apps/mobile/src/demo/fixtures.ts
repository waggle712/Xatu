import type { Category, Image, OpeningHours } from '@xatu/shared';
import { DEMO_IMAGES, type DemoImageKey } from './images';

/** Image sizes of the bundled demo pictures (pixels). */
const SIZES: Record<DemoImageKey, [number, number]> = {
  'i-location': [745, 520],
  'i-shop-stall': [155, 130],
  'i-shopping-bags': [185, 130],
  'i-skyline-green': [852, 170],
  'i-skyline-line': [852, 221],
  'i-still-life-1': [673, 450],
  'i-still-life-2': [852, 606],
  'i-still-life-3': [852, 546],
  'i-support-makers': [220, 190],
  'm-kala-logo': [123, 121],
  'm-kala-portrait': [114, 112],
  'm-priya-cover': [852, 310],
  'm-priya-logo': [167, 168],
  'm-priya-portrait': [415, 490],
  'p-blueberry-cupcakes': [375, 170],
  'p-butter-cookies': [375, 170],
  'p-choco-chip-cookies': [381, 145],
  'p-choco-truffle-cake': [650, 385],
  'p-crochet-bag': [375, 190],
  'p-fudgy-brownies': [192, 166],
  'p-lavender-soap': [106, 81],
  'p-mango-jam': [100, 81],
  'p-money-plant': [303, 250],
  'p-plum-cake': [192, 166],
  'p-strawberry-cream-cake': [375, 200],
  'p-strawberry-cupcake': [192, 166],
  'p-strawberry-jam': [100, 81],
  'p-strawberry-vanilla-cake': [381, 155],
  'p-temple-jhumkas': [375, 155],
  'p-terracotta-pot': [190, 225],
  'p-walnut-brownies': [383, 145],
  'p-zari-cotton-saree': [375, 155],
};

/** A warm, neutral placeholder while a picture loads. */
const BLURHASH = 'L9Ms@[IU00of~qWBxuRj00t7?bWB';

/** An Image whose URLs point at a bundled demo picture (demo://key, resolved by XImage). */
export function demoImage(key: DemoImageKey): Image {
  const [width, height] = SIZES[key];
  const uri = `demo://${key}`;
  return {
    id: uuidFor(`img:${key}`),
    width,
    height,
    blurhash: BLURHASH,
    urls: { thumb: uri, card: uri, full: uri },
  };
}

/** The bundled module for a demo:// address (XImage uses this). */
export function demoImageSource(uri: string): number | null {
  if (!uri.startsWith('demo://')) return null;
  return DEMO_IMAGES[uri.slice('demo://'.length) as DemoImageKey] ?? null;
}

/** Stable UUID-shaped ids from a name (demo data must keep the same ids between launches). */
export function uuidFor(name: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < name.length; i++) {
    h1 = Math.imul(h1 ^ name.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 ^ name.charCodeAt(i), 2246822519) >>> 0;
  }
  const hex = (n: number) => n.toString(16).padStart(8, '0');
  const a = hex(h1);
  const b = hex(h2);
  const c = hex(Math.imul(h1 ^ h2, 3266489917) >>> 0);
  const d = hex(Math.imul(h2 + h1, 668265263) >>> 0);
  return `${a}-${b.slice(0, 4)}-7${b.slice(5, 8)}-8${c.slice(1, 4)}-${c.slice(4)}${d}`;
}

// ───────────────────────────── Categories ─────────────────────────────

export interface DemoCategory extends Category {
  icon: 'cake' | 'yarn' | 'dress' | 'leaf' | 'plant' | 'gem' | 'pot' | 'jar';
}

export const DEMO_CATEGORIES: DemoCategory[] = (
  [
    ['cakes', 'Cakes & Bakes', 'கேக் & பேக்கரி', 'cake'],
    ['crafts', 'Crafts & Crochet', 'கைவினை & குரோஷே', 'yarn'],
    ['clothing', 'Clothing & Tailoring', 'ஆடை & தையல்', 'dress'],
    ['beauty', 'Mehendi & Beauty', 'மருதாணி & அழகு', 'leaf'],
    ['plants', 'Plants & Garden', 'செடிகள் & தோட்டம்', 'plant'],
    ['jewellery', 'Jewellery', 'நகைகள்', 'gem'],
    ['terracotta', 'Terracotta', 'சுடுமண்', 'pot'],
    ['food', 'Homemade Food', 'வீட்டு உணவு', 'jar'],
  ] as const
).map(([slug, nameEn, nameTa, icon]) => ({
  id: uuidFor(`cat:${slug}`),
  slug,
  nameEn,
  nameTa,
  icon,
}));

export const categoryBySlug = (slug: string) => DEMO_CATEGORIES.find((c) => c.slug === slug)!;

// ───────────────────────────── Makers ─────────────────────────────

const WEEK: OpeningHours = {
  mon: [{ open: '09:00', close: '19:00' }],
  tue: [{ open: '09:00', close: '19:00' }],
  wed: [{ open: '09:00', close: '19:00' }],
  thu: [{ open: '09:00', close: '19:00' }],
  fri: [{ open: '09:00', close: '19:00' }],
  sat: [{ open: '10:00', close: '18:00' }],
  sun: [{ open: '10:00', close: '14:00' }],
};

export interface DemoMaker {
  handle: string;
  businessName: string;
  tagline: string;
  storyEn: string;
  storyTa: string;
  areaName: string;
  category: string;
  distanceKm: number;
  location: { lat: number; lng: number };
  verified: boolean;
  rating: number;
  reviews: number;
  completedOrders: number;
  followers: number;
  yearsOnVaror: number;
  localDelivery: boolean;
  deliveryFeePaise: number;
  cover: DemoImageKey | null;
  logo: DemoImageKey | null;
  portrait: DemoImageKey | null;
  hours: OpeningHours;
}

const maker = (m: Omit<DemoMaker, 'hours'> & { hours?: OpeningHours }): DemoMaker => ({
  hours: WEEK,
  ...m,
});

export const DEMO_MAKERS: DemoMaker[] = [
  maker({
    handle: 'priyas_bakes',
    businessName: "Priya's Bakes",
    tagline: 'Homemade cakes, brownies & festive treats',
    storyEn:
      'Homemade cakes, brownies, cookies and more, baked in small batches with premium ingredients and no preservatives.',
    storyTa:
      'சிறிய அளவில், தரமான பொருட்களுடன், பதப்படுத்திகள் இல்லாமல் வீட்டில் செய்த கேக்குகள், பிரவுனிகள் மற்றும் குக்கீகள்.',
    areaName: 'Thillai Nagar',
    category: 'cakes',
    distanceKm: 2.5,
    location: { lat: 10.82, lng: 78.68 },
    verified: true,
    rating: 4.8,
    reviews: 1243,
    completedOrders: 2540,
    followers: 812,
    yearsOnVaror: 2,
    localDelivery: true,
    deliveryFeePaise: 4900,
    cover: 'm-priya-cover',
    logo: 'm-priya-logo',
    portrait: 'm-priya-portrait',
  }),
  maker({
    handle: 'kala_crafts',
    businessName: 'Kala Crafts',
    tagline: 'Hand-crocheted bags and home décor',
    storyEn:
      'Kala crochets every bag by hand at home in Woraiyur, in cotton yarn and traditional kolam-inspired patterns.',
    storyTa: 'வொரையூரில் வீட்டிலேயே பருத்தி நூலில், கோலம் போன்ற வடிவங்களில் கையால் பின்னிய பைகள்.',
    areaName: 'Woraiyur',
    category: 'crafts',
    distanceKm: 3.1,
    location: { lat: 10.83, lng: 78.67 },
    verified: true,
    rating: 4.9,
    reviews: 76,
    completedOrders: 310,
    followers: 240,
    yearsOnVaror: 1,
    localDelivery: false,
    deliveryFeePaise: 0,
    cover: null,
    logo: 'm-kala-logo',
    portrait: 'm-kala-portrait',
  }),
  maker({
    handle: 'meena_jewels',
    businessName: 'Meena Jewels',
    tagline: 'Temple jewellery, made by hand',
    storyEn: 'Gold-plated temple jewellery and jhumkas, each piece finished by hand in Srirangam.',
    storyTa:
      'ஸ்ரீரங்கத்தில் கையால் முடிக்கப்பட்ட தங்க முலாம் பூசிய கோயில் நகைகள் மற்றும் ஜிமிக்கிகள்.',
    areaName: 'Srirangam',
    category: 'jewellery',
    distanceKm: 6.4,
    location: { lat: 10.86, lng: 78.69 },
    verified: true,
    rating: 4.8,
    reviews: 214,
    completedOrders: 690,
    followers: 405,
    yearsOnVaror: 2,
    localDelivery: true,
    deliveryFeePaise: 3000,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'revathi_textiles',
    businessName: 'Revathi Textiles',
    tagline: 'Handloom cotton sarees',
    storyEn:
      'Soft handloom cotton sarees with zari borders, woven and finished by Revathi and her sisters.',
    storyTa:
      'ரேவதியும் அவரது சகோதரிகளும் நெய்த, ஜரிகை கரையுடன் கூடிய மென்மையான கைத்தறி பருத்திப் புடவைகள்.',
    areaName: 'Cantonment',
    category: 'clothing',
    distanceKm: 4.2,
    location: { lat: 10.8, lng: 78.69 },
    verified: true,
    rating: 4.7,
    reviews: 68,
    completedOrders: 150,
    followers: 98,
    yearsOnVaror: 1,
    localDelivery: true,
    deliveryFeePaise: 4000,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'divyas_home_bakes',
    businessName: "Divya's Home Bakes",
    tagline: 'Fresh cream cakes to order',
    storyEn:
      'Fresh fruit and cream cakes for birthdays and small celebrations, made the same morning.',
    storyTa:
      'பிறந்தநாள் மற்றும் சிறு கொண்டாட்டங்களுக்கு அன்று காலையிலேயே செய்த பழ கிரீம் கேக்குகள்.',
    areaName: 'KK Nagar',
    category: 'cakes',
    distanceKm: 5.0,
    location: { lat: 10.77, lng: 78.7 },
    verified: true,
    rating: 4.9,
    reviews: 87,
    completedOrders: 220,
    followers: 130,
    yearsOnVaror: 1,
    localDelivery: true,
    deliveryFeePaise: 4900,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'anus_kitchen',
    businessName: "Anu's Kitchen",
    tagline: 'Cupcakes and party bakes',
    storyEn: 'Cupcakes and small party bakes from a home kitchen in Srirangam.',
    storyTa: 'ஸ்ரீரங்கம் வீட்டு சமையலறையிலிருந்து கப்கேக்குகள் மற்றும் விருந்து பேக்குகள்.',
    areaName: 'Srirangam',
    category: 'cakes',
    distanceKm: 6.8,
    location: { lat: 10.86, lng: 78.7 },
    verified: false,
    rating: 4.7,
    reviews: 56,
    completedOrders: 120,
    followers: 64,
    yearsOnVaror: 1,
    localDelivery: false,
    deliveryFeePaise: 0,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'sweet_crumbs',
    businessName: 'Sweet Crumbs',
    tagline: 'Brownies and cookies, baked daily',
    storyEn: 'Fudgy brownies and butter cookies, baked every morning in small trays.',
    storyTa:
      'ஒவ்வொரு காலையும் சிறிய தட்டுகளில் சுட்ட ஃபட்ஜி பிரவுனிகள் மற்றும் வெண்ணெய் குக்கீகள்.',
    areaName: 'Puthur',
    category: 'cakes',
    distanceKm: 3.6,
    location: { lat: 10.8, lng: 78.67 },
    verified: true,
    rating: 4.9,
    reviews: 512,
    completedOrders: 1400,
    followers: 520,
    yearsOnVaror: 2,
    localDelivery: true,
    deliveryFeePaise: 3000,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'aroma_treats',
    businessName: 'Aroma Treats',
    tagline: 'Fruit cakes and tea-time bakes',
    storyEn: 'Rich plum cakes and tea-time loaves, slow-baked with dried fruit and nuts.',
    storyTa: 'உலர் பழங்கள், பருப்புகளுடன் மெதுவாகச் சுட்ட பிளம் கேக்குகள்.',
    areaName: 'Karumandapam',
    category: 'cakes',
    distanceKm: 4.9,
    location: { lat: 10.79, lng: 78.68 },
    verified: true,
    rating: 4.8,
    reviews: 147,
    completedOrders: 380,
    followers: 150,
    yearsOnVaror: 1,
    localDelivery: false,
    deliveryFeePaise: 0,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'green_leaf_nursery',
    businessName: 'Green Leaf Nursery',
    tagline: 'Indoor plants, potted at home',
    storyEn: 'Easy indoor plants potted in our backyard nursery, ready for your balcony or desk.',
    storyTa: 'வீட்டுத் தோட்டத்தில் தொட்டியில் வளர்த்த எளிதான உட்புறச் செடிகள்.',
    areaName: 'Karumandapam',
    category: 'plants',
    distanceKm: 5.3,
    location: { lat: 10.79, lng: 78.69 },
    verified: true,
    rating: 4.8,
    reviews: 93,
    completedOrders: 260,
    followers: 140,
    yearsOnVaror: 1,
    localDelivery: true,
    deliveryFeePaise: 3000,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'kaveri_terracotta',
    businessName: 'Kaveri Terracotta',
    tagline: 'Hand-painted clay pots and diyas',
    storyEn:
      'Terracotta pots and diyas shaped on the wheel and painted by hand by a family of potters.',
    storyTa:
      'குயவர் குடும்பம் சக்கரத்தில் வனைந்து கையால் வண்ணம் தீட்டிய சுடுமண் பானைகள் மற்றும் அகல் விளக்குகள்.',
    areaName: 'Uraiyur',
    category: 'terracotta',
    distanceKm: 2.9,
    location: { lat: 10.82, lng: 78.67 },
    verified: true,
    rating: 4.6,
    reviews: 41,
    completedOrders: 95,
    followers: 77,
    yearsOnVaror: 1,
    localDelivery: false,
    deliveryFeePaise: 0,
    cover: null,
    logo: null,
    portrait: null,
  }),
  maker({
    handle: 'nila_naturals',
    businessName: 'Nila Naturals',
    tagline: 'Homemade jams and handmade soaps',
    storyEn: 'Small-batch fruit jams and cold-process soaps made at home with simple ingredients.',
    storyTa: 'எளிய பொருட்களுடன் வீட்டில் சிறிய அளவில் செய்த பழ ஜாம்கள் மற்றும் கைச் சோப்புகள்.',
    areaName: 'Thennur',
    category: 'food',
    distanceKm: 3.3,
    location: { lat: 10.81, lng: 78.68 },
    verified: true,
    rating: 4.7,
    reviews: 62,
    completedOrders: 175,
    followers: 88,
    yearsOnVaror: 1,
    localDelivery: true,
    deliveryFeePaise: 3000,
    cover: null,
    logo: null,
    portrait: null,
  }),
];

export const makerByHandle = (handle: string) => DEMO_MAKERS.find((m) => m.handle === handle);

// ───────────────────────────── Products ─────────────────────────────

export interface DemoVariant {
  key: string;
  label: string | null;
  labelTa: string | null;
  pricePaise: number;
  stock: number;
}

export interface DemoProduct {
  key: string;
  maker: string;
  category: string;
  title: string;
  titleTa: string;
  description: string;
  descriptionTa: string;
  photo: DemoImageKey;
  variants: DemoVariant[];
  madeToOrder: boolean;
  leadTimeDays: number | null;
  rating: number;
  reviews: number;
  badges: ('handmade' | 'no_preservatives' | 'fresh_today' | 'eco')[];
  trending?: boolean;
  freshToday?: boolean;
  bestseller?: boolean;
  festival?: boolean;
}

const v = (
  key: string,
  label: string | null,
  labelTa: string | null,
  rupees: number,
  stock: number,
): DemoVariant => ({
  key,
  label,
  labelTa,
  pricePaise: rupees * 100,
  stock,
});

export const DEMO_PRODUCTS: DemoProduct[] = [
  {
    key: 'choco-truffle-cake',
    maker: 'priyas_bakes',
    category: 'cakes',
    title: 'Chocolate Truffle Cake',
    titleTa: 'சாக்லேட் ட்ரஃபிள் கேக்',
    description:
      'Rich chocolate layers with smooth truffle cream and hazelnuts. Baked to order, perfect for birthdays and every celebration.',
    descriptionTa:
      'மென்மையான ட்ரஃபிள் கிரீம் மற்றும் ஹேசல்நட்டுடன் கூடிய சாக்லேட் அடுக்குகள். ஆர்டருக்குச் சுடப்படுகிறது.',
    photo: 'p-choco-truffle-cake',
    variants: [v('500g', '500 g', '500 கி', 899, 6), v('1kg', '1 kg', '1 கிலோ', 1599, 4)],
    madeToOrder: true,
    leadTimeDays: 1,
    rating: 4.8,
    reviews: 243,
    badges: ['handmade', 'no_preservatives'],
    trending: true,
    bestseller: true,
  },
  {
    key: 'strawberry-vanilla-cake',
    maker: 'priyas_bakes',
    category: 'cakes',
    title: 'Strawberry Vanilla Cake',
    titleTa: 'ஸ்ட்ராபெர்ரி வெனிலா கேக்',
    description: 'Light vanilla sponge with fresh cream and strawberries. A family favourite.',
    descriptionTa: 'புதிய கிரீம் மற்றும் ஸ்ட்ராபெர்ரியுடன் மென்மையான வெனிலா கேக்.',
    photo: 'p-strawberry-vanilla-cake',
    variants: [v('500g', '500 g', '500 கி', 799, 5)],
    madeToOrder: true,
    leadTimeDays: 1,
    rating: 4.9,
    reviews: 178,
    badges: ['handmade', 'no_preservatives'],
  },
  {
    key: 'walnut-brownies',
    maker: 'priyas_bakes',
    category: 'cakes',
    title: 'Choco Walnut Brownies',
    titleTa: 'சாக்லேட் வால்நட் பிரவுனி',
    description: 'Dense, fudgy brownies loaded with walnuts. Pack of 4.',
    descriptionTa: 'வால்நட் நிறைந்த ஃபட்ஜி பிரவுனிகள். 4 துண்டுகள்.',
    photo: 'p-walnut-brownies',
    variants: [v('4', 'Pack of 4', '4 துண்டுகள்', 349, 12)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.8,
    reviews: 92,
    badges: ['handmade', 'fresh_today'],
    freshToday: true,
  },
  {
    key: 'choco-chip-cookies',
    maker: 'priyas_bakes',
    category: 'cakes',
    title: 'Choco Chip Cookies',
    titleTa: 'சாக்கோ சிப் குக்கீகள்',
    description: 'Crisp-edged, chewy-centred cookies with dark chocolate chips. 250 g jar.',
    descriptionTa: 'டார்க் சாக்லேட் சிப்ஸ் கொண்ட குக்கீகள். 250 கி.',
    photo: 'p-choco-chip-cookies',
    variants: [v('250g', '250 g', '250 கி', 249, 20)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.7,
    reviews: 126,
    badges: ['handmade', 'fresh_today'],
    freshToday: true,
  },
  {
    key: 'crochet-bag',
    maker: 'kala_crafts',
    category: 'crafts',
    title: 'Handmade Crochet Bag',
    titleTa: 'கையால் பின்னிய குரோஷே பை',
    description: 'Granny-square tote in soft cotton yarn, hand-crocheted with a lined inside.',
    descriptionTa: 'மென்மையான பருத்தி நூலில் கையால் பின்னிய டோட் பை.',
    photo: 'p-crochet-bag',
    variants: [v('std', null, null, 649, 3)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.9,
    reviews: 76,
    badges: ['handmade', 'eco'],
    trending: true,
  },
  {
    key: 'temple-jhumkas',
    maker: 'meena_jewels',
    category: 'jewellery',
    title: 'Traditional Temple Jhumkas',
    titleTa: 'பாரம்பரிய கோயில் ஜிமிக்கி',
    description:
      'Gold-plated jhumkas with fine bead drops, finished by hand. Lightweight for all-day wear.',
    descriptionTa: 'கையால் முடிக்கப்பட்ட தங்க முலாம் ஜிமிக்கிகள்.',
    photo: 'p-temple-jhumkas',
    variants: [v('std', null, null, 399, 9)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.8,
    reviews: 214,
    badges: ['handmade'],
    trending: true,
    festival: true,
  },
  {
    key: 'zari-cotton-saree',
    maker: 'revathi_textiles',
    category: 'clothing',
    title: 'Cotton Saree with Zari Border',
    titleTa: 'ஜரிகை கரை பருத்திப் புடவை',
    description:
      'Handloom cotton saree in festive pink with a woven zari border. 6.2 m with blouse piece.',
    descriptionTa: 'ஜரிகை கரையுடன் கூடிய கைத்தறி பருத்திப் புடவை. ரவிக்கைத் துணியுடன்.',
    photo: 'p-zari-cotton-saree',
    variants: [v('std', null, null, 1299, 4)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.7,
    reviews: 68,
    badges: ['handmade'],
    festival: true,
  },
  {
    key: 'strawberry-cream-cake',
    maker: 'divyas_home_bakes',
    category: 'cakes',
    title: 'Strawberry Cream Cake',
    titleTa: 'ஸ்ட்ராபெர்ரி கிரீம் கேக்',
    description:
      'Fresh cream cake topped with strawberries and berries, made the morning of your order.',
    descriptionTa: 'ஸ்ட்ராபெர்ரி மற்றும் பெர்ரிகளுடன் புதிய கிரீம் கேக்.',
    photo: 'p-strawberry-cream-cake',
    variants: [v('500g', '500 g', '500 கி', 799, 5), v('1kg', '1 kg', '1 கிலோ', 1449, 3)],
    madeToOrder: true,
    leadTimeDays: 1,
    rating: 4.9,
    reviews: 87,
    badges: ['handmade', 'no_preservatives'],
    bestseller: true,
  },
  {
    key: 'blueberry-cupcakes',
    maker: 'anus_kitchen',
    category: 'cakes',
    title: 'Blueberry Cupcakes',
    titleTa: 'புளூபெர்ரி கப்கேக்குகள்',
    description: 'Vanilla cupcakes with cream-cheese frosting and fresh blueberries. Box of 6.',
    descriptionTa: 'கிரீம் சீஸ் மற்றும் புளூபெர்ரியுடன் வெனிலா கப்கேக்குகள். 6 பெட்டி.',
    photo: 'p-blueberry-cupcakes',
    variants: [v('6', 'Box of 6', '6 பெட்டி', 499, 8)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.7,
    reviews: 56,
    badges: ['handmade', 'fresh_today'],
    freshToday: true,
  },
  {
    key: 'strawberry-cupcake',
    maker: 'anus_kitchen',
    category: 'cakes',
    title: 'Strawberry Cupcakes',
    titleTa: 'ஸ்ட்ராபெர்ரி கப்கேக்குகள்',
    description: 'Soft cupcakes with a swirl of strawberry buttercream. Pack of 2.',
    descriptionTa: 'ஸ்ட்ராபெர்ரி பட்டர்கிரீமுடன் மென்மையான கப்கேக்குகள். 2 துண்டுகள்.',
    photo: 'p-strawberry-cupcake',
    variants: [v('2', 'Pack of 2', '2 துண்டுகள்', 249, 10)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.7,
    reviews: 196,
    badges: ['handmade'],
  },
  {
    key: 'fudgy-brownies',
    maker: 'sweet_crumbs',
    category: 'cakes',
    title: 'Fudgy Brownies',
    titleTa: 'ஃபட்ஜி பிரவுனிகள்',
    description: 'Gooey chocolate brownies with a crackly top. Pack of 4.',
    descriptionTa: 'மென்மையான சாக்லேட் பிரவுனிகள். 4 துண்டுகள்.',
    photo: 'p-fudgy-brownies',
    variants: [v('4', 'Pack of 4', '4 துண்டுகள்', 299, 15)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.9,
    reviews: 512,
    badges: ['handmade', 'fresh_today'],
    freshToday: true,
    bestseller: true,
  },
  {
    key: 'butter-cookies',
    maker: 'sweet_crumbs',
    category: 'cakes',
    title: 'Homemade Butter Cookies',
    titleTa: 'வீட்டு வெண்ணெய் குக்கீகள்',
    description: 'Golden butter cookies with chocolate chips. Tray of 12.',
    descriptionTa: 'சாக்லேட் சிப்ஸுடன் வெண்ணெய் குக்கீகள். 12 துண்டுகள்.',
    photo: 'p-butter-cookies',
    variants: [v('12', 'Tray of 12', '12 துண்டுகள்', 349, 18)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.8,
    reviews: 112,
    badges: ['handmade'],
    trending: true,
  },
  {
    key: 'plum-cake',
    maker: 'aroma_treats',
    category: 'cakes',
    title: 'Rich Plum Cake',
    titleTa: 'பிளம் கேக்',
    description: 'Slow-baked fruit cake with dried fruit and cashews. 500 g loaf.',
    descriptionTa: 'உலர் பழங்கள், முந்திரியுடன் மெதுவாகச் சுட்ட பழ கேக். 500 கி.',
    photo: 'p-plum-cake',
    variants: [v('500g', '500 g', '500 கி', 499, 7)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.8,
    reviews: 147,
    badges: ['handmade', 'no_preservatives'],
    festival: true,
  },
  {
    key: 'money-plant',
    maker: 'green_leaf_nursery',
    category: 'plants',
    title: 'Money Plant in Jute Pot',
    titleTa: 'சணல் தொட்டியில் மணி பிளான்ட்',
    description:
      'Healthy money plant potted in a jute-wrapped pot. Easy care, loves indirect light.',
    descriptionTa: 'சணல் சுற்றிய தொட்டியில் மணி பிளான்ட். எளிதான பராமரிப்பு.',
    photo: 'p-money-plant',
    variants: [v('std', null, null, 199, 14)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.8,
    reviews: 93,
    badges: ['eco'],
  },
  {
    key: 'terracotta-pot',
    maker: 'kaveri_terracotta',
    category: 'terracotta',
    title: 'Hand-painted Terracotta Pot',
    titleTa: 'கை ஓவிய சுடுமண் பானை',
    description:
      'Wheel-thrown clay pot with a hand-painted kolam border. Great for plants or décor.',
    descriptionTa: 'சக்கரத்தில் வனைந்து கோலம் வரைந்த சுடுமண் பானை.',
    photo: 'p-terracotta-pot',
    variants: [v('std', null, null, 449, 6)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.6,
    reviews: 41,
    badges: ['handmade', 'eco'],
    festival: true,
  },
  {
    key: 'strawberry-jam',
    maker: 'nila_naturals',
    category: 'food',
    title: 'Homemade Strawberry Jam',
    titleTa: 'வீட்டு ஸ்ட்ராபெர்ரி ஜாம்',
    description: 'Small-batch strawberry jam with no added colour. 250 g jar.',
    descriptionTa: 'நிறம் சேர்க்காத ஸ்ட்ராபெர்ரி ஜாம். 250 கி.',
    photo: 'p-strawberry-jam',
    variants: [v('250g', '250 g', '250 கி', 220, 16)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.7,
    reviews: 38,
    badges: ['no_preservatives'],
  },
  {
    key: 'mango-jam',
    maker: 'nila_naturals',
    category: 'food',
    title: 'Alphonso Mango Jam',
    titleTa: 'அல்போன்சா மாம்பழ ஜாம்',
    description: 'Made with ripe Alphonso mangoes in season. 250 g jar.',
    descriptionTa: 'பருவ அல்போன்சா மாம்பழங்களில் செய்த ஜாம். 250 கி.',
    photo: 'p-mango-jam',
    variants: [v('250g', '250 g', '250 கி', 240, 11)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.8,
    reviews: 29,
    badges: ['no_preservatives'],
  },
  {
    key: 'lavender-soap',
    maker: 'nila_naturals',
    category: 'beauty',
    title: 'Lavender Handmade Soap',
    titleTa: 'லாவெண்டர் கைச் சோப்பு',
    description: 'Cold-process soap with lavender oil and shea butter. 100 g bar.',
    descriptionTa: 'லாவெண்டர் எண்ணெய், ஷியா வெண்ணெயுடன் கைச் சோப்பு. 100 கி.',
    photo: 'p-lavender-soap',
    variants: [v('100g', '100 g', '100 கி', 180, 25)],
    madeToOrder: false,
    leadTimeDays: null,
    rating: 4.6,
    reviews: 33,
    badges: ['handmade', 'eco'],
  },
];

export const productId = (key: string) => uuidFor(`product:${key}`);
export const variantId = (productKey: string, key: string) =>
  uuidFor(`variant:${productKey}:${key}`);
export const productByKey = (key: string) => DEMO_PRODUCTS.find((p) => p.key === key)!;
export const productById = (id: string) => DEMO_PRODUCTS.find((p) => productId(p.key) === id);
