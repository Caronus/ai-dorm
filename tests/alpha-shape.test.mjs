import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  alphaBounds,
  alphaRects,
  computeOverlayHitShapes,
  rectContains,
} from '../sidecars/pet-host/web/alpha-shape.js';

function makeCanvasData(width, height, fillFn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = fillFn(x, y);
      if (a > 0) {
        const idx = (y * width + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 200;
        data[idx + 2] = 160;
        data[idx + 3] = a;
      }
    }
  }
  return data;
}

describe('alpha-shape hit rect scanner & recovery HUD', () => {
  it('returns null bounds for empty transparent buffer', () => {
    const empty = new Uint8ClampedArray(20 * 20 * 4);
    assert.equal(alphaBounds(empty, 20, 20), null);
    assert.deepEqual(alphaRects(empty, 20, 20), []);
  });

  it('computes tight bounds and coalesced run-length rects for non-rectangular shapes', () => {
    // Draw an L-shape: vertical stem x=4..9, y=4..19 and horizontal foot x=4..17, y=14..19
    const data = makeCanvasData(24, 24, (x, y) => {
      if (x >= 4 && x <= 9 && y >= 4 && y <= 19) return 255;
      if (x >= 4 && x <= 17 && y >= 14 && y <= 19) return 255;
      return 0;
    });

    const bounds = alphaBounds(data, 24, 24);
    assert.deepEqual(bounds, { x: 4, y: 4, width: 14, height: 16 });

    const rects = alphaRects(data, 24, 24, 2);
    // Vertical coalescing merges identical spans into just 2 crisp rectangles!
    assert.equal(rects.length, 2);
    // Upper-right empty corner (14, 6) must NOT be covered by hit rects
    assert.equal(rects.some((r) => rectContains(r, 14, 6)), false);
    // Stem (6, 8) and foot (15, 16) MUST be covered
    assert.equal(rects.some((r) => rectContains(r, 6, 8)), true);
    assert.equal(rects.some((r) => rectContains(r, 15, 16)), true);
  });

  it('always keeps foot HUD capsule inside recovery zone for click-through mode', () => {
    const data = makeCanvasData(40, 40, (x, y) => (x >= 10 && x < 30 && y >= 10 && y < 30 ? 255 : 0));
    const bounds = alphaBounds(data, 40, 40);
    const hudRect = { x: 50, y: 122, width: 140, height: 24 };
    const bubbleRect = { x: 40, y: 8, width: 180, height: 50 };

    const out = computeOverlayHitShapes({
      data,
      width: 40,
      height: 40,
      actorOffset: { x: 80, y: 80 },
      bodyBounds: bounds,
      bubbleRect,
      hudRect,
    });

    // Recovery list must contain HUD and visible bubble
    assert.equal(out.recovery.some((r) => rectContains(r, 100, 130)), true);
    assert.equal(out.recovery.some((r) => rectContains(r, 100, 20)), true);
    // Shifted pet body is inside rects (90..110, 90..110)
    assert.equal(out.rects.some((r) => rectContains(r, 95, 95)), true);
    // Combined body bounds include both shifted sprite and foot HUD
    assert.ok(out.bodyBounds.y <= 90);
    assert.ok(out.bodyBounds.y + out.bodyBounds.height >= 146);
  });

  it('ignores faint semi-transparent fringe pixels below opaque alpha threshold', () => {
    const data = makeCanvasData(20, 20, (x, y) => {
      if (x >= 8 && x <= 12 && y >= 8 && y <= 12) return 255;
      if (x >= 5 && x <= 15 && y >= 5 && y <= 15) return 60; // faint edge halo
      return 0;
    });
    const rects = alphaRects(data, 20, 20, 1);
    // Solid core (10, 10) is hit; faint halo (6, 6) must NOT be hit
    assert.equal(rects.some((r) => rectContains(r, 10, 10)), true);
    assert.equal(rects.some((r) => rectContains(r, 6, 6)), false);
  });
});
