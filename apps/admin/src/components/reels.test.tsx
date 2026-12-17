import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AdminReelDetail, AdminReelItem } from '@xatu/shared';
import { ListView } from './list-view';
import { reelColumns } from './reel-columns';
import { ReelDetailView } from './reel-detail-view';
import { REEL_MIN_REASON, ReelModeration, reelActionLabel } from './reel-moderation';

const item = (over: Partial<AdminReelItem>): AdminReelItem => ({
  id: 'r',
  status: 'live',
  heldReason: null,
  caption: 'a reel',
  shop: { id: 's', handle: 'shop', businessName: 'Shop Co' },
  openReports: 0,
  deleted: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

const detail = (over: Partial<AdminReelDetail> = {}): AdminReelDetail => ({
  ...item({ id: 'rd', caption: 'cap text' }),
  videoUrl: 'https://cdn.example/v.mp4',
  coverUrl: null,
  durationMs: 12000,
  stats: { views: 5, likes: 2, productTaps: 1 },
  products: [{ id: 'p', title: 'Mug', status: 'draft', moderationStatus: 'held' }],
  edits: [{ before: 'old caption', after: 'new caption', createdAt: '2026-12-02T10:00:00.000Z' }],
  reports: [
    {
      id: 'rep',
      reason: 'spam',
      details: null,
      status: 'open',
      createdAt: '2026-12-03T10:00:00.000Z',
    },
  ],
  ...over,
});

describe('reels list', () => {
  const html = renderToStaticMarkup(
    <ListView
      items={[
        item({ id: 'new', caption: 'newest one', openReports: 3 }),
        item({ id: 'old', caption: 'older one', status: 'held' }),
      ]}
      state="ready"
      error=""
      columns={reelColumns}
      empty="No reels here."
      rowKey={(r) => r.id}
      reload={() => {}}
      more={null}
    />,
  );
  it('keeps the API order and shows open report counts', () => {
    expect(html.indexOf('newest one')).toBeLessThan(html.indexOf('older one'));
    expect(html).toContain('Open reports');
    expect(html).toContain('<td>3</td>');
    expect(html).toContain('href="/reels/new"');
  });
});

describe('reel detail', () => {
  it('plays the video without autoplay and shows status, held reason and history', () => {
    const html = renderToStaticMarkup(
      <ReelDetailView reel={detail({ status: 'held', heldReason: 'bad content' })} />,
    );
    expect(html).toContain('<video');
    expect(html).toContain('controls');
    expect(html).toContain('preload="metadata"');
    expect(html).not.toContain('autoPlay');
    expect(html).toContain('src="https://cdn.example/v.mp4"');
    expect(html).toContain('held');
    expect(html).toContain('bad content');
    expect(html).toContain('old caption');
    expect(html).toContain('new caption');
    expect(html).toContain('Mug');
  });

  it('tells staff that dismissing reports does not unhide a held reel', () => {
    const note = "Dismissing reports doesn't unhide a reel; use Restore here.";
    const held = renderToStaticMarkup(
      <ReelDetailView reel={detail({ status: 'held', heldReason: 'auto_hidden_reports' })} />,
    );
    expect(held).toContain(note.replace("'", '&#x27;'));
    for (const status of ['live', 'removed'] as const) {
      const html = renderToStaticMarkup(<ReelDetailView reel={detail({ status })} />);
      expect(html).not.toContain('Dismissing reports');
    }
  });
});

describe('reel moderation', () => {
  it('requires a reason of at least 5 characters', () => {
    expect(REEL_MIN_REASON).toBe(5);
    const html = renderToStaticMarkup(
      <ReelModeration reelId="r" status="live" onDone={() => {}} />,
    );
    expect(html).toContain('Reason');
    expect(html).toContain('Hold');
    expect(html).toContain('Remove');
  });

  it('warns that restoring closes open reports, and labels live-to-live clearly', () => {
    const html = renderToStaticMarkup(
      <ReelModeration reelId="r" status="held" onDone={() => {}} />,
    );
    expect(html).toContain('Restoring closes this reel&#x27;s open reports.');
    expect(reelActionLabel('held', 'live')).toBe('Restore to live');
    expect(reelActionLabel('live', 'live')).toContain('close open reports');
  });
});

describe('held reason text', () => {
  it('shows plain English for known codes and others as-is', () => {
    const t = (c: string) =>
      renderToStaticMarkup(<ReelDetailView reel={detail({ status: 'held', heldReason: c })} />);
    expect(t('auto_hidden_reports')).toContain('Hidden automatically after reports');
    expect(t('held_after_report')).toContain('Held after a report review');
    expect(t('bad content')).toContain('bad content');
  });
});
