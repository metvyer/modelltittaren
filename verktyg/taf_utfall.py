# taf_utfall.py - NYTT 30/11: METAR-utfall och (privat) officiell TAF för utvärderingen av TAF-förslagen.
#   python3 verktyg/taf_utfall.py utfall     -> ut/taf/<idag>/utfall.json (METAR 05-16Z för de 12 flygplatserna) - publikt
#   python3 verktyg/taf_utfall.py officiell  -> ut/privat/<idag>/officiell.txt (gällande TAF:ar) - BARA som artefakt i
#                                               GitHub (aldrig i repot eller på sidan). Jakob vill ha utvärderingen privat.
import sys, os, json, time, urllib.request, urllib.error
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(__file__))
import forhamta as F
AWC = "https://aviationweather.gov/api/data/"
FLYG = [k for (n, k, la, lo) in F.PUNKTER]
VANTA = [120, 300]   # 12/12: sekunder mellan försöken (aviationweather gav 504 den 12/12 och dagens utfall gick förlorat)
def get(u, forsok=3):
    # 12/12: nytt försök vid 5xx, 429, tidsgräns eller nätfel. 4xx (utom 429) ger fel direkt - det hjälper inte att vänta.
    for i in range(forsok):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": F.UA}), timeout=90) as r: return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if (e.code < 500 and e.code != 429) or i == forsok - 1: raise
            fel = "HTTP " + str(e.code)
        except Exception as e:
            if i == forsok - 1: raise
            fel = str(e)[:80]
        print("  försök", i + 1, "av", forsok, "misslyckades (" + fel + ") - väntar", VANTA[min(i, len(VANTA) - 1)], "s", flush=True)
        time.sleep(VANTA[min(i, len(VANTA) - 1)])
nu = datetime.now(timezone.utc); datum = nu.strftime("%Y-%m-%d"); lage = sys.argv[1] if len(sys.argv) > 1 else "utfall"
if lage == "officiell":
    os.makedirs("ut/privat/" + datum, exist_ok=True)
    txt = get(AWC + "taf?ids=" + ",".join(FLYG) + "&format=raw")
    open("ut/privat/" + datum + "/officiell.txt", "w").write("# hämtad " + nu.strftime("%Y-%m-%dT%H:%MZ") + "\n" + txt)
    print("officiella TAF:ar sparade (privat artefakt), rader:", len(txt.splitlines()))   # 30/11: skrivs INTE ut i loggen (publik)
elif lage == "dag":   # 30/11: dagens utgivna TAF:ar + METAR för en flygplats (argument 2) -> BARA privat artefakt, inget i loggen
    k = sys.argv[2] if len(sys.argv) > 2 else "ESCM"; os.makedirs("ut/privat/" + datum, exist_ok=True); ut = []
    d0 = nu.strftime("%Y-%m-%d")
    for namn, u in [("awc_aktuell", AWC + "taf?ids=" + k + "&format=raw")] + \
                   [("awc_utgiven_" + h, AWC + "taf?ids=" + k + "&format=raw&time=issue&date=" + nu.strftime("%Y%m%d") + "_" + h + "00") for h in ["0000", "0300", "0600", "0900", "1200", "1500", "1800", "2100"]] + \
                   [("iem_taf", "https://mesonet.agron.iastate.edu/cgi-bin/request/taf.py?station=" + k + "&sts=" + d0 + "T00:00Z&ets=" + d0 + "T23:59Z&fmt=tsv"),
                    ("awc_metar", AWC + "metar?ids=" + k + "&format=raw&hours=24")]:
        try: txt = get(u, 1); st = "ok"   # 12/12: ett försök här - många adresser, och felen fångas redan
        except Exception as e: txt = ""; st = "fel " + str(e)[:80]
        ut.append("### " + namn + " (" + st + ")\n" + txt.strip() + "\n"); print(namn, st, len(txt))
    open("ut/privat/" + datum + "/dag_" + k + ".txt", "w").write("\n".join(ut))
else:
    os.makedirs("ut/taf/" + datum, exist_ok=True)
    timmar = max(1, nu.hour - 4)
    rader = []; saknas = []
    for i in range(0, len(FLYG), 6):
        # 12/12: en grupp som misslyckas efter alla försök stoppar inte den andra - det som kom in sparas
        try: rader += [r.strip() for r in get(AWC + "metar?ids=" + ",".join(FLYG[i:i + 6]) + "&format=raw&hours=" + str(timmar)).splitlines() if r.strip()]
        except Exception as e: saknas += FLYG[i:i + 6]; print("  grupp", FLYG[i:i + 6], "gick inte att hämta:", str(e)[:80])
    if not rader: print("Inget METAR-svar alls - ingen fil skrivs"); sys.exit(1)   # 12/12: hellre ingen fil än en tom
    U = {"datum": datum, "hamtad": nu.strftime("%Y-%m-%dT%H:%MZ"), "metar": {k: sorted([r for r in rader if (" " + k + " ") in (" " + r + " ")[:14]], key=lambda r: r.split()[2] if len(r.split()) > 2 else "") for k in FLYG}}
    json.dump(U, open("ut/taf/" + datum + "/utfall.json", "w"), ensure_ascii=False, indent=1)
    print({k: len(v) for k, v in U["metar"].items()})
    if saknas: print("SAKNAS:", saknas); sys.exit(1)   # 12/12: filen är sparad men steget blir rött så att det syns (kör om för hand)
