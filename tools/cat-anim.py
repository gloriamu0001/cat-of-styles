"""Turns one green-screen Jimeng clip of the cat into a sprite strip for one state.

    python3 tools/cat-anim.py <clip.mp4> <state> (--height 380 | --like walk | --scale 1.2) [--start 0.5] [--end 3.5] [--loop | --frames 16] [--pin] [--fps 12]

Writes assets/images/character/crumpet-anim/<state>.png (a grid of frames, up to 8 a row, each w by h, the ground at
the bottom edge) and updates anim.json beside it. The crop is the union of the cat over all frames, so a fixed or tracking camera
keeps the cat steady. --loop cuts the clip where it best matches its first frame, for walk, crawl, sit and sleep.
"""
import argparse, json, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
from PIL import Image
import warnings
with warnings.catch_warnings():
    warnings.simplefilter('ignore')  # scipy 1.6 warns about the newer numpy here; label and dilation still work
    from scipy import ndimage

OUT = Path(__file__).resolve().parent.parent / 'assets/images/character/crumpet-anim'


def frames(clip: str, fps: int, start: float, end) -> list:
    with tempfile.TemporaryDirectory() as d:
        cmd = ['ffmpeg', '-v', 'error', '-ss', str(start)] + (['-to', str(end)] if end else []) + \
              ['-i', clip, '-vf', f'fps={fps}', f'{d}/%04d.png']
        subprocess.run(cmd, check=True)
        return [np.asarray(Image.open(p).convert('RGB')).astype(np.int16) for p in sorted(Path(d).glob('*.png'))]


def key(rgb: np.ndarray) -> np.ndarray:
    """RGBA with the green screen clear and a soft edge; green spill on the edge pulled back to the fur colour."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # Jimeng's "green screen" is a muted, textured green: key on the distance to the clip's own border colour.
    border = np.concatenate([rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3), rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3)])
    dist = np.sqrt(((rgb - np.median(border, axis=0)) ** 2).sum(axis=2))
    alpha = np.clip((dist - 30) * 255 / 40, 0, 255).astype(np.int16)  # under 30: clear; over 70: solid
    alpha[(g > r + 4) & (g > b)] = 0  # green-tinted: screen or its cast shadow; the cat's fur is never greener than red
    h, w = alpha.shape
    alpha[: h // 12, : w // 10] = 0  # the "AI生成" watermark, top left
    out = np.dstack([r, np.minimum(g, np.maximum(r, b) + 10), b, alpha]).clip(0, 255).astype(np.uint8)
    # Clear specks: a pixel is kept only if most of its 5x5 neighbourhood is cat.
    solid = alpha > 128
    pad = np.pad(solid, 2)
    near = sum(pad[dy:dy + solid.shape[0], dx:dx + solid.shape[1]] for dy in range(5) for dx in range(5))
    out[..., 3][near < 10] = 0
    # Keep the cat only: the largest solid shape, plus its soft edge. Texture edges on the screen form small far shapes.
    shapes, n = ndimage.label(out[..., 3] > 128)
    if n:
        cat = shapes == np.argmax(np.bincount(shapes.ravel())[1:]) + 1
        out[..., 3][~ndimage.binary_dilation(cat, iterations=3)] = 0
        # Small holes inside the cat are its green eyes, not the screen: give them back, unkeyed and without despill.
        holes, m = ndimage.label(ndimage.binary_fill_holes(cat) & ~cat)
        small = np.isin(holes, [i + 1 for i, c in enumerate(np.bincount(holes.ravel())[1:]) if c < 0.002 * h * w])
        # Only in the cat's top half (the head): lower down a small hole is the screen seen between crossing legs.
        ys = np.nonzero(cat.any(axis=1))[0]
        small[(ys.min() + ys.max()) // 2:] = False
        out[small] = np.dstack([r, g, b, np.full_like(r, 255)])[small].clip(0, 255).astype(np.uint8)
    return out


def loop_end(imgs) -> int:
    """The frame count of the first full cycle: the first later frame (from the 6th) nearly as like the first as the best one."""
    a = imgs[0][..., 3].astype(np.int32)
    d = [np.abs(i[..., 3].astype(np.int32) - a).mean() for i in imgs]
    if len(d) <= 6: return len(d)
    best = min(d[6:])
    return next(i for i in range(6, len(d)) if d[i] <= max(2 * best, best + 1))


def pin(imgs):
    """Each frame's cat moved so its bounding box sits bottom-centre in a frame that fits the largest one."""
    boxes = []
    imgs = [i for i in imgs if (i[..., 3] > 128).any()]  # a frame with no cat has nothing to pin
    for i in imgs:
        ys, xs = np.nonzero(i[..., 3] > 128)
        boxes.append((xs.min(), xs.max() + 1, ys.min(), ys.max() + 1))
    w = max(b[1] - b[0] for b in boxes); h = max(b[3] - b[2] for b in boxes)
    out = []
    for i, (x0, x1, y0, y1) in zip(imgs, boxes):
        f = np.zeros((h + 2, w + 2, 4), np.uint8)
        left = 1 + (w - (x1 - x0)) // 2
        f[h + 1 - (y1 - y0):h + 1, left:left + x1 - x0] = i[y0:y1, x0:x1]
        out.append(f)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('clip'); ap.add_argument('state')
    size = ap.add_mutually_exclusive_group(required=True)
    size.add_argument('--height', type=int, help='pixel height of the cropped cat in the sheet')
    size.add_argument('--like', help='a state already in anim.json: scale so the cat covers as many pixels as there')
    size.add_argument('--scale', type=float, help='sheet pixels per clip pixel: the walk\'s scale keeps every state the same size')
    ap.add_argument('--start', type=float, default=0.0); ap.add_argument('--end', type=float)
    ap.add_argument('--fps', type=int, default=12); ap.add_argument('--loop', action='store_true')
    ap.add_argument('--frames', type=int, help='keep the first N frames: one walk cycle found by hand, a looping clip')
    ap.add_argument('--pin', action='store_true', help='stand every frame on one spot (bottom centre): for a jump, whose rise and travel the game draws itself')
    a = ap.parse_args()

    imgs = [key(f) for f in frames(a.clip, a.fps, a.start, a.end)]
    if not imgs: sys.exit('no frames')
    if a.loop: imgs = imgs[:loop_end(imgs)]
    if a.frames: imgs = imgs[:a.frames]
    if a.pin: imgs = pin(imgs)
    ys, xs = np.nonzero(np.any(np.stack([i[..., 3] > 0 for i in imgs]), axis=0))
    if not len(xs): sys.exit('no cat found: is the background green?')
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    edge = imgs[0].shape[1] - 1, imgs[0].shape[0] - 1
    if x0 == 0 or y0 == 0 or x1 > edge[0] or y1 > edge[1]: print('warning: the cat touches the clip edge', file=sys.stderr)
    meta_file = OUT / 'anim.json'
    meta = json.loads(meta_file.read_text()) if meta_file.exists() else {'faces': 1, 'states': {}}
    area = float(np.mean([(i[..., 3] > 128).sum() for i in imgs]))  # the cat's mean silhouette, in clip pixels
    # Jimeng frames each clip differently; the silhouette area changes little with pose, so it sets a common size.
    s = a.scale or (np.sqrt(meta['states'][a.like]['area'] / area) if a.like else a.height / (y1 - y0))
    w, h = round((x1 - x0) * s), round((y1 - y0) * s)
    cols = max(1, min(len(imgs), 4096 // w))  # a grid, not one long strip: some GPUs refuse textures over 4096 pixels
    strip = Image.new('RGBA', (w * cols, h * -(-len(imgs) // cols)))
    for n, i in enumerate(imgs):
        strip.paste(Image.fromarray(i[y0:y1, x0:x1]).resize((w, h), Image.LANCZOS), (n % cols * w, n // cols * h))
    OUT.mkdir(parents=True, exist_ok=True)
    strip.save(OUT / f'{a.state}.png', optimize=True)
    meta['states'][a.state] = {'file': f'images/character/crumpet-anim/{a.state}.png', 'frames': len(imgs),
                               'w': w, 'h': h, 'fps': a.fps, 'loop': a.loop or bool(a.frames), 'area': round(area * s * s)}
    meta_file.write_text(json.dumps(meta, indent=2) + '\n')
    print(f'{a.state}: {len(imgs)} frames of {w}x{h}, scale {s:.4f}')


if __name__ == '__main__':
    main()
