import { describe, expect, it } from 'vitest';
import { LEGAL_TEXTS_FINAL, type LegalPage, legalText } from './legal';
import { consentVersion, LEGAL_VERSIONS, OPTIONAL_CONSENTS, REQUIRED_CONSENTS } from './privacy';

const PAGES: LegalPage[] = ['privacy', 'terms', 'account_deletion'];
const values = { app: 'TestApp', entity: 'Test Pvt Ltd', address: 'Trichy', years: 8 };

describe('legal texts', () => {
  it.each(PAGES)('%s: Tamil and English have the same structure', (page) => {
    const en = legalText(page, 'en', values);
    const ta = legalText(page, 'ta', values);
    expect(ta.sections.length).toBe(en.sections.length);
    ta.sections.forEach((s, i) =>
      expect(s.paragraphs.length).toBe(en.sections[i]!.paragraphs.length),
    );
  });

  it.each(PAGES)('%s: every placeholder is filled in both languages', (page) => {
    for (const lang of ['en', 'ta'] as const) {
      const all = JSON.stringify(legalText(page, lang, values));
      expect(all).not.toMatch(/\{\w+\}/);
    }
  });

  it('never hard-codes the app name; it comes from the caller', () => {
    for (const page of PAGES) {
      for (const lang of ['en', 'ta'] as const) {
        const all = JSON.stringify(legalText(page, lang, values));
        expect(all).not.toMatch(/varor|xatu/i);
      }
    }
    expect(JSON.stringify(legalText('privacy', 'en', values))).toContain('TestApp');
  });

  it('shows placeholders for a missing company name and the draft notice until final', () => {
    const t = legalText('privacy', 'en', { ...values, entity: '', address: '' });
    expect(JSON.stringify(t)).toContain('[company name]');
    expect(t.draftNotice !== '').toBe(!LEGAL_TEXTS_FINAL);
  });

  it('consent versions follow the documents; optional purposes have their own', () => {
    expect(consentVersion('terms')).toBe(LEGAL_VERSIONS.terms);
    expect(consentVersion('privacy')).toBe(LEGAL_VERSIONS.privacy);
    expect(REQUIRED_CONSENTS).toEqual(['terms', 'privacy']);
    for (const p of OPTIONAL_CONSENTS) expect(consentVersion(p)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
