# taf_underlag.py - NYTT 30/11 (Jakob "Kör TAF-förslag"): underlag för de automatiskt genererade TAF-förslagen.
# Körs av GitHub (taf.yml, delen "underlag") ca 04:00Z. Skriver ut/taf/<datum>/:
#   underlag.json  - per flygplats: MEPS-ensemblen timme för timme 06-15Z (punkt + grannrutor ±10 km),
#                    METAR senaste 12 h (flygplatsen + grannar), SMHI-observationer inom 60 km, VViS inom 40 km
#   radar.png, satellit.png, obs.png - skärmbilder från sidan (Sverige)
# Gällande/officiell TAF hämtas INTE här (förslagen ska vara egna bedömningar).
# Hänsyn till met.no: EN förfrågan per variabel och område (två områden: södra/mellersta och norra Sverige, var 5:e km),
# inte en per flygplats - kostnaden hos thredds är uppackningen av fälten, inte antalet punkter.
import sys, os, re, json, math, time, urllib.request
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.dirname(__file__))
import forhamta as F

AWC = "https://aviationweather.gov/api/data/"
SMHI = "https://opendata-download-metobs.smhi.se/api/version/1.0"
W = "https://modelltittaren.metvyer.workers.dev"
FLYG = {k: (n, la, lo) for (n, k, la, lo) in F.PUNKTER}
GRANNAR = "ESOW,ESKN,ESSB,ESKM,ESGJ,ESGT,ESMK,ESMX,ESMQ,ESNU,ESNQ,ESNS,ESNO,ESOK,ESKS,ESOE,ESSL,ESGP,ESTA,ESNL,ESNX,ESUP,EKCH,EKRN,ENGM,EFOU,EFKE"
VARS = ["cloud_base_altitude", "visibility_in_air", "wind_speed_of_gust", "x_wind_10m", "y_wind_10m", "precipitation_amount_acc",
        "snowfall_amount_acc", "air_temperature_2m", "relative_humidity_2m", "fog_area_fraction", "low_type_cloud_area_fraction",
        "cloud_area_fraction", "air_pressure_at_sea_level"]
R = 2   # grannar ±R rutor med steg 2 (= ±10 km)
# 14/12 (Jakob "Kör 2"): LÖPANDE TAF FÖR ESDF. "python3 verktyg/taf_underlag.py esdf" gör underlaget för EN flygplats, de
# kommande 12 timmarna, och skriver ut/taf/esdf/ (skrivs över varje gång). Startas av mellanservern :25 och :55 (strax
# efter METAR :20/:50), läses av de schemalagda uppdragen :03 och :33 (ny TAF var tredje timme + AMD-koll varje halvtimme).
ESDF = len(sys.argv) > 1 and sys.argv[1] == "esdf"
if ESDF:
    FLYG = {"ESDF": FLYG["ESDF"]}
# 15/12 (Jakob): BESTÄLLD TAF. "python3 verktyg/taf_underlag.py best ESCF" = samma underlag som ESDF-läget (nu + 12 h)
# för en av standardflygplatserna, till ut/taf/best/<ICAO>/ (grenen taf-data best/<ICAO>/). Startas av det schemalagda
# uppdraget som skriver beställda TAF:ar (04:45, 07:45, 10:45Z).
BEST = len(sys.argv) > 2 and sys.argv[1] == "best"
if BEST:
    BIC = sys.argv[2].upper()
    if BIC not in FLYG: print("okänd flygplats", BIC, "- bara", ",".join(FLYG)); sys.exit(1)
    FLYG = {BIC: FLYG[BIC]}
    GRANNAR = "ESMK,ESMQ,ESMX,ESMS,ESMV,ESGJ,ESSV,ESCF,EKRN,EKCH,EPKO,EPSC"

def get(url, t=90, bin_=False):
    req = urllib.request.Request(url, headers={"User-Agent": F.UA})
    with urllib.request.urlopen(req, timeout=t) as r: b = r.read()
    return b if bin_ else b.decode("utf-8", "replace")
def km(a, b, c, d): return 6371 * math.acos(min(1, math.sin(math.radians(a)) * math.sin(math.radians(c)) + math.cos(math.radians(a)) * math.cos(math.radians(c)) * math.cos(math.radians(d - b))))
def pct(a, p):
    a = sorted(x for x in a if x == x and abs(x) < 1e29)
    return round(a[min(len(a) - 1, int(p / 100 * len(a)))], 2) if a else None
def andel(a, f):
    a = [x for x in a if x == x and abs(x) < 1e29]
    return round(100 * sum(1 for x in a if f(x)) / len(a)) if a else None

def main():
    nu = datetime.now(timezone.utc)
    dag = nu.replace(hour=0, minute=0, second=0, microsecond=0)
    if nu.hour >= 6: dag += timedelta(days=1)   # körs efter 06Z (prov för hand) -> morgondagen
    datum = dag.strftime("%Y-%m-%d"); ut = "ut/taf/" + datum
    GILT = [dag + timedelta(hours=h) for h in range(6, 16)]; giltig = "06-15Z"
    if ESDF or BEST:   # nu-timmen och 12 timmar framåt
        h0 = nu.replace(minute=0, second=0, microsecond=0); GILT = [h0 + timedelta(hours=h) for h in range(0, 13)]
        datum = nu.strftime("%Y-%m-%d"); ut = "ut/taf/best/" + BIC if BEST else "ut/taf/esdf"; giltig = GILT[0].strftime("%d%H") + "-" + GILT[-1].strftime("%d%H") + "Z"
    os.makedirs(ut, exist_ok=True)
    U = {"datum": datum, "skapad": nu.strftime("%Y-%m-%dT%H:%MZ"), "giltig": giltig, "flygplatser": {}}
    for k, (n, la, lo) in FLYG.items(): U["flygplatser"][k] = {"namn": n, "lat": la, "lon": lo}

    # ---------- MEPS-ensemblen ----------
    dtg = F.senaste_ens(); U["ensemble"] = dtg; print("ensemble", dtg, flush=True)
    if dtg:
        d0 = datetime.strptime(dtg, "%Y%m%dT%HZ").replace(tzinfo=timezone.utc)
        ti = [int((g - d0).total_seconds() // 3600) for g in GILT]; t0, t1 = ti[0] - 1, ti[-1]; nt = t1 - t0 + 1
        dds = get(F.BAS + F.ENS_FILN(dtg) + ".dds")
        pos = {k: F.ruta(la, lo) for k, (n, la, lo) in FLYG.items()}
        grp = {"syd": [k for k in pos if FLYG[k][1] < 62], "nord": [k for k in pos if FLYG[k][1] >= 62]}
        falt = {}
        for g, ks in grp.items():
            if not ks: continue   # 14/12: ESDF-läget har bara en grupp
            ys = [pos[k][0] for k in ks]; xs = [pos[k][1] for k in ks]
            y0 = (min(ys) - 2 * R - 2) // 2 * 2; x0 = (min(xs) - 2 * R - 2) // 2 * 2
            y1 = max(ys) + 2 * R + 2; x1 = max(xs) + 2 * R + 2
            y1 = y0 + (y1 - y0) // 2 * 2; x1 = x0 + (x1 - x0) // 2 * 2
            ny, nx = (y1 - y0) // 2 + 1, (x1 - x0) // 2 + 1
            for var in VARS:
                m = re.search(r"Float32 " + var + r"((?:\[\w+ = \d+\])+);", dds)
                if not m: print("saknas", var); continue
                dims = re.findall(r"\[(\w+) = (\d+)\]", m.group(1)); sl = []; n = 1; form = []
                for dn, ds in dims:
                    if dn == "time": sl.append(f"[{t0}:{t1}]"); n *= nt; form.append(nt)
                    elif dn == "ensemble_member": sl.append("[0:29]"); n *= 30; form.append(30)
                    elif dn == "y": sl.append(f"[{y0}:2:{y1}]"); n *= ny; form.append(ny)
                    elif dn == "x": sl.append(f"[{x0}:2:{x1}]"); n *= nx; form.append(nx)
                    else: sl.append("[0]"); form.append(1)
                a = F.hamta_bin(F.BAS + F.ENS_FILN(dtg) + ".dods?" + F.enc(var + "".join(sl)), n)
                print(f"  {g} {var}: {'ok' if a is not None else 'FEL'} ({n} värden)", flush=True)
                if a is not None: falt[(g, var)] = (a.reshape([f for f in form]), y0, x0)
        for k in pos:
            g = "syd" if k in grp["syd"] else "nord"; iy, ix = pos[k]
            def serie(var, tt, cent=True):   # -> lista per medlem (cent) eller min/max över grannar
                if (g, var) not in falt: return []
                arr, y0, x0 = falt[(g, var)]; j = (iy - y0 + 1) // 2; i = (ix - x0 + 1) // 2
                a = arr.reshape(arr.shape[0], -1, 30, arr.shape[-2], arr.shape[-1])[:, 0] if arr.ndim == 5 else arr
                if cent: return [float(a[tt, m, j, i]) for m in range(30)]
                return [[float(x) for x in a[tt, m, max(0, j - R):j + R + 1, max(0, i - R):i + R + 1].ravel()] for m in range(30)]
            th = F.LCC["n"] * (FLYG[k][2] - 15) * F._rad; tim = []
            for h, gt in enumerate(GILT):
                tt = h + 1
                bas = [x * F.FOT for x in serie("cloud_base_altitude", tt)]
                bas_g = [min([x for x in r if x == x and x < 1e29] or [float("nan")]) * F.FOT for r in serie("cloud_base_altitude", tt, False)]
                sikt = serie("visibility_in_air", tt); sikt_g = [min([x for x in r if x == x and x < 1e29] or [float("nan")]) for r in serie("visibility_in_air", tt, False)]
                u, v = serie("x_wind_10m", tt), serie("y_wind_10m", tt)
                ff = [math.hypot(a, b) * F.KT for a, b in zip(u, v)]
                dd = [(math.degrees(math.atan2(-(a * math.cos(th) + b * math.sin(th)), -(-a * math.sin(th) + b * math.cos(th)))) + 360) % 360 for a, b in zip(u, v)]
                by = [x * F.KT for x in serie("wind_speed_of_gust", tt)]
                pr = [a - b for a, b in zip(serie("precipitation_amount_acc", tt), serie("precipitation_amount_acc", tt - 1))]
                sn = [a - b for a, b in zip(serie("snowfall_amount_acc", tt), serie("snowfall_amount_acc", tt - 1))]
                t2 = [x - 273.15 for x in serie("air_temperature_2m", tt)]; rh = serie("relative_humidity_2m", tt)
                td = [t - (100 - (r * 100 if r <= 1.5 else r)) / 5 for t, r in zip(t2, rh)]
                fog = serie("fog_area_fraction", tt); lag = serie("low_type_cloud_area_fraction", tt); tot = serie("cloud_area_fraction", tt)
                msl = [x / 100 for x in serie("air_pressure_at_sea_level", tt)]
                # vindriktning: medelriktning (vektor) i stället för median
                su = sum(math.sin(math.radians(x)) * f for x, f in zip(dd, ff)); cu = sum(math.cos(math.radians(x)) * f for x, f in zip(dd, ff))
                tim.append({"tid": gt.strftime("%d%H" if ESDF or BEST else "%H") + "Z", "vind_dir": round((math.degrees(math.atan2(su, cu)) + 360) % 360) if ff else None,
                    "vind_kt": [pct(ff, 10), pct(ff, 50), pct(ff, 90)], "by_kt": [pct(by, 50), pct(by, 90)], "P_by_ge25": andel(by, lambda x: x >= 25), "P_by_ge35": andel(by, lambda x: x >= 35),
                    "T2": [pct(t2, 10), pct(t2, 50), pct(t2, 90)], "Td": [pct(td, 10), pct(td, 50), pct(td, 90)],
                    "bas_ft": [pct(bas, 10), pct(bas, 25), pct(bas, 50), pct(bas, 90)], "P_bas_lt": {g_: andel(bas, lambda x, g_=g_: x < g_) for g_ in (200, 500, 1000, 1500, 3000)},
                    "P_bas_lt_grannar": {g_: andel(bas_g, lambda x, g_=g_: x < g_) for g_ in (200, 500, 1000)},
                    "sikt_m": [pct(sikt, 10), pct(sikt, 25), pct(sikt, 50)], "P_sikt_lt": {g_: andel(sikt, lambda x, g_=g_: x < g_) for g_ in (800, 1500, 3000, 5000)},
                    "P_sikt_lt_grannar": {g_: andel(sikt_g, lambda x, g_=g_: x < g_) for g_ in (800, 1500, 5000)},
                    "nb_mm": [pct(pr, 50), pct(pr, 90)], "P_nb": andel(pr, lambda x: x >= 0.1), "P_nb_1mm": andel(pr, lambda x: x >= 1),
                    "sno_mm": [pct(sn, 50), pct(sn, 90)], "P_sno": andel(sn, lambda x: x >= 0.1), "P_dimma50": andel(fog, lambda x: (x * 100 if x <= 1.5 else x) >= 50),
                    "laga_moln_okta": [pct([x * 8 if x <= 1.5 else x / 12.5 for x in lag], 50)], "totalt_okta": [pct([x * 8 if x <= 1.5 else x / 12.5 for x in tot], 50)],
                    "msl_hPa": pct(msl, 50), "medlem0": {"bas_ft": round(bas[0]) if bas and bas[0] == bas[0] and bas[0] < 1e29 else None, "sikt_m": round(sikt[0]) if sikt and sikt[0] == sikt[0] and sikt[0] < 1e29 else None,
                        "vind": f"{round(dd[0]) if dd else '-'}/{round(ff[0]) if ff else '-'}", "T2": round(t2[0], 1) if t2 and abs(t2[0]) < 200 else None}})
            U["flygplatser"][k]["ensemble"] = tim

    # ---------- METAR senaste 12 h ----------
    ids = ",".join(FLYG) + "," + GRANNAR
    try:
        # 30/11: ids i omgångar om 8 (en lång lista gav 400, bbox kapas vid ca 350 rader)
        lista = (",".join(FLYG) + "," + GRANNAR).split(","); rader = []
        for i in range(0, len(lista), 8):
            try: rader += [r.strip() for r in get(AWC + "metar?ids=" + ",".join(lista[i:i + 8]) + "&format=raw&hours=12").splitlines() if r.strip()]
            except Exception as e: print("METAR-omgång fel", lista[i:i + 8], e)
            time.sleep(1)
        for k in FLYG: U["flygplatser"][k]["metar"] = [r for r in rader if r.startswith(("METAR " + k, "SPECI " + k, k + " "))][:30]
        U["metar_grannar"] = [r for r in rader if not any(r.startswith(x) or (" " + x + " ") in r[:12] for x in FLYG)][:400]
        print("METAR", len(rader), flush=True)
    except Exception as e: print("METAR fel", e)

    # ---------- SMHI-observationer (senaste timmen) inom 60 km ----------
    try:
        st = {}
        for p, nm in [(1, "T"), (39, "Td"), (4, "vind_ms"), (3, "dir"), (21, "by_ms"), (12, "sikt_m"), (13, "vader_kod"), (16, "moln_proc"), (36, "bas_m")]:
            try: j = json.loads(get(SMHI + f"/parameter/{p}/station-set/all/period/latest-hour/data.json"))
            except Exception: continue
            for s in j.get("station", []):
                v = [x for x in (s.get("value") or []) if x.get("value") not in (None, "")]
                if not v: continue
                o = st.setdefault(s["key"], {"namn": s["name"], "lat": s.get("latitude"), "lon": s.get("longitude")}); o[nm] = float(v[-1]["value"]); o["tid"] = v[-1]["date"]
        for k, (n, la, lo) in FLYG.items():
            U["flygplatser"][k]["smhi"] = sorted([dict(o, km=round(km(la, lo, o["lat"], o["lon"]))) for o in st.values() if o.get("lat") and km(la, lo, o["lat"], o["lon"]) < 60], key=lambda o: o["km"])
        print("SMHI-stationer", len(st), flush=True)
    except Exception as e: print("SMHI fel", e)

    # ---------- VViS (via mellanservern) inom 40 km ----------
    try:
        v = json.loads(get(W + "/vvis"))
        for k, (n, la, lo) in FLYG.items():
            U["flygplatser"][k]["vvis"] = sorted([{"namn": s.get("n"), "km": round(km(la, lo, s["lat"], s["lon"])), "tid": s.get("t"), "luft": s.get("tl"), "dagg": s.get("td"), "vag": s.get("ty"), "rh": s.get("rh"), "sikt": s.get("s"),
                "vind_ms": s.get("v"), "by_ms": s.get("vb"), "nb": s.get("nb")} for s in v if s.get("lat") and km(la, lo, s["lat"], s["lon"]) < 40], key=lambda o: o["km"])[:8]
        print("VViS ok", flush=True)
    except Exception as e: print("VViS fel", e); U["vvis_fel"] = str(e)[:100]

    json.dump(U, open(ut + "/underlag.json", "w"), ensure_ascii=False, indent=1)
    print("skrev", ut + "/underlag.json", flush=True)

    # ---------- skärmbilder (radar, satellit, observationer) ----------
    try:
        import asyncio
        from playwright.async_api import async_playwright
        async def bilder():
            async with async_playwright() as p:
                b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1100})
                await s.goto("https://metvyer.github.io/modelltittaren/?taf=" + str(int(time.time()))); await s.wait_for_timeout(5000)
                # 30/11: senaste bilden, två utsnitt (södra/mellersta och norra Sverige)
                for lg, fil in [("rad", "radar"), ("sat", "satellit"), ("obsv", "obs")]:
                    try:
                        await s.evaluate(f"document.querySelectorAll('#testskylt').forEach(e => e.hidden = true); bytLage('{lg}')"); await s.wait_for_timeout(10000)
                        if lg in ("rad", "sat"):
                            try: await s.get_by_role("button", name="Senaste").first.click(); await s.wait_for_timeout(3000)
                            except Exception as e: print("senaste-knapp", e)
                        for del_, v in ([("syd", "170, 470, 580"), ("nara", "300, 690, 260")] if ESDF else ([("syd" if list(FLYG.values())[0][1] < 62 else "nord", "170, 470, 580" if list(FLYG.values())[0][1] < 62 else "230, 60, 580"), ("nara", "...(() => { const k = tillKarta(%s, %s); return [k.x - 130, k.y - 90, 260]; })()" % tuple(list(FLYG.values())[0][1:3]))] if BEST else [("syd", "170, 470, 580"), ("nord", "230, 60, 580")])):   # nara = Blekinge/södra Östersjön kring ESDF
                            await s.evaluate("document.querySelectorAll('#testskylt').forEach(e => e.hidden = true); satVb(" + v + ")"); await s.wait_for_timeout(4000)
                            await s.evaluate("$('karta').scrollIntoView({block: 'start'})"); await s.wait_for_timeout(800)
                            await (await s.query_selector(".kartram")).screenshot(path=f"{ut}/{fil}_{del_}.png"); print("bild", fil, del_, flush=True)
                    except Exception as e: print("bild fel", fil, e)
                await b.close()
        asyncio.run(bilder())
    except Exception as e: print("bilder fel", e)

if __name__ == "__main__":
    main()
