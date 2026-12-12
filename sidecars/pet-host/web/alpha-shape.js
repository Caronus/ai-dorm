/**
 * Alpha Pixel Hit-Shape Scanner & Recovery Region Calculator
 * Scans transparent canvas ImageData into compact run-length rectangles so
 * Windows transparent overlay only intercepts clicks on opaque art + HUD controls.
 */

export function alphaBounds(data, width, height, threshold = 110) {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[(row + x) * 4 + 3] > threshold) {
        if (x < left) left = x;
        if (y < top) top = y;
        if (x > right) right = x;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < left) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Run-length merges opaque horizontal runs and coalesces identical adjacent rows vertically.
 * Keeps rectangle count small while preserving tight alpha silhouette hit-testing.
 */
export function alphaRects(data, width, height, step = 1, threshold = 110) {
  const result = [];
  const active = new Map();

  for (let y = 0; y < height; y += step) {
    const bandH = Math.min(step, height - y);
    const current = new Set();
    let start = -1;

    for (let x = 0; x <= width; x++) {
      let filled = false;
      if (x < width) {
        for (let dy = 0; dy < bandH; dy++) {
          if (data[((y + dy) * width + x) * 4 + 3] > threshold) {
            filled = true;
            break;
          }
        }
      }
      if (filled && start < 0) {
        start = x;
      } else if (!filled && start >= 0) {
        const w = x - start;
        const key = `${start}:${w}`;
        current.add(key);
        const prev = active.get(key);
        if (prev && prev.y + prev.height === y) {
          prev.height += bandH;
        } else {
          const rect = { x: start, y, width: w, height: bandH };
          result.push(rect);
          active.set(key, rect);
        }
        start = -1;
      }
    }

    for (const key of active.keys()) {
      if (!current.has(key)) active.delete(key);
    }
  }

  return result;
}

export function unionBounds(rects) {
  const valid = (rects || []).filter(
    (r) => r && Number.isFinite(r.x) && Number.isFinite(r.y) && r.width > 0 && r.height > 0
  );
  if (valid.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of valid) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }
  return {
    x: Math.floor(minX),
    y: Math.floor(minY),
    width: Math.ceil(maxX - minX),
    height: Math.ceil(maxY - minY),
  };
}

export function rectContains(rect, x, y) {
  if (!rect) return false;
  return x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height;
}

export function computeOverlayHitShapes({
  data,
  width,
  height,
  actorOffset = { x: 0, y: 0 },
  bodyBounds = null,
  bubbleRect = null,
  hudRect = null,
  maxRects = 520,
  threshold = 110,
}) {
  let step = 1;
  let scan = alphaRects(data, width, height, step, threshold);
  if (scan.length > maxRects) {
    step = 2;
    scan = alphaRects(data, width, height, step, threshold);
  }
  if (scan.length > maxRects * 1.5) {
    step = 3;
    scan = alphaRects(data, width, height, step, threshold);
  }
  const ox = Math.floor(actorOffset.x || 0);
  const oy = Math.floor(actorOffset.y || 0);
  const bodyRects = scan.map((r) => ({
    x: r.x + ox,
    y: r.y + oy,
    width: r.width,
    height: r.height,
  }));

  const rects = [...bodyRects];
  const recovery = [];

  if (hudRect && hudRect.width > 0 && hudRect.height > 0) {
    rects.push(hudRect);
    // Foot HUD capsule always stays clickable & right-clickable even in click-through mode
    recovery.push(hudRect);
  }
  if (bubbleRect && bubbleRect.width > 0 && bubbleRect.height > 0) {
    rects.push(bubbleRect);
    recovery.push(bubbleRect);
  }

  const shiftedBody = bodyBounds
    ? {
        x: Math.floor(bodyBounds.x + ox),
        y: Math.floor(bodyBounds.y + oy),
        width: Math.ceil(bodyBounds.width),
        height: Math.ceil(bodyBounds.height),
      }
    : null;

  const combinedBody = unionBounds([shiftedBody, hudRect]);
  return { rects, recovery, bodyBounds: combinedBody };
}
