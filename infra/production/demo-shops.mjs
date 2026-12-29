// Demo shops for testers (owner's request, 29 Dec 2026). They say "(Demo)", carry no Verified
// badge, reviews or KYC, and nobody can sign in to them. Remove them before the public launch and
// before ordering or payments are turned on. Runs inside the API container (see README):
//   node --input-type=module - add < demo-shops.mjs
//   node --input-type=module - remove < demo-shops.mjs     (hides them; nothing is deleted)
// Safe to run again: what is already there is kept.
//
// Photos: WordPress Photo Directory, all CC0 (no credit needed). The page of each one is
// https://wordpress.org/photos/photo/<first 10 characters of the file name>/
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';

const { PrismaClient } = await import('./dist/src/generated/prisma/client.js');
const { env } = await import('./dist/src/config/env.js');
const { processImage } = await import('./dist/src/modules/media/image-processor.js');
const r2 = await import('./dist/src/modules/media/r2-storage.js');
const local = await import('./dist/src/modules/media/local-storage.js');

const isLocal = env.MEDIA_STORAGE === 'local';
const storage = isLocal ? new local.LocalStorage() : new r2.R2Storage();
const variants = isLocal ? new local.LocalImageVariants() : new r2.CloudflareImageVariants();
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const PHOTOS = 'https://pd.w.org/';
const NOTE_EN = 'This is a demo shop for testing the app, not a real maker.';
const NOTE_TA = 'இது செயலியைச் சோதிக்க வைத்த மாதிரி கடை, உண்மையான கடை அல்ல.';
const everyDay = [{ open: '09:00', close: '19:00' }];
const openingHours = Object.fromEntries(
  ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((day) => [day, everyDay]),
);

// The phone numbers start with 0 after +91: no Indian mobile does, so no one can ever sign in.
const shops = [
  {
    phone: '+910000000001',
    handle: 'demo_cauvery_clay',
    name: 'Cauvery Clay Works (Demo)',
    category: 'terracotta',
    area: 'Woraiyur',
    city: 'Trichy',
    pincode: '620003',
    lat: 10.8285,
    lng: 78.6795,
    delivery: true,
    storyEn: 'Lamps, planters and cooking pots shaped on the wheel and fired in small batches.',
    storyTa: 'சக்கரத்தில் வனைந்து, சிறு அளவில் சுட்ட விளக்குகள், தொட்டிகள், சமையல் பானைகள்.',
    cover: '2024/04/146616d91cad8433.09692239-1536x1024.jpg',
    products: [
      [
        'Terracotta garden planter',
        'டெரகோட்டா செடி தொட்டி',
        22000,
        14,
        '2026/06/836a26e0aa999a88.68938315-1536x972.jpg',
        'Unglazed planter with a carved rim and a drain hole. About 10 inches tall.',
        'விளிம்பில் வேலைப்பாடு கொண்ட, நீர் வடியும் துளையுள்ள தொட்டி. சுமார் 10 அங்குல உயரம்.',
      ],
      [
        'Painted clay water pot',
        'வண்ணம் தீட்டிய மண் பானை',
        45000,
        6,
        '2026/07/7256a58a4feb8e1e9.43578409-1536x864.jpeg',
        'Hand-painted pot with a lid. Keeps water cool without a fridge. Holds about 5 litres.',
        'கையால் வண்ணம் தீட்டிய மூடியுள்ள பானை. தண்ணீரைக் குளிர்ச்சியாக வைக்கும். சுமார் 5 லிட்டர்.',
      ],
      [
        'Clay agal lamps, set of 6',
        'மண் அகல் விளக்கு, 6',
        9000,
        40,
        '2025/08/840689fc1739b11b5.76253414-1152x1536.jpg',
        'Plain clay lamps for daily puja and Karthigai. Soak in water once before the first use.',
        'தினசரி பூஜைக்கும் கார்த்திகைக்கும் ஏற்ற மண் விளக்குகள். முதல் முறைக்கு முன் நீரில் ஊற வைக்கவும்.',
      ],
      [
        'Clay cooking pot (man chatti)',
        'மண் சட்டி',
        35000,
        9,
        '2025/11/671691ab0a5f39bb4.02462930-1536x1152.jpeg',
        'For fish curry and kuzhambu on a gas stove. Season it with rice water before cooking.',
        'மீன் குழம்பு, காரக்குழம்புக்கு ஏற்ற சட்டி. சமைக்கும் முன் அரிசி கழுவிய நீரில் பழக்கவும்.',
      ],
    ],
  },
  {
    phone: '+910000000002',
    handle: 'demo_thillai_jewels',
    name: 'Thillai Jewels (Demo)',
    category: 'jewellery',
    area: 'Thillai Nagar',
    city: 'Trichy',
    pincode: '620018',
    lat: 10.8262,
    lng: 78.6835,
    delivery: true,
    storyEn: 'Jhumkas, bangles and temple-style sets for festivals and everyday wear.',
    storyTa: 'விழாக்களுக்கும் தினசரி அணிவதற்கும் ஜிமிக்கி, வளையல், கோயில் பாணி நகைகள்.',
    cover: '2025/10/71468eb73fe3b7a59.80745187-1152x1536.jpg',
    products: [
      [
        'Antique jhumka earrings',
        'ஆன்டிக் ஜிமிக்கி',
        35000,
        8,
        '2022/11/1363710eb6d24e43.25954686-864x1536.jpeg',
        'Oxidised metal jhumkas with a flower stud. Light enough for a full day.',
        'பூ வடிவ தோடுடன் ஆன்டிக் ஜிமிக்கி. நாள் முழுவதும் அணியும் அளவு எடை குறைவு.',
      ],
      [
        'Red stone bangles, set of 8',
        'சிவப்பு கல் வளையல், 8',
        24000,
        12,
        '2026/06/5076a2421a89d38c4.74477380-1536x1152.jpg',
        'Red bangles with gold and silver stone work. Size 2.6.',
        'தங்க, வெள்ளி நிறக் கல் வேலைப்பாடு கொண்ட சிவப்பு வளையல்கள். அளவு 2.6.',
      ],
      [
        'Glass bangles, one dozen',
        'கண்ணாடி வளையல், ஒரு டஜன்',
        12000,
        30,
        '2026/12/6606b283ca5806949.89832462-1230x1536.jpg',
        'Pick yellow, red, teal or green. Tell the maker your size in chat.',
        'மஞ்சள், சிவப்பு, நீலப்பச்சை, பச்சை நிறங்கள். உங்கள் அளவை சாட்டில் சொல்லுங்கள்.',
      ],
      [
        'Temple-style pendant chain',
        'கோயில் பாணி டாலர் செயின்',
        89000,
        5,
        '2023/11/365654b670966e6e1.05428148-1536x864.jpg',
        'Gold-tone imitation chain with a pink stone pendant. Not real gold.',
        'இளஞ்சிவப்பு கல் டாலருடன் தங்க நிற கவரிங் செயின். உண்மையான தங்கம் அல்ல.',
      ],
    ],
  },
  {
    phone: '+910000000003',
    handle: 'demo_malar_mehndi',
    name: 'Malar Mehndi Art (Demo)',
    category: 'henna',
    area: 'K K Nagar',
    city: 'Trichy',
    pincode: '620021',
    lat: 10.7602,
    lng: 78.6965,
    delivery: false,
    storyEn: 'Bridal and festival mehndi, drawn by hand with fresh natural henna.',
    storyTa: 'மணப்பெண்களுக்கும் விழாக்களுக்கும் இயற்கை மருதாணியில் கையால் வரையும் மெஹந்தி.',
    cover: '2025/01/57267779ef04ddfc9.70078573-1152x1536.jpg',
    products: [
      [
        'Bridal mehndi, both hands',
        'மணப்பெண் மெஹந்தி, இரு கைகள்',
        250000,
        4,
        '2025/01/1156777a2c2706394.01526632-1152x1536.jpg',
        'Full design up to the wrist on both hands. Takes about 3 hours.',
        'இரு கைகளிலும் மணிக்கட்டு வரை முழு வடிவமைப்பு. சுமார் 3 மணி நேரம் ஆகும்.',
        3,
      ],
      [
        'Floral mehndi, one hand',
        'பூ மெஹந்தி, ஒரு கை',
        30000,
        10,
        '2024/05/8146639cbb0d5f696.80836176-1536x1024.jpg',
        'A light flower and vine design for functions. Takes about 30 minutes.',
        'விழாக்களுக்கு ஏற்ற எளிய பூ, கொடி வடிவமைப்பு. சுமார் 30 நிமிடம்.',
        1,
      ],
      [
        'Palm mehndi design',
        'உள்ளங்கை மெஹந்தி',
        40000,
        10,
        '2024/02/24465c4f6cd78a3a3.56838827-1152x1536.jpg',
        'Palm and wrist design with a lotus motif. Natural henna, no chemicals.',
        'தாமரை வடிவத்துடன் உள்ளங்கை, மணிக்கட்டு வடிவமைப்பு. இயற்கை மருதாணி மட்டும்.',
        1,
      ],
    ],
  },
  {
    phone: '+910000000004',
    handle: 'demo_pachai_garden',
    name: 'Pachai Garden (Demo)',
    category: 'plants',
    area: 'Srirangam',
    city: 'Trichy',
    pincode: '620006',
    lat: 10.8627,
    lng: 78.6935,
    delivery: true,
    storyEn: 'Flowering and indoor plants grown on a home terrace, sold with the pot.',
    storyTa: 'மொட்டை மாடியில் வளர்த்த பூச்செடிகள், வீட்டுச் செடிகள். தொட்டியுடன் கிடைக்கும்.',
    cover: '2026/11/1086b06bc8596dd41.50777216-1152x1536.jpg',
    products: [
      [
        'Marigold plant in clay pot',
        'சாமந்தி செடி, மண் தொட்டி',
        15000,
        15,
        '2026/11/6216afd4569756a17.63610033-1152x1536.jpeg',
        'Already in bloom. Needs full sun and water once a day.',
        'பூத்த நிலையில் உள்ள செடி. நல்ல வெயிலும் தினமும் ஒரு முறை நீரும் தேவை.',
      ],
      [
        'Striped aglaonema',
        'அக்லோனிமா செடி',
        32000,
        7,
        '2026/12/4286b1cdf74405963.83343157-1152x1536.jpg',
        'Indoor plant that does well in low light. Water twice a week.',
        'குறைந்த வெளிச்சத்திலும் வளரும் வீட்டுச் செடி. வாரம் இரு முறை நீர் போதும்.',
      ],
      [
        'Jade plant',
        'ஜேட் செடி',
        25000,
        9,
        '2026/12/3646b0e9e7ab28925.60874237-1152x1536.jpeg',
        'Easy succulent for a sunny window. Water once a week.',
        'வெயில் படும் ஜன்னலுக்கு ஏற்ற எளிய செடி. வாரம் ஒரு முறை நீர் போதும்.',
      ],
      [
        'Yellow hibiscus',
        'மஞ்சள் செம்பருத்தி',
        18000,
        11,
        '2026/12/1056b2f88f5ee2345.03766766-1152x1536.jpg',
        'Large yellow flowers with a red centre. Blooms most of the year.',
        'நடுவில் சிவப்பு நிறத்துடன் பெரிய மஞ்சள் பூக்கள். ஆண்டின் பெரும்பகுதி பூக்கும்.',
      ],
      [
        'Adenium bonsai',
        'அடினியம் போன்சாய்',
        65000,
        4,
        '2026/12/3336b2e8a334ff329.13797789-1152x1536.jpg',
        'Desert rose with a thick base, about 3 years old. Keep it in full sun.',
        'தடித்த அடிப்பகுதி கொண்ட சுமார் 3 வயது அடினியம். நல்ல வெயிலில் வைக்கவும்.',
      ],
    ],
  },
  {
    // Near Thanjavur, more than 25 km from the others, so testers there don't see an empty Home.
    phone: '+910000000005',
    handle: 'demo_thanjai_thottam',
    name: 'Thanjai Thottam (Demo)',
    category: 'plants',
    area: 'Vallam',
    city: 'Thanjavur',
    pincode: '613403',
    lat: 10.7195,
    lng: 79.0587,
    delivery: false,
    storyEn: 'Leafy plants and playful clay planters for balconies and study tables.',
    storyTa: 'பால்கனிக்கும் படிக்கும் மேசைக்கும் ஏற்ற செடிகள், அழகான மண் தொட்டிகள்.',
    cover: '2026/11/6656aeec416e07963.00173821-1152x1536.jpg',
    products: [
      [
        'Snail planter with plant',
        'நத்தை வடிவ தொட்டி, செடியுடன்',
        28000,
        8,
        '2026/11/2006af473c05c2a08.09371955-1152x1536.jpeg',
        'Terracotta snail with a small bushy plant. A nice desk gift.',
        'சிறிய செடியுடன் டெரகோட்டா நத்தை. மேசையில் வைக்க நல்ல பரிசு.',
      ],
      [
        'Chinese evergreen in clay pot',
        'சைனீஸ் எவர்கிரீன், மண் தொட்டி',
        29000,
        6,
        '2026/11/8416af44eacf39651.41099508-1152x1536.jpg',
        'Speckled leaves, good for a shaded corner.',
        'புள்ளி இலைகள் கொண்ட செடி. நிழலான மூலைக்கு ஏற்றது.',
      ],
      [
        'Coleus plant',
        'கோலியஸ் செடி',
        12000,
        16,
        '2026/11/4036af62f09135cb7.59852532-864x1536.jpg',
        'Bright green and yellow leaves. Pinch the tips to keep it bushy.',
        'பச்சை, மஞ்சள் நிற இலைகள். நுனியைக் கிள்ளிவிட்டால் அடர்த்தியாக வளரும்.',
      ],
      [
        'White flowering plant',
        'வெள்ளைப் பூச்செடி',
        16000,
        10,
        '2026/11/6966af681ce0b7819.05271461-1152x1536.jpg',
        'Ruffled white flowers in a terracotta pot.',
        'டெரகோட்டா தொட்டியில் அடுக்கு வெள்ளைப் பூக்கள்.',
      ],
    ],
  },
];

/** The same steps as an upload from the app: checked, metadata stripped, stored, sizes warmed. */
async function addPhoto(ownerId, purpose, path) {
  const res = await fetch(PHOTOS + path, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Photo ${path}: ${res.status}`);
  const original = Buffer.from(await res.arrayBuffer());
  const photo = await processImage(original, 'image/jpeg');
  if (!photo.ok) throw new Error(`Photo ${path}: ${photo.reason}`);
  const id = randomUUID();
  const storageKey = `media/${id}.jpg`;
  await storage.write(storageKey, photo.body, photo.contentType);
  await variants.register(storageKey, photo.body);
  await prisma.mediaAsset.create({
    data: {
      id,
      ownerId,
      purpose,
      status: 'ready',
      storageKey,
      uploadKey: `uploads/${ownerId}/${id}`,
      declaredType: 'image/jpeg',
      declaredBytes: original.length,
      contentType: photo.contentType,
      byteSize: photo.body.length,
      width: photo.width,
      height: photo.height,
      blurhash: photo.blurhash,
      readyAt: new Date(),
    },
  });
  return id;
}

async function addShop(s) {
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: s.category } });
  if (category.requiresFssai) throw new Error('No demo food shops: food needs a real FSSAI number');
  const user = await prisma.user.upsert({
    where: { phone: s.phone },
    update: {},
    create: { phone: s.phone, name: s.name, roles: ['buyer', 'seller'], city: s.city },
  });
  let shop = await prisma.sellerProfile.findUnique({ where: { userId: user.id } });
  // A draft until the photos and the place are in, so a half-made shop is never shown.
  shop ??= await prisma.sellerProfile.create({
    data: {
      userId: user.id,
      handle: s.handle,
      businessName: s.name,
      categoryId: category.id,
      storyEn: `${s.storyEn} ${NOTE_EN}`,
      storyTa: `${s.storyTa} ${NOTE_TA}`,
      areaName: s.area,
      city: s.city,
      pincode: s.pincode,
      openingHours,
      pickupAddressLine: `Demo shop, no real address, ${s.area}`,
      localDelivery: s.delivery,
    },
  });
  if (!shop.coverMediaId) {
    const coverMediaId = await addPhoto(user.id, 'shop_cover', s.cover);
    await prisma.sellerProfile.update({ where: { id: shop.id }, data: { coverMediaId } });
  }
  for (const [i, p] of s.products.entries()) {
    const [title, titleTa, pricePaise, stock, photo, description, descriptionTa, leadTimeDays] = p;
    const sku = `${s.handle}-${i + 1}`;
    if (await prisma.product.findFirst({ where: { sellerId: shop.id, sku } })) continue;
    const mediaId = await addPhoto(user.id, 'product_photo', photo);
    await prisma.product.create({
      data: {
        sellerId: shop.id,
        categoryId: category.id,
        sku,
        title,
        titleTa,
        description,
        descriptionTa,
        madeToOrder: !!leadTimeDays,
        leadTimeDays: leadTimeDays ?? null,
        fulfilmentModes: s.delivery ? ['pickup', 'local_delivery'] : ['pickup'],
        status: 'active',
        moderationStatus: 'live',
        publishedAt: new Date(),
        media: { create: { mediaId, position: 0 } },
        variants: {
          create: {
            pricePaise: BigInt(pricePaise),
            stock,
            movements: { create: { delta: stock, stockAfter: stock, reason: 'listing_created' } },
          },
        },
      },
    });
  }
  await prisma.$executeRaw`
    UPDATE seller_profiles
    SET location = ST_SetSRID(ST_MakePoint(${s.lng}, ${s.lat}), 4326)::geography,
        approx_location = ST_SetSRID(ST_MakePoint(${Math.round(s.lng * 100) / 100}, ${Math.round(s.lat * 100) / 100}), 4326)::geography
    WHERE id = ${shop.id}::uuid`;
  // Back on sale after an earlier "remove", too.
  await prisma.product.updateMany({ where: { sellerId: shop.id }, data: { status: 'active' } });
  await prisma.sellerProfile.update({ where: { id: shop.id }, data: { status: 'active' } });
}

const phones = shops.map((s) => s.phone);
const command = process.argv.at(-1);
try {
  if (command === 'add') {
    for (const s of shops) {
      await addShop(s);
      console.log(`${s.name}: ${s.products.length} products`);
    }
  } else if (command === 'remove') {
    const seller = { user: { phone: { in: phones } } };
    const products = await prisma.product.updateMany({
      where: { seller },
      data: { status: 'archived' },
    });
    const closed = await prisma.sellerProfile.updateMany({
      where: seller,
      data: { status: 'closed' },
    });
    console.log(`Hidden: ${closed.count} shops, ${products.count} products`);
  } else {
    throw new Error('Usage: demo-shops.mjs add|remove');
  }
} finally {
  await prisma.$disconnect();
}
