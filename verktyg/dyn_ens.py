#!/usr/bin/env python3
"""Modelltittaren - ECMWF AIFS ENS och IFS ENS PÅ BESTÄLLNING via dynamical.org (2/12, Jakob).

dynamical.org (ideell) gör om ECMWF:s öppna data till Zarr på AWS; ett Norden-utsnitt av alla 51 medlemmar och alla
tider tar ~1-2 s (prov S58/S59). Licens CC BY 4.0 + ECMWF:s villkor: "ECMWF ... forecast data processed by dynamical.org
from ECMWF Open Data".
  MODELL=aifs -> ecmwf-aifs-ens-forecast (00/06/12/18Z, 6 h-steg till 360 h)
  MODELL=ifs  -> ecmwf-ifs-ens-forecast-15-day-0-25-degree (bara 00Z, 3 h-steg till 144 h sedan 6 h; vi tar 6 h-tiderna)
VAD = p (marktryck), nb (nederbörd) eller bada. DTG = YYYYMMDDTHHZ eller tomt = senaste kompletta.

Samma format som bris.py, men rutnätet är kartans (MEPS-Lambert) var 8:e ruta (20 km) och går 200 rutor utanför
MEPS-området åt alla håll; 0,25°-fälten interpoleras bilinjärt dit.
  <modell>/<DTG>/p_<i>.bin.gz  = 2n uint16 LE: medel 0,1 hPa, spridning 0,01 hPa
  <modell>/<DTG>/n_<i>.bin.gz  = n uint16 medel 6 h-nederbörd 0,01 mm + len(NB_GR) x n uint8 antal medlemmar >= gräns
  <modell>/index.json          = {"korningar": {DTG: {...}}} (högst SPARA körningar)
Nederbörd: dynamical anger medelintensitet sedan förra steget (kg m-2 s-1) -> mm = intensitet x steglängd, summerat
över de steg som ryms i de 6 timmarna fram till tiden.
"""
import gzip, json, math, os, subprocess, sys, time
from datetime import datetime, timezone
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kluster_rut import Medlemmar, sampla, K5, punkter, VGR, BGR, VOFF   # 2/12: medlemsfält för klustringen (+ 500 hPa på K5)

DATASET = {"aifs": "ecmwf-aifs-ens-forecast", "ifs": "ecmwf-ifs-ens-forecast-15-day-0-25-degree"}
NAMN = {"aifs": "ECMWF AIFS ENS", "ifs": "ECMWF IFS ENS"}
SPARA = 4
NB_GR = [0.5, 1, 2, 5, 10, 20]
S, X0, Y0, X1, Y1 = 8, -200, -200, 1148, 1268          # kartans rutor (MEPS 949 x 1069) + marginal
E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"


def aws(*a, ok_fel=False):
    r = subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)
    if r.returncode and not ok_fel: print("aws fel:", r.stderr[:300], flush=True)
    return r


def franRuta(fx, fy):
    """Kartans ruta (fx, fy) -> lat/lon. Samma Lambert som LCC i index.html (lat0 = lat1 = lat2 = 63,3, lon0 = 15, R 6371 km)."""
    rad = math.pi / 180; p0 = 63.3 * rad; n = math.sin(p0); R = 6371000.0
    F = math.cos(p0) * math.tan(math.pi / 4 + p0 / 2) ** n / n; rho0 = R * F / math.tan(math.pi / 4 + p0 / 2) ** n
    x = fx * 2500.0 - 1060084.0; y = fy * 2500.0 - 1332517.9
    dy = rho0 - y; rho = np.sign(n) * np.sqrt(x * x + dy * dy); th = np.arctan2(x, dy)
    lat = 2 * np.arctan((R * F / rho) ** (1 / n)) - math.pi / 2
    return lat / rad, 15 + th / n / rad


def main():
    import dynamical_catalog
    dynamical_catalog.identify("metvyer")   # frivillig märkning som dynamical.org ber om
    modell = os.environ.get("MODELL", "aifs"); vad = os.environ.get("VAD", "p"); dtg_in = os.environ.get("DTG", "")
    if modell not in DATASET: print("okänd modell", modell); return 1
    vad = vad if vad in ("p", "nb", "bada", "v") else "p"
    B = f"s3://modelltittaren-data/{modell}/"
    os.makedirs("ut", exist_ok=True)
    t0 = time.time(); ds = dynamical_catalog.open(DATASET[modell], chunks=None); print(f"{DATASET[modell]} öppnad {time.time() - t0:.1f} s", flush=True)
    inits = ds.init_time.values
    leads_h = (ds.lead_time.values / np.timedelta64(1, "h")).astype(float)
    sex = [k for k, h in enumerate(leads_h) if h % 6 == 0]                      # bara 6 h-tiderna
    # rutnät + utsnitt
    fx = np.arange(X0, X1 + 1, S, dtype=float); fy = np.arange(Y0, Y1 + 1, S, dtype=float)
    FX, FY = np.meshgrid(fx, fy); LA, LO = franRuta(FX, FY); ny, nx = LA.shape; n = ny * nx
    la0, la1, lo0, lo1 = float(LA.min()) - 0.5, float(LA.max()) + 0.5, float(LO.min()) - 0.5, float(LO.max()) + 0.5
    print(f"rutnät {nx} x {ny}, lat {la0:.1f}-{la1:.1f}, lon {lo0:.1f}-{lo1:.1f}")
    # välj körning: angiven, annars senaste där sista tiden finns (medlem 0, en punkt i Norden)
    if dtg_in:
        mal = np.datetime64(datetime.strptime(dtg_in, "%Y%m%dT%HZ"))
        hit = np.where(inits == mal)[0]
        if not len(hit): print(f"Körningen {dtg_in} finns inte hos dynamical.org."); return 1
        ii = int(hit[0])
    else:
        ii = None
        for k in range(len(inits) - 1, max(len(inits) - 6, -1), -1):
            v = ds["pressure_reduced_to_mean_sea_level"].isel(init_time=k, lead_time=len(leads_h) - 1, ensemble_member=0).sel(latitude=60, longitude=15, method="nearest").values
            if np.isfinite(v): ii = k; break
            print("ofullständig:", inits[k])
        if ii is None: print("Ingen komplett körning hittades."); return 1
    dtg = datetime.utcfromtimestamp(inits[ii].astype("datetime64[s]").astype(int)).strftime("%Y%m%dT%HZ")
    ref = int(inits[ii].astype("datetime64[ms]").astype(np.int64))
    tider = [ref + int(leads_h[k] * 3600e3) for k in sex]
    print(f"{NAMN[modell]} {dtg}: {len(tider)} tider, vad = {vad}", flush=True)
    # index
    r = aws("cp", B + "index.json", "ut/index_r2.json", ok_fel=True)
    idx = json.load(open("ut/index_r2.json", encoding="utf-8")) if r.returncode == 0 else {"korningar": {}}
    idx.setdefault("korningar", {})
    K = idx["korningar"].get(dtg) or {"fil": DATASET[modell], "kalla": "dynamical.org", "ny": ny, "nx": nx, "s": S, "x0": X0, "y0": Y0,
                                      "medl": int(ds.sizes["ensemble_member"]), "tider": tider, "ref": ref, "medelSteg": 0.1, "spridSteg": 0.01,
                                      "nbSteg": 0.01, "nbGr": NB_GR, "p": {"klara": []}, "nb": {"klara": []}}
    idx["korningar"][dtg] = K
    K.setdefault("v", {"klara": []}); K["vGr"] = VGR; K["bGr"] = BGR; K["vSteg"] = 0.1; K["by"] = modell == "ifs"
    for gam in sorted(idx["korningar"])[:-SPARA]:
        if gam == dtg: continue
        print("Tar bort gammal körning", gam); aws("rm", "--recursive", B + gam + "/", ok_fel=True); idx["korningar"].pop(gam, None)

    def skriv_index():
        idx["skapad"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
        with open("ut/index.json", "w", encoding="utf-8") as f: json.dump(idx, f, ensure_ascii=False)
        aws("cp", "ut/index.json", B + "index.json", "--content-type", "application/json", "--cache-control", "no-store")
    skriv_index()
    dirn = os.path.join("ut", dtg); os.makedirs(dirn, exist_ok=True)

    def utsnitt(var):
        t1 = time.time()
        a = ds[var].isel(init_time=ii).sel(latitude=slice(la1, la0), longitude=slice(lo0, lo1))
        lat = a.latitude.values.astype(float); lon = a.longitude.values.astype(float); v = a.values.astype(np.float32)
        print(f"  {var}: {v.shape} på {time.time() - t1:.1f} s", flush=True)
        return lat, lon, v

    def vikter(lat, lon):   # bilinjär: lat fallande, lon stigande, 0,25°
        fi = (lat[0] - LA) / (lat[0] - lat[1]); fj = (LO - lon[0]) / (lon[1] - lon[0])
        i0 = np.clip(np.floor(fi).astype(int), 0, len(lat) - 2); j0 = np.clip(np.floor(fj).astype(int), 0, len(lon) - 2)
        return i0.ravel(), j0.ravel(), np.clip(fi - i0, 0, 1).ravel(), np.clip(fj - j0, 0, 1).ravel()

    def interp(f, w):   # f (..., nlat, nlon) -> (..., n)
        i0, j0, a, b = w
        return (f[..., i0, j0] * (1 - a) * (1 - b) + f[..., i0 + 1, j0] * a * (1 - b) + f[..., i0, j0 + 1] * (1 - a) * b + f[..., i0 + 1, j0 + 1] * a * b)

    def ladda_upp(namn, data, i, typ, skriv=True):
        with gzip.open(os.path.join(dirn, namn), "wb", compresslevel=6) as f: f.write(data)
        aws("cp", os.path.join(dirn, namn), B + dtg + "/" + namn, "--content-type", "application/octet-stream")
        if i not in K[typ]["klara"]: K[typ]["klara"].append(i); K[typ]["klara"].sort()
        if skriv: skriv_index()

    t0 = time.time()
    if vad in ("p", "bada"):
        lat, lon, v = utsnitt("pressure_reduced_to_mean_sea_level"); w = vikter(lat, lon); MP = Medlemmar(modell, dtg, "p", 0.1)
        for i, k in enumerate(sex):
            if i in K["p"]["klara"] and i in MP.d: continue
            a = interp(v[k], w) / 100.0                                       # (medl, n) hPa
            MP.lagg(i, sampla(a.reshape(a.shape[0], ny, nx), X0, Y0, S))
            medel = np.nanmean(a, axis=0); sprid = np.nanstd(a, axis=0)
            km = np.where(np.isfinite(medel), np.clip(np.round(medel * 10), 0, 65534), 65535).astype("<u2")
            ks = np.where(np.isfinite(sprid), np.clip(np.round(sprid * 100), 0, 65534), 65535).astype("<u2")
            ladda_upp(f"p_{i}.bin.gz", km.tobytes() + ks.tobytes(), i, "p", skriv=(i % 4 == 3 or i == len(sex) - 1))
        MP.spara(); skriv_index(); print(f"  tryck klart ({time.time() - t0:.0f} s)", flush=True); del v
        # 2/12: 500 hPa geopotentialhöjd för alla medlemmar på K5 (bara medlemsfält, för klustring och frimärken)
        try:
            PX, PY = punkter(K5); LA5, LO5 = franRuta(PX, PY)
            t1 = time.time()
            a5 = ds["geopotential_height_500hpa"].isel(init_time=ii).sel(latitude=slice(float(LA5.max()) + 0.5, float(LA5.min()) - 0.5), longitude=slice(float(LO5.min()) - 0.5, float(LO5.max()) + 0.5))
            lat5 = a5.latitude.values.astype(float); lon5 = a5.longitude.values.astype(float); v5 = a5.values.astype(np.float32)
            print(f"  geopotential_height_500hpa: {v5.shape} på {time.time() - t1:.1f} s, {v5.nbytes / 1e6:.0f} MB uppackat", flush=True)
            fi = (lat5[0] - LA5) / (lat5[0] - lat5[1]); fj = (LO5 - lon5[0]) / (lon5[1] - lon5[0])
            i0 = np.clip(np.floor(fi).astype(int), 0, len(lat5) - 2); j0 = np.clip(np.floor(fj).astype(int), 0, len(lon5) - 2)
            w5 = (i0, j0, np.clip(fi - i0, 0, 1), np.clip(fj - j0, 0, 1))
            MZ = Medlemmar(modell, dtg, "z", 1.0)
            for i, k in enumerate(sex): MZ.lagg(i, interp(v5[k], w5))           # (medl, punkter) meter
            MZ.spara(); del v5
            # marktryck på samma stora K5-rutnät - för lågtryckscentra/spår (lågtrycken kommer från Atlanten)
            aq = ds["pressure_reduced_to_mean_sea_level"].isel(init_time=ii).sel(latitude=slice(float(LA5.max()) + 0.5, float(LA5.min()) - 0.5), longitude=slice(float(LO5.min()) - 0.5, float(LO5.max()) + 0.5))
            vq = aq.values.astype(np.float32); MQ = Medlemmar(modell, dtg, "q", 0.1)
            for i, k in enumerate(sex): MQ.lagg(i, interp(vq[k], w5) / 100.0)   # hPa
            MQ.spara(); del vq
        except Exception as e: print("  500 hPa gick inte:", e, flush=True)
    if vad in ("nb", "bada"):
        lat, lon, v = utsnitt("precipitation_surface"); w = vikter(lat, lon); MN = Medlemmar(modell, dtg, "n", 0.1)
        for i, k in enumerate(sex):
            if i == 0 or (i in K["nb"]["klara"] and i in MN.d): continue
            # steg som ryms i (L-6h, L]: summa intensitet x steglängd
            L = leads_h[k]; tot = None
            for q in range(1, len(leads_h)):
                if L - 6 < leads_h[q] <= L:
                    d = interp(v[q], w) * (leads_h[q] - leads_h[q - 1]) * 3600.0
                    tot = d if tot is None else tot + d
            if tot is None: continue
            ok = np.isfinite(tot); tot = np.where(ok, np.clip(tot, 0, None), np.nan)
            MN.lagg(i, sampla(tot.reshape(tot.shape[0], ny, nx), X0, Y0, S))
            medel = np.nanmean(tot, axis=0)
            km = np.where(np.isfinite(medel), np.clip(np.round(medel * 100), 0, 65534), 65535).astype("<u2")
            antal = [np.where(ok.any(axis=0), np.sum((tot >= g) & ok, axis=0), 255).astype(np.uint8) for g in NB_GR]
            ladda_upp(f"n_{i}.bin.gz", km.tobytes() + b"".join(x.tobytes() for x in antal), i, "nb", skriv=(i % 4 == 3 or i == len(sex) - 1))
        MN.spara(); skriv_index(); print(f"  nederbörd klart ({time.time() - t0:.0f} s)", flush=True)
    if vad == "v":
        # 2/12: 10 m-vind (u öst, v nord) + byvind för IFS. Fil v_<i>: n uint16 medelvind 0,1 m/s, len(VGR) x n uint8 antal >= gräns,
        # för IFS dessutom n uint16 medelbyvind 0,1 m/s + len(BGR) x n uint8 antal. Byvinden = högsta i stegen inom de 6 h.
        lat, lon, vu = utsnitt("wind_u_10m"); _, _, vv = utsnitt("wind_v_10m"); w = vikter(lat, lon)
        vg = utsnitt("wind_gust_10m")[2] if modell == "ifs" else None
        MU = Medlemmar(modell, dtg, "u", 0.1, VOFF); MV = Medlemmar(modell, dtg, "v", 0.1, VOFF); MG = Medlemmar(modell, dtg, "g", 0.1) if vg is not None else None
        for i, k in enumerate(sex):
            if i in K["v"]["klara"] and i in MU.d: continue
            u = interp(vu[k], w); v = interp(vv[k], w); f = np.hypot(u, v); ok = np.isfinite(f)
            MU.lagg(i, sampla(u.reshape(u.shape[0], ny, nx), X0, Y0, S)); MV.lagg(i, sampla(v.reshape(v.shape[0], ny, nx), X0, Y0, S))
            def del_(a, gr):
                m = np.nanmean(a, axis=0); km = np.where(np.isfinite(m), np.clip(np.round(m * 10), 0, 65534), 65535).astype("<u2")
                okk = np.isfinite(a); ant = [np.where(okk.any(axis=0), np.sum((a >= g) & okk, axis=0), 255).astype(np.uint8) for g in gr]
                return km.tobytes() + b"".join(x.tobytes() for x in ant)
            data = del_(np.where(ok, f, np.nan), VGR)
            if vg is not None:
                L = leads_h[k]; gmax = None
                for q in range(1, len(leads_h)):
                    if L - 6 < leads_h[q] <= L:
                        d = interp(vg[q], w); gmax = d if gmax is None else np.fmax(gmax, d)
                if gmax is None: gmax = np.full_like(f, np.nan)
                MG.lagg(i, sampla(gmax.reshape(gmax.shape[0], ny, nx), X0, Y0, S)); data += del_(gmax, BGR)
            ladda_upp(f"v_{i}.bin.gz", data, i, "v", skriv=(i % 4 == 3 or i == len(sex) - 1))
        MU.spara(); MV.spara()
        if MG: MG.spara()
        skriv_index(); print(f"  vind klart ({time.time() - t0:.0f} s)", flush=True)
    print(f"{NAMN[modell]} klart: {dtg} {vad}, tryck {len(K['p']['klara'])}/{len(sex)}, nederbörd {len(K['nb']['klara'])}/{len(sex) - 1}, {time.time() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
