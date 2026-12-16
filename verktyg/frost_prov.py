# frost_prov.py - undersök vilka tidsserier en Frost-station har (alla tidsupplösningar). Skriver aldrig ut klient-id:t.
# Används: python3 verktyg/frost_prov.py SN4780   (workflow "Frost (stationslista)" med inmatning prov)
import os, sys, collections
sys.path.insert(0, os.path.dirname(__file__)); from klimat import frost_get
for sn in sys.argv[1].split(","):
    t = (frost_get("https://frost.met.no/observations/availableTimeSeries/v0.jsonld?sources=" + sn) or {}).get("data") or []
    R = collections.defaultdict(lambda: ["9999", "", set()])
    for x in t:
        k = x.get("timeResolution"); r = R[k]; r[0] = min(r[0], (x.get("validFrom") or "")[:10]); r[1] = max(r[1], (x.get("validTo") or "pågår")[:10]); r[2].add(x.get("elementId"))
    print("==", sn)
    for k, (a, b, e) in sorted(R.items(), key=lambda q: q[1][0]): print("  %-6s %s -> %s  %d element: %s" % (k, a, b, len(e), ", ".join(sorted(e))))
# exempel: en timme ur METAR-serien (PT30M) och synop (PT6H) - värden och enheter
import json, urllib.parse
for sn in sys.argv[1].split(",")[:1]:
    for tr, tid in (("PT30M", "2005-01-10T06:00/2005-01-10T06:40"), ("PT6H", "2005-01-10T06:00/2005-01-10T07:00")):
        j = frost_get("https://frost.met.no/observations/v0.jsonld?sources=%s&referencetime=%s&timeresolutions=%s&elements=%s" % (sn, tid, tr, urllib.parse.quote(",".join(sorted(R[tr][2]))) if R.get(tr) else "")) if R.get(tr) else None
        print("== exempel", tr); [print("  ", x["referenceTime"], o["elementId"], o.get("value"), o.get("unit"), o.get("level", {}).get("value", "")) for x in (j or {}).get("data") or [] for o in x["observations"]]
