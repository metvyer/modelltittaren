# Modelltittaren - HAVSYTETEMPERATUR (4/12 Jakob). OSI SAF "Global Metop Sea Surface Temperature" (OSI-201-b,
# Metop/AVHRR, 0,05°, två per dygn) ur EUMETSAT Data Store (EO:EUM:DAT:METOP:GLB-SST-NC), Nordeuropa utklippt, lagd om till
# MEPS-rutnätet (varannan punkt = 5 km). Sparas i R2 sst/<tid>.bin.gz (uint16, (T - 250 K) * 100, 0 = saknas/moln/land)
# + sst/index.json. Källa: "EUMETSAT OSI SAF" (CC BY 4.0). Inloggning som satellit.py (EUMDAC_USER/EUMDAC_PW).
import datetime as dt
import gzip
import json
import os
import shutil
import subprocess
import sys
import time
import traceback

import numpy as np

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B = "s3://modelltittaren-data/"
MS = "https://modelltittaren.metvyer.workers.dev/r2/"
UT = "ut_sst"; RA = "ra_sst"
SAMLING = "EO:EUM:DAT:METOP:GLB-SST-NC"   # OSI-201-b Global L3C AVHRR SST 0,05° (NHL-produkten finns inte i Data Store v2)
BEHALL = 14   # en vecka (två per dygn)
LCC = "+proj=lcc +lat_0=63.3 +lon_0=15 +lat_1=63.3 +lat_2=63.3 +R=6371000 +units=m +no_defs"
X0, Y0, DX, NX, NY, S = -1060084.0, -1332517.9, 2500.0, 949, 1069, 2
NX2, NY2 = (NX - 1) // S + 1, (NY - 1) // S + 1

LOGG = []
def logg(*a):
    t = " ".join(str(x) for x in a); print(t, flush=True); LOGG.append(t)


def aws(*a):
    return subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)


def token():
    import eumdac
    from eumdac.token import OAuth2Token
    from eumdac.auth import Creds
    tok = OAuth2Token().set_credentials(Creds(user=os.environ["EUMDAC_USER"], pw=os.environ["EUMDAC_PW"])); str(tok)
    return eumdac.DataStore(tok)


def las(fil):
    import netCDF4
    from pyresample.geometry import AreaDefinition, SwathDefinition
    from pyresample.kd_tree import resample_nearest
    d = netCDF4.Dataset(fil)
    logg("variabler:", ", ".join(d.variables.keys())[:400])
    namn = next(n for n in ("sea_surface_temperature", "surface_temperature", "sst", "ist_sst") if n in d.variables)
    v = d.variables[namn]; v.set_auto_maskandscale(True)
    a = np.ma.filled(np.ma.asarray(v[:]).astype(np.float64), np.nan)
    while a.ndim > 2: a = a[0]
    if "quality_level" in d.variables:   # GHRSST: bara kvalitet 3-5
        q = np.ma.filled(np.ma.asarray(d.variables["quality_level"][:]), 0)
        while q.ndim > 2: q = q[0]
        a[q < 3] = np.nan
    for isn in ("sea_ice_fraction", "ice_concentration"):
        if isn in d.variables:
            f = np.ma.filled(np.ma.asarray(d.variables[isn][:]).astype(float), 0)
            while f.ndim > 2: f = f[0]
            a[f > 0.15] = np.nan   # över is är det isytans temperatur - visas inte som hav
    la = np.asarray(d.variables["lat"][:], dtype=np.float64); lo = np.asarray(d.variables["lon"][:], dtype=np.float64)
    if la.ndim == 1:   # globalt lat/lon-rutnät - klipp ut Nordeuropa innan omläggningen
        iy = np.where((la >= 48) & (la <= 76))[0]; ix = np.where((lo >= -20) & (lo <= 45))[0]
        a = a[iy[0]:iy[-1] + 1, ix[0]:ix[-1] + 1]; lo, la = np.meshgrid(lo[ix[0]:ix[-1] + 1], la[iy[0]:iy[-1] + 1])
    t = None
    if "time" in d.variables:
        import cftime
        tv = d.variables["time"]; t = cftime.num2pydate(tv[:].ravel()[0], tv.units)
    d.close()
    ok = np.isfinite(a)
    logg(f"{namn}: {ok.mean() * 100:.0f} % värden, {np.nanmin(a):.1f}–{np.nanmax(a):.1f} K")
    ext = (X0 - DX * S / 2, Y0 - DX * S / 2, X0 + DX * S * (NX2 - 1) + DX * S / 2, Y0 + DX * S * (NY2 - 1) + DX * S / 2)
    area = AreaDefinition("meps5", "MEPS 5 km", "meps5", LCC, NX2, NY2, ext)
    sw = SwathDefinition(lons=lo, lats=la)
    ut = resample_nearest(sw, a, area, radius_of_influence=6000, fill_value=np.nan)[::-1, :]
    ok = np.isfinite(ut)
    logg(f"MEPS-rutnät: {ok.mean() * 100:.0f} % värden")
    u = np.zeros(ut.shape, dtype=np.uint16); u[ok] = np.clip(np.round((ut[ok] - 250) * 100), 1, 65535)
    return u, t


def main():
    import urllib.request
    try:
        with urllib.request.urlopen(MS + "sst/index.json?x=" + str(time.time()), timeout=30) as r: gammal = json.loads(r.read() or b"{}")
    except Exception: gammal = {}
    idx = dict(gammal); status = 1
    try:
        ds = token(); coll = ds.get_collection(SAMLING)
        nu = dt.datetime.utcnow(); prods = sorted(coll.search(dtstart=nu - dt.timedelta(days=2), dtend=nu), key=lambda p: p.sensing_start)
        logg(f"{len(prods)} produkter senaste 2 dygn")
        if not prods: return 1
        p = prods[-1]; tid = p.sensing_start.strftime("%Y%m%dT%H%MZ"); logg(f"Senaste: {tid} ({p})")
        if tid in gammal.get("tider", []) and not os.environ.get("TVINGA"): logg("Redan hämtad"); status = 0; return 0
        os.makedirs(RA, exist_ok=True)
        ent = [e for e in p.entries if e.endswith(".nc")] or list(p.entries)
        logg("filer:", ent[:4])
        fil = os.path.join(RA, os.path.basename(ent[0]))
        with p.open(entry=ent[0]) as f, open(fil, "wb") as g: shutil.copyfileobj(f, g)
        logg(f"{os.path.getsize(fil) / 1e6:.1f} MB")
        u, _ = las(fil)
        os.makedirs(UT, exist_ok=True)
        with gzip.open(os.path.join(UT, tid + ".bin.gz"), "wb", compresslevel=6) as f: f.write(u.astype("<u2").tobytes())
        r = aws("cp", os.path.join(UT, tid + ".bin.gz"), B + f"sst/{tid}.bin.gz", "--content-type", "application/octet-stream")
        if r.returncode: logg(r.stderr); return 1
        tider = sorted(set(gammal.get("tider", []) + [tid]))[-BEHALL:]
        for t in set(gammal.get("tider", [])) - set(tider): aws("rm", B + f"sst/{t}.bin.gz")
        idx = {"tider": tider, "nx": NX2, "ny": NY2, "s": S, "skala": "(T - 250 K) * 100, 0 = saknas",
               "kalla": "EUMETSAT OSI SAF (OSI-201-b, Metop/AVHRR)", "uppdaterad": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ")}
        status = 0
    except Exception:
        logg(traceback.format_exc()[-1500:])
    finally:
        idx["logg"] = LOGG[-30:]; idx["status"] = status
        os.makedirs(UT, exist_ok=True)
        json.dump(idx, open(os.path.join(UT, "index.json"), "w"), ensure_ascii=False)
        aws("cp", os.path.join(UT, "index.json"), B + "sst/index.json", "--content-type", "application/json")
    return status


if __name__ == "__main__":
    sys.exit(main())
