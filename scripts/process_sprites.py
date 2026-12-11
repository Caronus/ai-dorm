#!/usr/bin/env python3
"""
AI Dorm Sprite Processor (Python 3.11 + Pillow)
- Auto-detects solid chroma-key green background from image corners.
- Removes exterior background via BFS flood-fill + enclosed chroma pockets.
- Applies 2-pass edge green despill and anti-aliased alpha matting (zero green halo).
- Strips tiny stray noise specks outside the main silhouette.
- Fits and bottom-aligns onto a uniform 512x512 transparent WebP canvas.
- Generates 128x128 circular avatar.webp and optional 2x2 Master Review Sheet.
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


CANVAS_SIZE = 512
MAX_CONTENT_W = 464
MAX_CONTENT_H = 448
FOOT_BASELINE_Y = 492  # Consistent ground line across all 4 characters & 12 poses


def sample_corner_bg(img: Image.Image) -> tuple[int, int, int]:
    w, h = img.size
    px = img.load()
    samples = []
    patch = max(4, min(16, w // 32, h // 32))
    corners = [(0, 0), (w - patch, 0), (0, h - patch), (w - patch, h - patch)]
    for cx, cy in corners:
        for y in range(cy, cy + patch):
            for x in range(cx, cx + patch):
                r, g, b = px[x, y][:3]
                samples.append((r, g, b))
    samples.sort(key=lambda c: c[1] - max(c[0], c[2]), reverse=True)
    # Use top 50% greenest corner pixels to resist any minor corner artifact
    top = samples[: max(1, len(samples) // 2)]
    mr = sum(c[0] for c in top) // len(top)
    mg = sum(c[1] for c in top) // len(top)
    mb = sum(c[2] for c in top) // len(top)
    return (mr, mg, mb)


def chroma_key_rgba(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    data = bytearray(rgba.tobytes())
    bg_r, bg_g, bg_b = sample_corner_bg(rgba)
    bg_green_excess = bg_g - max(bg_r, bg_b)

    # Fallback if image is already transparent
    if rgba.getextrema()[3][0] < 10 and bg_green_excess < 40:
        return rgba

    n = w * h
    bg_mask = bytearray(n)  # 1 = definite background

    def is_border_bg(idx: int) -> bool:
        o = idx * 4
        r, g, b = data[o], data[o + 1], data[o + 2]
        ge = g - (r if r > b else b)
        if ge < 26:
            return False
        dr = r - bg_r
        dg = g - bg_g
        db = b - bg_b
        dist2 = dr * dr + dg * dg + db * db
        if dist2 <= 145 * 145:
            return True
        # Also catch shaded neon green near edges (pure hue green)
        return ge >= 55 and g >= 110 and max(r, b) <= int(g * 0.72)

    # 1. BFS flood fill from all 4 image edges
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not bg_mask[idx] and is_border_bg(idx):
                bg_mask[idx] = 1
                q.append(idx)
    for y in range(1, h - 1):
        for x in (0, w - 1):
            idx = y * w + x
            if not bg_mask[idx] and is_border_bg(idx):
                bg_mask[idx] = 1
                q.append(idx)

    while q:
        idx = q.popleft()
        x = idx % w
        y = idx // w
        if x > 0:
            ni = idx - 1
            if not bg_mask[ni] and is_border_bg(ni):
                bg_mask[ni] = 1
                q.append(ni)
        if x + 1 < w:
            ni = idx + 1
            if not bg_mask[ni] and is_border_bg(ni):
                bg_mask[ni] = 1
                q.append(ni)
        if y > 0:
            ni = idx - w
            if not bg_mask[ni] and is_border_bg(ni):
                bg_mask[ni] = 1
                q.append(ni)
        if y + 1 < h:
            ni = idx + w
            if not bg_mask[ni] and is_border_bg(ni):
                bg_mask[ni] = 1
                q.append(ni)

    # 2. Catch enclosed interior chroma-green pockets (e.g. between hair/arms/legs)
    # Safe because none of the 4 character palettes contain bright lime green.
    for idx in range(n):
        if bg_mask[idx]:
            continue
        o = idx * 4
        r, g, b = data[o], data[o + 1], data[o + 2]
        ge = g - (r if r > b else b)
        if ge >= 36 and g >= 85:
            dr = r - bg_r
            dg = g - bg_g
            db = b - bg_b
            if (ge >= 68 and g >= 140 and dr * dr + dg * dg + db * db <= 125 * 125) or (
                max(r, b) <= int(g * 0.76)
            ):
                bg_mask[idx] = 1
                q.append(idx)

    # Grow interior pockets gently into adjacent softer green pixels
    while q:
        idx = q.popleft()
        x = idx % w
        y = idx // w
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                ni = ny * w + nx
                if not bg_mask[ni]:
                    o = ni * 4
                    r, g, b = data[o], data[o + 1], data[o + 2]
                    ge = g - (r if r > b else b)
                    if ge >= 28 and g >= 75 and max(r, b) <= int(g * 0.80):
                        bg_mask[ni] = 1
                        q.append(ni)

    # Clear alpha for definite background pixels
    for idx in range(n):
        if bg_mask[idx]:
            data[idx * 4 + 3] = 0

    # 3. Distance ring (2px) from background for soft edge feathering + green despill
    ring = bytearray(n)  # 1 = 1px from bg, 2 = 2px from bg
    for y in range(h):
        row = y * w
        for x in range(w):
            idx = row + x
            if bg_mask[idx]:
                continue
            touches = False
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= h:
                    continue
                nrow = ny * w
                for dx in (-1, 0, 1):
                    if dx == 0 and dy == 0:
                        continue
                    nx = x + dx
                    if 0 <= nx < w and bg_mask[nrow + nx]:
                        touches = True
                        break
                if touches:
                    break
            if touches:
                ring[idx] = 1

    for y in range(h):
        row = y * w
        for x in range(w):
            idx = row + x
            if bg_mask[idx] or ring[idx]:
                continue
            touches = False
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= h:
                    continue
                nrow = ny * w
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if 0 <= nx < w and ring[nrow + nx] == 1:
                        touches = True
                        break
                if touches:
                    break
            if touches:
                ring[idx] = 2

    # Feather & despill ring pixels
    for idx in range(n):
        lvl = ring[idx]
        if lvl == 0:
            continue
        o = idx * 4
        r, g, b, a = data[o], data[o + 1], data[o + 2], data[o + 3]
        mx = r if r > b else b
        ge = g - mx
        if ge > 4:
            # Despill green channel toward neutral ceiling
            mn = r if r < b else b
            neutral = int(mx * 0.92 + mn * 0.08)
            data[o + 1] = neutral
            if lvl == 1:
                if ge >= 42:
                    data[o + 3] = 0
                    bg_mask[idx] = 1
                elif ge >= 12:
                    # Smooth anti-aliased edge transparency
                    factor = max(0.0, 1.0 - (ge - 10) / 36.0)
                    data[o + 3] = int(a * factor)
            elif lvl == 2 and ge >= 28:
                factor = max(0.35, 1.0 - (ge - 24) / 48.0)
                data[o + 3] = int(a * factor)

    # 4. Also lightly despill any residual green spill anywhere (strictly safe for our 4 palettes)
    for idx in range(n):
        o = idx * 4
        if data[o + 3] == 0:
            continue
        r, g, b = data[o], data[o + 1], data[o + 2]
        mx = r if r > b else b
        if g - mx > 24:
            data[o + 1] = mx + 6

    # 5. Remove tiny detached stray islands (< 0.15% of foreground area)
    visited = bytearray(n)
    components = []
    for idx in range(n):
        if visited[idx] or data[idx * 4 + 3] <= 18:
            continue
        comp = []
        cq = deque([idx])
        visited[idx] = 1
        while cq:
            cur = cq.popleft()
            comp.append(cur)
            cx = cur % w
            cy = cur // w
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < w and 0 <= ny < h:
                    ni = ny * w + nx
                    if not visited[ni] and data[ni * 4 + 3] > 18:
                        visited[ni] = 1
                        cq.append(ni)
        components.append(comp)

    if components:
        max_area = max(len(c) for c in components)
        min_keep = max(36, int(max_area * 0.0005))
        for comp in components:
            if len(comp) < min_keep:
                for idx in comp:
                    data[idx * 4 + 3] = 0

    return Image.frombytes("RGBA", (w, h), bytes(data))


def find_alpha_bbox(img: Image.Image, threshold: int = 20) -> tuple[int, int, int, int] | None:
    alpha = img.getchannel("A")
    mask = alpha.point(lambda p: 255 if p > threshold else 0)
    return mask.getbbox()


def align_sprite(
    img: Image.Image,
    canvas_size: int = CANVAS_SIZE,
    max_w: int = MAX_CONTENT_W,
    max_h: int = MAX_CONTENT_H,
    baseline_y: int = FOOT_BASELINE_Y,
    lift_px: int = 0,
) -> Image.Image:
    bbox = find_alpha_bbox(img, threshold=20)
    if not bbox:
        raise ValueError("No opaque pixels found after chroma-key removal")
    crop = img.crop(bbox)
    cw, ch = crop.size
    scale = min(max_w / cw, max_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    out = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    dx = (canvas_size - nw) // 2
    dy = max(8, baseline_y - lift_px - nh)
    out.alpha_composite(resized, (dx, dy))
    return out


def make_avatar(
    sprite: Image.Image,
    accent_hex: str = "#E8923A",
    size: int = 128,
) -> Image.Image:
    bbox = find_alpha_bbox(sprite, threshold=24)
    if not bbox:
        raise ValueError("Cannot build avatar from empty sprite")
    x0, y0, x1, y1 = bbox
    bw, bh = x1 - x0, y1 - y0
    # Focus tightly on the cute chibi head (upper ~58% of sprite)
    head_side = int(min(max(bw * 0.78, bh * 0.56), sprite.width))
    cx = (x0 + x1) // 2
    cy = y0 + int(bh * 0.34)
    hx0 = max(0, min(sprite.width - head_side, cx - head_side // 2))
    hy0 = max(0, min(sprite.height - head_side, cy - head_side // 2))
    head = sprite.crop((hx0, hy0, hx0 + head_side, hy0 + head_side)).resize(
        (size, size), Image.Resampling.LANCZOS
    )

    hex_clean = accent_hex.lstrip("#")
    ar, ag, ab = (
        int(hex_clean[0:2], 16),
        int(hex_clean[2:4], 16),
        int(hex_clean[4:6], 16),
    )
    # Soft pastel circular backdrop
    bg_r = int(ar * 0.24 + 255 * 0.76)
    bg_g = int(ag * 0.24 + 255 * 0.76)
    bg_b = int(ab * 0.24 + 255 * 0.76)

    bg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(bg)
    draw.ellipse((2, 2, size - 3, size - 3), fill=(bg_r, bg_g, bg_b, 255))

    # Composite character head inside circle mask
    mask = Image.new("L", (size, size), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.ellipse((4, 4, size - 5, size - 5), fill=255)

    framed = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    framed.alpha_composite(bg)
    clipped_head = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    clipped_head.paste(head, (0, 0), mask)
    framed.alpha_composite(clipped_head)

    # Crisp accent ring border
    rdraw = ImageDraw.Draw(framed)
    rdraw.ellipse((2, 2, size - 3, size - 3), outline=(ar, ag, ab, 235), width=4)
    return framed


def make_studio_portrait(
    sprite: Image.Image,
    accent_hex: str,
    bg_top_hex: str,
    bg_bottom_hex: str,
    size: int = 512,
) -> Image.Image:
    def parse_hex(h: str) -> tuple[int, int, int]:
        h = h.lstrip("#")
        return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)

    tr, tg, tb = parse_hex(bg_top_hex)
    br, bg, bb = parse_hex(bg_bottom_hex)
    ar, ag, ab = parse_hex(accent_hex)

    grad_col = Image.new("RGBA", (1, size), (0, 0, 0, 255))
    gpx = grad_col.load()
    for y in range(size):
        t = y / max(1, size - 1)
        r = int(tr * (1 - t) + br * t)
        g = int(tg * (1 - t) + bg * t)
        b = int(tb * (1 - t) + bb * t)
        gpx[0, y] = (r, g, b, 255)
    card = grad_col.resize((size, size), Image.Resampling.BILINEAR)

    # Subtle glowing halo behind character
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    for radius, alpha in ((210, 26), (165, 36), (120, 44)):
        gdraw.ellipse(
            (size // 2 - radius, size // 2 - radius - 10, size // 2 + radius, size // 2 + radius - 10),
            fill=(255, 255, 255, alpha),
        )
    # Soft floor shadow ellipse
    gdraw.ellipse((146, 464, 366, 496), fill=(ar, ag, ab, 55))
    card.alpha_composite(glow)

    resized = sprite.resize((size, size), Image.Resampling.LANCZOS)
    card.alpha_composite(resized)
    return card


def build_review_sheet(entries: list[tuple[str, str, Path]], out_path: Path) -> None:
    """Create a 2x2 visual inspection sheet with dark/light checkerboard halves."""
    cell = 540
    header_h = 54
    pad = 24
    width = pad * 3 + cell * 2
    height = pad * 3 + (cell + header_h) * 2
    sheet = Image.new("RGBA", (width, height), (24, 26, 34, 255))
    draw = ImageDraw.Draw(sheet)

    try:
        font = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 24)
    except Exception:
        font = ImageFont.load_default()

    for idx, (label, accent, sprite_path) in enumerate(entries[:4]):
        col = idx % 2
        row = idx // 2
        ox = pad + col * (cell + pad)
        oy = pad + row * (cell + header_h + pad)

        # Card header
        hx = accent.lstrip("#")
        ac = (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16), 255)
        draw.rounded_rectangle((ox, oy, ox + cell, oy + header_h + cell), radius=18, fill=(36, 39, 50, 255), outline=ac, width=3)
        draw.ellipse((ox + 16, oy + 16, ox + 38, oy + 38), fill=ac)
        draw.text((ox + 50, oy + 12), label, fill=(244, 246, 252, 255), font=font)

        # Split backdrop inside cell: left half light checkerboard, right half dark checkerboard
        tile = 18
        cy0 = oy + header_h + 10
        cx0 = ox + 14
        inner = 512
        for ty in range(0, inner, tile):
            for tx in range(0, inner, tile):
                is_dark_side = tx >= inner // 2
                even = ((tx // tile) + (ty // tile)) % 2 == 0
                if is_dark_side:
                    col_rgb = (34, 37, 48, 255) if even else (46, 50, 64, 255)
                else:
                    col_rgb = (242, 244, 248, 255) if even else (225, 229, 237, 255)
                draw.rectangle(
                    (cx0 + tx, cy0 + ty, min(cx0 + inner, cx0 + tx + tile), min(cy0 + inner, cy0 + ty + tile)),
                    fill=col_rgb,
                )

        # Draw baseline guide line at y = FOOT_BASELINE_Y
        draw.line((cx0, cy0 + FOOT_BASELINE_Y, cx0 + inner, cy0 + FOOT_BASELINE_Y), fill=(ac[0], ac[1], ac[2], 140), width=2)

        sp = Image.open(sprite_path).convert("RGBA")
        sheet.alpha_composite(sp, (cx0, cy0))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, "PNG")


def process_one(
    src: Path,
    dst: Path,
    lift_px: int = 0,
    avatar_dst: Path | None = None,
    accent: str = "#E8923A",
    portrait_dst: Path | None = None,
    bg_top: str = "#FFF6EB",
    bg_bottom: str = "#F9DFC4",
) -> dict:
    raw = Image.open(src)
    cut = chroma_key_rgba(raw)
    aligned = align_sprite(cut, lift_px=lift_px)
    dst.parent.mkdir(parents=True, exist_ok=True)
    aligned.save(dst, "WEBP", quality=92, method=6)

    if avatar_dst:
        av = make_avatar(aligned, accent_hex=accent)
        avatar_dst.parent.mkdir(parents=True, exist_ok=True)
        av.save(avatar_dst, "WEBP", quality=92, method=6)

    if portrait_dst:
        pt = make_studio_portrait(aligned, accent_hex=accent, bg_top_hex=bg_top, bg_bottom_hex=bg_bottom)
        portrait_dst.parent.mkdir(parents=True, exist_ok=True)
        pt.save(portrait_dst, "WEBP", quality=92, method=6)

    bbox = find_alpha_bbox(aligned, threshold=20)
    return {
        "src": str(src),
        "dst": str(dst),
        "size": aligned.size,
        "bbox": bbox,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Process AI Dorm raw character sprites into aligned 512x512 transparent WebP.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_one = sub.add_parser("single", help="Process a single raw image to transparent 512x512 WebP")
    p_one.add_argument("--src", required=True, type=Path)
    p_one.add_argument("--dst", required=True, type=Path)
    p_one.add_argument("--lift", type=int, default=0)
    p_one.add_argument("--avatar", type=Path, default=None)
    p_one.add_argument("--portrait", type=Path, default=None)
    p_one.add_argument("--accent", type=str, default="#E8923A")
    p_one.add_argument("--bg-top", type=str, default="#FFF6EB")
    p_one.add_argument("--bg-bottom", type=str, default="#F9DFC4")

    p_sheet = sub.add_parser("review-sheet", help="Build a 2x2 master review PNG from 4 processed sprites")
    p_sheet.add_argument("--out", required=True, type=Path)
    p_sheet.add_argument("--claude", required=True, type=Path)
    p_sheet.add_argument("--gemini", required=True, type=Path)
    p_sheet.add_argument("--gpt", required=True, type=Path)
    p_sheet.add_argument("--deepseek", required=True, type=Path)

    args = parser.parse_args()
    if args.cmd == "single":
        info = process_one(
            src=args.src,
            dst=args.dst,
            lift_px=args.lift,
            avatar_dst=args.avatar,
            accent=args.accent,
            portrait_dst=args.portrait,
            bg_top=args.bg_top,
            bg_bottom=args.bg_bottom,
        )
        print(info)
    elif args.cmd == "review-sheet":
        build_review_sheet(
            [
                ("Claude · 克小姐", "#E8923A", args.claude),
                ("Gemini · 极其猫", "#8B6CE8", args.gemini),
                ("ChatGPT · 防御龙", "#94A3C8", args.gpt),
                ("DeepSeek · 大肥鱼", "#3B74D8", args.deepseek),
            ],
            args.out,
        )
        print(f"Saved review sheet: {args.out}")


if __name__ == "__main__":
    main()
