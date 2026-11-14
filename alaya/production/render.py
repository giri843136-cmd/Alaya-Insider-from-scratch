import urllib.request, os
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw, ImageFont
import numpy as np

W, H = 1920, 740
UA = {'User-Agent': 'Mozilla/5.0'}

def fetch(url, dst):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        open(dst, 'wb').write(r.read())

def grade(im):
    a = np.asarray(im.convert('RGB'), dtype=float) / 255.
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    r = np.clip(r * 1.04 + 0.008, 0, 1); b = np.clip(b * 0.96 - 0.004, 0, 1)
    l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    sh = np.clip(1 - l / 0.92, 0, 1)
    s = np.clip(l * (0.88 + 0.12 * np.clip(l, 0, 1)) + 0.02 * sh * (1 - l), 0, 1)
    f = np.clip(s - l, -0.04, 0.04)
    a[..., 0] = np.clip(r + f * 0.85, 0, 1); a[..., 1] = np.clip(g + f * 0.85, 0, 1); a[..., 2] = np.clip(b + f * 0.85, 0, 1)
    return Image.fromarray((a * 255).astype('uint8'))

def crop(im, fy=0.5):
    w, h = im.size; r = W / H
    if w / h > r:
        nw = round(h * r); o = (w - nw) // 2; return im.crop((o, 0, o + nw, h))
    nh = round(w / r); oy = round((h - nh) * fy); return im.crop((0, oy, w, oy + nh))

def overlay(im, name, sub):
    im = im.convert('RGB'); Ww, Hh = im.size
    g = np.asarray(im.convert('L').resize((64, 25)), dtype=float)
    gy, gx = np.gradient(g); e = (gx ** 2 + gy ** 2)
    side = 'left' if e[:, :32].sum() < e[:, 32:].sum() else 'right'
    vert = 'top' if e[:12].sum() < e[13:].sum() else 'bottom'
    f1 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 66)
    f2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 30)
    d = ImageDraw.Draw(im)
    bb = d.textbbox((0, 0), name, font=f1); tw = bb[2] - bb[0]; th = bb[3] - bb[1]
    bs = d.textbbox((0, 0), sub, font=f2); swd = bs[2] - bs[0]
    mx = max(tw, swd); pad = 20
    tx = 64 if side == 'left' else Ww - 64 - mx
    bh = th + 28 + (bs[3] - bs[1] if sub else 0)
    ty = 48 if vert == 'top' else Hh - 48 - bh - pad * 3
    lay = Image.new('RGBA', (mx + pad * 3, bh + pad * 2), (0, 0, 0, 0))
    dd = ImageDraw.Draw(lay)
    for yy in range(bh + pad * 2):
        a = int(150 * (0.35 + 0.65 * max(0, 1 - abs(yy - (bh + pad * 2) / 2) / ((bh + pad * 2) / 2))))
        dd.rectangle((0, yy, mx + pad * 3, yy + 1), fill=(8, 10, 14, a))
    im.paste(Image.alpha_composite(im.crop((tx - pad, ty - pad, tx - pad + lay.width, ty - pad + lay.height)).convert('RGBA'), lay).convert('RGB'), (tx - pad, ty - pad))
    d = ImageDraw.Draw(im)
    d.text((tx, ty), name, font=f1, fill=(255, 255, 255))
    nb = d.textbbox((tx, ty), name, font=f1)
    if sub: d.text((tx + 2, nb[3] + 10), sub, font=f2, fill=(234, 236, 240))
    cy = nb[3] + 44 + (28 if sub else 0); cx = tx + 30
    d.ellipse((cx - 25, cy - 25, cx + 25, cy + 25), outline=(255, 255, 255), width=2)
    d.line((cx - 7, cy, cx + 7, cy), fill=(255, 255, 255), width=2)
    d.line((cx + 2, cy - 5, cx + 7, cy), fill=(255, 255, 255), width=2); d.line((cx + 2, cy + 5, cx + 7, cy), fill=(255, 255, 255), width=2)
    return im

def render_one(slug, title, sub, pids, outjpg, outwebp):
    last = None; ok = False
    for pid in pids:
        for wpx in ('1920', '1600', '1280'):
            try:
                fetch(f'https://images.pexels.com/photos/{pid}/pexels-photo-{pid}.jpeg?cs=srgb&w={wpx}', '/tmp/tmpsrc.jpg')
                ok = True; break
            except Exception as e:
                last = e
        if ok: break
    if not ok:
        print('FAIL', slug, last); return None
    try:
        im = Image.open('/tmp/tmpsrc.jpg').convert('RGB')
        if im.width < 900:
            os.remove('/tmp/tmpsrc.jpg'); print('SMALL', slug); return None
        im = crop(im).resize((W, H), Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(2, 85, 3)); im = grade(im)
        im = ImageEnhance.Color(im).enhance(1.05); im = ImageEnhance.Contrast(im).enhance(1.03)
        im.save(outjpg, quality=92)
        overlay(im.copy(), title, sub).save(outwebp, quality=92, method=6)
        os.remove('/tmp/tmpsrc.jpg')
        print('OK', slug, pid, os.path.getsize(outwebp) // 1024, 'KB')
        return pid
    except Exception as e:
        print('ERR', slug, e); return None
