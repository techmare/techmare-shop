# Compares two screenshot runs pixel by pixel. Usage: python3 tests/visual/compare.py before after
import sys, os
from PIL import Image, ImageChops
a, b = (f".visual/{x}" for x in sys.argv[1:3])
os.makedirs(f".visual/diff", exist_ok=True)
same = diff = 0
for f in sorted(set(os.listdir(a)) | set(os.listdir(b))):
    if not (os.path.exists(f"{a}/{f}") and os.path.exists(f"{b}/{f}")):
        print("MISSING", f); diff += 1; continue
    x, y = Image.open(f"{a}/{f}").convert("RGB"), Image.open(f"{b}/{f}").convert("RGB")
    if x.size != y.size:
        print(f"SIZE  {f}: {x.size} -> {y.size}"); diff += 1; continue
    box = ImageChops.difference(x, y).getbbox()
    if box:
        d = ImageChops.difference(x, y).point(lambda v: 255 if v else 0)
        n = sum(1 for v in d.convert("L").tobytes() if v)
        print(f"DIFF  {f}: {n} px in {box}"); diff += 1
        y.crop(box).save(f".visual/diff/{f}")
    else:
        same += 1
print(f"{same} identical, {diff} different")
