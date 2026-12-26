import { APP_ID, APP_NAME, APP_SCHEME } from '@xatu/config/brand';
import { darkColors, lightColors } from '@xatu/config/colors';
import { VAROR_MARK, VAROR_WORD } from '@xatu/config/logo';
import { formatPaise, type PublicProduct, type PublicShop } from '@xatu/shared';

/**
 * Small web pages for shared links: what WhatsApp and browsers show when the app isn't installed
 * (or before universal links / App Links are verified). No scripts at all; every value a seller
 * wrote is HTML-escaped, including inside attributes. No "money held" or Protected Pay wording.
 */

const vars = (c: typeof lightColors | typeof darkColors) =>
  `--surface:${c.surface};--raised:${c.surfaceRaised};--ink:${c.ink};--muted:${c.inkMuted};--line:${c.line};--action:${c.brand};--on-action:${c.onBrand};--soft:${c.sageSoft};--focus:${c.focusRing}`;

/**
 * The look of every web page, from the brand tokens (light and dark). The green top is the same
 * in both. Tap targets are at least 48px; text scales with the browser.
 */
export const STYLE = `
@font-face{font-family:Figtree;src:url(/site/figtree.woff2) format("woff2");font-weight:300 900;font-display:swap}
:root{--top:${lightColors.plum};--on-top:${lightColors.onPlum};${vars(lightColors)}}
@media (prefers-color-scheme:dark){:root{${vars(darkColors)}}}
*{box-sizing:border-box}
body{margin:0;background:var(--surface);color:var(--ink);font:1rem/1.6 Figtree,system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Tamil",sans-serif;overflow-wrap:anywhere}
a{color:var(--action);text-underline-offset:.2em}
:focus-visible{outline:3px solid var(--focus);outline-offset:3px;border-radius:6px}
.top{background:var(--top);color:var(--on-top)}
.top :focus-visible{outline-color:var(--on-top)}
.bar{display:flex;flex-wrap:wrap;gap:0 1rem;align-items:center;justify-content:space-between;max-width:68rem;margin:0 auto;padding:.5rem 1.25rem}
.bar a{display:inline-flex;align-items:center;min-height:48px;color:inherit;font-weight:600}
.logo{gap:.6rem;text-decoration:none}
.logo svg{display:block}
main{max-width:40rem;margin:0 auto;padding:1.5rem 1.25rem 3rem}
.photo{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:cover;border-radius:16px;background:var(--line)}
.photo.wide{aspect-ratio:16/9}
h1{font-size:1.9rem;font-weight:800;line-height:1.2;letter-spacing:-.01em;text-wrap:balance;margin:1rem 0 .5rem;overflow-wrap:anywhere}
h2{font-size:1.2rem;font-weight:700;line-height:1.35;margin:2rem 0 .25rem}
:lang(ta){letter-spacing:0}
h1:lang(ta){font-size:1.6rem;line-height:1.4}
.ta{margin:0;color:var(--muted)}
.price{font-size:1.4rem;font-weight:700;margin:.5rem 0}
.maker{color:var(--muted);margin:.25rem 0}
.story{margin:.75rem 0;overflow-wrap:anywhere}
.actions{display:flex;flex-direction:column;gap:.75rem;margin-top:1.5rem}
.actions a{display:flex;align-items:center;justify-content:center;min-height:48px;padding:.75rem 1.25rem;border-radius:999px;text-decoration:none;font-weight:600;text-align:center}
.primary{background:var(--action);color:var(--on-action)}
.secondary{border:1px solid var(--line);background:var(--raised);color:var(--ink)}
.foot{border-top:1px solid var(--line)}
.foot nav{display:flex;flex-wrap:wrap;gap:0 1.75rem;max-width:68rem;margin:0 auto;padding:1rem 1.25rem 2rem}
.foot a{display:inline-flex;align-items:center;min-height:48px;color:var(--ink)}
`;

/** The green strip with the logo that every page starts with. */
export function topBar(extra = '', home = '/'): string {
  const { ring, belly, body, eye, bag } = VAROR_MARK;
  return `<div class="bar">
        <a class="logo" href="${home}" aria-label="${escapeHtml(APP_NAME)}">
          <svg width="49" height="40" viewBox="${VAROR_MARK.viewBox}" aria-hidden="true"><path fill="${lightColors.brandFill}" d="${ring}${belly}"/><path fill="${lightColors.onPlum}" d="${body}${eye}"/><rect fill="${lightColors.coral}" x="${bag.x}" y="${bag.y}" width="${bag.width}" height="${bag.height}" rx="${bag.rx}"/></svg>
          <svg width="90" height="20" viewBox="${VAROR_WORD.viewBox}" aria-hidden="true"><path fill="none" stroke="${lightColors.onPlum}" stroke-width="${VAROR_WORD.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" d="${VAROR_WORD.path}"/></svg>
        </a>
        ${extra}
      </div>`;
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

export interface PreviewLinks {
  /** Canonical https link for og:url, e.g. https://example.in/p/<id>. */
  webUrl: string;
  /** The same page inside the app, e.g. varor://p/<id>. */
  appPath: string;
  appStoreUrl: string;
}

const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${APP_ID}`;

/** Content-Security-Policy: no scripts, no frames, no forms; images only from us and our media hosts. */
export function previewCsp(imageOrigins: string[]): string {
  const img = ["'self'", 'data:', ...imageOrigins].join(' ');
  return [
    "default-src 'none'",
    `img-src ${img}`,
    "style-src 'unsafe-inline'",
    "font-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

interface PageInput {
  title: string;
  description: string;
  imageUrl: string | null;
  ogType: 'product' | 'profile' | 'video.other';
  links: PreviewLinks;
  body: string;
}

function page({ title, description, imageUrl, ogType, links, body }: PageInput): string {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const meta = [
    `<meta property="og:site_name" content="${escapeHtml(APP_NAME)}">`,
    `<meta property="og:type" content="${ogType}">`,
    `<meta property="og:title" content="${t}">`,
    `<meta property="og:description" content="${d}">`,
    `<meta property="og:url" content="${escapeHtml(links.webUrl)}">`,
    imageUrl ? `<meta property="og:image" content="${escapeHtml(imageUrl)}">` : '',
    `<meta name="twitter:card" content="${imageUrl ? 'summary_large_image' : 'summary'}">`,
    `<meta name="description" content="${d}">`,
    `<link rel="canonical" href="${escapeHtml(links.webUrl)}">`,
  ]
    .filter(Boolean)
    .join('\n    ');
  const appStore = links.appStoreUrl
    ? `<a class="secondary" href="${escapeHtml(links.appStoreUrl)}">App Store</a>`
    : '';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>${t} · ${escapeHtml(APP_NAME)}</title>
    ${meta}
    <style>${STYLE}</style>
  </head>
  <body>
    <header class="top">${topBar()}</header>
    <main>
      ${body}
      <div class="actions">
        <a class="primary" href="${escapeHtml(links.appPath)}">Open in ${escapeHtml(APP_NAME)} · <span lang="ta">${escapeHtml(APP_NAME)}-இல் திறக்கவும்</span></a>
        <a class="secondary" href="${PLAY_STORE_URL}">Google Play</a>
        ${appStore}
      </div>
    </main>
  </body>
</html>
`;
}

export function productPreviewHtml(product: PublicProduct, links: PreviewLinks): string {
  const price = Math.min(...product.variants.map((v) => v.pricePaise));
  const priceText = product.variants.length > 1 ? `from ${formatPaise(price)}` : formatPaise(price);
  const place = [product.maker.areaName, product.maker.city].filter(Boolean).join(', ');
  const story = product.description ?? product.descriptionTa ?? '';
  const photo = product.photos[0] ?? null;
  const description = clip(
    `${priceText} · ${product.maker.businessName}${place ? `, ${place}` : ''}${story ? ` · ${story}` : ''}`,
    200,
  );
  const body = `
      ${photo ? `<img class="photo" src="${escapeHtml(photo.urls.card)}" width="${photo.width}" height="${photo.height}" alt="${escapeHtml(product.title)}">` : ''}
      <h1>${escapeHtml(product.title)}</h1>
      ${product.titleTa ? `<p class="ta" lang="ta">${escapeHtml(product.titleTa)}</p>` : ''}
      <p class="price">${escapeHtml(priceText)}</p>
      <p class="maker">${escapeHtml(product.maker.businessName)}${place ? ` · ${escapeHtml(place)}` : ''}</p>
      ${story ? `<p class="story">${escapeHtml(clip(story, 400))}</p>` : ''}`;
  return page({
    title: product.title,
    description,
    imageUrl: photo?.urls.card ?? null,
    ogType: 'product',
    links,
    body,
  });
}

export function reelPreviewHtml(
  reel: {
    caption: string;
    coverUrl: string | null;
    shop: { handle: string; businessName: string; place: string };
  },
  links: PreviewLinks,
): string {
  const caption = clip(reel.caption, 400);
  const title = `${reel.shop.businessName} · Reel`;
  const description = clip(
    `${caption ? `${caption} · ` : ''}${reel.shop.businessName}${reel.shop.place ? `, ${reel.shop.place}` : ''}`,
    200,
  );
  const body = `
      ${reel.coverUrl ? `<img class="photo" src="${escapeHtml(reel.coverUrl)}" alt="${escapeHtml(reel.shop.businessName)}">` : ''}
      <h1>${escapeHtml(reel.shop.businessName)}</h1>
      ${reel.shop.place ? `<p class="maker">${escapeHtml(reel.shop.place)}</p>` : ''}
      ${caption ? `<p class="story">${escapeHtml(caption)}</p>` : ''}`;
  return page({
    title,
    description,
    imageUrl: reel.coverUrl,
    ogType: 'video.other',
    links,
    body,
  });
}

export function shopPreviewHtml(shop: PublicShop, links: PreviewLinks): string {
  const place = [shop.areaName, shop.city].filter(Boolean).join(', ');
  const story = shop.storyEn ?? shop.storyTa ?? '';
  const description = clip(
    `${place}${shop.category ? ` · ${shop.category.nameEn}` : ''}${story ? ` · ${story}` : ''}`,
    200,
  );
  const body = `
      ${shop.cover ? `<img class="photo wide" src="${escapeHtml(shop.cover.urls.card)}" width="${shop.cover.width}" height="${shop.cover.height}" alt="${escapeHtml(shop.businessName)}">` : ''}
      <h1>${escapeHtml(shop.businessName)}</h1>
      <p class="maker">${escapeHtml(place)}${shop.category ? ` · ${escapeHtml(shop.category.nameEn)}` : ''}</p>
      ${story ? `<p class="story">${escapeHtml(clip(story, 400))}</p>` : ''}
      <p class="maker">${shop.liveProductCount} products</p>`;
  return page({
    title: shop.businessName,
    description,
    imageUrl: shop.cover?.urls.card ?? null,
    ogType: 'profile',
    links,
    body,
  });
}

/** Order Together (prompt 29): who is ordering from where and until when; never who joined. */
export function groupPreviewHtml(
  g: { shopName: string; title: string | null; closesAt: Date; open: boolean },
  links: PreviewLinks,
): string {
  const closes = g.closesAt.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  const title = g.title ? `${g.title} · ${g.shopName}` : `Group order · ${g.shopName}`;
  const line = g.open ? `Join before ${closes}` : 'This group order has closed';
  const body = `
      <h1>${escapeHtml(title)}</h1>
      <p class="maker">${escapeHtml(line)}</p>
      <p class="story">Pick your own items and pay for yourself in the app. Everyone picks up together.</p>`;
  return page({
    title,
    description: `${line}. Pick your own items and pay for yourself.`,
    imageUrl: null,
    ogType: 'profile',
    links,
    body,
  });
}

export function notFoundHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="robots" content="noindex">
    <title>Not available · ${escapeHtml(APP_NAME)}</title>
    <style>${STYLE}</style>
  </head>
  <body>
    <header class="top">${topBar()}</header>
    <main>
      <h1>This isn't available any more</h1>
      <p class="story" lang="ta">இது இப்போது கிடைக்கவில்லை</p>
      <div class="actions">
        <a class="primary" href="${APP_SCHEME}://">Open ${escapeHtml(APP_NAME)}</a>
        <a class="secondary" href="${PLAY_STORE_URL}">Google Play</a>
      </div>
    </main>
  </body>
</html>
`;
}

/**
 * The grievance officer page (Consumer Protection (E-Commerce) Rules 2020, prompt 19). Script
 * free, like the previews. Until the owner fills in the officer's details, says so plainly.
 */
export function grievanceOfficerHtml(o: {
  name: string;
  designation: string;
  email: string;
  phone: string;
  address: string;
  configured: boolean;
}): string {
  const row = (label: string, ta: string, value: string) =>
    `<p><strong>${label}</strong> · <span lang="ta">${ta}</span><br>${escapeHtml(value)}</p>`;
  const details = o.configured
    ? [
        row('Name', 'பெயர்', `${o.name}, ${o.designation}`),
        row('Email', 'மின்னஞ்சல்', o.email),
        row('Phone', 'தொலைபேசி', o.phone),
        row('Address', 'முகவரி', o.address),
      ].join('\n      ')
    : `<p>The grievance officer's details will be published here before launch.</p>
      <p lang="ta">குறை தீர்க்கும் அலுவலரின் விவரங்கள் தொடங்குவதற்கு முன் இங்கே வெளியிடப்படும்.</p>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>Grievance officer · ${escapeHtml(APP_NAME)}</title>
    <style>${STYLE}</style>
  </head>
  <body>
    <header class="top">${topBar()}</header>
    <main>
      <h1>Grievance officer</h1>
      <p class="story" lang="ta">குறை தீர்க்கும் அலுவலர்</p>
      ${details}
      <p>Raise a grievance from the app (Profile → Help → Raise a grievance). We acknowledge every grievance within 48 hours and resolve it within one month.</p>
      <p lang="ta">செயலியில் இருந்து புகார் அளிக்கலாம் (சுயவிவரம் → உதவி → புகார் அளி). ஒவ்வொரு புகாரையும் 48 மணி நேரத்திற்குள் ஏற்று, ஒரு மாதத்திற்குள் தீர்வு காண்போம்.</p>
      <div class="actions">
        <a class="primary" href="${APP_SCHEME}://grievance">Open ${escapeHtml(APP_NAME)}</a>
      </div>
    </main>
  </body>
</html>
`;
}
