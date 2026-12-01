#!/usr/bin/env python3
"""Modelltittaren - Bris (MET Norways AI-ensemble) marktryck, förhämtning till R2.

Körs av GitHub Actions (.github/workflows/bris.yml). Senaste filen bris_ens_2_5km_6h_nordic_<DTG>.nc
(50 medlemmar, 6 h-steg, 44 tider = +0..+258 h) i thredds-katalogen brisnordiclatest. För varje tid hämtas
air_pressure_at_sea_level för alla 50 medlemmarna i 10 km (var 4:e ruta) och medel + spridning
(standardavvikelse) räknas här. Filen har inget färdigt medelvärde.

Ut (till R2 via workflowen): ut/bris/<DTG>/p_<i>.bin.gz = 2 x n uint16 little-endian:
medel i 0,1 hPa, sedan spridning i 0,01 hPa (65535 = saknas). Rad 0 = första y (söder).
ut/bris/index.json = rutnät (i MEPS-kartans rutor), tider, körning.
Hoppar över om R2 redan har körningen. Data: MET Norway (thredds.met.no), CC BY 4.0.
"""
import gzip, json, math, os, re, struct, sys, time, urllib.error, urllib.request
from datetime import datetime, timezone
import numpy as np

T = "https://thredds.met.no/thredds/"
UA = "Modelltittaren-bris (github.com/metvyer/modelltittaren)"
S = 4                       # var 4:e ruta = 10 km
MEPS = dict(x0=-1060084.0, y0=-1332517.9, dx=2500.0)   # kartans rutnät (samma Lambert som LCC i index.html)
STAT = {"anrop": 0, "byte": 0}
enc = lambda s: s.replace("[", "%5B").replace("]", "%5D")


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
    """Binärt (.dods) -> numpy float32 (n värden) eller None. Första arrayen i svaret (själva fältet)."""
    b = hamta(url, 600, True)
    if b is None: return None
    i = b.find(b"\nData:\n")
    if i < 0: return None
    p = i + 7; antal = struct.unpack(">I", b[p:p + 4])[0]
    if antal < n: print(f"  för kort svar {antal} < {n}"); return None
    return np.frombuffer(b, dtype=">f4", count=n, offset=p + 8).astype(np.float32)


def ascii_tal(txt, namn):
    del_ = txt.split(namn + "[")[-1] if (namn + ".") not in txt else txt.split(namn + "." + namn)[1]
    del_ = del_.split("\n\n")[0]
    return [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?", del_.split("\n", 1)[1] if "\n" in del_ else del_)]


def main():
    ut = os.path.join("ut", "bris"); os.makedirs(ut, exist_ok=True)
    kat = hamta(T + "catalog/brisnordiclatest/catalog.xml", 60)
    if not kat: print("Katalogen svarar inte."); return 1
    filer = sorted(set(re.findall(r'urlPath="([^"]*bris_ens_2_5km_6h_nordic_(\d{8}T\d{2})Z\.nc)"', kat)))
    if not filer: print("Ingen 6h-fil i katalogen."); return 1
    fil, dtg = filer[-1][0], filer[-1][1] + "Z"
    print("Senaste Bris 6h:", fil)
    gammal = {}
    try:
        with urllib.request.urlopen(urllib.request.Request("https://modelltittaren.metvyer.workers.dev/r2/bris/index.json", headers={"User-Agent": UA, "Origin": "https://metvyer.github.io"}), timeout=30) as r:
            gammal = json.load(r)
    except Exception as e: print("Inget index i R2:", e)
    if gammal.get("dtg") == dtg and gammal.get("klar") and not os.environ.get("TVINGA"):
        print(f"{dtg} finns redan i R2."); return 0
    D = T + "dodsC/" + fil
    # rutnät och tider
    x = ascii_tal(hamta(D + ".ascii?x"), "x"); y = ascii_tal(hamta(D + ".ascii?y"), "y")
    tt = ascii_tal(hamta(D + ".ascii?time"), "time")
    nx_h, ny_h = len(x), len(y); dx = x[1] - x[0]; dy = y[1] - y[0]
    print(f"rutnät {nx_h} x {ny_h}, dx {dx} dy {dy}, x0 {x[0]} y0 {y[0]}, {len(tt)} tider")
    das = hamta(D + ".das") or ""
    m = re.search(r"projection \{([^}]*)\}", das); print("projektion:", re.sub(r"\s+", " ", m.group(1))[:500] if m else "?")
    # kontroll: hörnens lat/lon mot kartans Lambert (lat0 63,3, lon0 15, R 6371 km)
    hl = hamta(D + ".ascii?" + enc(f"latitude[0:{ny_h - 1}:{ny_h - 1}][0:{nx_h - 1}:{nx_h - 1}],longitude[0:{ny_h - 1}:{ny_h - 1}][0:{nx_h - 1}:{nx_h - 1}]")) or ""
    print("hörn lat/lon:", re.sub(r"\s+", " ", hl.split("---")[-1])[:400])
    if abs(abs(dx) - 2500) > 1 or abs(abs(dy) - 2500) > 1: print("OVÄNTAD rutstorlek - avbryter"); return 1
    # 10 km: rader/kolumner 0, 4, 8 ... ; rad 0 = y[0]
    ny, nx = (ny_h - 1) // S + 1, (nx_h - 1) // S + 1; n = ny * nx
    fx0 = (x[0] - MEPS["x0"]) / MEPS["dx"]; fy0 = (y[0] - MEPS["y0"]) / MEPS["dx"]
    if dy < 0: print("y avtagande - vänds");
    dirn = os.path.join(ut, dtg); os.makedirs(dirn, exist_ok=True)
    t0 = time.time(); klara = []
    for i in range(len(tt)):
        q = enc(f"air_pressure_at_sea_level[{i}][0][0:1:49][0:{S}:{ny_h - 1}][0:{S}:{nx_h - 1}]")
        a = dods(D + ".dods?" + q, 50 * n)
        if a is None: print(f"  tid {i}: misslyckades - avbryter"); break
        a = a.reshape(50, ny, nx) / 100.0
        if dy < 0: a = a[:, ::-1, :]
        a = np.where(np.isfinite(a) & (np.abs(a) < 2000), a, np.nan)
        medel = np.nanmean(a, axis=0); sprid = np.nanstd(a, axis=0)
        km = np.where(np.isfinite(medel), np.clip(np.round(medel * 10), 0, 65534), 65535).astype("<u2")
        ks = np.where(np.isfinite(sprid), np.clip(np.round(sprid * 100), 0, 65534), 65535).astype("<u2")
        with gzip.open(os.path.join(dirn, f"p_{i}.bin.gz"), "wb", compresslevel=6) as f: f.write(km.tobytes() + ks.tobytes())
        klara.append(int(round(tt[i] * 1000)))
        print(f"  +{(tt[i] - tt[0]) / 3600:.0f} h klart ({time.time() - t0:.0f} s), medel {np.nanmin(medel):.0f}-{np.nanmax(medel):.0f} hPa, spridning max {np.nanmax(sprid):.1f}", flush=True)
    if not klara: return 1
    idx = {"dtg": dtg, "klar": len(klara) == len(tt), "fil": fil.split("/")[-1], "ny": ny, "nx": nx, "s": S,
           "x0": round(fx0, 3), "y0": round(fy0 if dy > 0 else fy0 - (ny_h - 1), 3), "medl": 50,
           "tider": klara, "ref": int(round(tt[0] * 1000)), "medelSteg": 0.1, "spridSteg": 0.01,
           "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
    with open(os.path.join(ut, "index.json"), "w", encoding="utf-8") as f: json.dump(idx, f, ensure_ascii=False)
    mb = sum(os.path.getsize(os.path.join(dirn, z)) for z in os.listdir(dirn)) / 1e6
    print(f"Bris klart: {dtg}, {ny}x{nx}, {len(klara)} tider, {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.0f} MB från thredds, {mb:.1f} MB filer")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write(f"ny=ja\ndtg={dtg}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
