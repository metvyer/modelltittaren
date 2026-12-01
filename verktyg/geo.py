# Modelltittaren - GEODATA (1/12, Jakob "Kör"): hämtas EN gång och läggs i repot (geo/).
#  * GeoNames (CC BY 4.0, geonames.org) för SE NO FI DK EE LV LT: orter, sjöar, vattendrag, fjordar, berg, öar,
#    flygplatser -> geo/namn.txt.gz  (en rad per namn: namn|fx|fy|kod|invånare|lat|lon), för sök och hovring
#  * Natural Earth 10m (public domain): vägar, vattendrag, sjöar -> geo/linjer.json.gz (SVG-sökvägar i kartans
#    rutnät, med namn för hovring)
# Kartans rutnät = MEPS (Lambert 63,3N/15E, 2,5 km): x = fx, y = 1068 - fy (som i index.html).
# Körs av .github/workflows/geo.yml (för hand).
import csv, gzip, io, json, math, os, sys, urllib.request, zipfile
import shapefile   # pyshp

UA = {"User-Agent": "Modelltittaren (metvyer.github.io/modelltittaren)"}
UT = os.path.join(os.path.dirname(__file__), "..", "geo")
LAND = ["SE", "NO", "FI", "DK", "EE", "LV", "LT"]
KY = 1069
# lite marginal runt MEPS-området (kartan kan visa lite utanför)
XMIN, XMAX, YMIN, YMAX = -150, 1100, -150, 1220

_rad = math.pi / 180; _p0 = 63.3 * _rad; _n = math.sin(_p0); _R = 6371000
_F = math.cos(_p0) * math.tan(math.pi / 4 + _p0 / 2) ** _n / _n
RF, RHO0, X0, Y0, DX = _R * _F, _R * _F / math.tan(math.pi / 4 + _p0 / 2) ** _n, -1060084, -1332517.9, 2500
def ruta(lat, lon):
    rho = RF / math.tan(math.pi / 4 + lat * _rad / 2) ** _n; th = _n * (lon - 15) * _rad
    return (rho * math.sin(th) - X0) / DX, (RHO0 - rho * math.cos(th) - Y0) / DX
def inne(fx, fy): return XMIN <= fx <= XMAX and YMIN <= fy <= YMAX

def hamta(url):
    for f in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r: return r.read()
        except Exception as e: print("  fel", url, e, flush=True)
    sys.exit("kunde inte hämta " + url)

# ---------- GeoNames ----------
# kod (kort, används på sidan): o = ort, h = huvudort/stad (PPLA/PPLC), s = sjö, v = vattendrag, f = fjord/vik/sund,
# b = berg/topp, i = ö, a = flygplats
def kod(fc, fcode, pop):
    if fc == "P":
        if fcode in ("PPLC", "PPLA", "PPLA2") or pop >= 20000: return "h"
        return "o" if fcode.startswith("PPL") and fcode not in ("PPLH", "PPLQ", "PPLW") else None
    if fc == "H":
        if fcode in ("LK", "LKS", "RSV", "LKN"): return "s"
        if fcode in ("STM", "STMS", "STMM"): return "v"
        if fcode in ("FJD", "BAY", "SD", "STRT", "INLT", "COVE"): return "f"
    if fc == "T":
        if fcode in ("MT", "PK", "MTS", "HLL", "UPLD"): return "b"
        if fcode in ("ISL", "ISLS"): return "i"
    if fc == "S" and fcode in ("AIRP", "AIRB", "AIRF"): return "a"
    return None

# 1/12: GeoNames har engelska namn på några storstäder - lokala namn i stället
OVR = {"Gothenburg": "Göteborg", "Copenhagen": "København", "East Helsinki": "Östra Helsingfors (Itä-Helsinki)"}
rader, antal = [], {}
for land in LAND:
    z = zipfile.ZipFile(io.BytesIO(hamta(f"https://download.geonames.org/export/dump/{land}.zip")))
    with z.open(f"{land}.txt") as f:
        for r in csv.reader(io.TextIOWrapper(f, "utf-8"), delimiter="\t", quoting=csv.QUOTE_NONE):
            if len(r) < 15: continue
            pop = int(r[14] or 0); k = kod(r[6], r[7], pop)
            if not k: continue
            # småorter utan invånarsiffra och kullar tar för mycket plats - bara om de har ett vettigt namn
            if k == "b" and r[7] in ("HLL", "UPLD") and land not in ("SE",): continue
            lat, lon = float(r[4]), float(r[5]); fx, fy = ruta(lat, lon)
            if not inne(fx, fy): continue
            namn = OVR.get(r[1], r[1]) if k in ("h", "o") else r[1]; namn = namn.replace("|", "/").strip()
            if not namn: continue
            rader.append(f"{namn}|{fx:.1f}|{fy:.1f}|{k}|{pop}|{land}")
            antal[k] = antal.get(k, 0) + 1
    print(land, "klart", len(rader), flush=True)
os.makedirs(UT, exist_ok=True)
with gzip.open(os.path.join(UT, "namn.txt.gz"), "wt", encoding="utf-8", compresslevel=9) as f: f.write("\n".join(rader))
# 1/12: kartans namn (litet): städer, flygplatser, orter med invånare, berg i SE/NO - resten bara i sök
karta = [r for r in rader if (lambda p: p[3] in ("h", "a") or (p[3] == "o" and int(p[4]) > 0) or (p[3] == "b" and p[5] in ("SE", "NO")))(r.split("|"))]
with gzip.open(os.path.join(UT, "orter.txt.gz"), "wt", encoding="utf-8", compresslevel=9) as f: f.write("\n".join(karta))
print("namn:", len(rader), antal)

# ---------- Natural Earth ----------
NE = "https://naciscdn.org/naturalearth/10m/"
def shp(sti):
    z = zipfile.ZipFile(io.BytesIO(hamta(NE + sti)))
    bas = [n for n in z.namelist() if n.endswith(".shp")][0][:-4]
    return shapefile.Reader(shp=io.BytesIO(z.read(bas + ".shp")), dbf=io.BytesIO(z.read(bas + ".dbf")), shx=io.BytesIO(z.read(bas + ".shx")), encoding="utf-8")
def sokvag(punkter, stang=False):
    d, senast, n = [], None, 0
    for lon, lat in punkter:
        fx, fy = ruta(lat, lon); x, y = round(fx, 1), round(KY - 1 - fy, 1)
        if senast and abs(x - senast[0]) + abs(y - senast[1]) < 0.6: continue   # förenkla: < ~1,5 km bort
        d.append(("M" if not d else "L") + f"{x:g} {y:g}"); senast = (x, y); n += 1
    return ("".join(d) + ("Z" if stang else "")) if n >= 2 else ""
def inom(bbox):
    a, b = ruta(bbox[1], bbox[0]), ruta(bbox[3], bbox[2]); c, d = ruta(bbox[1], bbox[2]), ruta(bbox[3], bbox[0])
    xs, ys = [a[0], b[0], c[0], d[0]], [a[1], b[1], c[1], d[1]]
    return max(xs) >= XMIN and min(xs) <= XMAX and max(ys) >= YMIN and min(ys) <= YMAX
def lager(stier, namnfalt, stang=False, filter=None):
    ut = []
    for sti in stier:
        r = shp(sti); falt = [f[0] for f in r.fields[1:]]
        for s in r.iterShapeRecords():
            if not s.shape.points or not inom(s.shape.bbox): continue
            rec = dict(zip(falt, s.record))
            if filter and not filter(rec): continue
            namn = next((str(rec[f]).strip() for f in namnfalt if f in rec and rec[f] and str(rec[f]).strip() not in ("", "None")), "")
            delar = list(s.shape.parts) + [len(s.shape.points)]
            d = "".join(sokvag(s.shape.points[delar[i]:delar[i + 1]], stang) for i in range(len(delar) - 1))
            if d: ut.append({"n": namn, "d": d, **({"t": rec.get("type", "")} if "type" in rec else {})})
        print(sti, len(ut), flush=True)
    return ut
linjer = {
    "vagar": lager(["cultural/ne_10m_roads.zip"], ["label", "name"], filter=lambda r: r.get("continent") == "Europe"),
    "alvar": lager(["physical/ne_10m_rivers_lake_centerlines.zip", "physical/ne_10m_rivers_europe.zip"], ["name", "name_en"]),
    "sjoar": lager(["physical/ne_10m_lakes.zip", "physical/ne_10m_lakes_europe.zip"], ["name", "name_en"], stang=True),
}
with gzip.open(os.path.join(UT, "linjer.json.gz"), "wt", encoding="utf-8", compresslevel=9) as f: json.dump(linjer, f, ensure_ascii=False, separators=(",", ":"))
json.dump({"namn": {"fil": "namn.txt.gz", "rader": len(rader), "antal": antal, "kalla": "GeoNames (geonames.org), CC BY 4.0", "falt": "namn|fx|fy|kod|invånare|land", "karta": "orter.txt.gz"},
           "linjer": {"fil": "linjer.json.gz", "antal": {k: len(v) for k, v in linjer.items()}, "kalla": "Natural Earth 10m (naturalearthdata.com), public domain"},
           "koder": {"h": "stad/huvudort", "o": "ort", "s": "sjö", "v": "vattendrag", "f": "fjord/vik/sund", "b": "berg", "i": "ö", "a": "flygplats"},
           "rutnat": "MEPS 949 x 1069, x = fx, y = 1068 - fy"}, open(os.path.join(UT, "meta.json"), "w"), ensure_ascii=False, indent=1)
print("klart", {k: len(v) for k, v in linjer.items()}, [os.path.getsize(os.path.join(UT, f)) for f in ("namn.txt.gz", "linjer.json.gz")])
