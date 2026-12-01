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
# rad 0 = söder: norra delen (Fjällen) ska vara högre än södra (Danmark/Östersjön)
ok("orientering: norr högre än söder", h[800:1000].mean() > h[0:200].mean() + 50, (h[800:1000].mean(), h[0:200].mean()))
print("Alla prov ok" if not fel else f"{fel} prov FEL"); sys.exit(1 if fel else 0)
