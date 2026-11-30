# S40 (30/11): undersok SMHI metobs - parametrar, station-set-format, tider
import urllib.request, json, time
open('sida.md', 'w').write('S40')
B = "https://opendata-download-metobs.smhi.se/api/version/1.0"
def get(u):
    t = time.time(); r = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Modelltittaren-prov"}), timeout=60); b = r.read()
    return json.loads(b), len(b), time.time() - t
v, n, dt = get(B + ".json")
print("=== parametrar ===")
for p in v["resource"]: print(p["key"], "|", p["title"], "|", p.get("summary", ""))
for k in ["1", "39", "4", "3", "21", "12", "13", "16", "36", "37", "9", "7", "14", "28", "29", "8"]:
    try:
        d, n, dt = get(B + "/parameter/" + k + "/station-set/all/period/latest-hour/data.json")
        st = d.get("station", [])
        print(f"=== param {k}: {len(st)} stationer, {n/1e3:.0f} kB, {dt:.1f} s, nycklar {list(d.keys())}")
        if st: print("   exempel:", json.dumps(st[0], ensure_ascii=False)[:400]); print("   ", d.get("parameter"), d.get("period"))
        med = [s for s in st if s.get("value")]; print("   med varde:", len(med), "tider:", sorted(set(x["date"] for s in med for x in s["value"]))[-3:])
    except Exception as e: print("param", k, "fel", e)
try:
    d, n, dt = get(B + "/parameter/1.json"); st = d.get("station", [])
    print("=== stationslista param 1:", len(st), "st,", n/1e3, "kB; exempel", json.dumps(st[0], ensure_ascii=False)[:400])
    akt = [s for s in st if s.get("active")]; print("   aktiva", len(akt))
except Exception as e: print("lista fel", e)
try:
    d, n, dt = get(B + "/parameter/1/station/97510/period/latest-day/data.json")
    print("=== Uppsala latest-day param 1:", len(d.get("value") or []), "varden,", n/1e3, "kB; nycklar", list(d.keys()), json.dumps(d.get("value", [])[:3]))
    print("   station", json.dumps(d.get("station"), ensure_ascii=False)[:300], "position", json.dumps(d.get("position"))[:300])
except Exception as e: print("dag fel", e)
