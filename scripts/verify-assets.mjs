#!/usr/bin/env node
/**
 * AI Dorm Asset Integrity Verifier
 * Verifies all 4 characters have manifest.json, portrait.webp, avatar.webp, and 12 core poses
 * with exact dimensions, real transparency, foot-baseline alignment, and no chroma-green leakage.
 */

import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHARACTERS = ['claude', 'gemini', 'gpt', 'deepseek'];
const POSES = [
  'idle',
  'idle_blink',
  'thinking',
  'reading',
  'writing',
  'running',
  'happy',
  'oops',
  'pat',
  'sleeping',
  'asking',
  'signature',
];

const mastersOnly = process.argv.includes('--masters-only');
const requiredPoses = mastersOnly ? ['idle'] : POSES;

const errors = [];
const warnings = [];
const filesToInspect = [];

// 1. Check logo.svg
const logoPath = join(ROOT, 'assets', 'logo.svg');
if (!existsSync(logoPath)) {
  errors.push('Missing assets/logo.svg');
}

// 2. Check character files
for (const charId of CHARACTERS) {
  const dir = join(ROOT, 'assets', 'characters', charId);
  if (!mastersOnly) {
    const manifestPath = join(dir, 'manifest.json');
    if (!existsSync(manifestPath)) {
      errors.push(`Missing ${charId}/manifest.json`);
    } else {
      try {
        const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
        if (m.id !== charId) errors.push(`${charId}/manifest.json id mismatch: ${m.id}`);
      } catch (err) {
        errors.push(`Invalid JSON in ${charId}/manifest.json: ${err.message}`);
      }
    }
  }

  for (const extra of ['avatar.webp', 'portrait.webp']) {
    const p = join(dir, extra);
    if (!existsSync(p)) {
      errors.push(`Missing ${charId}/${extra}`);
    } else {
      filesToInspect.push({
        charId,
        kind: extra === 'avatar.webp' ? 'avatar' : 'portrait',
        file: p,
      });
    }
  }

  for (const pose of requiredPoses) {
    const p = join(dir, `${pose}.webp`);
    if (!existsSync(p)) {
      errors.push(`Missing ${charId}/${pose}.webp`);
    } else {
      filesToInspect.push({ charId, kind: 'pose', pose, file: p });
    }
  }
  if (!mastersOnly && charId !== 'deepseek') {
    const fleePath = join(dir, 'signature_flee.webp');
    if (!existsSync(fleePath)) {
      errors.push(`Missing ${charId}/signature_flee.webp`);
    } else {
      filesToInspect.push({ charId, kind: 'pose', pose: 'signature_flee', file: fleePath });
    }
  }
}

// 3. Pixel-level verification via Python Pillow
if (filesToInspect.length > 0) {
  const pyCode = `
import json, sys
from PIL import Image

items = json.loads(sys.stdin.read())
out = []
for item in items:
    img = Image.open(item["file"]).convert("RGBA")
    w, h = img.size
    alpha = img.getchannel("A")
    amin, amax = alpha.getextrema()
    mask = alpha.point(lambda p: 255 if p > 20 else 0)
    bbox = mask.getbbox()
    # Check 4 corner pixels for transparency on poses/avatars
    corners = [img.getpixel((0, 0))[3], img.getpixel((w-1, 0))[3], img.getpixel((0, h-1))[3], img.getpixel((w-1, h-1))[3]]
    # Check for leftover neon-green pixels (g - max(r,b) > 70 and alpha > 128)
    data = img.tobytes()
    green_leak = 0
    opaque = 0
    for i in range(0, len(data), 4):
        a = data[i+3]
        if a > 128:
            opaque += 1
            r, g, b = data[i], data[i+1], data[i+2]
            if g - max(r, b) > 70:
                green_leak += 1
    out.append({
        "charId": item["charId"],
        "kind": item["kind"],
        "pose": item.get("pose"),
        "w": w,
        "h": h,
        "amin": amin,
        "amax": amax,
        "bbox": bbox,
        "cornersMaxAlpha": max(corners),
        "opaque": opaque,
        "greenLeak": green_leak,
    })
print(json.dumps(out))
`;
  const raw = execFileSync('python', ['-c', pyCode], {
    input: JSON.stringify(filesToInspect),
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const results = JSON.parse(raw);

  for (const r of results) {
    const label = `${r.charId}/${r.pose || r.kind}.webp`;
    if (r.kind === 'avatar') {
      if (r.w !== 128 || r.h !== 128) errors.push(`${label}: expected 128x128, got ${r.w}x${r.h}`);
      if (r.cornersMaxAlpha > 10) errors.push(`${label}: corners not transparent (max alpha ${r.cornersMaxAlpha})`);
    } else if (r.kind === 'portrait') {
      if (r.w !== 512 || r.h !== 512) errors.push(`${label}: expected 512x512, got ${r.w}x${r.h}`);
    } else {
      if (r.w !== 512 || r.h !== 512) errors.push(`${label}: expected 512x512, got ${r.w}x${r.h}`);
      if (r.amin > 0 || r.cornersMaxAlpha > 5) errors.push(`${label}: background not transparent`);
      if (!r.bbox || r.opaque < 5000) errors.push(`${label}: foreground appears empty or tiny (${r.opaque} px)`);
      if (r.bbox) {
        const bottomY = r.bbox[3];
        // Allow float lift on gemini signature
        const minBottom = (r.charId === 'gemini' && r.pose === 'signature') ? 430 : 478;
        if (bottomY < minBottom || bottomY > 502) {
          warnings.push(`${label}: unusual foot baseline y=${bottomY} (expected ~492)`);
        }
      }
      if (r.greenLeak > 30) {
        errors.push(`${label}: detected ${r.greenLeak} neon-green chroma leak pixels`);
      }
    }
  }
}

console.log(`AI Dorm Asset Check (${mastersOnly ? 'masters-only' : 'full 48 sprites'}): checked ${filesToInspect.length} images.`);
for (const w of warnings) console.warn(`  [WARN] ${w}`);
for (const e of errors) console.error(`  [FAIL] ${e}`);

if (errors.length > 0) {
  console.error(`Asset verification FAILED with ${errors.length} error(s).`);
  process.exit(1);
}
console.log('Asset verification PASSED.');
