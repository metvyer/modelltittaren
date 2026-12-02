#!/usr/bin/env python3
"""Modelltittaren - Bris (MET Norways AI-ensemble) PÅ BESTÄLLNING, till Cloudflare R2.

Startas av mellanserverns /bris/bestall (knapparna i Sannolikhet -> Bris) via GitHub Actions (.github/workflows/bris.yml).
Inget hämtas utan beställning (Jakob 1/12). Fil bris_ens_2_5km_6h_nordic_<DTG>.nc (50 medlemmar, 6 h-steg, 44 tider).
VAD = p (marktryck), nb (nederbörd) eller bada (tryck först, sedan nederbörd). Varje tid laddas upp så fort den är
klar och bris/index.json skrivs om efter varje tid - sidan visar det som hunnit komma. Redan hämtade tider hoppas över.

R2 (10 km, var 4:e ruta, rad 0 = söder):
  bris/<DTG>/p_<i>.bin.gz = 2n uint16 LE: medel 0,1 hPa, spridning (std mellan medlemmarna) 0,01 hPa. 65535 = saknas.
  bris/<DTG>/n_<i>.bin.gz (i >= 1) = n uint16 LE medel 6 h-nederbörd 0,01 mm, sedan len(NB_GR) x n uint8 = antal
      medlemmar (0-50) med 6 h-nederbörd >= gränsen. 255 = saknas.
  bris/index.json = {"korningar": {DTG: {rutnät, tider, "p": {"klara": [...]}, "nb": {...}}}} - högst SPARA körningar.
Filen har inget färdigt medelvärde - medel, spridning och antal räknas här. Data: MET Norway (thredds.met.no), CC BY 4.0.
"""
import gzip, json, os, re, struct, subprocess, sys, time, urllib.error, urllib.request
from datetime import datetime, timezone
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kluster_rut import Medlemmar, sampla, VGR, VOFF   # 2/12: medlemsfält för klustringen (+ vind)

T = "https://thredds.met.no/thredds/"
UA = "Modelltittaren-bris (github.com/metvyer/modelltittaren)"
S = 4                       # var 4:e ruta = 10 km
SPARA = 4                   # så många körningar sparas i R2
NB_GR = [0.5, 1, 2, 5, 10, 20]   # mm per 6 h
MEPS = dict(x0=-1060084.0, y0=-1332517.9, dx=2500.0)   # kartans rutnät (samma Lambert som LCC i index.html)
B, E = "s3://modelltittaren-data/bris/", "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"
STAT = {"anrop": 0, "byte": 0}
enc = lambda s: s.replace("[", "%5B").replace("]", "%5D")


def aws(*a, ok_fel=False):
    r = subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)
    if r.returncode and not ok_fel: print("aws fel:", r.stderr[:300], flush=True)
    return r


def r2_las_index():
    r = aws("cp", B + "index.json", "ut/index_r2.json", ok_fel=True)
    if r.returncode: return {"korningar": {}}
    g = json.load(open("ut/index_r2.json", encoding="utf-8"))
    if "korningar" not in g:   # gamla formatet (en körning, bara tryck)
        k = {x: g[x] for x in ("fil", "ny", "nx", "s", "x0", "y0", "medl", "tider", "ref", "medelSteg", "spridSteg") if x in g}
        k["p"] = {"klara": list(range(len(g.get("tider", [])))) if g.get("klar") else []}
        k.update(nyH=(k["ny"] - 1) * k["s"] + 1, nxH=(k["nx"] - 1) * k["s"] + 1, vand=False, nbSteg=0.01, nbGr=NB_GR, nb={"klara": []})
        g = {"korningar": {g["dtg"]: k}} if g.get("dtg") else {"korningar": {}}
    return g


def r2_skriv_index(idx):
    idx["skapad"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    with open("ut/index.json", "w", encoding="utf-8") as f: json.dump(idx, f, ensure_ascii=False)
    aws("cp", "ut/index.json", B + "index.json", "--content-type", "application/json", "--cache-control", "no-store")


def hamta(url, tidsgrans=300, binar=False):
    for f in range(1, 5):
        STAT["anrop"] += 1
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=tidsgrans) as r:
                b = r.read(); STAT["byte"] += len(b); return b if binar else b.decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            print(f"  svar {e.code} {url[-120:]}", flush=True)
            if e.code in (400, 403, 404): return None
        except Exception as e:
            print(f"  fel {e}", flush=True)
        if f < 4: time.sleep(15 * 2 ** (f - 1))
    return None


def dods(url, n):
    b = hamta(url, 600, True)
    if b is None: return None
    i = b.find(b"\nData:\n")
    if i < 0: return None
    p = i + 7; antal = struct.unpack(">I", b[p:p + 4])[0]
    if antal < n: print(f"  för kort svar {antal} < {n}"); return None
    return np.frombuffer(b, dtype=">f4", count=n, offset=p + 8).astype(np.float32)


def ascii_tal(txt, namn):
    del_ = txt.split(namn + "[")[-1].split("\n\n")[0]
    return [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?", del_.split("\n", 1)[1] if "\n" in del_ else del_)]


def main():
    os.makedirs("ut", exist_ok=True)
    vad = os.environ.get("VAD", "p"); vad = vad if vad in ("p", "nb", "bada", "v") else "p"
    dtg = os.environ.get("DTG", "")
    kat = hamta(T + "catalog/brisnordiclatest/catalog.xml", 60)
    if not kat: print("Katalogen svarar inte."); return 1
    filer = dict((d + "Z", p_) for p_, d in re.findall(r'urlPath="([^"]*bris_ens_2_5km_6h_nordic_(\d{8}T\d{2})Z\.nc)"', kat))
    if not filer: print("Ingen 6h-fil i katalogen."); return 1
    if dtg and dtg not in filer: print(f"Körningen {dtg} finns inte längre hos met.no."); return 1
    if not dtg: dtg = sorted(filer)[-1]
    fil = filer[dtg]; D = T + "dodsC/" + fil
    print(f"Bris {dtg}: {fil}, vad = {vad}", flush=True)
    idx = r2_las_index(); K = idx["korningar"].get(dtg)
    if not K:
        x = ascii_tal(hamta(D + ".ascii?x"), "x"); y = ascii_tal(hamta(D + ".ascii?y"), "y"); tt = ascii_tal(hamta(D + ".ascii?time"), "time")
        nx_h, ny_h = len(x), len(y); dx, dy = x[1] - x[0], y[1] - y[0]
        print(f"rutnät {nx_h} x {ny_h}, dx {dx:.1f} dy {dy:.1f}, x0 {x[0]:.1f} y0 {y[0]:.1f}, {len(tt)} tider")
        if abs(abs(dx) - 2500) > 1 or abs(abs(dy) - 2500) > 1 or (ny_h - 1) % S or (nx_h - 1) % S: print("OVÄNTAT rutnät - avbryter"); return 1
        ny, nx = (ny_h - 1) // S + 1, (nx_h - 1) // S + 1
        fy0 = (y[0] - MEPS["y0"]) / MEPS["dx"] if dy > 0 else (y[-1] - MEPS["y0"]) / MEPS["dx"]
        K = {"fil": fil.split("/")[-1], "nyH": ny_h, "nxH": nx_h, "vand": dy < 0, "ny": ny, "nx": nx, "s": S,
             "x0": round((x[0] - MEPS["x0"]) / MEPS["dx"], 3), "y0": round(fy0, 3), "medl": 50,
             "tider": [int(round(t * 1000)) for t in tt], "ref": int(round(tt[0] * 1000)),
             "medelSteg": 0.1, "spridSteg": 0.01, "nbSteg": 0.01, "nbGr": NB_GR, "p": {"klara": []}, "nb": {"klara": []}}
        idx["korningar"][dtg] = K
    K.setdefault("p", {"klara": []}); K.setdefault("nb", {"klara": []}); K.setdefault("v", {"klara": []}); K["vGr"] = VGR; K["vSteg"] = 0.1; K["by"] = False
    # högst SPARA körningar - äldsta bort (inte den vi jobbar med)
    for gam in sorted(idx["korningar"])[:-SPARA]:
        if gam == dtg: continue
        print("Tar bort gammal körning", gam); aws("rm", "--recursive", B + gam + "/", ok_fel=True); idx["korningar"].pop(gam, None)
    r2_skriv_index(idx)
    ny, nx, n, nyH, nxH = K["ny"], K["nx"], K["ny"] * K["nx"], K["nyH"], K["nxH"]
    dirn = os.path.join("ut", dtg); os.makedirs(dirn, exist_ok=True)

    def falt(var, i):   # alla 50 medlemmar, (50, ny, nx), rad 0 = söder
        a = dods(D + ".dods?" + enc(f"{var}[{i}][0][0:1:49][0:{S}:{nyH - 1}][0:{S}:{nxH - 1}]"), 50 * n)
        if a is None: return None
        a = a.reshape(50, ny, nx)
        if K["vand"]: a = a[:, ::-1, :]
        return np.where(np.isfinite(a) & (np.abs(a) < 1e20), a, np.nan)

    def ladda_upp(namn, data, i, typ):
        with gzip.open(os.path.join(dirn, namn), "wb", compresslevel=6) as f: f.write(data)
        aws("cp", os.path.join(dirn, namn), B + dtg + "/" + namn, "--content-type", "application/octet-stream")
        if i not in K[typ]["klara"]: K[typ]["klara"].append(i); K[typ]["klara"].sort()
        r2_skriv_index(idx)

    t0 = time.time(); nt = len(K["tider"]); fel = 0
    MP = Medlemmar("bris", dtg, "p", 0.1) if vad in ("p", "bada") else None
    MN = Medlemmar("bris", dtg, "n", 0.1) if vad in ("nb", "bada") else None
    if vad in ("p", "bada"):
        for i in range(nt):
            if i in K["p"]["klara"] and i in MP.d: continue
            a = falt("air_pressure_at_sea_level", i)
            if a is None: print(f"  tryck tid {i}: misslyckades"); fel += 1; break
            a = a / 100.0
            MP.lagg(i, sampla(a, K["x0"], K["y0"], K["s"]))
            medel = np.nanmean(a, axis=0); sprid = np.nanstd(a, axis=0)
            km = np.where(np.isfinite(medel), np.clip(np.round(medel * 10), 0, 65534), 65535).astype("<u2")
            ks = np.where(np.isfinite(sprid), np.clip(np.round(sprid * 100), 0, 65534), 65535).astype("<u2")
            ladda_upp(f"p_{i}.bin.gz", km.tobytes() + ks.tobytes(), i, "p")
            print(f"  tryck +{(K['tider'][i] - K['ref']) / 3600e3:.0f} h klart ({time.time() - t0:.0f} s), spridning max {np.nanmax(sprid):.1f}", flush=True)
    if vad in ("nb", "bada") and not fel:
        if MP: MP.spara()
        forra = None
        for i in range(1, nt):
            if i in K["nb"]["klara"] and i in MN.d: forra = None; continue
            if forra is None: forra = falt("precipitation_amount_acc", i - 1)
            nu = falt("precipitation_amount_acc", i)
            if nu is None or forra is None: print(f"  nederbörd tid {i}: misslyckades"); fel += 1; break
            d6 = np.clip(nu - forra, 0, None); forra = nu
            MN.lagg(i, sampla(d6, K["x0"], K["y0"], K["s"]))
            ok = np.isfinite(d6)
            medel = np.nanmean(d6, axis=0)
            km = np.where(np.isfinite(medel), np.clip(np.round(medel * 100), 0, 65534), 65535).astype("<u2")
            antal = [np.where(ok.any(axis=0), np.sum((d6 >= g) & ok, axis=0), 255).astype(np.uint8) for g in NB_GR]
            ladda_upp(f"n_{i}.bin.gz", km.tobytes() + b"".join(x.tobytes() for x in antal), i, "nb")
            print(f"  nederbörd +{(K['tider'][i] - K['ref']) / 3600e3:.0f} h klart ({time.time() - t0:.0f} s), medel max {np.nanmax(medel):.1f} mm", flush=True)
    if vad == "v":
        # 2/12: 10 m-vind. Bris anger x/y längs rutnätet (Lambert) -> vrids till öst/nord med vinkeln n * (lon - 15°).
        import math
        rad = math.pi / 180; p0 = 63.3 * rad; nL = math.sin(p0); R = 6371000.0
        Fk = math.cos(p0) * math.tan(math.pi / 4 + p0 / 2) ** nL / nL; rho0 = R * Fk / math.tan(math.pi / 4 + p0 / 2) ** nL
        FX, FY = np.meshgrid(K["x0"] + K["s"] * np.arange(nx), K["y0"] + K["s"] * np.arange(ny))
        xx = FX * MEPS["dx"] + MEPS["x0"]; dyy = rho0 - (FY * MEPS["dx"] + MEPS["y0"]); th = np.arctan2(xx, dyy)   # = n * (lon - 15)
        cth, sth = np.cos(th), np.sin(th)
        MU = Medlemmar("bris", dtg, "u", 0.1, VOFF); MV = Medlemmar("bris", dtg, "v", 0.1, VOFF)
        for i in range(nt):
            if i in K["v"]["klara"] and i in MU.d: continue
            gx = falt("x_wind_10m", i); gy = falt("y_wind_10m", i)
            if gx is None or gy is None: print(f"  vind tid {i}: misslyckades"); fel += 1; break
            u = gx * cth + gy * sth; v = -gx * sth + gy * cth; f = np.hypot(u, v); ok = np.isfinite(f)
            MU.lagg(i, sampla(u, K["x0"], K["y0"], K["s"])); MV.lagg(i, sampla(v, K["x0"], K["y0"], K["s"]))
            medel = np.nanmean(f, axis=0)
            km = np.where(np.isfinite(medel), np.clip(np.round(medel * 10), 0, 65534), 65535).astype("<u2")
            antal = [np.where(ok.any(axis=0), np.sum((f >= g) & ok, axis=0), 255).astype(np.uint8) for g in VGR]
            ladda_upp(f"v_{i}.bin.gz", km.tobytes() + b"".join(x.tobytes() for x in antal), i, "v")
            print(f"  vind +{(K['tider'][i] - K['ref']) / 3600e3:.0f} h klart ({time.time() - t0:.0f} s), medel max {np.nanmax(medel):.1f} m/s", flush=True)
        MU.spara(); MV.spara()
    if MP and vad == "p": MP.spara()
    if MN: MN.spara()
    print(f"Bris klart: {dtg} {vad}, {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.0f} MB från thredds, "
          f"tryck {len(K['p']['klara'])}/{nt}, nederbörd {len(K['nb']['klara'])}/{nt - 1}")
    return 1 if fel else 0


if __name__ == "__main__":
    sys.exit(main())
