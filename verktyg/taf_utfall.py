# taf_utfall.py - NYTT 30/11: METAR-utfall och (privat) officiell TAF för utvärderingen av TAF-förslagen.
#   python3 verktyg/taf_utfall.py utfall     -> ut/taf/<idag>/utfall.json (METAR 05-16Z för de 12 flygplatserna) - publikt
#   python3 verktyg/taf_utfall.py officiell  -> ut/privat/<idag>/officiell.txt (gällande TAF:ar) - BARA som artefakt i
#                                               GitHub (aldrig i repot eller på sidan). Jakob vill ha utvärderingen privat.
import sys, os, json, urllib.request
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(__file__))
import forhamta as F
AWC = "https://aviationweather.gov/api/data/"
FLYG = [k for (n, k, la, lo) in F.PUNKTER]
def get(u):
    with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": F.UA}), timeout=90) as r: return r.read().decode("utf-8", "replace")
nu = datetime.now(timezone.utc); datum = nu.strftime("%Y-%m-%d"); lage = sys.argv[1] if len(sys.argv) > 1 else "utfall"
if lage == "officiell":
    os.makedirs("ut/privat/" + datum, exist_ok=True)
    txt = get(AWC + "taf?ids=" + ",".join(FLYG) + "&format=raw")
    open("ut/privat/" + datum + "/officiell.txt", "w").write("# hämtad " + nu.strftime("%Y-%m-%dT%H:%MZ") + "\n" + txt)
    print(txt)
else:
    os.makedirs("ut/taf/" + datum, exist_ok=True)
    timmar = max(1, nu.hour - 4)
    rader = []
    for i in range(0, len(FLYG), 6): rader += [r.strip() for r in get(AWC + "metar?ids=" + ",".join(FLYG[i:i + 6]) + "&format=raw&hours=" + str(timmar)).splitlines() if r.strip()]
    U = {"datum": datum, "hamtad": nu.strftime("%Y-%m-%dT%H:%MZ"), "metar": {k: sorted([r for r in rader if (" " + k + " ") in (" " + r + " ")[:14]], key=lambda r: r.split()[2] if len(r.split()) > 2 else "") for k in FLYG}}
    json.dump(U, open("ut/taf/" + datum + "/utfall.json", "w"), ensure_ascii=False, indent=1)
    print({k: len(v) for k, v in U["metar"].items()})
