# S55 (1/12 kväll): Bris 6h/50 medlemmar - alla variabler (finns medelvärde?), tider, hur lång tid mslp tar att hämta.
import re, urllib.request, time
UA = {"User-Agent": "Modelltittaren (metvyer.github.io/modelltittaren)"}
T = "https://thredds.met.no/thredds/"
open("sida.md", "w").write("S55 Bris 6h\n")
def get(u, t=300):
    t0 = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as r: d = r.read(); return d, time.time() - t0
    except Exception as e: return ("FEL " + str(e)).encode(), time.time() - t0
x, _ = get(T + "catalog/brisnordiclatest/catalog.xml"); x = x.decode()
f6 = sorted(set(re.findall(r'urlPath="([^"]*bris_ens_2_5km_6h_nordic_[^"]+\.nc)"', x))); print("6h-filer:", f6[-6:])
alla = sorted(set(re.findall(r'urlPath="([^"]+)"', x))); print("alla urlPath (sista 20):", alla[-20:])
for m in re.finditer(r'<dataset\b[^>]*name="([^"]*6h[^"]*)"[^>]*>', x): pass
print(re.findall(r'<dataset[^>]*6h[^>]*>\s*(?:<[^>]*>\s*){0,6}', x)[-2:])
f = f6[-1]; D = T + "dodsC/" + f
dds, s = get(D + ".dds"); print(f"\nDDS ({s:.1f} s):\n" + dds.decode()[:6000])
das, s = get(D + ".das"); das = das.decode()
for v in ["air_pressure_at_sea_level", "precipitation_amount", "precipitation_amount_acc", "ensemble_member"]:
    m = re.search(v + r" \{([^}]*)\}", das); print("DAS", v, ":", (m.group(1) if m else "-")[:500].replace("\n", " "))
m = re.search(r"NC_GLOBAL \{([^}]*)\}", das); print("GLOBAL:", (m.group(1) if m else "")[:2500])
t, s = get(D + ".ascii?time"); print("tider:", t.decode()[-900:])
# hämtningstid: mslp alla medlemmar, en tid, steg 4 och steg 1; alla tider steg 8
mv = [n for n in re.findall(r"\b(\w+)\[time", dds.decode()) if "sea_level" in n or "mslp" in n.lower()]
print("mslp-namn:", mv)
if mv:
    v = mv[0]
    dims = re.search(r"\w+ " + v + r"((?:\[[^\]]+\])+);", dds.decode()); print("dims:", dims.group(1) if dims else "?")
    for q in ["[0][0:1:49]{H}[0:4:968][0:4:848]", "[0][0:1:49]{H}[0:1:968][0:1:848]", "[0:1:43][0:1:49]{H}[0:8:968][0:8:848]"]:
        h = "[0]" if dims and dims.group(1).count("[") == 5 else ""
        u = D + ".dods?" + v + q.replace("{H}", h)
        d, s = get(u, 900); print(f"hämta {q}: {len(d)/1e6:.1f} MB på {s:.1f} s", d[:200] if len(d) < 2000 else "")
