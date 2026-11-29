# S39: METAR/TAF direkt fran aviationweather.gov (mellanservern slapper bara sidan)
import urllib.request
open('sida.md', 'w').write('S39')
A = "https://aviationweather.gov/api/data/"
for u in ["metar?ids=ESCM,ESSA,ESOW,ESKN,ESSB,ESGP,ESSP,ESKM,ESSD,ESSK&format=raw&hours=8", "taf?ids=ESCM,ESSA,ESOW,ESKN,ESSB,ESSP,ESKM,ESSK&format=raw"]:
    print("===", u.split("?")[0], "===")
    try:
        r = urllib.request.urlopen(urllib.request.Request(A + u, headers={"User-Agent": "Modelltittaren-prov"}), timeout=60); print(r.read().decode())
    except Exception as e: print("fel", e)
