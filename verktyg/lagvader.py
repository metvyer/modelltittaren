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


MIN_EGEN_TID = 60   # 2/12: bara bitar >= ca 1500 km² (60 rutor à 5 km) kan få egen tid
EGEN_UTANFOR = 0.2  # timmar då högst 20 % av biten har lågväder räknas som "utanför" bitens tid
MAX_EGEN_TID = 3


def komponenter(m):
    """Sammanhängande områden (4-grannar) i masken -> lista av listor med (y, x)."""
    ny, nx = m.shape; sedd = np.zeros(m.shape, bool); ut = []
    for y0, x0 in zip(*np.nonzero(m)):
        if sedd[y0, x0]: continue
        stack = [(y0, x0)]; sedd[y0, x0] = True; celler = []
        while stack:
            y, x = stack.pop(); celler.append((y, x))
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < ny and 0 <= xx < nx and m[yy, xx] and not sedd[yy, xx]: sedd[yy, xx] = True; stack.append((yy, xx))
        ut.append(celler)
    return ut


MIN_TIMMAR = 2   # 2/12 kväll (Jakob): en medlem har lågväder i perioden om det gäller minst 2 timmar


def timmar_lag(tlista, falt, lat, lon, hav, ref):
    """Per timme: (lag[medlem, y, x] bool, mörk[y, x] bool) med den timmens gränser (dager/mörker/hav)."""
    ut = []
    for t in tlista:
        if t not in falt: continue
        sikt, bas = falt[t]; m = solhojd(lat, lon, ref + timedelta(hours=t)) < -6
        vg = np.where(hav, GRANS["hav"][0], np.where(m, GRANS["mork"][0], GRANS["dag"][0]))
        bg = np.where(hav, GRANS["hav"][1], np.where(m, GRANS["mork"][1], GRANS["dag"][1]))
        ut.append((t, (sikt < vg) | (bas < bg), m))   # NaN (inga moln / saknas) -> inte lågväder
    return ut


def period_falt(tim, n_medl=ENS):
    """Sannolikhet (andel medlemmar med lågväder minst MIN_TIMMAR timmar, eller alla timmar om perioden är kortare)
    + andel av dessa medlemmar som har lågväder i dagertimmar respektive mörkertimmar."""
    if not tim: return None, None, None
    krav = min(MIN_TIMMAR, len(tim))
    antal = sum(l.astype(np.int16) for _, l, _ in tim)
    dag = sum((l & ~m[None]).astype(np.int16) for _, l, m in tim); mork = sum((l & m[None]).astype(np.int16) for _, l, m in tim)
    medl = antal >= krav
    p = medl.mean(axis=0)
    n = np.maximum(medl.sum(axis=0), 1)
    return p, (medl & (dag > 0)).sum(axis=0) / n, (medl & (mork > 0)).sum(axis=0) / n


# 4/12 (Jakob "Kör"): fler lager per ruta till hovringen - VARFÖR beräkningen landade som den gjorde.
EXTRA_LAGER = ["siktAndel", "basAndel", "siktMed", "basMed", "sikt10", "sikt90", "bas10", "bas90", "timmar"] + [f"h{k}" for k in range(7)]
def _kod_m(a, steg):   # meter/fot -> uint8 i steg (0 = 0, 254 = tak), 255 = saknas/inga moln
    u = np.full(a.shape, 255, np.uint8); ok = np.isfinite(a); u[ok] = np.clip(np.round(a[ok] / steg), 0, 254).astype(np.uint8); return u
def extra_falt(tim, falt):
    """Per ruta: andel medlemmar (med lågväder) där sikten resp. molnbasen ger lågvädret, median och 10/90-percentil av
    medlemmarnas lägsta sikt/molnbas i perioden, medianantal lågvädertimmar och andel medlemmar med lågväder per timme."""
    if not tim: return None
    lag = np.stack([l for _, l, _ in tim])                       # [timme, medlem, y, x]
    sikt = np.stack([falt[t][0] for t, _, _ in tim]); bas = np.stack([falt[t][1] for t, _, _ in tim])
    antal = lag.sum(axis=0); medl = antal >= min(MIN_TIMMAR, len(tim)); n = np.maximum(medl.sum(axis=0), 1)
    # vilket villkor slog till: jämför mot den timmens gräns (lag = sikt<vg | bas<bg) - sikt/bas som ensamt låga
    # räknas via "lägsta i perioden under ungefär gränsen" -> enklare: andel medlemmar vars lägsta sikt resp. bas är lägst
    # relativt gränsen. Vi använder i stället direkt: medlemmen har någon lågvädertimme där sikten (resp. basen) är låg.
    with np.errstate(invalid="ignore"):
        msikt = np.nanmin(np.where(np.isfinite(sikt), sikt, np.inf), axis=0); msikt[np.isinf(msikt)] = np.nan
        mbas = np.nanmin(np.where(np.isfinite(bas), bas, np.inf), axis=0); mbas[np.isinf(mbas)] = np.nan
    return {"lag": lag, "sikt": sikt, "bas": bas, "medl": medl, "n": n, "antal": antal, "msikt": msikt, "mbas": mbas}
def extra_lager(E_, vg_t, bg_t):
    """vg_t/bg_t: gränserna per timme [timme, y, x] -> lista med uint8-lager i EXTRA_LAGER-ordning."""
    lag, sikt, bas, medl, n, antal = E_["lag"], E_["sikt"], E_["bas"], E_["medl"], E_["n"], E_["antal"]
    with np.errstate(invalid="ignore"):
        s_lag = (lag & (sikt < vg_t[:, None])).any(axis=0); b_lag = (lag & (bas < bg_t[:, None])).any(axis=0)
    sA = np.round(100 * (s_lag & medl).sum(axis=0) / n).astype(np.uint8); bA = np.round(100 * (b_lag & medl).sum(axis=0) / n).astype(np.uint8)
    ingen = medl.sum(axis=0) == 0; sA[ingen] = 255; bA[ingen] = 255
    pc = lambda a, q: np.nanpercentile(a, q, axis=0) if np.isfinite(a).any() else np.full(a.shape[1:], np.nan)
    with np.errstate(invalid="ignore"), __import__("warnings").catch_warnings():
        __import__("warnings").simplefilter("ignore")
        ms, mb = E_["msikt"], E_["mbas"]
        ut = [sA, bA, _kod_m(pc(ms, 50), 50), _kod_m(pc(mb, 50), 50), _kod_m(pc(ms, 10), 50), _kod_m(pc(ms, 90), 50), _kod_m(pc(mb, 10), 50), _kod_m(pc(mb, 90), 50)]
        tm = np.where(medl, antal, np.nan).astype(float); tmed = np.nanmedian(tm, axis=0)
    ut.append(np.where(np.isfinite(tmed), np.round(tmed), 255).astype(np.uint8))
    for k in range(7): ut.append(np.round(100 * lag[k].mean(axis=0)).astype(np.uint8) if k < lag.shape[0] else np.full(medl.shape[1:], 255, np.uint8))
    return ut


def i_polygon(lat, lon, poly):
    """Vilka rutor (lat/lon-matriser) ligger i polygonen [[lat, lon], ...] (strålmetoden)."""
    inne = np.zeros(lat.shape, bool); n = len(poly)
    for i in range(n):
        y1, x1 = poly[i]; y2, x2 = poly[(i + 1) % n]
        kors = ((y1 > lat) != (y2 > lat)) & (lon < (x2 - x1) * (lat - y1) / ((y2 - y1) if y2 != y1 else 1e-9) + x1)
        inne ^= kors
    return inne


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
    # perioder (2/12 kväll, Jakob): första perioden från närmaste jämna timme fram till nästa 6-timmarsgräns
    # (t.ex. 14-18Z; det som redan passerat släpps), sedan 6-timmarsperioder så långt översikten räcker (+36 h).
    start = (NU + timedelta(minutes=20)).replace(minute=0, second=0, microsecond=0)
    if start.hour % 2: start += timedelta(hours=1)
    perioder = []; p = start
    while True:
        slut = p.replace(hour=0) + timedelta(hours=(p.hour // 6 + 1) * 6)
        if (slut - ref).total_seconds() / 3600 > max(I["tider"]): break
        perioder.append((p, slut)); p = slut
    behov = sorted({int((t - ref).total_seconds() // 3600) + h for a_, b_ in perioder for t in [a_] for h in range(int((b_ - a_).total_seconds() // 3600) + 1)} & set(I["tider"]))
    falt = {}
    for t in behov:
        s_ = las_falt(dtg, "sikt", t, G["ny"], G["nx"]); b_ = las_falt(dtg, "bas", t, G["ny"], G["nx"])
        if s_ is not None and b_ is not None: falt[t] = (s_, b_)
    print(f"  {len(falt)} timmar inlästa", flush=True)
    # observationer just nu (används både som rättning av första perioden och som prickar)
    obs = obs_metar() + obs_smhi() + obs_fmi()
    for o in obs:
        if o.get("lat") is None or o.get("lon") is None or (o["sikt"] is None and o["tak"] is None): o["ok"] = False; continue
        mork_ = bool(solhojd(o["lat"], o["lon"], NU) < -6); vg, bg = GRANS["mork" if mork_ else "dag"]
        o["ok"] = True; o["mork"] = mork_
        o["obsLag"] = bool((o["sikt"] is not None and o["sikt"] < vg) or (o["tak"] is not None and o["tak"] < bg))
        o["sakert"] = o["obsLag"] or o.get("harTak") is not False   # bra sikt men ingen molnbasmätning = osäkert
    obsok = [o for o in obs if o["ok"] and o["sakert"]]
    # manuella justeringar (granskningen): {"fran": .., "till": .., "typ": lagg_till/ta_bort, "polygon": .., "motivering": ..}
    just = []
    try:
        J = json.load(open(os.path.join(os.path.dirname(__file__), "lagvader_just.json"), encoding="utf-8"))
        for k, lst in J.items():
            for j in lst:
                f = datetime.strptime(j.get("fran", k), "%Y-%m-%dT%HZ").replace(tzinfo=timezone.utc)
                t_ = datetime.strptime(j["till"], "%Y-%m-%dT%HZ").replace(tzinfo=timezone.utc) if j.get("till") else f + timedelta(hours=6)
                just.append({**j, "_f": f, "_t": t_})
    except Exception as e: print("  justeringar:", e)
    index = {"skapad": NU.strftime("%Y-%m-%dT%H:%MZ"), "dtg": dtg, "rutnat": G, "granser": GRANS, "perioder": [], "obs": [],
             "regel": f"minst hälften av medlemmarna har lågväder minst {MIN_TIMMAR} timmar; områden < ca 30 x 30 km borttagna"}
    km = lambda la1, lo1, la2, lo2: 111.2 * np.hypot(la2 - la1, (lo2 - lo1) * np.cos(np.radians((la1 + la2) / 2)))
    for nr, (p, slut) in enumerate(perioder):
        t0 = int((p - ref).total_seconds() // 3600); t1 = int((slut - ref).total_seconds() // 3600)
        tim = timmar_lag([t for t in range(t0, t1 + 1) if t >= 0], falt, lat, lon, hav, ref)
        pr, dagA, morkA = period_falt(tim)
        if pr is None: continue
        try:   # 4/12: extra lager till hovringen (gränserna per timme som i timmar_lag)
            Ex = extra_falt(tim, falt); vg_t = []; bg_t = []
            for t_, _, m_ in tim:
                vg_t.append(np.where(hav, GRANS["hav"][0], np.where(m_, GRANS["mork"][0], GRANS["dag"][0])))
                bg_t.append(np.where(hav, GRANS["hav"][1], np.where(m_, GRANS["mork"][1], GRANS["dag"][1])))
            extra = extra_lager(Ex, np.stack(vg_t), np.stack(bg_t)); timlista = [int(t_) for t_, _, _ in tim][:7]
        except Exception as ex_:
            print("  extra lager:", ex_, flush=True); extra = None; timlista = []
        pr = utjamna(pr); rattat = []
        # automatisk rättning mot observationerna - bara första perioden (observationerna gäller nu).
        # Mjuk analys (Cressman-likt): varje säker station drar sannolikheten mot 1 (lågväder) eller 0 med en vikt som
        # avtar med avståndet (gauss, ca 40 km). Långt från stationer ändras inget. Ger släta områden i stället för ringar.
        if nr == 0 and obsok:
            sw = np.zeros(lat.shape); sv = np.zeros(lat.shape); mm_ = np.zeros(lat.shape); md_ = np.zeros(lat.shape)
            for o in obsok:
                d = km(o["lat"], o["lon"], lat, lon); w = np.exp(-(d / 50.0) ** 2); w[d > 150] = 0
                sw += w; sv += w * (1.0 if o["obsLag"] else 0.0)
                if o["obsLag"]: (mm_ if o["mork"] else md_)[:] += w
            # full vikt först när ungefär två stationer säger samma sak - en ensam station drar bara halvvägs.
            # Stationerna står på land: över hav (havsgränserna) ändras inget.
            vikt = np.where(hav, 0.0, np.clip(sw / 1.6, 0, 1)); obsv = np.where(sw > 1e-6, sv / np.maximum(sw, 1e-6), 0)
            ny_pr = (1 - vikt) * pr + vikt * obsv
            skillnad = (ny_pr >= 0.5) != (pr >= 0.5)
            morkA = np.where(skillnad & (ny_pr >= 0.5), np.maximum(morkA, (mm_ > md_).astype(float)), morkA)
            dagA = np.where(skillnad & (ny_pr >= 0.5), np.maximum(dagA, (md_ >= mm_).astype(float)), dagA)
            pr = np.where(hav, pr, utjamna(ny_pr))   # 5/12: utjämningen får inte sprida landets obs-rättning ut på havet
            for o in obsok:
                fx, fy = ruta(o["lat"], o["lon"]); ix = int(round((fx - G["x0"]) / G["s"])); iy = int(round((fy - G["y0"]) / G["s"]))
                if 0 <= ix < G["nx"] and 0 <= iy < G["ny"] and skillnad[iy, ix]: rattat.append(o["id"])
        # manuella justeringar som överlappar perioden
        mot = []
        for j in just:
            if j["_t"] <= p or j["_f"] >= slut or not j.get("polygon"): continue
            inne = i_polygon(lat, lon, j["polygon"])
            # 5/12: "lägg till" gäller bara land - motiveringen bygger på landstationer och havet har egna (hårdare)
            # gränser, annars blev det en havsfärgad ring runt t.ex. Gotland
            if j.get("typ") != "ta_bort": inne = inne & ~hav
            if j.get("typ") == "ta_bort": pr = np.where(inne, 0.0, pr)
            else:
                pr = np.where(inne, np.maximum(pr, 0.8), pr)
                mm = solhojd(lat, lon, p + (slut - p) / 2) < -6
                morkA = np.where(inne & (morkA + dagA == 0), mm.astype(float), morkA); dagA = np.where(inne & (morkA + dagA == 0), (~mm).astype(float), dagA)
            if j.get("motivering"): mot.append(j["motivering"])
        mask = ta_bort_sma(pr >= 0.5, MIN_CELLER)
        mask = ~ta_bort_sma(~mask, MIN_CELLER)   # fyll även små hål
        mask &= ~(hav & (pr < 0.5))   # 5/12: ... men inte ut på havet (gav en havsfärgad ring runt Gotland)
        if nr == 0: forsta = mask
        hel = np.clip(np.round(np.nan_to_num(pr) * 100), 0, 100).astype(np.uint8); hel[~mask] = np.minimum(hel[~mask], 49); hel[mask] = np.maximum(hel[mask], 50)
        flagg = ((dagA >= 0.5).astype(np.uint8) | ((morkA >= 0.5).astype(np.uint8) << 1) | (hav.astype(np.uint8) << 2))
        # 2/12 kväll (Jakob): inga tidslinjer. I stället får en avskild bit (sammanhängande område) en egen tid om
        # lågvädret där tydligt ligger i en kortare del av perioden; annars gäller hela perioden (ingen etikett).
        tim_f = [(t, utjamna(l.mean(axis=0)) >= 0.5) for t, l, m in tim]
        etiketter = []
        if len(tim_f) > 2:
            for celler in sorted(komponenter(mask), key=len, reverse=True):
                if len(celler) < MIN_EGEN_TID: break
                ys, xs = np.array([c[0] for c in celler]), np.array([c[1] for c in celler])
                andel = [float(q[ys, xs].mean()) for _, q in tim_f]
                akt = [k for k, a_ in enumerate(andel) if a_ > EGEN_UTANFOR]
                if not akt: continue
                ta, tb = tim_f[akt[0]][0], tim_f[akt[-1]][0]
                if tb - ta > (t1 - t0) - 1: continue   # fönstret måste vara minst 1 h kortare än perioden
                # 14/12 (Jakob rapport 20): en bit som bara slog till i periodens sista timme fick "06–07Z" i en 00–06-karta
                if tb == ta:
                    if ta < t1: tb = ta + 1
                    else: ta = tb - 1
                # etiketten på den ruta i biten som ligger närmast bitens tyngdpunkt
                k_ = int(np.argmin((ys - ys.mean()) ** 2 + (xs - xs.mean()) ** 2))
                etiketter.append({"ix": int(xs[k_]), "iy": int(ys[k_]), "text": f"{(ref + timedelta(hours=ta)):%H}–{(ref + timedelta(hours=tb)):%H}Z", "rutor": len(celler)})
                if len(etiketter) >= MAX_EGEN_TID: break
        namn = f"{dtg}_{p:%d%H}.bin.gz"
        lager_ut = [hel, flagg] + (extra or [])
        with gzip.open(os.path.join(UT, namn), "wb", compresslevel=6) as f: f.write(b"".join(x.tobytes() for x in lager_ut))
        index["perioder"].append({"fran": p.strftime("%Y-%m-%dT%HZ"), "till": slut.strftime("%Y-%m-%dT%HZ"), "fil": namn, "version": 3 if extra else 2,
                                  "lager": ["sannolikhet", "flaggor"] + (EXTRA_LAGER if extra else []), "timmar": [(ref + timedelta(hours=t_)).strftime("%H") for t_ in timlista],
                                  "kod": "siktMed/sikt10/sikt90: steg 50 m, basMed/bas10/bas90: steg 50 ft, 255 = saknas/inga moln; andelar i %, 255 = ingen medlem; timmar = medianantal; h0..h6 = % medlemmar per timme",
                                  "andel": round(float(mask.mean()) * 100, 1), "linjer": [], "etiketter": etiketter,
                                  "rattatObs": rattat, "just": mot})
        print(f"  {p:%d %H}-{slut:%H}Z: {mask.sum()} rutor, egna tider {[e["text"] for e in etiketter]}, obs-rättat {len(rattat)}, manuellt {len(mot)}", flush=True)
    # observationer just nu mot modellen samma timme (prickarna)
    tn = int(round((NU - ref).total_seconds() / 3600))
    if tn not in falt and tn in I["tider"]:
        s_ = las_falt(dtg, "sikt", tn, G["ny"], G["nx"]); b_ = las_falt(dtg, "bas", tn, G["ny"], G["nx"])
        if s_ is not None and b_ is not None: falt[tn] = (s_, b_)
    forsta = locals().get("forsta")
    if tn in falt:
        tim = timmar_lag([tn], falt, lat, lon, hav, ref); modell = tim[0][1].mean(axis=0)
        for o in obs:
            if not o["ok"]: continue
            fx, fy = ruta(o["lat"], o["lon"]); ix = int(round((fx - G["x0"]) / G["s"])); iy = int(round((fy - G["y0"]) / G["s"]))
            if not (0 <= ix < G["nx"] and 0 <= iy < G["ny"]): continue
            o["modProc"] = int(round(float(modell[iy, ix]) * 100))
            # stämmer = observationen mot den färdiga kartan för första perioden (modellen + rättningen); modProc = rå modell
            kart = bool(forsta[iy, ix]) if forsta is not None else bool(modell[iy, ix] >= 0.5)
            o["stammer"] = bool(o["obsLag"] == kart) if o["sakert"] else None
            for k in ("tid", "ok", "sakert"): o.pop(k, None)
            index["obs"].append(o)
        index["obsTid"] = NU.strftime("%Y-%m-%dT%H:%MZ"); index["obsModellTid"] = (ref + timedelta(hours=tn)).strftime("%Y-%m-%dT%HZ")
        okn = sum(1 for o in index["obs"] if o["stammer"]); print(f"  obs: {len(index['obs'])} st, {okn} stämmer med modellen", flush=True)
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
