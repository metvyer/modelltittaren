# Prov utan nät (1/12): terrängfilerna (terrang/) har rätt storlek, rimliga värden och rätt orientering (rad 0 = söder).
import gzip, os, sys
import numpy as np
D = os.path.join(os.path.dirname(__file__), "..", "terrang")
h = np.frombuffer(gzip.open(os.path.join(D, "hojd.i16.gz")).read(), "<i2"); l = np.frombuffer(gzip.open(os.path.join(D, "land.u8.gz")).read(), np.uint8)
fel = 0
def ok(n, v, info=""):
    global fel; print(("ok  " if v else "FEL ") + n + ("" if v else " " + str(info))); fel += 0 if v else 1
ok("storlek 949 x 1069", h.size == l.size == 949 * 1069, (h.size, l.size))
h = h.reshape(1069, 949); l = l.reshape(1069, 949)
ok("höjd -100..2500 m", h.min() > -100 and h.max() < 2500, (h.min(), h.max()))
ok("land 0..100 %", l.max() <= 100, l.max())
# rad 0 = söder (thredds y): kända punkter via samma projektion som förhämtningen
sys.path.insert(0, os.path.dirname(__file__)); from forhamta import ruta
for namn, la, lo, lag, hog in [("Kebnekaise", 67.90, 18.57, 1000, 2200), ("Uppsala", 59.90, 17.59, 0, 100), ("Galdhøpiggen", 61.64, 8.31, 1500, 2500)]:
    iy, ix = ruta(la, lo); ok(f"{namn} {h[iy, ix]} m (väntat {lag}-{hog})", lag <= h[iy, ix] <= hog)
iy, ix = ruta(58.0, 19.5); ok("Gotska sjön = hav", l[iy, ix] < 50, l[iy, ix])
print("Alla prov ok" if not fel else f"{fel} prov FEL"); sys.exit(1 if fel else 0)
