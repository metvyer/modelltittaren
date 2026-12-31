#!/usr/bin/env python3
"""Modelltittaren - forhamtning av tid-hojd for de forvalda flygplatserna.

Kors av GitHub Actions (.github/workflows/forhamta.yml) var 10:e minut.
Finns en ny komplett MEPS-korning (meps_det_2_5km) pa thredds.met.no hamtas
samma data som sidan sjalv hamtar for en punkt - upp till TOPP_FL (FL450), alla
timmar och vinden - och sparas som en fil per punkt:

    forhamtat/th/<DTG>/<iy>_<ix>.json  =  {"static": text, "bitar": [[a, b, etikett, text], ...]}
    forhamtat/th/index.json            =  {"dtg": ..., "nt": ..., "klar": ..., "punkter": {"iy:ix": fil}}

Texterna ar thredds egna ascii-svar, sa sidan laser dem med samma kod som nar
den hamtar sjalv (laggIn). Bara senaste korningen sparas.

Varv 2 (argument "tq", NYTT 19/11 em): lagger till temperatur + fukt pa modellnivaer
i samma filer (bitar med etikett "T..."), se TQ_DELAR.

Data fran MET Norway (thredds.met.no), CC BY 4.0. Bara standardbiblioteket.
Ett anrop i taget, mjuk vantan vid 429/5xx, identifierande User-Agent.
"""
import json, math, os, re, shutil, sys, time, urllib.error, urllib.request
from datetime import datetime, timedelta, timezone

BAS = os.environ.get("MT_BAS", "https://thredds.met.no/thredds/dodsC/mepslatest/")   # MT_BAS: bara for test
FIL = lambda dtg: "meps_det_2_5km_" + dtg + ".ncml"
UA = "Modelltittaren-forhamtning (github.com/metvyer/modelltittaren)"
INTERVALL, SOK_TIMMAR, KRAV_TIDER, BIT = 3, 15, 67, 24
NIV, NTRYCK, NIS = 65, 13, 10
VIND_DT, VIND_DK = 3, 2
YTA = ["surface_air_pressure", "air_temperature_2m", "relative_humidity_2m", "wind_speed", "wind_direction",
       "wind_speed_of_gust", "visibility_in_air", "precipitation_amount_acc", "precipitation_type", "cloud_area_fraction"]
# Hamtas i den har ordningen (Jakobs prioritet 17/11). Samma platser som PUNKTER i index.html.
PUNKTER = [
    ("Kallinge (Ronneby)", "ESDF", 56.2667, 15.265), ("Malmen", "ESCF", 58.3978, 15.5228), ("Såtenäs", "ESIB", 58.4264, 12.7144),
    ("Kallax", "ESPA", 65.5438, 22.122), ("Vidsel", "ESPE", 65.8753, 20.15), ("Uppsala", "ESCM", 59.8973, 17.5886),
    ("Visby", "ESSV", 57.6628, 18.3462), ("Sturup", "ESMS", 55.5363, 13.3762), ("Arlanda", "ESSA", 59.6519, 17.9186),
    ("Landvetter", "ESGG", 57.6628, 12.2798), ("Hagshult", "ESMV", 57.2922, 14.1372), ("Karlsborg", "ESIA", 58.5138, 14.5071)]
# NYTT 21/11 - PARVIS HAMTNING (matprov Q): thredds vagrar samma variabel tva ganger i en fraga, men kostnaden
# sitter i uppackningen av faltet, inte i antalet punkter. En "ruta" med steg = avstandet mellan tva orter ger
# exakt de tva orterna (+ tva skraphorn) till ungefar samma tid som en ort. Svaret delas sedan upp i ett
# vanligt enpunktssvar per ort (dela_par), sa sidan laser det som forut. Kalmar kom med "gratis" (par med Visby).
# 22/11 (Jakob): Kalmar ut, Karlsborg ESIA in. Paren omgjorda (avstandet spelar ingen roll for kostnaden).
PAR = [("ESDF", "ESMS"), ("ESIB", "ESIA"), ("ESPA", "ESPE"), ("ESCM", "ESSA"), ("ESSV", "ESCF"), ("ESGG", "ESMV")]
# 11/12 (Jakob "Kor") - GITTER: varje par hamtas som ett helt gitter (rader x kolumner med jamna steg) som gar exakt
# genom bada flygplatserna. Matt 11/12: 198 punkter tar lika lang tid i thredds som 9 (ca 55 s per bit) - kostnaden
# sitter i uppackningen av faltet, inte i antalet punkter. Gittren ar valda (ILP) sa att alla Jakobs 43 onskepunkter
# (bilderna Punkter.png + 8 nya 11/12) har en gitterpunkt inom 20 km. Flygplatserna sparas som forut (grenen data ->
# github.io); ovriga gitterpunkter (ca 650, ca 200 MB) laggs i GITTER_UT och laddas upp till R2 (thg/<DTG>/), sidan
# laser dem via mellanservern. (par, rader iy, kolumner ix) i MEPS-rutnatet.
GITTER = [
    (('ESDF', 'ESMS'), [171, 187, 203, 219, 235, 251, 267, 283], [287, 311, 335, 359, 383, 407, 431, 455, 479, 503, 527, 551]),
    (('ESCF', 'ESPA'), [315, 340, 365, 390, 415, 440, 465, 490, 515, 540, 565, 590, 615, 640, 665, 690, 715, 740], [436, 453, 470, 487, 504, 521, 538, 555, 572, 589, 606]),
    (('ESIB', 'ESSA'), [317, 372, 427, 482, 537, 592, 647], [371, 388, 405, 422, 439, 456, 473, 490, 507, 524]),
    (('ESPE', 'ESGG'), [145, 168, 191, 214, 237, 260, 283, 306, 329, 352, 375, 398, 421, 444, 467, 490, 513, 536, 559, 582, 605, 628, 651, 674, 697, 720], [359, 412, 465, 518, 571, 624]),
    (('ESCM', 'ESMV'), [265, 324, 383], [324, 403, 482]),
    (('ESSV', 'ESIA'), [248, 266, 284, 302, 320, 338, 356, 374, 392, 410], [348, 361, 374, 387, 400, 413, 426, 439, 452, 465, 478, 491, 504]),
]
GITTER_UT = os.environ.get("GITTER_UT", "gitterut")
# Molnen och vinden pa modellnivaer hamtas upp till TOPP_FL (det tunga). Tryckytor och
# isbildning hamtas hela vagen (litet). Valjer man hogre topp pa sidan hamtar den sjalv resten.
TOPP_FL = 450   # 18/11: tillbaka till FL450 (FL200 sparade lite tid)
# NYTT 19/11 em - VARV 2: temperatur + fukt pa ALLA modellnivaer upp till TOPP_FL (full upplosning i hojdled,
# Jakobs val). Timvis +3..+23 (de forsta timmarna har passerat nar korningen ar klar), var 3:e timme +24..+45.
# Matt 19/11: T+q kostar ca 4 s per timme och ort -> varv 2 ca 20 min for 11 orter.
TQ_DELAR = [(3, 23, 1), (24, 45, 3)]   # (fran, till, steg)
TQ_VAR = ("air_temperature_ml", "specific_humidity_ml", "mass_fraction_of_cloud_condensed_water_in_air_ml")   # 15/12 (Jakob): + molnvatten for egen isbildning (~+25 % hamttid)
FOT = 3.28084

# MEPS-rutnatet (Lambert konform, samma som LCC i index.html)
_rad = math.pi / 180; _p0 = 63.3 * _rad; _n = math.sin(_p0); _R = 6371000
_F = math.cos(_p0) * math.tan(math.pi / 4 + _p0 / 2) ** _n / _n
LCC = dict(n=_n, RF=_R * _F, rho0=_R * _F / math.tan(math.pi / 4 + _p0 / 2) ** _n, x0=-1060084, y0=-1332517.9, dx=2500, nx=949, ny=1069)


def ruta(lat, lon):
    L = LCC
    rho = L["RF"] / math.tan(math.pi / 4 + lat * _rad / 2) ** L["n"]
    th = L["n"] * (lon - 15) * _rad
    fx = (rho * math.sin(th) - L["x0"]) / L["dx"]
    fy = (L["rho0"] - rho * math.cos(th) - L["y0"]) / L["dx"]
    ix, iy = round(fx), round(fy)
    return (iy, ix) if 0 <= ix < L["nx"] and 0 <= iy < L["ny"] else None


def enc(s):
    return s.replace("[", "%5B").replace("]", "%5D")


# Statistik (19/11): antal anrop till thredds och mangd data i denna korning av skriptet
STAT = {"anrop": 0, "byte": 0}
STAT_MAX = 200   # sa manga rader behalls i forhamtat/statistik.json


def hamta(url, forsok=4, tidsgrans=180):
    """Text fran thredds. Returnerar (status, text). 0 = ingen kontakt."""
    for f in range(1, forsok + 1):
        st, txt = 0, ""
        STAT["anrop"] += 1
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=tidsgrans) as r:
                raw = r.read(); STAT["byte"] += len(raw)
                st, txt = r.status, raw.decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            st = e.code
        except Exception:
            st = 0
        if st == 200 or st in (400, 403, 404):
            return st, txt
        if f < forsok:
            v = 15 * 2 ** (f - 1)
            print(f"  svar {st} - vantar {v} s", flush=True)
            time.sleep(v)
    return st, txt


def antal_tider(dtg):
    st, txt = hamta(BAS + FIL(dtg) + ".ascii?time", forsok=2, tidsgrans=60)
    if st != 200:
        return 0
    for rad in txt.split("\n"):
        if rad.startswith("time["):
            try:
                return int(rad[5:rad.index("]")])
            except ValueError:
                return 0
    return 0


def dtg_text(d):
    return d.strftime("%Y%m%dT%HZ")


def senaste_korning():
    nu = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    d = nu - timedelta(hours=nu.hour % INTERVALL)
    for i in range(SOK_TIMMAR // INTERVALL + 1):
        dtg = dtg_text(d - timedelta(hours=i * INTERVALL))
        n = antal_tider(dtg)
        print(f"Korning {dtg}: {n} tider", flush=True)
        if n >= KRAV_TIDER:
            return dtg, n
    return None, 0


def tolka1d(txt):
    """Endimensionella falt ur ett OPeNDAP-ascii-svar: {namn: [varden]}."""
    d, namn, vals, start = {}, None, [], False
    for rad in txt.replace("\r", "").split("\n"):
        r = rad.strip()
        if not start:
            start = r.startswith("----------"); continue
        if not r:
            if namn and vals: d[namn] = vals
            namn, vals = None, []; continue
        if r[0] != "[" and "," not in r and "[" in r and r.endswith("]"):
            if namn and vals: d[namn] = vals
            delar = r[:r.index("[")].split(".")
            # "a.a" = sjalva faltet; "a.time", "a.y" ... = kartvektorer i en Grid - hoppas over
            namn = delar[0] if len(delar) == 1 or delar[0] == delar[1] else None
            vals = []; continue
        if namn:
            if r[0] == "[": r = r[r.rindex("]") + 1:].lstrip(",")
            vals += [float(x) for x in r.split(",") if x.strip()]
    if namn and vals: d[namn] = vals
    return d


def lagsta_niva(stat):
    """Hogsta modellnivaindex (lagst hojd) som behovs for TOPP_FL - samma rakning som behov() i sidan, med marginal."""
    d = tolka1d(stat)
    ap, b = d.get("ap"), d.get("b")
    terr = (d.get("surface_geopotential") or [0])[0] / 9.80665
    if not ap or not b or len(ap) < NIV:
        return 0   # okant - hamta allt
    z = max(150, TOPP_FL * 100 / FOT)
    ps = 101325 * (1 - 2.25577e-5 * terr) ** 5.25588
    plim = ps * math.exp(-z / 7000) * 0.97
    k1 = NIV - 1
    for k in range(NIV):
        if ap[k] + b[k] * ps >= plim:
            k1 = k; break
    k = max(0, k1 - 2)                      # sidan tar k1-1, vi tar en niva till
    if (NIV - 1 - k) % VIND_DK: k -= 1      # vindnivaerna ska sluta pa lagsta nivan
    return max(0, k)


def par_yx(rr):
    """Index-uttryck for en eller tva punkter: ("[y0:sy:y1][x0:sx:x1]", [(j, i) for varje punkt i rutan])."""
    ys, xs = sorted({r[0] for r in rr}), sorted({r[1] for r in rr})
    dim = lambda v: f"[{v[0]}]" if len(v) == 1 else f"[{v[0]}:{v[1] - v[0]}:{v[1]}]"
    return dim(ys) + dim(xs), [(ys.index(r[0]), xs.index(r[1])) for r in rr]


_HUV = re.compile(r"^([\w.]+)((?:\[\d+\])+)$")


def dela_par(txt, j, i, ny, nx):
    """Gor om ett thredds-ascii-svar for en ny x nx-ruta till ett svar for punkten (j, i), exakt som om
    punkten hamtats ensam. Alla falt i fragan har [..][y][x] sist."""
    if ny == 1 and nx == 1:
        return txt
    ut, akt, start = [], None, False
    for rad in txt.split("\n"):
        if not start:
            if rad.startswith("----------"):
                start = True
            else:   # DDS-delen: [y = 2] / [x = 2] -> 1
                rad = re.sub(r"\[y = \d+\]", "[y = 1]", re.sub(r"\[x = \d+\]", "[x = 1]", rad))
            ut.append(rad); continue
        r = rad.rstrip("\r")
        m = _HUV.match(r.strip())
        if m:
            namn, dims = m.group(1), re.findall(r"\d+", m.group(2))
            if namn.endswith(".y") and dims == [str(ny)]: akt = ("y", None); r = namn + "[1]"
            elif namn.endswith(".x") and dims == [str(nx)]: akt = ("x", None); r = namn + "[1]"
            elif len(dims) >= 2 and dims[-2:] == [str(ny), str(nx)]:
                akt = ("falt", len(dims)); dims[-2:] = ["1", "1"]
                r = namn + "".join(f"[{d}]" for d in dims)
            else: akt = None
            ut.append(r); continue
        if not r.strip() or akt is None:
            ut.append(r); continue
        if akt[0] in ("y", "x"):
            v = [x.strip() for x in r.split(",")]
            ut.append(v[j if akt[0] == "y" else i]); continue
        # falt: "[t][k][y], v0, v1"
        p = r.index(","); pre, v = r[:p], [x.strip() for x in r[p + 1:].split(",")]
        idx = re.findall(r"\[(\d+)\]", pre)
        if int(idx[-1]) != j:
            continue
        idx[-1] = "0"
        ut.append("".join(f"[{d}]" for d in idx) + ", " + v[i])
    return "\n".join(ut)


def dela_alla(txt, pos, ny, nx):
    """11/12: som dela_par men for ALLA punkter i ett genomlopp (ett gitter-svar kan vara 6 MB och 200 punkter -
    dela_par en gang per punkt vore 200 genomlopp). pos = [(j, i)] i rutan. Ger en text per punkt, exakt som dela_par."""
    if ny == 1 and nx == 1:
        return [txt]
    np_ = len(pos)
    ut = [[] for _ in range(np_)]
    per_rad = {}
    for k, (j, i) in enumerate(pos):
        per_rad.setdefault(j, []).append((k, i))
    akt, start = None, False
    for rad in txt.split("\n"):
        if not start:
            if rad.startswith("----------"):
                start = True
            else:
                rad = re.sub(r"\[y = \d+\]", "[y = 1]", re.sub(r"\[x = \d+\]", "[x = 1]", rad))
            for u in ut: u.append(rad)
            continue
        r = rad.rstrip("\r")
        m = _HUV.match(r.strip())
        if m:
            namn, dims = m.group(1), re.findall(r"\d+", m.group(2))
            if namn.endswith(".y") and dims == [str(ny)]: akt = ("y", None); r = namn + "[1]"
            elif namn.endswith(".x") and dims == [str(nx)]: akt = ("x", None); r = namn + "[1]"
            elif len(dims) >= 2 and dims[-2:] == [str(ny), str(nx)]:
                akt = ("falt", len(dims)); dims[-2:] = ["1", "1"]
                r = namn + "".join(f"[{d}]" for d in dims)
            else: akt = None
            for u in ut: u.append(r)
            continue
        if not r.strip() or akt is None:
            for u in ut: u.append(r)
            continue
        if akt[0] in ("y", "x"):
            v = [x.strip() for x in r.split(",")]
            for k, (j, i) in enumerate(pos): ut[k].append(v[j if akt[0] == "y" else i])
            continue
        p = r.index(","); pre = r[:p]
        b = pre.rindex("["); jj = int(pre[b + 1:-1])
        mott = per_rad.get(jj)
        if not mott:
            continue
        v = r[p + 1:].split(",")
        pre0 = pre[:b] + "[0]"
        for k, i in mott:
            ut[k].append(pre0 + ", " + v[i].strip())
    return ["\n".join(u) for u in ut]


def gitter_yx(g):
    """("[y0:sy:y1][x0:sx:x1]", [(iy, ix)], [(j, i)], ny, nx) for ett gitter (par, rader, kol)."""
    _, rad, kol = g
    dim = lambda v: f"[{v[0]}]" if len(v) == 1 else f"[{v[0]}:{v[1] - v[0]}:{v[-1]}]"
    rr = [(y, x) for y in rad for x in kol]
    pos = [(rad.index(y), kol.index(x)) for y, x in rr]
    return dim(rad) + dim(kol), rr, pos, len(rad), len(kol)


def hamta_gitter_delad(url, pos, ny, nx, namn, forsok=3):
    """Som hamta_delad men med dela_alla."""
    for f in range(forsok):
        st, txt = hamta(url, tidsgrans=600)
        if st != 200:
            print(f"  {namn}: svar {st}", flush=True)
            return None
        try:
            return dela_alla(txt, pos, ny, nx)
        except (IndexError, ValueError) as e:
            print(f"  {namn}: trasigt svar ({e}) - forsok {f + 1}/{forsok}, vantar 20 s", flush=True)
            time.sleep(20)
    return None


def hamta_gitter_bit(dtg, g, fraga, namn, djup=0):
    """11/12 kvall (Jakob "gor 1-7"): en fraga for hela gittret; blir svaret trasigt eller uteblir (thredds seg, som 11/12
    kvall: 22 min for ett gitter och sedan inget) delas gittret i tva halvor radvis och varje halva hamtas for sig
    (hogst tva delningar). fraga(yx) -> variabellistan. Ger {(iy, ix): text} eller None."""
    yx, rr, pos, ny, nx = gitter_yx(g)
    kan_delas = len(g[1]) > 1 and djup < 2
    delar = hamta_gitter_delad(BAS + FIL(dtg) + ".ascii?" + enc(fraga(yx)), pos, ny, nx, namn, forsok=2 if kan_delas else 3)
    if delar is not None:
        return dict(zip(rr, delar))
    if not kan_delas:
        return None
    h = len(g[1]) // 2
    print(f"  {namn}: delar gittret ({len(g[1])} rader -> {h} + {len(g[1]) - h})", flush=True)
    ut = {}
    for halva in (g[1][:h], g[1][h:]):
        d = hamta_gitter_bit(dtg, (g[0], halva, g[2]), fraga, namn + "/del", djup + 1)
        if d is None:
            return None
        ut.update(d)
    return ut


def gitter_varv1(dtg, nt, g):
    """Fasta data + varv 1 for ett helt gitter. {(iy, ix): {"static", "bitar"}} eller None."""
    _, rr, _, _, _ = gitter_yx(g)
    stat = hamta_gitter_bit(dtg, g, lambda yx: "time,ap,b,pressure,height5,latitude" + yx + ",longitude" + yx +
                            ",surface_geopotential[0][0]" + yx, "fasta data")
    if not stat:
        return None
    ks = min(lagsta_niva(stat[r]) for r in rr)
    ut = {r: {"static": stat[r], "bitar": []} for r in rr}
    for a in range(0, nt, BIT):
        b = min(a + BIT - 1, nt - 1)
        tt, t3 = f"[{a}:{b}]", f"[{a}:{VIND_DT}:{b}]"

        def fraga(yx, tt=tt, t3=t3):
            v = [n + tt + "[0]" + yx for n in YTA]
            v.append("cloud_base_altitude" + tt + "[0]" + yx)
            v.append("cloud_area_fraction_ml" + tt + f"[{ks}:{NIV - 1}]" + yx)
            v.append("geopotential_pl" + tt + f"[0:{NTRYCK - 1}]" + yx)
            v.append("icing_index" + tt + f"[0:{NIS - 1}]" + yx)
            v += [n + t3 + f"[{ks}:{VIND_DK}:{NIV - 1}]" + yx for n in ("x_wind_ml", "y_wind_ml")]
            v += [n + t3 + f"[0:{NTRYCK - 1}]" + yx for n in ("x_wind_pl", "y_wind_pl")]
            return ",".join(v)
        etikett = ".".join(["s", "b", f"c{ks}-{NIV - 1}", f"g0-{NTRYCK - 1}", f"i0-{NIS - 1}", f"u{ks}-{NIV - 1}", f"v0-{NTRYCK - 1}"])
        delar = hamta_gitter_bit(dtg, g, fraga, f"+{a}..+{b}")
        if delar is None:
            return None
        for r in rr:
            ut[r]["bitar"].append([a, b, etikett, delar[r]])
    return ut


def gitter_tq(dtg, nt, g, ks):
    """Varv 2 for ett helt gitter. {(iy, ix): [bitar]} eller None."""
    _, rr, _, _, _ = gitter_yx(g)
    ut = {r: [] for r in rr}
    for a, b, st in TQ_DELAR:
        b = min(b, nt - 1)
        if a > b:
            continue
        tt = f"[{a}:{b}]" if st == 1 else f"[{a}:{st}:{b}]"
        etikett = f"T{ks}-{NIV - 1}" + ("" if st == 1 else f".x{st}")
        delar = hamta_gitter_bit(dtg, g, lambda yx, tt=tt: ",".join(n + tt + f"[{ks}:{NIV - 1}]" + yx for n in TQ_VAR), f"T+q +{a}..+{b}")
        if delar is None:
            return None
        for r in rr:
            ut[r].append([a, b, etikett, delar[r]])
    return ut


def latlon_ruta(iy, ix):
    """Rutans mitt i lat/lon (omvand till ruta())."""
    x = ix * LCC["dx"] + LCC["x0"]; y = LCC["rho0"] - (iy * LCC["dx"] + LCC["y0"])
    rho = math.hypot(x, y) * (1 if LCC["n"] > 0 else -1); th = math.atan2(x, y)
    lat = 2 * math.atan((LCC["RF"] / rho) ** (1 / LCC["n"])) - math.pi / 2
    return round(lat / _rad, 4), round(th / LCC["n"] / _rad + 15, 4)


def punkt(dtg, nt, iy, ix):
    """Fasta data + alla bitar for en punkt. None om nagot misslyckas."""
    yx = f"[{iy}][{ix}]"
    st, stat = hamta(BAS + FIL(dtg) + ".ascii?" + enc(
        "time,ap,b,pressure,height5,latitude" + yx + ",longitude" + yx + ",surface_geopotential[0][0]" + yx))
    if st != 200:
        print(f"  fasta data: svar {st}", flush=True)
        return None
    bitar = []
    ks = lagsta_niva(stat)   # molnen och vinden fran denna niva och nedat
    for a in range(0, nt, BIT):
        b = min(a + BIT - 1, nt - 1)
        tt, t3 = f"[{a}:{b}]", f"[{a}:{VIND_DT}:{b}]"
        v = [n + tt + "[0]" + yx for n in YTA]
        v.append("cloud_base_altitude" + tt + "[0]" + yx)
        v.append("cloud_area_fraction_ml" + tt + f"[{ks}:{NIV - 1}]" + yx)
        v.append("geopotential_pl" + tt + f"[0:{NTRYCK - 1}]" + yx)
        v.append("icing_index" + tt + f"[0:{NIS - 1}]" + yx)
        v += [n + t3 + f"[{ks}:{VIND_DK}:{NIV - 1}]" + yx for n in ("x_wind_ml", "y_wind_ml")]
        v += [n + t3 + f"[0:{NTRYCK - 1}]" + yx for n in ("x_wind_pl", "y_wind_pl")]
        etikett = ".".join(["s", "b", f"c{ks}-{NIV - 1}", f"g0-{NTRYCK - 1}", f"i0-{NIS - 1}", f"u{ks}-{NIV - 1}", f"v0-{NTRYCK - 1}"])
        st, txt = hamta(BAS + FIL(dtg) + ".ascii?" + enc(",".join(v)))
        if st != 200:
            print(f"  +{a}..+{b}: svar {st}", flush=True)
            return None
        bitar.append([a, b, etikett, txt])
    return {"static": stat, "bitar": bitar}



def stat_punkt(dtg, iy, ix):
    yx = f"[{iy}][{ix}]"
    st, stat = hamta(BAS + FIL(dtg) + ".ascii?" + enc(
        "time,ap,b,pressure,height5,latitude" + yx + ",longitude" + yx + ",surface_geopotential[0][0]" + yx))
    return stat if st == 200 else None


def hamta_delad(url, pos, ny, nx, namn):
    """8/12 (Jakob): hamta + dela svaret per punkt. Ett trasigt svar (thredds 502 mitt i, avklippt text) gav
    IndexError i dela_par och hela forhamtningen kraschade 8/12 08:42Z. Nu: upp till 3 forsok, sedan None."""
    for f in range(3):
        st, txt = hamta(url, tidsgrans=300)
        if st != 200:
            print(f"  {namn}: svar {st}", flush=True)
            return None
        try:
            return [dela_par(txt, j, i, ny, nx) for (j, i) in pos]
        except (IndexError, ValueError) as e:
            print(f"  {namn}: trasigt svar ({e}) - forsok {f + 1}/3, vantar 20 s", flush=True)
            time.sleep(20)
    return None


def par_bitar(dtg, nt, rr, ks):
    """Varv 1 for en eller tva punkter i samma fragor. Lista (en per punkt) med bitar, eller None."""
    yx, pos = par_yx(rr)
    ny, nx = (2 if len({r[0] for r in rr}) == 2 else 1), (2 if len({r[1] for r in rr}) == 2 else 1)
    ut = [[] for _ in rr]
    for a in range(0, nt, BIT):
        b = min(a + BIT - 1, nt - 1)
        tt, t3 = f"[{a}:{b}]", f"[{a}:{VIND_DT}:{b}]"
        v = [n + tt + "[0]" + yx for n in YTA]
        v.append("cloud_base_altitude" + tt + "[0]" + yx)
        v.append("cloud_area_fraction_ml" + tt + f"[{ks}:{NIV - 1}]" + yx)
        v.append("geopotential_pl" + tt + f"[0:{NTRYCK - 1}]" + yx)
        v.append("icing_index" + tt + f"[0:{NIS - 1}]" + yx)
        v += [n + t3 + f"[{ks}:{VIND_DK}:{NIV - 1}]" + yx for n in ("x_wind_ml", "y_wind_ml")]
        v += [n + t3 + f"[0:{NTRYCK - 1}]" + yx for n in ("x_wind_pl", "y_wind_pl")]
        etikett = ".".join(["s", "b", f"c{ks}-{NIV - 1}", f"g0-{NTRYCK - 1}", f"i0-{NIS - 1}", f"u{ks}-{NIV - 1}", f"v0-{NTRYCK - 1}"])
        delar = hamta_delad(BAS + FIL(dtg) + ".ascii?" + enc(",".join(v)), pos, ny, nx, f"+{a}..+{b}")
        if delar is None:
            return None
        for k in range(len(pos)):
            ut[k].append([a, b, etikett, delar[k]])
    return ut


def par_tq(dtg, nt, rr, ks):
    """Varv 2 for en eller tva punkter i samma fragor."""
    yx, pos = par_yx(rr)
    ny, nx = (2 if len({r[0] for r in rr}) == 2 else 1), (2 if len({r[1] for r in rr}) == 2 else 1)
    ut = [[] for _ in rr]
    for a, b, st in TQ_DELAR:
        b = min(b, nt - 1)
        if a > b:
            continue
        tt = f"[{a}:{b}]" if st == 1 else f"[{a}:{st}:{b}]"
        v = [n + tt + f"[{ks}:{NIV - 1}]" + yx for n in TQ_VAR]
        etikett = f"T{ks}-{NIV - 1}" + ("" if st == 1 else f".x{st}")
        delar = hamta_delad(BAS + FIL(dtg) + ".ascii?" + enc(",".join(v)), pos, ny, nx, f"T+q +{a}..+{b}")
        if delar is None:
            return None
        for k in range(len(pos)):
            ut[k].append([a, b, etikett, delar[k]])
    return ut


def grupper():
    """PUNKTER indelade i par enligt PAR (orter som inte finns i nagot par hamtas ensamma)."""
    ic = {p[1]: p for p in PUNKTER}
    g, med = [], set()
    for par in PAR:
        pp = [ic[x] for x in par if x in ic]
        if pp: g.append(pp); med.update(x[1] for x in pp)
    g += [[p] for p in PUNKTER if p[1] not in med]
    return g


def tq_punkt(dtg, nt, stat, iy, ix):
    """Varv 2: T + q pa modellnivaer for en punkt. Lista med bitar [a, b, etikett, text] eller None.
    Etikett "T<k1>-64" (+ ".x3" om var 3:e timme) - sidan laser den i laggIn."""
    yx = f"[{iy}][{ix}]"
    ks = lagsta_niva(stat)
    bitar = []
    for a, b, st in TQ_DELAR:
        b = min(b, nt - 1)
        if a > b:
            continue
        tt = f"[{a}:{b}]" if st == 1 else f"[{a}:{st}:{b}]"
        v = [n + tt + f"[{ks}:{NIV - 1}]" + yx for n in TQ_VAR]
        etikett = f"T{ks}-{NIV - 1}" + ("" if st == 1 else f".x{st}")
        code, txt = hamta(BAS + FIL(dtg) + ".ascii?" + enc(",".join(v)), tidsgrans=300)
        if code != 200:
            print(f"  T+q +{a}..+{b}: svar {code}", flush=True)
            return None
        bitar.append([a, b, etikett, txt])
    return bitar


def varv_tq(ut):
    """Varv 2: lagger till T + q i de redan forhamtade orterna for senaste korningen (index.json: "tq": true)."""
    thdir = os.path.join(ut, "th")
    idxfil = os.path.join(thdir, "index.json")
    if not os.path.exists(idxfil):
        print("Varv 2: inget forhamtat - inget gors."); return 0
    with open(idxfil, encoding="utf-8") as f:
        idx = json.load(f)
    if not idx.get("klar") or idx.get("tq"):
        print(f"Varv 2: {idx.get('dtg')} {'har redan T+q' if idx.get('tq') else 'ar inte klar'} - inget gors."); return 0
    dtg, nt = idx["dtg"], idx["nt"]
    print(f"Varv 2 (T + fukt): {dtg}, {len(idx['punkter'])} punkter", flush=True)
    t0, ok = time.time(), 0
    # 11/12: per gitter. Flygplatsfilerna ligger i th/<DTG>/, ovriga i GITTER_UT/<DTG>/ (bara om varv 1 kordes i samma jobb).
    gny = os.path.join(GITTER_UT, dtg); fok = set()   # 11/12: mängd - en flygplats kan ligga i två gitter
    tqg = set(idx.get("gitterTqG", []))               # gitter (index i GITTER) vars gitterpunkter har T + q i R2
    budget = float(os.environ.get("TIDSBUDGET", "2100"))
    for gi, g in enumerate(GITTER):
        _, rr, _, _, _ = gitter_yx(g)
        filer = {}
        for r in rr:
            k = f"{r[0]}:{r[1]}"
            if k in idx["punkter"]: filer[r] = os.path.join(thdir, dtg, idx["punkter"][k])
            elif os.path.exists(os.path.join(gny, f"{r[0]}_{r[1]}.json")): filer[r] = os.path.join(gny, f"{r[0]}_{r[1]}.json")
        if not filer: continue
        data = {}
        for r, path in filer.items():
            with open(path, encoding="utf-8") as f:
                data[r] = json.load(f)
        harg = any(f"{r[0]}:{r[1]}" not in idx["punkter"] for r in filer)   # gitterfilerna finns (samma jobb som varv 1)
        if all(any(str(b[2]).startswith("T") for b in d["bitar"]) for d in data.values()):
            fok |= {f"{r[0]}:{r[1]}" for r in filer if f"{r[0]}:{r[1]}" in idx["punkter"]}
            if harg: tqg.add(gi)
            continue
        if time.time() - t0 > budget:
            print(f"Varv 2: tidsbudgeten ({budget:.0f} s) slut - resten tas i nasta korning.", flush=True); break
        t1 = time.time()
        ks = min(lagsta_niva(d["static"]) for d in data.values())
        tq = gitter_tq(dtg, nt, g, ks)
        if not tq:
            print(f"{'+'.join(g[0])}: T+q misslyckades", flush=True); continue
        for r, path in filer.items():
            d = data[r]; d["bitar"] = [b for b in d["bitar"] if not str(b[2]).startswith("T")] + tq[r]
            with open(path, "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
            if f"{r[0]}:{r[1]}" in idx["punkter"]: fok.add(f"{r[0]}:{r[1]}")
        if harg: tqg.add(gi)
        print(f"{'+'.join(g[0])}: T+q {len(filer)} punkter, {time.time() - t1:.0f} s", flush=True)
    ok = len(fok)
    idx["gitterTqG"] = sorted(tqg)
    gkl = idx.get("gitterKlara")
    if gkl is not None:
        idx["gitterTq"] = bool(idx.get("gitter")) and set(gkl) <= tqg
    if ok == 0:
        print("Varv 2: ingen punkt fick T+q."); return 0
    idx["tq"] = ok == len(idx["punkter"])          # alla klara -> inte igen; annars forsoker nasta korning av skriptet
    idx["tqTider"] = [list(x) for x in TQ_DELAR]
    with open(idxfil, "w", encoding="utf-8") as f:
        json.dump(idx, f, ensure_ascii=False, indent=1)
    print(f"Varv 2 klart: {ok} punkter pa {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.1f} MB")
    sfil = os.path.join(ut, "statistik.json")
    logg = []
    try:
        with open(sfil, encoding="utf-8") as f:
            logg = json.load(f)
    except Exception:
        pass
    logg.insert(0, {"tid": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "dtg": dtg, "punkter": ok, "varv": "T+q",
                    "anrop": STAT["anrop"], "byte": STAT["byte"], "sek": round(time.time() - t0)})
    with open(sfil, "w", encoding="utf-8") as f:
        json.dump(logg[:STAT_MAX], f, ensure_ascii=False, indent=0)
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
        f.write("andrat=ja\n")
    return 0


# ===================================================================
#  SVERIGEOVERSIKT (NYTT 20/11, Jakob: "kor Sverige oversikten") - varv 0, fore tid-hojd
#  Ensemblens byvind, sikt och molnbas for Sverige med omnejd i 5 km, +0..+36, alla 30 medlemmar.
#  Lagras exakt som sidan sjalv lagrar (1 byte per varde, samma kodning som koda() i sannolikhet.js),
#  en gzip-fil per parameter och timme: forhamtat/ens/<DTG>/<v>_<t>.bin.gz, layout [medlem][y][x].
#  Medlem 15-29 = forra korningens 0-14 tre timmar senare (testkorning G) -> tas ur forra korningens
#  filer om de finns, annars hamtas de. Medlem 0:s sikt/molnbas finns inte i ensemblefilen -> det-filen.
#  Matt 20/11 (del L): Sverige 5 km byvind 13 h x 15 medl. = 12 s, 41 MB fran thredds, gzip 0,7 MB/timme.
# ===================================================================
ENS_FILN = lambda dtg: "meps_lagged_6_h_subset_2_5km_" + dtg + ".ncml"
SV = {"y0": 0, "y1": 856, "x0": 280, "x1": 800, "s": 2}   # 20/11 sen kvall: x0 280 (ca 80 km vasterut, Skagen/Skagerrak)
SV_TIDER = list(range(0, 37))
SV_BLOCK = [(0, 12), (13, 25), (26, 36)]
# 3/12 (Jakob "Kör"): FÖRLÄNGNING +39..+60 var 3:e timme i 10 km (s = 4) för alla parametrar - ca 5 % mer data.
# Favoriter visar 10 km, så de timmarna går att använda direkt; Detalj (5 km) slutar vid +36.
SV_LANG = {"tider": list(range(39, 61, 3)), "s": 4}
ENS_MEDL, ENS_NYA = 30, 15
KT = 3600 / 1852
FOT = 3.28084


def _trapp(delar):
    ut = []
    for a, b, st in delar:
        v = a
        while v <= b + 1e-9:
            ut.append(int(math.floor(v + 0.5))); v += st
    return ut


# samma som PPARAM i sannolikhet.js (bara de tre parametrarna i oversikten)
SV_PARAM = {
    "by": {"var": "wind_speed_of_gust", "konv": lambda v: v * KT, "tabell": None},
    "sikt": {"var": "visibility_in_air", "konv": lambda v: v,
             "tabell": _trapp([[0, 200, 10], [225, 500, 25], [550, 1000, 50], [1100, 5000, 100], [5200, 10000, 200], [11000, 75000, 1000]])},
    "bas": {"var": "cloud_base_altitude", "konv": lambda v: v * FOT,
            "tabell": _trapp([[0, 200, 10], [250, 1000, 50], [1100, 5000, 100], [5500, 20000, 500], [25000, 25000, 1]])},
    # 25/11 (Jakob): nederbord ARET OM (forut bara i vintergruppen) - 5 km, ackumulerad summa i 16 bitar (0,1 mm)
    "nb": {"var": "precipitation_amount_acc", "konv": lambda v: v, "tabell": None, "steg": 0.01, "bitar": 16, "s": 2},   # 10/12: 0,01 mm (0,1 gav rutmönster i summor)
    # 2/12 (Jakob): MEPS nederbördstyp som kod 0-7 (255 = ingen nederbörd), 5 km. Sidan gör om till regn/snöblandat/snö/underkylt.
    # 3/12: precipitation_type finns INTE i ensemblefilerna (lagged) - bara i det-filen -> bara medlem 0 (övriga 255).
    #       Det fick hela förhämtningen att avbrytas (svar 400) från 2/12 kväll till 3/12 fm.
    "ptyp": {"var": "precipitation_type", "konv": lambda v: v, "tabell": None, "steg": 1, "s": 2, "bara_m0": True},
    # 9/12 (Jakob): lufttryck vid havsytan för frimärkenas isobarer, alla 30 medlemmar, 10 km, 0,1 hPa i 16 bitar (= PPARAM.qff)
    "qff": {"var": "air_pressure_at_sea_level", "konv": lambda v: v / 100.0, "tabell": None, "steg": 0.1, "bitar": 16, "s": 4},
    # 31/12 (Jakob "Kör", Översikt i Favoriter): låga/medelhöga/höga moln i procent, bara medlem 0 (det-filen), 5 km
    "lm": {"var": "low_type_cloud_area_fraction", "konv": lambda v: __import__("numpy").minimum(100, __import__("numpy").where(v > 1.5, v, v * 100)), "tabell": None, "steg": 1, "s": 2, "bara_m0": True},
    "mm": {"var": "medium_type_cloud_area_fraction", "konv": lambda v: __import__("numpy").minimum(100, __import__("numpy").where(v > 1.5, v, v * 100)), "tabell": None, "steg": 1, "s": 2, "bara_m0": True},
    "hm": {"var": "high_type_cloud_area_fraction", "konv": lambda v: __import__("numpy").minimum(100, __import__("numpy").where(v > 1.5, v, v * 100)), "tabell": None, "steg": 1, "s": 2, "bara_m0": True},
    # 31/12 (Jakob "Ändra så temp och vind hämtas året om"): temperatur 2 m och vind 10 m flyttade från SV_VINTER - alla 30 medlemmar, 10 km
    "t2": {"var": "air_temperature_2m", "konv": lambda v: v - 273.15, "tabell": _trapp([[-50, 40, 1]]), "s": 4},
    "u10": {"var": "x_wind_10m", "konv": lambda v: v + 64, "tabell": None, "steg": 0.5, "s": 4},
    "v10": {"var": "y_wind_10m", "konv": lambda v: v + 64, "tabell": None, "steg": 0.5, "s": 4},
}


# 23/11: VINTERFALTEN (bara 15 okt - 31 mars) i 10 km (s = 4): det sidan behover for Snodrev, Ishalka och Rimfrost.
# Nederbord/snofall ackumulerat (summa) i 16 bitar (0,1 mm, little-endian, 65535 = saknas) - som PPARAM i sannolikhet.js.
SV_VINTER = {
    # 23/11 em: nederbord och snofall i 5 km (s = 2) - skurar/snobyar syns battre. Lagras i R2.
    "sno": {"var": "snowfall_amount_acc", "konv": lambda v: v, "tabell": None, "steg": 0.01, "bitar": 16, "s": 2},   # 10/12: 0,01 mm
    "t0": {"var": "air_temperature_0m", "konv": lambda v: v - 273.15, "tabell": _trapp([[-50, 40, 1]]), "s": 4},
    "rh": {"var": "relative_humidity_2m", "konv": lambda v: __import__("numpy").minimum(100, __import__("numpy").where(v > 1.5, v, v * 100)), "tabell": None, "steg": 1, "s": 4},
    # 10/12 (Jakob "Kör"): medelvind 10 m för SMHI snöfall + vind (Favoriter). Komponenterna kan vara negativa:
    # lagras som (v + 64) / 0,5 i 8 bitar = samma som sidans PPARAM u10/v10 (off 64, steg 0,5).
}


# 10/12 (Jakob "Kör", konstigt snöfall): ackumulerade fält lagras i 0,01 mm i stället för 0,1 mm. Summan i en period
# = ack(slut) - ack(start); med 0,1 mm kunde den bli fel med 0,1 mm, och vid små mängder (snöfall 0,05-0,3 mm) gav det
# rutmönster mellan klasserna. Indexet säger vilken upplösning filerna har ("vsteg"; saknas = 0,1 för 16-bitarsfält).
# Gamla filer som återanvänds (förra körningen, timstegen) räknas om till den nya upplösningen (koder x 10).
def vsteg(params): return {v: pa["steg"] for v, pa in params.items() if pa.get("bitar") == 16}
def gsteg(g, v): return (g.get("vsteg") or {}).get(v, 0.1)
def omkoda(a, fr, till):
    """16-bitarskoder i upplösningen fr -> till (65535 = saknas står kvar)."""
    import numpy as np
    if abs(fr - till) < 1e-12: return a
    f = fr / till; b = np.asarray(a, dtype=np.float64)
    ut = np.where(b == 65535, 65535, np.clip(np.floor(b * f + 0.5), 0, 65534))
    return ut.astype("<u2")


def vintersasong(dtg):
    d = datetime.strptime(dtg, "%Y%m%dT%HZ")
    return d.month in (11, 12, 1, 2, 3) or (d.month == 10 and d.day >= 15)


def _tom(pa, kod):
    """31/12: True om ALLA värden saknas - det-filen fanns men var inte skriven än (thredds ger då bara fyllvärden).
    Förut räknades det som ifyllt, och medlem 0:s molnbas/sikt blev tom för hela körningen (06Z 31/12)."""
    return bool((kod == (65535 if pa.get("bitar") == 16 else 255)).all())


def _koda_np(pa, a):
    """Som koda() i sannolikhet.js men for en hel numpy-vektor (float32) -> uint8 (255 = saknas) eller uint16 (65535)."""
    import numpy as np
    b16 = pa.get("bitar") == 16; sakn = 65535 if b16 else 255
    a = np.asarray(a, dtype=np.float64); ok = np.isfinite(a) & (np.abs(a) < 1e30)
    v = pa["konv"](np.where(ok, a, 0.0)); T = pa["tabell"]
    if T:
        T = np.asarray(T, dtype=np.float64)
        k = np.searchsorted(T, v, side="right") - 1
        k = np.clip(k, 0, len(T) - 1)
    else:
        k = np.clip(np.floor(v / pa.get("steg", 1) + 0.5), 0, sakn - 1)
    return np.where(ok, k, sakn).astype("<u2" if b16 else np.uint8)


def _koda(pa, raa):
    """Som koda() i sannolikhet.js: 255 = saknas."""
    if not math.isfinite(raa) or abs(raa) > 1e30:
        return 255
    v = pa["konv"](raa); T = pa["tabell"]
    if T:
        if v >= T[-1]: return len(T) - 1
        if v <= T[0]: return 0
        import bisect
        return bisect.bisect_right(T, v) - 1
    return max(0, min(254, int(math.floor(v + 0.5))))


def hamta_bin(url, n, tidsgrans=300):
    """Binart (.dods) -> lista med n float32, eller None."""
    import struct
    for f in range(1, 5):
        STAT["anrop"] += 1
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=tidsgrans) as r:
                buf = r.read(); STAT["byte"] += len(buf)
            i = buf.find(b"\nData:\n")
            if i >= 0:
                import numpy as np
                p = i + 7; antal = struct.unpack(">I", buf[p:p + 4])[0]
                if antal >= n: return np.frombuffer(buf, dtype=">f4", count=n, offset=p + 8)
            print("  ovantat svar", flush=True)
        except urllib.error.HTTPError as e:
            print(f"  svar {e.code}", flush=True)
            if e.code in (400, 403, 404): return None
        except Exception as e:
            print(f"  fel {e}", flush=True)
        if f < 4: time.sleep(15 * 2 ** (f - 1))
    return None


def senaste_ens():
    nu = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    d = nu - timedelta(hours=nu.hour % 3)
    for i in range(6):
        dtg = (d - timedelta(hours=3 * i)).strftime("%Y%m%dT%HZ")
        code, txt = hamta(BAS + ENS_FILN(dtg) + ".ascii?time", forsok=2, tidsgrans=60)
        m = re.search(r"\ntime\[(\d+)\]", txt) if code == 200 else None
        if m and int(m.group(1)) >= 62: return dtg
        time.sleep(1)
    return None


def sv_fyll_m0(ut, endir, idxfil, gammal, dtg, params):
    """30/11 (Jakob): Sverigeoversikten ar klar men medlem 0:s sikt/molnbas saknades (det-korningen var inte klar).
    Nar forhamtningen startar igen (mellanservern startar den nar det-filen blir klar) fylls BARA de falten i:
    en medlem, +0..+36 - nagra fa falt hos thredds."""
    import gzip
    import numpy as np
    nt_det = antal_tider(dtg)
    if nt_det <= max(SV_TIDER + (SV_LANG["tider"] if gammal.get("lang") else [])): print(f"Sverige: {dtg} finns, medlem 0 saknas fortfarande (det-filen {nt_det} tider)"); return 0
    y0, y1, x0, x1 = SV["y0"], SV["y1"], SV["x0"], SV["x1"]; dirn = os.path.join(endir, dtg); kvar = []; t0 = time.time()
    for v in gammal["m0_saknas"]:
        pa = params.get(v)
        if not pa: continue
        s_ = pa.get("s", SV["s"]); ny, nx = (y1 - y0) // s_ + 1, (x1 - x0) // s_ + 1; n = ny * nx
        dt_ = np.dtype("<u2") if pa.get("bitar") == 16 else np.dtype(np.uint8); ok = True
        for a, b in SV_BLOCK:
            nt = b - a + 1
            vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"{pa['var']}[{a}:1:{b}][0][{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]"), nt * n)
            if vals is None: ok = False; break
            kod = _koda_np(pa, vals)
            if _tom(pa, kod): ok = False; break
            for k in range(nt):
                fn = os.path.join(dirn, f"{v}_{a + k}.bin.gz")
                with gzip.open(fn, "rb") as f: arr = np.frombuffer(f.read(), dtype=dt_).copy()
                arr[:n] = kod[k * n:(k + 1) * n]
                with gzip.open(fn, "wb", compresslevel=6) as f: f.write(arr.tobytes())
        if ok and gammal.get("lang"):   # 3/12: förlängningen +39..+60 (10 km)
            T = SV_LANG["tider"]; sl = SV_LANG["s"]; nyl, nxl = (y1 - y0) // sl + 1, (x1 - x0) // sl + 1; nl = nyl * nxl
            vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"{pa['var']}[{T[0]}:3:{T[-1]}][0][{y0}:{sl}:{y1}][{x0}:{sl}:{x1}]"), len(T) * nl)
            if vals is None or _tom(pa, _koda_np(pa, vals)): ok = False
            else:
                kod = _koda_np(pa, vals)
                for k, t in enumerate(T):
                    fn = os.path.join(dirn, f"{v}_{t}.bin.gz")
                    if not os.path.exists(fn): continue
                    with gzip.open(fn, "rb") as f: arr = np.frombuffer(f.read(), dtype=dt_).copy()
                    arr[:nl] = kod[k * nl:(k + 1) * nl]
                    with gzip.open(fn, "wb", compresslevel=6) as f: f.write(arr.tobytes())
        if not ok: kvar.append(v)
        print(f"  medlem 0 {v}: {'ifylld' if ok else 'misslyckades'} ({time.time() - t0:.0f} s)", flush=True)
    gammal["m0_saknas"] = kvar
    with open(idxfil, "w", encoding="utf-8") as f: json.dump(gammal, f, ensure_ascii=False)
    print(f"Sverige: {dtg} medlem 0 ifylld i efterhand ({STAT['anrop']} anrop)")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("andrat=ja\n")
    return 0


def sv_lang(v, pa, dtg, dirn, endir, forra, m0_saknas, forra_steg=0.1):
    """3/12: +39..+60 var 3:e timme i 10 km för en parameter. Medlem 15-29 ur förra körningens filer vid t+3 om de finns."""
    import gzip
    import numpy as np
    y0, y1, x0, x1, s_ = SV["y0"], SV["y1"], SV["x0"], SV["x1"], SV_LANG["s"]; T = SV_LANG["tider"]
    ny, nx = (y1 - y0) // s_ + 1, (x1 - x0) // s_ + 1; n = ny * nx; nt = len(T)
    b16 = pa.get("bitar") == 16; sakn = 65535 if b16 else 255; dt_ = np.dtype("<u2") if b16 else np.dtype(np.uint8)
    yx = f"[{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]"
    koder = [np.full(ENS_MEDL * n, sakn, dtype=dt_) for _ in range(nt)]
    if pa.get("bara_m0"):   # 3/12: bara medlem 0 ur det-filen
        vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"{pa['var']}[{T[0]}:3:{T[-1]}][0]{yx}"), nt * n) if antal_tider(dtg) > T[-1] else None
        if vals is not None and not _tom(pa, _koda_np(pa, vals)):   # 31/12: helt tomt = inte skrivet än
            kod = _koda_np(pa, vals)
            for k in range(nt): koder[k][:n] = kod[k * n:(k + 1) * n]
        else: m0_saknas.add(v)
        for k, t in enumerate(T):
            with gzip.open(os.path.join(dirn, f"{v}_{t}.bin.gz"), "wb", compresslevel=6) as f: f.write(koder[k].tobytes())
        return True
    vals = hamta_bin(BAS + ENS_FILN(dtg) + ".dods?" + enc(f"{pa['var']}[{T[0]}:3:{T[-1]}][0][0:{ENS_NYA - 1}]{yx}"), nt * ENS_NYA * n)
    if vals is None: print(f"  {v} lång: misslyckades - avbryter"); return False
    kod = _koda_np(pa, vals)
    for k in range(nt): koder[k][:ENS_NYA * n] = kod[k * ENS_NYA * n:(k + 1) * ENS_NYA * n]
    saknas = []
    for k, t in enumerate(T):
        gf = os.path.join(endir, forra, f"{v}_{t + 3}.bin.gz") if forra else None
        if gf and os.path.exists(gf):
            with gzip.open(gf, "rb") as f: g = f.read()
            if len(g) >= ENS_MEDL * n * dt_.itemsize:
                koders = np.frombuffer(g, dtype=dt_, count=ENS_NYA * n)
                if b16: koders = omkoda(koders, forra_steg, pa["steg"])   # 10/12
                koder[k][ENS_NYA * n:] = koders; continue
        saknas.append(k)
    if saknas:
        ka, kb = saknas[0], saknas[-1]
        vals = hamta_bin(BAS + ENS_FILN(dtg) + ".dods?" + enc(f"{pa['var']}[{T[ka]}:3:{T[kb]}][0][{ENS_NYA}:{ENS_MEDL - 1}]{yx}"), (kb - ka + 1) * ENS_NYA * n)
        if vals is None: print(f"  {v} lång medl 15-29: misslyckades - avbryter"); return False
        kod = _koda_np(pa, vals)
        for kk in range(kb - ka + 1): koder[ka + kk][ENS_NYA * n:] = kod[kk * ENS_NYA * n:(kk + 1) * ENS_NYA * n]
    if v in ("sikt", "bas") and all((ko[:n] == sakn).all() for ko in koder):
        vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"{pa['var']}[{T[0]}:3:{T[-1]}][0]{yx}"), nt * n) if antal_tider(dtg) > T[-1] else None
        if vals is not None and not _tom(pa, _koda_np(pa, vals)):   # 31/12: helt tomt = inte skrivet än
            kod = _koda_np(pa, vals)
            for k in range(nt): koder[k][:n] = kod[k * n:(k + 1) * n]
        else: m0_saknas.add(v)
    for k, t in enumerate(T):
        with gzip.open(os.path.join(dirn, f"{v}_{t}.bin.gz"), "wb", compresslevel=6) as f: f.write(koder[k].tobytes())
    return True


# 31/12 (Jakob "Kör"): egna små filer med BARA medlem 0 för Översikt i Favoriter (m0_<v>_<t>.bin.gz bredvid de vanliga).
# De vanliga filerna för ensemblefälten har alla 30 medlemmarna (nederbörd ca 3,7 MB per timme) - Översikt behöver
# bara medlem 0 (ca 0,1 MB). Byggs om ur de vanliga filerna efter varje ändring (ny körning, förlängning, medlem 0 ifylld).
M0_FALT = ("sikt", "bas", "nb", "t2", "u10", "v10")
def m0_filer(dirn):
    import gzip, re
    gjorda = set(); t0 = time.time()
    for fn in os.listdir(dirn):
        m = re.match(r"^(" + "|".join(M0_FALT) + r")_(\d+)\.bin\.gz$", fn)
        if not m: continue
        with gzip.open(os.path.join(dirn, fn), "rb") as f: raa = f.read()
        if len(raa) % ENS_MEDL: continue
        with gzip.open(os.path.join(dirn, "m0_" + fn), "wb", compresslevel=6) as f: f.write(raa[:len(raa) // ENS_MEDL])
        gjorda.add(m.group(1))
    print(f"  medlem 0-filer för Översikt: {', '.join(sorted(gjorda)) or 'inga'} ({time.time() - t0:.0f} s)", flush=True)
    return sorted(gjorda)


def ens_3h(ut, endir, idxfil, gammal, dtg):
    """3-timmarskörningen (subset-filen) som förut: medlem 0-14 nya, 15-29 ur förra 3-timmarskörningen."""
    import gzip
    vinter = vintersasong(dtg)
    params = dict(SV_PARAM); params.update(SV_VINTER if vinter else {})
    if gammal.get("dtg") == dtg and gammal.get("klar") and all(gammal.get(k) == SV[k] for k in ("y0", "y1", "x0", "x1", "s")) and set(gammal.get("v", [])) == set(params) and gammal.get("vs", {}) == {v: pa["s"] for v, pa in params.items() if pa.get("s")} and gammal.get("lang") == SV_LANG:
        if gammal.get("m0_saknas"): return sv_fyll_m0(ut, endir, idxfil, gammal, dtg, params)   # 30/11
        print(f"Sverige: {dtg} finns redan."); return 0
    # 3/12: körningen finns men utan förlängningen -> bara +39..+60 läggs till (inte hela körningen om)
    if gammal.get("dtg") == dtg and gammal.get("klar") and not gammal.get("lang") and all(gammal.get(k) == SV[k] for k in ("y0", "y1", "x0", "x1", "s")) and all(gsteg(gammal, v_) == pa_["steg"] for v_, pa_ in params.items() if pa_.get("bitar") == 16) and set(gammal.get("v", [])) == set(params) and os.path.isdir(os.path.join(endir, dtg)):
        t0 = time.time(); STAT["anrop"] = 0; STAT["byte"] = 0; m0 = set(gammal.get("m0_saknas", []))
        for v, pa in params.items():
            if not sv_lang(v, pa, dtg, os.path.join(endir, dtg), endir, None, m0): return 1
            print(f"  {v} förlängning klar ({time.time() - t0:.0f} s)", flush=True)
        gammal["tider"] = SV_TIDER + SV_LANG["tider"]; gammal["lang"] = SV_LANG; gammal["m0_saknas"] = sorted(m0)
        with open(idxfil, "w", encoding="utf-8") as f: json.dump(gammal, f, ensure_ascii=False)
        print(f"Sverige: {dtg} förlängd till +{SV_LANG['tider'][-1]} ({time.time() - t0:.0f} s, {STAT['byte'] / 1e6:.0f} MB fran thredds)")
        with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("andrat=ja\n")
        return 0
    t0 = time.time(); STAT["anrop"] = 0; STAT["byte"] = 0
    y0, y1, x0, x1, s_ = SV["y0"], SV["y1"], SV["x0"], SV["x1"], SV["s"]
    ny, nx = (y1 - y0) // s_ + 1, (x1 - x0) // s_ + 1; n = ny * nx
    forra = gammal.get("dtg") if gammal.get("klar") else None
    dtgF = (datetime.strptime(dtg, "%Y%m%dT%HZ") - timedelta(hours=3)).strftime("%Y%m%dT%HZ")
    if forra != dtgF: forra = None
    # 20/11: ateranvand bara om forra korningen har samma ruta (rutan utokades 20/11)
    if forra and any(gammal.get(k) != SV[k] for k in ("y0", "y1", "x0", "x1", "s")): forra = None
    dirn = os.path.join(endir, dtg); os.makedirs(dirn, exist_ok=True)
    print(f"Sverige: {dtg}, {ny}x{nx} punkter (5 km), forra korningen {'finns' if forra else 'saknas'}", flush=True)
    ateranvant = 0; m0_saknas = set()   # 30/11: medlem 0:s sikt/molnbas som inte fanns (det-korningen inte klar)
    gvs = gammal.get("vs", {}) if forra else {}
    for v, pa in params.items():
        # 23/11: egen upplosning per parameter (vinterfalten 10 km)
        s_ = pa.get("s", SV["s"]); ny, nx = (y1 - y0) // s_ + 1, (x1 - x0) // s_ + 1; n = ny * nx
        import numpy as np
        b16 = pa.get("bitar") == 16; sakn = 65535 if b16 else 255
        dt_ = np.dtype("<u2") if b16 else np.dtype(np.uint8)
        forra_v = forra if (forra and (v in SV_PARAM or gvs.get(v) == s_)) else None
        for a, b in SV_BLOCK:
            nt = b - a + 1
            import numpy as np
            koder = [np.full(ENS_MEDL * n, sakn, dtype=dt_) for _ in range(nt)]
            if pa.get("bara_m0"):   # 3/12: bara medlem 0 ur det-filen
                vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"{pa['var']}[{a}:1:{b}][0][{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]"), nt * n) if antal_tider(dtg) > b else None
                if vals is not None and not _tom(pa, _koda_np(pa, vals)):   # 31/12: helt tomt = inte skrivet än
                    kod = _koda_np(pa, vals)
                    for k in range(nt): koder[k][:n] = kod[k * n:(k + 1) * n]
                else: m0_saknas.add(v)
                for k in range(nt):
                    with gzip.open(os.path.join(dirn, f"{v}_{a + k}.bin.gz"), "wb", compresslevel=6) as f: f.write(koder[k].tobytes())
                print(f"  {v} +{a}..+{b} klart, bara medlem 0 ({time.time() - t0:.0f} s)", flush=True)
                continue
            # medlem 0-14
            fr = enc(f"{pa['var']}[{a}:1:{b}][0][0:{ENS_NYA - 1}][{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]")
            vals = hamta_bin(BAS + ENS_FILN(dtg) + ".dods?" + fr, nt * ENS_NYA * n)
            if vals is None: print(f"  {v} +{a}..+{b}: misslyckades - avbryter"); return 1
            kod = _koda_np(pa, vals)
            for k in range(nt): koder[k][:ENS_NYA * n] = kod[k * ENS_NYA * n:(k + 1) * ENS_NYA * n]
            # medlem 15-29: forra korningens 0-14 vid t+3, annars hamta
            saknas = []
            for k in range(nt):
                t = a + k; gf = os.path.join(endir, forra_v, f"{v}_{t + 3}.bin.gz") if forra_v else None
                if gf and os.path.exists(gf):
                    with gzip.open(gf, "rb") as f: g = f.read()
                    if len(g) >= ENS_MEDL * n * dt_.itemsize:
                        gk = np.frombuffer(g, dtype=dt_, count=ENS_NYA * n)
                        if b16: gk = omkoda(gk, gsteg(gammal, v), pa["steg"])   # 10/12
                        koder[k][ENS_NYA * n:] = gk; ateranvant += 1
                    else: saknas.append(k)
                else: saknas.append(k)
            if saknas:
                ka, kb = saknas[0], saknas[-1]
                fr = enc(f"{pa['var']}[{a + ka}:1:{a + kb}][0][{ENS_NYA}:{ENS_MEDL - 1}][{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]")
                vals = hamta_bin(BAS + ENS_FILN(dtg) + ".dods?" + fr, (kb - ka + 1) * ENS_NYA * n)
                if vals is None: print(f"  {v} medl 15-29: misslyckades - avbryter"); return 1
                kod = _koda_np(pa, vals)
                for kk in range(kb - ka + 1): koder[ka + kk][ENS_NYA * n:] = kod[kk * ENS_NYA * n:(kk + 1) * ENS_NYA * n]
            # medlem 0:s sikt/molnbas ur det-filen
            if v in ("sikt", "bas") and all((ko[:n] == sakn).all() for ko in koder):
                fr = enc(f"{pa['var']}[{a}:1:{b}][0][{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]")
                vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + fr, nt * n) if antal_tider(dtg) > b else None
                if vals is not None and not _tom(pa, _koda_np(pa, vals)):   # 31/12: helt tomt = inte skrivet än
                    kod = _koda_np(pa, vals)
                    for k in range(nt): koder[k][:n] = kod[k * n:(k + 1) * n]
                else: m0_saknas.add(v); print(f"  {v} +{a}..+{b}: medlem 0 saknas - det-korningen {dtg} inte klar, fylls i senare", flush=True)
            for k in range(nt):
                with gzip.open(os.path.join(dirn, f"{v}_{a + k}.bin.gz"), "wb", compresslevel=6) as f: f.write(koder[k].tobytes())
            print(f"  {v} +{a}..+{b} klart ({time.time() - t0:.0f} s)", flush=True)
        # 3/12: förlängningen +39..+60 (var 3:e timme, 10 km)
        if not sv_lang(v, pa, dtg, dirn, endir, forra if gammal.get("lang") == SV_LANG else None, m0_saknas, gsteg(gammal, v)): return 1
        print(f"  {v} +{SV_LANG['tider'][0]}..+{SV_LANG['tider'][-1]} (10 km) klart ({time.time() - t0:.0f} s)", flush=True)
    # bara senaste korningen ligger kvar
    for d in os.listdir(endir):
        if d != dtg and os.path.isdir(os.path.join(endir, d)):
            import shutil; shutil.rmtree(os.path.join(endir, d))
    s_ = SV["s"]
    idx = {"dtg": dtg, "bas3": dtg, "tim": False, "klar": True, "y0": y0, "y1": y1, "x0": x0, "x1": x1, "s": s_, "tider": SV_TIDER + SV_LANG["tider"], "lang": SV_LANG, "v": list(params),
           "vs": {v: pa["s"] for v, pa in params.items() if pa.get("s")}, "vsteg": vsteg(params), "vinter": vinter, "m0_saknas": sorted(m0_saknas),
           "lagringMB": round(sum(os.path.getsize(os.path.join(a, f)) for a, _, fs in os.walk(ut) for f in fs) / 1048576, 1),
           "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
    with open(idxfil, "w", encoding="utf-8") as f: json.dump(idx, f, ensure_ascii=False)
    mb = sum(os.path.getsize(os.path.join(dirn, x)) for x in os.listdir(dirn)) / 1e6
    print(f"Sverige klart: {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.0f} MB fran thredds, {mb:.0f} MB filer, {ateranvant} timmar medl. 15-29 fran forra")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("andrat=ja\n")
    return 0


# ===================================================================
# 9/12 (Jakob "Kör förhämtning"): TIMVIS ÖVERSIKT. MEPS kör 5 medlemmar varje timme (kontrollen var 3:e timme) och
# met.no lägger en eftersläpande fil med alla 30 varje timme (TIM_FILN, ca 1 h 50 min efter körtiden), men bara med
# grundfälten (TIM_V). Index i (0-14) = medlem i:s senaste körning, 15-29 = samma medlem 3 h tidigare (kontrollerat
# värde för värde 8/12) - samma ordning som subset-filen.
# Mellan två körningar G -> T (T = timme eller 3-timmarskörning) byts bara de medlemmar som körts sedan G: de hämtas,
# resten kopieras ur G:s filer (tid + k timmar). Fält som inte finns i timfilen (sikt, molnbas, typ, T0) kopieras
# oförändrade från 3-timmarskörningen ("bas3", tidsförskjutna) tills nästa 3-timmarskörning kommer.
# Skalet: ett timsteg hämtar ungefär 1/3 av vad en 3-timmarskörning gör idag (5 nya medlemmar mot 15).
# ===================================================================
TIM_FILN = lambda dtg: "meps_lagged_6_h_latest_2_5km_" + dtg + ".nc"
TIM_V = {"by", "nb", "sno", "t2", "rh", "qff"}   # översiktens fält som finns i timfilen
ENS_ROT = {0: (0, 1, 2, 9, 12), 1: (3, 4, 7, 10, 13), 2: (5, 6, 8, 11, 14)}   # timme % 3 -> medlemmar som körs då
ENS_KLASS = {m: c for c, ms in ENS_ROT.items() for m in ms}
SV_SPEGEL = ("y0", "y1", "x0", "x1", "s")


def _dt(dtg): return datetime.strptime(dtg, "%Y%m%dT%HZ").replace(tzinfo=timezone.utc)


def _timmar(a, b): return int(round((_dt(b) - _dt(a)).total_seconds() / 3600))


def _senaste_kor(i, L):
    """Timmen (som timmar sedan 1970) då medlem i senast kördes, sett från körningen L."""
    hh = int(_dt(L).timestamp() // 3600)
    return hh - ((hh - ENS_KLASS[i]) % 3)


def senaste_tim(efter):
    """Nyaste timfil (inte 00/03/...) som är nyare än 'efter' och komplett (62 tider), annars None."""
    nu = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    for i in range(0, 4):
        d = nu - timedelta(hours=i); dtg = d.strftime("%Y%m%dT%HZ")
        if efter and d <= _dt(efter): return None
        if d.hour % 3 == 0: continue
        code, txt = hamta(BAS + TIM_FILN(dtg) + ".ascii?time", forsok=2, tidsgrans=60)
        m = re.search(r"\ntime\[(\d+)\]", txt) if code == 200 else None
        if m and int(m.group(1)) >= 62: return dtg
        time.sleep(1)
    return None


def _grupper(idxlista):
    """[3,4,7] -> [(3,4),(7,7)] (sammanhängande medlemsindex = ett anrop)."""
    ut = []
    for m in sorted(idxlista):
        if ut and m == ut[-1][1] + 1: ut[-1] = (ut[-1][0], m)
        else: ut.append((m, m))
    return ut


def ens_steg(ut, endir, idxfil, gammal, T, params):
    """Bygger körningen T (timme eller 3-timmarskörning) ur förra översikten G = gammal['dtg']. Returnerar 0/1, eller
    None om det inte går (då tar ens_3h över för en 3-timmarskörning)."""
    import gzip
    import numpy as np
    G = gammal.get("dtg"); gbas = gammal.get("bas3", G); k = _timmar(G, T)
    sub = _dt(T).hour % 3 == 0
    if not (1 <= k <= 6): print(f"Sverige: {T} kan inte byggas ur {G} (k = {k})"); return None
    if not sub and _timmar(gbas, T) > 2: print(f"Sverige: {T} - 3-timmarskörningen {gbas} är för gammal"); return None
    t0 = time.time(); STAT["anrop"] = 0; STAT["byte"] = 0
    y0, y1, x0, x1 = SV["y0"], SV["y1"], SV["x0"], SV["x1"]
    gdir = os.path.join(endir, G); dirn = os.path.join(endir, T); os.makedirs(dirn, exist_ok=True)
    glang = set(gammal.get("lang", {}).get("tider", [])) if gammal.get("lang") else set()
    off3 = 0 if sub else _timmar(gbas, T)
    lang_tider = [t - off3 for t in SV_LANG["tider"]]   # timkörning: 3-timmarskörningens förlängningstider
    m0_saknas = set(); hamtade = 0; kopierade = 0
    for v, pa in params.items():
        s_ = pa.get("s", SV["s"]); b16 = pa.get("bitar") == 16; sakn = 65535 if b16 else 255
        dt_ = np.dtype("<u2") if b16 else np.dtype(np.uint8)
        nytt = sub or v in TIM_V   # får fältet nya data i T?
        # källa för det som måste hämtas: fil, tidsförskjutning, det-fil (medlem 0)
        if sub: fil, off, kor = ENS_FILN(T), 0, T
        elif v in TIM_V: fil, off, kor = TIM_FILN(T), 0, T
        else: fil, off, kor = ENS_FILN(gbas), _timmar(gbas, T), gbas
        def gor_plan(Lold, Lnew, ny_):
            """plan per index: varifrån kommer index j (0-29)? ("G", j_i_G) eller ("F", j)"""
            pl = {}
            for i in range(ENS_NYA):
                rO, rN = _senaste_kor(i, Lold), _senaste_kor(i, Lnew)
                if rO == rN: pl[i] = ("G", i); pl[ENS_NYA + i] = ("G", ENS_NYA + i)
                elif rN - 3 == rO: pl[i] = ("F", i); pl[ENS_NYA + i] = ("G", i)
                else: pl[i] = ("F", i); pl[ENS_NYA + i] = ("F", ENS_NYA + i)
            if pa.get("bara_m0"): pl = {j: (("G", j) if not ny_ else ("F", j)) for j in range(ENS_MEDL)}
            return pl
        Lold = G if (not gammal.get("tim") or v in TIM_V) else gbas
        plan_kort = gor_plan(Lold, T if nytt else Lold, nytt)
        # 9/12 (Jakob: avlasta): förlängningen +39..+60 uppdateras bara var 3:e timme. I en timkörning kopieras den
        # oförändrad (alla fält, 3-timmarskörningens medlemsordning) och ligger på 3-timmarskörningens tider (lang_tider).
        Lold_l = gbas if gammal.get("tim") else G
        plan_lang = gor_plan(Lold_l, T if sub else Lold_l, sub)
        hamtas = sorted(j for j, (a, _) in plan_kort.items() if a == "F")
        for del_, tider in (("kort", SV_TIDER), ("lang", lang_tider)):
            plan = plan_kort if del_ == "kort" else plan_lang
            hamtas_d = sorted(j for j, (a, _) in plan.items() if a == "F")
            fil_d, off_d, kor_d = (ENS_FILN(gbas), off3, gbas) if (del_ == "lang" and not sub) else (fil, off, kor)
            ss = s_ if del_ == "kort" else SV_LANG["s"]
            ny, nx = (y1 - y0) // ss + 1, (x1 - x0) // ss + 1; n = ny * nx; yx = f"[{y0}:{ss}:{y1}][{x0}:{ss}:{x1}]"
            koder = {t: np.full(ENS_MEDL * n, sakn, dtype=dt_) for t in tider}
            behov = {}   # t -> index som ska hämtas
            for t in tider:
                tg = t + k
                gf = os.path.join(gdir, f"{v}_{tg}.bin.gz")
                gok = (tg <= SV_TIDER[-1] if del_ == "kort" else tg in glang) and os.path.exists(gf)
                g = None
                if gok:
                    with gzip.open(gf, "rb") as f: g = np.frombuffer(f.read(), dtype=dt_)
                    if len(g) < ENS_MEDL * n: g = None
                    elif b16: g = omkoda(g, gsteg(gammal, v), pa["steg"])   # 10/12
                if g is None: behov[t] = list(range(ENS_MEDL)); continue
                for j, (a, jg) in plan.items():
                    if a == "G": koder[t][j * n:(j + 1) * n] = g[jg * n:(jg + 1) * n]
                behov[t] = hamtas_d; kopierade += 1
            # hämta: tider med samma behov i sammanhängande block (högst 13 tider per anrop)
            tlista = [t for t in tider if behov[t] and t + off_d <= 61]
            block = []
            for t in tlista:
                if block and tuple(behov[block[-1][-1]]) == tuple(behov[t]) and len(block[-1]) < 13 and t - block[-1][-1] == (1 if del_ == "kort" else 3): block[-1].append(t)
                else: block.append([t])
            for bl in block:
                st = 1 if del_ == "kort" else 3; ta, tb = bl[0], bl[-1]; nt = len(bl); idx_ = behov[ta]
                if pa.get("bara_m0"):
                    if 0 not in idx_: continue
                    vals = hamta_bin(BAS + FIL(kor_d) + ".dods?" + enc(f"{pa['var']}[{ta + off_d}:{st}:{tb + off_d}][0]{yx}"), nt * n) if antal_tider(kor_d) > tb + off_d else None
                    if vals is None: m0_saknas.add(v); continue
                    kod = _koda_np(pa, vals)
                    if _tom(pa, kod): m0_saknas.add(v); continue
                    for q, t in enumerate(bl): koder[t][:n] = kod[q * n:(q + 1) * n]
                    hamtade += 1; continue
                grp = []
                for ma, mb in _grupper(idx_):   # 9/12: högst 10 medlemmar per anrop (30 x 8 tider i ett anrop hann inte på 300 s)
                    while mb - ma >= 10: grp.append((ma, ma + 9)); ma += 10
                    grp.append((ma, mb))
                for ma, mb in grp:
                    nm = mb - ma + 1
                    vals = hamta_bin(BAS + fil_d + ".dods?" + enc(f"{pa['var']}[{ta + off_d}:{st}:{tb + off_d}][0][{ma}:{mb}]{yx}"), nt * nm * n)
                    if vals is None:
                        print(f"  {v} +{ta}..+{tb} medl {ma}-{mb}: misslyckades - avbryter {T} (översikten {G} ligger kvar, nästa körning provar igen)")
                        import shutil; shutil.rmtree(dirn, ignore_errors=True); return 0 if not sub else 1   # 9/12: en timme som misslyckas får inte stoppa resten av förhämtningen
                    kod = _koda_np(pa, vals)
                    for q, t in enumerate(bl): koder[t][ma * n:(mb + 1) * n] = kod[q * nm * n:(q + 1) * nm * n]
                    hamtade += 1
                # medlem 0:s sikt/molnbas saknas i ensemblefilerna -> det-filen för samma körning
                if v in ("sikt", "bas") and 0 in idx_:
                    vals = hamta_bin(BAS + FIL(kor_d) + ".dods?" + enc(f"{pa['var']}[{ta + off_d}:{st}:{tb + off_d}][0]{yx}"), nt * n) if antal_tider(kor_d) > tb + off_d else None
                    kod = _koda_np(pa, vals) if vals is not None else None
                    if kod is None or _tom(pa, kod): m0_saknas.add(v)
                    else:
                        for q, t in enumerate(bl): koder[t][:n] = kod[q * n:(q + 1) * n]
            if v in (gammal.get("m0_saknas") or []) and plan[0][0] == "G": m0_saknas.add(v)
            for t in tider:
                with gzip.open(os.path.join(dirn, f"{v}_{t}.bin.gz"), "wb", compresslevel=6) as f: f.write(koder[t].tobytes())
        print(f"  {v}: {'nya ' + str(len(hamtas)) + ' medlemmar' if hamtas else 'kopierad (' + Lold[9:] + ')'} ({time.time() - t0:.0f} s)", flush=True)
    # stickprov: en rad av byvinden vid +1 ur källfilen ska vara lika med det som byggts (annars är medlemsordningen fel)
    if "by" in params:
        yr = (y0 + y1) // 2 // SV["s"] * SV["s"]; ny, nx = (y1 - y0) // SV["s"] + 1, (x1 - x0) // SV["s"] + 1; n = ny * nx; ry = (yr - y0) // SV["s"]
        vals = hamta_bin(BAS + (ENS_FILN(T) if sub else TIM_FILN(T)) + ".dods?" + enc(f"wind_speed_of_gust[1][0][0:{ENS_MEDL - 1}][{yr}][{x0}:{SV['s']}:{x1}]"), ENS_MEDL * nx)
        if vals is not None:
            kod = _koda_np(SV_PARAM["by"], vals).reshape(ENS_MEDL, nx)
            with gzip.open(os.path.join(dirn, "by_1.bin.gz"), "rb") as f: g = np.frombuffer(f.read(), dtype=np.uint8).reshape(ENS_MEDL, ny, nx)[:, ry, :]
            fel = int((np.abs(kod.astype(int) - g.astype(int)) > 1).sum())
            print(f"  stickprov byvind +1: {fel} avvikande av {kod.size}", flush=True)
            if fel > kod.size // 100:
                print("Sverige: STICKPROVET STÄMMER INTE - medlemsordningen är inte som väntat. Sparar inte.")
                import shutil; shutil.rmtree(dirn); return 1
    for d in os.listdir(endir):
        if d != T and os.path.isdir(os.path.join(endir, d)):
            import shutil; shutil.rmtree(os.path.join(endir, d))
    idx = {"dtg": T, "bas3": T if sub else gbas, "tim": not sub, "klar": True, "y0": y0, "y1": y1, "x0": x0, "x1": x1, "s": SV["s"],
           "tider": SV_TIDER + lang_tider, "lang": {"tider": lang_tider, "s": SV_LANG["s"]}, "v": list(params),
           "vs": {v: pa["s"] for v, pa in params.items() if pa.get("s")}, "vsteg": vsteg(params), "vinter": vintersasong(T), "m0_saknas": sorted(m0_saknas),
           "fran": G, "lagringMB": round(sum(os.path.getsize(os.path.join(a, f)) for a, _, fs in os.walk(ut) for f in fs) / 1048576, 1),
           "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
    with open(idxfil, "w", encoding="utf-8") as f: json.dump(idx, f, ensure_ascii=False)
    print(f"Sverige {T} klart ur {G}: {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.0f} MB fran thredds, {hamtade} hämtade block, {kopierade} kopierade timmar")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("andrat=ja\n")
    return 0


def varv_ens(ut):
    """31/12: kör översikten och gör sedan om medlem 0-filerna (m0_<v>_<t>) om indexet ändrats eller saknar "m0f"."""
    idxfil = os.path.join(ut, "ens", "index.json")
    fore = os.path.getmtime(idxfil) if os.path.exists(idxfil) else 0
    rv = _varv_ens(ut)
    try:
        if os.path.exists(idxfil):
            with open(idxfil, encoding="utf-8") as f: idx = json.load(f)
            dirn = os.path.join(ut, "ens", idx.get("dtg", ""))
            if idx.get("dtg") and os.path.isdir(dirn) and (os.path.getmtime(idxfil) != fore or "m0f" not in idx):
                idx["m0f"] = m0_filer(dirn)
                with open(idxfil, "w", encoding="utf-8") as f: json.dump(idx, f, ensure_ascii=False)
                with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("andrat=ja\n")
    except Exception as e: print(f"  medlem 0-filerna misslyckades: {e}", flush=True)
    return rv


def _varv_ens(ut):
    endir = os.path.join(ut, "ens"); os.makedirs(endir, exist_ok=True)
    idxfil = os.path.join(endir, "index.json")
    def las():
        try:
            with open(idxfil, encoding="utf-8") as f: return json.load(f)
        except Exception: return {}
    gammal = las()
    S = senaste_ens()
    if not S: print("Sverige: ingen komplett ensemblekorning hittad."); return 0
    params = dict(SV_PARAM); params.update(SV_VINTER if vintersasong(S) else {})
    lika = lambda g: g.get("klar") and all(g.get(k) == SV[k] for k in SV_SPEGEL) and set(g.get("v", [])) == set(params) and (g.get("lang") or {}).get("s") == SV_LANG["s"] \
        and g.get("vs", {}) == {v: pa["s"] for v, pa in params.items() if pa.get("s")}
    rv = 0
    # 1) 3-timmarskörningen S (om översikten inte redan bygger på den)
    gbas = gammal.get("bas3", gammal.get("dtg"))
    if gammal.get("tim") and gbas and _dt(gbas) >= _dt(S) and lika(gammal):
        print(f"Sverige: {S} finns redan (timöversikt {gammal['dtg']} bygger på den).")
    elif gammal.get("tim") and lika(gammal) and 1 <= _timmar(gammal["dtg"], S) <= 6:
        r = ens_steg(ut, endir, idxfil, gammal, S, params)
        rv = ens_3h(ut, endir, idxfil, gammal, S) if r is None else r
    else:
        rv = ens_3h(ut, endir, idxfil, gammal, S)
    if rv: return rv
    # 2) timfil T nyare än det som finns
    gammal = las()
    if not lika(gammal) or gammal.get("m0_saknas"): return 0   # 3-timmarskörningen inte helt klar än - timmen tas nästa gång
    T = senaste_tim(gammal["dtg"])
    if not T: print("Sverige: ingen nyare timfil."); return 0
    r = ens_steg(ut, endir, idxfil, gammal, T, params)
    return 0 if r is None else r


# NYTT 23/11 kvall: MARKTRYCK QFF for isobarerna (qff.js). HELA MEPS-omradet i 10 km (var 4:e ruta, 268 x 238) -
# isobarer och H/L blir fel om bara ett utsnitt finns. +0..+66 ur det-filen (medlem 0), hPa i 16 bitar (0,1 hPa,
# little-endian, 65535 = saknas). Bara till R2 (qff/<DTG>/p_<t>.bin.gz + qff/index.json) - inte grenen data.
# Hoppar over om R2 redan har korningen (laser mellanserverns /r2/qff/index.json).
QFF = {"y0": 0, "y1": 1068, "x0": 0, "x1": 948, "s": 4, "tider": 67}   # 23/11 kvall: +0..+66 (Jakob), ca 2 MB/korning
QFF_PA = {"var": "air_pressure_at_sea_level", "konv": lambda v: v / 100.0, "tabell": None, "steg": 0.1, "bitar": 16}


def varv_qff(ut):
    import gzip
    qdir = os.path.join(ut, "qff"); os.makedirs(qdir, exist_ok=True)
    dtg, nt = senaste_korning()
    if not dtg: print("QFF: ingen komplett korning."); return 0
    try:
        req = urllib.request.Request("https://modelltittaren.metvyer.workers.dev/r2/qff/index.json", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=30) as r: g = json.load(r)
        if g.get("dtg") == dtg and g.get("klar") and len(g.get("tider", [])) >= min(QFF["tider"], nt): print(f"QFF: {dtg} finns redan i R2."); return 0
    except Exception as e: print(f"QFF: inget index i R2 ({e})", flush=True)
    t0 = time.time(); STAT["anrop"] = 0; STAT["byte"] = 0
    y0, y1, x0, x1, s_ = QFF["y0"], QFF["y1"], QFF["x0"], QFF["x1"], QFF["s"]
    ny, nx = (y1 - y0) // s_ + 1, (x1 - x0) // s_ + 1; n = ny * nx
    nt_ = min(QFF["tider"], nt)
    dirn = os.path.join(qdir, dtg); os.makedirs(dirn, exist_ok=True)
    for a in range(0, nt_, 13):
        b = min(nt_ - 1, a + 12)
        fr = enc(f"{QFF_PA['var']}[{a}:1:{b}][0][{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]")
        vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + fr, (b - a + 1) * n)
        if vals is None: print(f"QFF +{a}..+{b}: misslyckades - avbryter"); return 1
        kod = _koda_np(QFF_PA, vals)
        for k in range(b - a + 1):
            with gzip.open(os.path.join(dirn, f"p_{a + k}.bin.gz"), "wb", compresslevel=6) as f: f.write(kod[k * n:(k + 1) * n].tobytes())
        print(f"  QFF +{a}..+{b} klart ({time.time() - t0:.0f} s)", flush=True)
    idx = {"dtg": dtg, "klar": True, "y0": y0, "y1": y1, "x0": x0, "x1": x1, "s": s_, "ny": ny, "nx": nx, "tider": list(range(nt_)),
           "steg": 0.1, "enhet": "hPa", "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
    with open(os.path.join(qdir, "index.json"), "w", encoding="utf-8") as f: json.dump(idx, f, ensure_ascii=False)
    mb = sum(os.path.getsize(os.path.join(dirn, x)) for x in os.listdir(dirn)) / 1e6
    print(f"QFF klart: {dtg}, {ny}x{nx}, {nt_} tider, {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.1f} MB fran thredds, {mb:.1f} MB filer")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("qff=ja\n")
    return 0


# NYTT 23/11 kvall: MODELLVARDEN I 2,5 KM FOR ALLA VVIS-STATIONER (VViS − modell i Karta MBR0, vvis.js).
# En gang per korning: ett Sverige-utsnitt i FULL upplosning for yttemp, temp 2 m och fukt 2 m, timmarna +2..+6
# (de som galler "nu" medan korningen ar den senaste). Stationernas rutor plockas ut har; bara ~833 x 5 x 3 varden
# gar vidare (R2 vvmod/senaste.json). Stationslistan fran mellanserverns /vvis.
VVMOD_TIDER = (2, 6)


def varv_vvmod(ut):
    import numpy as np
    vdir = os.path.join(ut, "vvmod"); os.makedirs(vdir, exist_ok=True)
    dtg, nt = senaste_korning()
    if not dtg: print("VViS-modell: ingen korning."); return 0
    def las(url):
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)
    try:
        g = las("https://modelltittaren.metvyer.workers.dev/r2/vvmod/senaste.json")
        if g.get("dtg") == dtg: print(f"VViS-modell: {dtg} finns redan."); return 0
    except Exception as e: print(f"VViS-modell: ingen tidigare fil ({e})", flush=True)
    try: st = las("https://modelltittaren.metvyer.workers.dev/vvis")
    except Exception as e: print(f"VViS-modell: stationslistan gick inte att hamta ({e})"); return 0
    rr = {}
    for x in st:
        try: r_ = ruta(float(x["lat"]), float(x["lon"]))
        except Exception: r_ = None
        if r_: rr[str(x["id"])] = r_
    if not rr: print("VViS-modell: inga stationer."); return 0
    y0 = min(r[0] for r in rr.values()); y1 = max(r[0] for r in rr.values()); x0 = min(r[1] for r in rr.values()); x1 = max(r[1] for r in rr.values())
    ny, nx = y1 - y0 + 1, x1 - x0 + 1; n = ny * nx; a, b = VVMOD_TIDER; nh = b - a + 1
    t0 = time.time(); STAT["anrop"] = 0; STAT["byte"] = 0
    print(f"VViS-modell: {dtg}, {len(rr)} stationer, utsnitt {ny}x{nx} (2,5 km), +{a}..+{b}", flush=True)
    falt = {}
    for k, var in (("t0", "air_temperature_0m"), ("t2", "air_temperature_2m"), ("rh", "relative_humidity_2m")):
        vals = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"{var}[{a}:1:{b}][0][{y0}:1:{y1}][{x0}:1:{x1}]"), nh * n)
        if vals is None: print(f"  {var}: misslyckades - avbryter"); return 0
        falt[k] = np.asarray(vals, dtype=np.float64).reshape(nh, ny, nx)
    def r1(v): return None if not math.isfinite(v) or abs(v) > 1e30 else round(v, 1)
    ut_st = {}
    for sid, (iy, ix) in rr.items():
        T0 = falt["t0"][:, iy - y0, ix - x0] - 273.15; T2 = falt["t2"][:, iy - y0, ix - x0] - 273.15; RH = falt["rh"][:, iy - y0, ix - x0]
        RH = np.where(RH > 1.5, RH / 100, RH)
        with np.errstate(all="ignore"):
            gg = np.log(np.clip(RH, 1e-6, 1)) + 17.62 * T2 / (243.12 + T2); TD = 243.12 * gg / (17.62 - gg)
        ut_st[sid] = [[r1(T0[h]), r1(T2[h]), r1(TD[h])] for h in range(nh)]
    js = {"dtg": dtg, "tider": list(range(a, b + 1)), "falt": ["t0", "t2", "td"], "st": ut_st,
          "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
    with open(os.path.join(vdir, "senaste.json"), "w", encoding="utf-8") as f: json.dump(js, f, separators=(",", ":"))
    print(f"VViS-modell klar: {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.1f} MB fran thredds, {os.path.getsize(os.path.join(vdir, 'senaste.json')) / 1e3:.0f} kB")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("vvmod=ja\n")
    return 0


# NYTT 24/11 (Jakob): BRANDRISK - SMHI:s brandriskprognos (fwif1g, dygn, 12 UTC, ca 7 dagar) som kartor i Modelltittarens
# rutnat med var 2:a ruta (5 km). SMHI:s multipoint ar 2,5 km men ~30 MB JSON per falt och dag -> vi laddar ned EN gang
# per ny SMHI-korning och sparar bara 1 byte per ruta (hogsta vardet bland SMHI-punkterna i rutan).
#   fwi   = FWI-vardet avrundat 0..250 (klassen 1-6 raknas i sidan: <5, 5-11, 11-17, 17-22, 22-28, >=28)
#   gras  = grassfire 1..6 (1 = snotackt, 2 = sasongen slut, 3-6 = lag..mycket stor), torr = forestdry 1..6
#   255 = saknas / utanfor sasong / utanfor Sverige. Bara till R2: brand/<ref>/<falt>_<dag>.bin.gz + brand/index.json.
BRAND_BAS = "https://opendata-download-metfcst.smhi.se/api/category/fwif1g/version/1/daily"
BRAND_FALT = (("fwi", "fwi"), ("gras", "grassfire"), ("torr", "forestdry"))


def varv_brand(ut):
    import numpy as np, gzip as gz
    bdir = os.path.join(ut, "brand"); os.makedirs(bdir, exist_ok=True)
    def las(url, packa=False):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
        with urllib.request.urlopen(req, timeout=180) as r:
            t = r.read(); STAT["anrop"] += 1; STAT["byte"] += len(t)
            return json.loads(gz.decompress(t) if r.headers.get("Content-Encoding") == "gzip" else t)
    STAT["anrop"] = 0; STAT["byte"] = 0; t0 = time.time()
    try: ref = las(BRAND_BAS + "/geotype/point/lon/16/lat/62/data.json")["referenceTime"]
    except Exception as e: print(f"Brandrisk: SMHI svarar inte ({e})"); return 0
    try:
        req = urllib.request.Request("https://modelltittaren.metvyer.workers.dev/r2/brand/index.json", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=30) as r: g = json.load(r)
        if g.get("ref") == ref and g.get("v") == 2: print(f"Brandrisk: {ref} finns redan."); return 0
    except Exception as e: print(f"Brandrisk: inget index ({e})", flush=True)
    vt = las(BRAND_BAS + "/geotype/multipoint/validtime.json").get("validTime", [])
    if not vt: print("Brandrisk: inga tider"); return 0
    S, NY, NX = 2, (LCC["ny"] + 1) // 2, (LCC["nx"] + 1) // 2
    cell = None; dagar = []
    refk = ref.replace("-", "").replace(":", "")[:13] + "Z"
    rdir = os.path.join(bdir, refk); os.makedirs(rdir, exist_ok=True)
    for i, v in enumerate(vt):
        vk = v.replace("-", "").replace(":", "")
        for kort, prm in BRAND_FALT:
            try: j = las(f"{BRAND_BAS}/geotype/multipoint/validtime/{vk}/parameter/{prm}/leveltype/hl/level/0/data.json")
            except Exception as e: print(f"  {prm} {v}: {e}"); continue
            if cell is None:   # SMHI-punkt -> var 2:a ruta i MEPS-natet (Lambert, samma som ruta())
                c = np.asarray(j["geometry"]["coordinates"], dtype=np.float64); lon, lat = c[:, 0], c[:, 1]; L = LCC
                rho = L["RF"] / np.tan(np.pi / 4 + lat * _rad / 2) ** L["n"]; th = L["n"] * (lon - 15) * _rad
                ix = np.rint((rho * np.sin(th) - L["x0"]) / L["dx"]).astype(np.int64); iy = np.rint((L["rho0"] - rho * np.cos(th) - L["y0"]) / L["dx"]).astype(np.int64)
                inne = (ix >= 0) & (ix < L["nx"]) & (iy >= 0) & (iy < L["ny"]); cell = np.where(inne, (iy // S) * NX + ix // S, -1)
                print(f"  {len(cell)} SMHI-punkter, {int(inne.sum())} inom MEPS-omradet", flush=True)
            vals = np.asarray(j["timeSeries"][0]["parameters"][0]["values"], dtype=np.float64)
            # utanfor Sverige har SMHI fyllnadsvarden (FWI mycket stort, klass 15) -> saknas
            ok = (cell >= 0) & (vals >= 0) & (vals < (500 if kort == "fwi" else 7))
            ut8 = np.full(NY * NX, -1.0)
            if kort == "fwi": w = np.clip(np.rint(vals), 0, 250)
            else: w = vals
            np.maximum.at(ut8, cell[ok], w[ok])
            b = np.where(ut8 < 0, 255, ut8).astype(np.uint8)
            with gz.open(os.path.join(rdir, f"{kort}_{i}.bin.gz"), "wb", compresslevel=6) as f: f.write(b.tobytes())
            del j
        dagar.append(v); print(f"  dag {i} ({v}) klar ({time.time() - t0:.0f} s)", flush=True)
    idx = {"v": 2, "ref": ref, "mapp": refk, "dagar": dagar, "s": S, "ny": NY, "nx": NX, "y0": 0, "x0": 0, "falt": [k for k, _ in BRAND_FALT],
           "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
    with open(os.path.join(bdir, "index.json"), "w", encoding="utf-8") as f: json.dump(idx, f)
    mb = sum(os.path.getsize(os.path.join(rdir, x)) for x in os.listdir(rdir)) / 1e6
    print(f"Brandrisk klar: {ref}, {len(dagar)} dagar, {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.0f} MB fran SMHI, {mb:.1f} MB filer")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f: f.write("brand=ja\n")
    return 0


# NYTT 28/11 (Jakob, Ledskikt paket C): LEDSKIKTSKARTA. Hela MEPS-omradet i 10 km (var 4:e ruta, 268 x 238), var 3:e
# timme +0..+66, ur det-filen (medlem 0). Per punkt och timme raknas (samma satt som led.js i sidan):
#   - ledskikt i modellnivaerna fran lagsta nivan (ca 12 m) upp till ca 680 hPa (ca 3 km): M = N + 0,157 z, trapping dar
#     M minskar uppat. For varje ledskikt tjocklek d (bas - topp) och styrka dM -> lagsta fangade frekvens
#     f = c / (2,5 * d * sqrt(dM * 1e-6)) (vagledning, +-faktor 2). Det ledskikt som fangar LAGST frekvens sparas.
#   - avdunstningsskiktet over hav (Monin-Obukhov, se led_avd): hojd och lagsta frekvens. Land = SFX_SST saknas.
# OBS (Jakob 28/11): thredds kostnad = uppackning av hela falt (variabel x niva x timme), inte antal punkter.
# Darfor bara nivaer upp till ca 3 km och var 3:e timme: ca 23 x (2 x ~30 + 4) = ~1500 falt per korning.
# Fil per timme: led/<DTG>/l_<t>.bin.gz = 5 plan a ny*nx byte:
#   0 fkod   lagsta fangade frekvens (alla ledskikt i nivaerna), 0 = inget ledskikt, annars 1 + 40*(log10 f - 7)
#   1 typ    1 ytledskikt, 2 ytbaserat, 3 upplyft (for samma ledskikt), +8 = land
#   2 topp   ledskiktets topp / 20 m (254 = 5080 m eller mer)
#   3 avd    avdunstningsskiktets hojd * 2 (0,5 m), 0 = inget/land, 255 = 60 m eller mer (mycket stabilt, osakert)
#   4 fkodA  avdunstningsskiktets lagsta frekvens (samma kod som plan 0)
LED_K = {"y0": 0, "y1": 1068, "x0": 0, "x1": 948, "s": 4, "tider": list(range(0, 67, 3)), "ptopp": 680e2}
LED_FKOD = (7.0, 40.0)   # kod = 1 + b * (log10 f - a)


def led_psi(zeta):
    """Stabilitetsfunktioner (psi_m, psi_h). Instabilt: Businger-Dyer; stabilt: Beljaars & Holtslag 1991."""
    import numpy as np
    z = np.asarray(zeta, dtype=np.float64)
    zi = np.minimum(z, 0.0); x = (1 - 16 * zi) ** 0.25
    pm_i = 2 * np.log((1 + x) / 2) + np.log((1 + x * x) / 2) - 2 * np.arctan(x) + np.pi / 2
    ph_i = 2 * np.log((1 + x * x) / 2)
    zs = np.maximum(z, 0.0); a, b, c, d = 1.0, 2.0 / 3.0, 5.0, 0.35; ex = np.exp(-d * zs)
    pm_s = -(a * zs + b * (zs - c / d) * ex + b * c / d)
    ph_s = -((1 + 2 * a * zs / 3) ** 1.5 + b * (zs - c / d) * ex + b * c / d - 1)
    return np.where(z < 0, pm_i, pm_s), np.where(z < 0, ph_i, ph_s)


def led_avd(sst, ps, tl, ql, pl, zl, u):
    """Avdunstningsskiktet over hav (bulkmodell av NPS-typ, Monin-Obukhov). Alla argument arrayer (samma form):
    sst havsytans temp (K, NaN = land), ps marktryck (Pa), tl/ql/pl/zl temp (K), specifik fukt, tryck (Pa) och hojd (m)
    pa lagsta modellnivan, u vind 10 m (m/s). Returnerar (hojd m, dM, f Hz) - hojd 0 = inget skikt, NaN = land."""
    import numpy as np
    K, G, NY, GAM = 0.4, 9.80665, 1.5e-5, 0.2857
    sst = np.asarray(sst, dtype=np.float64); hav = np.isfinite(sst)
    ts = np.where(hav, sst, 280.0); es_ = 6.112 * np.exp(17.62 * (ts - 273.15) / (243.12 + ts - 273.15))
    qs = 0.98 * 0.622 * es_ / (ps / 100 - 0.378 * es_)
    th_l = tl * (ps / pl) ** GAM; dth = th_l - ts; dq = ql - qs; U = np.maximum(0.5, u); zt = np.maximum(2.0, zl)
    us = 0.035 * U; L = np.full(ts.shape, 1e6); z0t = np.full(ts.shape, 1e-4)
    for _ in range(20):
        z0 = 0.011 * us * us / G + 0.11 * NY / us
        z0t = np.minimum(1.15e-4, 5.5e-5 * (us * z0 / NY) ** -0.6)
        pm, _ph = led_psi(10.0 / L); _pm, ph = led_psi(zt / L)
        us = np.maximum(0.01, K * U / (np.log(10.0 / z0) - pm))
        tst = K * dth / (np.log(zt / z0t) - ph); qst = K * dq / (np.log(zt / z0t) - ph)
        tvst = tst * (1 + 0.61 * ql) + 0.61 * th_l * qst
        tvst = np.where(np.abs(tvst) < 1e-6, np.where(tvst < 0, -1e-6, 1e-6), tvst)
        L = np.clip(th_l * us * us / (K * G * tvst), -1e6, 1e6)
        L = np.where(np.abs(L) < 1.0, np.sign(L) + (L == 0), L)
    zz = np.geomspace(0.02, 60.0, 90).reshape((-1,) + (1,) * ts.ndim)
    _pm, ph = led_psi(zz / L); lg = np.log(np.maximum(zz, z0t) / z0t) - ph
    th = ts + tst / K * lg; q = np.maximum(0, qs + qst / K * lg)
    p = ps * np.exp(-G * zz / (287.05 * ts)); T = th * (p / ps) ** GAM; e = q * (p / 100) / (0.622 + 0.378 * q)
    M = 77.6 * (p / 100) / T + 3.73e5 * e / (T * T) + 0.157 * zz
    i = np.argmin(M, axis=0); h = zz.reshape(-1)[i]; dM = M[0] - np.take_along_axis(M, i[None], axis=0)[0]
    h = np.where((i == 0) | (dM <= 0) | (h < 0.5), 0.0, h)   # under 0,5 m = inget skikt (mattad luft)
    with np.errstate(all="ignore"): f = np.where(h > 0, 3e8 / (2.5 * h * np.sqrt(np.maximum(dM, 1e-9) * 1e-6)), np.nan)
    h = np.where(hav, h, np.nan)
    return h, dM, f


def led_fkod(f):
    import numpy as np
    with np.errstate(all="ignore"): k = 1 + np.round(LED_FKOD[1] * (np.log10(f) - LED_FKOD[0]))
    return np.where(np.isfinite(k), np.clip(k, 1, 250), 0).astype(np.uint8)


def led_ledskikt(M, z):
    """M, z: (L, P) nerifran och upp (index 0 = lagsta nivan). Returnerar (f, typ, topp) for det ledskikt per punkt
    som fangar lagst frekvens (f NaN = inget). Samma regler som ledLedskikt i led.js."""
    import numpy as np
    L, P = M.shape; neg = M[1:] < M[:-1]; start = np.zeros((L - 1, P), dtype=np.int16)
    for i in range(1, L - 1): start[i] = np.where(neg[i - 1], start[i - 1], i)
    fb = np.full(P, np.nan); typ = np.zeros(P, dtype=np.uint8); topp = np.zeros(P)
    for i in range(L - 1):
        top = neg[i] & (np.ones(P, bool) if i == L - 2 else ~neg[i + 1])
        if not top.any(): continue
        b = start[i]; Mt = M[i + 1]; Mb = np.take_along_axis(M, b[None].astype(np.int64), axis=0)[0]; dM = Mb - Mt
        bas = np.zeros(P); funnen = np.zeros(P, bool)
        for j in range(i, 0, -1):
            c = top & ~funnen & (j <= b) & (M[j - 1] <= Mt)
            if c.any():
                a0, a1, m0, m1 = z[j - 1], z[j], M[j - 1], M[j]
                with np.errstate(all="ignore"): bj = a0 + (a1 - a0) * (Mt - m0) / np.where(m1 - m0 == 0, 1, m1 - m0)
                bas = np.where(c, bj, bas); funnen |= c
        d = z[i + 1] - bas
        with np.errstate(all="ignore"): f = np.where(top & (d > 0) & (dM > 0), 3e8 / (2.5 * d * np.sqrt(np.maximum(dM, 1e-9) * 1e-6)), np.nan)
        t_ = np.where(funnen, 3, np.where(b == 0, 1, 2)).astype(np.uint8)
        bat = np.isfinite(f) & ~(f >= fb)
        fb = np.where(bat, f, fb); typ = np.where(bat, t_, typ); topp = np.where(bat, z[i + 1], topp)
    return fb, typ, topp


def varv_led(ut):
    import gzip
    import numpy as np
    ldir = os.path.join(ut, "led"); os.makedirs(ldir, exist_ok=True)
    dtg, nt = senaste_korning()
    if not dtg: print("Ledskikt: ingen komplett korning."); return 0
    try:
        req = urllib.request.Request("https://modelltittaren.metvyer.workers.dev/r2/led/index.json", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=30) as r: g = json.load(r)
        if g.get("dtg") == dtg and g.get("klar"): print(f"Ledskikt: {dtg} finns redan i R2."); return 0
    except Exception as e: print(f"Ledskikt: inget index i R2 ({e})", flush=True)
    t0 = time.time(); STAT["anrop"] = 0; STAT["byte"] = 0
    st, txt = hamta(BAS + FIL(dtg) + ".ascii?ap,b", forsok=3, tidsgrans=60)
    d = tolka1d(txt) if st == 200 else {}
    ap, bk = np.array(d.get("ap") or []), np.array(d.get("b") or [])
    if len(ap) < NIV or len(bk) < NIV: print("Ledskikt: ap/b saknas - avbryter"); return 0
    k0 = 0
    for k in range(NIV):
        if ap[k] + bk[k] * 101325 >= LED_K["ptopp"]: k0 = max(0, k - 1); break
    nk = NIV - k0
    y0, y1, x0, x1, s_ = LED_K["y0"], LED_K["y1"], LED_K["x0"], LED_K["x1"], LED_K["s"]
    ny, nx = (y1 - y0) // s_ + 1, (x1 - x0) // s_ + 1; n = ny * nx
    tider = [t for t in LED_K["tider"] if t < nt]; yx = f"[{y0}:{s_}:{y1}][{x0}:{s_}:{x1}]"
    print(f"Ledskikt: {dtg}, {ny}x{nx} (10 km), nivaer {k0}-{NIV - 1} ({nk} st), {len(tider)} tider", flush=True)
    dirn = os.path.join(ldir, dtg); os.makedirs(dirn, exist_ok=True)

    def yta(var):   # en markvariabel alla tider i ett anrop -> (len(tider), n)
        a, b = tider[0], tider[-1]
        v = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"{var}[{a}:3:{b}][0]{yx}"), len(tider) * n)
        return None if v is None else np.asarray(v, dtype=np.float64).reshape(len(tider), n)
    PS, SST, WS = yta("surface_air_pressure"), yta("SFX_SST"), yta("wind_speed")
    if PS is None: print("Ledskikt: marktryck saknas - avbryter"); return 0
    if SST is None: print("  SFX_SST saknas - inget avdunstningsskikt, allt raknas som hav", flush=True)
    if WS is None: print("  vind 10 m saknas - 5 m/s antas", flush=True)
    klara = []
    for j, t in enumerate(tider):
        T = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"air_temperature_ml[{t}][{k0}:{NIV - 1}]{yx}"), nk * n)
        Q = hamta_bin(BAS + FIL(dtg) + ".dods?" + enc(f"specific_humidity_ml[{t}][{k0}:{NIV - 1}]{yx}"), nk * n)
        if T is None or Q is None: print(f"  +{t}: misslyckades - hoppar over", flush=True); continue
        T = np.asarray(T, dtype=np.float64).reshape(nk, n)[::-1]; Q = np.maximum(0, np.asarray(Q, dtype=np.float64).reshape(nk, n)[::-1])
        ps = PS[j]; p = (ap[k0:][::-1, None] + bk[k0:][::-1, None] * ps[None])
        tv = T * (1 + 0.608 * Q); z = np.empty_like(T)
        z[0] = 287.05 / 9.80665 * tv[0] * np.log(ps / p[0])
        for i in range(1, nk): z[i] = z[i - 1] + 287.05 / 9.80665 * (tv[i] + tv[i - 1]) / 2 * np.log(p[i - 1] / p[i])
        e = Q * (p / 100) / (0.622 + 0.378 * Q)
        M = 77.6 * (p / 100) / T + 3.73e5 * e / (T * T) + 0.157 * z
        bad = ~np.isfinite(M).all(axis=0) | (T.max(axis=0) > 400)
        M = np.where(bad[None], 0, M)
        f, typ, topp = led_ledskikt(M, z)
        f = np.where(bad, np.nan, f)
        sst = SST[j] if SST is not None else np.full(n, 280.0)
        sst = np.where((sst > 250) & (sst < 320), sst, np.nan)
        land = ~np.isfinite(sst)
        h, _dM, fa = led_avd(sst, ps, T[0], Q[0], p[0], z[0], WS[j] if WS is not None else np.full(n, 5.0))
        pl = np.zeros((5, n), dtype=np.uint8)
        pl[0] = led_fkod(f); pl[1] = typ + np.where(land, 8, 0).astype(np.uint8)
        pl[2] = np.where(np.isfinite(f), np.clip(np.round(topp / 20), 0, 254), 0)
        pl[3] = np.where(np.isfinite(h) & (h > 0), np.where(h >= 59.5, 255, np.clip(np.round(h * 2), 1, 254)), 0)
        pl[4] = np.where(np.isfinite(h) & (h > 0), led_fkod(fa), 0)
        with gzip.open(os.path.join(dirn, f"l_{t}.bin.gz"), "wb", compresslevel=6) as fh: fh.write(pl.tobytes())
        klara.append(t)
        if j % 4 == 0 or j == len(tider) - 1:
            hav = ~land; nl = int((pl[0][hav] > 0).sum()); na = int((pl[3][hav] > 0).sum())
            print(f"  +{t} klart ({time.time() - t0:.0f} s): ledskikt i {nl} av {int(hav.sum())} havspunkter, avdunstningsskikt i {na}", flush=True)
    if not klara: print("Ledskikt: inga timmar kunde hamtas."); shutil.rmtree(dirn, ignore_errors=True); return 0
    idx = {"dtg": dtg, "klar": True, "y0": y0, "y1": y1, "x0": x0, "x1": x1, "s": s_, "ny": ny, "nx": nx, "tider": klara,
           "plan": ["fkod", "typ", "topp20", "avd2", "fkodA"], "fkod": list(LED_FKOD), "nivaer": [k0, NIV - 1],
           "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
    with open(os.path.join(ldir, "index.json"), "w", encoding="utf-8") as fh: json.dump(idx, fh, ensure_ascii=False)
    mb = sum(os.path.getsize(os.path.join(dirn, x)) for x in os.listdir(dirn)) / 1e6
    print(f"Ledskikt klart: {dtg}, {len(klara)} tider, {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.1f} MB fran thredds, {mb:.2f} MB filer")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as fh: fh.write("led=ja\n")
    return 0


def main():
    ut = sys.argv[1] if len(sys.argv) > 1 else "forhamtat"
    if len(sys.argv) > 2 and sys.argv[2] == "tq":   # varv 2 (NYTT 19/11 em)
        return varv_tq(ut)
    if len(sys.argv) > 2 and sys.argv[2] == "ens":  # varv 0 (NYTT 20/11) - Sverigeoversikten
        return varv_ens(ut)
    if len(sys.argv) > 2 and sys.argv[2] == "qff":  # NYTT 23/11 kvall - marktryck for isobarerna (bara R2)
        return varv_qff(ut)
    if len(sys.argv) > 2 and sys.argv[2] == "vvmod":  # NYTT 23/11 kvall - modellvarden 2,5 km for VViS-stationerna (bara R2)
        return varv_vvmod(ut)
    if len(sys.argv) > 2 and sys.argv[2] == "led":  # NYTT 28/11 - ledskiktskartan (bara R2)
        return varv_led(ut)
    if len(sys.argv) > 2 and sys.argv[2] == "brand":  # NYTT 24/11 - SMHI:s brandriskprognos som kartor (bara R2)
        return varv_brand(ut)
    thdir = os.path.join(ut, "th")
    os.makedirs(thdir, exist_ok=True)
    idxfil = os.path.join(thdir, "index.json")
    gammal = {}
    if os.path.exists(idxfil):
        with open(idxfil, encoding="utf-8") as f:
            gammal = json.load(f)
    dtg, nt = senaste_korning()
    if not dtg:
        print("Ingen komplett korning hittad (eller ingen kontakt) - inget gors.")
        return 0
    # 11/12 kvall: STEGVIS. Indexet skrivs efter VARJE gitter ("gitterKlara" = index i GITTER), sa att det som hunnit
    # hamtas finns kvar om thredds ar seg och tiden tar slut (TIDSBUDGET sekunder, kollas fore varje gitter) eller steget
    # avbryts. Nasta korning av skriptet fortsatter med de gitter som saknas for samma korning.
    alla = set(range(len(GITTER)))
    samma = gammal.get("dtg") == dtg and gammal.get("klar")
    klara = (set(gammal["gitterKlara"]) & alla if "gitterKlara" in gammal else set(alla)) if samma else set()
    if samma and klara == alla:
        print(f"{dtg} finns redan - inget gors.")
        return 0
    budget = float(os.environ.get("TIDSBUDGET", "2700"))
    print(f"Hamtar {dtg} ({nt} tider): gitter {sorted(alla - klara)} av {len(GITTER)}" + (" (fortsatter)" if samma else ""), flush=True)
    ny = os.path.join(thdir, dtg)
    os.makedirs(ny, exist_ok=True)
    punkter = dict(gammal.get("punkter", {})) if samma else {}
    gitter = list(gammal.get("gitter", [])) if samma else []
    gset = {(g[0], g[1]) for g in gitter}
    t0 = time.time()
    flyg = {}
    for namn, icao, lat, lon in PUNKTER:
        r = ruta(lat, lon)
        if r: flyg[r] = icao
    gny = os.path.join(GITTER_UT, dtg)
    shutil.rmtree(GITTER_UT, ignore_errors=True); os.makedirs(gny, exist_ok=True)
    nya = 0

    # 13/12 (Jakob "Kor 1"): medan den nya korningens gitter hamtas och laddas upp far sidan anvanda FORRA korningens
    # gitter (filerna ligger kvar i R2 thg/<dtg>/ - gitter_till_r2.sh sparar tva korningar). "gitterForra" foljer med
    # i indexet tills gitter_till_r2.sh satter gitterUte for den nya korningen.
    if samma: forra_g = gammal.get("gitterForra")
    elif gammal.get("gitterUte") and gammal.get("gitter") and gammal.get("dtg"):
        forra_g = {"dtg": gammal["dtg"], "nt": gammal.get("nt"), "tq": bool(gammal.get("gitterTq")), "gitter": gammal["gitter"]}
    else: forra_g = gammal.get("gitterForra")   # forra korningens gitter kom aldrig upp - den fore ligger kvar

    def spara_idx():
        idx = {"dtg": dtg, "nt": nt, "klar": True, "topp": TOPP_FL, "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
               "punkter": punkter, "tq": False, "gitter": gitter, "gitterTq": False, "gitterKlara": sorted(klara), "gitterUte": bool(samma and gammal.get("gitterUte")),
               "gitterTqG": [x for x in (gammal.get("gitterTqG", []) if samma else []) if x in klara]}
        if forra_g and not idx["gitterUte"]: idx["gitterForra"] = forra_g
        with open(idxfil, "w", encoding="utf-8") as f:
            json.dump(idx, f, ensure_ascii=False, indent=1)

    for gi, g in enumerate(GITTER):
        if gi in klara:
            continue
        if time.time() - t0 > budget:
            print(f"Tidsbudgeten ({budget:.0f} s) slut - gitter {sorted(alla - klara)} tas i nasta korning.", flush=True)
            break
        t1 = time.time()
        res = gitter_varv1(dtg, nt, g)
        if not res:
            print(f"{'+'.join(g[0])}: gittret misslyckades", flush=True)
            continue
        for (iy, ix), d in res.items():
            fil = f"{iy}_{ix}.json"
            if (iy, ix) in flyg:
                with open(os.path.join(ny, fil), "w", encoding="utf-8") as f:
                    json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
                punkter[f"{iy}:{ix}"] = fil
            else:
                with open(os.path.join(gny, fil), "w", encoding="utf-8") as f:
                    json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
                if (iy, ix) not in gset:
                    gset.add((iy, ix)); gitter.append([iy, ix, *latlon_ruta(iy, ix)])
        klara.add(gi); nya += 1
        if nya == 1:   # forst nu vet vi att den nya korningen ger nagot: bara senaste korningen sparas
            for namn in os.listdir(thdir):
                p = os.path.join(thdir, namn)
                if os.path.isdir(p) and namn != dtg:
                    shutil.rmtree(p, ignore_errors=True)
            with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
                f.write("andrat=ja\n")
        spara_idx()
        print(f"{'+'.join(g[0])}: {len(res)} punkter, {time.time() - t1:.0f} s", flush=True)
    saknas = [icao for r, icao in flyg.items() if f"{r[0]}:{r[1]}" not in punkter]
    if saknas: print("Flygplatser som saknas an:", saknas, flush=True)
    if not nya:
        print("Inget gitter kunde hamtas - behaller det som finns.")
        if not samma: shutil.rmtree(ny, ignore_errors=True)
        return 0
    print(f"Gitter: {len(os.listdir(gny))} punkter till R2 ({GITTER_UT}/{dtg}), totalt {len(gitter)}; gitter klara {sorted(klara)} av {len(GITTER)}", flush=True)
    print(f"Klart: {len(punkter)} punkter pa {time.time() - t0:.0f} s, {STAT['anrop']} anrop, {STAT['byte'] / 1e6:.1f} MB")
    # logg over forhamtningarna (visas pa statistik.html)
    sfil = os.path.join(ut, "statistik.json")
    logg = []
    try:
        with open(sfil, encoding="utf-8") as f:
            logg = json.load(f)
    except Exception:
        pass
    logg.insert(0, {"tid": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "dtg": dtg, "punkter": len(punkter),
                    "anrop": STAT["anrop"], "byte": STAT["byte"], "sek": round(time.time() - t0)})
    with open(sfil, "w", encoding="utf-8") as f:
        json.dump(logg[:STAT_MAX], f, ensure_ascii=False, indent=0)
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
        f.write("andrat=ja\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
