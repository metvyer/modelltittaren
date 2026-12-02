"""Modelltittaren - gemensamt för klustringen (2/12, Jakob "Kör"): klusterrutnätet och sparade medlemsfält.

Klusterrutnätet = kartans rutor (MEPS-Lambert) x 100..836, y 100..948, var 16:e ruta (40 km) = 47 x 54 punkter, ungefär
Skandinavien med Nordsjön, Östersjön och Norska havet (ligger inne i både MEPS-, Bris- och ECMWF-utsnitten).
Varje hämtning (bris.py, dyn_ens.py) sparar alla medlemmars marktryck (och nederbörd om den hämtas) på det här
rutnätet i R2: <ens>/<DTG>/medl_p.npz resp. medl_n.npz (i = tidsindex, v = uint16 [tider, medlemmar, punkter];
tryck i 0,1 hPa, nederbörd 6 h i 0,1 mm). kluster.py läser dem.
"""
import io, os, subprocess
import numpy as np

KL = dict(x0=100, y0=100, s=16, nx=47, ny=54)
# 2/12: vind (Jakob "Kör"): gränser för andel medlemmar (m/s) och lagring av medlemmarnas u/v (öst/nord) och byvind
VGR = [10, 15, 20, 25]          # medelvind
BGR = [15, 20, 25, 30]          # byvind (bara IFS)
VOFF = 100.0                    # u/v lagras som (u + 100) / 0,1
# 2/12: 500 hPa-rutnätet (bara AIFS/IFS) - större, ungefär 15°V-40°O, 50-75°N, var 24:e kartruta (60 km) = 66 x 51 punkter.
K5 = dict(x0=-420, y0=-60, s=24, nx=66, ny=51)
E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"
FX, FY = np.meshgrid(KL["x0"] + KL["s"] * np.arange(KL["nx"]), KL["y0"] + KL["s"] * np.arange(KL["ny"]))
FX, FY = FX.ravel().astype(float), FY.ravel().astype(float)


def punkter(G):
    gx, gy = np.meshgrid(G["x0"] + G["s"] * np.arange(G["nx"]), G["y0"] + G["s"] * np.arange(G["ny"]))
    return gx.ravel().astype(float), gy.ravel().astype(float)


def sampla(a, gx0, gy0, gs, mal=None):
    """a = (medlemmar, ny, nx) på ett kartrutnät med hörn (gx0, gy0) och steg gs -> (medlemmar, punkter), bilinjärt.
    mal = annat målrutnät (t.ex. K5) i stället för KL."""
    PX, PY = punkter(mal) if mal else (FX, FY)
    fx = (PX - gx0) / gs; fy = (PY - gy0) / gs
    ny, nx = a.shape[-2:]
    i0 = np.clip(np.floor(fy).astype(int), 0, ny - 2); j0 = np.clip(np.floor(fx).astype(int), 0, nx - 2)
    ty = np.clip(fy - i0, 0, 1); tx = np.clip(fx - j0, 0, 1)
    return (a[..., i0, j0] * (1 - ty) * (1 - tx) + a[..., i0 + 1, j0] * ty * (1 - tx) + a[..., i0, j0 + 1] * (1 - ty) * tx + a[..., i0 + 1, j0 + 1] * ty * tx)


def aws(*a, ok_fel=True):
    return subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)


class Medlemmar:
    """Samlar medlemsfält per tid och sparar/sammanfogar med det som redan finns i R2."""
    def __init__(self, ens, dtg, typ, steg, off=0.0):
        # off: förskjutning så att negativa värden (vindkomposanter) ryms i uint16: lagras round((a + off) / steg)
        self.nyckel = f"s3://modelltittaren-data/{ens}/{dtg}/medl_{typ}.npz"; self.steg = steg; self.off = off; self.d = {}
        self.fil = f"ut/medl_{ens}_{typ}.npz"
        if aws("cp", self.nyckel, self.fil).returncode == 0:
            try:
                z = np.load(self.fil)
                for k, i in enumerate(z["i"]): self.d[int(i)] = z["v"][k]
                print(f"  medlemsfält {typ}: {len(self.d)} tider fanns redan", flush=True)
            except Exception as e: print("  kunde inte läsa gamla medlemsfält:", e)

    def lagg(self, i, a):   # a = (medlemmar, punkter) i hPa resp. mm
        self.d[int(i)] = np.where(np.isfinite(a), np.clip(np.round((a + self.off) / self.steg), 0, 65534), 65535).astype(np.uint16)

    def spara(self):
        if not self.d: return
        ii = sorted(self.d); m = max(v.shape[0] for v in self.d.values())
        v = np.stack([self.d[i] if self.d[i].shape[0] == m else np.pad(self.d[i], ((0, m - self.d[i].shape[0]), (0, 0)), constant_values=65535) for i in ii])
        buf = io.BytesIO(); np.savez_compressed(buf, i=np.array(ii, dtype=np.int16), v=v)
        with open(self.fil, "wb") as f: f.write(buf.getvalue())
        r = aws("cp", self.fil, self.nyckel, "--content-type", "application/octet-stream")
        print(f"  medlemsfält sparade: {len(ii)} tider, {v.shape[1]} medlemmar, {len(buf.getvalue()) // 1024} kB" + (" FEL " + r.stderr[:200] if r.returncode else ""), flush=True)
