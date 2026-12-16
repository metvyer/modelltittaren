# frost_prov.py - 16/12: undersök MET Norways Frost-API (vilka element finns för några stationer). Läser klient-id ur
# miljövariabeln FROST_ID (GitHub-secret) och skriver ALDRIG ut den. Körs via workflow "Frost (prov)".
import os, sys, json, base64, urllib.request, collections
ID = os.environ.get("FROST_ID", "").strip()
if not ID: print("FROST_ID saknas"); sys.exit(1)
AUTH = "Basic " + base64.b64encode((ID + ":").encode()).decode()
def get(u):
    r = urllib.request.urlopen(urllib.request.Request(u, headers={"Authorization": AUTH, "User-Agent": "modelltittaren (metvyer.github.io)"}), timeout=120)
    return json.loads(r.read())
B = "https://frost.met.no"
j = get(B + "/sources/v0.jsonld?types=SensorSystem&country=NO&fields=id,name,geometry,validfrom,validto,icaocodes,wmoid,stationholders")
d = j["data"]; akt = [s for s in d if not s.get("validTo")]
print("stationer:", len(d), "aktiva:", len(akt), "med ICAO:", sum(1 for s in akt if s.get("icaoCodes")))
print("exempel:", json.dumps(akt[:2], ensure_ascii=False)[:600])
for sn in ("SN18700", "SN4780", "SN50540", "SN90450"):   # Blindern, Gardermoen, Bergen Florida, Tromsø
    try:
        t = get(B + "/observations/availableTimeSeries/v0.jsonld?sources=%s&timeresolutions=PT1H" % sn)["data"]
        E = collections.OrderedDict()
        for x in t: E.setdefault(x["elementId"], x.get("validFrom", "")[:10])
        print("==", sn, len(E), "element (PT1H):"); print("  " + " | ".join("%s från %s" % (k, v) for k, v in E.items()))
    except Exception as e: print("==", sn, "FEL", e)
try:
    o = get(B + "/observations/v0.jsonld?sources=SN4780&referencetime=2024-01-10T00:00/2024-01-10T03:00&elements=air_temperature,wind_speed,max(wind_speed_of_gust%20PT1H),sum(precipitation_amount%20PT1H),cloud_area_fraction,visibility_in_air_horizontal,cloud_base_height")
    print("prov SN4780:", json.dumps(o["data"][:2], ensure_ascii=False)[:1500])
except Exception as e: print("prov FEL", e)
