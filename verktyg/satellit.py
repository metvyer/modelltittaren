# Modelltittaren - SATELLIT, egen RGB ur rådata (4/12 Jakob, prov). Alla 16 kanaler.
# Hämtar senaste timscenen (hel timme = "Core"-data, fri under CC BY 4.0) från MTG FCI Level 1c (EUMETSAT Data Store,
# samling EO:EUM:DAT:0662), bara de remsor (chunks) som täcker MEPS-området, läser kanalerna med satpy och lägger
# om dem till MEPS-rutnätet (Lambert, varannan punkt = 5 km). Varje kanal sparas för sig som ljustemperatur
# (uint16, (T - 150 K) * 100, 0 = saknas, gzip) i R2 sat/<tid>/<kanal>.bin.gz + sat/index.json. Sidan blandar RGB själv.
# Inloggning: GitHub-hemligheterna EUMDAC_USER och EUMDAC_PW (OAuth2, API v2) - reserv EUMETSAT_KEY/SECRET (v1). Aldrig i koden.
# Källa att ange: "Innehåller modifierad EUMETSAT Meteosat-data <år>". Kontot måste ha godkänt licensen "Meteosat > 1 hr latency" (annars 403).
import datetime as dt
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import time
import traceback

import numpy as np

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B = "s3://modelltittaren-data/"
MS = "https://modelltittaren.metvyer.workers.dev/r2/"
UT = "ut_sat"; RA = "ra_sat"
SAMLING = "EO:EUM:DAT:0662"   # FCI L1c FDHSI full disk (2 km IR, 1 km VIS)
# alla 16 FCI-kanaler (filnamn, satpy-namn). Synliga/NIR = reflektans i % (korrigerad för solhöjden, zenit tak 80°),
# IR = ljustemperatur i K. Remsorna innehåller alla kanaler - fler kanaler kostar ingen extra nedladdning.
KANALER = [("vis04", "vis_04"), ("vis05", "vis_05"), ("vis06", "vis_06"), ("vis08", "vis_08"), ("vis09", "vis_09"), ("nir13", "nir_13"),
           ("nir16", "nir_16"), ("nir22", "nir_22"), ("ir38", "ir_38"), ("wv63", "wv_63"), ("wv73", "wv_73"), ("ir87", "ir_87"),
           ("ir97", "ir_97"), ("ir105", "ir_105"), ("ir123", "ir_123"), ("ir133", "ir_133")]
SOL = {"vis04", "vis05", "vis06", "vis08", "vis09", "nir13", "nir16", "nir22", "r38"}   # r38 = solkomponenten i 3,8 µm (reflektans)
REMSOR = os.environ.get("REMSOR", "34-40")   # vilka remsor (1-40, söder -> norr) som behövs för MEPS-området
BEHALL = 24   # antal scener som ligger kvar i index
FORDROJ = int(os.environ.get("FORDROJ", "65"))   # minuter efter scenens slut innan den räknas som > 1 h

# MEPS-rutnätet (samma som forhamta.LCC), varannan punkt
LCC = "+proj=lcc +lat_0=63.3 +lon_0=15 +lat_1=63.3 +lat_2=63.3 +R=6371000 +units=m +no_defs"
X0, Y0, DX, NX, NY, S = -1060084.0, -1332517.9, 2500.0, 949, 1069, 2
NX2, NY2 = (NX - 1) // S + 1, (NY - 1) // S + 1

LOGG = []
def logg(*a):
    t = " ".join(str(x) for x in a); print(t, flush=True); LOGG.append(t)


def aws(*a):
    # 17/12: "ls" tål inte --only-show-errors (gav fel -> scenlistan blev tom och indexet höll bara senaste scenen)
    return subprocess.run(["aws", "s3", *a, "--endpoint-url", E] + ([] if a and a[0] == "ls" else ["--only-show-errors"]), capture_output=True, text=True)


def remsor():
    a, b = (int(x) for x in REMSOR.split("-")); return set(range(a, b + 1))


def hitta_scen(ds):
    """Senaste scen som börjar på hel timme (Core). Letar bakåt upp till 4 h."""
    coll = ds.get_collection(SAMLING)
    nu = dt.datetime.utcnow()
    prods = list(coll.search(dtstart=nu - dt.timedelta(hours=6), dtend=nu))
    logg(f"{len(prods)} scener senaste 6 h")
    hel = []
    for p in prods:
        t = p.sensing_start
        slut = getattr(p, "sensing_end", None) or t + dt.timedelta(minutes=10)
        # första upprepningen i timmen (startar ca hh:00), och minst 1 h gammal - färskare kräver licensen "< 1 hr latency" (403)
        if t.minute < 10 and nu - slut > dt.timedelta(minutes=FORDROJ):
            hel.append((t, p))
    hel.sort(key=lambda x: x[0])
    return hel


def hamta_filer(p):
    """Laddar ner BODY-remsorna i REMSOR ur produkten. Returnerar filnamnen."""
    vill = remsor(); ut = []
    ent = list(p.entries)
    logg(f"{len(ent)} filer i produkten, t.ex. {ent[:2]}")
    os.makedirs(RA, exist_ok=True)
    for e in ent:
        if "BODY" not in e or not e.endswith(".nc"): continue
        m = re.search(r"_(\d{4})\.nc$", e)
        if not m or int(m.group(1)) not in vill: continue
        mal = os.path.join(RA, os.path.basename(e)); t0 = time.time()
        for forsok in range(4):   # nedladdningen avbryts ibland - försök igen, och kontrollera att filen går att öppna
            try:
                with p.open(entry=e) as f, open(mal, "wb") as g: shutil.copyfileobj(f, g)
                import netCDF4; netCDF4.Dataset(mal).close(); break
            except Exception as ex:
                logg(f"  remsa {int(m.group(1))}: försök {forsok + 1} misslyckades ({str(ex)[:80]})"); time.sleep(10 * (forsok + 1))
        else: raise RuntimeError(f"remsa {int(m.group(1))} gick inte att hämta")
        logg(f"  remsa {int(m.group(1))}: {os.path.getsize(mal) / 1e6:.1f} MB på {time.time() - t0:.0f} s")
        ut.append(mal)
    return ut


def till_meps(filer):
    import dask
    dask.config.set(scheduler="synchronous")   # netCDF4/HDF5 tål inte flera trådar ("NetCDF: HDF error")
    from satpy import Scene
    from pyresample.geometry import AreaDefinition
    ext = (X0 - DX * S / 2, Y0 - DX * S / 2, X0 + DX * S * (NX2 - 1) + DX * S / 2, Y0 + DX * S * (NY2 - 1) + DX * S / 2)
    area = AreaDefinition("meps5", "MEPS 5 km", "meps5", LCC, NX2, NY2, ext)
    scn = Scene(filenames=filer, reader="fci_l1c_nc")
    scn.load([s for _, s in KANALER])
    ny = scn.resample(area, resampler="nearest", radius_of_influence=12000)
    # solzenit per punkt (för reflektanserna)
    from pyorbital.astronomy import cos_zen
    lon, lat = area.get_lonlats()
    t = scn[KANALER[0][1]].attrs.get("start_time")
    cz = np.maximum(cos_zen(t, lon, lat), np.cos(np.radians(80)))
    ut = {}
    for namn, s in KANALER:
        try: a = np.asarray(ny[s].values, dtype=np.float64)
        except KeyError: logg(f"  {s}: saknas"); continue
        if namn in SOL: a = a / cz
        a = a[::-1, :]   # rad 0 = söder (som övriga filer)
        ok = np.isfinite(a); enh = "%" if namn in SOL else "K"
        logg(f"  {s}: {ok.mean() * 100:.0f} % täckt, {np.nanmin(a):.1f}–{np.nanmax(a):.1f} {enh}" if ok.any() else f"  {s}: tom")
        u = np.zeros(a.shape, dtype=np.uint16)
        # IR: (T - 150 K) * 100   ·   synligt: (R + 50 %) * 100  (0 = saknas)
        u[ok] = np.clip(np.round(((a[ok] + 50) if namn in SOL else (a[ok] - 150)) * 100), 1, 65535)
        ut[namn] = u
    # 4/12: reflekterad del av 3,8 µm (för Day Microphysics och Snow) - pyspectral drar bort den termiska delen
    # med hjälp av 10,5 µm (och 13,3 µm för CO2-korrektion). Bara där solen står över horisonten.
    try:
        from pyspectral.near_infrared_reflectance import Calculator as Reflectance
        sunz = np.degrees(np.arccos(np.clip(cos_zen(t, lon, lat), -1, 1)))
        pf = str(scn["ir_38"].attrs.get("platform_name", "MTG-I1")); pf = "Meteosat-12" if "MTG" in pf.upper() or "12" in pf else pf
        rf = Reflectance(pf, "fci", "ir_38")
        r = rf.reflectance_from_tbs(sunz, np.asarray(ny["ir_38"].values, float), np.asarray(ny["ir_105"].values, float),
                                    tb_ir_co2=np.asarray(ny["ir_133"].values, float))
        r = np.ma.filled(np.ma.asarray(r).astype(float), np.nan) * 100
        r[sunz > 85] = np.nan
        r = r[::-1, :]; ok = np.isfinite(r)
        logg(f"  r38 ({pf}): {ok.mean() * 100:.0f} % täckt" + (f", {np.nanmin(r):.1f}–{np.nanmax(r):.1f} %" if ok.any() else ""))
        u = np.zeros(r.shape, dtype=np.uint16); u[ok] = np.clip(np.round((r[ok] + 50) * 100), 1, 65535); ut["r38"] = u
    except Exception as ex:
        logg(f"  r38 misslyckades: {str(ex)[:200]}")
    return ut


def ladda_upp(tid, data, gammal):
    os.makedirs(os.path.join(UT, tid), exist_ok=True)
    for namn, u in data.items():
        with gzip.open(os.path.join(UT, tid, namn + ".bin.gz"), "wb", compresslevel=6) as f: f.write(u.astype("<u2").tobytes())
    r = aws("cp", "--recursive", os.path.join(UT, tid), B + f"sat/{tid}/", "--content-type", "application/octet-stream")
    if r.returncode: logg(r.stderr); return False
    # scenerna som faktiskt ligger i R2 (index.json via mellanservern kan vara cachad och gammal)
    ls = aws("ls", B + "sat/"); finns = re.findall(r"PRE (\d{8}T\d{4}Z)/", ls.stdout or "")
    # 17/12: index hade bara en scen fast BEHALL = 24 - logga vad R2-listningen och det gamla indexet gav
    logg(f"R2-listning: {len(finns)} scener (kod {ls.returncode}{', ' + (ls.stderr or '')[:200] if ls.returncode else ''}), gammalt index: {len(gammal.get('tider', []))}")
    tider = sorted(set(gammal.get("tider", []) + finns + [tid]))[-BEHALL:]
    for t in (set(gammal.get("tider", [])) | set(finns)) - set(tider): aws("rm", "--recursive", B + f"sat/{t}/")   # 17/12: även kvarglömda scener
    idx = {"tider": tider, "nx": NX2, "ny": NY2, "s": S, "kanaler": list(data.keys()), "sol": sorted(SOL & set(data.keys())), "skala": "IR: (T - 150 K) * 100; sol: (R % + 50) * 100; 0 = saknas",
           "kalla": "Innehåller modifierad EUMETSAT Meteosat-data", "uppdaterad": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ")}
    return idx


def undersok(ds):
    """14/12 (Jakob "Kör"): EUMETSAT svarade att de timvisa FCI L1 som får användas under CC BY 4.0 är EO:EUM:DAT:0990
    och 0989. Skriver ut vad samlingarna är, de senaste produkterna (tid, ålder, filer) och provar en nedladdning."""
    nu = dt.datetime.utcnow()
    for sam in os.environ.get("UNDERSOK", "").split(","):
        sam = sam.strip()
        if not sam: continue
        logg("=" * 20, sam)
        try:
            c = ds.get_collection(sam)
            for f in ("title", "abstract"):
                try: logg(f"  {f}: {str(getattr(c, f))[:900]}")
                except Exception as ex: logg(f"  {f}: ({ex})")
            prods = list(c.search(dtstart=nu - dt.timedelta(hours=3), dtend=nu))
            logg(f"  {len(prods)} produkter senaste 3 h")
            for p in sorted(prods, key=lambda q: q.sensing_start)[-4:]:
                ent = list(p.entries); slut = getattr(p, "sensing_end", None) or p.sensing_start
                logg(f"  {p} start {p.sensing_start} ålder {(nu - slut).total_seconds() / 60:.0f} min, {len(ent)} filer: {[e for e in ent if 'BODY' not in e][:3]} {[e for e in ent if 'BODY' in e][:2]}")
            if prods:
                p = sorted(prods, key=lambda q: q.sensing_start)[-1]; ent = [e for e in p.entries if e.endswith(".nc")]
                e = next((e for e in ent if "_0040.nc" in e), ent[0] if ent else None)
                if e:
                    try:
                        with p.open(entry=e) as f: b = f.read(2_000_000)
                        logg(f"  nedladdning av senaste ({e}): OK, {len(b)} byte lästa")
                    except Exception as ex: logg(f"  nedladdning av senaste ({e}): FEL {str(ex)[:200]}")
        except Exception as ex:
            logg(f"  FEL: {str(ex)[:300]}")


def main():
    import urllib.request
    try:
        # 17/12: läs det gamla indexet direkt ur R2 (via mellanservern blev det tomt från GitHub-maskinen)
        r_ = aws("cp", B + "sat/index.json", "-"); gammal = json.loads(r_.stdout or "{}") if r_.returncode == 0 else {}
        if not gammal:
            req = urllib.request.Request(MS + "sat/index.json?x=" + str(time.time()), headers={"User-Agent": "Modelltittaren-satellit/1.0"})
            with urllib.request.urlopen(req, timeout=30) as r: gammal = json.loads(r.read() or b"{}")
    except Exception: gammal = {}
    idx = dict(gammal); status = 1
    try:
        import eumdac
        # 4/12: Data Store API v2 använder OAuth2 med användarnamn + lösenord (EUMDAC_USER/EUMDAC_PW). De gamla
        # API-nycklarna (v1) räcker för sökning men nedladdningen ger 403 - används bara om v2-uppgifterna saknas.
        anv, lo = os.environ.get("EUMDAC_USER", ""), os.environ.get("EUMDAC_PW", "")
        if anv and lo:
            from eumdac.token import OAuth2Token
            from eumdac.auth import Creds
            tok = OAuth2Token().set_credentials(Creds(user=anv, pw=lo)); str(tok); logg(f"eumdac {eumdac.__version__ if hasattr(eumdac, '__version__') else ''}: OAuth2 (v2)")
        else:
            nyc, hem = os.environ.get("EUMETSAT_KEY", ""), os.environ.get("EUMETSAT_SECRET", "")
            if not nyc or not hem: logg("Saknar inloggning (EUMDAC_USER/EUMDAC_PW eller EUMETSAT_KEY/EUMETSAT_SECRET)"); return 1
            tok = eumdac.AccessToken((nyc, hem)); logg("API-nyckel (v1)")
        ds = eumdac.DataStore(tok)
        if os.environ.get("UNDERSOK"): undersok(ds); return 0
        hel = hitta_scen(ds)
        if not hel: logg("Ingen timscen hittad"); return 1
        t, p = hel[-1]; tid = t.strftime("%Y%m%dT%H%MZ")
        logg(f"Scen {tid} ({p})")
        if tid in gammal.get("tider", []) and not os.environ.get("TVINGA"): logg("Redan hämtad"); return 0
        t0 = time.time(); filer = hamta_filer(p)
        logg(f"{len(filer)} remsor, {sum(os.path.getsize(f) for f in filer) / 1e6:.0f} MB på {time.time() - t0:.0f} s")
        if not filer: return 1
        t0 = time.time(); data = till_meps(filer); logg(f"Omläggning {time.time() - t0:.0f} s")
        ny = ladda_upp(tid, data, gammal)
        if not ny: return 1
        idx = ny; status = 0
    except Exception:
        logg(traceback.format_exc()[-1500:])
    finally:
        if os.environ.get("UNDERSOK"): return 0   # undersökning: rör inte sidans index
        idx["logg"] = LOGG[-40:]; idx["status"] = status
        os.makedirs(UT, exist_ok=True)
        json.dump(idx, open(os.path.join(UT, "index.json"), "w"), ensure_ascii=False)
        aws("cp", os.path.join(UT, "index.json"), B + "sat/index.json", "--content-type", "application/json")
    return status


if __name__ == "__main__":
    sys.exit(main())
