"""Draw the Class Island lighthouse on a 512-unit grid (requires Pillow and NumPy)."""
from pathlib import Path

from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SCALE = 2
SIZE = 512 * SCALE
DIMS = (SIZE, SIZE)
GRID = (np.arange(SIZE, dtype=np.float32) + 0.5) / SCALE
X = GRID[None, :]
Y = GRID[:, None]


def ramp(t, *colors):
    t = np.broadcast_to(np.clip(t, 0, 1), DIMS)
    stops = np.asarray([ImageColor.getrgb("#" + color) for color in colors], dtype=np.float32)
    pos = np.linspace(0, 1, len(stops))
    planes = [np.interp(t, pos, channel).round().astype("uint8") for channel in stops.T]
    return Image.fromarray(np.stack(planes, axis=2))


def alpha(value):
    return Image.fromarray(np.uint8(np.clip(np.broadcast_to(value, DIMS), 0, 255)))


def polygon(*points):
    result = Image.new("L", DIMS)
    ImageDraw.Draw(result).polygon([(round(a * SCALE), round(b * SCALE)) for a, b in points], fill=255)
    return result


def rect(left, top, right, bottom, radius=0):
    result = Image.new("L", DIMS)
    box = [round(n * SCALE) for n in (left, top, right, bottom)]
    ImageDraw.Draw(result).rounded_rectangle(box, radius=round(radius * SCALE), fill=255)
    return result


def curve(a, b, c, d):
    t = np.linspace(0, 1, 100)[:, None]
    s = 1 - t
    return (s**3 * a + 3 * s * s * t * b + 3 * s * t * t * c + t**3 * d).tolist()


def blend(scene, color, mask):
    fill = "#" + color if isinstance(color, str) else color
    scene.paste(fill, (0, 0, SIZE, SIZE), mask)


def shadow(scene, mask, color, opacity, blur, dy):
    stamp = Image.new("L", DIMS)
    stamp.paste(mask, (0, round(dy * SCALE)))
    blend(scene, color, stamp.filter(ImageFilter.GaussianBlur(blur * SCALE)).point(lambda v: round(v * opacity)))


def light_edge(scene, mask, color, opacity, dy, blur):
    shifted = Image.new("L", DIMS)
    shifted.paste(mask, (0, round(dy * SCALE)))
    edge = ImageChops.subtract(mask, shifted.filter(ImageFilter.GaussianBlur(blur * SCALE)))
    blend(scene, color, edge.point(lambda v: int(v * opacity)))


def build_icon(small=False):
    # Clear afternoon sky with a soft reflected glow behind the lantern.
    sky = ("0E47D7", "0086F5", "6CE2F3")
    scene = ramp((Y + (256 - X) * 0.12) / 360, *sky)
    glow = np.exp(-((X - 187)**2 / 30200 + (Y - 169)**2 / 28800))
    blend(scene, "BDEBFF", alpha(37 * glow))
    span = np.abs(X - 256)
    fade = (1 - np.clip(span / 260, 0, 1))**1.4
    inside = np.clip(1 - (np.abs(Y - 148) / (0.19 * span + 11))**9, 0, 1)
    blend(scene, "FFF0B1", alpha(inside * fade * 255))
    blend(scene, "FFF1B6", alpha(144 * np.exp(-((X - 256)**2 / 5900 + (Y - 148)**2 / 1620))))

    shore = polygon((0, 512), *curve((0, 332), (139, 261), (222, 409), (512, 297)), (512, 512))
    blend(scene, ramp((Y - 309) / 100, "2ACDD4", "0985D1"), shore)
    if not small:
        light_edge(scene, shore, "B4F6FF", 0.75, 1.5, 1.1)

    # The tiny tray mark is optically redrawn for 16-pixel presentation:
    # wider tower, stronger colour breaks and roof, no hairline highlights.
    width = 52 if small else 44
    foot = 98 if small else 82
    tower = polygon((256 - width, 174), (256 + width, 174), (256 + foot, 387), (256 - foot, 387))
    tip = 60 if small else 71
    eave = 161 if small else 181
    roof = polygon(
        *curve((eave, 118), (eave + 1, 106), (239, tip + 1), (251, tip)),
        *curve((251, tip), (254, tip - 1), (258, tip - 1), (261, tip)),
        *curve((261, tip), (273, tip + 1), (511 - eave, 106), (512 - eave, 118)),
        *curve((512 - eave, 118), (512 - eave, 128), (508 - eave, 129), (502 - eave, 129)),
        *curve((eave + 10, 129), (eave + 4, 129), (eave, 128), (eave, 118)),
    )
    lip = 151 if small else 173
    deck = rect(lip, 160 if small else 165, 512 - lip, 191, 13)
    frame = 186 if small else 201
    housing = rect(frame, 117, 512 - frame, 183, 9)
    if not small:
        silhouette = Image.new("L", DIMS)
        for m in (tower, roof, deck, housing):
            silhouette.paste(255, (0, 0, SIZE, SIZE), m)
        shadow(scene, silhouette, "00336A", 0.25, 10, 10)
    relative = (X - 256) / np.maximum(width + (Y - 174) * (foot - width) / 213, 1)
    pos = relative * 0.5 + 0.5
    blend(scene, ramp(pos, "DBF0FF", "FFFFFF", "FFFFFF", "F4FBFF", "D7EBFF", "A6C9F3"), tower)
    wave = 6 * (1 - relative**2) - (X - 256) * 0.29
    stripe = alpha((Y >= 226 + wave) * (Y <= (273 if small else 272) + wave) * np.asarray(tower))
    blend(scene, ramp(pos, "FB3B2E", "FF684D", "FF4C37", "F92636", "C61538"), stripe)
    door = rect(227 if small else 235, 304, 285 if small else 277, 395, 28)
    blend(scene, ramp((Y - 304) / 58, "0F3061", "186DB0"), door)
    if not small:
        light_edge(scene, door, "09244D", 0.7, 6, 4)
        light_edge(scene, tower, "FFFFFF", 0.4, 2, 1)
        light_edge(scene, stripe, "FFCCB3", 0.65, 2, 2)

    # Warm beacon between two midnight blue uprights.
    blend(scene, "13376D", housing)
    inset = 28 if small else 15
    glass = rect(frame + inset, 121, 512 - frame - inset, 172, 3)
    blend(scene, ramp((Y - 125) / 44, "FFBC42", "FFF9B5", "FFD566"), glass)
    if not small:
        pane = rect(233, 125, 279, 175, 3)
        blend(scene, ramp((Y - 126) / 32, "FFF5B9", "FFFFF9", "FFFCDA"), pane)
        shadow(scene, deck, "12366C", 0.33, 4, 6)
    blend(scene, ramp((X - lip) / (512 - 2 * lip), "123A74", "245498", "10386B", "092554"), deck)
    if not small:
        light_edge(scene, deck, "91CAFF", 0.48, 2, 1.6)
        light_edge(scene, deck, "001443", 0.54, -4, 3)
        shadow(scene, roof, "B02218", 0.28, 4, 6)
    blend(scene, ramp((X - eave) / (512 - 2 * eave), "FB3B32", "FF7451", "FF4D3C", "EF2736", "C6233B"), roof)
    if not small:
        light_edge(scene, roof, "FFDBB2", 0.75, 4, 4)
        light_edge(scene, roof, "AB0A2B", 0.45, -6, 4)

    # Overlapping wave crests with a narrow, reflected sky edge.
    front = polygon((0, 512), *curve((0, 332), (211, 448), (289, 279), (512, 374)), (512, 512))
    if not small:
        shadow(scene, front, "004C86", 0.28, 8, -4)
    blend(scene, ramp((Y - 333) / 106, "8DFFF4", "32E3DC", "04AEC4"), front)
    if not small:
        light_edge(scene, front, "EBFFFF", 0.82, 5, 2)
    nearer = polygon((0, 512), *curve((0, 411), (201, 309), (292, 464), (512, 358)), (512, 512))
    if not small:
        shadow(scene, nearer, "006F95", 0.30, 6, -2)
    blend(scene, ramp(((Y - 380) + 0.056 * (X - 256)) / 116, "07BEDE", "0399D9", "0368D3"), nearer)
    if not small:
        light_edge(scene, nearer, "87FFFF", 0.69, 2, 2)

    # Continuous corners and restrained rim lighting.
    margin = 6 if small else 20
    distance = (np.abs((X - 256) / (256 - margin))**4.6 + np.abs((Y - 256) / (256 - margin))**4.6)**(1 / 4.6)
    shape = alpha((distance <= 1) * 255)
    if not small:
        blend(scene, "FFFFFF", alpha(np.exp(-((distance - 0.986) / 0.019)**2) * np.clip((458 - Y) / 512, 0, 1) * 71))
        blend(scene, "0E398A", alpha(np.exp(-((distance - 0.99) / 0.022)**2) * np.clip((Y - 184) / 278, 0, 1) * 87))
        light_edge(scene, shape, "FFFFFF", 0.62, 2, 1.5)
        light_edge(scene, shape, "103E85", 0.53, -2, 1.5)
    scene.putalpha(shape)
    return scene


def save(icon, size, target):
    image = icon.resize((size, size), Image.Resampling.LANCZOS)
    target.parent.mkdir(exist_ok=True, parents=True)
    temporary = target.with_suffix(".png.tmp")
    image.save(temporary, format="PNG", optimize=True)
    temporary.replace(target)
    print(f"Generated {target.name}: {size}x{size} RGBA")


if __name__ == "__main__":
    save(build_icon(), 512, ROOT / "assets" / "app-icon.png")
    save(build_icon(small=True), 128, ROOT / "assets" / "tray-icon.png")
