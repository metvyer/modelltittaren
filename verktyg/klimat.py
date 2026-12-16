# klimat.py - NYTT 30/11 (Jakob "Kör"): KLIMATARKIV av SMHI:s stationsobservationer.
#
# For varje station: hamtar det kontrollerade arkivet (corrected-archive, CSV, ofta 1940-talet -> ca 3 man sedan)
# och de senaste manaderna (latest-months, JSON) for alla parametrar stationen har, och skriver en fil per parameter:
#   ut/klimat/<station>/p<param>.bin.gz  = Int16 (little endian), ett varde per timme fran meta.t0, -32768 = saknas
#   ut/klimat/<station>/meta.json        = namn, lage, hojd, t0 (ms), antal timmar, parametrar {skala, forskj, fran, till}
# Varde = ra * skala + forskj (i SMHI:s enheter: grader C, m/s, m, %, hPa, mm, kod).
# Filerna laddas upp till R2 (klimat_till_r2.sh). Sidan (klimat.js) laser via mellanservern /r2/klimat/...
# Anvands: python3 verktyg/klimat.py 97530,85240     (tom lista = uppdatera alla i klimat/index.json, ut/klimat_index.json)
import sys, os, json, gzip, time, urllib.request, struct, array, calendar, csv, io, re
B = "https://opendata-download-metobs.smhi.se/api/version/1.0"
UA = {"User-Agent": "Modelltittaren-klimatarkiv (metvyer.github.io/modelltittaren)", "Accept-Encoding": "gzip"}
# param: (namn i CSV-rubriken, skala, forskjutning)
PAR = {1: ("Lufttemperatur", 0.1, 0), 39: ("Daggpunktstemperatur", 0.1, 0), 3: ("Vindriktning", 1, 0), 4: ("Vindhastighet", 0.1, 0),
       21: ("Byvind", 0.1, 0), 12: ("Sikt", 10, 0), 13: ("Rådande väder", 1, 0), 16: ("Total molnmängd", 1, 0),
       36: ("Lägsta molnbas", 1, 0), 28: ("Molnbas", 1, 0), 29: ("Molnmängd", 1, 0), 30: ("Molnbas", 1, 0), 31: ("Molnmängd", 1, 0),
       32: ("Molnbas", 1, 0), 33: ("Molnmängd", 1, 0), 9: ("Lufttryck", 0.1, 900), 7: ("Nederbördsmängd", 0.1, 0)}
SAKNAS = -32768

def hamta(u, forsok=3):
    for i in range(forsok):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=300); b = r.read()
            if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(3 * (i + 1))
        except Exception:
            time.sleep(3 * (i + 1))
    raise RuntimeError("kunde inte hamta " + u)

def tid_ms(datum, klock):
    y, m, d = int(datum[0:4]), int(datum[5:7]), int(datum[8:10]); hh = int(klock[0:2]); mi = int(klock[3:5])
    return (calendar.timegm((y, m, d, hh, mi, 0)) * 1000)

def las_csv(txt, p):
    # rubrikraden borjar med "Datum;" - kolumnen for parametern valjs efter namnet (vind-filerna har riktning OCH hastighet)
    rader = txt.splitlines(); kol = 2; ut = []; rub = None
    for i, r in enumerate(rader):
        if r.startswith("Datum;"):
            rub = r.split(";"); namn = PAR[p][0].lower()
            for j, c in enumerate(rub):
                if j >= 2 and namn.split()[0] in c.lower(): kol = j; break
            for r2 in rader[i + 1:]:
                f = r2.split(";")
                if len(f) <= kol or not f[0][:1].isdigit(): continue
                try: ut.append((tid_ms(f[0], f[1]), float(f[kol])))
                except ValueError: pass
            break
    return ut, rub

def station(st):
    meta = {"id": st, "par": {}, "byggd": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime())}
    serier = {}
    for p in PAR:
        info = hamta(B + "/parameter/%d/station/%s.json" % (p, st))
        if not info: continue
        info = json.loads(info); per = [x["key"] for x in info.get("period", [])]
        if not meta.get("namn"):
            t_ = info.get("title") or ""; t_ = t_.split(" - ", 1)[-1].split(":")[0].strip()   # "Lufttemperatur - Uppsala Flygplats: Välj ..." -> stationsnamnet
            meta.update(namn=t_ or info.get("name"), lat=info.get("latitude"), lon=info.get("longitude"), hojd=info.get("height"))
            if info.get("position"): pos = info["position"][-1]; meta.update(lat=pos.get("latitude", meta["lat"]), lon=pos.get("longitude", meta["lon"]), hojd=pos.get("height", meta["hojd"]))
        v = []
        if "corrected-archive" in per:
            b = hamta(B + "/parameter/%d/station/%s/period/corrected-archive/data.csv" % (p, st))
            if b:
                v, rub = las_csv(b.decode("utf-8", "replace"), p)
                print("  p%-3d arkiv %7d varden  rubrik: %s" % (p, len(v), ";".join((rub or [])[:6])))
        if "latest-months" in per:
            b = hamta(B + "/parameter/%d/station/%s/period/latest-months/data.json" % (p, st))
            if b:
                senast = v[-1][0] if v else 0; n0 = len(v)
                for x in json.loads(b).get("value") or []:
                    try:
                        if x["date"] > senast: v.append((x["date"], float(x["value"])))
                    except (ValueError, TypeError, KeyError): pass
                print("  p%-3d + senaste manader %d" % (p, len(v) - n0))
        if v: serier[p] = v
    if not serier: print("station", st, "- inga data"); return None
    t0 = min(s[0][0] for s in serier.values()); t0 = calendar.timegm((time.gmtime(t0 / 1000).tm_year, 1, 1, 0, 0, 0)) * 1000
    t1 = max(s[-1][0] for s in serier.values()); n = int((t1 - t0) // 3600000) + 1
    meta.update(t0=t0, n=n)
    os.makedirs("ut/klimat/%s" % st, exist_ok=True); tot = 0
    for p, v in serier.items():
        namn, sk, fs = PAR[p]; a = array.array("h", [SAKNAS]) * n
        for t, x in v:
            i = int((t - t0) // 3600000)
            if 0 <= i < n:
                r = round((x - fs) / sk)
                if -32767 <= r <= 32767: a[i] = r
        if sys.byteorder != "little": a.byteswap()
        data = gzip.compress(a.tobytes(), 9); tot += len(data)
        open("ut/klimat/%s/p%d.bin.gz" % (st, p), "wb").write(data)
        meta["par"][str(p)] = {"namn": namn, "skala": sk, "forskj": fs, "fran": v[0][0], "till": v[-1][0], "antal": len(v), "kB": round(len(data) / 1024)}
    json.dump(meta, open("ut/klimat/%s/meta.json" % st, "w"), ensure_ascii=False)
    print("station %s %s: %d timmar fran %s, %d parametrar, %.1f MB" % (st, meta.get("namn"), n, time.strftime("%Y-%m-%d", time.gmtime(t0 / 1000)), len(serier), tot / 1e6))
    return {"id": st, "kalla": "smhi", "namn": meta.get("namn"), "lat": meta.get("lat"), "lon": meta.get("lon"), "hojd": meta.get("hojd"), "fran": t0, "till": t1, "par": sorted(int(k) for k in meta["par"]), "byggd": meta["byggd"], "MB": round(tot / 1e6, 1)}

# ---------------- METAR ur Iowa Environmental Mesonet (IEM) - NYTT 30/11 ----------------
# IEM:s data ar public domain (fri att anvanda och dela, kallhanvisning uppskattas). asos.py har en IP-baserad
# begransning - vi hamtar 5 ar per anrop med paus emellan. Parsade falt: tmpf/dwpf (F), drct, sknt/gust (kt),
# vsby (miles), skyc1-4/skyl1-4 (ft), alti (inHg = QNH). Lagras som SMHI-parametrarna (samma koder) + 900 = molntak
# (lagsta BKN/OVC/VV), varje HALVTIMME (meta.steg = 30). Varde i SMHI-enheter (C, m/s, m, %, hPa).
IEM = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py"
MPAR = {1: ("Lufttemperatur", 0.1, 0), 39: ("Daggpunktstemperatur", 0.1, 0), 3: ("Vindriktning", 1, 0), 4: ("Vindhastighet", 0.1, 0),
        21: ("Byvind", 0.1, 0), 12: ("Sikt", 10, 0), 36: ("Lägsta molnbas", 1, 0), 900: ("Molntak BKN/OVC/VV", 1, 0),
        16: ("Total molnmängd", 1, 0), 9: ("QNH", 0.1, 900)}
OKTA = {"FEW": 2, "SCT": 4, "BKN": 6, "OVC": 8, "VV": 8}
def fl(x):
    try: return float(x)
    except (TypeError, ValueError): return None
def metar_station(icao):
    ar1 = time.gmtime().tm_year; rader = []
    for y0 in range(1970, ar1 + 1, 5):
        u = IEM + "?station=%s&data=all&sts=%d-01-01T00:00Z&ets=%d-01-01T00:00Z&tz=Etc/UTC&format=onlycomma&missing=M&trace=T&latlon=yes&elev=yes&report_type=3&report_type=4" % (icao, y0, min(y0 + 5, ar1 + 1))
        b = None
        for f in range(4):
            try: b = hamta(u); break
            except Exception as e: print("  IEM forsok", f + 1, e); time.sleep(20 * (f + 1))
        if b:
            r = list(csv.DictReader(io.StringIO(b.decode("utf-8", "replace")))); rader += r
            print("  %d-%d: %d rapporter" % (y0, min(y0 + 4, ar1), len(r)))
        time.sleep(3)
    if not rader: print("station", icao, "- inga METAR hos IEM"); return None
    meta = {"id": icao, "kalla": "metar", "steg": 30, "par": {}, "byggd": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime()),
            "namn": icao, "lat": fl(rader[-1].get("lat")), "lon": fl(rader[-1].get("lon")), "hojd": fl(rader[-1].get("elevation"))}
    v = {p: [] for p in MPAR}
    for r in rader:
        try: t = calendar.timegm(time.strptime(r["valid"][:16], "%Y-%m-%d %H:%M")) * 1000
        except Exception: continue
        T, Td = fl(r.get("tmpf")), fl(r.get("dwpf"))
        if T is not None: v[1].append((t, (T - 32) * 5 / 9))
        if Td is not None: v[39].append((t, (Td - 32) * 5 / 9))
        d, ff, g = fl(r.get("drct")), fl(r.get("sknt")), fl(r.get("gust"))
        if d is not None and ff: v[3].append((t, d))
        if ff is not None: v[4].append((t, ff / 1.943844))
        if g is not None: v[21].append((t, g / 1.943844))
        vs = fl(r.get("vsby"))
        if vs is not None: v[12].append((t, min(10000.0, vs * 1609.344) if vs < 6.2 else 10000.0))
        lag = []
        for k in range(1, 5):
            c = (r.get("skyc%d" % k) or "").strip(); h = fl(r.get("skyl%d" % k))
            if c in OKTA and h is not None: lag.append((c, h / 3.28084))
            elif c in ("CLR", "SKC", "NSC", "NCD"): lag.append((c, None))
        if lag:
            ok = [x for x in lag if x[1] is not None]
            if ok: v[36].append((t, min(x[1] for x in ok)))
            tak = [x[1] for x in ok if x[0] in ("BKN", "OVC", "VV")]
            v[900].append((t, min(tak) if tak else 9999.0))   # 9999 m = inget tak
            v[16].append((t, max([OKTA.get(x[0], 0) for x in lag]) * 12.5))
        a = fl(r.get("alti"))
        if a is not None: v[9].append((t, a * 33.8639))
    t0 = min(x[0][0] for x in v.values() if x); t0 = calendar.timegm((time.gmtime(t0 / 1000).tm_year, 1, 1, 0, 0, 0)) * 1000
    t1 = max(x[-1][0] for x in v.values() if x); steg = 1800000; n = int((t1 - t0) // steg) + 1
    meta.update(t0=t0, n=n); os.makedirs("ut/klimat/%s" % icao, exist_ok=True); tot = 0
    for p, x in v.items():
        if not x: continue
        namn, sk, fs = MPAR[p]; a = array.array("h", [SAKNAS]) * n
        for t, val in x:
            i = int((t - t0) // steg)
            if 0 <= i < n:
                q = round((val - fs) / sk)
                if -32767 <= q <= 32767: a[i] = q
        if sys.byteorder != "little": a.byteswap()
        data = gzip.compress(a.tobytes(), 9); tot += len(data)
        open("ut/klimat/%s/p%d.bin.gz" % (icao, p), "wb").write(data)
        meta["par"][str(p)] = {"namn": namn, "skala": sk, "forskj": fs, "fran": x[0][0], "till": x[-1][0], "antal": len(x), "kB": round(len(data) / 1024)}
    json.dump(meta, open("ut/klimat/%s/meta.json" % icao, "w"), ensure_ascii=False)
    print("METAR %s: %d rapporter, halvtimmar fran %s, %.1f MB" % (icao, len(rader), time.strftime("%Y-%m-%d", time.gmtime(t0 / 1000)), tot / 1e6))
    return {"id": icao, "kalla": "metar", "namn": icao, "lat": meta["lat"], "lon": meta["lon"], "hojd": meta["hojd"], "fran": t0, "till": t1, "par": sorted(int(k) for k in meta["par"]), "byggd": meta["byggd"], "MB": round(tot / 1e6, 1)}

# ---------------- UTLAND - NYTT 13/12 (Jakob "kör 1 och 2") ----------------
# Tre källor för stationer utanför Sverige, alla skrivna i SAMMA arkivformat och med SMHI:s parameternummer och enheter
# (så att klimat.js läser dem som vilken station som helst). Stationslistan: klimat_utland.json (verktyg/klimat_utland.py).
#   GHCNh (NOAA, id = GHCN-id 11 tecken): SYNOP + METAR, en parquet-fil per år. Ger molnbas, molntak, sikt, väder,
#          temperatur, vind, tryck. Byvind bara när METAR anger by (skev för byvindsstatistik!).
#   FMI   (id = F + fmisid): timvärden från ca 2003 - byvind (timmens högsta), nederbörd, vind, temperatur, fukt, tryck.
#   DMI   (id = D + stationsnummer): climateData timvärden - byvind (3 s), nederbörd, vind, temperatur, fukt, tryck.
# Alla lagras per HEL TIMME (meta.steg saknas = 60 min). GHCNh: värdet närmast hel timme (högst 30 min ifrån);
# byvind = högsta under halvtimmen före/efter.
UPAR = {1: ("Lufttemperatur", 0.1, 0), 39: ("Daggpunktstemperatur", 0.1, 0), 3: ("Vindriktning", 1, 0), 4: ("Vindhastighet", 0.1, 0),
        21: ("Byvind", 0.1, 0), 12: ("Sikt", 10, 0), 13: ("Rådande väder", 1, 0), 16: ("Total molnmängd", 1, 0),
        36: ("Lägsta molnbas", 1, 0), 900: ("Molntak BKN/OVC/VV", 1, 0), 9: ("Lufttryck", 0.1, 900), 7: ("Nederbördsmängd", 0.1, 0)}
GH_S3 = "https://noaa-ghcnh-pds.s3.amazonaws.com/hourly/access/by-year/%d/parquet/GHCNh_%s_%d.parquet"
GH_KOL = ["DATE", "temperature", "dew_point_temperature", "wind_direction", "wind_speed", "wind_gust", "visibility", "sea_level_pressure", "altimeter",
          "precipitation", "pres_wx_MW1"] + ["sky_cover_layer_%d" % k for k in range(1, 5)] + ["sky_cover_layer_baseht_%d" % k for k in range(1, 5)]
GH_OKTA = {"CLR": 0, "SKC": 0, "NSC": 0, "NCD": 0, "FEW": 2, "SCT": 4, "BKN": 6, "OVC": 8, "VV": 8}
FMI_Q = ("https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::observations::weather::hourly::multipointcoverage"
         "&parameters=TA_PT1H_AVG,RH_PT1H_AVG,WD_PT1H_AVG,WS_PT1H_AVG,WG_PT1H_MAX,PRA_PT1H_ACC,PA_PT1H_AVG&fmisid=%s&starttime=%s&endtime=%s")
DMI_Q = "https://opendataapi.dmi.dk/v2/climateData/collections/stationValue/items?stationId=%s&timeResolution=hour&parameterId=%s&datetime=%d-01-01T00:00:00Z/%d-01-01T00:00:00Z&limit=10000"
DMI_PAR = {"mean_temp": 1, "mean_relative_hum": -1, "mean_wind_dir": 3, "mean_wind_speed": 4, "max_wind_speed_3sec": 21, "acc_precip": 7, "mean_pressure": 9}
TIM = 3600000

def utland_katalog(st):
    try: return next((x for x in json.load(open("klimat_utland.json"))["stationer"] if x["id"] == st), None)
    except Exception: return None

def daggpunkt(T, rh):
    import math
    if T is None or rh is None or not (0 < rh <= 100): return None
    a, b = (17.62, 243.12) if T >= 0 else (22.46, 272.62); g = math.log(rh / 100.0) + a * T / (b + T); return b * g / (a - g)

def skriv_utland(st, kalla, serier, kat):
    """serier = {parameter: {timme (heltal sedan 1970): värde}} -> arkivfiler + posten till index."""
    if serier.get(21) and serier.get(4):   # byvind lagre an medelvinden samma timme = fel i kallan (DMI Kastrup: 153 timmar, ofta 0,0) -> saknas
        fel = [h for h, v in serier[21].items() if h in serier[4] and v < serier[4][h] - 0.5]
        for h in fel: del serier[21][h]
        if fel: print("  byvind under medelvind struken:", len(fel), "timmar")
    serier = {p: v for p, v in serier.items() if v}
    if not serier: print("station", st, "- inga data"); return None
    h0 = min(min(v) for v in serier.values()); h1 = max(max(v) for v in serier.values())
    t0 = calendar.timegm((time.gmtime(h0 * 3600).tm_year, 1, 1, 0, 0, 0)) * 1000; i0 = t0 // TIM; n = int(h1 - i0) + 1
    meta = {"id": st, "kalla": kalla, "par": {}, "byggd": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime()), "t0": t0, "n": n,
            "namn": (kat or {}).get("namn") or st, "lat": (kat or {}).get("lat"), "lon": (kat or {}).get("lon"), "land": (kat or {}).get("land")}
    os.makedirs("ut/klimat/%s" % st, exist_ok=True); tot = 0
    for p, v in serier.items():
        namn, sk, fs = UPAR[p]; a = array.array("h", [SAKNAS]) * n
        for h, x in v.items():
            i = int(h - i0)
            if 0 <= i < n:
                r = round((x - fs) / sk)
                if -32767 <= r <= 32767: a[i] = r
        if sys.byteorder != "little": a.byteswap()
        data = gzip.compress(a.tobytes(), 9); tot += len(data)
        open("ut/klimat/%s/p%d.bin.gz" % (st, p), "wb").write(data)
        meta["par"][str(p)] = {"namn": namn, "skala": sk, "forskj": fs, "fran": min(v) * TIM, "till": max(v) * TIM, "antal": len(v), "kB": round(len(data) / 1024)}
    json.dump(meta, open("ut/klimat/%s/meta.json" % st, "w"), ensure_ascii=False)
    print("%s %s %s: %d timmar från %s, %d parametrar, %.1f MB" % (kalla, st, meta["namn"], n, time.strftime("%Y-%m-%d", time.gmtime(t0 / 1000)), len(serier), tot / 1e6))
    return {"id": st, "kalla": kalla, "namn": meta["namn"], "lat": meta["lat"], "lon": meta["lon"], "land": meta["land"], "fran": t0, "till": h1 * TIM,
            "par": sorted(int(k) for k in meta["par"]), "byggd": meta["byggd"], "MB": round(tot / 1e6, 1)}

def ghcnh_station(gid):
    import pyarrow.parquet as pq
    ar1 = time.gmtime().tm_year; S = {p: {} for p in UPAR}; D = {p: {} for p in UPAR}; nrad = 0; tomma = 0; borjat = False
    def satt(p, h, dist, x):
        if x is None: return
        if p == 21: S[p][h] = max(x, S[p].get(h, x)); return           # byvind: högsta kring timmen
        if dist < D[p].get(h, 1e9): D[p][h] = dist; S[p][h] = x
    for ar in range(1930, ar1 + 1):
        b = hamta(GH_S3 % (ar, gid, ar))
        if b is None:
            if borjat: tomma += 1
            continue
        borjat = True
        try:
            f = pq.ParquetFile(io.BytesIO(b)); kol = [k for k in GH_KOL if k in f.schema.names]; T = f.read(columns=kol).to_pydict()
        except Exception as e: print("  %d: kunde inte läsas (%s)" % (ar, e)); continue
        N = len(T["DATE"]); nrad += N; g = lambda k, i: fl(T[k][i]) if k in T else None
        for i in range(N):
            try: t = calendar.timegm(time.strptime(T["DATE"][i][:16], "%Y-%m-%dT%H:%M"))
            except Exception: continue
            h = (t + 1800) // 3600; dist = abs(t - h * 3600)
            satt(1, h, dist, g("temperature", i)); satt(39, h, dist, g("dew_point_temperature", i))
            ff = g("wind_speed", i); dd = g("wind_direction", i); satt(4, h, dist, ff)
            if dd is not None and ff and 0 < dd <= 360: satt(3, h, dist, dd)
            satt(21, h, dist, g("wind_gust", i))
            vs = g("visibility", i)
            if vs is not None and 0 <= vs < 1000: satt(12, h, dist, min(75000.0, vs * 1000.0))
            tr = g("sea_level_pressure", i)
            if tr is None: tr = g("altimeter", i)
            if tr is not None and 900 < tr < 1090: satt(9, h, dist, tr)
            nb = g("precipitation", i)
            if nb is not None and 0 <= nb < 500: satt(7, h, dist, nb)
            mw = T["pres_wx_MW1"][i] if "pres_wx_MW1" in T else None
            if mw and ":" in str(mw):
                try: satt(13, h, dist, float(str(mw).rsplit(":", 1)[1]))
                except ValueError: pass
            lag = []
            for k in range(1, 5):
                c = T.get("sky_cover_layer_%d" % k, [None] * N)[i]
                if not c: continue
                kod, _, okt = str(c).partition(":"); kod = kod.strip().upper(); bas = g("sky_cover_layer_baseht_%d" % k, i)
                try: o = float(okt)
                except ValueError: o = None
                if o is None or not (0 <= o <= 8): o = GH_OKTA.get(kod)
                if o is None: continue
                lag.append((kod, o, bas))
            if lag:
                ok = [x for x in lag if x[2] is not None and x[1] > 0 and 0 <= x[2] < 20000]
                if ok: satt(36, h, dist, min(x[2] for x in ok))
                tak = [x[2] for x in ok if x[1] >= 5 or x[0] in ("BKN", "OVC", "VV")]
                satt(900, h, dist, min(tak) if tak else 9999.0)
                satt(16, h, dist, max(x[1] for x in lag) * 12.5)
        print("  %d: %d rader" % (ar, N))
    if not nrad: print("station", gid, "- inga filer hos GHCNh"); return None
    return skriv_utland(gid, "ghcnh", S, utland_katalog(gid))

def fmi_station(st):
    sid = st[1:]; ar1 = time.gmtime(); S = {p: {} for p in (1, 39, 3, 4, 21, 7, 9)}; n = 0; tomma = 0
    for ar in range(2003, ar1.tm_year + 1):
        for man in range(1, 13):
            if (ar, man) > (ar1.tm_year, ar1.tm_mon): break
            a = "%d-%02d-01T00:00:00Z" % (ar, man); b = "%d-%02d-01T00:00:00Z" % ((ar, man + 1) if man < 12 else (ar + 1, 1))
            x = None
            for f in range(3):
                try: x = hamta(FMI_Q % (sid, a, b)); break
                except Exception as e: print("  FMI försök", f + 1, e); time.sleep(10 * (f + 1))
            if not x: tomma += 1; continue
            x = x.decode("utf-8", "replace"); P = re.search(r"<gmlcov:positions>(.*?)</gmlcov:positions>", x, re.S); V = re.search(r"<gml:doubleOrNilReasonTupleList>(.*?)</gml:doubleOrNilReasonTupleList>", x, re.S)
            if not P or not V: continue
            for pr, vr in zip(P.group(1).strip().split("\n"), V.group(1).strip().split("\n")):
                pp = pr.split(); vv = vr.split()
                if len(pp) < 3 or len(vv) < 7: continue
                h = int(pp[2]) // 3600; T, rh, dd, ff, by, nb, tr = [None if q == "NaN" else fl(q) for q in vv[:7]]
                if T is not None: S[1][h] = T; n += 1
                td = daggpunkt(T, rh)
                if td is not None: S[39][h] = td
                if dd is not None and ff: S[3][h] = dd
                if ff is not None: S[4][h] = ff
                if by is not None: S[21][h] = by
                if nb is not None and nb >= 0: S[7][h] = nb
                if tr is not None and 900 < tr < 1090: S[9][h] = tr
            time.sleep(0.25)
        print("  %d: %d timmar hittills" % (ar, n))
    return skriv_utland(st, "fmi", S, utland_katalog(st))

def dmi_station(st):
    sid = st[1:]; ar1 = time.gmtime().tm_year; S = {p: {} for p in (1, 39, 3, 4, 21, 7, 9)}; RH = {}; har = False
    for ar in range(ar1, 1989, -1):                      # bakåt tills två år i rad är tomma
        n_ar = 0
        for par, p in DMI_PAR.items():
            b = None
            for f in range(3):
                try: b = hamta(DMI_Q % (sid, par, ar, ar + 1)); break
                except Exception as e: print("  DMI försök", f + 1, e); time.sleep(10 * (f + 1))
            if not b: continue
            for ft in json.loads(b).get("features") or []:
                q = ft.get("properties") or {}; x = fl(q.get("value"))
                if x is None or q.get("validity") is False: continue
                try: h = calendar.timegm(time.strptime(q["to"][:13], "%Y-%m-%dT%H")) // 3600      # timmen SLUTAR vid "to" - som SMHI:s timvärden
                except Exception: continue
                n_ar += 1
                if p == -1: RH[h] = x
                elif p == 9:
                    if 900 < x < 1090: S[9][h] = x
                elif p == 7:
                    if x >= 0: S[7][h] = x
                else: S[p][h] = x
            time.sleep(0.3)
        print("  %d: %d värden" % (ar, n_ar))
        if n_ar: har = True; tomt = 0
        else:
            tomt = (tomt + 1) if har else 0
            if har and tomt >= 2: break
            if not har and ar < ar1 - 3: break
    for h, rh in RH.items():
        td = daggpunkt(S[1].get(h), rh)
        if td is not None: S[39][h] = td
    for h in list(S[3]):
        if not S[4].get(h): del S[3][h]
    return skriv_utland(st, "dmi", S, utland_katalog(st))

# FROST (MET Norway, id = N + stationsnummer utan "SN"): 16/12 (Jakob "kör"). Timvärden (hel timme, PT1H) från stationens
# start: temperatur, daggpunkt, vind, byvind (timmens högsta), nederbörd (timsumma), tryck (havsnivå), och på flygplatser
# sikt (MOR) och lägsta molnbas. Klient-id i miljövariabeln FROST_ID (GitHub-secret) - skrivs aldrig ut. Licens NLOD/CC BY 4.0.
FROST_EL = {"air_temperature": 1, "dew_point_temperature": 39, "wind_from_direction": 3, "wind_speed": 4, "max(wind_speed_of_gust PT1H)": 21,
            "sum(precipitation_amount PT1H)": 7, "air_pressure_at_sea_level": 9, "visibility_in_air_mor": 12, "min(cloud_base_height PT1H)": 36}
def frost_get(u):
    import base64
    fid = os.environ.get("FROST_ID", "").strip()
    if not fid: raise RuntimeError("FROST_ID saknas")
    h = {"Authorization": "Basic " + base64.b64encode((fid + ":").encode()).decode(), "User-Agent": UA["User-Agent"], "Accept-Encoding": "gzip"}
    for i in range(4):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=300); b = r.read()
            if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
            return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (404, 412): return None          # 412 = inga data för perioden
            if e.code == 429 or e.code >= 500: time.sleep(15 * (i + 1)); continue
            try: msg = e.read()[:300].decode("utf-8", "replace")
            except Exception: msg = ""
            raise RuntimeError("Frost HTTP %d: %s" % (e.code, msg))
        except Exception as e:
            print("  Frost försök", i + 1, type(e).__name__); time.sleep(10 * (i + 1))
    return None

def frost_station(st):
    import urllib.parse
    sn = "SN" + st[1:]; S = {p: {} for p in set(FROST_EL.values())}; ar1 = time.gmtime().tm_year
    ts = frost_get("https://frost.met.no/observations/availableTimeSeries/v0.jsonld?sources=%s&timeresolutions=PT1H&elements=%s" % (sn, urllib.parse.quote(",".join(FROST_EL))))
    fran = {}
    for x in (ts or {}).get("data") or []:
        e = x.get("elementId"); y = int((x.get("validFrom") or "2100")[:4])
        if e in FROST_EL: fran[e] = min(fran.get(e, 9999), y)
    el = sorted(fran); y0 = max(1950, min(fran.values())) if fran else 9999
    print("  Frost %s: %s, från %s" % (sn, ", ".join(el) or "inga timserier", y0))
    for ar in range(y0, ar1 + 1):
        n = 0
        for halv in ((1, 7), (7, 13)):
            a = "%d-%02d-01" % (ar, halv[0]); b = "%d-%02d-01" % ((ar, halv[1]) if halv[1] < 13 else (ar + 1, 1))
            e_ = [e for e in el if fran[e] <= ar]
            if not e_: continue
            u = "https://frost.met.no/observations/v0.jsonld?sources=%s&referencetime=%s/%s&timeresolutions=PT1H&timeoffsets=PT0H&elements=%s&fields=referenceTime,elementId,value,timeSeriesId,qualityCode" % (
                sn, a, b, urllib.parse.quote(",".join(e_)))
            j = frost_get(u)
            for x in (j or {}).get("data") or []:
                rt = x.get("referenceTime") or ""
                if rt[14:16] != "00": continue
                try: h = calendar.timegm(time.strptime(rt[:13], "%Y-%m-%dT%H")) // 3600
                except Exception: continue
                for o in x.get("observations") or []:
                    p = FROST_EL.get(o.get("elementId")); v = o.get("value")
                    if p is None or v is None or (o.get("qualityCode") or 0) >= 5: continue   # 5+ = ikke kontrollert/forkastet enligt MET
                    if h in S[p] and (o.get("timeSeriesId") or 0) != 0: continue          # tidsserie 0 först
                    if p == 9 and not (900 < v < 1090): continue
                    if p == 7 and v < 0: continue
                    S[p][h] = float(v); n += 1
            time.sleep(0.2)
        print("  %d: %d värden" % (ar, n))
    for p in (900, 16, 13): S.setdefault(p, {})
    frost_metar(sn, S); frost_synop(sn, S)
    for h in list(S[3]):
        if not S[4].get(h): del S[3][h]
    return skriv_utland(st, "frost", S, utland_katalog(st))

# 16/12 (Jakob "kör 1 och 2"): METAR-serien (PT30M, flygplatser från ca 1995) och synop var 6:e timme (PT6H, 1957-2023).
# METAR: observationen närmast hel timme (högst 30 min ifrån, som GHCNh). Ger molntak (900), lägsta molnbas (36), molnmängd
# (16, i %), sikt (12) - de går före automatens sikt/molnbas - och fyller temperatur, vind och by där automaten saknas (före 2013).
# Synop fyller bara timmar som fortfarande saknas: 00/06/12/18Z, och väder (13, ww-kod).
FROST_METAR = ["air_temperature", "dew_point_temperature", "wind_from_direction", "wind_speed", "max(wind_speed_of_gust PT10M)", "ceiling_and_visibility_ok",
               "visibility_in_air_predominant", "visibility_in_air_vertical_direction"] + ["cloud_area_fraction%d" % k for k in range(1, 5)] + ["cloud_base_height%d" % k for k in range(1, 5)]
FROST_SYNOP = {"air_temperature": 1, "dew_point_temperature": 39, "wind_from_direction": 3, "wind_speed": 4, "wind_speed_of_gust": 21, "air_pressure_at_sea_level": 9,
               "visibility_in_air_poorest_direction": 12, "cloud_area_fraction": 16, "cloud_base_height": 36, "weather_type": 13}
def frost_serier(sn, tr):
    import urllib.parse
    t = (frost_get("https://frost.met.no/observations/availableTimeSeries/v0.jsonld?sources=%s&timeresolutions=%s" % (sn, tr)) or {}).get("data") or []
    e = {}
    for x in t:
        a = (x.get("validFrom") or "9999")[:4]; b = (x.get("validTo") or "9999")[:4]; k = x.get("elementId")
        e[k] = (min(e.get(k, ("9999", ""))[0], a), max(e.get(k, ("", "0000"))[1], b))
    return e

def frost_metar(sn, S):
    import urllib.parse
    e = frost_serier(sn, "PT30M"); el = [x for x in FROST_METAR if x in e]
    if not any(x.startswith("cloud_") or x.startswith("visibility") for x in el): return
    y0 = max(1990, int(min(e[x][0] for x in el))); y1 = min(time.gmtime().tm_year, int(max(e[x][1] for x in el)))
    print("  Frost METAR %s: %d-%d, %d element" % (sn, y0, y1, len(el))); bas = {p: set(S[p]) for p in (1, 39, 3, 4, 21)}
    for ar in range(y0, y1 + 1):
        n = 0; obs = {}      # timme -> (avstånd s, {element: värde})
        for man in range(1, 13):
            if (ar, man) > (time.gmtime().tm_year, time.gmtime().tm_mon): break
            a = "%d-%02d-01" % (ar, man); b = "%d-%02d-01" % ((ar, man + 1) if man < 12 else (ar + 1, 1))
            j = frost_get("https://frost.met.no/observations/v0.jsonld?sources=%s&referencetime=%s/%s&timeresolutions=PT30M&elements=%s&fields=referenceTime,elementId,value" % (
                sn, a, b, urllib.parse.quote(",".join(el))))
            for x in (j or {}).get("data") or []:
                try: t = calendar.timegm(time.strptime(x["referenceTime"][:16], "%Y-%m-%dT%H:%M"))
                except Exception: continue
                h = (t + 1800) // 3600; d = abs(t - h * 3600)
                if d > 1800 or (h in obs and obs[h][0] < d): continue
                if h not in obs or obs[h][0] > d: obs[h] = (d, {})
                for o in x.get("observations") or []:
                    if o.get("value") is not None: obs[h][1][o["elementId"]] = o["value"]
            time.sleep(0.15)
        for h, (d, v) in obs.items():
            f = lambda k: fl(v.get(k)) if v.get(k) is not None else None
            for k, p in (("air_temperature", 1), ("dew_point_temperature", 39), ("wind_speed", 4), ("max(wind_speed_of_gust PT10M)", 21)):
                x = f(k)
                if x is not None and h not in bas[p]: S[p][h] = x
            dd = f("wind_from_direction")
            if dd is not None and 0 < dd <= 360 and h not in bas[3]: S[3][h] = dd
            cavok = f("ceiling_and_visibility_ok") == 1; vs = f("visibility_in_air_predominant")
            if vs is not None and 0 <= vs <= 75000: S[12][h] = vs
            elif cavok: S[12][h] = 10000.0
            lag = []
            for k in range(1, 5):
                o = f("cloud_area_fraction%d" % k); z = f("cloud_base_height%d" % k)
                if o is not None and z is not None and 0 < o <= 9 and 0 <= z < 20000: lag.append((min(o, 8), z))
            vv = f("visibility_in_air_vertical_direction")
            if vv is not None and 0 <= vv < 3000: lag.append((8, vv))
            if lag or cavok or vs is not None:
                if lag: S[36][h] = min(z for o, z in lag)
                tak = [z for o, z in lag if o >= 5]; S[900][h] = min(tak) if tak else 9999.0
                S[16][h] = max([o for o, z in lag] or [0]) * 12.5; n += 1
        print("  METAR %d: %d timmar" % (ar, n))

def frost_synop(sn, S):
    import urllib.parse
    e = frost_serier(sn, "PT6H"); el = [x for x in FROST_SYNOP if x in e]
    if not el: return
    y0 = max(1950, int(min(e[x][0] for x in el))); y1 = min(time.gmtime().tm_year, int(max(e[x][1] for x in el)))
    print("  Frost synop %s: %d-%d, %d element" % (sn, y0, y1, len(el)))
    for ar in range(y0, y1 + 1):
        j = frost_get("https://frost.met.no/observations/v0.jsonld?sources=%s&referencetime=%d-01-01/%d-01-01&timeresolutions=PT6H&elements=%s&fields=referenceTime,elementId,value" % (
            sn, ar, ar + 1, urllib.parse.quote(",".join(el)))); n = 0
        for x in (j or {}).get("data") or []:
            rt = x.get("referenceTime") or ""
            if rt[14:16] != "00": continue
            try: h = calendar.timegm(time.strptime(rt[:13], "%Y-%m-%dT%H")) // 3600
            except Exception: continue
            for o in x.get("observations") or []:
                p = FROST_SYNOP.get(o.get("elementId")); v = fl(o.get("value"))
                if p is None or v is None or h in S[p]: continue
                if p == 9 and not (900 < v < 1090): continue
                if p == 16:
                    if not (0 <= v <= 9): continue
                    v = min(v, 8) * 12.5
                if p == 13 and not (0 <= v <= 99): continue
                if p in (12, 36) and v < 0: continue
                S[p][h] = v; n += 1
        print("  synop %d: %d värden" % (ar, n)); time.sleep(0.2)

RE_GHCN = re.compile(r"[A-Z]{2}[A-Z0-9]{9}"); RE_FMI = re.compile(r"F\d{5,7}"); RE_DMI = re.compile(r"D\d{5}"); RE_FROST = re.compile(r"N\d{2,6}")
def bygg(st):
    if RE_GHCN.fullmatch(st): return ghcnh_station(st)
    if RE_FMI.fullmatch(st): return fmi_station(st)
    if RE_DMI.fullmatch(st): return dmi_station(st)
    if RE_FROST.fullmatch(st): return frost_station(st)
    return metar_station(st) if st.isalpha() else station(st)

if __name__ == "__main__":
    os.makedirs("ut", exist_ok=True)
    try: idx = json.load(open("ut/klimat_index.json"))
    except Exception: idx = {"stationer": []}
    lista = [s.strip().upper() for s in (sys.argv[1] if len(sys.argv) > 1 else "").split(",") if s.strip().isdigit() or re.fullmatch(r"[A-Za-z]{4}", s.strip())
             or RE_GHCN.fullmatch(s.strip().upper()) or RE_FMI.fullmatch(s.strip().upper()) or RE_DMI.fullmatch(s.strip().upper()) or RE_FROST.fullmatch(s.strip().upper())]
    alla = not lista; start = time.time()
    if alla:   # manadskorningen: SMHI och METAR forst, sedan utland med den aldst byggda forst (de tar 2-8 min styck och ryms kanske inte alla)
        utl = lambda x: x.get("kalla") in ("ghcnh", "fmi", "dmi", "frost")
        lista = [x["id"] for x in idx["stationer"] if not utl(x)] + [x["id"] for x in sorted((x for x in idx["stationer"] if utl(x)), key=lambda x: x.get("byggd") or "")]
        print("uppdaterar alla", len(lista))
    for st in (lista if alla else lista[:40]):   # tak per bestallning; manadskorningen styrs av tiden
        if alla and time.time() - start > 70 * 60: print("tidsgrans 70 min - resten vantar till nasta korning"); break
        print("=== station", st)
        try: r = bygg(st)
        except Exception as e: print("FEL", st, e); continue
        if r: idx["stationer"] = [s for s in idx["stationer"] if s["id"] != st] + [r]
    idx["stationer"].sort(key=lambda s: s.get("namn") or ""); idx["uppdaterad"] = time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime())
    os.makedirs("ut/klimat", exist_ok=True); json.dump(idx, open("ut/klimat/index.json", "w"), ensure_ascii=False)
    print("index:", len(idx["stationer"]), "stationer,", round(sum(s.get("MB", 0) for s in idx["stationer"]), 1), "MB")
