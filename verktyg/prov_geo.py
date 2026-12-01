# Prov utan nät (1/12): geodatafilerna (geo/) - storlek, kända platser på rätt ställe i kartans rutnät.
import gzip, json, os, sys
sys.path.insert(0, os.path.dirname(__file__)); from forhamta import ruta
D = os.path.join(os.path.dirname(__file__), "..", "geo"); fel = 0
def ok(n, v, info=""):
    global fel; print(("ok  " if v else "FEL ") + n + ("" if v else " " + str(info))); fel += 0 if v else 1
orter = gzip.open(os.path.join(D, "orter.txt.gz"), "rt", encoding="utf-8").read().split("\n")
alla = gzip.open(os.path.join(D, "namn.txt.gz"), "rt", encoding="utf-8").read().split("\n")
ok(f"orter {len(orter)} (10 000-60 000)", 10000 < len(orter) < 60000)
ok(f"alla namn {len(alla)} (> 200 000)", len(alla) > 200000)
ok("6 fält per rad", all(len(r.split("|")) == 6 for r in orter[:1000]))
def finn(lista, namn, kod):
    return next((r.split("|") for r in lista if r.startswith(namn + "|") and r.split("|")[3] == kod), None)
for namn, kod, la, lo, lista in [("Stockholm", "h", 59.33, 18.07, orter), ("Kiruna", "h", 67.86, 20.23, orter), ("Vättern", "s", 58.4, 14.6, alla)]:
    p = finn(lista, namn, kod); iy, ix = ruta(la, lo)
    ok(f"{namn} på rätt ställe", p is not None and abs(float(p[1]) - ix) < 15 and abs(float(p[2]) - iy) < 15, p)
L = json.loads(gzip.open(os.path.join(D, "linjer.json.gz"), "rt", encoding="utf-8").read())
ok("linjer: vägar, älvar, sjöar", all(len(L[k]) > 100 for k in ("vagar", "alvar", "sjoar")), {k: len(v) for k, v in L.items()})
print("Alla prov ok" if not fel else f"{fel} prov FEL"); sys.exit(1 if fel else 0)
