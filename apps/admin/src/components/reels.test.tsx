import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AdminReelDetail, AdminReelItem } from '@xatu/shared';
import { ReelCard } from './reel-card';
import { ReelDetailView } from './reel-detail-view';
import { REEL_MIN_REASON, ReelModeration, reelActionLabel } from './reel-moderation';

const item = (over: Partial<AdminReelItem>): AdminReelItem => ({
  id: 'r',
  status: 'live',
  heldReason: null,
  needsReview: false,
  caption: 'a reel',
  shop: { id: 's', handle: 'shop', businessName: 'Shop Co', photoUrl: null },
  openReports: 0,
  deleted: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  coverUrl: null,
  durationMs: 12000,
  stats: { views: 5, likes: 2, productTaps: 1, comments: 4 },
  ...over,
});

const detail = (over: Partial<AdminReelDetail> = {}): AdminReelDetail => ({
  ...item({ id: 'rd', caption: 'cap text' }),
  videoUrl: 'https://cdn.example/v.mp4',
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

describe('reel card', () => {
  it('shows the real cover, open reports and engagement, and links to the review page', () => {
    const html = renderToStaticMarkup(
      <ReelCard
        reel={item({
          id: 'new',
          caption: 'newest one',
          openReports: 3,
          coverUrl: 'https://cdn.example/c.jpg',
        })}
        onPlay={() => {}}
      />,
    );
    expect(html).toContain('href="/reels/new"');
    expect(html).toContain('src="https://cdn.example/c.jpg"');
    expect(html).toContain('3 reports');
    expect(html).toContain('0:12');
    expect(html).toContain('aria-label="Play: newest one"');
  });
  it('has no play button for a reel the maker deleted, and no made-up picture', () => {
    const html = renderToStaticMarkup(
      <ReelCard reel={item({ deleted: true })} onPlay={() => {}} />,
    );
    expect(html).not.toContain('Play:');
    expect(html).toContain('Deleted by the maker');
    expect(html).not.toContain('<img');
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
    expect(html).toContain('On hold');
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
  const buttons = (status: 'live' | 'held' | 'removed', openReports = 0) =>
    renderToStaticMarkup(
      <ReelModeration reelId="r" status={status} openReports={openReports} onDone={() => {}} />,
    );
  it('offers only what changes something, and asks for a reason of at least 5 characters', () => {
    expect(REEL_MIN_REASON).toBe(5);
    const live = buttons('live');
    expect(live).toContain('Hold');
    expect(live).toContain('Remove');
    expect(live).not.toContain('Restore to live');
    expect(live).not.toContain('Keep live');
    expect(buttons('live', 2)).toContain('Keep live and close open reports');
    expect(buttons('removed')).not.toContain('>Remove<');
  });

  it('warns that restoring closes open reports, and labels live-to-live clearly', () => {
    expect(buttons('held')).toContain('Restoring closes this reel&#x27;s open reports.');
    expect(reelActionLabel('held', 'live')).toBe('Restore to live');
    expect(reelActionLabel('live', 'live')).toContain('close open reports');
    expect(reelActionLabel('pending', 'live')).toBe('Approve');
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
