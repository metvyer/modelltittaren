# Modelltittaren - BANELEMENT för polära vädersatelliter (1/12): CelesTrak -> ut/tle.json -> R2 pol/tle.json.
# Körs av .github/workflows/tle.yml var 6:e timme (CelesTrak vill inte ha tätare hämtningar). Sidan (polar.js)
# räknar passagerna själv med satellite.js. CelesTrak svarade inte mellanservern (Cloudflare) - därför GitHub.
import json, os, sys, time, urllib.request
SAT = [(43013, "NOAA-20"), (54234, "NOAA-21"), (37849, "Suomi NPP"), (27424, "Aqua")]
UA = {"User-Agent": "Modelltittaren (metvyer.github.io/modelltittaren)"}
ut = []
for nr, namn in SAT:
    try:
        with urllib.request.urlopen(urllib.request.Request(f"https://celestrak.org/NORAD/elements/gp.php?CATNR={nr}&FORMAT=TLE", headers=UA), timeout=60) as r:
            rad = [x.strip() for x in r.read().decode().replace("\r", "").split("\n") if x.strip()]
        if len(rad) >= 3 and rad[1].startswith("1 ") and rad[2].startswith("2 "): ut.append({"nr": nr, "namn": namn, "l1": rad[1], "l2": rad[2]})
        else: print("konstigt svar", namn, rad[:3])
    except Exception as e: print("fel", namn, e)
    time.sleep(2)
if not ut: sys.exit("inga banelement")
os.makedirs("ut", exist_ok=True)
json.dump({"t": int(time.time() * 1000), "kalla": "CelesTrak (NORAD GP)", "sat": ut}, open("ut/tle.json", "w"), indent=1)
print("klart", [s["namn"] for s in ut])
