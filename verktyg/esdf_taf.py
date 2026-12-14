# esdf_taf.py - 14/12 (Jakob "Kör 2"): LÖPANDE TAF-FÖRSLAG FÖR ESDF (Kallinge). Ny TAF var tredje timme (00-09, 03-12,
# 06-15 ...) och koll varje halvtimme om den ska ändras (AMD). Skrivs av schemalagda uppdrag; det här skriptet håller
# ordning på filerna så att uppdragen inte kan skriva fel. Slutar 2026-12-24 (SLUT) - därefter gör inget kommando något.
#
# Filerna ligger i grenen esdf-taf (inte i main - då skulle sidan publiceras om 50 gånger per dygn):
#   gallande.json          - den TAF som gäller nu: {typ, taf, utfardad, period, t, motivering, korning}
#   logg/<datum>.json      - dygnets händelser i tidsordning: TAF, AMD och KOLL (koll utan ändring)
#   index.json             - {"datum": [...]} för sidan
# Sidan (tafforslag.js) läser dem från raw.githubusercontent.com. Den officiella TAF:en finns ALDRIG här.
#
#   python3 verktyg/esdf_taf.py lage  <mapp>                              -> läget som JSON (vad som ska göras nu)
#   python3 verktyg/esdf_taf.py spara <mapp> TAF|AMD|KOLL "<taf>" "<motivering>" [körning]
#   python3 verktyg/esdf_taf.py utvardera <mapp>                          -> poängsätter avslutade TAF/AMD mot METAR
# <mapp> = en klon av grenen esdf-taf. spara och utvardera gör själva git add/commit/push (med pull --rebase vid krock).
import sys, os, re, json, subprocess, urllib.request
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import taf_poang, taf_kontroll

ICAO = "ESDF"; SLUT = "2026-12-24"; LANGD = 9
AWC = "https://aviationweather.gov/api/data/"
UA = {"User-Agent": "modelltittaren (github.com/metvyer/modelltittaren)"}

def nu(): return datetime.now(timezone.utc)
def las(fil, std):
    try: return json.load(open(fil, encoding="utf-8"))
    except Exception: return std
def skriv(fil, d):
    os.makedirs(os.path.dirname(fil), exist_ok=True)
    json.dump(d, open(fil, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
def metar(timmar):
    with urllib.request.urlopen(urllib.request.Request(AWC + f"metar?ids={ICAO}&format=raw&hours={timmar}", headers=UA), timeout=60) as r:
        return [x.strip() for x in r.read().decode("utf-8", "replace").splitlines() if ICAO in x[:14]]
def metar_tid(rad, ref):
    """Absolut tid för en METAR-rad (DDHHMMZ), närmast ref."""
    m = re.search(r"\b(\d{2})(\d{2})(\d{2})Z\b", rad)
    if not m: return None
    for dm in (0, -1, 1):
        y, mo = ref.year, ref.month + dm
        if mo < 1: y, mo = y - 1, 12
        if mo > 12: y, mo = y + 1, 1
        try: t = datetime(y, mo, int(m[1]), int(m[2]), int(m[3]), tzinfo=timezone.utc)
        except ValueError: continue
        if abs((t - ref).total_seconds()) < 20 * 86400: return t
    return None
def ren(taf): return re.sub(r"^TAF\s+AMD\s+", "TAF ", taf.strip().rstrip("="))   # poäng och kontroll förstår inte "AMD"
def period(taf):
    m = re.search(r"\b(\d{2})(\d{2})/(\d{2})(\d{2})\b", taf); return m.groups() if m else None
def period_tider(taf, ref):
    """(start, slut) som datetime för TAF:ens giltighet, närmast ref."""
    p = period(taf)
    if not p: return None, None
    def abs_(d, h):
        d, h = int(d), int(h); extra = 0
        if h == 24: h = 0; extra = 1
        for dm in (0, -1, 1):
            y, mo = ref.year, ref.month + dm
            if mo < 1: y, mo = y - 1, 12
            if mo > 12: y, mo = y + 1, 1
            try: t = datetime(y, mo, d, h, tzinfo=timezone.utc) + timedelta(days=extra)
            except ValueError: continue
            if abs((t - ref).total_seconds()) < 20 * 86400: return t
        return None
    return abs_(p[0], p[1]), abs_(p[2], p[3])
def git(mapp, *a): return subprocess.run(["git", "-C", mapp] + list(a), capture_output=True, text=True)
def skicka(mapp, text):
    git(mapp, "add", "-A")
    if git(mapp, "commit", "-qm", text).returncode: print("inget att spara"); return
    for _ in range(4):
        if git(mapp, "push", "-q", "origin", "HEAD:esdf-taf").returncode == 0: print("sparat och pushat:", text); return
        git(mapp, "pull", "-q", "--rebase", "origin", "esdf-taf")
    print("FEL: kunde inte pusha"); sys.exit(1)
def nasta_taf(t):
    """Nästa ordinarie TAF: börjar på nästa timme som är delbar med 3. Skrivs i uppdraget :33 timmen före (utfärdad HH30)."""
    s = (t + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
    if s.hour % 3 == 0 and t.minute >= 25: e = s + timedelta(hours=LANGD); return s, e
    return None, None

def lage(mapp):
    t = nu(); g = las(mapp + "/gallande.json", None); s, e = nasta_taf(t)
    ut = {"nu": t.strftime("%Y-%m-%dT%H:%MZ"), "gallande": g}
    try: mt = metar(4)
    except Exception as x: mt = []; ut["metar_fel"] = str(x)[:100]
    ut["metar"] = mt[:8]
    if g:
        gs, ge = period_tider(g["taf"], t); t0 = datetime.fromisoformat(g["t"])
        ut["gallande_slutar"] = ge.strftime("%d%H%MZ") if ge else None; ut["gallande_utgangen"] = bool(ge and t >= ge)
        nya = [r for r in mt if (metar_tid(r, t) or t0) >= t0 - timedelta(minutes=15)]
        try: p = taf_poang.poang(ren(g["taf"]), nya); ut["amd_koll_mekanisk"] = {"metar_sedan_utfardandet": p["antal"], "kraver_amd": p["amd"]}
        except Exception as x: ut["amd_koll_mekanisk"] = {"fel": str(x)[:100]}
    if s:
        ut["uppgift"] = "NY_TAF"; ut["ny_taf_huvud"] = f"TAF {ICAO} {t.strftime('%d%H')}30Z {s.strftime('%d%H')}/{e.strftime('%d')}{e.strftime('%H') if e.hour else '24'}"
        if e.hour == 0: ut["ny_taf_huvud"] = f"TAF {ICAO} {t.strftime('%d%H')}30Z {s.strftime('%d%H')}/{(e - timedelta(days=1)).strftime('%d')}24"
    elif not g or ut.get("gallande_utgangen"):
        # ingen gällande TAF (första körningen eller en missad omgång): skriv en för pågående 3-timmarsperiod
        s0 = t.replace(minute=0, second=0, microsecond=0); s0 -= timedelta(hours=s0.hour % 3); e0 = s0 + timedelta(hours=LANGD)
        slut = f"{(e0 - timedelta(days=1)).strftime('%d')}24" if e0.hour == 0 else e0.strftime("%d%H")
        ut["uppgift"] = "NY_TAF"; ut["ny_taf_huvud"] = f"TAF {ICAO} {t.strftime('%d%H%M')}Z {t.strftime('%d%H')}/{slut}"
    else:
        ut["uppgift"] = "KOLL"; ut["amd_huvud_om_det_behovs"] = f"TAF AMD {ICAO} {t.strftime('%d%H%M')}Z {t.strftime('%d%H')}/{g['period'].split('/')[1]}"
    ut["skrivrad_jakob"] = SKRIVRAD
    print(json.dumps(ut, ensure_ascii=False, indent=1))

# 14/12 (Jakob): hur TAF:en ska skrivas - följer med i varje "lage" så att de schemalagda körningarna ser det
SKRIVRAD = [
    "Få grupper - var hellre lite grov. En TAF med för många grupper säger ingenting.",
    "En grupp tas bara med om den når ett ändringskriterium (molnbas varje 100 ft upp till 1000 ft, sedan 1500 ft; sikt 150/350/600/800/1500/3000/5000 m; vind, väder) - spara nekar annars.",
    "Var taktisk uppåt: välj värden som inte riskerar att gå ur uppåt. Huvudväder BKN005 och TEMPO kring 900 ft -> skriv hellre TEMPO BKN010 så täcks utfall upp mot 1500 ft.",
    "Det flygsäkerhetsmässiga är det sämre vädret - där ska TAF:en vara noggrann. Uppåt är det inte lika noga.",
    "Vind under 10 kt både före och efter ger ingen ändring, oavsett riktning - ingen vindgrupp då.",
    "Sikt 9999, inga moln under 050 (FEW/SCT räknas också), ingen CB/TCU och inget väder -> skriv CAVOK.",
    "Lätt nederbörd (-SN, -RA, -DZ ...) är inget ändringskriterium: en grupp med bara lätt nederbörd stryks. Gränsen är lätt -> måttlig. Men när en grupp ändå behövs för sikt eller molnbas får den lätta nederbörden gärna följa med (TEMPO 4000 -SN). Underkylt (-FZDZ, -FZRA) räknas alltid.",
    "Glid lite på tiderna så att TAF:en blir lättläst: återanvänd tider som redan finns. Med BECMG 1500/1503 börjar en TEMPO hellre 1500 än 1501 - en tid mindre att hålla reda på.",
    "Var smart men ta inte för mycket: täck inte varje möjlighet med TEMPO/PROB, för då ger TAF:en ingen information.",
]

def spara(mapp, typ, taf, motiv, korning=""):
    t = nu(); typ = typ.upper(); datum = t.strftime("%Y-%m-%d")
    if typ not in ("TAF", "AMD", "KOLL"): print("FEL: typ ska vara TAF, AMD eller KOLL"); sys.exit(1)
    if not motiv.strip(): print("FEL: motivering saknas"); sys.exit(1)
    post = {"typ": typ, "t": t.isoformat(timespec="seconds"), "tid": t.strftime("%d%H%MZ"), "motivering": motiv.strip()}
    if typ in ("TAF", "AMD"):
        taf = " ".join(taf.split()).rstrip("=")
        if typ == "AMD" and not taf.startswith("TAF AMD "): print("FEL: en ändring ska börja med 'TAF AMD ESDF ...'"); sys.exit(1)
        if typ == "TAF" and taf.startswith("TAF AMD"): print("FEL: en ordinarie TAF börjar 'TAF ESDF ...' (inte AMD)"); sys.exit(1)
        fel = taf_kontroll.kontroll(ren(taf))
        # 14/12 (Jakob): en ändringsgrupp ska bara med om den når ett ändringskriterium (samma trösklar som för AMD)
        try: fel += ["gruppen '" + x + "' når inget ändringskriterium mot läget före - stryk den" for x in taf_poang.onodiga(ren(taf))]
        except Exception as x: fel.append("ändringsgrupperna gick inte att kontrollera (" + str(x)[:80] + ")")
        try: fel += ["'" + x + "' ska skrivas CAVOK (9999, inga moln under 050, inget väder)" for x in taf_poang.borde_cavok(ren(taf))]
        except Exception: pass
        if ICAO not in taf.split()[:3]: fel.append("fel flygplats - ska vara " + ICAO)
        s, e = period_tider(taf, t)
        if not s or not e: fel.append("giltigheten går inte att tolka")
        else:
            if e <= t: fel.append("giltigheten har redan gått ut")
            if s > t + timedelta(hours=1, minutes=5): fel.append("giltigheten börjar mer än en timme fram")
            if typ == "TAF" and abs((e - s).total_seconds() - LANGD * 3600) > 60 and s.hour % 3 == 0 and s > t - timedelta(minutes=5): fel.append(f"en ordinarie TAF ska gälla {LANGD} timmar")
            if typ == "AMD":
                g = las(mapp + "/gallande.json", None)
                if g:
                    gs, ge = period_tider(g["taf"], t)
                    if ge and abs((e - ge).total_seconds()) > 60: fel.append("en AMD ska sluta samma tid som TAF:en den ändrar (" + g["period"] + ")")
        if fel:
            for f in fel: print("FEL:", f)
            sys.exit(1)
        p = period(taf); post.update({"taf": taf, "period": f"{p[0]}{p[1]}/{p[2]}{p[3]}", "utfardad": taf.split()[3 if typ == "AMD" else 2], "korning": korning})
        skriv(mapp + "/gallande.json", post)
    L = las(f"{mapp}/logg/{datum}.json", []); L.append(post); skriv(f"{mapp}/logg/{datum}.json", L)
    idx = las(mapp + "/index.json", {"datum": []}); idx["datum"] = sorted(set(idx.get("datum", []) + [datum])); idx["uppdaterad"] = t.strftime("%Y-%m-%dT%H:%MZ"); skriv(mapp + "/index.json", idx)
    skicka(mapp, f"ESDF {typ} {post['tid']}")

def utvardera(mapp):
    """Varje TAF/AMD poängsätts mot de METAR som kom medan den gällde (från att den skrevs till nästa TAF/AMD eller giltighetens slut)."""
    t = nu(); idx = las(mapp + "/index.json", {"datum": []}); filer = [f"{mapp}/logg/{d}.json" for d in idx.get("datum", [])[-3:]]
    poster = []
    for f in filer:
        for i, p in enumerate(las(f, [])):
            if p.get("typ") in ("TAF", "AMD"): poster.append((f, i, p))
    poster.sort(key=lambda x: x[2]["t"])
    try: mt = [(metar_tid(r, t), r) for r in metar(40)]
    except Exception as x: print("METAR gick inte att hämta:", x); return
    andrat = set()
    for k, (f, i, p) in enumerate(poster):
        if p.get("utvardering"): continue
        t0 = datetime.fromisoformat(p["t"]); s, e = period_tider(p["taf"], t0)
        t1 = min(e, datetime.fromisoformat(poster[k + 1][2]["t"])) if k + 1 < len(poster) and e else e
        if not t1 or t < t1 + timedelta(minutes=25): continue   # gäller fortfarande (eller sista METAR har inte kommit)
        rader = [r for (mtid, r) in mt if mtid and max(t0, s) - timedelta(minutes=1) <= mtid < t1]
        try: q = taf_poang.poang(ren(p["taf"]), rader)
        except Exception as x: q = {"fel": str(x)[:100], "antal": 0}
        q["gallde"] = max(t0, s).strftime("%d%H%MZ") + "–" + t1.strftime("%d%H%MZ")
        L = las(f, []); L[i]["utvardering"] = {"poang": q}; skriv(f, L); andrat.add(f)
        print(p["typ"], p["tid"], q.get("gallde"), "METAR", q.get("antal"), "poäng", q.get("total_proc"), "AMD-behov", q.get("amd_behov"))
    # 14/12 (Jakob): uppföljning av PROB över tid - PROB30 ska slå in ungefär var tredje gång
    kal = {}
    for d in idx.get("datum", []):
        for p in las(f"{mapp}/logg/{d}.json", []):
            for g in ((p.get("utvardering") or {}).get("poang") or {}).get("grupper", []):
                k = f"PROB{g['prob']}" if g.get("prob") else "TEMPO"; v = kal.setdefault(k, {"antal": 0, "slog_in": 0})
                v["antal"] += 1; v["slog_in"] += 1 if g.get("slog_in") else 0
    for k, v in kal.items(): v["proc"] = round(100 * v["slog_in"] / v["antal"]) if v["antal"] else None
    if kal != idx.get("prob_kalibrering"):
        idx = las(mapp + "/index.json", {"datum": []}); idx["prob_kalibrering"] = kal; skriv(mapp + "/index.json", idx); andrat.add("index")
    for k, v in sorted(kal.items()): print(f"{k}: {v['slog_in']} av {v['antal']} slog in ({v['proc']} %)")
    if andrat: skicka(mapp, "ESDF utvärdering " + t.strftime("%d%H%MZ"))
    else: print("inget nytt att utvärdera")

if __name__ == "__main__":
    if nu().strftime("%Y-%m-%d") >= SLUT: print("AVSLUTAT: TAF-förslagen för ESDF slutade " + SLUT + " (Jakob 14/12). Gör ingenting."); sys.exit(0)
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == "lage": lage(a[1])
    elif len(a) >= 5 and a[0] == "spara": spara(a[1], a[2], a[3], a[4], a[5] if len(a) > 5 else "")
    elif len(a) >= 2 and a[0] == "utvardera": utvardera(a[1])
    else: print(__doc__ or "se kommentaren överst"); sys.exit(2)
