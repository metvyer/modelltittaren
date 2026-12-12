# Modelltittaren - YTSALTHALT (12/12 Jakob "Kör"). Copernicus Marine, Östersjöns havsmodell
# (BALTICSEA_ANALYSISFORECAST_PHY_003_006, dygnsmedel, variabel "so", översta nivån 0,5 m, ca 2 km, 53-65,9N 9-30,2E).
# Läggs om till MEPS-rutnätet (varannan punkt = 5 km) och sparas i R2:
#   salt/<ÅÅÅÅMMDD>.bin.gz  en byte per ruta, salthalt / 0,2 (0-254), 255 = saknas (land, utanför produkten).
#                           ORDNING: rad 0 = söder (iy räknas från söder som på sidan) - INTE som sst-filerna (norr först).
#   salt/index.json         dagar, nx, ny, s, steg, källa, logg, status
# Sidan (kombo.js, fartygsnedisningen) tar fryspunkten ur detta; de fasta lådorna (NEDIS_OMR) är reserv där filen saknar
# värde (väster om 9E, norska kusten, insjöar) och om filen inte går att hämta.
# Inloggning: JIn:s PRIVATA Copernicus Marine-konto, GitHub-secrets COPERNICUS_ANVANDARE / COPERNICUS_LOSEN (skrivs aldrig ut).
# Källa/licens: E.U. Copernicus Marine Service Information, https://doi.org/10.48670/moi-00010 (fri användning med källhänvisning).
import datetime as dt
import gzip
import json
import logging
import os
import subprocess
import sys
import time
import traceback

import numpy as np

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B = "s3://modelltittaren-data/"
MS = "https://modelltittaren.metvyer.workers.dev/r2/"
DATASET = "cmems_mod_bal_phy_anfc_P1D-m"
UT = "ut_salt"; RA = "ra_salt"
BEHALL = 3            # dagar som sparas i R2 (sidan använder bara den senaste)
STEG = 0.2            # psu per steg i filen
FYLL_KALLA = 3        # källrutor (ca 2 km) åt varje håll som får fylla en MEPS-ruta utan värde i närmaste källruta
FYLL_MAL = 2          # MEPS-rutor (5 km) som kustvärdena breds ut - modellernas kustlinjer skiljer sig åt
LCC = "+proj=lcc +lat_0=63.3 +lon_0=15 +lat_1=63.3 +lat_2=63.3 +R=6371000 +units=m +no_defs"
X0, Y0, DX, NX, NY, S = -1060084.0, -1332517.9, 2500.0, 949, 1069, 2      # som havstemp.py
NX2, NY2 = (NX - 1) // S + 1, (NY - 1) // S + 1
# Kontrollpunkter i loggen: namn, lat, lon
PUNKTER = [("Bottenviken", 65.0, 23.0), ("Bottenhavet", 62.0, 19.5), ("Finska viken", 59.8, 25.0), ("N Egentliga Östersjön", 58.5, 20.0),
           ("S Östersjön", 55.5, 17.5), ("Öresund", 55.8, 12.8), ("Kattegatt", 57.0, 11.7), ("Skagerrak", 58.2, 10.0)]

LOGG = []
def logg(*a):
    t = " ".join(str(x) for x in a); print(t, flush=True); LOGG.append(t)


def aws(*a):
    return subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)


def bred_ut(a, varv):
    """Fyller rutor utan värde med medel av grannarna (8 grannar), ett varv i taget."""
    for _ in range(varv):
        sakn = ~np.isfinite(a)
        if not sakn.any(): break
        p = np.pad(a, 1, constant_values=np.nan); summa = np.zeros(a.shape); antal = np.zeros(a.shape)
        for dy in (0, 1, 2):
            for dx in (0, 1, 2):
                if dy == 1 and dx == 1: continue
                g = p[dy:dy + a.shape[0], dx:dx + a.shape[1]]; ok = np.isfinite(g)
                summa[ok] += g[ok]; antal += ok
        fyll = sakn & (antal > 0); a = a.copy(); a[fyll] = summa[fyll] / antal[fyll]
    return a


def till_meps(so, la, lo):
    """so[lat, lon] (regelbundet lat/lon-rutnät, NaN = land) -> MEPS 5 km [NY2, NX2], rad 0 = söder."""
    from pyproj import Proj
    xx, yy = np.meshgrid(X0 + DX * S * np.arange(NX2), Y0 + DX * S * np.arange(NY2))
    lon, lat = Proj(LCC)(xx, yy, inverse=True)
    if la[0] > la[-1]: la = la[::-1]; so = so[::-1, :]
    dla = (la[-1] - la[0]) / (len(la) - 1); dlo = (lo[-1] - lo[0]) / (len(lo) - 1)
    fj = (lat - la[0]) / dla; fi = (lon - lo[0]) / dlo
    inne = (fj > -0.5) & (fj < len(la) - 0.5) & (fi > -0.5) & (fi < len(lo) - 0.5)
    j = np.clip(np.round(fj).astype(int), 0, len(la) - 1); i = np.clip(np.round(fi).astype(int), 0, len(lo) - 1)
    ut = np.where(inne, so[j, i], np.nan)
    # närmaste källruta är land: medel av havsrutorna inom FYLL_KALLA källrutor
    sakn = inne & ~np.isfinite(ut)
    if sakn.any():
        p = np.pad(so, FYLL_KALLA, constant_values=np.nan); summa = np.zeros(sakn.sum()); antal = np.zeros(sakn.sum())
        js, is_ = j[sakn], i[sakn]
        for dy in range(2 * FYLL_KALLA + 1):
            for dx in range(2 * FYLL_KALLA + 1):
                g = p[js + dy, is_ + dx]; ok = np.isfinite(g); summa[ok] += g[ok]; antal += ok
        v = np.full(sakn.sum(), np.nan); v[antal > 0] = summa[antal > 0] / antal[antal > 0]; ut[sakn] = v
    n0 = int(np.isfinite(ut).sum())
    ut = bred_ut(ut, FYLL_MAL)
    return ut, lat, lon, n0


def main():
    import urllib.request
    try:
        with urllib.request.urlopen(MS + "salt/index.json?x=" + str(time.time()), timeout=30) as r: gammal = json.loads(r.read() or b"{}")
    except Exception: gammal = {}
    idx = dict(gammal); status = 1
    try:
        import copernicusmarine as cm
        import xarray as xr
        logging.getLogger("copernicusmarine").setLevel(logging.ERROR)   # loggen är publik - håll den kort
        anv, los = os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME"), os.environ.get("COPERNICUSMARINE_SERVICE_PASSWORD")
        if not anv or not los: logg("FEL: secreterna COPERNICUS_ANVANDARE / COPERNICUS_LOSEN saknas"); return 1
        if not cm.login(username=anv, password=los, check_credentials_valid=True): logg("FEL: inloggningen nekades"); return 1
        nu = dt.datetime.now(dt.timezone.utc)
        os.makedirs(RA, exist_ok=True); t0 = time.time()
        cm.subset(dataset_id=DATASET, variables=["so"], minimum_depth=0.4, maximum_depth=0.6,
                  start_datetime=(nu - dt.timedelta(days=3)).strftime("%Y-%m-%dT00:00:00"), end_datetime=nu.strftime("%Y-%m-%dT23:59:59"),
                  output_directory=RA, output_filename="so.nc", disable_progress_bar=True)
        fil = os.path.join(RA, "so.nc")
        logg(f"Hämtat {os.path.getsize(fil) / 1e6:.1f} MB på {time.time() - t0:.0f} s")
        d = xr.open_dataset(fil); so = d["so"]
        if "depth" in so.dims: so = so.isel(depth=0)
        tider = [str(x)[:10] for x in d["time"].values]; logg("Dygn i filen:", ", ".join(tider))
        # senaste dygnet som faktiskt har värden (dagens kan vara tomt tills produkten uppdaterats)
        k = next((n for n in range(len(tider) - 1, -1, -1) if np.isfinite(so.isel(time=n).values).mean() > 0.1), None)
        if k is None: logg("FEL: inget dygn med värden"); return 1
        dag = tider[k].replace("-", "")
        if dag in gammal.get("dagar", []) and not os.environ.get("TVINGA"): logg("Redan hämtad:", dag); status = 0; return 0
        a = so.isel(time=k).values.astype(np.float64); la = d["latitude"].values.astype(np.float64); lo = d["longitude"].values.astype(np.float64)
        logg(f"Dygn {tider[k]}: källa {a.shape[0]} x {a.shape[1]}, hav {np.isfinite(a).mean() * 100:.0f} %, salthalt {np.nanmin(a):.2f}-{np.nanmax(a):.2f}")
        ut, lat, lon, n0 = till_meps(a, la, lo)
        ok = np.isfinite(ut)
        logg(f"MEPS 5 km: {NY2} x {NX2}, {ok.sum()} rutor med värde ({n0} före utbredningen), {np.nanmin(ut):.2f}-{np.nanmax(ut):.2f}")
        if ok.sum() < 5000 or np.nanmax(ut) > 45 or np.nanmin(ut) < -0.5: logg("FEL: orimligt fält - sparar inte"); return 1
        for namn, pla, plo in PUNKTER:
            q = np.argmin((lat - pla) ** 2 + ((lon - plo) * np.cos(np.radians(pla))) ** 2); logg(f"  {namn}: {ut.ravel()[q]:.2f}")
        u = np.full(ut.shape, 255, dtype=np.uint8); u[ok] = np.clip(np.round(ut[ok] / STEG), 0, 254)
        os.makedirs(UT, exist_ok=True)
        with gzip.open(os.path.join(UT, dag + ".bin.gz"), "wb", compresslevel=6) as f: f.write(u.tobytes())
        logg(f"Fil: {os.path.getsize(os.path.join(UT, dag + '.bin.gz')) / 1e3:.0f} kB")
        r = aws("cp", os.path.join(UT, dag + ".bin.gz"), B + f"salt/{dag}.bin.gz", "--content-type", "application/octet-stream")
        if r.returncode: logg(r.stderr[-500:]); return 1
        dagar = sorted(set(gammal.get("dagar", []) + [dag]))[-BEHALL:]
        for x in set(gammal.get("dagar", [])) - set(dagar): aws("rm", B + f"salt/{x}.bin.gz")
        idx = {"dagar": dagar, "nx": NX2, "ny": NY2, "s": S, "steg": STEG, "saknas": 255, "ordning": "rad 0 = söder",
               "kalla": "E.U. Copernicus Marine Service Information; https://doi.org/10.48670/moi-00010",
               "uppdaterad": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
        status = 0
    except Exception:
        logg(traceback.format_exc()[-1500:])
    finally:
        idx["logg"] = LOGG[-30:]; idx["status"] = status
        os.makedirs(UT, exist_ok=True)
        json.dump(idx, open(os.path.join(UT, "index.json"), "w"), ensure_ascii=False)
        if os.environ.get("AWS_ACCESS_KEY_ID"): aws("cp", os.path.join(UT, "index.json"), B + "salt/index.json", "--content-type", "application/json")
    return status


if __name__ == "__main__":
    sys.exit(main())
