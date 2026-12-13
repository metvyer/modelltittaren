# Modelltittaren - STORSKALIGT LYFT ENLIGT TRENBERTH (13/12 Jakob "Kör"). Fliken Lyft under Konvektion.
#
# VAD: forceringen i den kvasigeostrofiska omegaekvationen skriven som Trenberth (1978, Mon. Wea. Rev. 106, 131-137):
#   uppåtrörelse där TERMALVINDEN advekterar cyklonal virvling. Samma karta som nr 2 i Oscar van der Veldes
#   "Guide to using Convective Weather Maps" (2007): advektion av geostrofisk virvling på mellannivån med termalvinden
#   mellan en låg och en hög nivå, plus mellannivåns höjdkurvor.
#     termalvind  V_T = (g/f) k x grad(Z_hög - Z_låg)
#     virvling    zeta = (g/f) laplace(Z_mitt),  eta = zeta + f
#     fältet      A = -V_T . grad(eta) = -(g/f) J(Z_hög - Z_låg, eta)        [s^-2]   A > 0 = lyft
#   Det är FORCERINGEN (tecken och mönster) - inte vertikalhastigheten. Kvalitativt, gäller ca 700-350 hPa.
#
# TVÅ MODELLER, SAMMA RÄKNING (funktionen trenberth):
#   IFS  (ECMWF öppna data, 0,25 grader): 925 / 600 / 300 hPa, +0..+144 h var 3:e timme, hela Europakartan.
#        https://data.ecmwf.int/forecasts/<dag>/<HH>z/ifs/0p25/oper/<dag><HH>0000-<steg>h-oper-fc.grib2 (+ .index).
#        Bara de tre fälten per steg hämtas (Range ur indexfilen). Inget konto, ingen nyckel. CC BY 4.0.
#   MEPS (medlem 0, thredds.met.no):      925 / 500 / 300 hPa (600 finns inte), +0..+66 h var 3:e timme, MEPS-rutan.
#        Var 10:e punkt (25 km). Två anrop per körning (69 fält). CC BY 4.0 / NLOD.
#   Allt räknas på sidans kartprojektion (Lambert, konform) i ett rutnät med 25 km maskor; kartfaktorn m ingår
#   (grad = m * grad_rutnät, laplace och J får m^2). Höjdfälten jämnas ut (Gauss) före derivatorna - metoden gäller
#   synoptisk skala, 2,5 km-detaljer blir bara brus.
#
# TILL R2 (läses av lyft.js via mellanservern /r2/lyft/...):
#   lyft/<DTG>/ifs_<i>.bin.gz, lyft/<DTG>/meps_<i>.bin.gz   i = stegets nummer (0 = +0 h, 1 = +3 h ...)
#       först n byte int8: A / Q_STEG (-127..127), -128 = saknas;  sedan n uint16 (little endian): mellannivåns höjd i m
#       (utjämnad), 0 = saknas.  n = nx * ny, RAD 0 = SÖDER (som sidans övriga fält).
#   lyft/index.json   { ifs: { dtg, steg_h, n, o: {x0,y0,s,nx,ny}, nivaer, ... , aldre: [dtg] }, meps: {...}, logg, status }
# Två körningar per modell sparas. Körs av .github/workflows/lyft.yml två gånger i timmen; gör inget om inget nytt finns.
import datetime as dt
import gzip
import json
import math
import os
import struct
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.request

import numpy as np

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B = "s3://modelltittaren-data/"
MS = "https://modelltittaren.metvyer.workers.dev/r2/"
UA = "Modelltittaren-lyft (github.com/metvyer/modelltittaren)"
UT = "ut_lyft"

# --- kartprojektionen (som sidan och MEPS) ---
LCC = "+proj=lcc +lat_0=63.3 +lon_0=15 +lat_1=63.3 +lat_2=63.3 +R=6371000 +units=m +no_defs"
X0, Y0, DX = -1060084.0, -1332517.9, 2500.0          # MEPS-rutans sydvästra hörn (m) och maskvidd
LAT0 = 63.3
S = 10                                                # var 10:e MEPS-punkt = 25 km
O_MEPS = {"x0": 0, "y0": 0, "s": S, "nx": 95, "ny": 107}            # 0..940, 0..1060 (MEPS-rutan 949 x 1069)
O_IFS = {"x0": -1400, "y0": -920, "s": S, "nx": 325, "ny": 218}     # sidans Europakarta (x -1406..1844, y -184..1988)

# --- räkningen ---
G = 9.80665; OMEGA = 7.292e-5
SIGMA_KM = 150.0        # Gauss-utjämning av höjdfälten före derivatorna (sigma, km på kartan vid 63 N). Provat 13/12: 100 gav brus, 150 gav 88 % samma tecken som modellens omega där fältet är starkt
SIGMA_UT_KM = 75.0     # lätt utjämning av det färdiga fältet
KANT = 5                # MEPS: så många rutor närmast kanten sätts som saknade (derivator + utjämning + modellens randzon)
IFS_MARG = 14           # IFS räknas på ett rutnät som är så här många rutor större åt varje håll och klipps sedan - inga kanteffekter
LAT_MIN = 22.0          # söder om detta visas inget (geostrofin duger inte, f litet)
Q_STEG = 1.0e-10        # s^-2 per steg i filen (int8): +-127 steg = +-1,27e-8 (99 % av värdena ligger under 0,5e-8)
STEG_H = 3
IFS_MAX_H = 144
MEPS_MAX_H = 66
BEHALL = 2              # körningar per modell i R2

# --- IFS ---
IFS_ROT = "https://data.ecmwf.int/forecasts/"
IFS_NIV = (925, 600, 300)
# --- MEPS ---
MEPS_BAS = "https://thredds.met.no/thredds/dodsC/mepslatest/"
MEPS_FIL = lambda dtg: "meps_det_2_5km_" + dtg + ".ncml"
MEPS_NIV = (925, 500, 300)
MEPS_PL = [50, 100, 150, 200, 250, 300, 400, 500, 700, 800, 850, 925, 1000]   # det-filens trycknivåer (kontrolleras mot filen)

LOGG = []
def logg(*a):
    t = " ".join(str(x) for x in a); print(t, flush=True); LOGG.append(t)


def aws(*a):
    return subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)


def get(url, rng=None, tidsgrans=120, forsok=3):
    """Bytes från en adress (ett anrop i taget). None = finns inte (404) eller gick inte."""
    for f in range(1, forsok + 1):
        try:
            h = {"User-Agent": UA}
            if rng: h["Range"] = "bytes=%d-%d" % rng
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=tidsgrans) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (400, 403, 404, 416): return None
            print(f"  svar {e.code}", flush=True)
        except Exception as e:
            print(f"  fel {e}", flush=True)
        if f < forsok: time.sleep(20 * f)
    return None


# ---------------- rutnät och räkning ----------------
def rutnat(o, marg=0):
    """lat, lon [ny, nx] för rutnätet o (rad 0 = söder), med marg extra rutor runt om."""
    from pyproj import Proj
    xx, yy = np.meshgrid(X0 + DX * (o["x0"] + o["s"] * np.arange(-marg, o["nx"] + marg)), Y0 + DX * (o["y0"] + o["s"] * np.arange(-marg, o["ny"] + marg)))
    lon, lat = Proj(LCC)(xx, yy, inverse=True)
    return lat, lon


def kartfaktor(lat):
    """Lamberts konforma kon som tangerar vid LAT0: m = avstånd på kartan / avstånd på jorden."""
    f0 = math.radians(LAT0); n = math.sin(f0); f = np.radians(lat)
    return math.cos(f0) / np.cos(f) * (math.tan(math.pi / 4 + f0 / 2) / np.tan(math.pi / 4 + f / 2)) ** n


def jamna(a, sigma):
    """Gauss-utjämning (sigma i rutor). Kanten: udda spegling (2*kantvärdet - spegelbilden) så att lutningen bevaras -
    vanlig spegling ger ett veck i kanten som derivatorna gör om till kraftiga falska värden. NaN får inte förekomma."""
    if sigma <= 0: return a
    r = max(1, int(math.ceil(3 * sigma))); k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if x == ax else (0, 0) for x in (0, 1)], mode="reflect", reflect_type="odd")   # udda spegling: lutningen fortsätter över kanten
        a = np.apply_along_axis(lambda v: np.convolve(v, k, mode="valid"), ax, p)
    return a


def trenberth(z_lag, z_mitt, z_hog, lat, d, kant=None):
    """Höjdfält i meter [ny, nx] (rad 0 = söder) på det konforma rutnätet med maskvidd d (m på kartan).
    Ger (A [s^-2], mellannivåns utjämnade höjd [m]); A > 0 = cyklonal virvlingsadvektion med termalvinden = lyft."""
    sig = SIGMA_KM * 1000.0 / d
    zl, zm, zh = (jamna(np.asarray(z, dtype=np.float64), sig) for z in (z_lag, z_mitt, z_hog))
    m = kartfaktor(lat); f = 2 * OMEGA * np.sin(np.radians(lat))
    f = np.where(np.abs(f) < 1e-5, np.nan, f)
    lap = np.full(zm.shape, np.nan)
    lap[1:-1, 1:-1] = (zm[1:-1, 2:] + zm[1:-1, :-2] + zm[2:, 1:-1] + zm[:-2, 1:-1] - 4 * zm[1:-1, 1:-1]) / d ** 2
    eta = G / f * m ** 2 * lap + f
    def ddx(a):
        r = np.full(a.shape, np.nan); r[:, 1:-1] = (a[:, 2:] - a[:, :-2]) / (2 * d); return r
    def ddy(a):
        r = np.full(a.shape, np.nan); r[1:-1, :] = (a[2:, :] - a[:-2, :]) / (2 * d); return r
    dz = zh - zl
    A = -(G / f) * m ** 2 * (ddx(dz) * ddy(eta) - ddy(dz) * ddx(eta))
    ok = np.isfinite(A)
    if SIGMA_UT_KM > 0 and ok.any():      # lätt utjämning av resultatet (kanten fylls tillfälligt med 0)
        A = jamna(np.where(ok, A, 0.0), SIGMA_UT_KM * 1000.0 / d)
    k = KANT if kant is None else kant
    if k > 0: A[:k, :] = np.nan; A[-k:, :] = np.nan; A[:, :k] = np.nan; A[:, -k:] = np.nan
    A[lat < LAT_MIN] = np.nan
    return A, zm


def packa(A, zm):
    q = np.full(A.shape, -128, dtype=np.int8); ok = np.isfinite(A)
    q[ok] = np.clip(np.round(A[ok] / Q_STEG), -127, 127).astype(np.int8)
    z = np.where(np.isfinite(zm), np.clip(np.round(zm), 1, 65535), 0).astype("<u2")
    return q.tobytes() + z.tobytes()


# ---------------- IFS ----------------
def ifs_adress(dag, hh, steg, strom="oper"):
    return f"{IFS_ROT}{dag}/{hh:02d}z/ifs/0p25/{strom}/{dag}{hh:02d}0000-{steg}h-{strom}-fc"


def ifs_senaste(nu=None):
    """Nyaste körningen där sista steget (+IFS_MAX_H) ligger ute -> (dtg, dag, hh, ström) eller None."""
    nu = nu or dt.datetime.now(dt.timezone.utc)
    t = nu.replace(minute=0, second=0, microsecond=0); t -= dt.timedelta(hours=t.hour % 6)
    for _ in range(6):                       # högst 30 h bakåt
        dag, hh = t.strftime("%Y%m%d"), t.hour
        for strom in ("oper", "scda"):
            if get(ifs_adress(dag, hh, IFS_MAX_H, strom) + ".index", tidsgrans=30, forsok=1) is not None:
                return t.strftime("%Y%m%dT%HZ"), dag, hh, strom
        t -= dt.timedelta(hours=6)
    return None


def ifs_falt(dag, hh, steg, strom):
    """De tre höjdfälten för ett steg -> {nivå: (värden [nj, ni] norr först, lat0, lon0, dlat, dlon)} eller None."""
    import eccodes
    bas = ifs_adress(dag, hh, steg, strom)
    idx = get(bas + ".index", tidsgrans=60)
    if idx is None: return None
    rader = [json.loads(l) for l in idx.decode("utf-8", "replace").splitlines() if l.strip().startswith("{")]
    ut = {}
    for niv in IFS_NIV:
        r = next((x for x in rader if x.get("param") == "gh" and x.get("levtype") == "pl" and str(x.get("levelist")) == str(niv)), None)
        if not r: return None
        buf = get(bas + ".grib2", rng=(r["_offset"], r["_offset"] + r["_length"] - 1))
        if not buf or len(buf) != r["_length"]: return None
        h = eccodes.codes_new_from_message(buf)
        try:
            ni, nj = eccodes.codes_get(h, "Ni"), eccodes.codes_get(h, "Nj")
            v = eccodes.codes_get_values(h).reshape(nj, ni)
            la0 = eccodes.codes_get(h, "latitudeOfFirstGridPointInDegrees"); lo0 = eccodes.codes_get(h, "longitudeOfFirstGridPointInDegrees")
            dla = eccodes.codes_get(h, "jDirectionIncrementInDegrees"); dlo = eccodes.codes_get(h, "iDirectionIncrementInDegrees")
            if eccodes.codes_get(h, "jScansPositively"): v = v[::-1, :]; la0 = la0 + dla * (nj - 1)
            if eccodes.codes_get(h, "iScansNegatively"): v = v[:, ::-1]; lo0 = lo0 - dlo * (ni - 1)
        finally:
            eccodes.codes_release(h)
        ut[niv] = (v, la0, lo0, dla, dlo)
    return ut


def till_rutnat(v, la0, lo0, dla, dlo, lat, lon):
    """Bilinjärt från ett regelbundet lat/lon-fält (rad 0 = nord, runt hela jorden i öst-väst) till punkterna lat/lon."""
    nj, ni = v.shape
    fj = np.clip((la0 - lat) / dla, 0, nj - 1.001); fi = ((lon - lo0) % 360.0) / dlo
    j = np.floor(fj).astype(int); i = np.floor(fi).astype(int); tj = fj - j; ti = fi - i
    i0 = i % ni; i1 = (i + 1) % ni
    return (v[j, i0] * (1 - ti) + v[j, i1] * ti) * (1 - tj) + (v[j + 1, i0] * (1 - ti) + v[j + 1, i1] * ti) * tj


def gor_ifs(gammal):
    s = ifs_senaste()
    if not s: logg("IFS: hittar ingen komplett körning"); return None
    dtg, dag, hh, strom = s
    if gammal.get("dtg") == dtg and not os.environ.get("TVINGA"): logg("IFS: redan klar", dtg); return gammal
    logg("IFS: ny körning", dtg, "(" + strom + ")")
    M = IFS_MARG; lat, lon = rutnat(O_IFS, M); d = DX * S; t0 = time.time(); n = 0; storlek = 0; mx = 0.0
    os.makedirs(os.path.join(UT, dtg), exist_ok=True)
    for i, steg in enumerate(range(0, IFS_MAX_H + 1, STEG_H)):
        F = ifs_falt(dag, hh, steg, strom)
        if F is None: logg(f"IFS: +{steg} h gick inte att hämta - avbryter (försöker igen nästa gång)"); return None
        z = [till_rutnat(*F[niv], lat, lon) for niv in IFS_NIV]
        A, zm = trenberth(z[0], z[1], z[2], lat, d, kant=0); A = A[M:-M, M:-M]; zm = zm[M:-M, M:-M]
        if not np.isfinite(A).any() or np.nanmax(np.abs(A)) > 1e-6 or not (2500 < np.nanmean(zm) < 5500): logg(f"IFS: +{steg} h orimligt fält - avbryter"); return None
        mx = max(mx, float(np.nanpercentile(np.abs(A), 99.5)))
        fil = os.path.join(UT, dtg, f"ifs_{i}.bin.gz")
        with gzip.open(fil, "wb", compresslevel=6) as f: f.write(packa(A, zm))
        storlek += os.path.getsize(fil); n += 1
    logg(f"IFS: {n} steg på {time.time() - t0:.0f} s, {storlek / 1e3:.0f} kB till R2, 99,5-percentil |A| högst {mx:.2e} s^-2")
    return {"dtg": dtg, "steg_h": STEG_H, "n": n, "o": O_IFS, "nivaer": list(IFS_NIV), "modell": "IFS 0,25° (ECMWF öppna data)",
            "klar": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}


# ---------------- MEPS ----------------
def dods(url, n, tidsgrans=300):
    """thredds .dods -> n float32 (första variabeln) eller None."""
    buf = get(url, tidsgrans=tidsgrans, forsok=3)
    if not buf: return None
    i = buf.find(b"\nData:\n")
    if i < 0: return None
    p = i + 7; antal = struct.unpack(">I", buf[p:p + 4])[0]
    if antal < n: return None
    return np.frombuffer(buf, dtype=">f4", count=n, offset=p + 8).astype(np.float64)


def meps_senaste():
    """Körningen som sidans förhämtning är klar med (så att vi inte belastar thredds samtidigt som den) -> dtg eller None."""
    try:
        j = json.loads(get("https://metvyer.github.io/modelltittaren/forhamtat/th/index.json?x=" + str(int(time.time())), tidsgrans=30) or b"{}")
        return j.get("dtg") if j.get("klar") else None
    except Exception:
        return None


def gor_meps(gammal):
    dtg = meps_senaste()
    if not dtg: logg("MEPS: ingen klar körning i förhämtningens index"); return None
    if gammal.get("dtg") == dtg and not os.environ.get("TVINGA"): logg("MEPS: redan klar", dtg); return gammal
    logg("MEPS: ny körning", dtg)
    U = MEPS_BAS + MEPS_FIL(dtg); enc = lambda q: q.replace("[", "%5B").replace("]", "%5D")
    txt = get(U + ".ascii?pressure", tidsgrans=60)
    if not txt: logg("MEPS: filen svarar inte"); return None
    try: pl = [float(x) for x in txt.decode().strip().splitlines()[-1].split(",")]
    except Exception: pl = []
    if [int(x) for x in pl] != MEPS_PL: logg("MEPS: oväntade trycknivåer", pl); return None
    k = [MEPS_PL.index(x) for x in MEPS_NIV]            # 925 -> 11, 500 -> 7, 300 -> 5
    o = O_MEPS; ny, nx = o["ny"], o["nx"]; nt = MEPS_MAX_H // STEG_H + 1
    yx = f"[0:{S}:{(ny - 1) * S}][0:{S}:{(nx - 1) * S}]"; tt = f"[0:{STEG_H}:{MEPS_MAX_H}]"
    t0 = time.time(); Z = {}
    for niv, ki in zip(MEPS_NIV, k):                    # ett anrop per nivå (23 fält), ett i taget
        v = dods(U + ".dods?" + enc(f"geopotential_pl{tt}[{ki}]{yx}"), nt * ny * nx)
        if v is None: logg(f"MEPS: {niv} hPa gick inte att hämta - avbryter"); return None
        Z[niv] = v.reshape(nt, ny, nx) / G
        time.sleep(2)
    logg(f"MEPS: {3 * nt} fält hämtade på {time.time() - t0:.0f} s")
    lat, lon = rutnat(o); d = DX * S; storlek = 0; mx = 0.0
    os.makedirs(os.path.join(UT, dtg), exist_ok=True)
    for i in range(nt):
        z = [Z[niv][i] for niv in MEPS_NIV]
        if any((not np.isfinite(a).all()) or a.max() > 2e4 for a in z): logg(f"MEPS: steg {i} har saknade värden - avbryter"); return None
        A, zm = trenberth(z[0], z[1], z[2], lat, d)
        if not np.isfinite(A).any() or np.nanmax(np.abs(A)) > 1e-6 or not (4500 < np.nanmean(zm) < 6200): logg(f"MEPS: steg {i} orimligt fält - avbryter"); return None
        mx = max(mx, float(np.nanpercentile(np.abs(A), 99.5)))
        fil = os.path.join(UT, dtg, f"meps_{i}.bin.gz")
        with gzip.open(fil, "wb", compresslevel=6) as f: f.write(packa(A, zm))
        storlek += os.path.getsize(fil)
    logg(f"MEPS: {nt} steg, {storlek / 1e3:.0f} kB till R2, 99,5-percentil |A| högst {mx:.2e} s^-2")
    return {"dtg": dtg, "steg_h": STEG_H, "n": nt, "o": o, "nivaer": list(MEPS_NIV), "modell": "MEPS medlem 0 (MET Norway), var 10:e punkt",
            "klar": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}


# ---------------- huvud ----------------
def ladda_upp(namn, ny, gammal):
    """Lägger upp den nya körningens filer, städar bort äldre än BEHALL. Ger posten till index (med 'aldre')."""
    dtg = ny["dtg"]
    r = aws("cp", os.path.join(UT, dtg), B + f"lyft/{dtg}/", "--recursive", "--exclude", "*", "--include", f"{namn}_*.bin.gz", "--content-type", "application/octet-stream")
    if r.returncode: logg(namn, "uppladdningen misslyckades:", r.stderr[-300:]); return None
    kedja = [x for x in [gammal.get("dtg")] + list(gammal.get("aldre", [])) if x and x != dtg]
    for x in kedja[BEHALL - 1:]:
        aws("rm", B + f"lyft/{x}/", "--recursive", "--exclude", "*", "--include", f"{namn}_*.bin.gz")
    ny = dict(ny); ny["aldre"] = kedja[:BEHALL - 1]
    return ny


def main():
    try: gammal = json.loads(get(MS + "lyft/index.json?x=" + str(int(time.time())), tidsgrans=30, forsok=1) or b"{}")
    except Exception: gammal = {}
    idx = {k: gammal[k] for k in ("ifs", "meps") if isinstance(gammal.get(k), dict)}
    status = 0; andrat = False
    for namn, gor in (("ifs", gor_ifs), ("meps", gor_meps)):
        if os.environ.get("BARA") and os.environ["BARA"] != namn: continue
        try:
            g = idx.get(namn, {}); ny = gor(g)
            if ny is None: status = 1; continue
            if ny is g: continue
            if os.environ.get("AWS_ACCESS_KEY_ID"):
                ny = ladda_upp(namn, ny, g)
                if ny is None: status = 1; continue
            idx[namn] = ny; andrat = True
        except Exception:
            logg(namn, traceback.format_exc()[-1200:]); status = 1
    idx["q_steg"] = Q_STEG; idx["saknas"] = -128
    idx["kalla"] = {"ifs": "ECMWF IFS (öppna data), CC BY 4.0 - bearbetat", "meps": "MET Norway MEPS, CC BY 4.0 - bearbetat"}
    idx["uppdaterad"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"); idx["status"] = status
    idx["logg"] = (LOGG if andrat or status else gammal.get("logg", LOGG))[-30:]
    os.makedirs(UT, exist_ok=True)
    json.dump(idx, open(os.path.join(UT, "index.json"), "w"), ensure_ascii=False)
    if os.environ.get("AWS_ACCESS_KEY_ID") and (andrat or status != gammal.get("status")):
        aws("cp", os.path.join(UT, "index.json"), B + "lyft/index.json", "--content-type", "application/json")
    return status


if __name__ == "__main__":
    sys.exit(main())
