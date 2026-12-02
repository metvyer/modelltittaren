#!/usr/bin/env python3
"""Modelltittaren - LÅGVÄDER (Experiment, 2/12 Jakob "Kör").

Var 6:e timme: karta över områden med lågväder per 6-timmarsperiod (00-06, 06-12, 12-18, 18-24Z) ur ensemblens
förhämtade sikt och molnbas (Sverigeöversikten i R2: ens/<DTG>/{sikt,bas}_<t>.bin.gz, 30 medlemmar, 5 km).

Lågväder (sikt ELLER molnbas, molnbas = modellens molnbas):
  dager (solen över -6°): sikt < 2000 m eller molnbas < 400 ft
  mörker (solen under -6°): sikt < 5000 m eller molnbas < 1200 ft
  hav (landandel < 50 %): sikt < 300 m eller molnbas < 100 ft (dag och natt)
En medlem har lågväder i perioden om villkoret gäller minst halva periodens timmar (korta byar räknas inte).
Kartan = områden där minst hälften av medlemmarna har lågväder, utjämnat och utan små fläckar (< ca 30 x 30 km).
Perioden delas i två halvor när läget tydligt ändras.

Dessutom observationer just nu (METAR, SMHI-synop med molnbas per lager och molnmängd, FMI-synop med sikt) jämförda med
modellen samma timme -> stammer/stammer inte. Manuella justeringar (granskning mot satellit/obs) i verktyg/lagvader_just.json.
Ut i R2: lagvader/index.json + lagvader/<DTG>_<HH>.bin.gz (lager: sannolikhet hela, första halvan, andra halvan, flaggor).
"""
import gzip, io, json, math, os, re, subprocess, sys, time, urllib.request
from datetime import datetime, timezone, timedelta
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from forhamta import SV_PARAM   # samma kodtabeller som förhämtningen

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B = "s3://modelltittaren-data/"
UA = {"User-Agent": "modelltittaren-lagvader (github.com/metvyer/modelltittaren)"}
FOT = 3.28084
UT = "ut/lagvader"; os.makedirs(UT, exist_ok=True)
NU = datetime.now(timezone.utc)
ENS = 30
MIN_CELLER = 36            # 36 rutor à 5 km = 900 km² ~ 30 x 30 km
GRANS = {"dag": (2000, 400), "mork": (5000, 1200), "hav": (300, 100)}


MS = "https://modelltittaren.metvyer.workers.dev/r2/"


def aws(*a):
    try: return subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)
    except FileNotFoundError:   # lokalt prov utan aws: läs via mellanservern
        if a[0] == "cp" and a[1].startswith(B):
            d = hamta(MS + a[1][len(B):], 60)
            if d: open(a[2], "wb").write(d); return subprocess.CompletedProcess(a, 0, "", "")
        return subprocess.CompletedProcess(a, 1, "", "ingen aws")


def hamta(url, tid=60):
    for f in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=tid) as r: return r.read()
        except Exception as e:
            print(f"  fel ({f + 1}) {url[:100]}: {e}", flush=True); time.sleep(4 * (f + 1))
    return None


# ---------------- Lambert (MEPS) ----------------
RAD = math.pi / 180; P0 = 63.3 * RAD; NL = math.sin(P0); RJ = 6371000.0
FL_ = math.cos(P0) * math.tan(math.pi / 4 + P0 / 2) ** NL / NL; RHO0 = RJ * FL_ / math.tan(math.pi / 4 + P0 / 2) ** NL


def fran_ruta(fx, fy):
    x = np.asarray(fx) * 2500.0 - 1060084.0; dy = RHO0 - (np.asarray(fy) * 2500.0 - 1332517.9)
    rho = np.sqrt(x * x + dy * dy); th = np.arctan2(x, dy)
    return (2 * np.arctan((RJ * FL_ / rho) ** (1 / NL)) - math.pi / 2) / RAD, 15 + th / NL / RAD


def ruta(lat, lon):
    rho = RJ * FL_ / math.tan(math.pi / 4 + lat * RAD / 2) ** NL; th = NL * (lon - 15) * RAD
    return (rho * math.sin(th) + 1060084.0) / 2500.0, (RHO0 - rho * math.cos(th) + 1332517.9) / 2500.0


def solhojd(lat, lon, t):
    """Solens höjd (grader), NOAA-förenklad - räcker för gränsen -6°."""
    d = (t - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400.0
    g = (357.529 + 0.98560028 * d) % 360; q = (280.459 + 0.98564736 * d) % 360
    L = (q + 1.915 * math.sin(g * RAD) + 0.020 * math.sin(2 * g * RAD)) % 360; e = 23.439 - 0.00000036 * d
    ra = math.atan2(math.cos(e * RAD) * math.sin(L * RAD), math.cos(L * RAD)) / RAD
    dek = math.asin(math.sin(e * RAD) * math.sin(L * RAD))
    gmst = (18.697374558 + 24.06570982441908 * d) % 24
    ha = (gmst * 15 + np.asarray(lon) - ra) * RAD
    la = np.asarray(lat) * RAD
    return np.arcsin(np.sin(la) * math.sin(dek) + np.cos(la) * math.cos(dek) * np.cos(ha)) / RAD


# ---------------- ensemblen ----------------
def las_index():
    if aws("cp", B + "ens/index.json", "ut/lv_ens.json").returncode: return None
    return json.load(open("ut/lv_ens.json", encoding="utf-8"))


def las_falt(dtg, v, t, ny, nx):
    fil = f"ut/lv_{v}_{t}.bin.gz"
    if aws("cp", f"{B}ens/{dtg}/{v}_{t}.bin.gz", fil).returncode: return None
    a = np.frombuffer(gzip.open(fil).read(), dtype=np.uint8)
    if a.size < ENS * ny * nx: return None
    T = np.asarray(SV_PARAM[v]["tabell"], dtype=np.float32); T = np.append(T, np.nan)   # 255 -> NaN
    k = a[:ENS * ny * nx].astype(np.int32); k[k >= len(T) - 1] = len(T) - 1
    return T[k].reshape(ENS, ny, nx)


def landandel(G):
    """MEPS land_area_fraction på översiktens rutnät (sparas i R2 första gången)."""
    fil = "ut/lv_land.npy"
    if not aws("cp", B + "lagvader/land.npy", fil).returncode:
        a = np.load(fil)
        if a.shape == (G["ny"], G["nx"]): return a
    kat = hamta("https://thredds.met.no/thredds/catalog/mepslatest/catalog.xml") or b""
    k = sorted(set(re.findall(rb"meps_det_2_5km_(\d{8}T\d{2})Z\.ncml", kat)))
    if not k: return np.ones((G["ny"], G["nx"]), np.float32)
    q = f"land_area_fraction[0][0][{G['y0']}:{G['s']}:{G['y1']}][{G['x0']}:{G['s']}:{G['x1']}]".replace("[", "%5B").replace("]", "%5D")
    d = hamta(f"https://thredds.met.no/thredds/dodsC/mepslatest/meps_det_2_5km_{k[-1].decode()}Z.ncml.ascii?{q}", 120)
    if not d: return np.ones((G["ny"], G["nx"]), np.float32)
    tal = [float(x) for rad in re.findall(r"\],\s*(.*)", d.decode()) for x in rad.split(",") if x.strip()]
    if len(tal) != G["ny"] * G["nx"]: print("  landandel: fel storlek", len(tal)); return np.ones((G["ny"], G["nx"]), np.float32)
    a = np.array(tal, np.float32).reshape(G["ny"], G["nx"]); np.save(fil, a); aws("cp", fil, B + "lagvader/land.npy"); return a


def utjamna(p, r=1):
    """Medel över (2r+1)^2 rutor (kanterna med de rutor som finns)."""
    ny, nx = p.shape; s = np.zeros_like(p); n = np.zeros_like(p)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            ys = slice(max(0, dy), ny + min(0, dy)); yd = slice(max(0, -dy), ny + min(0, -dy))
            xs = slice(max(0, dx), nx + min(0, dx)); xd = slice(max(0, -dx), nx + min(0, -dx))
            v = p[ys, xs]; ok = np.isfinite(v); s[yd, xd] += np.where(ok, v, 0); n[yd, xd] += ok
    return np.where(n > 0, s / np.maximum(n, 1), np.nan)


def ta_bort_sma(m, minst):
    """Tar bort sammanhängande områden (4-grannar) mindre än 'minst' rutor. Returnerar ny mask."""
    ny, nx = m.shape; lab = np.zeros(m.shape, np.int32); ut = m.copy(); nr = 0
    for y0 in range(ny):
        for x0 in range(nx):
            if not m[y0, x0] or lab[y0, x0]: continue
            nr += 1; stack = [(y0, x0)]; lab[y0, x0] = nr; celler = []
            while stack:
                y, x = stack.pop(); celler.append((y, x))
                for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= yy < ny and 0 <= xx < nx and m[yy, xx] and not lab[yy, xx]: lab[yy, xx] = nr; stack.append((yy, xx))
            if len(celler) < minst:
                for y, x in celler: ut[y, x] = False
    return ut


def period_sannolikhet(tlista, falt, lat, lon, hav, ref):
    """Andel medlemmar med lågväder minst halva tiden + andel mörka timmar per ruta."""
    lag = np.zeros((ENS,) + lat.shape, np.float32); mork = np.zeros(lat.shape, np.float32); n = 0
    for t in tlista:
        if t not in falt: continue
        sikt, bas = falt[t]; tid = ref + timedelta(hours=t)
        m = solhojd(lat, lon, tid) < -6; mork += m; n += 1
        vg = np.where(hav, GRANS["hav"][0], np.where(m, GRANS["mork"][0], GRANS["dag"][0]))
        bg = np.where(hav, GRANS["hav"][1], np.where(m, GRANS["mork"][1], GRANS["dag"][1]))
        lag += ((sikt < vg) | (bas < bg))   # NaN (inga moln / saknas) -> inte lågväder
    if not n: return None, None
    medl = lag / n >= 0.5
    return medl.mean(axis=0), mork / n


# ---------------- observationer ----------------
def obs_metar():
    d = hamta("https://aviationweather.gov/api/data/metar?bbox=54,4,72,33&format=json&hours=2")
    ut = []
    for m in (json.loads(d) if d else []):
        raw = m.get("rawOb", ""); vis = m.get("visib")
        try: v = 10000.0 if str(vis).endswith("+") or vis in ("10+", "6+") else float(str(vis).replace("+", "")) * 1609.34 if vis is not None else None
        except Exception: v = None
        mm = re.search(r" (\d{4}) ", " " + raw.split(" RMK")[0] + " ")
        if mm and re.match(r"^\d{4}$", mm.group(1)): v = float(mm.group(1)) if mm.group(1) != "9999" else 10000.0
        if "CAVOK" in raw: v = 10000.0
        tak = None
        for amt, h in re.findall(r" (BKN|OVC|VV)(\d{3}|///)", " " + raw):
            if h != "///": tak = int(h) * 100; break
        ut.append({"id": m.get("icaoId"), "kalla": "METAR", "harTak": True, "lat": m.get("lat"), "lon": m.get("lon"), "sikt": v, "tak": tak, "tid": m.get("obsTime"), "rad": raw})
    # senaste per flygplats
    sen = {}
    for o in ut:
        if o["id"] not in sen or (o["tid"] or 0) > (sen[o["id"]]["tid"] or 0): sen[o["id"]] = o
    return list(sen.values())


def smhi(par):
    d = hamta(f"https://opendata-download-metobs.smhi.se/api/version/1.0/parameter/{par}/station-set/all/period/latest-hour/data.json")
    ut = {}
    if not d: return ut
    for s in json.loads(d).get("station", []):
        v = s.get("value") or []
        if v and v[-1].get("value") not in (None, ""):
            try: ut[s["key"]] = (s["name"], s["latitude"], s["longitude"], float(v[-1]["value"]))
            except Exception: pass
    return ut


def obs_smhi():
    sikt = smhi(12); lag = [(smhi(28 + 2 * k), smhi(29 + 2 * k)) for k in range(4)]   # molnbas/molnmängd lager 1-4
    ut = []
    for key in set(sikt) | set(lag[0][0]):
        namn, la, lo = (sikt.get(key) or lag[0][0].get(key))[:3]
        tak = None
        for bas, mang in lag:
            if key in bas and key in mang and mang[key][3] >= 5 and mang[key][3] <= 9:   # BKN eller mer (oktas; 9 = skymd sikt)
                tak = bas[key][3] * FOT; break
        ut.append({"id": namn, "kalla": "SYNOP SMHI", "lat": la, "lon": lo, "sikt": sikt[key][3] if key in sikt else None, "tak": tak, "harTak": key in lag[0][0]})
    return ut


def obs_fmi():
    t1 = NU.replace(minute=0, second=0, microsecond=0); t0 = t1 - timedelta(minutes=20)
    d = hamta(f"https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::observations::weather::multipointcoverage"
              f"&bbox=19,59,32,71&starttime={t0:%Y-%m-%dT%H:%M:%SZ}&endtime={t1:%Y-%m-%dT%H:%M:%SZ}&timestep=10&parameters=vis", 90)
    if not d: return []
    s = d.decode("utf-8", "replace"); ut = []
    namn = re.findall(r'<gml:name>([^<]+)</gml:name>', s); pos = re.findall(r"<gml:pos>([\d.]+) ([\d.]+)\s*</gml:pos>", s)
    P = re.search(r"<gmlcov:positions>(.*?)</gmlcov:positions>", s, re.S); V = re.search(r"<gml:doubleOrNilReasonTupleList>(.*?)</gml:doubleOrNilReasonTupleList>", s, re.S)
    if not P or not V: return []
    pl = [l.split() for l in P.group(1).strip().splitlines() if l.strip()]; vl = [l.split() for l in V.group(1).strip().splitlines() if l.strip()]
    sen = {}
    for p, v in zip(pl, vl):
        try: k = (p[0], p[1]); val = float(v[0])
        except Exception: continue
        if math.isfinite(val): sen[k] = val
    for (la, lo), v in sen.items():
        ut.append({"id": next((n for n, ps in zip(namn, pos) if ps == (la, lo)), "FMI"), "kalla": "SYNOP FMI", "lat": float(la), "lon": float(lo), "sikt": v, "tak": None, "harTak": False})
    return ut


def main():
    I = las_index()
    if not I: print("Ingen ensembleöversikt i R2."); return 1
    dtg = I["dtg"]; ref = datetime.strptime(dtg, "%Y%m%dT%HZ").replace(tzinfo=timezone.utc)
    G = {k: I[k] for k in ("y0", "y1", "x0", "x1", "s")}; G["ny"] = (G["y1"] - G["y0"]) // G["s"] + 1; G["nx"] = (G["x1"] - G["x0"]) // G["s"] + 1
    FX, FY = np.meshgrid(G["x0"] + G["s"] * np.arange(G["nx"]), G["y0"] + G["s"] * np.arange(G["ny"]))
    lat, lon = fran_ruta(FX.astype(float), FY.astype(float))
    vatten = landandel(G) < 0.5
    # bara stora sammanhängande vatten räknas som hav (sjöar, även Ladoga/Vänern, får landets gränser)
    hav = ta_bort_sma(vatten, 3000)
    print(f"Lågväder: körning {dtg}, {G['ny']} x {G['nx']} rutor, hav {hav.mean() * 100:.0f} %", flush=True)
    # perioder: från den pågående 6-timmarsperioden och framåt, så långt översikten räcker (+36 h)
    start = NU.replace(minute=0, second=0, microsecond=0); start -= timedelta(hours=start.hour % 6)
    perioder = []
    p = start
    while (p + timedelta(hours=6) - ref).total_seconds() / 3600 <= max(I["tider"]):
        perioder.append(p); p += timedelta(hours=6)
    behov = sorted({int((p - ref).total_seconds() // 3600) + h for p in perioder for h in range(7)} & set(I["tider"]))
    falt = {}
    for t in behov:
        s_ = las_falt(dtg, "sikt", t, G["ny"], G["nx"]); b_ = las_falt(dtg, "bas", t, G["ny"], G["nx"])
        if s_ is not None and b_ is not None: falt[t] = (s_, b_)
    print(f"  {len(falt)} timmar inlästa", flush=True)
    # manuella justeringar (granskningen) - per periodstart "YYYY-MM-DDTHHZ"
    just = {}
    try: just = json.load(open(os.path.join(os.path.dirname(__file__), "lagvader_just.json"), encoding="utf-8"))
    except Exception: pass
    index = {"skapad": NU.strftime("%Y-%m-%dT%H:%MZ"), "dtg": dtg, "rutnat": G, "granser": GRANS, "perioder": [], "obs": [],
             "regel": "minst hälften av medlemmarna, minst halva tiden; områden < ca 30 x 30 km borttagna"}
    for p in perioder:
        t0 = int((p - ref).total_seconds() // 3600); tl = [t for t in range(t0, t0 + 7) if t >= 0]
        hel, mork = period_sannolikhet(tl, falt, lat, lon, hav, ref)
        if hel is None: continue
        h1, _ = period_sannolikhet([t for t in tl if t <= t0 + 3], falt, lat, lon, hav, ref)
        h2, _ = period_sannolikhet([t for t in tl if t >= t0 + 3], falt, lat, lon, hav, ref)
        m = [ta_bort_sma(utjamna(x) >= 0.5, MIN_CELLER) if x is not None else np.zeros(lat.shape, bool) for x in (hel, h1, h2)]
        uni = (m[1] | m[2]).sum(); skill = (m[1] ^ m[2]).sum()
        delad = bool(uni > 150 and skill / max(uni, 1) > 0.35)
        lager = [np.clip(np.round(np.nan_to_num(utjamna(x) if x is not None else np.zeros(lat.shape)) * 100), 0, 100).astype(np.uint8) for x in (hel, h1, h2)]
        for k in range(3): lager[k][~m[k]] = np.minimum(lager[k][~m[k]], 49)   # utanför kvarvarande områden < 50 %
        flagg = ((mork >= 0.5).astype(np.uint8) | (hav.astype(np.uint8) << 1))
        namn = f"{dtg}_{p:%d%H}.bin.gz"
        with gzip.open(os.path.join(UT, namn), "wb", compresslevel=6) as f: f.write(b"".join(x.tobytes() for x in lager + [flagg]))
        nyckel = p.strftime("%Y-%m-%dT%HZ")
        index["perioder"].append({"fran": nyckel, "till": (p + timedelta(hours=6)).strftime("%Y-%m-%dT%HZ"), "fil": namn, "delad": delad,
                                  "andel": round(float(m[0].mean()) * 100, 1), "morkAndel": round(float((mork >= 0.5).mean()) * 100), "just": just.get(nyckel, [])})
        print(f"  {nyckel}: {m[0].sum()} rutor lågväder, {'delad' if delad else 'odelad'} ({skill}/{uni})", flush=True)
    # observationer just nu mot modellen samma timme
    tn = int(round((NU - ref).total_seconds() / 3600))
    obs = obs_metar() + obs_smhi() + obs_fmi()
    if tn not in falt and tn in I["tider"]:
        s_ = las_falt(dtg, "sikt", tn, G["ny"], G["nx"]); b_ = las_falt(dtg, "bas", tn, G["ny"], G["nx"])
        if s_ is not None and b_ is not None: falt[tn] = (s_, b_)
    if tn in falt:
        modell, _ = period_sannolikhet([tn], falt, lat, lon, hav, ref)
        for o in obs:
            if o.get("lat") is None or o.get("lon") is None: continue
            fx, fy = ruta(o["lat"], o["lon"]); ix = int(round((fx - G["x0"]) / G["s"])); iy = int(round((fy - G["y0"]) / G["s"]))
            if not (0 <= ix < G["nx"] and 0 <= iy < G["ny"]): continue
            mork = bool(solhojd(o["lat"], o["lon"], NU) < -6)   # stationerna står på land -> land-gränserna
            vg, bg = GRANS["mork" if mork else "dag"]
            lagO = (o["sikt"] is not None and o["sikt"] < vg) or (o["tak"] is not None and o["tak"] < bg)
            if o["sikt"] is None and o["tak"] is None: continue
            o.update({"obsLag": bool(lagO), "modProc": int(round(float(modell[iy, ix]) * 100)), "mork": bool(mork)})
            o["stammer"] = bool(bool(lagO) == bool(modell[iy, ix] >= 0.5))
            if not lagO and o.get("harTak") is False: o["stammer"] = None   # bara sikt mätt och den är bra -> molnbasen okänd
            o.pop("tid", None)
            index["obs"].append(o)
        index["obsTid"] = NU.strftime("%Y-%m-%dT%H:%MZ"); index["obsModellTid"] = (ref + timedelta(hours=tn)).strftime("%Y-%m-%dT%HZ")
        ok = sum(1 for o in index["obs"] if o["stammer"]); print(f"  obs: {len(index['obs'])} st, {ok} stämmer", flush=True)
    json.dump(index, open(os.path.join(UT, "index.json"), "w", encoding="utf-8"), ensure_ascii=False)
    if os.environ.get("TORR"): print("TORR: laddar inte upp"); return 0
    for f in os.listdir(UT):
        if f.endswith(".bin.gz"): aws("cp", os.path.join(UT, f), B + "lagvader/" + f, "--content-type", "application/octet-stream")
    aws("cp", os.path.join(UT, "index.json"), B + "lagvader/index.json", "--content-type", "application/json")
    # gamla periodfiler bort (behåll ett dygn)
    r = aws("ls", B + "lagvader/")
    for rad in r.stdout.splitlines():
        f = rad.split()[-1]
        if f.endswith(".bin.gz") and f[:12] < (NU - timedelta(hours=30)).strftime("%Y%m%dT%HZ"): aws("rm", B + "lagvader/" + f)
    print("Klart", flush=True); return 0


if __name__ == "__main__":
    sys.exit(main())
