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

if __name__ == "__main__":
    os.makedirs("ut", exist_ok=True)
    try: idx = json.load(open("ut/klimat_index.json"))
    except Exception: idx = {"stationer": []}
    lista = [s.strip().upper() for s in (sys.argv[1] if len(sys.argv) > 1 else "").split(",") if s.strip().isdigit() or re.fullmatch(r"[A-Za-z]{4}", s.strip())]
    if not lista: lista = [s["id"] for s in idx["stationer"]]; print("uppdaterar alla", len(lista))
    for st in lista[:40]:   # tak per korning
        print("=== station", st)
        try: r = metar_station(st) if st.isalpha() else station(st)
        except Exception as e: print("FEL", st, e); continue
        if r: idx["stationer"] = [s for s in idx["stationer"] if s["id"] != st] + [r]
    idx["stationer"].sort(key=lambda s: s.get("namn") or ""); idx["uppdaterad"] = time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime())
    os.makedirs("ut/klimat", exist_ok=True); json.dump(idx, open("ut/klimat/index.json", "w"), ensure_ascii=False)
    print("index:", len(idx["stationer"]), "stationer,", round(sum(s.get("MB", 0) for s in idx["stationer"]), 1), "MB")
