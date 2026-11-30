# S42 (30/11): SMHI metobs - historik (corrected-archive + latest-months) for nagra stationer.
# Mater: vilka parametrar/perioder som finns, fran-till, filstorlek (packad/opackad), tid, antal rader,
# om SMHI packar (gzip) och om CORS tillater hamtning direkt fran sidan.
import urllib.request, json, time, gzip, io
open('sida.md', 'w').write('S42')
B = "https://opendata-download-metobs.smhi.se/api/version/1.0"
UA = {"User-Agent": "Modelltittaren-prov", "Accept-Encoding": "gzip", "Origin": "https://metvyer.github.io"}
def hamta(u):
    t = time.time(); r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=180); b = r.read()
    enc = r.headers.get("Content-Encoding", ""); packad = len(b)
    if enc == "gzip": b = gzip.decompress(b)
    return b, packad, time.time() - t, enc, r.headers.get("Access-Control-Allow-Origin", "-")
def js(u): return json.loads(hamta(u)[0])
fmt = lambda ms: time.strftime("%Y-%m-%d", time.gmtime(ms / 1000)) if ms else "-"
PAR = {1: "T", 39: "Td", 3: "vindriktn", 4: "vind", 21: "by", 12: "sikt", 13: "väder", 16: "total moln", 36: "lägsta molnbas",
       37: "molnbas min15", 28: "molnbas lager1", 29: "molnmängd lager1", 30: "bas lager2", 9: "tryck havsnivå", 7: "nederbörd 1h"}
# stationer: sok namn i listan for parameter 1
lista = js(B + "/parameter/1.json")["station"]
def hitta(namn): return [s for s in lista if namn.lower() in s["name"].lower()]
val = []
for n in ["Uppsala", "Stockholm-Arlanda", "Göteborg", "Kiruna", "Visby", "Östersund", "Malmslätt", "Ronneby"]:
    for s in hitta(n)[:3]: val.append(s)
print("=== stationer (param 1) ===")
for s in val: print(s["key"], s["name"], "aktiv" if s.get("active") else "nedlagd", fmt(s.get("from")), "-", fmt(s.get("to")), "h", s.get("height"))
# perioder och spann per parameter for de aktiva
akt = [s for s in val if s.get("active")][:6]
print("\n=== perioder per parameter (aktiva) ===")
for s in akt:
    print("--", s["key"], s["name"])
    for p, pn in PAR.items():
        try:
            d = js(B + "/parameter/%d/station/%s.json" % (p, s["key"]))
            per = [x["key"] for x in d.get("period", [])]
            ca = None
            if "corrected-archive" in per:
                c = js(B + "/parameter/%d/station/%s/period/corrected-archive.json" % (p, s["key"]))
                ca = (fmt(c.get("from")), fmt(c.get("to")))
            print("   %-18s %s %s" % (pn, ",".join(per), ("arkiv %s - %s" % ca) if ca else ""))
        except Exception as e:
            print("   %-18s finns inte (%s)" % (pn, str(e)[:40]))
# storlek och tid for hela arkivfilen (CSV) - T, vind, molnbas, tryck for forsta aktiva stationen
print("\n=== hela arkivfiler (CSV) ===")
tot_p = tot_o = 0
for s in akt[:2]:
    for p in [1, 4, 36, 16, 12, 9]:
        try:
            u = B + "/parameter/%d/station/%s/period/corrected-archive/data.csv" % (p, s["key"])
            b, packad, dt, enc, cors = hamta(u)
            txt = b.decode("utf-8", "replace"); rader = txt.splitlines()
            data = [r for r in rader if r[:2] in ("18", "19", "20") and ";" in r]
            tot_p += packad; tot_o += len(b)
            print("%s %s %s: opackad %.1f MB, overford %.1f MB (%s), %.1f s, %d datarader, %s .. %s, CORS %s" % (
                s["key"], s["name"], PAR[p], len(b) / 1e6, packad / 1e6, enc or "ej packad", dt, len(data), data[0][:19] if data else "-", data[-1][:19] if data else "-", cors))
            if p == 1: print("   rubrik/exempel:", " | ".join(rader[:3])[:300]); print("   datarad:", data[len(data)//2] if data else "-")
            if p == 1 and data:
                t = time.time(); n = sum(1 for r in data if float(r.split(";")[2]) < -20); print("   tolkning i python: %.2f s (%d rader under -20)" % (time.time() - t, n))
        except Exception as e: print(s["key"], PAR[p], "fel", str(e)[:80])
print("\nsumma: opackad %.1f MB, overford %.1f MB" % (tot_o / 1e6, tot_p / 1e6))
# latest-months
try:
    b, packad, dt, enc, cors = hamta(B + "/parameter/1/station/%s/period/latest-months/data.json" % akt[0]["key"])
    d = json.loads(b); v = d.get("value", [])
    print("\nlatest-months T %s: %d varden, %s .. %s, %.1f MB, %.1f s, CORS %s" % (akt[0]["name"], len(v), fmt(v[0]["date"]) if v else "-", fmt(v[-1]["date"]) if v else "-", len(b) / 1e6, dt, cors))
except Exception as e: print("latest-months fel", e)
