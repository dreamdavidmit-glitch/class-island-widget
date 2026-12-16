"""Generate the Class Island app and tray icons (Apple-style blue squircle)."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
S = 1024  # supersampled working size


def gradient_square():
    yy, xx = np.mgrid[0:S, 0:S]
    u = (xx + yy) / (2 * (S - 1))  # diagonal top-left -> bottom-right
    v = yy / (S - 1)
    top = np.array([111, 196, 255], dtype=np.float32)      # #6FC4FF
    mid = np.array([24, 136, 255], dtype=np.float32)       # #1888FF
    bottom = np.array([0, 87, 219], dtype=np.float32)      # #0057DB
    t = np.clip(u * 0.72 + v * 0.28, 0, 1)
    low = top[None, None, :] + (mid - top)[None, None, :] * np.clip(t / 0.55, 0, 1)[..., None]
    high = mid[None, None, :] + (bottom - mid)[None, None, :] * np.clip((t - 0.55) / 0.45, 0, 1)[..., None]
    rgb = np.where((t < 0.55)[..., None], low, high)
    # Soft specular highlight from the top-left.
    highlight = np.exp(-(((xx - S * 0.24) ** 2 + (yy - S * 0.12) ** 2) / (2 * (S * 0.34) ** 2)))
    rgb = rgb + highlight[..., None] * 46
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def rounded_mask(size, box, radius):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    return mask


def build_icon():
    margin = int(S * 0.043)
    inner = S - 2 * margin
    radius = int(inner * 0.232)
    box = (margin, margin, S - margin, S - margin)

    base = gradient_square()
    icon = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    icon.paste(base, (0, 0), rounded_mask(S, box, radius))

    # Inner glass rim + bottom shade for depth.
    shade = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    sd.rounded_rectangle(box, radius=radius, outline=(0, 40, 120, 70), width=int(S * 0.012))
    shade = shade.filter(ImageFilter.GaussianBlur(S * 0.012))
    icon = Image.alpha_composite(icon, shade)

    rim = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    inset = int(S * 0.020)
    rd.rounded_rectangle(
        (margin + inset, margin + inset, S - margin - inset, S - margin - inset),
        radius=max(1, radius - inset),
        outline=(255, 255, 255, 90),
        width=int(S * 0.009),
    )
    icon = Image.alpha_composite(icon, rim)

    # Three white bars — the Class Island mark.
    bar_w = int(S * 0.104)
    gap = int(S * 0.075)
    total_w = bar_w * 3 + gap * 2
    left = (S - total_w) // 2
    baseline = int(S * 0.700)
    heights = [int(S * 0.270), int(S * 0.440), int(S * 0.340)]
    bar_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bar_layer)

    # Soft blue-black shadow under the bars.
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    shd = ImageDraw.Draw(shadow)
    for i, h in enumerate(heights):
        x = left + i * (bar_w + gap)
        shd.rounded_rectangle(
            (x - 4, baseline - h + int(S * 0.012), x + bar_w + 4, baseline + int(S * 0.018)),
            radius=bar_w // 2,
            fill=(0, 42, 120, 90),
        )
    shadow = shadow.filter(ImageFilter.GaussianBlur(S * 0.014))
    icon = Image.alpha_composite(icon, shadow)

    for i, h in enumerate(heights):
        x = left + i * (bar_w + gap)
        bd.rounded_rectangle((x, baseline - h, x + bar_w, baseline), radius=bar_w // 2, fill=(255, 255, 255, 255))
    # Subtle top-to-bottom gloss on the bars.
    gloss = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gloss)
    for i, h in enumerate(heights):
        x = left + i * (bar_w + gap)
        gd.rounded_rectangle(
            (x, baseline - h, x + bar_w, baseline - int(h * 0.48)),
            radius=bar_w // 2,
            fill=(255, 255, 255, 60),
        )
    bar_layer = Image.alpha_composite(bar_layer, gloss)
    icon = Image.alpha_composite(icon, bar_layer)

    # Final mask to keep the silhouette crisp.
    final = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    final.paste(icon, (0, 0), rounded_mask(S, box, radius))
    return final


def save(icon, size, path):
    image = icon.resize((size, size), Image.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)


if __name__ == "__main__":
    icon = build_icon()
    save(icon, 512, ROOT / "assets" / "app-icon.png")
    save(icon, 64, ROOT / "assets" / "tray-icon.png")
    print("generated assets/app-icon.png (512) and assets/tray-icon.png (64)")
