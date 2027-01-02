from pathlib import Path
from PIL import Image

PROJECT_ROOT = Path(__file__).resolve().parents[1]
ICON_ROOT = PROJECT_ROOT / "src" / "Assets" / "android-icons"
ANDROID_RES = PROJECT_ROOT / "android" / "app" / "src" / "main" / "res"
SOURCE = ICON_ROOT / "drawable" / "somalux_logo_source.png"
BACKGROUND = (11, 18, 22, 255)
MASTER_SIZE = 1024

DENSITIES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

source = Image.open(SOURCE).convert("RGBA")
bounds = source.getbbox()
if bounds:
    source = source.crop(bounds)

# Use the transparent character artwork directly, without a badge or container.
master = Image.new("RGBA", (MASTER_SIZE, MASTER_SIZE), (0, 0, 0, 0))
target = round(MASTER_SIZE * 0.60)
scale = min(target / source.width, target / source.height)
artwork_size = (max(1, round(source.width * scale)), max(1, round(source.height * scale)))
artwork = source.resize(artwork_size, Image.Resampling.LANCZOS)
master.alpha_composite(artwork, ((MASTER_SIZE - artwork.width) // 2, (MASTER_SIZE - artwork.height) // 2))

(ICON_ROOT / "drawable").mkdir(parents=True, exist_ok=True)
(ANDROID_RES / "drawable").mkdir(parents=True, exist_ok=True)
master.save(ICON_ROOT / "drawable" / "somalux_logo_master.png", "PNG")
master.save(ANDROID_RES / "drawable" / "somalux_logo_master.png", "PNG")

def render(size):
    image = Image.new("RGBA", (size, size), BACKGROUND)
    artwork = master.resize((size, size), Image.Resampling.LANCZOS)
    image.alpha_composite(artwork)
    return image


for density, size in DENSITIES.items():
    icon = render(size)
    source_dir = ICON_ROOT / density
    android_dir = ANDROID_RES / density
    source_dir.mkdir(parents=True, exist_ok=True)
    android_dir.mkdir(parents=True, exist_ok=True)
    icon.save(source_dir / "ic_launcher.png", "PNG")
    icon.save(source_dir / "ic_launcher_round.png", "PNG")
    icon.save(android_dir / "ic_launcher.png", "PNG")
    icon.save(android_dir / "ic_launcher_round.png", "PNG")

render(512).save(PROJECT_ROOT / "somalux-play-store-icon-512.png", "PNG")
print("Created a fresh Somalux icon master and all Android legacy PNG sizes.")
