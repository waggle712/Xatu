import { APP_NAME } from '@xatu/config/brand';
import type { GrievanceOfficer, LegalLanguage } from '@xatu/shared';
import { escapeHtml, STYLE } from '../content/web-preview.js';

export type SitePage = 'home' | 'support';
const PATHS: Record<SitePage, string> = { home: '/', support: '/support' };

const TEXT = {
  en: {
    homeTitle: 'Homemade and handmade, near you',
    home: [
      '{app} is an app for finding home makers in Trichy: food, crafts, plants and more, in Tamil and English.',
      'See what people near you make, save what you like and follow a maker. If you make something yourself, you can open a shop. Our team checks every shop before it opens.',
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
    home: [
      'திருச்சியின் வீட்டுத் தயாரிப்பாளர்களைக் கண்டறிய உதவும் ஆப் {app}: உணவு, கைவினைப் பொருட்கள், செடிகள் மற்றும் பல, தமிழிலும் ஆங்கிலத்திலும்.',
      'அருகில் உள்ளவர்கள் செய்வதைப் பாருங்கள், பிடித்ததைச் சேமியுங்கள், தயாரிப்பாளரைப் பின்தொடருங்கள். நீங்களே ஏதாவது செய்தால் கடையைத் திறக்கலாம். ஒவ்வொரு கடையும் திறக்கும் முன் எங்கள் குழு சரிபார்க்கிறது.',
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

/** The website's front page and the support page both stores ask for. No scripts, no tracking. */
export function sitePageHtml(
  page: SitePage,
  lang: LegalLanguage,
  supportEmail: string,
  officer: GrievanceOfficer,
): string {
  const t = TEXT[lang];
  const other: LegalLanguage = lang === 'ta' ? 'en' : 'ta';
  const title = page === 'home' ? t.homeTitle : t.supportTitle;
  const p = (s: string) => `<p>${escapeHtml(s.replaceAll('{app}', APP_NAME))}</p>`;
  const mail = escapeHtml(supportEmail);
  const contact =
    page === 'support'
      ? [
          supportEmail ? `<h2>${t.write}</h2><p><a href="mailto:${mail}">${mail}</a></p>` : '',
          officer.configured
            ? `<h2>${t.officer}</h2>${[`${officer.name}, ${officer.designation}`, officer.email, officer.phone, officer.address].map(p).join('')}`
            : '',
        ].join('\n')
      : '';
  const link = (href: string, label: string) => `<a href="${href}?lang=${lang}">${label}</a>`;
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>${escapeHtml(page === 'home' ? APP_NAME : `${title} · ${APP_NAME}`)}</title>
    <style>${STYLE} h2{font-size:1.1rem;margin-top:1.5rem} nav{display:flex;flex-wrap:wrap;gap:1rem;margin-top:2rem}</style>
  </head>
  <body>
    <main>
      <p><a href="${PATHS[page]}?lang=${other}">${other === 'ta' ? 'தமிழ்' : 'English'}</a></p>
      ${page === 'home' ? `<p><strong>${escapeHtml(APP_NAME)}</strong></p>` : ''}
      <h1>${escapeHtml(title)}</h1>
      ${(page === 'home' ? t.home : t.support).map(p).join('\n      ')}
      ${contact}
      <nav>${[link('/support', t.links.support), link('/privacy', t.links.privacy), link('/terms', t.links.terms), link('/account-deletion', t.links.deletion)].join('')}</nav>
    </main>
  </body>
</html>`;
}
