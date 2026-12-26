import { APP_NAME } from '@xatu/config/brand';
import { lightColors } from '@xatu/config/colors';
import type { GrievanceOfficer, LegalLanguage } from '@xatu/shared';
import { escapeHtml, STYLE, topBar } from '../content/web-preview.js';

export type SitePage = 'home' | 'support';
const PATHS: Record<SitePage, string> = { home: '/', support: '/support' };

const TEXT = {
  en: {
    homeTitle: 'Homemade and handmade, near you',
    intro:
      '{app} is an app for finding home makers in Trichy: food, crafts, plants and more, in Tamil and English.',
    soon: 'The app is coming to Google Play and the App Store.',
    home: [
      [
        'Find makers near you',
        'See what people in your area make at home and by hand. Save what you like and follow the makers you want to hear from.',
      ],
      [
        'Open your own shop',
        'If you cook, stitch, grow or make something yourself, add your products with photos from your phone.',
      ],
      ['Every shop is checked', 'Our team looks at each shop before it opens in the app.'],
    ],
    supportTitle: 'Help and support',
    support: [
      'In the app, open Profile, then Help & support. You can send us a complaint there and follow its answer.',
      'To report a shop, a product, a video or a chat, use Report on that page in the app. You can also block a chat.',
    ],
    write: 'Write to us',
    officer: 'Grievance officer',
    links: {
      support: 'Support',
      privacy: 'Privacy policy',
      terms: 'Terms',
      deletion: 'Delete your account',
    },
  },
  ta: {
    homeTitle: 'உங்கள் அருகில், வீட்டிலும் கையாலும் செய்தவை',
    intro:
      'திருச்சியின் வீட்டுத் தயாரிப்பாளர்களைக் கண்டறிய உதவும் ஆப் {app}: உணவு, கைவினைப் பொருட்கள், செடிகள் மற்றும் பல, தமிழிலும் ஆங்கிலத்திலும்.',
    soon: 'ஆப் விரைவில் Google Play, App Store இரண்டிலும் வரும்.',
    home: [
      [
        'அருகில் உள்ள தயாரிப்பாளர்களைக் கண்டறியுங்கள்',
        'உங்கள் பகுதியில் வீட்டிலும் கையாலும் செய்வதைப் பாருங்கள். பிடித்ததைச் சேமியுங்கள், பிடித்த தயாரிப்பாளரைப் பின்தொடருங்கள்.',
      ],
      [
        'உங்கள் கடையைத் திறங்கள்',
        'நீங்களே சமைத்தால், தைத்தால், செடி வளர்த்தால் அல்லது ஏதாவது செய்தால், உங்கள் போனிலிருந்தே படங்களுடன் பொருட்களைச் சேர்க்கலாம்.',
      ],
      [
        'ஒவ்வொரு கடையும் சரிபார்க்கப்படுகிறது',
        'ஆப்பில் திறக்கும் முன் ஒவ்வொரு கடையையும் எங்கள் குழு பார்க்கிறது.',
      ],
    ],
    supportTitle: 'உதவி மற்றும் ஆதரவு',
    support: [
      'ஆப்பில் சுயவிவரம், பிறகு உதவி மற்றும் ஆதரவு என்பதைத் திறக்கவும். அங்கே புகார் அனுப்பி அதன் பதிலையும் பார்க்கலாம்.',
      'கடை, பொருள், வீடியோ அல்லது அரட்டையைப் புகாரளிக்க, ஆப்பில் அதே பக்கத்தில் உள்ள புகாரளி என்பதைப் பயன்படுத்தவும். அரட்டையைத் தடுக்கவும் முடியும்.',
    ],
    write: 'எங்களுக்கு எழுதுங்கள்',
    officer: 'குறைதீர்ப்பு அலுவலர்',
    links: {
      support: 'உதவி',
      privacy: 'தனியுரிமைக் கொள்கை',
      terms: 'விதிமுறைகள்',
      deletion: 'கணக்கை நீக்க',
    },
  },
} as const;

const HOME_STYLE = `
.hero{max-width:68rem;margin:0 auto;padding:1rem 1.25rem 0;display:grid;grid-template-columns:minmax(0,1fr);gap:1rem;overflow:hidden}
.hero h1{font-size:clamp(2.1rem,7vw,3.6rem);line-height:1.1;margin:.5rem 0 1rem;max-width:14ch}
.hero h1:lang(ta){font-size:clamp(1.5rem,5.4vw,2.7rem);line-height:1.35;max-width:18ch}
.hero p{margin:0 0 1rem;max-width:32rem;font-size:1.1rem}
.hero .soon{font-weight:600}
.hero .actions{flex-direction:row;flex-wrap:wrap;margin:0 0 1rem}
.hero .actions a{background:var(--on-top);color:var(--top)}
.hero img{display:block;width:min(19rem,78vw);height:auto;margin:0 auto;-webkit-mask:radial-gradient(closest-side,#000 70%,transparent);mask:radial-gradient(closest-side,#000 70%,transparent)}
.home{max-width:68rem;padding-top:2.5rem}
.home section{max-width:36rem}
.home section+section{margin-top:2rem}
.home h2{font-size:1.45rem;margin:0 0 .35rem}
.home p{margin:0}
@media (min-width:52rem){
.hero{grid-template-columns:1.15fr 1fr;align-items:center;padding-top:0}
.hero img{width:100%;max-width:27rem}
.home{padding-top:4rem;padding-bottom:4rem}
.home section{display:grid;grid-template-columns:1fr 1.35fr;gap:3rem;max-width:none;align-items:baseline}
}
`;

/** The same page in the other language. */
export function languageLink(path: string, lang: LegalLanguage): string {
  const other: LegalLanguage = lang === 'ta' ? 'en' : 'ta';
  return `<a href="${path}?lang=${other}" lang="${other}">${other === 'ta' ? 'தமிழ்' : 'English'}</a>`;
}

/** Links between the website's pages, at the end of each one. */
export function siteFooter(lang: LegalLanguage): string {
  const t = TEXT[lang].links;
  const link = (href: string, label: string) => `<a href="${href}?lang=${lang}">${label}</a>`;
  return `<footer class="foot"><nav>${[link('/support', t.support), link('/privacy', t.privacy), link('/terms', t.terms), link('/account-deletion', t.deletion)].join('')}</nav></footer>`;
}

const fill = (s: string) => escapeHtml(s.replaceAll('{app}', APP_NAME));

function shell(page: SitePage, lang: LegalLanguage, title: string, hero: string, body: string) {
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="theme-color" content="${lightColors.plum}">
    <meta name="description" content="${fill(TEXT[lang].intro)}">
    <title>${title}</title>
    <style>${STYLE}${page === 'home' ? HOME_STYLE : ''}</style>
  </head>
  <body>
    <header class="top">
      ${topBar(languageLink(PATHS[page], lang), `/?lang=${lang}`)}
      ${hero}
    </header>
    ${body}
    ${siteFooter(lang)}
  </body>
</html>`;
}

/**
 * The website's front page. The download buttons appear once the store addresses are set
 * (PLAY_STORE_URL, APP_STORE_URL). No scripts, no tracking.
 */
export function homePageHtml(lang: LegalLanguage, stores: { play: string; apple: string }): string {
  const t = TEXT[lang];
  const store = (url: string, label: string) =>
    url ? `<a href="${escapeHtml(url)}">${label}</a>` : '';
  const buttons = store(stores.play, 'Google Play') + store(stores.apple, 'App Store');
  const hero = `<div class="hero">
        <div>
          <h1>${escapeHtml(t.homeTitle)}</h1>
          <p>${fill(t.intro)}</p>
          ${buttons ? `<div class="actions">${buttons}</div>` : `<p class="soon">${t.soon}</p>`}
        </div>
        <img src="/site/stork.webp" width="600" height="784" alt="">
      </div>`;
  const body = `<main class="home">
      ${t.home.map(([h, p]) => `<section><h2>${fill(h)}</h2><p>${fill(p)}</p></section>`).join('\n      ')}
    </main>`;
  return shell('home', lang, `${escapeHtml(APP_NAME)} · ${escapeHtml(t.homeTitle)}`, hero, body);
}

/** The support page both stores ask for. */
export function supportPageHtml(
  lang: LegalLanguage,
  supportEmail: string,
  officer: GrievanceOfficer,
): string {
  const t = TEXT[lang];
  const p = (s: string) => `<p>${fill(s)}</p>`;
  const mail = escapeHtml(supportEmail);
  const body = `<main>
      <h1>${escapeHtml(t.supportTitle)}</h1>
      ${t.support.map(p).join('\n      ')}
      ${supportEmail ? `<h2>${t.write}</h2><p><a href="mailto:${mail}">${mail}</a></p>` : ''}
      ${
        officer.configured
          ? `<h2>${t.officer}</h2>${[`${officer.name}, ${officer.designation}`, officer.email, officer.phone, officer.address].map(p).join('')}`
          : ''
      }
    </main>`;
  return shell(
    'support',
    lang,
    `${escapeHtml(t.supportTitle)} · ${escapeHtml(APP_NAME)}`,
    '',
    body,
  );
}
