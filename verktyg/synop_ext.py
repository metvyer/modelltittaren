#!/usr/bin/env python3
# Modelltittaren - SYNOP UTANFÖR NORDEN (4/12, Jakob "Kör 1 och 2 och 3").
# Varje timme (GitHub Actions): stationer som mellanservern inte hinner med själv (för många anrop):
#   DWD Open Data "POI" (opendata.dwd.de/weather/weather_reports/poi/<id>-BEOB.csv, fri, ingen nyckel):
#     Tyskland (10xxx), Polen (12xxx) och Baltikum/Kaliningrad/Belarus (26xxx). En fil per station med senaste
#     dygnets timvärden: T, Td, vind (km/h), by, sikt (km), molnmängd (%), lägsta molnbas (m), väder (DWD:s
#     vädersymbolkod), tryck MSL, nederbörd 1 h. Koordinater ur verktyg/synop_stationer.json (WMO-id -> NOAA ISD).
#   LHMT Litauen (api.meteo.lt, fri, ingen nyckel): ca 50 automatstationer, en fråga per station, senaste dygnet.
# Skriver R2 obs/ext/YYYYMMDDHH.json per timme ({t, st:[{id, n, lat, lon, h, k, v:{SMHI:s parameternummer}, w}]}).
# Mellanservern lägger ihop dem med SMHI/FMI/DMI/Estland/IMGW när sidan frågar (/obs och /obs/arkiv).
# Eftersom filerna har senaste dygnet fylls de senaste 24 timmarna i direkt (och luckor om ett jobb uteblivit).
import json, os, subprocess, sys, tempfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B = "s3://modelltittaren-data/"
DWD = "https://opendata.dwd.de/weather/weather_reports/poi/"
LHMT = "https://api.meteo.lt/v1/stations"
UA = {"User-Agent": "Modelltittaren (metvyer.github.io/modelltittaren)"}
MAPP = os.path.dirname(os.path.abspath(__file__))
NU = datetime.now(timezone.utc)

# DWD:s vädersymbolkod (POI "present_weather") -> METAR-lik text (samma som sidan använder)
DWD_WX = {5: "FG", 6: "FZFG", 7: "-RA", 8: "RA", 9: "+RA", 10: "-FZRA", 11: "FZRA", 12: "-RASN", 13: "RASN", 14: "-SN", 15: "SN", 16: "+SN",
          17: "GS", 18: "SHRA", 19: "+SHRA", 20: "SHRASN", 21: "+SHRASN", 22: "SHSN", 23: "+SHSN", 24: "SHGS", 25: "+SHGS", 26: "TS", 27: "TSRA",
          28: "+TSRA", 29: "TSGR", 30: "+TSGR"}
# LHMT conditionCode -> text
LT_WX = {"fog": "FG", "light-rain": "-RA", "rain": "RA", "heavy-rain": "+RA", "sleet": "RASN", "light-snow": "-SN", "snow": "SN", "heavy-snow": "+SN",
         "freezing-rain": "FZRA", "thunder": "TS", "isolated-thunderstorms": "VCTS", "thunderstorms": "TS", "hail": "GR"}


def hamta(url, tid=30, forsok=3):
    for k in range(forsok):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=tid) as r: return r.read()
        except Exception as e:
            if k == forsok - 1: print("  fel", url, e, flush=True)
            time.sleep(2 * (k + 1))
    return None


def aws(*a):
    return subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)


def tal(x):
    x = (x or "").strip().replace(",", ".")
    if not x or x == "---": return None
    try: return float(x)
    except ValueError: return None


def dwd_station(wid, info):
    """En POI-fil -> {timme(ms): station}"""
    d = hamta(DWD + wid + "-BEOB.csv", 30)
    if not d: return {}
    rader = d.decode("latin-1").splitlines()
    if len(rader) < 4: return {}
    h = rader[0].split(";"); ix = {n: i for i, n in enumerate(h)}
    def kol(v, n): return tal(v[ix[n]]) if n in ix and ix[n] < len(v) else None
    ut = {}
    for rad in rader[3:]:
        v = rad.split(";")
        try: t = datetime.strptime(v[0] + " " + v[1], "%d.%m.%y %H:%M").replace(tzinfo=timezone.utc)
        except Exception: continue
        if t.minute: continue
        s = {}
        for n, k, f in [("dry_bulb_temperature_at_2_meter_above_ground", 1, 1), ("dew_point_temperature_at_2_meter_above_ground", 39, 1),
                        ("mean_wind_direction_during_last_10 min_at_10_meters_above_ground", 3, 1), ("mean_wind_speed_during last_10_min_at_10_meters_above_ground", 4, 1 / 3.6),
                        ("maximum_wind_speed_last_hour", 21, 1 / 3.6), ("horizontal_visibility", 12, 1000), ("cloud_cover_total", 16, 1),
                        ("height_of_base_of_lowest_cloud_above_station", 36, 1), ("pressure_reduced_to_mean_sea_level", 9, 1), ("precipitation_amount_last_hour", 7, 1)]:
            x = kol(v, n)
            if x is not None: s[k] = round(x * f, 2)
        if not s: continue
        o = {"id": "de" + wid, "n": info[0], "lat": info[1], "lon": info[2], "h": info[3], "k": "DWD", "v": s}
        w = kol(v, "present_weather")
        if w is not None and int(w) in DWD_WX: o["w"] = DWD_WX[int(w)]
        ut[int(t.timestamp() * 1000)] = o
    return ut


def lt_station(st):
    d = hamta(LHMT + "/" + st["code"] + "/observations/latest", 30)
    if not d: return {}
    try: j = json.loads(d)
    except Exception: return {}
    ut = {}
    for ob in j.get("observations", []):
        try: t = datetime.strptime(ob["observationTimeUtc"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        except Exception: continue
        s = {}
        for n, k in [("airTemperature", 1), ("windDirection", 3), ("windSpeed", 4), ("windGust", 21), ("cloudCover", 16), ("seaLevelPressure", 9), ("precipitation", 7)]:
            x = ob.get(n)
            if isinstance(x, (int, float)): s[k] = x
        T, RH = ob.get("airTemperature"), ob.get("relativeHumidity")
        if isinstance(T, (int, float)) and isinstance(RH, (int, float)) and RH > 0:   # daggpunkt ur T och RH (Magnus)
            import math
            a = math.log(RH / 100) + 17.62 * T / (243.12 + T); s[39] = round(243.12 * a / (17.62 - a), 1)
        if not s: continue
        o = {"id": "lt" + st["code"], "n": st["name"], "lat": st["coordinates"]["latitude"], "lon": st["coordinates"]["longitude"], "k": "LHMT", "v": s}
        if ob.get("conditionCode") in LT_WX: o["w"] = LT_WX[ob["conditionCode"]]
        ut[int(t.timestamp() * 1000)] = o
    return ut


def main():
    tab = json.load(open(os.path.join(MAPP, "synop_stationer.json"), encoding="utf-8"))
    lista = hamta(DWD, 30)
    ids = []
    if lista:
        import re
        ids = sorted(set(m for m in re.findall(r'href="(\d{5})-BEOB\.csv"', lista.decode("latin-1")) if m[:2] in ("10", "12", "26") and m in tab))
    print(f"DWD: {len(ids)} stationer med koordinater", flush=True)
    timmar = {}
    def lagg(res):
        for t, o in res.items(): timmar.setdefault(t, []).append(o)
    with ThreadPoolExecutor(16) as ex:
        for res in ex.map(lambda w: dwd_station(w, tab[w]), ids): lagg(res)
    lt = hamta(LHMT, 30); ltl = json.loads(lt) if lt else []
    print(f"LHMT: {len(ltl)} stationer", flush=True)
    with ThreadPoolExecutor(8) as ex:
        for res in ex.map(lt_station, ltl): lagg(res)
    gammal = int((NU - timedelta(hours=26)).timestamp() * 1000)
    befintliga = set()
    r = aws("ls", B + "obs/ext/")
    for rad in r.stdout.splitlines():
        p = rad.split()[-1] if rad.split() else ""
        if p.endswith(".json"): befintliga.add(p[:-5])
    sen = max(timmar) if timmar else 0
    with tempfile.TemporaryDirectory() as tmp:
        n = 0
        for t, st in sorted(timmar.items()):
            if t < gammal: continue
            nyck = datetime.fromtimestamp(t / 1000, timezone.utc).strftime("%Y%m%d%H")
            # de två senaste timmarna skrivs alltid om (fler stationer kan ha kommit), äldre bara om de saknas
            if nyck in befintliga and t < sen - 3600e3: continue
            f = os.path.join(tmp, nyck + ".json")
            with open(f, "w", encoding="utf-8") as fh: json.dump({"t": t, "skapad": int(time.time() * 1000), "kalla": "DWD Open Data (POI), LHMT api.meteo.lt", "st": st}, fh, ensure_ascii=False, separators=(",", ":"))
            r = aws("cp", f, B + "obs/ext/" + nyck + ".json", "--content-type", "application/json")
            if r.returncode: print("  R2-fel", nyck, r.stderr[:200], flush=True)
            else: n += 1; print(f"  {nyck}: {len(st)} stationer", flush=True)
        # stationslistan (för IMGW:s koordinater i mellanservern)
        r = aws("cp", os.path.join(MAPP, "synop_stationer.json"), B + "obs/synop_stationer.json", "--content-type", "application/json")
    print(f"Klart: {n} timmar skrivna.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
