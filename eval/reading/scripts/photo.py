"""Turn a clean bill image into a phone-like photo: perspective tilt, uneven light, blur, noise, JPEG."""
import sys, random
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw
src, dst, seed = sys.argv[1], sys.argv[2], int(sys.argv[3])
random.seed(seed)
im = Image.open(src).convert("RGB")
w, h = im.size
pad = 120
bg = Image.new("RGB", (w + 2 * pad, h + 2 * pad), (92, 78, 64))
bg.paste(im, (pad, pad))
W, H = bg.size
j = lambda: random.randint(-30, 30)
quad = (j(), j(), j(), H + j(), W + j(), H + j(), W + j(), j())
bg = bg.transform((W, H), Image.QUAD, quad, resample=Image.BICUBIC)
bg = bg.rotate(random.uniform(-2.0, 2.0), resample=Image.BICUBIC, expand=False, fillcolor=(92, 78, 64))
shade = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(shade)
for i in range(W):
    d.line([(i, 0), (i, H)], fill=int(70 * i / W))
dark = Image.new("RGB", (W, H), (0, 0, 0))
bg = Image.composite(dark, bg, shade)
bg = ImageEnhance.Brightness(bg).enhance(0.92)
bg = bg.filter(ImageFilter.GaussianBlur(1.1))
px = bg.load()
for _ in range(W * H // 12):
    x, y = random.randrange(W), random.randrange(H)
    r, g, b = px[x, y]; n = random.randint(-28, 28)
    px[x, y] = (max(0, min(255, r + n)), max(0, min(255, g + n)), max(0, min(255, b + n)))
bg = bg.resize((int(W * 0.7), int(H * 0.7)), Image.LANCZOS)
bg.save(dst, "JPEG", quality=62)
print(dst, bg.size)
