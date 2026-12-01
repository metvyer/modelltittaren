# S52 (1/12): mellanserverns /tle direkt
import urllib.request
open("sida.md", "w").write("S52\n")
for u in ["https://modelltittaren.metvyer.workers.dev/tle", "https://modelltittaren.metvyer.workers.dev/"]:
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={"Origin": "https://metvyer.github.io", "User-Agent": "prov"}), timeout=60)
        print(u, r.status, r.headers.get("Cf-Cache-Status"), r.read()[:600])
    except urllib.error.HTTPError as e: print(u, "HTTP", e.code, e.read()[:400])
    except Exception as e: print(u, "FEL", e)
