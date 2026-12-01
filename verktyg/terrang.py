# Modelltittaren - MODELLENS TERRÄNG (1/12, Jakob): hämtas EN gång, ändras aldrig.
# Ur MEPS det-filen (meps_det_2_5km_<DTG>.ncml) hela området i 2,5 km (949 x 1069):
#   surface_geopotential / 9,80665 -> terrang/hojd.i16.gz  (Int16 little-endian, meter, -32768 = saknas)
#   land_area_fraction   * 100     -> terrang/land.u8.gz   (Uint8, procent land, 255 = saknas)
# Rad 0 = södra kanten (samma ordning som thredds y), kolumn 0 = västra. Två fält = två uppackningar hos thredds.
# Körs av .github/workflows/terrang.yml (för hand). Data: MET Norway, CC BY 4.0.
import gzip, json, os, re, struct, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
import numpy as np

BAS = "https://thredds.met.no/thredds/dodsC/mepslatest/"
UA = "Modelltittaren (metvyer.github.io/modelltittaren)"
NX, NY, G = 949, 1069, 9.80665
UT = os.path.join(os.path.dirname(__file__), "..", "terrang")

def hamta(url, tid=300):
    for f in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=tid) as r: return r.read()
        except Exception as e:
            print("  fel", e, flush=True); time.sleep(15 * 2 ** f)
    return None

def senaste_det():
    nu = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    for i in range(12):
        dtg = (nu - timedelta(hours=nu.hour % 3 + 3 * i)).strftime("%Y%m%dT%HZ")
        b = hamta(BAS + "meps_det_2_5km_" + dtg + ".ncml.dds", 60)
        if b and b"surface_geopotential" in b: return dtg, b.decode()
    sys.exit("hittar ingen det-körning")

def dims(dds, var):
    m = re.search(r"\b\w+ " + var + r"((?:\[[^\]]+\])+);", dds)
    if not m: sys.exit("saknar " + var)
    return [int(x) for x in re.findall(r"= (\d+)\]", m.group(1))]

def falt(dtg, var, d):
    idx = "".join("[0]" for _ in d[:-2]) + f"[0:1:{d[-2]-1}][0:1:{d[-1]-1}]"
    b = hamta(BAS + "meps_det_2_5km_" + dtg + ".ncml.dods?" + (var + idx).replace("[", "%5B").replace("]", "%5D"))
    i = b.find(b"\nData:\n"); p = i + 7; n = struct.unpack(">I", b[p:p + 4])[0]
    if n != d[-2] * d[-1]: sys.exit(f"{var}: {n} värden, väntat {d[-2] * d[-1]}")
    a = np.frombuffer(b, dtype=">f4", count=n, offset=p + 8).astype(np.float64).reshape(d[-2], d[-1])
    return np.where(np.abs(a) < 1e30, a, np.nan)

dtg, dds = senaste_det(); print("körning", dtg)
dh, dl = dims(dds, "surface_geopotential"), dims(dds, "land_area_fraction"); print("dims", dh, dl)
if dh[-2:] != [NY, NX] or dl[-2:] != [NY, NX]: sys.exit("oväntat rutnät")
h = falt(dtg, "surface_geopotential", dh) / G
l = falt(dtg, "land_area_fraction", dl)
if np.nanmax(l) <= 1.5: l = l * 100
os.makedirs(UT, exist_ok=True)
hi = np.where(np.isfinite(h), np.round(h), -32768).astype("<i2")
li = np.where(np.isfinite(l), np.clip(np.round(l), 0, 100), 255).astype(np.uint8)
with gzip.open(os.path.join(UT, "hojd.i16.gz"), "wb", 9) as f: f.write(hi.tobytes())
with gzip.open(os.path.join(UT, "land.u8.gz"), "wb", 9) as f: f.write(li.tobytes())
meta = {"nx": NX, "ny": NY, "rad0": "söder", "korning": dtg, "hamtad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "hojd": {"fil": "hojd.i16.gz", "typ": "int16le", "enhet": "m", "saknas": -32768, "min": float(np.nanmin(h)), "max": float(np.nanmax(h))},
        "land": {"fil": "land.u8.gz", "typ": "uint8", "enhet": "%", "saknas": 255},
        "kalla": "MET Norway, MEPS 2,5 km (surface_geopotential / 9,80665, land_area_fraction), CC BY 4.0"}
json.dump(meta, open(os.path.join(UT, "meta.json"), "w"), ensure_ascii=False, indent=1)
print("klart", meta["hojd"]["min"], meta["hojd"]["max"], "land>50 %:", int((li[li != 255] > 50).sum()))
