# S48 (1/12): vad finns av Bris (met.no:s AI-modell) eller annan AI-data på thredds.met.no? Bara läsning.
# Går igenom katalogerna (catalog.xml) från toppen, högst 4 nivåer och 400 kataloger, och listar allt vars
# namn innehåller bris/ai/aifs/anemoi/ml-ens. För de första träffarna med dataset: .dds (variabler, rutnät, tider).
import re, urllib.request, time
UA = {"User-Agent": "Modelltittaren (metvyer.github.io/modelltittaren)"}
TOP = "https://thredds.met.no/thredds/"
ORD = re.compile(r"bris|(^|[_/\-])ai([_/\-]|$)|aifs|anemoi|mlens|ml_ens|neural|graph", re.I)
open("sida.md", "w").write("S48 Bris på thredds\n")
def get(u, t=40):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as r: return r.read().decode("utf-8", "replace")
    except Exception as e: return "FEL " + str(e)
sedda, ko, traff, n = set(), [(TOP + "catalog.xml", 0)], [], 0
while ko and n < 400:
    u, d = ko.pop(0)
    if u in sedda: continue
    sedda.add(u); n += 1; x = get(u)
    if x.startswith("FEL"): continue
    bas = u.rsplit("/", 1)[0] + "/"
    for m in re.finditer(r'<catalogRef[^>]*xlink:href="([^"]+)"[^>]*xlink:title="([^"]*)"', x):
        href, titel = m.group(1), m.group(2); nu = href if href.startswith("http") else (TOP[:-len("thredds/")] + href if href.startswith("/") else bas + href)
        if ORD.search(titel) or ORD.search(href): traff.append(("katalog", titel, nu))
        if d < 3 and (ORD.search(titel) or ORD.search(href) or d < 2): ko.append((nu, d + 1))
    for m in re.finditer(r'<dataset[^>]*name="([^"]+)"[^>]*urlPath="([^"]+)"', x):
        if ORD.search(m.group(1)) or ORD.search(m.group(2)): traff.append(("dataset", m.group(1), m.group(2)))
    time.sleep(0.2)
print("kataloger lästa:", n)
for t in traff[:80]: print("TRÄFF", *t)
ds = [t for t in traff if t[0] == "dataset"][:4]
for _, namn, path in ds:
    dds = get(TOP + "dodsC/" + path + ".dds", 60)
    print("\n== DDS", path, "\n", dds[:3000])
    tid = get(TOP + "dodsC/" + path + ".ascii?time", 60); print("-- time:", tid[-400:])
if not traff: print("Inga träffar på bris/ai/aifs/anemoi i katalogerna.")
