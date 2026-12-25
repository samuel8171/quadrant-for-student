from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MASTER_SIZE = 2048
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

# Original software-icon background plate palette & proportions (from pre-v1.9.5 build_icon.py)
PANEL_RGB = (26, 29, 35)       # #1A1D23 sidebar panel background
SPLASH_BG_RGB = (15, 17, 21)   # #0F1115 app dark background
PANEL_MARGIN_RATIO = 0.094     # 48 / 512
PANEL_RADIUS_RATIO = 0.1875    # 96 / 512
INNER_PAD_RATIO = 0.11         # 56 / 512

# Exact quantitative ratios measured from `New icon.png` (span=1222, tile=566, gap=90)
FRAMELESS_MARGIN = 3.0
FRAMELESS_SPAN = 94.0
TILE_RATIO = 566.0 / 1222.0
GAP_RATIO = 90.0 / 1222.0
RADIUS_RATIO = 0.22

# Exact common concentric circle center fitted across all 22,550 arc edge pixels
ARC_CX_NORM = 1.009
ARC_CY_NORM = -0.0278

MIPMAP_LAUNCHER = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}
MIPMAP_FOREGROUND = {
    "mdpi": 108,
    "hdpi": 162,
    "xhdpi": 216,
    "xxhdpi": 324,
    "xxxhdpi": 432,
}


def hex_rgb(value: str) -> np.ndarray:
    h = value.lstrip("#")
    return np.array([int(h[i : i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def render_modern_tiles(size: int = MASTER_SIZE, margin_vb: float = FRAMELESS_MARGIN, span_vb: float = FRAMELESS_SPAN) -> Image.Image:
    """Render exact concentric-arc 2x2 modern icon tiles on a transparent canvas."""
    scale = size / 100.0
    tile_vb = span_vb * TILE_RATIO
    gap_vb = span_vb * GAP_RATIO
    rx_vb = tile_vb * RADIUS_RATIO
    stroke_vb = 1.1 * (span_vb / FRAMELESS_SPAN)
    arc_cx_vb = margin_vb + ARC_CX_NORM * span_vb
    arc_cy_vb = margin_vb + ARC_CY_NORM * span_vb

    tile_w = tile_vb * scale
    rx = rx_vb * scale
    stroke_w = stroke_vb * scale

    canvas = np.zeros((size, size, 4), dtype=np.float32)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    vx = (xx + 0.5) / scale
    vy = (yy + 0.5) / scale
    dist = np.hypot(vx - arc_cx_vb, vy - arc_cy_vb)
    # Anti-aliasing width in viewBox units (~1.5px at 2048px)
    aa_vb = 1.5 / scale

    tiles = [
        {
            "x": margin_vb,
            "y": margin_vb,
            "base": "#08339E",
            "rings": [(1.0348, "#0B61E1"), (0.8948, "#128DFE"), (0.7549, "#3DB9FF"), (0.615, "#7BD9FD")],
        },
        {
            "x": margin_vb + tile_vb + gap_vb,
            "y": margin_vb,
            "base": "#2A4E77",
            "rings": [(0.615, "#35669B"), (0.475, "#4983BB"), (0.3425, "#72AAD8"), (0.2074, "#B3D8F2")],
        },
        {
            "x": margin_vb,
            "y": margin_vb + tile_vb + gap_vb,
            "base": "#24344B",
            "rings": [(1.1673, "#2A486E"), (1.0348, "#346499"), (0.8948, "#437FB9")],
        },
        {
            "x": margin_vb + tile_vb + gap_vb,
            "y": margin_vb + tile_vb + gap_vb,
            "base": "#08339E",
            "rings": [(1.0348, "#0B61E1"), (0.8948, "#128DFE"), (0.7549, "#3DB9FF"), (0.615, "#7BD9FD")],
        },
    ]

    for tile in tiles:
        tx0 = tile["x"] * scale
        ty0 = tile["y"] * scale
        tx1 = tx0 + tile_w
        ty1 = ty0 + tile_w

        mask_img = Image.new("L", (size, size), 0)
        draw = ImageDraw.Draw(mask_img)
        draw.rounded_rectangle((tx0, ty0, tx1, ty1), radius=rx, fill=255)
        mask = np.asarray(mask_img, dtype=np.float32) / 255.0

        inner_img = Image.new("L", (size, size), 0)
        idraw = ImageDraw.Draw(inner_img)
        idraw.rounded_rectangle(
            (tx0 + stroke_w, ty0 + stroke_w, tx1 - stroke_w, ty1 - stroke_w),
            radius=max(1.0, rx - stroke_w),
            fill=255,
        )
        inner_mask = np.asarray(inner_img, dtype=np.float32) / 255.0
        border_mask = np.clip(mask - inner_mask, 0.0, 1.0)

        # Base fill then descending concentric circles sharing exact common center
        rgb = np.empty((size, size, 3), dtype=np.float32)
        rgb[...] = hex_rgb(tile["base"])
        for r_norm, color_hex in tile["rings"]:
            r_vb = r_norm * span_vb
            step_alpha = np.clip((r_vb - dist) / aa_vb + 0.5, 0.0, 1.0)[..., None]
            rgb = rgb * (1.0 - step_alpha) + hex_rgb(color_hex) * step_alpha

        # Subtle directional top-right -> bottom-left glass depth overlay
        local_u = (vx - tile["x"]) / tile_vb
        local_v = (vy - tile["y"]) / tile_vb
        sheen_t = np.clip(0.5 * (local_u + (1.0 - local_v)), 0.0, 1.0)
        top_w = np.clip((sheen_t - 0.5) * 2.0, 0.0, 1.0) * 0.07
        bot_w = np.clip((0.5 - sheen_t) * 2.0, 0.0, 1.0) * 0.05
        rgb = rgb * (1.0 - top_w[..., None]) + 255.0 * top_w[..., None]
        rgb = rgb * (1.0 - bot_w[..., None])

        # Restrained 1px-equivalent highlight stroke
        edge_t = np.clip(0.5 * (local_u + local_v), 0.0, 1.0)
        edge_alpha = (0.26 * (1.0 - edge_t) + 0.06 * edge_t) * border_mask
        rgb = rgb * (1.0 - edge_alpha[..., None]) + 255.0 * edge_alpha[..., None]

        alpha_m = mask[..., None]
        canvas[..., :3] = np.where(alpha_m > 0, rgb * alpha_m + canvas[..., :3] * (1.0 - alpha_m), canvas[..., :3])
        canvas[..., 3] = np.clip(canvas[..., 3] + mask * (1.0 - canvas[..., 3]), 0.0, 1.0)

    out = np.empty((size, size, 4), dtype=np.uint8)
    alpha = np.clip(canvas[..., 3], 0.0, 1.0)
    safe_alpha = np.where(alpha > 1e-4, alpha, 1.0)[..., None]
    out[..., :3] = np.clip(np.round(canvas[..., :3] / safe_alpha), 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def render_classic_tiles(size: int = MASTER_SIZE, margin_vb: float = FRAMELESS_MARGIN, span_vb: float = FRAMELESS_SPAN) -> Image.Image:
    """Render classic 2x2 #4DA3FF rounded squares on a transparent canvas."""
    scale = size / 100.0
    tile_vb = span_vb * TILE_RATIO
    gap_vb = span_vb * GAP_RATIO
    rx_vb = tile_vb * RADIUS_RATIO
    tile_w = tile_vb * scale
    rx = rx_vb * scale
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    cells = [
        (margin_vb, margin_vb, 255),
        (margin_vb + tile_vb + gap_vb, margin_vb, round(255 * 0.55)),
        (margin_vb, margin_vb + tile_vb + gap_vb, round(255 * 0.55)),
        (margin_vb + tile_vb + gap_vb, margin_vb + tile_vb + gap_vb, 255),
    ]
    for x, y, alpha in cells:
        x0 = x * scale
        y0 = y * scale
        draw.rounded_rectangle((x0, y0, x0 + tile_w, y0 + tile_w), radius=rx, fill=(77, 163, 255, alpha))
    return img


def compose_with_plate(tiles: Image.Image, size: int = MASTER_SIZE) -> Image.Image:
    """Composite 2x2 tiles onto the original rounded #1A1D23 background plate."""
    bg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(bg)
    margin = max(1, round(size * PANEL_MARGIN_RATIO))
    radius = max(1, round(size * PANEL_RADIUS_RATIO))
    draw.rounded_rectangle((margin, margin, size - margin, size - margin), radius=radius, fill=PANEL_RGB + (255,))
    bg.alpha_composite(tiles)
    return bg


def compose_on_full_bleed(tiles_frameless: Image.Image, size: int, bg_rgb: tuple[int, int, int], icon_scale: float) -> Image.Image:
    """Composite frameless tiles centered on a full-bleed solid background (for iOS touch icon)."""
    canvas = Image.new("RGBA", (size, size), bg_rgb + (255,))
    inner = max(1, round(size * icon_scale))
    resized = tiles_frameless.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    canvas.alpha_composite(resized, (offset, offset))
    return canvas


def compose_maskable_plate(framed: Image.Image, size: int = 512, plate_scale: float = 0.815) -> Image.Image:
    """Place the rounded #1A1D23 plate icon centered on full-bleed #0F1115 (matches pre-v1.9.5 maskable/splash)."""
    canvas = Image.new("RGBA", (size, size), SPLASH_BG_RGB + (255,))
    inner = max(1, round(size * plate_scale))
    resized = framed.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    canvas.alpha_composite(resized, (offset, offset))
    return canvas


def compose_round_plate(tiles_frameless: Image.Image, size: int, icon_scale: float = 0.62) -> Image.Image:
    """Composite frameless tiles onto a supersampled anti-aliased circular #1A1D23 plate."""
    hi = MASTER_SIZE
    canvas = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    draw.ellipse((0, 0, hi - 1, hi - 1), fill=PANEL_RGB + (255,))
    inner = max(1, round(hi * icon_scale))
    resized = tiles_frameless.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (hi - inner) // 2
    canvas.alpha_composite(resized, (offset, offset))
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def fit_transparent(src: Image.Image, canvas_size: int, scale: float) -> Image.Image:
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    inner = max(1, round(canvas_size * scale))
    resized = src.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (canvas_size - inner) // 2
    canvas.alpha_composite(resized, (offset, offset))
    return canvas


def save_png(img: Image.Image, rel_path: str) -> None:
    target = ROOT / rel_path
    target.parent.mkdir(parents=True, exist_ok=True)
    img.save(target, format="PNG")


def main() -> None:
    # Inner coordinates inside the original #1A1D23 rounded plate (margin=9.4, inner_pad=11.0 -> 20.4, span=59.2)
    plated_margin_vb = (PANEL_MARGIN_RATIO + INNER_PAD_RATIO) * 100.0
    plated_span_vb = (1.0 - 2.0 * (PANEL_MARGIN_RATIO + INNER_PAD_RATIO)) * 100.0

    modern_plated_tiles = render_modern_tiles(MASTER_SIZE, plated_margin_vb, plated_span_vb)
    modern_framed = compose_with_plate(modern_plated_tiles, MASTER_SIZE)
    modern_frameless = render_modern_tiles(MASTER_SIZE, FRAMELESS_MARGIN, FRAMELESS_SPAN)

    # 1. Electron / Windows software icon (with original #1A1D23 rounded background plate)
    save_png(modern_framed.resize((512, 512), Image.Resampling.LANCZOS), "build/icon.png")
    ico_base = modern_framed.resize((256, 256), Image.Resampling.LANCZOS)
    ico_frames = [modern_framed.resize((s, s), Image.Resampling.LANCZOS) for s in ICO_SIZES if s != 256]
    ico_path = ROOT / "build/icon.ico"
    ico_path.parent.mkdir(parents=True, exist_ok=True)
    ico_base.save(
        ico_path,
        format="ICO",
        sizes=[(s, s) for s in ICO_SIZES],
        append_images=ico_frames,
    )

    # 2. Web / PWA / Window icons (with original #1A1D23 background plate)
    save_png(modern_framed.resize((64, 64), Image.Resampling.LANCZOS), "src/renderer/public/icons/favicon-64.png")
    save_png(modern_framed.resize((192, 192), Image.Resampling.LANCZOS), "src/renderer/public/icons/icon-192.png")
    save_png(modern_framed.resize((512, 512), Image.Resampling.LANCZOS), "src/renderer/public/icons/icon-512.png")
    # iOS strips alpha on apple-touch-icon, so use solid #1A1D23 matching the plate with original inner ratio (~0.73)
    save_png(compose_on_full_bleed(modern_frameless, 180, PANEL_RGB, 0.73), "src/renderer/public/icons/apple-touch-icon.png")
    # Maskable icon: full-bleed #0F1115 with the rounded #1A1D23 plate icon centered inside safe zone (panel ~66.2%)
    save_png(compose_maskable_plate(modern_framed, 512, 0.815), "src/renderer/public/icons/icon-maskable-512.png")

    # 3. Android launcher & splash icons (plate restored; adaptive foreground keeps icon inside 72dp safe viewport)
    save_png(compose_maskable_plate(modern_framed, 512, 0.815), "android/app/src/main/res/drawable-nodpi/quadrant_logo.png")
    for density, size in MIPMAP_LAUNCHER.items():
        save_png(modern_framed.resize((size, size), Image.Resampling.LANCZOS), f"android/app/src/main/res/mipmap-{density}/ic_launcher.png")
        save_png(compose_round_plate(modern_frameless, size, 0.62), f"android/app/src/main/res/mipmap-{density}/ic_launcher_round.png")
    for density, size in MIPMAP_FOREGROUND.items():
        # 0.729 * (72/108) = 0.486 -> matches desktop icon's inner padding inside Android's adaptive mask
        save_png(fit_transparent(modern_frameless, size, 0.50), f"android/app/src/main/res/mipmap-{density}/ic_launcher_foreground.png")

    # 4. Classic software icons with original #1A1D23 rounded background plate for runtime switching
    classic_plated_tiles = render_classic_tiles(MASTER_SIZE, plated_margin_vb, plated_span_vb)
    classic_framed = compose_with_plate(classic_plated_tiles, MASTER_SIZE)
    save_png(classic_framed.resize((64, 64), Image.Resampling.LANCZOS), "src/renderer/public/icons/favicon-classic-64.png")
    save_png(classic_framed.resize((512, 512), Image.Resampling.LANCZOS), "src/renderer/public/icons/icon-classic-512.png")

    print("Successfully rendered modern + classic software icons with original #1A1D23 background plate")


if __name__ == "__main__":
    main()
