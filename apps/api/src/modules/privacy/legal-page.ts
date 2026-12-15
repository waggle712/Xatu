import { APP_NAME } from '@xatu/config/brand';
import type { GrievanceOfficer, LegalLanguage, LegalPage, LegalText } from '@xatu/shared';
import { escapeHtml, STYLE } from '../content/web-preview.js';

const PATHS: Record<LegalPage, string> = {
  privacy: '/privacy',
  terms: '/terms',
  account_deletion: '/account-deletion',
};

/**
 * Script-free legal pages (privacy, terms, account deletion) in Tamil or English, with the
 * grievance officer. The text comes from @xatu/shared, the same as the app's screens; every
 * value is escaped. The Play Store links to /account-deletion.
 */
export function legalPageHtml(
  page: LegalPage,
  lang: LegalLanguage,
  text: LegalText,
  officer: GrievanceOfficer,
): string {
  const other: LegalLanguage = lang === 'ta' ? 'en' : 'ta';
  const officerLines = officer.configured
    ? [`${officer.name}, ${officer.designation}`, officer.email, officer.phone, officer.address]
    : [
        lang === 'ta'
          ? 'குறைதீர்ப்பு அலுவலரின் விவரங்கள் தொடங்குவதற்கு முன் இங்கே வெளியிடப்படும்.'
          : 'The grievance officer’s details will be published here before launch.',
      ];
  const sections = text.sections
    .map(
      (s) =>
        `<h2>${escapeHtml(s.heading)}</h2>\n${s.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n')}`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>${escapeHtml(text.title)} · ${escapeHtml(APP_NAME)}</title>
    <style>${STYLE} h2{font-size:1.1rem;margin-top:1.5rem} .draft{border:1px solid currentColor;padding:.75rem;border-radius:.5rem}</style>
  </head>
  <body>
    <main>
      <p><a href="${PATHS[page]}?lang=${other}">${other === 'ta' ? 'தமிழ்' : 'English'}</a></p>
      <h1>${escapeHtml(text.title)}</h1>
      ${text.draftNotice ? `<p class="draft">${escapeHtml(text.draftNotice)}</p>` : ''}
      ${sections}
      <h2>${lang === 'ta' ? 'குறைதீர்ப்பு அலுவலர்' : 'Grievance officer'}</h2>
      ${officerLines.map((l) => `<p>${escapeHtml(l)}</p>`).join('\n      ')}
    </main>
  </body>
</html>`;
}
