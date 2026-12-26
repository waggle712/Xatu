import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DotPhoto, nudge, shareAt } from './collection-editor';

describe('collection dots', () => {
  const box = { left: 100, top: 50, width: 400, height: 200 };
  it('stores a dot as a share of the photo, so it stays on the product at every size', () => {
    expect(shareAt(box, { clientX: 200, clientY: 100 })).toEqual({ x: 0.25, y: 0.25 });
    expect(shareAt(box, { clientX: 90, clientY: 900 })).toEqual({ x: 0, y: 1 });
  });
  it('moves with the arrow keys and stops at the edge', () => {
    expect(nudge({ x: 0.5, y: 0.5 }, 'ArrowLeft')).toEqual({ x: 0.49, y: 0.5 });
    expect(nudge({ x: 0.5, y: 1 }, 'ArrowDown')).toEqual({ x: 0.5, y: 1 });
    expect(nudge({ x: 0.5, y: 0.5 }, 'a')).toBeNull();
  });
  it('draws a dot only for products that were placed', () => {
    const html = renderToStaticMarkup(
      <DotPhoto
        src="p.jpg"
        dots={[
          { id: 'a', title: 'Pot', imageUrl: null, x: 0.1, y: 0.2 },
          { id: 'b', title: 'Lamp', imageUrl: null, x: null, y: null },
        ]}
      />,
    );
    expect(html).toContain('left:10%;top:20%');
    expect(html).toContain('Pot');
    expect(html).not.toContain('Lamp');
  });
});
