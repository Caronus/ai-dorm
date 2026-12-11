#!/usr/bin/env python3
"""
AI Dorm Original Chibi Placeholder Sprite Generator (Python 3.11 + Pillow)
Generates 4 characters x 12 poses (48 transparent 512x512 WebP sprites),
128x128 circular avatar.webp, 512x512 studio portrait.webp, and manifest.json
with 3x supersampled anti-aliased cel-shaded drawing and exact foot-baseline alignment.

Designed as clean, cohesive, drop-in original placeholder art until raster
master sheets & 48 refined sprites replace them via scripts/process_sprites.py.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from PIL import Image, ImageDraw

from process_sprites import (
    CANVAS_SIZE,
    FOOT_BASELINE_Y,
    align_sprite,
    build_review_sheet,
    make_avatar,
    make_studio_portrait,
)

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets" / "characters"
OUTLINE = (45, 36, 41, 255)  # Warm charcoal-umber #2D2429

POSES = [
    "idle",
    "idle_blink",
    "thinking",
    "reading",
    "writing",
    "running",
    "happy",
    "oops",
    "pat",
    "sleeping",
    "asking",
    "signature",
]

CHARACTERS = {
    "claude": {
        "name": "克小姐",
        "enName": "Claude",
        "title": "温婉护书学者",
        "accent": "#E8923A",
        "bgTop": "#FFF6EB",
        "bgBottom": "#F7D9B9",
        "hairMain": (232, 134, 68, 255),
        "hairShade": (196, 94, 44, 255),
        "hairHigh": (252, 186, 128, 255),
        "skin": (255, 238, 228, 255),
        "blush": (255, 198, 192, 255),
        "eyeLeft": (212, 118, 42, 255),
        "eyeRight": (212, 118, 42, 255),
        "dressMain": (252, 245, 234, 255),
        "dressAccent": (48, 43, 50, 255),
        "dressTrim": (232, 146, 58, 255),
        "shoe": (58, 42, 38, 255),
        "signatureLabel": "热可可与典籍",
    },
    "gemini": {
        "name": "极其猫",
        "enName": "Gemini",
        "title": "星光反重力猫猫",
        "accent": "#8B6CE8",
        "bgTop": "#F4EEFF",
        "bgBottom": "#D5C6FA",
        "hairMain": (126, 122, 232, 255),
        "hairShade": (158, 108, 232, 255),
        "hairHigh": (196, 186, 255, 255),
        "skin": (255, 238, 234, 255),
        "blush": (255, 190, 206, 255),
        "eyeLeft": (214, 64, 146, 255),   # Heterochromia: rose-magenta
        "eyeRight": (234, 166, 48, 255),  # Heterochromia: golden-amber
        "dressMain": (50, 48, 98, 255),
        "dressAccent": (250, 248, 255, 255),
        "dressTrim": (172, 136, 255, 255),
        "shoe": (56, 52, 114, 255),
        "signatureLabel": "反重力星光漂浮",
    },
    "gpt": {
        "name": "防御龙",
        "enName": "ChatGPT",
        "title": "傲娇白玉龙少女",
        "accent": "#8FA2C8",
        "bgTop": "#F5F6FC",
        "bgBottom": "#DCE1F4",
        "hairMain": (238, 236, 248, 255),
        "hairShade": (196, 194, 224, 255),
        "hairHigh": (255, 255, 255, 255),
        "skin": (255, 242, 238, 255),
        "blush": (248, 206, 216, 255),
        "eyeLeft": (144, 138, 210, 255),
        "eyeRight": (144, 138, 210, 255),
        "dressMain": (250, 249, 255, 255),
        "dressAccent": (212, 208, 236, 255),
        "dressTrim": (156, 152, 204, 255),
        "shoe": (232, 230, 246, 255),
        "signatureLabel": "展翼冰咖啡",
    },
    "deepseek": {
        "name": "大肥鱼",
        "enName": "DeepSeek",
        "title": "深海干饭女仆鲸",
        "accent": "#3B74D8",
        "bgTop": "#EEF6FF",
        "bgBottom": "#C5DDFC",
        "hairMain": (62, 108, 186, 255),
        "hairShade": (86, 166, 226, 255),
        "hairHigh": (152, 206, 252, 255),
        "skin": (255, 238, 230, 255),
        "blush": (255, 194, 194, 255),
        "eyeLeft": (46, 110, 206, 255),
        "eyeRight": (46, 110, 206, 255),
        "dressMain": (38, 48, 92, 255),
        "dressAccent": (252, 253, 255, 255),
        "dressTrim": (218, 178, 106, 255),
        "shoe": (38, 48, 92, 255),
        "signatureLabel": "大碗干饭时间",
    },
}


def star4(cx: float, cy: float, r_outer: float, r_inner: float) -> list[tuple[float, float]]:
    pts = []
    for i in range(8):
        ang = -math.pi / 2 + i * math.pi / 4
        r = r_outer if i % 2 == 0 else r_inner
        pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
    return pts


def draw_daisy(d: ImageDraw.ImageDraw, cx: float, cy: float, r: float, petal_col: tuple, center_col: tuple, lw: int) -> None:
    for i in range(10):
        ang = i * (2 * math.pi / 10)
        px = cx + math.cos(ang) * r * 0.74
        py = cy + math.sin(ang) * r * 0.74
        pr = r * 0.34
        d.ellipse((px - pr, py - pr, px + pr, py + pr), fill=petal_col, outline=OUTLINE, width=max(2, lw - 2))
    cr = r * 0.42
    d.ellipse((cx - cr, cy - cr, cx + cr, cy + cr), fill=center_col, outline=OUTLINE, width=max(2, lw - 1))


def draw_hex_knot(d: ImageDraw.ImageDraw, cx: float, cy: float, r: float, fill_col: tuple, lw: int) -> None:
    for i in range(6):
        ang = i * math.pi / 3
        px = cx + math.cos(ang) * r * 0.56
        py = cy + math.sin(ang) * r * 0.56
        pr = r * 0.44
        d.ellipse((px - pr, py - pr, px + pr, py + pr), fill=fill_col, outline=OUTLINE, width=max(2, lw - 1))
    cr = r * 0.36
    d.ellipse((cx - cr, cy - cr, cx + cr, cy + cr), fill=(255, 255, 255, 255), outline=OUTLINE, width=max(2, lw - 1))


def render_chibi(char_id: str, pose: str) -> Image.Image:
    # Supersample at 1024x1024 for silky crisp curves, then align into 512x512
    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = CHARACTERS[char_id]
    lw = 9

    # Pose body/head offsets for lively posture variation
    cx = 512
    head_dx = 0
    head_dy = 0
    if pose == "thinking":
        head_dx = -12
        head_dy = -4
    elif pose == "pat":
        head_dy = 12
    elif pose == "sleeping":
        head_dy = 18
        head_dx = 8
    elif pose == "happy":
        head_dy = -16
    elif pose == "oops":
        head_dy = -8
    elif pose == "running":
        head_dx = 10
        head_dy = -6
    elif pose == "signature" and char_id == "gemini":
        head_dy = -26

    hx = cx + head_dx
    hy = 378 + head_dy

    # --- 1. BACK FEATURES (wings / tails / back hair) ---
    if char_id == "gpt":
        # Pearl-lavender scalloped dragon wings (wider on signature/happy)
        spread = 46 if pose in ("signature", "happy") else 0
        for side in (-1, 1):
            wx0 = cx + side * 90
            wy0 = 560 + head_dy // 2
            wing_pts = [
                (wx0, wy0),
                (wx0 + side * (175 + spread), wy0 - 75 - spread // 2),
                (wx0 + side * (225 + spread), wy0 + 45),
                (wx0 + side * (155 + spread // 2), wy0 + 38),
                (wx0 + side * (115 + spread // 3), wy0 + 82),
                (wx0 + side * 40, wy0 + 55),
            ]
            d.polygon(wing_pts, fill=(224, 218, 246, 255), outline=OUTLINE)
            d.line(wing_pts + [wing_pts[0]], fill=OUTLINE, width=lw, joint="curve")
        # Scaled dragon tail curving right
        tail_pts = [(570, 740), (720, 760), (792, 685), (762, 625), (690, 690), (575, 675)]
        d.polygon(tail_pts, fill=(244, 242, 255, 255), outline=OUTLINE)
        d.line(tail_pts + [tail_pts[0]], fill=OUTLINE, width=lw, joint="curve")
        for sx, sy in ((650, 718), (705, 725), (750, 688)):
            d.polygon([(sx, sy - 12), (sx + 14, sy), (sx, sy + 12), (sx - 14, sy)], fill=(214, 210, 238, 255), outline=OUTLINE)

    elif char_id == "gemini":
        # Fluffy gradient curled cat tail
        d.ellipse((630, 600, 815, 760), fill=c["hairShade"], outline=OUTLINE, width=lw)
        d.ellipse((662, 636, 772, 732), fill=(0, 0, 0, 0))
        d.ellipse((590, 650, 750, 775), fill=c["hairMain"], outline=OUTLINE, width=lw)
        d.ellipse((715, 588, 822, 692), fill=c["hairHigh"], outline=OUTLINE, width=lw)

    elif char_id == "deepseek":
        # Glossy dark-navy whale tail with twin flukes curving right
        tail_body = [(565, 735), (700, 748), (775, 655), (732, 620), (668, 685), (565, 675)]
        d.polygon(tail_body, fill=(44, 62, 118, 255), outline=OUTLINE)
        d.line(tail_body + [tail_body[0]], fill=OUTLINE, width=lw, joint="curve")
        # Twin tail flukes
        fluke_l = [(735, 635), (722, 545), (775, 580), (765, 640)]
        fluke_r = [(752, 642), (848, 595), (828, 668), (760, 665)]
        for fk in (fluke_l, fluke_r):
            d.polygon(fk, fill=(52, 74, 138, 255), outline=OUTLINE)
            d.line(fk + [fk[0]], fill=OUTLINE, width=lw, joint="curve")

    # Back cascading long wavy hair silhouette (smooth single contour)
    d.ellipse((hx - 282, hy - 140, hx + 282, hy + 412), fill=c["hairMain"], outline=OUTLINE, width=lw)
    # Soft gradient lower hair waves inside contour (no detached side ovals)
    d.pieslice((hx - 270, hy + 72, hx + 270, hy + 402), 0, 180, fill=c["hairShade"])

    # --- 2. FEET & SHOES (anchored near y=892 before align) ---
    foot_y = 835
    if pose == "happy":
        foot_l_dy, foot_r_dy = -16, -6
    elif pose == "running":
        foot_l_dy, foot_r_dy = -22, 4
    else:
        foot_l_dy, foot_r_dy = 0, 0

    for side, fdy in ((-1, foot_l_dy), (1, foot_r_dy)):
        fx = cx + side * 58
        # Socks / Gemini fluffy leg warmers
        if char_id == "gemini":
            d.rounded_rectangle((fx - 42, foot_y - 52 + fdy, fx + 42, foot_y + 18 + fdy), radius=24, fill=(252, 250, 255, 255), outline=OUTLINE, width=lw)
        else:
            d.rounded_rectangle((fx - 26, foot_y - 44 + fdy, fx + 26, foot_y + 14 + fdy), radius=14, fill=(252, 250, 252, 255), outline=OUTLINE, width=lw)
        # Cute Mary Jane shoes
        d.ellipse((fx - 42, foot_y - 6 + fdy, fx + 42, foot_y + 52 + fdy), fill=c["shoe"], outline=OUTLINE, width=lw)
        d.ellipse((fx - 20, foot_y + 2 + fdy, fx + 20, foot_y + 22 + fdy), fill=c["dressAccent"], outline=OUTLINE, width=4)

    # --- 3. CHIBI BODY & ICONIC DRESS ---
    by = 570 + head_dy // 2
    # Skirt silhouette (fluffy A-line dress)
    skirt_pts = [
        (cx - 88, by + 35),
        (cx + 88, by + 35),
        (cx + 188, by + 258),
        (cx - 188, by + 258),
    ]
    d.polygon(skirt_pts, fill=c["dressMain"], outline=OUTLINE)
    d.line(skirt_pts + [skirt_pts[0]], fill=OUTLINE, width=lw, joint="curve")

    # Ruffled hem scallops
    for i in range(-4, 5):
        rx = cx + i * 38
        d.ellipse((rx - 26, by + 236, rx + 26, by + 276), fill=(255, 252, 255, 255), outline=OUTLINE, width=6)

    # Bodice
    d.rounded_rectangle((cx - 90, by - 12, cx + 90, by + 108), radius=34, fill=c["dressMain"], outline=OUTLINE, width=lw)

    # Character-specific dress details
    if char_id == "claude":
        # Scalloped capelet + charcoal waist sash + terracotta pleats + daisy brooch
        d.polygon([(cx - 110, by + 30), (cx - 48, by - 12), (cx + 48, by - 12), (cx + 110, by + 30), (cx + 68, by + 68), (cx - 68, by + 68)], fill=(255, 250, 242, 255), outline=OUTLINE)
        d.line([(cx - 110, by + 30), (cx + 110, by + 30)], fill=c["dressTrim"], width=5)
        d.rectangle((cx - 84, by + 76, cx + 84, by + 116), fill=c["dressAccent"], outline=OUTLINE, width=6)
        # Orange pleated side panels
        d.polygon([(cx - 102, by + 116), (cx - 56, by + 116), (cx - 82, by + 245), (cx - 150, by + 245)], fill=c["dressTrim"], outline=OUTLINE)
        d.polygon([(cx + 56, by + 116), (cx + 102, by + 116), (cx + 150, by + 245), (cx + 82, by + 245)], fill=c["dressTrim"], outline=OUTLINE)
        # Gold buttons & collar daisy
        d.ellipse((cx - 10, by + 88, cx + 10, by + 106), fill=(252, 212, 114, 255), outline=OUTLINE, width=3)
        draw_daisy(d, cx, by + 8, 26, c["dressTrim"], (255, 232, 152, 255), 5)

    elif char_id == "gemini":
        # White center chest panel + iridescent 4-point star accents + gold skirt chain
        d.polygon([(cx, by - 4), (cx + 42, by + 48), (cx, by + 98), (cx - 42, by + 48)], fill=c["dressAccent"], outline=OUTLINE)
        d.polygon(star4(cx, by + 48, 28, 11), fill=(176, 224, 255, 255), outline=OUTLINE)
        d.polygon(star4(cx - 118, by + 206, 24, 9), fill=(255, 194, 238, 255), outline=OUTLINE)
        d.polygon(star4(cx + 118, by + 206, 24, 9), fill=(255, 226, 146, 255), outline=OUTLINE)
        d.arc((cx - 105, by + 105, cx + 105, by + 185), 15, 165, fill=(252, 214, 116, 255), width=6)

    elif char_id == "gpt":
        # Silver-lilac bodice diamonds + twin hexagonal knot waist ornaments
        for dy in (18, 56):
            d.polygon([(cx, by + dy - 16), (cx + 14, by + dy), (cx, by + dy + 16), (cx - 14, by + dy)], fill=(184, 178, 232, 255), outline=OUTLINE)
        draw_hex_knot(d, cx - 64, by + 110, 26, (246, 244, 255, 255), 5)
        draw_hex_knot(d, cx + 64, by + 110, 26, (246, 244, 255, 255), 5)
        d.arc((cx - 64, by + 105, cx + 64, by + 170), 15, 165, fill=(168, 164, 212, 255), width=5)

    elif char_id == "deepseek":
        # Crisp white pleated maid apron + navy bow with sky gem + tiny smiling whale emblem
        d.rounded_rectangle((cx - 98, by + 95, cx + 98, by + 242), radius=48, fill=(255, 255, 255, 255), outline=OUTLINE, width=7)
        d.rectangle((cx - 52, by + 6, cx + 52, by + 95), fill=(255, 255, 255, 255), outline=OUTLINE, width=6)
        # Collar navy bow
        d.polygon([(cx - 46, by - 4), (cx, by + 14), (cx - 42, by + 34)], fill=c["dressMain"], outline=OUTLINE)
        d.polygon([(cx + 46, by - 4), (cx, by + 14), (cx + 42, by + 34)], fill=c["dressMain"], outline=OUTLINE)
        d.polygon([(cx, by), (cx + 13, by + 14), (cx, by + 28), (cx - 13, by + 14)], fill=(122, 198, 255, 255), outline=OUTLINE)
        # Tiny embroidered whale on apron
        wx, wy = cx + 30, by + 195
        d.ellipse((wx - 28, wy - 16, wx + 22, wy + 18), fill=(52, 86, 154, 255), outline=OUTLINE, width=4)
        d.polygon([(wx + 18, wy), (wx + 36, wy - 16), (wx + 34, wy + 8)], fill=(52, 86, 154, 255), outline=OUTLINE)
        d.ellipse((wx - 16, wy - 5, wx - 10, wy + 1), fill=(255, 255, 255, 255))

    # --- 4. ARMS & HANDS (pose-dependent!) ---
    arm_col = c["dressMain"] if char_id != "gemini" else (252, 250, 255, 255)
    if pose in ("happy", "asking"):
        # Left raised or both raised
        l_hand = (cx - 148, by - 25 if pose == "happy" else by + 76)
        r_hand = (cx + 150, by - 36)
    elif pose == "oops":
        l_hand = (cx - 146, by + 20)
        r_hand = (cx + 146, by + 20)
    elif pose == "thinking":
        l_hand = (cx - 98, by + 90)
        r_hand = (cx + 52, by - 8)  # hand to chin
    elif pose == "pat":
        l_hand = (cx - 94, by + 84)
        r_hand = (cx + 94, by + 84)
    elif pose in ("reading", "writing", "running", "signature"):
        l_hand = (cx - 72, by + 74)
        r_hand = (cx + 72, by + 74)
    else:
        l_hand = (cx - 118, by + 78)
        r_hand = (cx + 118, by + 78)

    for shoulder, hand in (((cx - 88, by + 20), l_hand), ((cx + 88, by + 20), r_hand)):
        d.line([shoulder, hand], fill=OUTLINE, width=54)
        d.line([shoulder, hand], fill=arm_col, width=38)
        d.ellipse((hand[0] - 28, hand[1] - 28, hand[0] + 28, hand[1] + 28), fill=c["skin"], outline=OUTLINE, width=lw)

    # --- 5. HEAD, EARS/HORNS, HAIR BANGS & EXPRESSIVE FACE ---
    # Character-specific ears / horns behind or beside head
    if char_id == "gemini":
        # Fluffy cat ears
        for side in (-1, 1):
            ear = [(hx + side * 170, hy - 145), (hx + side * 218, hy - 280), (hx + side * 52, hy - 208)]
            inner = [(hx + side * 158, hy - 155), (hx + side * 192, hy - 246), (hx + side * 80, hy - 196)]
            d.polygon(ear, fill=c["hairMain"], outline=OUTLINE)
            d.line(ear + [ear[0]], fill=OUTLINE, width=lw, joint="curve")
            d.polygon(inner, fill=(255, 198, 212, 255), outline=OUTLINE)
        # Cute side hair buns
        for side in (-1, 1):
            d.ellipse((hx + side * 228 - 54, hy - 155, hx + side * 228 + 54, hy - 48), fill=c["hairMain"], outline=OUTLINE, width=lw)

    elif char_id == "gpt":
        # Pointed elf ears
        for side in (-1, 1):
            ear = [(hx + side * 195, hy + 12), (hx + side * 282, hy - 24), (hx + side * 204, hy + 56)]
            d.polygon(ear, fill=c["skin"], outline=OUTLINE)
            d.line(ear + [ear[0]], fill=OUTLINE, width=lw, joint="curve")
        # Curved ridged pearl-white dragon horns
        for side in (-1, 1):
            horn = [
                (hx + side * 158, hy - 140),
                (hx + side * 212, hy - 220),
                (hx + side * 182, hy - 315),
                (hx + side * 124, hy - 252),
                (hx + side * 98, hy - 178),
            ]
            d.polygon(horn, fill=(252, 251, 255, 255), outline=OUTLINE)
            d.line(horn + [horn[0]], fill=OUTLINE, width=lw, joint="curve")
            d.line([(hx + side * 130, hy - 200), (hx + side * 190, hy - 216)], fill=(198, 194, 224, 255), width=6)
            d.line([(hx + side * 144, hy - 246), (hx + side * 194, hy - 258)], fill=(198, 194, 224, 255), width=6)

    elif char_id == "deepseek":
        # Frilly white lace maid headband
        for i in range(-5, 6):
            ang = -math.pi / 2 + i * 0.21
            fx = hx + math.cos(ang) * 238
            fy = hy + math.sin(ang) * 238
            d.ellipse((fx - 38, fy - 38, fx + 38, fy + 38), fill=(255, 255, 255, 255), outline=OUTLINE, width=7)
        # Cute whale-fin ears
        for side in (-1, 1):
            fin = [
                (hx + side * 195, hy - 48),
                (hx + side * 316, hy + 38),
                (hx + side * 250, hy + 58),
                (hx + side * 188, hy + 18),
            ]
            d.polygon(fin, fill=(44, 62, 118, 255), outline=OUTLINE)
            d.line(fin + [fin[0]], fill=OUTLINE, width=lw, joint="curve")
        # Sky-blue bow near right fin ear
        bx, by_bow = hx + 206, hy - 74
        d.polygon([(bx - 36, by_bow - 22), (bx, by_bow), (bx - 32, by_bow + 22)], fill=(116, 186, 246, 255), outline=OUTLINE)
        d.polygon([(bx + 36, by_bow - 22), (bx, by_bow), (bx + 32, by_bow + 22)], fill=(116, 186, 246, 255), outline=OUTLINE)
        d.ellipse((bx - 12, by_bow - 12, bx + 12, by_bow + 12), fill=(154, 212, 255, 255), outline=OUTLINE, width=5)

    # Head / Face oval
    d.ellipse((hx - 216, hy - 208, hx + 216, hy + 196), fill=c["skin"], outline=OUTLINE, width=lw)

    # Hair crown & layered bangs
    d.pieslice((hx - 226, hy - 224, hx + 226, hy + 186), 182, 358, fill=c["hairMain"], outline=OUTLINE, width=lw)
    # Side framing hair locks
    for side in (-1, 1):
        lock = [
            (hx + side * 175, hy - 140),
            (hx + side * 240, hy - 20),
            (hx + side * 228, hy + 170),
            (hx + side * 174, hy + 140),
            (hx + side * 182, hy + 15),
        ]
        d.polygon(lock, fill=c["hairMain"], outline=OUTLINE)
        d.line(lock + [lock[0]], fill=OUTLINE, width=lw, joint="curve")
    # Center bangs tufts
    bangs = [
        (hx - 196, hy - 60),
        (hx - 140, hy + 18),
        (hx - 96, hy - 42),
        (hx - 48, hy + 28),
        (hx, hy - 22),
        (hx + 52, hy + 28),
        (hx + 98, hy - 42),
        (hx + 144, hy + 18),
        (hx + 196, hy - 60),
        (hx + 190, hy - 165),
        (hx - 190, hy - 165),
    ]
    d.polygon(bangs, fill=c["hairMain"])
    # Bang bottom contour lines
    d.line(bangs[:9], fill=OUTLINE, width=lw, joint="curve")
    # Glossy hair highlight band
    d.arc((hx - 154, hy - 168, hx + 154, hy - 28), 205, 335, fill=c["hairHigh"], width=16)

    # Ahoge for Gemini, GPT, DeepSeek
    if char_id in ("gemini", "gpt", "deepseek"):
        ahoge = [(hx - 6, hy - 216), (hx - 54, hy - 304), (hx + 52, hy - 294), (hx + 16, hy - 216)]
        d.arc((hx - 54, hy - 318, hx + 72, hy - 190), 175, 345, fill=OUTLINE, width=22)
        d.arc((hx - 48, hy - 312, hx + 66, hy - 196), 180, 340, fill=c["hairMain"], width=11)

    # Iconic top/side hair ornaments
    if char_id == "claude":
        # Orange daisy + charcoal bow + cream tassel on viewer's right
        ox, oy = hx + 154, hy - 126
        d.polygon([(ox + 10, oy + 16), (ox + 76, oy + 76), (ox + 34, oy + 112), (ox - 6, oy + 40)], fill=c["dressAccent"], outline=OUTLINE)
        d.polygon([(ox + 16, oy + 52), (ox + 56, oy + 146), (ox + 22, oy + 154), (ox - 2, oy + 62)], fill=(252, 245, 232, 255), outline=OUTLINE)
        draw_daisy(d, ox, oy, 52, c["dressTrim"], (255, 224, 140, 255), 7)
    elif char_id == "gemini":
        # Oversized iridescent 4-point star hairpin on viewer's right
        sx, sy = hx + 160, hy - 102
        d.polygon(star4(sx, sy, 68, 24), fill=(168, 224, 255, 255), outline=OUTLINE)
        d.polygon(star4(sx, sy, 46, 16), fill=(214, 152, 255, 255))
        d.line(star4(sx, sy, 68, 24) + [star4(sx, sy, 68, 24)[0]], fill=OUTLINE, width=7)
        d.polygon(star4(sx - 44, sy + 28, 22, 8), fill=(255, 194, 234, 255), outline=OUTLINE)
    elif char_id == "gpt":
        # White-silver 6-loop hexagonal woven knot + tassel on viewer's right
        kx, ky = hx + 152, hy - 122
        d.line([(kx + 6, ky + 34), (kx + 18, ky + 122)], fill=OUTLINE, width=7)
        d.polygon([(kx + 18, ky + 112), (kx + 2, ky + 160), (kx + 34, ky + 160)], fill=(246, 244, 255, 255), outline=OUTLINE)
        draw_hex_knot(d, kx, ky, 46, (250, 248, 255, 255), 7)

    # --- 6. CHEEK BLUSH, EYES & MOUTH ---
    for side in (-1, 1):
        d.ellipse((hx + side * 114 - 38, hy + 82, hx + side * 114 + 38, hy + 118), fill=c["blush"])

    eye_y = hy + 48
    for side, ecol in ((-1, c["eyeLeft"]), (1, c["eyeRight"])):
        ex = hx + side * 86
        if pose in ("idle_blink", "sleeping"):
            d.arc((ex - 44, eye_y - 16, ex + 44, eye_y + 34), 10, 170, fill=OUTLINE, width=10)
        elif pose in ("happy", "pat"):
            d.arc((ex - 44, eye_y - 26, ex + 44, eye_y + 34), 190, 350, fill=OUTLINE, width=11)
        elif pose == "oops":
            # Cute flustered >< eyes
            if side == -1:
                d.line([(ex - 30, eye_y - 24), (ex + 22, eye_y + 2), (ex - 30, eye_y + 28)], fill=OUTLINE, width=11)
            else:
                d.line([(ex + 30, eye_y - 24), (ex - 22, eye_y + 2), (ex + 30, eye_y + 28)], fill=OUTLINE, width=11)
        else:
            # Glossy jewel anime eye
            d.ellipse((ex - 44, eye_y - 46, ex + 44, eye_y + 46), fill=(255, 255, 255, 255), outline=OUTLINE, width=8)
            gaze_dx = -10 if pose == "thinking" else (6 if pose == "running" else 0)
            gaze_dy = 8 if pose in ("reading", "writing") else (-6 if pose == "asking" else 0)
            ix, iy = ex + gaze_dx, eye_y + gaze_dy
            d.ellipse((ix - 32, iy - 34, ix + 32, iy + 34), fill=ecol, outline=OUTLINE, width=5)
            d.ellipse((ix - 17, iy - 16, ix + 17, iy + 18), fill=(36, 28, 42, 255))
            # Lower crescent jewel glow
            d.pieslice((ix - 24, iy - 6, ix + 24, iy + 30), 20, 160, fill=(255, 245, 224, 195))
            # Glossy white catchlights
            d.ellipse((ix - 22, iy - 28, ix - 4, iy - 10), fill=(255, 255, 255, 255))
            d.ellipse((ix + 10, iy + 8, ix + 20, iy + 18), fill=(255, 255, 255, 255))
            # Crisp upper eyelash arch
            d.arc((ex - 50, eye_y - 52, ex + 50, eye_y + 44), 198, 342, fill=OUTLINE, width=13)

    # Mouth per character & pose
    my = hy + 126
    if pose == "sleeping":
        d.ellipse((hx - 12, my - 8, hx + 12, my + 12), fill=(238, 146, 152, 255), outline=OUTLINE, width=5)
    elif pose == "oops":
        d.arc((hx - 24, my - 6, hx + 24, my + 24), 190, 350, fill=OUTLINE, width=7)
    elif pose in ("happy", "pat") or (char_id == "deepseek" and pose not in ("thinking", "sleeping", "oops")):
        # Big cheerful smile (with cute tiny fang for DeepSeek!)
        d.pieslice((hx - 28, my - 18, hx + 28, my + 26), 0, 180, fill=(242, 134, 142, 255), outline=OUTLINE, width=6)
        if char_id == "deepseek":
            d.polygon([(hx + 8, my + 2), (hx + 18, my + 2), (hx + 13, my + 14)], fill=(255, 255, 255, 255))
    elif char_id == "gemini":
        # Mischievous cat smile (ω)
        d.arc((hx - 26, my - 14, hx + 2, my + 12), 10, 170, fill=OUTLINE, width=6)
        d.arc((hx - 2, my - 14, hx + 26, my + 12), 10, 170, fill=OUTLINE, width=6)
    elif pose == "thinking":
        d.line([(hx - 14, my + 4), (hx + 14, my + 4)], fill=OUTLINE, width=6)
    else:
        d.arc((hx - 20, my - 14, hx + 20, my + 12), 15, 165, fill=OUTLINE, width=6)

    # --- 7. POSE & CHARACTER PROPS ---
    if pose == "reading" or (char_id == "claude" and pose in ("idle", "idle_blink")):
        # Leather-bound book held in front
        bx0, by0 = cx - 96, by + 30
        d.rounded_rectangle((bx0, by0, bx0 + 192, by0 + 130), radius=16, fill=(78, 48, 40, 255), outline=OUTLINE, width=8)
        d.rectangle((cx - 8, by0 + 8, cx + 8, by0 + 122), fill=(56, 34, 28, 255))
        d.rounded_rectangle((bx0 + 14, by0 + 14, cx - 10, by0 + 116), radius=6, fill=(255, 248, 232, 255), outline=OUTLINE, width=4)
        d.rounded_rectangle((cx + 10, by0 + 14, bx0 + 178, by0 + 116), radius=6, fill=(255, 248, 232, 255), outline=OUTLINE, width=4)
        if char_id == "claude":
            draw_daisy(d, cx + 46, by0 + 66, 22, c["dressTrim"], (255, 232, 152, 255), 4)

    elif pose == "writing":
        # Glowing sketchpad + golden pen
        d.rounded_rectangle((cx - 102, by + 40, cx + 82, by + 152), radius=14, fill=(255, 252, 245, 255), outline=OUTLINE, width=7)
        for ry in (68, 92, 116):
            d.line([(cx - 78, by + ry), (cx + 52, by + ry)], fill=c["dressTrim"], width=6)
        d.line([(cx + 22, by + 98), (cx + 122, by + 6)], fill=OUTLINE, width=22)
        d.line([(cx + 22, by + 98), (cx + 122, by + 6)], fill=(252, 206, 98, 255), width=11)

    elif pose == "running":
        # Cute compact mechanical keyboard in front
        d.rounded_rectangle((cx - 122, by + 68, cx + 122, by + 150), radius=16, fill=(68, 72, 92, 255), outline=OUTLINE, width=8)
        for row in range(2):
            for col in range(6):
                kx = cx - 98 + col * 34
                ky = by + 84 + row * 28
                d.rounded_rectangle((kx, ky, kx + 26, ky + 20), radius=5, fill=(242, 246, 255, 255), outline=OUTLINE, width=3)

    elif pose == "asking":
        # Cute bright question bubble next to raised hand
        qx, qy = cx + 178, by - 96
        d.ellipse((qx - 40, qy - 40, qx + 40, qy + 40), fill=(255, 246, 214, 255), outline=OUTLINE, width=7)
        d.arc((qx - 16, qy - 22, qx + 16, qy + 6), 180, 45, fill=OUTLINE, width=8)
        d.line([(qx, qy + 2), (qx, qy + 12)], fill=OUTLINE, width=8)
        d.ellipse((qx - 5, qy + 18, qx + 5, qy + 28), fill=OUTLINE)

    elif pose == "thinking":
        # Cute thought dots above head
        for r_dot, (dx, dy) in ((12, (165, -160)), (18, (196, -196)), (26, (236, -242))):
            d.ellipse((hx + dx - r_dot, hy + dy - r_dot, hx + dx + r_dot, hy + dy + r_dot), fill=(255, 252, 245, 255), outline=OUTLINE, width=6)

    elif pose == "signature":
        if char_id == "claude":
            # Steaming hot cocoa mug + cozy book
            mx, my_cup = cx, by + 62
            d.rounded_rectangle((mx - 52, my_cup, mx + 52, my_cup + 86), radius=18, fill=(246, 232, 214, 255), outline=OUTLINE, width=8)
            d.arc((mx + 34, my_cup + 16, mx + 76, my_cup + 64), 270, 90, fill=OUTLINE, width=10)
            d.ellipse((mx - 42, my_cup - 8, mx + 42, my_cup + 18), fill=(116, 68, 46, 255), outline=OUTLINE, width=6)
            for sx in (-16, 14):
                d.arc((mx + sx - 12, my_cup - 52, mx + sx + 12, my_cup - 14), 100, 280, fill=(255, 238, 220, 235), width=6)
        elif char_id == "gemini":
            # Anti-gravity orbiting 4-point star sparkles
            for sx, sy, sr, scol in (
                (cx - 210, by - 40, 32, (168, 224, 255, 255)),
                (cx + 215, by - 70, 36, (255, 198, 238, 255)),
                (cx - 175, by + 165, 24, (255, 228, 148, 255)),
            ):
                d.polygon(star4(sx, sy, sr, sr * 0.36), fill=scol, outline=OUTLINE)
        elif char_id == "gpt":
            # Iced coffee glass with straw
            gx, gy = cx, by + 48
            d.polygon([(gx - 42, gy), (gx + 42, gy), (gx + 32, gy + 98), (gx - 32, gy + 98)], fill=(198, 152, 114, 255), outline=OUTLINE)
            d.line([(gx - 42, gy), (gx + 42, gy), (gx + 32, gy + 98), (gx - 32, gy + 98), (gx - 42, gy)], fill=OUTLINE, width=7)
            d.rectangle((gx - 36, gy + 6, gx + 36, gy + 30), fill=(250, 244, 236, 255), outline=OUTLINE, width=4)
            d.line([(gx + 10, gy - 34), (gx + 2, gy + 16)], fill=(156, 152, 204, 255), width=10)
        elif char_id == "deepseek":
            # Iconic big blue-and-white porcelain rice bowl piled with steaming fluffy white rice!
            rx, ry = cx, by + 68
            # Rice mound
            d.ellipse((rx - 76, ry - 52, rx + 76, ry + 34), fill=(255, 255, 255, 255), outline=OUTLINE, width=8)
            # Porcelain bowl
            d.pieslice((rx - 86, ry - 48, rx + 86, ry + 96), 0, 180, fill=(246, 250, 255, 255), outline=OUTLINE, width=8)
            d.arc((rx - 68, ry + 8, rx + 68, ry + 72), 18, 162, fill=(58, 112, 208, 255), width=10)
            # Chopsticks
            d.line([(rx + 36, ry - 64), (rx + 124, ry - 18)], fill=OUTLINE, width=10)
            d.line([(rx + 46, ry - 48), (rx + 128, ry + 4)], fill=OUTLINE, width=10)

    lift = 22 if (char_id == "gemini" and pose == "signature") else 0
    return align_sprite(img, canvas_size=CANVAS_SIZE, baseline_y=FOOT_BASELINE_Y, lift_px=lift)


def main() -> None:
    for char_id, cfg in CHARACTERS.items():
        char_dir = ASSETS_DIR / char_id
        char_dir.mkdir(parents=True, exist_ok=True)
        idle_img = None
        for pose in POSES:
            sprite = render_chibi(char_id, pose)
            out_path = char_dir / f"{pose}.webp"
            sprite.save(out_path, "WEBP", quality=90, method=4)
            if pose == "idle":
                idle_img = sprite

        assert idle_img is not None
        avatar = make_avatar(idle_img, accent_hex=cfg["accent"], size=128)
        avatar.save(char_dir / "avatar.webp", "WEBP", quality=90, method=4)

        portrait = make_studio_portrait(
            idle_img,
            accent_hex=cfg["accent"],
            bg_top_hex=cfg["bgTop"],
            bg_bottom_hex=cfg["bgBottom"],
            size=512,
        )
        portrait.save(char_dir / "portrait.webp", "WEBP", quality=90, method=4)

        manifest = {
            "id": char_id,
            "name": cfg["name"],
            "enName": cfg["enName"],
            "title": cfg["title"],
            "accent": cfg["accent"],
            "artStage": "placeholder-vector",
            "signatureLabel": cfg["signatureLabel"],
            "avatar": "avatar.webp",
            "portrait": "portrait.webp",
            "poses": {pose: f"{pose}.webp" for pose in POSES},
        }
        (char_dir / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"Generated {char_id}: 12 poses + avatar + portrait + manifest")

    # Save a quick visual preview contact sheet in scratch
    review_out = Path(
        r"C:\Users\19839\.gemini\antigravity\brain\8cca04af-0890-4d81-a21a-a9b4231ab889\scratch\placeholder_review.png"
    )
    build_review_sheet(
        [
            ("Claude · 克小姐", CHARACTERS["claude"]["accent"], ASSETS_DIR / "claude" / "idle.webp"),
            ("Gemini · 极其猫", CHARACTERS["gemini"]["accent"], ASSETS_DIR / "gemini" / "idle.webp"),
            ("ChatGPT · 防御龙", CHARACTERS["gpt"]["accent"], ASSETS_DIR / "gpt" / "idle.webp"),
            ("DeepSeek · 大肥鱼", CHARACTERS["deepseek"]["accent"], ASSETS_DIR / "deepseek" / "idle.webp"),
        ],
        review_out,
    )
    print(f"Saved preview sheet: {review_out}")


if __name__ == "__main__":
    main()
