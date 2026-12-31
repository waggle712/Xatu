import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ALWAYS_PAGES, MEMBER_PAGES, OPEN_PAGES } from './routes';

const APP = join(__dirname, '../../app');

/** The pages the root stack holds: a folder with its own layout counts as one. */
function pages(dir = APP): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) {
      const own = readdirSync(path).includes('_layout.tsx');
      return own ? [relative(APP, path)] : pages(path);
    }
    if (e.name.startsWith('+') || e.name === '_layout.tsx') return [];
    return [relative(APP, path).replace(/\.tsx$/, '')];
  });
}

describe('who may open which page', () => {
  it('every page is in exactly one list', () => {
    const listed = [...OPEN_PAGES, ...MEMBER_PAGES, ...ALWAYS_PAGES, 'consent', '(auth)'];
    expect([...listed].sort()).toEqual(pages().sort());
  });

  it('a guest reaches what is for looking around, and nothing that belongs to an account', () => {
    for (const p of ['(tabs)', 'p/[id]', 's/[handle]', 'reel/[id]', 'search', 'categories', 'help'])
      expect(OPEN_PAGES).toContain(p);
    for (const p of ['shop', 'messages/[id]', 'saved', 'following', 'bag', 'checkout', 'report'])
      expect(MEMBER_PAGES).toContain(p);
  });
});
