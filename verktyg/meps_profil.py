# Hämtar en MEPS-profil (modellnivåer) i en gridpunkt från thredds -> ut/profil.json.
# Körs från GitHub (meps_profil.yml) för jämförelser; inget sparas i repot.
import json, os, re, sys, time, urllib.request
korning, ix, iy, tider = os.environ["KORNING"], int(os.environ["IX"]), int(os.environ["IY"]), os.environ["TIDER"]
bas = f"https://thredds.met.no/thredds/dodsC/mepslatest/meps_det_2_5km_{korning}.ncml.ascii?"
def hamta(fraga):
    for f in range(6):
        try:
            with urllib.request.urlopen(bas + fraga, timeout=600) as r: return r.read().decode()
        except Exception as e:
            print("försök", f, e); time.sleep(20)
    sys.exit("gav upp: " + fraga)
def tal(txt, namn):
    del_ = txt.split(namn + "." + namn)[1].split("\n\n")[0]
    return [float(x) for rad in re.findall(r"\],\s*(.*)", del_) for x in rad.split(",")]
ut = {"ix": ix, "iy": iy, "korning": korning, "tider": {}}
for t in tider.split(","):
    t = int(t); d = {}
    for v in ["air_temperature_ml", "x_wind_ml", "y_wind_ml", "specific_humidity_ml"]:
        d[v] = tal(hamta(f"{v}%5B{t}%5D%5B0:1:64%5D%5B{iy}%5D%5B{ix}%5D"), v)
    for v in ["surface_air_pressure", "surface_geopotential", "air_temperature_2m", "x_wind_10m", "y_wind_10m"]:
        d[v] = tal(hamta(f"{v}%5B{t}%5D%5B0%5D%5B{iy}%5D%5B{ix}%5D"), v)[0]
    ut["tider"][t] = d; print("tid", t, "klar")
k = hamta("ap,b"); ut["ap"] = tal(k, "ap") if ("ap.ap" in k) else None
if ut["ap"] is None:
    ut["ap"] = [float(x) for x in k.split("ap[65]")[1].split("\n\n")[0].split(",") if x.strip()]
    ut["b"] = [float(x) for x in k.split("b[65]")[1].split("\n\n")[0].split(",") if x.strip()]
ll = hamta(f"latitude%5B{iy}%5D%5B{ix}%5D,longitude%5B{iy}%5D%5B{ix}%5D")
ut["lat"], ut["lon"] = [float(x) for x in re.findall(r"\[0\]\[0\], ([-\d.]+)", ll)][:2] or [None, None]
os.makedirs("ut", exist_ok=True); json.dump(ut, open("ut/profil.json", "w"))
print("klart")
