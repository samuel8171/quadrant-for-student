from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MASTER_SIZE = 2048
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

# Exact quantitative ratios measured from `New icon.png` (span=1222, tile=566, gap=90)
MARGIN = 3.0
SPAN = 94.0
TILE_RATIO = 566.0 / 1222.0
GAP_RATIO = 90.0 / 1222.0
RADIUS_RATIO = 0.22
TILE_VB = SPAN * TILE_RATIO
GAP_VB = SPAN * GAP_RATIO
RX_VB = TILE_VB * RADIUS_RATIO
STROKE_VB = 1.1

# Exact common concentric circle center fitted across all 22,550 arc edge pixels
ARC_CX_VB = MARGIN + 1.009 * SPAN
ARC_CY_VB = MARGIN - 0.0278 * SPAN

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


def render_frameless_master(size: int = MASTER_SIZE) -> Image.Image:
    """Render frameless exact concentric-arc 2x2 icon on a transparent canvas."""
    scale = size / 100.0
    tile_w = TILE_VB * scale
    rx = RX_VB * scale
    stroke_w = STROKE_VB * scale

    canvas = np.zeros((size, size, 4), dtype=np.float32)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    vx = (xx + 0.5) / scale
    vy = (yy + 0.5) / scale
    dist = np.hypot(vx - ARC_CX_VB, vy - ARC_CY_VB)
    # Anti-aliasing width in viewBox units (~1.5px at 2048px)
    aa_vb = 1.5 / scale

    tiles = [
        {
            "x": MARGIN,
            "y": MARGIN,
            "base": "#08339E",
            "rings": [(1.0348, "#0B61E1"), (0.8948, "#128DFE"), (0.7549, "#3DB9FF"), (0.615, "#7BD9FD")],
        },
        {
            "x": MARGIN + TILE_VB + GAP_VB,
            "y": MARGIN,
            "base": "#2A4E77",
            "rings": [(0.615, "#35669B"), (0.475, "#4983BB"), (0.3425, "#72AAD8"), (0.2074, "#B3D8F2")],
        },
        {
            "x": MARGIN,
            "y": MARGIN + TILE_VB + GAP_VB,
            "base": "#24344B",
            "rings": [(1.1673, "#2A486E"), (1.0348, "#346499"), (0.8948, "#437FB9")],
        },
        {
            "x": MARGIN + TILE_VB + GAP_VB,
            "y": MARGIN + TILE_VB + GAP_VB,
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

        # Base fill then descending concentric circles sharing exact (ARC_CX_VB, ARC_CY_VB)
        rgb = np.empty((size, size, 3), dtype=np.float32)
        rgb[...] = hex_rgb(tile["base"])
        for r_norm, color_hex in tile["rings"]:
            r_vb = r_norm * SPAN
            step_alpha = np.clip((r_vb - dist) / aa_vb + 0.5, 0.0, 1.0)[..., None]
            rgb = rgb * (1.0 - step_alpha) + hex_rgb(color_hex) * step_alpha

        # Subtle directional top-right -> bottom-left glass depth overlay
        local_u = (vx - tile["x"]) / TILE_VB
        local_v = (vy - tile["y"]) / TILE_VB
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


def render_classic_master(size: int = MASTER_SIZE) -> Image.Image:
    """Render frameless classic 2x2 #4DA3FF rounded squares on a transparent canvas."""
    scale = size / 100.0
    tile_w = TILE_VB * scale
    rx = RX_VB * scale
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    cells = [
        (MARGIN, MARGIN, 255),
        (MARGIN + TILE_VB + GAP_VB, MARGIN, round(255 * 0.55)),
        (MARGIN, MARGIN + TILE_VB + GAP_VB, round(255 * 0.55)),
        (MARGIN + TILE_VB + GAP_VB, MARGIN + TILE_VB + GAP_VB, 255),
    ]
    for x, y, alpha in cells:
        x0 = x * scale
        y0 = y * scale
        draw.rounded_rectangle((x0, y0, x0 + tile_w, y0 + tile_w), radius=rx, fill=(77, 163, 255, alpha))
    return img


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
    master = render_frameless_master(MASTER_SIZE)

    # 1. Electron / Windows (frameless transparent)
    save_png(master.resize((512, 512), Image.Resampling.LANCZOS), "build/icon.png")
    ico_base = master.resize((256, 256), Image.Resampling.LANCZOS)
    ico_frames = [master.resize((s, s), Image.Resampling.LANCZOS) for s in ICO_SIZES if s != 256]
    ico_path = ROOT / "build/icon.ico"
    ico_path.parent.mkdir(parents=True, exist_ok=True)
    ico_base.save(
        ico_path,
        format="ICO",
        sizes=[(s, s) for s in ICO_SIZES],
        append_images=ico_frames,
    )

    # 2. Web / PWA (frameless transparent, zero background plate)
    save_png(master.resize((64, 64), Image.Resampling.LANCZOS), "src/renderer/public/icons/favicon-64.png")
    save_png(master.resize((192, 192), Image.Resampling.LANCZOS), "src/renderer/public/icons/icon-192.png")
    save_png(master.resize((512, 512), Image.Resampling.LANCZOS), "src/renderer/public/icons/icon-512.png")
    save_png(master.resize((180, 180), Image.Resampling.LANCZOS), "src/renderer/public/icons/apple-touch-icon.png")
    save_png(fit_transparent(master, 512, 0.80), "src/renderer/public/icons/icon-maskable-512.png")

    # 3. Android (frameless transparent everywhere)
    save_png(master.resize((512, 512), Image.Resampling.LANCZOS), "android/app/src/main/res/drawable-nodpi/quadrant_logo.png")
    for density, size in MIPMAP_LAUNCHER.items():
        save_png(master.resize((size, size), Image.Resampling.LANCZOS), f"android/app/src/main/res/mipmap-{density}/ic_launcher.png")
        save_png(fit_transparent(master, size, 0.82), f"android/app/src/main/res/mipmap-{density}/ic_launcher_round.png")
    for density, size in MIPMAP_FOREGROUND.items():
        save_png(fit_transparent(master, size, 0.66), f"android/app/src/main/res/mipmap-{density}/ic_launcher_foreground.png")

    # 4. Classic frameless icons for runtime switching
    classic = render_classic_master(MASTER_SIZE)
    save_png(classic.resize((64, 64), Image.Resampling.LANCZOS), "src/renderer/public/icons/favicon-classic-64.png")
    save_png(classic.resize((512, 512), Image.Resampling.LANCZOS), "src/renderer/public/icons/icon-classic-512.png")

    print("Successfully rendered exact concentric-arc modern + classic frameless icons")


if __name__ == "__main__":
    main()
