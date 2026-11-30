# Prov/underlag S38 (29/11 kvall): TAF-underlag ESCM 30/11 07-15Z - METAR/TAF, VViS, ensemble med grannrutor,
# senaste det-korningens profil, skarmbilder radar/satellit fran sidan. Bara utskrift + bilder, andrar inget.
import sys, os, re, json, math, time, urllib.request
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.dirname(__file__))
import forhamta as F
os.makedirs('matprov', exist_ok=True); open('sida.md', 'w').write('S38')
W = "https://modelltittaren.metvyer.workers.dev"
LAT, LON = 59.8973, 17.5886
GILT = [datetime(2026, 11, 30, h, tzinfo=timezone.utc) for h in range(7, 16)]
def get(url, t=60):
    req = urllib.request.Request(url, headers={"User-Agent": F.UA})
    with urllib.request.urlopen(req, timeout=t) as r: return r.read().decode("utf-8", "replace")
def km(a, b, c, d): return 6371 * math.acos(min(1, math.sin(math.radians(a)) * math.sin(math.radians(c)) + math.cos(math.radians(a)) * math.cos(math.radians(c)) * math.cos(math.radians(d - b))))

print("=== METAR (senaste 6 h) ===")
try: print(get(W + "/metar?ids=ESCM,ESSA,ESOW,ESKN,ESSB,ESSP,ESKM,ESGP&format=raw&hours=6"))
except Exception as e: print("fel", e)
print("=== TAF ===")
try: print(get(W + "/taf?ids=ESCM,ESSA,ESOW,ESKN,ESSB,ESKM,ESSP&format=raw"))
except Exception as e: print("fel", e)
print("=== VViS inom 45 km ===")
try:
    v = json.loads(get(W + "/vvis"))
    nara = sorted([s for s in v if s.get("lat") and km(LAT, LON, s["lat"], s["lon"]) < 45], key=lambda s: km(LAT, LON, s["lat"], s["lon"]))
    for s in nara: print(f'{km(LAT, LON, s["lat"], s["lon"]):4.0f} km {s.get("n","")[:22]:22} {s.get("t","")[11:16]} luft {s.get("tl")} dagg {s.get("td")} vag {s.get("ty")} rh {s.get("rh")} sikt {s.get("s")} vind {s.get("v")}/{s.get("vb")} nb {s.get("nb")} {s.get("mm")} vt {s.get("vt")}')
except Exception as e: print("fel", e)

# ---------- ensemble ----------
iy, ix = F.ruta(LAT, LON); R = 4
print(f"=== Ensemble (ruta y{iy} x{ix}, grannar +-{R} rutor = +-{R*2.5:g} km) ===")
dtg = F.senaste_ens(); print("ensemblekorning", dtg)
d0 = datetime.strptime(dtg, "%Y%m%dT%HZ").replace(tzinfo=timezone.utc)
ti = [int((g - d0).total_seconds() // 3600) for g in GILT]
dds = get(F.BAS + F.ENS_FILN(dtg) + ".dds")
def dims(var):
    m = re.search(r"Float32 " + var + r"((?:\[\w+ = \d+\])+);", dds)
    return re.findall(r"\[(\w+) = (\d+)\]", m.group(1)) if m else None
def hamta_var(fil, var, tider, ddsx=None, extra=None):
    dd = (re.findall(r"\[(\w+) = (\d+)\]", re.search(r"Float32 " + var + r"((?:\[\w+ = \d+\])+);", ddsx).group(1)) if ddsx else dims(var))
    if not dd: return None
    sl = []
    for n, s in dd:
        if n == "time": sl.append(f"[{tider[0]}:{tider[-1]}]")
        elif n == "ensemble_member": sl.append("[0:29]")
        elif n == "y": sl.append(f"[{iy-R}:{iy+R}]")
        elif n == "x": sl.append(f"[{ix-R}:{ix+R}]")
        elif extra and n in extra: sl.append(extra[n])
        else: sl.append("[0]")
    st, txt = F.hamta(F.BAS + fil + ".ascii?" + F.enc(var + "".join(sl)), forsok=3, tidsgrans=120)
    if st != 200: print("  ", var, "svar", st); return None
    ut = {}
    i = txt.find("\n" + var + "." + var); i = i if i >= 0 else txt.find("\n" + var)
    for line in txt[i:].split("\n")[1:]:
        m = re.match(r"((?:\[\d+\])+), (.*)", line)
        if not m:
            if ut: break
            continue
        idx = tuple(int(x) for x in re.findall(r"\d+", m.group(1)))
        for j, val in enumerate(m.group(2).split(",")): ut[idx + (j,)] = float(val)
    names = [n for n, s in dd]
    return ut, names
V = {}
for var in ["cloud_base_altitude", "visibility_in_air", "wind_speed_of_gust", "x_wind_10m", "y_wind_10m", "precipitation_amount_acc", "air_temperature_2m", "relative_humidity_2m", "fog_area_fraction", "low_type_cloud_area_fraction", "cloud_area_fraction", "precipitation_type", "snowfall_amount_acc"]:
    if dims(var) is None: print("  saknas:", var); continue
    r = hamta_var(F.ENS_FILN(dtg), var, list(range(ti[0] - 1, ti[-1] + 1)))
    if r: V[var] = r
def faltet(var):   # -> dict[(t_rel, medlem, dy, dx)] = varde
    ut, names = V[var]; o = {}
    for k, val in ut.items():
        d = dict(zip(names, k[:-1])); d["x"] = k[-1] if names[-1] == "x" else d.get("x")
        o[(d.get("time", 0), d.get("ensemble_member", 0), d["y"], d["x"])] = val
    return o
def pct(a, p):
    a = sorted(x for x in a if x == x and abs(x) < 1e30)
    return a[min(len(a) - 1, int(p / 100 * len(a)))] if a else float("nan")
FV = {k: faltet(k) for k in V}
nt = ti[-1] - ti[0] + 2
th = F.LCC["n"] * (LON - 15) * F._rad
for j, g in enumerate(GILT):
    t = j + 1   # +1 for att forsta tiden ar timmen fore (for nederbord per timme)
    def medl(var, cent=True, f=lambda x: x):
        if var not in FV: return []
        o = []
        for m in range(30):
            if cent: o.append(f(FV[var].get((t, m, R, R), float("nan"))))
            else: o.append([f(FV[var].get((t, m, a, b), float("nan"))) for a in range(2 * R + 1) for b in range(2 * R + 1)])
        return o
    bas = [x * F.FOT for x in medl("cloud_base_altitude")]; sikt = medl("visibility_in_air")
    bas_g = [min([x for x in r if x == x and x < 1e30] or [float("nan")]) * F.FOT for r in medl("cloud_base_altitude", False)]
    sikt_g = [min([x for x in r if x == x and x < 1e30] or [float("nan")]) for r in medl("visibility_in_air", False)]
    u = medl("x_wind_10m"); v = medl("y_wind_10m")
    ff = [math.hypot(a, b) * F.KT for a, b in zip(u, v)]
    dd = [(math.degrees(math.atan2(-(a * math.cos(th) + b * math.sin(th)), -(-a * math.sin(th) + b * math.cos(th)))) + 360) % 360 for a, b in zip(u, v)]
    gu = [x * F.KT for x in medl("wind_speed_of_gust")]
    pr = []
    if "precipitation_amount_acc" in FV:
        for m in range(30):
            a, b = FV["precipitation_amount_acc"].get((t, m, R, R)), FV["precipitation_amount_acc"].get((t - 1, m, R, R))
            pr.append(a - b if a is not None and b is not None else float("nan"))
    sn = []
    if "snowfall_amount_acc" in FV:
        for m in range(30):
            a, b = FV["snowfall_amount_acc"].get((t, m, R, R)), FV["snowfall_amount_acc"].get((t - 1, m, R, R))
            sn.append(a - b if a is not None and b is not None else float("nan"))
    t2 = [x - 273.15 for x in medl("air_temperature_2m")]
    ok = lambda a: [x for x in a if x == x and abs(x) < 1e29]
    P = lambda a, c: f"{100 * sum(1 for x in ok(a) if c(x)) / max(1, len(ok(a))):3.0f}%"
    ptyp = medl("precipitation_type")
    print(f"{g:%d/%H}Z (+{ti[j]}) vind {pct(dd,50):3.0f}° {pct(ff,10):.0f}/{pct(ff,50):.0f}/{pct(ff,90):.0f} kt by90 {pct(gu,90):.0f} | T2 {pct(t2,10):.1f}/{pct(t2,50):.1f}/{pct(t2,90):.1f} | "
          f"bas ft p10/50/90 {pct(bas,10):.0f}/{pct(bas,50):.0f}/{pct(bas,90):.0f} P<1500 {P(bas, lambda x: x < 1500)} P<1000 {P(bas, lambda x: x < 1000)} P<500 {P(bas, lambda x: x < 500)} grann<500 {P(bas_g, lambda x: x < 500)} | "
          f"sikt p10/50 {pct(sikt,10):.0f}/{pct(sikt,50):.0f} P<5000 {P(sikt, lambda x: x < 5000)} P<1500 {P(sikt, lambda x: x < 1500)} grann<1500 {P(sikt_g, lambda x: x < 1500)} grann<800 {P(sikt_g, lambda x: x < 800)} | "
          f"nb P>0,1 {P(pr, lambda x: x > 0.1)} p50/90 {pct(pr,50):.2f}/{pct(pr,90):.2f} sno p90 {pct(sn,90):.2f} typ {sorted(set(int(x) for x in ok(ptyp)))}")

# ---------- senaste det-korningen: profil ESCM ----------
print("=== Det (medlem 0), senaste korning: T-profil ESCM ===")
ddtg, n = F.senaste_korning(); print("det-korning", ddtg)
dd0 = datetime.strptime(ddtg, "%Y%m%dT%HZ").replace(tzinfo=timezone.utc)
st, txt = F.hamta(F.BAS + F.FIL(ddtg) + ".ascii?ap,b", forsok=3); ab = F.tolka1d(txt)
for g in GILT[::2]:
    t = int((g - dd0).total_seconds() // 3600)
    st, txt = F.hamta(F.BAS + F.FIL(ddtg) + ".ascii?" + F.enc(f"air_temperature_ml[{t}][40:64][{iy}][{ix}],specific_humidity_ml[{t}][40:64][{iy}][{ix}],surface_air_pressure[{t}][0][{iy}][{ix}],precipitation_type[{t}][0][{iy}][{ix}],cloud_base_altitude[{t}][0][{iy}][{ix}],visibility_in_air[{t}][0][{iy}][{ix}],cloud_area_fraction_ml[{t}][40:64][{iy}][{ix}]"), forsok=3)
    if st != 200: print(g, "svar", st); continue
    def rad(var):
        i = txt.find("\n" + var + "." + var); seg = txt[i:].split("\n")[1:]; o = []
        for line in seg:
            m = re.match(r"((?:\[\d+\])+), (.*)", line)
            if not m:
                if o: break
                continue
            o.append(float(m.group(2)))
        return o
    T, Q, PS, CF = rad("air_temperature_ml"), rad("specific_humidity_ml"), rad("surface_air_pressure"), rad("cloud_area_fraction_ml")
    ps = PS[0] if PS else 101000; z = 0; pf = ps; tvf = None; prof = []
    for k in range(64, 39, -1):
        j = k - 40; p = ab["ap"][k] + ab["b"][k] * ps; tv = T[j] * (1 + 0.608 * Q[j]); tvf = tvf or tv
        z += 287.05 / 9.80665 * (tv + tvf) / 2 * math.log(pf / p); pf = p; tvf = tv
        prof.append(f"{z * F.FOT:.0f}ft:{T[j] - 273.15:+.1f}{'*' if CF and CF[j] > 0.5 else ''}")
    print(f"{g:%H}Z (+{t}) ptyp {rad('precipitation_type')} bas {[round(x * F.FOT) for x in rad('cloud_base_altitude')]} ft sikt {rad('visibility_in_air')} m | " + " ".join(prof[::2]))

# ---------- skarmbilder radar/satellit ----------
import asyncio
from playwright.async_api import async_playwright
async def bilder():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1100})
        await s.goto("https://metvyer.github.io/modelltittaren/?prov=" + str(int(time.time()))); await s.wait_for_timeout(4000)
        for lg in ["rad", "sat"]:
            await s.evaluate(f"$('testskylt').hidden = true; bytLage('{lg}')"); await s.wait_for_timeout(9000)
            await s.evaluate("$('testskylt').hidden = true")
            try: await s.get_by_role("button", name="Senaste").first.click(); await s.wait_for_timeout(1500)
            except Exception as e: print("senaste-knapp", e)
            await s.evaluate("$('karta').scrollIntoView({block: 'start'})"); await s.wait_for_timeout(500)
            await s.screenshot(path=f"matprov/s38_{lg}.png")
            print(lg, await s.evaluate("(document.querySelector('#obsInfo,#satInfo,#radInfo,.obsinfo') || {}).textContent || $('underrubrik').textContent"))
        await b.close()
try: asyncio.run(bilder())
except Exception as e: print("bilder fel", e)
