import type { DeploymentView, EngEventView } from '@xatu/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { amount, DeploymentLine, History, monthName, Sha, toMinor } from './bits';

const COMMIT = 'a'.repeat(40);
const deployment = (over: Partial<DeploymentView> = {}): DeploymentView => ({
  id: 'd',
  app: 'api',
  environment: 'staging',
  version: null,
  commit: COMMIT,
  commitUrl: `https://github.com/o/r/commit/${COMMIT}`,
  branch: 'main',
  status: 'succeeded',
  healthy: true,
  source: 'server',
  url: null,
  note: null,
  by: null,
  at: '2026-12-26T06:00:00.000Z',
  release: null,
  ...over,
});
const event = (over: Partial<EngEventView>): EngEventView => ({
  id: 'e',
  kind: 'moved',
  from: null,
  to: null,
  text: null,
  by: 'Asha',
  at: '2026-12-26T06:00:00.000Z',
  ...over,
});

describe('amounts', () => {
  it('turns what a person types into whole paise or cents', () => {
    expect(toMinor('1250')).toBe(125000);
    expect(toMinor(' 19.99 ')).toBe(1999);
    expect(toMinor('0')).toBe(0);
    for (const bad of ['', '-5', '1,250', '12.345', '1e3', 'free']) expect(toMinor(bad)).toBeNull();
  });
  it('never shows dollars as rupees', () => {
    expect(amount(125000, 'INR')).toContain('₹');
    expect(amount(3300, 'USD')).toBe('US$33');
    expect(amount(3350, 'USD')).toBe('US$33.50');
  });
  it('names a month the same on both sides of midnight', () => {
    expect(monthName('2026-12')).toBe('December 2026');
  });
});

describe('deployment line', () => {
  it('says who told us, and links the commit', () => {
    const html = renderToStaticMarkup(<DeploymentLine d={deployment()} />);
    expect(html).toContain('The server said so itself');
    expect(html).toContain('/commit/aaaa');
    expect(html).toContain('Worked');
  });
  it('does not call it healthy when nobody looked', () => {
    const html = renderToStaticMarkup(
      <DeploymentLine d={deployment({ healthy: null, source: 'person', by: 'Asha' })} />,
    );
    expect(html).toContain('Nobody looked yet');
    expect(html).toContain('Entered by Asha');
  });
  it('shows a failed one as failed', () => {
    const html = renderToStaticMarkup(
      <DeploymentLine d={deployment({ status: 'failed', healthy: false })} />,
    );
    expect(html).toContain('Failed');
    expect(html).toContain('Did not work well');
  });
});

describe('history', () => {
  it('reads as sentences, with the reason', () => {
    const html = renderToStaticMarkup(
      <History
        kind="release"
        events={[
          event({ id: '1', kind: 'signed', from: 'qa', to: 'no', text: 'Bag total is wrong' }),
          event({ id: '2', kind: 'signed', from: 'cto', to: 'yes' }),
          event({ id: '3', kind: 'moved', to: 'approved', by: null }),
          event({ id: '4', kind: 'linked', to: 'pull_request', text: '42' }),
        ]}
      />,
    );
    expect(html).toContain('QA: not approved');
    expect(html).toContain('Bag total is wrong');
    expect(html).toContain('Technical head: approved');
    expect(html).toContain('By itself');
    expect(html).toContain('Pull request linked');
  });
});

it('shows a commit without a link when we have no address', () => {
  const html = renderToStaticMarkup(<Sha commit={COMMIT} />);
  expect(html).toContain('aaaaaaa');
  expect(html).not.toContain('href');
});
