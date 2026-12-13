# klimat_utland.py - NYTT 13/12 (Jakob "kör 1 och 2"): STATIONSLISTAN för källan "Utland" i fliken Statistik.
# Skriver klimat_utland.json i repots rot: stationer utanför Sverige som klimat.py kan hämta till klimatarkivet.
#   kalla "ghcnh": NOAA GHCNh (Global Historical Climatology Network hourly, ersatte ISD 29/8 2025). Fritt.
#                  Alla stationer inom Europakartans område som har en fil för innevarande år. id = GHCN-id (11 tecken).
#   kalla "fmi":   Finlands meteorologiska institut, öppna data (CC BY 4.0). id = "F" + fmisid.
#   kalla "dmi":   DMI öppna data, climateData timvärden (CC BY 4.0). id = "D" + stationsnummer (5 siffror).
# Körs för hand när listan behöver förnyas:  python3 verktyg/klimat_utland.py   (ca 1 min, inga nycklar)
import csv, io, json, re, sys, time, urllib.request
UA = {"User-Agent": "Modelltittaren-klimatarkiv (metvyer.github.io/modelltittaren)"}
S3 = "https://noaa-ghcnh-pds.s3.amazonaws.com/"
LAT = (40.0, 82.0); LON = (-45.0, 60.0)        # ungefär sidans Europakarta
UTAN = {"SE"}                                   # Sverige finns redan (SMHI)

def get(u, t=120):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t).read()

def ghcnh(ar):
    har = set(); tok = None
    while True:                                 # alla nycklar för året (1000 per sida)
        u = S3 + "?list-type=2&prefix=hourly/access/by-year/%d/parquet/&max-keys=1000" % ar + ("&continuation-token=" + urllib.request.quote(tok, safe="") if tok else "")
        x = get(u).decode()
        har.update(re.findall(r"GHCNh_([A-Z0-9_-]{11})_%d\.parquet" % ar, x))
        m = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", x)
        if not m: break
        tok = m.group(1)
    ut = []
    for r in csv.DictReader(io.StringIO(get(S3 + "hourly/doc/ghcnh-station-list.csv").decode("utf-8", "replace"))):
        i = r["GHCN_ID"].strip()
        try: la, lo = float(r["LATITUDE"]), float(r["LONGITUDE"])
        except ValueError: continue
        if i not in har or not re.fullmatch(r"[A-Z]{2}[A-Z0-9]{9}", i): continue
        if not (LAT[0] <= la <= LAT[1] and LON[0] <= lo <= LON[1]) or (r.get("ISO_CODE") or "").strip() in UTAN: continue
        ut.append({"id": i, "namn": " ".join(r["NAME"].split()).title(), "lat": round(la, 4), "lon": round(lo, 4), "land": (r.get("ISO_CODE") or "").strip(), "kalla": "ghcnh",
                   **({"icao": r["ICAO"].strip()} if r.get("ICAO", "").strip() else {}), **({"wmo": r["WMO_ID"].strip()} if r.get("WMO_ID", "").strip() else {})})
    return ut, len(har)

def fmi():
    x = get("https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::ef::stations").decode("utf-8", "replace"); ut = []
    for b in re.findall(r"<ef:EnvironmentalMonitoringFacility.*?</ef:EnvironmentalMonitoringFacility>", x, re.S):
        i = re.search(r"stationcode/fmisid\">(\d+)<", b); n = re.search(r"<ef:name>([^<]+)<", b); p = re.search(r"<gml:pos>([-\d.]+) ([-\d.]+)", b)
        slut = re.search(r"<gml:endPosition>([^<]+)<", b); typ = " ".join(re.findall(r"xlink:title=\"([^\"]+)\"", b))
        if not (i and n and p) or slut: continue            # nedlagda har ett slutdatum
        if "utomaattinen" not in typ and "Automatic" not in typ and "sää" not in typ.lower() and "weather" not in typ.lower(): continue
        la, lo = float(p.group(1)), float(p.group(2))
        if not (LAT[0] <= la <= LAT[1] and LON[0] <= lo <= LON[1]): continue
        ut.append({"id": "F" + i.group(1), "namn": n.group(1), "lat": round(la, 4), "lon": round(lo, 4), "land": "FI", "kalla": "fmi"})
    return ut

def dmi():
    j = json.loads(get("https://opendataapi.dmi.dk/v2/climateData/collections/station/items?limit=10000")); ut = {}
    for f in j["features"]:
        p = f["properties"]; par = p.get("parameterId") or []
        if p.get("status") != "Active" or p.get("type") != "Synop" or "mean_temp" not in par or "max_wind_speed_3sec" not in par: continue
        lo, la = f["geometry"]["coordinates"][:2]
        ut[p["stationId"]] = {"id": "D" + p["stationId"], "namn": p.get("name"), "lat": round(la, 4), "lon": round(lo, 4), "land": {"DNK": "DK", "GRL": "GL", "FRO": "FO"}.get(p.get("country"), "DK"), "kalla": "dmi"}
    return [s for s in ut.values() if re.fullmatch(r"D\d{5}", s["id"]) and LAT[0] <= s["lat"] <= LAT[1] and LON[0] <= s["lon"] <= LON[1]]

if __name__ == "__main__":
    ar = time.gmtime().tm_year; alla = []
    g, n = ghcnh(ar); print("GHCNh: %d stationer med %d-fil i världen, %d inom området" % (n, ar, len(g))); alla += g
    for namn, f in (("FMI", fmi), ("DMI", dmi)):
        try: s = f(); print(namn + ":", len(s), "stationer"); alla += s
        except Exception as e: print(namn, "FEL", e); sys.exit(1)
    alla.sort(key=lambda s: (s["land"], s["namn"] or ""))
    json.dump({"skapad": time.strftime("%Y-%m-%d", time.gmtime()), "ar": ar, "stationer": alla}, open("klimat_utland.json", "w"), ensure_ascii=False, separators=(",", ":"))
    import collections; print(collections.Counter((s["kalla"], s["land"]) for s in alla).most_common(40))
