# frost_lista.py - 16/12 (Jakob "kör"): NORSKA STATIONER från MET Norways Frost till klimat_utland.json (källan Utland
# i Statistik). Tar stationer i Norge (och Svalbard/Jan Mayen) som har vindmätning per timme den senaste månaden.
# id = "N" + stationsnummer (SN18700 -> N18700), kalla "frost". Övriga källor i filen lämnas orörda.
# Körs i workflow "Frost (stationslista)" (klient-id = secret FROST_ID, skrivs aldrig ut), som committar filen.
import os, sys, json, time, re
sys.path.insert(0, os.path.dirname(__file__)); from klimat import frost_get
B = "https://frost.met.no"
d1 = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 30 * 86400))
ts = frost_get(B + "/observations/availableTimeSeries/v0.jsonld?elements=wind_speed&timeresolutions=PT1H") or {}
aktiv = {}
for x in ts.get("data") or []:
    sn = (x.get("sourceId") or "").split(":")[0]
    if not sn.startswith("SN") or (x.get("validTo") and x["validTo"][:10] < d1): continue   # pågående serie (eller slut senaste månaden)
    aktiv[sn] = min(aktiv.get(sn, "9999"), (x.get("validFrom") or "")[:10])
print("stationer med timvind senaste månaden:", len(aktiv))
src = frost_get(B + "/sources/v0.jsonld?types=SensorSystem&fields=id,name,geometry,icaocodes,wmoid,country,masl") or {}
ut = []
for s in src.get("data") or []:
    sn = s.get("id")
    if sn not in aktiv or not s.get("geometry"): continue
    lo, la = s["geometry"]["coordinates"][:2]
    land = {"Norge": "NO", "Norway": "NO", "Svalbard og Jan Mayen": "SJ"}.get(s.get("country"))
    if not land: continue   # Frost har även stationer i andra länder (SMHI, DMI ...) - bara Norge, Svalbard och Jan Mayen
    namn = " ".join((s.get("name") or sn).split()).title().replace(" Lufthavn", " lufthavn")
    r = {"id": "N" + sn[2:], "namn": namn, "lat": round(la, 4), "lon": round(lo, 4), "land": land, "kalla": "frost"}
    if s.get("icaoCodes"): r["icao"] = s["icaoCodes"][0]
    if s.get("wmoId"): r["wmo"] = str(s["wmoId"])
    ut.append(r)
import collections; print("länder i Frost (aktiva):", collections.Counter(s.get("country") for s in src.get("data") or [] if s.get("id") in aktiv).most_common(8))
print("Frost-stationer:", len(ut), "varav med ICAO:", sum(1 for r in ut if r.get("icao")))
if len(ut) < 50: print("för få - skriver inte"); sys.exit(1)
j = json.load(open("klimat_utland.json"))
j["stationer"] = [x for x in j["stationer"] if x.get("kalla") != "frost"] + ut
j["stationer"].sort(key=lambda s: (s["land"], s.get("namn") or ""))
j["frost"] = time.strftime("%Y-%m-%d", time.gmtime())
json.dump(j, open("klimat_utland.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("exempel:", [r for r in ut if r.get("icao") in ("ENGM", "ENVA", "ENBR", "ENTC")])
