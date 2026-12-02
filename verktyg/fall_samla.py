#!/usr/bin/env python3
"""Modelltittaren - SPARAT FALL (2/12, Jakob): samlar data för ett väderfall och lägger det i R2 fall/<ID>/.

Första fallet: 2026-12-02, norra Norrland och Finland, svår isbildning och underkylt regn 09-18Z (fokus flyg).
Körs från GitHub (fall.yml) flera gånger under dagen; varje körning hämtar allt från FRAN till nu igen och skriver
över bilderna, så fallet fylls på allteftersom observationer och sonderingar kommer.

Bilder (png) och rådata (txt/json) i fall/<ID>/, bildspelet i fall/<ID>/bildspel.json. Texterna till bilderna skrivs
för hand i verktyg/fall/<ID>.json (nyckel = bildens id) och slås ihop här. Endast öppna källor:
  METAR/TAF/SIGMET: aviationweather.gov · sonderingar: University of Wyoming · MEPS: MET Norway (thredds), CC BY 4.0
  SMHI-varningar: SMHI öppna data · FMI-varningar: FMI CAP-flöde
"""
import io, json, math, os, re, subprocess, sys, time, urllib.request, urllib.parse
from datetime import datetime, timezone, timedelta
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
from matplotlib.colors import ListedColormap, BoundaryNorm

ID = os.environ.get("FALL_ID", "2026-12-02-isbildning")
FRAN = datetime(2026, 12, 2, 6, 0, tzinfo=timezone.utc)
TILL = datetime(2026, 12, 2, 21, 0, tzinfo=timezone.utc)
TITEL = "Isbildning och underkylt regn – norra Norrland och Finland 2/12 2026"
UT = os.path.join("ut", "fall", ID); os.makedirs(UT, exist_ok=True)
NU = datetime.now(timezone.utc)
E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"
R2 = f"s3://modelltittaren-data/fall/{ID}/"
UA = {"User-Agent": "modelltittaren-fall (github.com/metvyer/modelltittaren)"}
LOGG = []


def logg(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOGG.append(s)


def hamta(url, tid=120, binar=False, forsok=3):
    for f in range(forsok):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=tid) as r:
                b = r.read(); return b if binar else b.decode("utf-8", "replace")
        except Exception as e:
            logg(f"  fel ({f + 1}) {url[:110]}: {e}")
            time.sleep(5 * (f + 1))
    return None


# ---------------- platser ----------------
FLYG = [  # (ICAO, namn, lat, lon)
    ("ENTC", "Tromsø", 69.68, 18.92), ("ENAT", "Alta", 69.98, 23.37), ("ENEV", "Evenes", 68.49, 16.68),
    ("ESNQ", "Kiruna", 67.82, 20.34), ("ESNG", "Gällivare", 67.13, 20.81), ("ESUP", "Pajala", 67.25, 23.00),
    ("ESPE", "Vidsel", 65.88, 20.15), ("ESPA", "Luleå", 65.54, 22.12), ("ESNJ", "Jokkmokk", 66.50, 20.15),
    ("ESNS", "Skellefteå", 64.62, 21.08), ("ESNU", "Umeå", 63.79, 20.28), ("ESNO", "Örnsköldsvik", 63.41, 18.99),
    ("ESNZ", "Östersund", 63.19, 14.50), ("ESUT", "Hemavan", 65.81, 15.08), ("ESNV", "Vilhelmina", 64.58, 16.83),
    ("EFIV", "Ivalo", 68.61, 27.41), ("EFKT", "Kittilä", 67.70, 24.85), ("EFSO", "Sodankylä", 67.39, 26.62),
    ("EFEN", "Enontekiö", 68.36, 23.42), ("EFRO", "Rovaniemi", 66.56, 25.83), ("EFKE", "Kemi-Torneå", 65.78, 24.58),
    ("EFKS", "Kuusamo", 65.99, 29.24), ("EFOU", "Uleåborg", 64.93, 25.35), ("EFKI", "Kajana", 64.29, 27.69),
    ("EFKK", "Karleby", 63.72, 23.14), ("EFVA", "Vasa", 63.05, 21.76), ("EFKU", "Kuopio", 63.01, 27.80),
]
PROFILPUNKTER = ["ESNQ", "ESPA", "ESNU", "EFKT", "EFRO", "EFOU", "EFIV", "EFKS"]
SOND = [("02836", "Sodankylä"), ("02185", "Luleå"), ("01152", "Bodø"), ("22113", "Murmansk"), ("02365", "Sundsvall")]

# ---------------- MEPS-rutnätet (samma Lambert som sidan) ----------------
RAD = math.pi / 180; P0 = 63.3 * RAD; NL = math.sin(P0); RJ = 6371000.0
FL_ = math.cos(P0) * math.tan(math.pi / 4 + P0 / 2) ** NL / NL; RHO0 = RJ * FL_ / math.tan(math.pi / 4 + P0 / 2) ** NL


def ruta(lat, lon):
    rho = RJ * FL_ / math.tan(math.pi / 4 + lat * RAD / 2) ** NL; th = NL * (lon - 15) * RAD
    return (rho * math.sin(th) + 1060084.0) / 2500.0, (RHO0 - rho * math.cos(th) + 1332517.9) / 2500.0


# =============================================================== 1) METAR/SPECI
def metar():
    ids = ",".join(f[0] for f in FLYG); tim = int((NU - FRAN).total_seconds() / 3600) + 2
    d = hamta(f"https://aviationweather.gov/api/data/metar?ids={ids}&hours={tim}&format=json")
    lista = [m for m in (json.loads(d) if d else []) if FRAN.timestamp() - 1800 <= m.get("obsTime", 0) <= TILL.timestamp()]
    lista.sort(key=lambda m: (m.get("icaoId"), m.get("obsTime")))
    with open(os.path.join(UT, "metar.txt"), "w", encoding="utf-8") as f:
        f.write(f"METAR/SPECI {FRAN:%d/%m %H}Z–{min(NU, TILL):%H:%M}Z (aviationweather.gov), hämtat {NU:%H:%MZ}\n")
        sist = ""
        for m in lista:
            if m["icaoId"] != sist: f.write("\n"); sist = m["icaoId"]
            f.write(m.get("rawOb", "") + "\n")
    logg(f"METAR: {len(lista)} st")
    return lista


VXKL = [("FZ", "#dc2626", "underkylt (FZRA/FZDZ/FZFG)"), ("PL", "#f97316", "iskorn/ishagel (PL/GS/IC)"), ("UP", "#a855f7", "okänd nederbörd (UP)"),
        ("RA", "#16a34a", "regn/duggregn"), ("SN", "#2563eb", "snö/snöblandat"), ("FG", "#eab308", "dimma/dis"), ("", "#e5e7eb", "inget väder")]


def vxklass(raw):
    w = " " + raw.split(" RMK")[0] + " "
    if re.search(r" [-+]?(VC)?FZ(RA|DZ|UP|FG)", w): return 0
    if re.search(r" [-+]?(PL|GS|IC)\b|[-+]?[A-Z]*PL\b", w): return 1
    if re.search(r" [-+]?UP\b", w): return 2
    if re.search(r" [-+]?(SH)?(RA|DZ)\b", w) and not re.search(r"(RA|DZ)SN|SN(RA|DZ)", w): return 3
    if re.search(r" [-+]?(SH|BL|DR)?(SN|SG|RASN|SNRA)\b", w): return 4
    if re.search(r" (BR|FG|MIFG|BCFG|PRFG)\b", w): return 5
    return 6


def metar_bild(lista):
    st = [f for f in FLYG if any(m["icaoId"] == f[0] for m in lista)]
    if not st: return None
    fig, ax = plt.subplots(figsize=(14, 0.42 * len(st) + 1.8), dpi=110)
    t1 = min(NU, TILL)
    for r, (icao, namn, *_x) in enumerate(st):
        ms = [m for m in lista if m["icaoId"] == icao]
        for k, m in enumerate(ms):
            t = datetime.fromtimestamp(m["obsTime"], timezone.utc); tn = datetime.fromtimestamp(ms[k + 1]["obsTime"], timezone.utc) if k + 1 < len(ms) else min(t + timedelta(minutes=30), t1)
            kl = vxklass(m.get("rawOb", "")); ax.barh(r, (tn - t).total_seconds() / 86400, left=mdates.date2num(t), height=0.8, color=VXKL[kl][1], edgecolor="white", linewidth=0.5)
            tmp = m.get("temp");
            if tmp is not None and t.minute in (20, 50, 0, 30) and (t.minute in (20, 50) or k % 2 == 0):
                ax.text(mdates.date2num(t) + 0.004, r, f"{tmp:+.0f}", fontsize=6.5, va="center", color="#111" if kl in (5, 6) else "white")
    ax.set_yticks(range(len(st))); ax.set_yticklabels([f"{a} {b}" for a, b, *_ in st], fontsize=8); ax.invert_yaxis()
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%H:%MZ", tz=timezone.utc)); ax.xaxis.set_major_locator(mdates.HourLocator(interval=1, tz=timezone.utc))
    ax.set_xlim(mdates.date2num(FRAN), mdates.date2num(t1)); ax.grid(axis="x", color="#ccc", lw=0.5)
    ax.set_title(f"METAR/SPECI – väder per flygplats {FRAN:%d/%m %H}Z–{t1:%H:%M}Z (siffra = temperatur °C)", fontsize=11)
    from matplotlib.patches import Patch
    ax.legend(handles=[Patch(color=c, label=n) for _, c, n in VXKL], loc="upper center", bbox_to_anchor=(0.5, -0.06), ncol=4, fontsize=8, frameon=False)
    fig.tight_layout(); fil = "metar_tidslinje.png"; fig.savefig(os.path.join(UT, fil)); plt.close(fig); return fil


def metar_fz_lista(lista):
    ut = [m["rawOb"] for m in lista if vxklass(m.get("rawOb", "")) in (0, 1, 2)]
    with open(os.path.join(UT, "metar_underkylt.txt"), "w", encoding="utf-8") as f:
        f.write(f"METAR/SPECI med underkylt, iskorn eller okänd nederbörd ({len(ut)} st)\n\n" + "\n".join(ut) + "\n")
    return ut


# =============================================================== 2) TAF, SIGMET, AIRMET
def taf_sigmet():
    ids = ",".join(f[0] for f in FLYG)
    taf = hamta(f"https://aviationweather.gov/api/data/taf?ids={ids}&format=raw") or ""
    with open(os.path.join(UT, "taf.txt"), "w", encoding="utf-8") as f: f.write(f"TAF (aviationweather.gov), hämtat {NU:%H:%MZ}\n\n" + taf)
    d = hamta("https://aviationweather.gov/api/data/isigmet?format=json&hazard=ice") or "[]"
    alla = json.loads(d) if d.strip().startswith("[") else []
    d2 = hamta("https://aviationweather.gov/api/data/isigmet?format=json") or "[]"
    alla2 = json.loads(d2) if d2.strip().startswith("[") else []
    fir = ("ESAA", "EFIN", "ENOR", "ENOB", "ULMM", "ULLL")
    rel = [s for s in alla + alla2 if (s.get("firId") or "") in fir]
    sett, uts = set(), []
    for s in rel:
        k = s.get("rawSigmet", "")[:200]
        if k in sett: continue
        sett.add(k); uts.append(s)
    # spara även tidigare hämtade (SIGMET försvinner när de gått ut)
    gam = []
    r = subprocess.run(["true"]) if os.environ.get("TORR") else subprocess.run(["aws", "s3", "cp", R2 + "sigmet.json", os.path.join(UT, "sigmet_gammal.json"), "--endpoint-url", E, "--only-show-errors"], capture_output=True)
    if r.returncode == 0:
        try: gam = json.load(open(os.path.join(UT, "sigmet_gammal.json"), encoding="utf-8"))
        except Exception: gam = []
    for s in gam:
        if s.get("rawSigmet", "")[:200] not in sett: uts.append(s); sett.add(s.get("rawSigmet", "")[:200])
    json.dump(uts, open(os.path.join(UT, "sigmet.json"), "w", encoding="utf-8"), ensure_ascii=False)
    with open(os.path.join(UT, "sigmet.txt"), "w", encoding="utf-8") as f:
        f.write(f"SIGMET för ESAA, EFIN, ENOR, ULMM (aviationweather.gov, internationella SIGMET), samlade under dagen, senast {NU:%H:%MZ}\n\n")
        for s in sorted(uts, key=lambda x: x.get("validTimeFrom", 0)): f.write((s.get("rawSigmet") or "").strip() + "\n\n")
    logg(f"SIGMET: {len(uts)} st ({sum(1 for s in uts if 'ICE' in (s.get('hazard') or '') or 'ICE' in (s.get('rawSigmet') or ''))} isbildning)")
    return uts


def sigmet_bild(uts):
    ice = [s for s in uts if "ICE" in (s.get("hazard") or "") or " ICE" in (s.get("rawSigmet") or "") or "FZRA" in (s.get("rawSigmet") or "")]
    if not ice: return None
    fig, ax = plt.subplots(figsize=(8, 8), dpi=110)
    kust()
    for s in ice:
        for k in (s.get("coords") or []):
            pass
        pol = s.get("coords") or []
        if isinstance(pol, list) and pol and isinstance(pol[0], dict):
            xs = [p.get("lon") for p in pol]; ys = [p.get("lat") for p in pol]
            ax.fill(xs, ys, alpha=0.25, color="#dc2626"); ax.plot(xs, ys, color="#dc2626", lw=1.2)
            lab = f"{s.get('firId')} {s.get('seriesId','')} FL{s.get('base') or ''}-{s.get('top') or ''}"
            ax.text(np.mean(xs), np.mean(ys), lab.replace("FL-", "FL?-"), fontsize=7, ha="center")
    for icao, namn, la, lo in FLYG: ax.plot(lo, la, "k.", ms=3); ax.text(lo + 0.15, la, icao, fontsize=6)
    ax.set_xlim(10, 33); ax.set_ylim(62, 71.5); ax.set_aspect(1 / math.cos(66 * RAD))
    ax.set_title("SIGMET isbildning (ICE/FZRA) under dagen", fontsize=11)
    fig.tight_layout(); fil = "sigmet_karta.png"; fig.savefig(os.path.join(UT, fil)); plt.close(fig); return fil


KUST = None
def kust():
    """Enkel kustlinje från sidans kartfil (karta.json i repot), annars inget."""
    global KUST
    ax = plt.gca()
    if KUST is None:
        KUST = []
        try:
            k = json.load(open("karta.json", encoding="utf-8"))
            for nyck in ("land", "sjo", "grans"):
                d = k.get(nyck) or ""
                for del_ in re.split(r"(?=M)", d):
                    tal = [float(x) for x in re.findall(r"-?\d+\.?\d*", del_)]
                    if len(tal) < 4: continue
                    xs, ys = np.array(tal[0::2]), np.array(tal[1::2])
                    if len(xs) != len(ys): continue
                    lat, lon = fran_ruta(xs, 1068 - ys)
                    KUST.append((lon, lat, nyck))
        except Exception as e: logg("  kust:", e)
    for lon, lat, nyck in KUST: ax.plot(lon, lat, color="#94a3b8" if nyck != "grans" else "#cbd5e1", lw=0.6)


def fran_ruta(fx, fy):
    x = fx * 2500.0 - 1060084.0; dy = RHO0 - (fy * 2500.0 - 1332517.9)
    rho = np.sign(NL) * np.sqrt(x * x + dy * dy); th = np.arctan2(x, dy)
    return (2 * np.arctan((RJ * FL_ / rho) ** (1 / NL)) - math.pi / 2) / RAD, 15 + th / NL / RAD


# =============================================================== 3) varningar
def varningar():
    rader = []
    d = hamta("https://opendata-download-warnings.smhi.se/ibww/api/version/1/warning.json")
    if d:
        try:
            for w in json.loads(d):
                for a in w.get("warningAreas", []):
                    omr = ", ".join(x.get("sv", "") for x in (a.get("affectedAreas") or []) if isinstance(x, dict)) or a.get("areaName", {}).get("sv", "")
                    if not re.search(r"Norrbotten|Västerbotten|Lappland|Bottenviken|Norra Kvarken|fjäll", omr + json.dumps(a, ensure_ascii=False)[:2000], re.I): continue
                    typ = (w.get("event") or {}).get("sv", "") or (a.get("eventDescription") or {}).get("sv", "")
                    niva = (a.get("warningLevel") or {}).get("sv", "")
                    txt = " ".join((x.get("text") or {}).get("sv", "") for x in (a.get("descriptions") or []))
                    rader.append(f"SMHI {niva}: {typ} – {omr} ({a.get('approximateStart', '')}–{a.get('approximateEnd', '')}) {txt}".strip())
        except Exception as e: logg("  smhi-varningar:", e)
    d = hamta("https://alerts.fmi.fi/cap/feed/atom_sv-FI.xml")
    if d:
        for t, s in re.findall(r"<entry>.*?<title>(.*?)</title>.*?<summary[^>]*>(.*?)</summary>", d, re.S)[:80]:
            if re.search(r"Lappland|Norra Österbotten|Kajanaland|halk|is|frys", t + s, re.I): rader.append("FMI: " + re.sub(r"<[^>]+>", "", t).strip() + " – " + re.sub(r"<[^>]+>|&lt;.*?&gt;", "", s).strip()[:300])
    with open(os.path.join(UT, "varningar.txt"), "w", encoding="utf-8") as f:
        f.write(f"Varningar (SMHI öppna data, FMI CAP), hämtat {NU:%H:%MZ}\n\n" + ("\n\n".join(rader) if rader else "Inga varningar hittades för området.") + "\n")
    logg(f"Varningar: {len(rader)}")
    return rader


# =============================================================== 4) sonderingar
FMISID = {"02836": 101932}   # Sodankylä Tähtelä - FMI öppna data har sonderingen direkt (Wyoming är ofta överbelastad)


def fmi_sond(stn, t):
    if stn not in FMISID: return None
    d = hamta(f"https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::observations::weather::sounding::multipointcoverage"
              f"&fmisid={FMISID[stn]}&starttime={(t - timedelta(minutes=70)):%Y-%m-%dT%H:%M:%SZ}&endtime={(t + timedelta(minutes=30)):%Y-%m-%dT%H:%M:%SZ}", 90, forsok=2)
    if not d or "<gmlcov:positions>" not in d: return None
    P = re.search(r"<gmlcov:positions>(.*?)</gmlcov:positions>", d, re.S).group(1); V = re.search(r"<gml:doubleOrNilReasonTupleList>(.*?)</gml:doubleOrNilReasonTupleList>", d, re.S).group(1)
    pl = [l.split() for l in P.strip().splitlines() if l.strip()]; vl = [l.split() for l in V.strip().splitlines() if len(l.split()) == 7][:len(pl)]
    rad = []
    for po, v in zip(pl, vl):   # fält: tryck, vind m/s, riktning, T, Td, RH, ...
        try:
            f = [float(x) for x in v]
            if all(math.isfinite(x) for x in (f[0], f[3])): rad.append((f[0], float(po[2]), f[3], f[4] if math.isfinite(f[4]) else None, f[5], f[2], f[1] * 1.944))
        except Exception: pass
    return rad[::5] if len(rad) > 400 else (rad or None)


def wyoming(stn, t):
    url = ("https://weather.uwyo.edu/wsgi/sounding?datetime=" + urllib.parse.quote(t.strftime("%Y-%m-%d %H:%M:%S")) + f"&id={stn}&src=UNKNOWN&type=TEXT:LIST")
    d = hamta(url, 45, forsok=1)
    if not d or "PRES" not in d:
        url = (f"https://weather.uwyo.edu/cgi-bin/sounding?region=europe&TYPE=TEXT%3ALIST&YEAR={t:%Y}&MONTH={t:%m}&FROM={t:%d%H}&TO={t:%d%H}&STNM={stn}")
        d = hamta(url, 45, forsok=1)
    if not d or "PRES" not in d: return None
    rad = []
    for ln in re.sub(r"<[^>]+>", "", d).splitlines():
        p = ln.split()
        if len(p) >= 4 and re.match(r"^\d+(\.\d+)?$", p[0]) and len(ln) > 40:
            try:
                f = [ln[i:i + 7].strip() for i in range(0, 77, 7)]
                P, H, T, Td = float(f[0]), float(f[1]) if f[1] else None, float(f[2]) if f[2] else None, float(f[3]) if f[3] else None
                rh = float(f[4]) if f[4] else None
                drct = float(f[6]) if len(f) > 6 and f[6] else None; sknt = float(f[7]) if len(f) > 7 and f[7] else None
                if H is not None and T is not None: rad.append((P, H, T, Td, rh, drct, sknt))
            except Exception: pass
    return rad or None


def sond_bild(stn, namn, t, rad, modell=None):
    rad = [r for r in rad if r[1] <= 7000]
    if len(rad) < 5: return None
    H = np.array([r[1] for r in rad]); T = np.array([r[2] for r in rad]); Td = np.array([r[3] if r[3] is not None else np.nan for r in rad])
    ft = (H - H[0]) * 3.2808
    fig, ax = plt.subplots(figsize=(6.2, 7.5), dpi=110)
    ax.axvspan(-40, 0, color="#eff6ff"); ax.axvline(0, color="#2563eb", lw=1.2)
    for k in range(1, len(T)):   # varma skikt (> 0 °C) ovanför minusgrader = smältskikt -> underkylt regn under
        if T[k] > 0 and np.any(T[:k] < 0): ax.axhspan(ft[k - 1], ft[k], color="#fecaca", alpha=0.6, lw=0)
    ax.plot(T, ft, color="#dc2626", lw=2, label="temperatur"); ax.plot(Td, ft, color="#16a34a", lw=1.5, label="daggpunkt")
    if modell is not None:
        ax.plot(modell[1], modell[0], color="#dc2626", lw=1, ls="--", label="MEPS temperatur"); ax.plot(modell[2], modell[0], color="#16a34a", lw=1, ls="--", label="MEPS daggpunkt")
    ax.set_ylim(0, 20000); ax.set_xlim(-30, 10); ax.set_ylabel("fot över marken"); ax.set_xlabel("°C"); ax.grid(color="#ddd", lw=0.5)
    for fl in range(0, 21000, 5000): ax.text(9.6, fl + 150, f"FL{int((fl + H[0] * 3.28) / 100):03d}", fontsize=7, ha="right", color="#64748b")
    ax.set_title(f"Sondering {namn} ({stn}) {t:%d/%m %H}Z\nrött fält = plusgrader ovanför minusgrader (smältskikt)", fontsize=10)
    ax.legend(fontsize=8, loc="lower left")
    fig.tight_layout(); fil = f"sond_{stn}_{t:%H}.png"; fig.savefig(os.path.join(UT, fil)); plt.close(fig); return fil


def sonderingar():
    ut = []
    for t in [datetime(2026, 12, 2, 0, tzinfo=timezone.utc), datetime(2026, 12, 2, 6, tzinfo=timezone.utc), datetime(2026, 12, 2, 12, tzinfo=timezone.utc), datetime(2026, 12, 2, 18, tzinfo=timezone.utc)]:
        if t > NU - timedelta(minutes=80): continue
        for stn, namn in SOND:
            rad = fmi_sond(stn, t) or wyoming(stn, t)
            gam = os.path.join(UT, f"sond_{stn}_{t:%H}.txt")
            if not rad and os.path.exists(gam):   # Wyoming svarar inte alltid - använd den som hämtades förra gången
                rad = [tuple(None if x == "" else float(x) for x in (ln.split(" ") + [""] * 7)[:7]) for ln in open(gam, encoding="utf-8").read().splitlines()[2:] if ln.strip()]
                rad = [r for r in rad if r[1] is not None and r[2] is not None]; logg(f"  sondering {stn} {t:%H}Z från förra hämtningen")
            if not rad: logg(f"  sondering {stn} {t:%H}Z saknas"); continue
            with open(os.path.join(UT, f"sond_{stn}_{t:%H}.txt"), "w", encoding="utf-8") as f:
                f.write(f"{namn} {stn} {t:%Y-%m-%d %H}Z (University of Wyoming)\nPRES HGHT TEMP DWPT RELH DRCT SKNT\n" + "\n".join(" ".join("" if v is None else f"{v:g}" for v in r) for r in rad))
            fil = sond_bild(stn, namn, t, rad)
            if fil: ut.append({"fil": fil, "stn": stn, "namn": namn, "tid": t.strftime("%H"), "varm": smaltskikt(rad)})
            logg(f"  sondering {namn} {t:%H}Z: {len(rad)} nivåer, smältskikt {smaltskikt(rad)}")
    return ut


def smaltskikt(rad):
    """Plusgradsskikt ovanför ett minusgradsskikt (fot över marken) + varmaste temperaturen där."""
    H0 = rad[0][1]; ut = []; under = False; i = 0
    while i < len(rad):
        if rad[i][2] < 0: under = True
        if under and rad[i][2] > 0:
            j = i
            while j < len(rad) and rad[j][2] > 0: j += 1
            ut.append((round((rad[i][1] - H0) * 3.28), round((rad[j - 1][1] - H0) * 3.28), max(r[2] for r in rad[i:j]))); i = j; continue
        i += 1
    return ut


# =============================================================== 5) MEPS tid-höjd per flygplats
def meps_korning():
    kat = hamta("https://thredds.met.no/thredds/catalog/mepslatest/catalog.xml", 60) or ""
    k = sorted(set(re.findall(r"meps_det_2_5km_(\d{8}T\d{2})Z\.ncml", kat)))
    # senaste körning som startat före FRAN + 3 h räcker till hela perioden; ta senaste tillgängliga
    return k[-1] + "Z" if k else None


def meps_profil(kor, icao, lat, lon, n0, n1, L0=20):
    fx, fy = ruta(lat, lon); ix, iy = int(round(fx)), int(round(fy))
    bas = f"https://thredds.met.no/thredds/dodsC/mepslatest/meps_det_2_5km_{kor}.ncml.ascii?"
    def var(v, niv=True):
        q = f"{v}[{n0}:1:{n1}]" + (f"[{L0}:1:64]" if niv else "[0]") + f"[{iy}][{ix}]"
        d = hamta(bas + q.replace("[", "%5B").replace("]", "%5D"), 300)
        if not d: return None
        tal = [float(x) for rad in re.findall(r"\],\s*(.*)", d.split(v + "." + v)[-1] if (v + "." + v) in d else d.split("\n", 2)[-1]) for x in rad.split(",") if x.strip()]
        return np.array(tal)
    nt = n1 - n0 + 1; nl = 65 - L0; ut = {}
    for v in ["air_temperature_ml", "specific_humidity_ml", "mass_fraction_of_cloud_condensed_water_in_air_ml", "mass_fraction_of_rain_in_air_ml",
              "mass_fraction_of_snow_in_air_ml", "mass_fraction_of_graupel_in_air_ml", "mass_fraction_of_cloud_ice_in_air_ml"]:
        a = var(v)
        if a is None or a.size != nt * nl: logg(f"  {icao} {v}: fel storlek {None if a is None else a.size}"); return None
        ut[v] = a.reshape(nt, nl)
    ps = var("surface_air_pressure", False); zs = var("surface_geopotential", False)
    if ps is None: return None
    ut["ps"] = ps[:nt]; ut["zs"] = zs[:nt] / 9.81 if zs is not None else np.zeros(nt)
    return ut


AB = None
def meps_ab(kor):
    global AB
    if AB is None:
        d = hamta(f"https://thredds.met.no/thredds/dodsC/mepslatest/meps_det_2_5km_{kor}.ncml.ascii?ap,b", 120) or ""
        def les(n):
            del_ = d.split(n + "[65]")[1].split("\n\n")[0] if (n + "[65]") in d else ""
            return np.array([float(x) for x in del_.replace("\n", ",").split(",") if re.match(r"^\s*-?[\d.eE+-]+\s*$", x)])
        AB = (les("ap"), les("b"))
    return AB


def hojd_ft(P, T, q, ps):
    """Höjd över marken (ft) i varje nivå (nl, uppifrån) ur hypsometriska formeln."""
    Tv = T * (1 + 0.61 * q); nl = len(P); z = np.zeros(nl); pu, zu = ps, 0.0
    for k in range(nl - 1, -1, -1):
        z[k] = zu + 287.0 * Tv[k] / 9.81 * math.log(pu / P[k]); pu, zu = P[k], z[k]
    return z * 3.2808


def meps_bild(icao, namn, kor, n0, d, L0=20):
    ap, b = meps_ab(kor); ap, b = ap[L0:], b[L0:]
    t0 = datetime.strptime(kor, "%Y%m%dT%HZ").replace(tzinfo=timezone.utc); nt = d["air_temperature_ml"].shape[0]
    tider = [t0 + timedelta(hours=n0 + i) for i in range(nt)]
    Z = np.zeros_like(d["air_temperature_ml"])
    for i in range(nt):
        P = ap + b * d["ps"][i]; Z[i] = hojd_ft(P, d["air_temperature_ml"][i], d["specific_humidity_ml"][i], d["ps"][i])
    T = d["air_temperature_ml"] - 273.15; qc = d["mass_fraction_of_cloud_condensed_water_in_air_ml"] * 1000; qr = d["mass_fraction_of_rain_in_air_ml"] * 1000
    qs = (d["mass_fraction_of_snow_in_air_ml"] + d["mass_fraction_of_graupel_in_air_ml"]) * 1000
    X = np.array([mdates.date2num(t) for t in tider])[:, None] * np.ones_like(T)
    fig, ax = plt.subplots(figsize=(11, 6), dpi=110)
    slw = np.where(T < 0, qc + qr, 0)   # underkylt vatten (molndroppar + regn) g/kg
    cs = ax.contourf(X, Z, slw, levels=[0.02, 0.05, 0.1, 0.2, 0.4, 0.8], cmap=ListedColormap(["#dbeafe", "#93c5fd", "#3b82f6", "#1d4ed8", "#1e3a8a"]), extend="max")
    fig.colorbar(cs, ax=ax, pad=0.01, label="underkylt vatten (moln + regn) g/kg")
    ax.contourf(X, Z, np.where((T < 0) & (qr > 0.01), 1, 0), levels=[0.5, 1.5], colors="none", hatches=["////"])
    ax.contour(X, Z, np.where(T >= 0, qr, 0), levels=[0.02], colors="#16a34a", linewidths=1.2)
    c = ax.contour(X, Z, T, levels=list(range(-30, 11, 5)), colors="#475569", linewidths=0.7)
    ax.clabel(c, fontsize=7, fmt="%d")
    ax.contour(X, Z, T, levels=[0], colors="#dc2626", linewidths=2.2)
    ax.contour(X, Z, qs, levels=[0.05], colors="#9333ea", linewidths=0.8, linestyles="dotted")
    ax.set_ylim(0, 18000); ax.set_ylabel("fot över marken")
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m %HZ", tz=timezone.utc)); ax.xaxis.set_major_locator(mdates.HourLocator(interval=3, tz=timezone.utc))
    ax.axvspan(mdates.date2num(datetime(2026, 12, 2, 9, tzinfo=timezone.utc)), mdates.date2num(datetime(2026, 12, 2, 18, tzinfo=timezone.utc)), color="#fef9c3", alpha=0.35, zorder=0)
    ax.set_title(f"MEPS {kor} – {namn} ({icao}): temperatur (röd = 0 °C), underkylt vatten (blått), regn under 0 °C (streckat),\n"
                 f"regn över 0 °C (grön kontur), snö/graupel (lila prickad). Gult = 09–18Z", fontsize=9.5)
    ax.grid(color="#e5e7eb", lw=0.5)
    fig.tight_layout(); fil = f"meps_{icao}.png"; fig.savefig(os.path.join(UT, fil)); plt.close(fig)
    # sammanfattning: högsta underkylda vatten 09-18Z och nivå, smältskikt
    s = {"icao": icao, "max_slw": 0, "fot": None, "smalt": []}
    for i, t in enumerate(tider):
        if not (9 <= t.hour <= 18 and t.day == 2): continue
        k = int(np.argmax(slw[i]));
        if slw[i, k] > s["max_slw"]: s.update(max_slw=round(float(slw[i, k]), 2), fot=int(Z[i, k]), tid=t.strftime("%HZ"))
        Ti, Zi = T[i][::-1], Z[i][::-1]; under = False
        for k in range(len(Ti)):
            if Ti[k] < 0: under = True
            if under and Ti[k] > 0: s["smalt"].append((t.strftime("%HZ"), int(Zi[k]), round(float(Ti[k]), 1))); break
    return fil, s


# =============================================================== bildspel
def bildspel(bilder):
    txt = {}
    p = os.path.join("verktyg", "fall", ID + ".json")
    if os.path.exists(p): txt = json.load(open(p, encoding="utf-8"))
    spel = {"id": ID, "titel": txt.get("_titel", TITEL), "uppdaterad": NU.strftime("%Y-%m-%d %H:%MZ"), "period": f"{FRAN:%d/%m %H}Z–18Z",
            "inledning": txt.get("_inledning", ""), "kallor": "METAR/TAF/SIGMET: aviationweather.gov · Sonderingar: University of Wyoming · MEPS: MET Norway (thredds), CC BY 4.0 · Varningar: SMHI, FMI",
            "bilder": [], "filer": []}
    for b in bilder:
        b = dict(b); t = txt.get(b["id"])
        if isinstance(t, dict): b.update({k: v for k, v in t.items() if v})
        elif isinstance(t, str): b["text"] = t
        spel["bilder"].append(b)
    for k, v in txt.items():   # textbilder utan figur (t.ex. sammanfattning) - nycklar som börjar med "text_"
        if k.startswith("text_") and isinstance(v, dict): spel["bilder"].insert(v.get("plats", len(spel["bilder"])), {"id": k, "rubrik": v.get("rubrik", ""), "text": v.get("text", "")})
    spel["filer"] = sorted(f for f in os.listdir(UT) if f.endswith(".txt"))
    json.dump(spel, open(os.path.join(UT, "bildspel.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def main():
    bilder = []
    lista = metar(); fz = metar_fz_lista(lista)
    f = metar_bild(lista)
    if f: bilder.append({"id": "metar", "fil": f, "rubrik": "Observationer: väder per flygplats", "auto": f"{len(fz)} METAR/SPECI med underkylt, iskorn eller okänd nederbörd (lista i metar_underkylt.txt)."})
    uts = taf_sigmet(); f = sigmet_bild(uts)
    if f: bilder.append({"id": "sigmet", "fil": f, "rubrik": "SIGMET för isbildning", "auto": f"{len(uts)} SIGMET i ESAA/EFIN/ENOR/ULMM under dagen (text i sigmet.txt)."})
    varningar()
    for s in sonderingar():
        v = "; ".join(f"{a}–{b} ft, max {c:+.1f} °C" for a, b, c in s["varm"]) or "inget smältskikt"
        bilder.append({"id": f"sond_{s['stn']}_{s['tid']}", "fil": s["fil"], "rubrik": f"Sondering {s['namn']} {s['tid']}Z", "auto": "Smältskikt: " + v})
    kor = meps_korning(); logg("MEPS-körning:", kor)
    if kor:
        t0 = datetime.strptime(kor, "%Y%m%dT%HZ").replace(tzinfo=timezone.utc)
        n0 = max(0, int((FRAN - t0).total_seconds() // 3600)); n1 = min(66, int((TILL - t0).total_seconds() // 3600))
        sam = []
        for icao in PROFILPUNKTER:
            fl = next(x for x in FLYG if x[0] == icao)
            d = meps_profil(kor, icao, fl[2], fl[3], n0, n1)
            if d is None: continue
            fil, s = meps_bild(icao, fl[1], kor, n0, d); sam.append(s)
            sm = ", ".join(f"{a} {b} ft {c:+.1f} °C" for a, b, c in s["smalt"][:4]) or "inget"
            bilder.append({"id": f"meps_{icao}", "fil": fil, "rubrik": f"MEPS tid–höjd {fl[1]} ({icao})", "auto": f"MEPS {kor}: mest underkylt vatten 09–18Z {s['max_slw']} g/kg på {s['fot']} ft ({s.get('tid', '')}). Smältskikt: {sm}."})
            logg(f"  MEPS {icao}: {s}")
        json.dump(sam, open(os.path.join(UT, "meps_sammanfattning.json"), "w", encoding="utf-8"), ensure_ascii=False)
    # MEPS-bilder som inte gick att göra om (thredds nere) - använd förra körningens bilder
    gjorda = {b["id"] for b in bilder}
    for icao in PROFILPUNKTER:
        if f"meps_{icao}" not in gjorda and os.path.exists(os.path.join(UT, f"meps_{icao}.png")):
            fl = next(x for x in FLYG if x[0] == icao); bilder.append({"id": f"meps_{icao}", "fil": f"meps_{icao}.png", "rubrik": f"MEPS tid–höjd {fl[1]} ({icao})", "auto": "Från tidigare insamling."})
    # skärmbilder från sidan (fall_bilder.py) läggs i samma mapp före uppladdning
    for fil in sorted(os.listdir(UT)):
        if fil.startswith("sida_") and fil.endswith(".png"):
            m = json.load(open(os.path.join(UT, fil[:-4] + ".json"), encoding="utf-8")) if os.path.exists(os.path.join(UT, fil[:-4] + ".json")) else {}
            bilder.append({"id": fil[:-4], "fil": fil, "rubrik": m.get("rubrik", fil), "auto": m.get("auto", "")})
    ordning = {"metar": 1, "sigmet": 2, "sida_rad": 3, "sida_sat": 4, "sond_": 5, "meps_": 6, "sida_m0": 7}
    bilder.sort(key=lambda b: next((v for k, v in ordning.items() if b["id"].startswith(k)), 9))
    with open(os.path.join(UT, "logg.txt"), "w", encoding="utf-8") as f: f.write("\n".join(LOGG))
    bildspel(bilder)
    if os.environ.get("TORR"): logg("TORR: laddar inte upp"); return
    # upp till R2 + fall/index.json
    r = subprocess.run(["aws", "s3", "sync", UT, R2, "--endpoint-url", E, "--only-show-errors", "--exclude", "*_gammal.json"], capture_output=True, text=True); logg("upp:", r.returncode, r.stderr[:300])
    idx = {"fall": []}
    if subprocess.run(["aws", "s3", "cp", "s3://modelltittaren-data/fall/index.json", "ut/fall_index.json", "--endpoint-url", E, "--only-show-errors"], capture_output=True).returncode == 0:
        try: idx = json.load(open("ut/fall_index.json", encoding="utf-8"))
        except Exception: pass
    idx["fall"] = [x for x in idx.get("fall", []) if x.get("id") != ID] + [{"id": ID, "titel": TITEL, "datum": FRAN.strftime("%Y-%m-%d"), "uppdaterad": NU.strftime("%Y-%m-%d %H:%MZ")}]
    json.dump(idx, open("ut/fall_index.json", "w", encoding="utf-8"), ensure_ascii=False)
    subprocess.run(["aws", "s3", "cp", "ut/fall_index.json", "s3://modelltittaren-data/fall/index.json", "--endpoint-url", E, "--only-show-errors", "--content-type", "application/json"])
    logg("Klart:", len(bilder), "bilder")


if __name__ == "__main__":
    main()
