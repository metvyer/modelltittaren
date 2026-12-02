# S58 (2/12, Jakob "Kör 1 och 2"): ECMWF öppna data - provhämtning.
# 1) IFS ENS och AIFS ENS från data.ecmwf.int och AWS-spegeln: katalog, index-fil, ett msl-fält per modell
#    (byte-range), tid och storlek, avkodning (eccodes), Norden-utsnitt; finns 0,1 grad?
# 2) dynamical.org AIFS ENS (Icechunk Zarr på AWS): senaste körning, hur fort Norden-utsnitt av msl (51 medl.) går.
import json, re, time, urllib.request, sys, os, traceback
open("sida.md", "w").write("S58 ECMWF\n")
UA = {"User-Agent": "Modelltittaren-prov (github.com/metvyer/modelltittaren)"}
def get(u, rng=None, t=120):
    h = dict(UA); 
    if rng: h["Range"] = "bytes=%d-%d" % rng
    t0 = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=t) as r: d = r.read(); return r.status, d, time.time() - t0
    except Exception as e: return str(e)[:120], b"", time.time() - t0
BASER = {"ecmwf": "https://data.ecmwf.int/forecasts/", "aws": "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com/"}
from datetime import datetime, timedelta, timezone
nu = datetime.now(timezone.utc)
print("=== 1) ECMWF öppna data ===")
st, d, s = get(BASER["ecmwf"] + nu.strftime("%Y%m%d") + "/"); print("katalog idag:", st, re.findall(r'href="[^"]*?(\d\dz)/"', d.decode(errors="ignore")))
for dag in [nu.strftime("%Y%m%d")]:
    for hh in ["00z", "06z"]:
        st, d, s = get(BASER["ecmwf"] + dag + "/" + hh + "/"); print(dag, hh, st, re.findall(r'href="[^"]*?/([a-z0-9\-]+)/"', d.decode(errors="ignore"))[:20])
        st, d, s = get(BASER["ecmwf"] + dag + "/" + hh + "/ifs/"); print("  ifs/:", st, re.findall(r'href="[^"]*?/(0p[0-9]+)/"', d.decode(errors="ignore")))
        st, d, s = get(BASER["ecmwf"] + dag + "/" + hh + "/aifs-ens/"); print("  aifs-ens/:", st, re.findall(r'href="[^"]*?/(0p[0-9]+)/"', d.decode(errors="ignore")))
# senaste 00Z med steg 360 för IFS
try:
    import eccodes, numpy as np
except Exception as e:
    print("eccodes saknas:", e); eccodes = None
def prov(modell, upl, kalla, dag, hh, steg):
    stam = f"{dag}/{hh}z/{modell}/{upl}/enfo/{dag}{hh}0000-{steg}h-enfo-ef"
    st, d, s = get(BASER[kalla] + stam + ".index", t=60)
    if st != 200: print(f"  {modell} {upl} {kalla} {stam}: index {st}"); return None
    rader = [json.loads(x) for x in d.decode().splitlines() if x.strip()]
    msl = [r for r in rader if r.get("param") == "msl"]; tp = [r for r in rader if r.get("param") == "tp"]
    print(f"  {modell} {upl} {kalla} +{steg}h: index {len(d)//1024} kB på {s:.1f} s, {len(rader)} fält, msl {len(msl)} st (typer {sorted(set(r.get('type') for r in msl))}), tp {len(tp)} st, msl-storlek {msl[0]['_length']//1024 if msl else '?'} kB")
    if not msl: return None
    r = [x for x in msl if x.get("type") == "pf"][:1] or msl[:1]; r = r[0]
    st, g, s = get(BASER[kalla] + stam + ".grib2", rng=(r["_offset"], r["_offset"] + r["_length"] - 1))
    print(f"    ett msl-fält: {st}, {len(g)//1024} kB på {s:.2f} s")
    # 5 fält efter varandra för att mäta takt
    t0 = time.time(); n = 0
    for x in [x for x in msl if x.get("type") == "pf"][1:6]:
        st2, g2, _ = get(BASER[kalla] + stam + ".grib2", rng=(x["_offset"], x["_offset"] + x["_length"] - 1)); n += len(g2)
    print(f"    5 msl-fält till: {(time.time() - t0):.2f} s, {n//1024} kB")
    if eccodes and g:
        h = eccodes.codes_new_from_message(g); ni, nj = eccodes.codes_get(h, "Ni"), eccodes.codes_get(h, "Nj")
        la1, lo1 = eccodes.codes_get(h, "latitudeOfFirstGridPointInDegrees"), eccodes.codes_get(h, "longitudeOfFirstGridPointInDegrees")
        v = eccodes.codes_get_values(h).reshape(nj, ni); eccodes.codes_release(h)
        print(f"    rutnät {ni}x{nj}, första punkt {la1}/{lo1}, msl {v.min()/100:.0f}-{v.max()/100:.0f} hPa, nummer {r.get('number')}")
    return len(rader)
for modell in ["ifs", "aifs-ens"]:
    for dag, hh in [((nu - timedelta(days=1)).strftime("%Y%m%d"), "12")]:
        ok = None
        for kalla in ["ecmwf", "aws"]:
            for steg in ([120, 360] if modell == "ifs" else [120, 360]):
                try: ok = prov(modell, "0p25", kalla, dag, hh, steg)
                except Exception as e: print("  fel", modell, kalla, e)
        if modell == "ifs":
            try: prov("ifs", "0p1", "ecmwf", dag, hh, 120)
            except Exception as e: print("  0p1 fel", e)
        break
st, d, s_ = get(BASER["ecmwf"] + (nu - timedelta(days=1)).strftime("%Y%m%d") + "/12z/ifs/0p25/enfo/"); print("ifs enfo 12z filer:", st, re.findall(r'href="[^"]*?/([^"/]+)"', d.decode(errors="ignore"))[:12])
st, d, s_ = get(BASER["ecmwf"] + (nu - timedelta(days=1)).strftime("%Y%m%d") + "/12z/aifs-ens/0p25/enfo/"); print("aifs enfo 12z filer:", st, re.findall(r'href="[^"]*?/([^"/]+)"', d.decode(errors="ignore"))[:12])
print("\n=== 2) dynamical.org AIFS ENS ===")
try:
    import dynamical_catalog
    for f in ["list", "list_datasets", "catalog", "datasets"]:
        if hasattr(dynamical_catalog, f): x = getattr(dynamical_catalog, f); print("katalog", f, ":", x() if callable(x) else x)
    for namn in ["ecmwf-ifs-ens-forecast-15-day-0-25-degree", "ecmwf-ifs-ens-forecast", "ecmwf-ifs-ens-forecast-0-25-degree"]:
        try: d2 = dynamical_catalog.open(namn, chunks=None); print("IFS ENS finns:", namn, dict(d2.sizes), "senaste", d2.init_time.values[-2:], list(d2.data_vars)[:20]); break
        except Exception as e: print("ej", namn, str(e)[:120])
except Exception as e: print("katalogfel", e)
try:
    import dynamical_catalog, xarray as xr, numpy as np
    t0 = time.time(); ds = dynamical_catalog.open("ecmwf-aifs-ens-forecast", chunks=None); print(f"öppnad på {time.time()-t0:.1f} s")
    print(ds)
    v = ds["pressure_reduced_to_mean_sea_level"]; print("chunks/encoding:", v.encoding.get("chunks"), v.encoding.get("preferred_chunks"))
    it = ds.init_time.values[-3:]; print("senaste init_time:", it, "nu:", nu.isoformat(), "inläst längd:", ds.ingested_forecast_length.values[-3:])
    for idx in [-1, -2]:
        try:
            t0 = time.time(); u = v.isel(init_time=idx).sel(latitude=slice(72, 54), longitude=slice(4, 32))
            a = u.values; print(f"init {ds.init_time.values[idx]}: Norden msl alla medlemmar/tider {a.shape}, {time.time()-t0:.1f} s, NaN-andel {np.isnan(a).mean():.2f}, {np.nanmin(a)/100:.0f}-{np.nanmax(a)/100:.0f} hPa")
        except Exception as e: print("utsnitt fel:", e)
    t0 = time.time(); p = ds["precipitation_surface"].isel(init_time=-2).sel(latitude=slice(72, 54), longitude=slice(4, 32)).values
    print(f"nederbörd Norden: {p.shape} på {time.time()-t0:.1f} s")
except Exception as e:
    print("dynamical fel:", e); traceback.print_exc()
