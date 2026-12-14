# taf_poang.py - NYTT 30/11: enkel utvärdering av en TAF mot METAR-utfallet (för TAF-förslagen i Experiment).
# Användning: python3 verktyg/taf_poang.py "<TAF-text>" metar.txt   -> JSON på stdout
#   eller som modul: poang(taf_text, metar_lista) -> dict
# För varje METAR inom giltighetstiden byggs mängden TILLÅTNA lägen ur TAF:en: grundläget (med BECMG/FM inräknade -
# under BECMG-perioden gäller både gammalt och nytt) plus TEMPO/PROB-grupper som gäller just då. METAR räknas som träff
# per element om någon tillåten grupp har samma klass:
#   sikt:   < 800, 800-1499, 1500-2999, 3000-4999, >= 5000 m
#   tak:    (lägsta BKN/OVC/VV) < 200, 200-499, 500-999, 1000-1499, >= 1500 ft / inget tak
#   vind:   riktning inom 60° (om båda >= 10 kt) och styrka inom 10 kt; by räknas som miss om METAR har by >= 25 kt
#           och ingen tillåten grupp har by inom 10 kt
#   väder:  nederbörd ja/nej och dimma/dis (FG/BR) ja/nej
# Dessutom: "för optimistisk" (METAR sämre än alla tillåtna) och "för pessimistisk" (bättre än alla) för sikt och tak.
# 1/12 kväll (Jakob): AMD-KOLL per METAR enligt de civila ändringskriterierna (ICAO Annex 3 / EU 2017/373). METAR kräver
# AMD om INGET tillåtet läge ligger i samma intervall för: tak (lägsta BKN/OVC/VV) varje 100 ft upp till 1000 ft, sedan 1500 ft (14/12 Jakob; ICAO: 100/200/500/1000/1500), sikt
# 150/350/600/800/1500/3000/5000 m, vind (medel ±10 kt, riktning ±60° vid >= 10 kt, by ±10 kt vid medel >= 15 kt) och
# betydande väder (FZ-, TS, SQ, FC, måttlig/kraftig nederbörd - början, slut eller ändrad intensitet). FEW/SCT räknas aldrig.
# Ger "amd_behov" (antal METAR), "amd_proc" (andel UTAN AMD-behov) och "amd" (lista METAR + skäl).
import re, sys, json

SIKT_K = [800, 1500, 3000, 5000]; TAK_K = [200, 500, 1000, 1500]
AMD_SIKT = [150, 350, 600, 800, 1500, 3000, 5000]; AMD_TAK = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1500]   # 14/12 (Jakob): varje jämnt 100 ft upp till 1000 ft, sedan 1500

def betydande(w):
    """Mängd av AMD-väder i en väderlista: FZ, TS, SQ, FC, NB (måttlig), NB+ (kraftig). Lätt nederbörd räknas inte."""
    ut = set()
    for x in w:
        if x.startswith("VC"): continue
        if "FZ" in x: ut.add("FZ")
        if "TS" in x: ut.add("TS")
        if "SQ" in x: ut.add("SQ")
        if "FC" in x: ut.add("FC")
        if NB.search(x.replace("SH", "")) and not x.startswith("-"): ut.add("NB+" if x.startswith("+") else "NB")
    return ut

def amd_skal(m, L):
    """Skäl till AMD för en METAR mot tillåtna lägen L (tom lista = ingen AMD)."""
    sk = []
    if "sikt" in m and klass(m["sikt"], AMD_SIKT) not in [klass(l.get("sikt", 9999), AMD_SIKT) for l in L]: sk.append("sikt")
    if klass(m["tak"], AMD_TAK) not in [klass(l.get("tak", 99999), AMD_TAK) for l in L]: sk.append("tak")
    if "ff" in m:
        ok = False
        for l in L:
            if "ff" not in l: ok = True; break
            dok = m.get("dd") is None or l.get("dd") is None or max(m["ff"], l["ff"]) < 10 or min(abs(m["dd"] - l["dd"]), 360 - abs(m["dd"] - l["dd"])) < 60
            sok = abs(m["ff"] - l["ff"]) < 10
            mg, lg = (m.get("fx") or m["ff"]), (l.get("fx") or l["ff"])
            gok = max(m["ff"], l["ff"]) < 15 or abs(mg - lg) < 10
            if dok and sok and gok: ok = True; break
        if not ok: sk.append("vind")
    if betydande(m["wx"]) not in [betydande(l.get("wx", [])) for l in L]: sk.append("väder")
    return sk
# 14/12 (Jakob "kör"): viktningen. Miss kostar per klass i avstånd (optimistisk TAF = det blev sämre, kostar mest),
# en träff som bara stämde mot en PROB-grupp räknas nästan fullt, och TEMPO/PROB som aldrig slog in ger avdrag
# (procentenheter på totalen). PROB får litet avdrag - den ska ju INTE slå in de flesta gånger; följs upp över tid.
MISS_OPT = 0.5; MISS_PES = 0.25; PROB_TRAFF = 0.9; AVDRAG_TEMPO = 10; AVDRAG_PROB = 3; GRUPP_MIN = 3
klass = lambda v, g: sum(1 for x in g if v >= x)   # 0 = sämst
NB = re.compile(r"(RA|SN|DZ|SG|PL|GR|GS|UP|SH)")

def las_grupp(tok):
    """Väderelement ur en lista token -> dict (bara de som finns)."""
    o = {}
    for t in tok:
        m = re.fullmatch(r"(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT", t)
        if m: o["dd"] = None if m.group(1) == "VRB" else int(m.group(1)); o["ff"] = int(m.group(2)); o["fx"] = int(m.group(3)) if m.group(3) else None; continue
        if t == "CAVOK": o["sikt"] = 9999; o["tak"] = 99999; o["wx"] = []; continue
        if re.fullmatch(r"\d{4}", t): o["sikt"] = int(t); continue
        m = re.fullmatch(r"(FEW|SCT|BKN|OVC|VV)(\d{3})(?:CB|TCU|///)?", t)
        if m:
            if m.group(1) in ("BKN", "OVC", "VV"): o["tak"] = min(o.get("tak", 99999), int(m.group(2)) * 100)
            else: o.setdefault("tak", 99999)
            continue
        if t in ("NSC", "SKC", "NCD", "CLR"): o["tak"] = 99999; continue
        if t == "NSW": o["wx"] = []; continue
        if re.fullmatch(r"[+-]?(VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|HZ|SQ|FC|DS|SS)+", t): o.setdefault("wx", []).append(t)
    return o

def tid(dag_tim, ref):   # "3006" -> minuter från månadens början (dag*1440 + tim*60)
    d, h = int(dag_tim[:2]), int(dag_tim[2:4]); return d * 1440 + h * 60

def las_taf(txt):
    t = txt.replace("=", " ").split()
    i = next(k for k, x in enumerate(t) if re.fullmatch(r"\d{4}/\d{4}", x)); g0, g1 = t[i].split("/")
    start, slut = tid(g0, 0), tid(g1, 0); kropp = t[i + 1:]
    grupper = []; akt = {"typ": "BAS", "fran": start, "till": slut, "tok": []}
    k = 0
    while k < len(kropp):
        x = kropp[k]
        if x in ("BECMG", "TEMPO") or x.startswith("PROB") or re.fullmatch(r"FM\d{6}", x):
            grupper.append(akt); typ = x
            if x.startswith("PROB"):
                if k + 1 < len(kropp) and kropp[k + 1] == "TEMPO": typ = x + " TEMPO"; k += 1
            if x.startswith("FM"): akt = {"typ": "FM", "fran": int(x[2:4]) * 1440 + int(x[4:6]) * 60 + int(x[6:8]), "till": slut, "tok": []}; k += 1; continue
            per = kropp[k + 1] if k + 1 < len(kropp) else ""; m = re.fullmatch(r"(\d{4})/(\d{4})", per)
            # 1/12: aldre kortform HHHH (t.ex. "BECMG 0810") direkt efter BECMG/TEMPO/PROB = period utan dag -
            # lagg till dagen fran giltighetens start (nasta dag om timmen redan passerats). Lases annars som sikt 810 m.
            if not m and re.fullmatch(r"\d{4}", per) and int(per[:2]) <= 24 and int(per[2:]) <= 24:
                d0 = start // 1440; h1, h2 = int(per[:2]), int(per[2:])
                f = d0 * 1440 + h1 * 60; f += 1440 if f < start else 0
                ti = (f // 1440) * 1440 + h2 * 60; ti += 1440 if ti <= f else 0
                akt = {"typ": typ, "fran": f, "till": ti, "tok": []}; k += 2; continue
            akt = {"typ": typ, "fran": tid(m.group(1), 0) if m else start, "till": tid(m.group(2), 0) if m else slut, "tok": []}; k += 2 if m else 1; continue
        akt["tok"].append(x); k += 1
    grupper.append(akt)
    for g in grupper: g["el"] = las_grupp(g["tok"])
    return start, slut, grupper

def tillatna(gr, t):
    """Tillåtna lägen vid minut t."""
    bas = dict(gr[0]["el"]); gamla = []
    for g in gr[1:]:
        if g["typ"] == "FM" and t >= g["fran"]: bas = dict(g["el"]); gamla = []
        if g["typ"] == "BECMG":
            if t >= g["till"]: bas = {**bas, **g["el"]}
            elif t >= g["fran"]: gamla.append(dict(bas)); bas = {**bas, **g["el"]}
    lagen = [bas] + gamla
    for g in gr[1:]:
        if (g["typ"].endswith("TEMPO") or g["typ"].startswith("PROB")) and g["fran"] <= t < g["till"]:
            lagen.append({**bas, **g["el"], "_prob": g["typ"].startswith("PROB"), "_grupp": id(g)})
    return lagen

def onodiga(taf_txt):
    """14/12 (Jakob): samma trösklar gäller för om en BECMG/TEMPO/PROB/FM-grupp ska med som för AMD. Returnerar de
    grupper som inte når något ändringskriterium mot läget före gruppen (t.ex. SCT030 BECMG BKN140) - de ska strykas."""
    start, slut, gr = las_taf(taf_txt); ut = []
    for i, g in enumerate(gr[1:], 1):
        fore = dict(tillatna(gr[:i], g["fran"])[0]); fore.setdefault("tak", 99999); fore.setdefault("wx", [])
        efter = dict(g["el"]) if g["typ"] == "FM" else {**fore, **g["el"]}
        efter.setdefault("tak", 99999); efter.setdefault("wx", [])
        if not amd_skal(efter, [fore]): ut.append((g["typ"] + " " + " ".join(g["tok"])).strip())
    return ut

def borde_cavok(taf_txt):
    """14/12 (Jakob): sikt 9999 och inga moln under 050 (eller NSC), inget väder och ingen CB/TCU -> ska skrivas CAVOK.
    Returnerar de delar (huvudväder eller grupp) som borde ha CAVOK. Bara delar som själva anger både sikt och moln."""
    start, slut, gr = las_taf(taf_txt); ut = []
    for g in gr:
        tok = g["tok"]
        if "9999" not in tok or "CAVOK" in tok: continue
        moln = [t for t in tok if re.fullmatch(r"(FEW|SCT|BKN|OVC|VV)\d{3}(CB|TCU|///)?", t)]
        nsc = any(t in ("NSC", "SKC", "NCD") for t in tok)
        if not moln and not nsc: continue
        if any(t[:2] == "VV" or t.endswith(("CB", "TCU")) or int(t[3:6]) < 50 for t in moln): continue
        if any(re.fullmatch(r"[+-]?(VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|HZ|SQ|FC|DS|SS)+", t) for t in tok): continue
        ut.append(("huvudväder" if g["typ"] == "BAS" else g["typ"]) + " " + " ".join(tok))
    return ut

def metar_tok(raa):
    """Alla grupper i en METAR efter tiden fram till trend/RMK (även RE-väder efter temperatur och tryck)."""
    t = raa.replace("=", " ").split(); i = next((k for k, x in enumerate(t) if re.fullmatch(r"\d{6}Z", x)), -1); ut = []
    for x in t[i + 1:]:
        if x in ("TEMPO", "BECMG", "NOSIG", "RMK"): break
        ut.append(x)
    return ut

def nara_traff(m, g, bas):
    """Nära träff för en TEMPO/PROB-grupp: skur/åska i närheten (VCSH, VCTS, CB/TCU, RESH/RETS), dimma i närheten eller
    i bankar (VCFG, BCFG, PRFG, MIFG, REFG), eller sikt/molnbas som gick minst en klass mot gruppen."""
    tok = metar_tok(m.get("raa", "")); gw = " ".join(g["el"].get("wx", []))
    if ("SH" in gw or "TS" in gw) and any(x in ("VCSH", "VCTS") or x.endswith(("CB", "TCU")) or (x.startswith("RE") and ("SH" in x or "TS" in x)) for x in tok): return True
    if "FG" in gw and any(x in ("VCFG", "BCFG", "PRFG", "MIFG", "REFG") for x in tok): return True
    for el, gr_, std in (("sikt", SIKT_K, 9999), ("tak", TAK_K, 99999)):
        if el not in g["el"] or el not in m: continue
        gk, bk, mk = klass(g["el"][el], gr_), klass(bas.get(el, std), gr_), klass(m[el], gr_)
        if (gk < bk and mk < bk) or (gk > bk and mk > bk): return True
    return False

def las_metar(r):
    t = r.replace("=", " ").split(); m = next((re.fullmatch(r"(\d{2})(\d{2})(\d{2})Z", x) for x in t if re.fullmatch(r"\d{6}Z", x)), None)
    if not m: return None
    i = next(k for k, x in enumerate(t) if re.fullmatch(r"\d{6}Z", x)); kropp = []
    for x in t[i + 1:]:
        if x in ("TEMPO", "BECMG", "NOSIG", "RMK") or re.fullmatch(r"M?\d{2}/M?\d{2}", x): break
        kropp.append(x)
    o = las_grupp(kropp); o.setdefault("wx", []); o.setdefault("tak", 99999)
    o["t"] = int(m.group(1)) * 1440 + int(m.group(2)) * 60 + int(m.group(3)); o["raa"] = r.strip(); return o

def poang(taf_txt, metar_rader):
    start, slut, gr = las_taf(taf_txt)
    met = [m for m in (las_metar(r) for r in metar_rader) if m and start <= m["t"] < slut]
    met.sort(key=lambda m: m["t"])
    res = {"antal": len(met), "amd_behov": 0, "amd": [], "sikt": 0, "tak": 0, "vind": 0, "vader": 0, "sikt_optimistisk": 0, "sikt_pessimistisk": 0, "tak_optimistisk": 0, "tak_pessimistisk": 0, "missar": []}
    vikt = {"sikt": 0.0, "tak": 0.0, "vind": 0.0, "vader": 0.0}; inslag = set()
    def traff_vikt(traffar):
        """1 om huvudvädret/TEMPO stämde, PROB_TRAFF om bara en PROB-grupp stämde."""
        return 1.0 if any(not l.get("_prob") for l in traffar) else PROB_TRAFF
    def avstand(mk, fk):
        """Miss viktad efter avstånd i klasser: för optimistisk TAF (det blev sämre) kostar mer än för pessimistisk."""
        d = min(abs(mk - f) for f in fk)   # riktningen räknas mot huvudvädret (fk[0]): sämre än det = TAF:en var för optimistisk
        return max(0.0, 1 - (MISS_OPT if mk < fk[0] else MISS_PES) * d)
    for m in met:
        L = tillatna(gr, m["t"]); miss = []
        if "sikt" in m:
            mk = klass(m["sikt"], SIKT_K); fk = [klass(l.get("sikt", 9999), SIKT_K) for l in L]
            tr = [l for l, f in zip(L, fk) if f == mk]
            if tr: res["sikt"] += 1; vikt["sikt"] += traff_vikt(tr); inslag.update(l["_grupp"] for l in tr if "_grupp" in l and "sikt" in l and klass(l["sikt"], SIKT_K) != fk[0])
            else: miss.append("sikt"); res["sikt_optimistisk" if mk < min(fk) else "sikt_pessimistisk"] += 1; vikt["sikt"] += avstand(mk, fk)
        else: res["sikt"] += 1; vikt["sikt"] += 1
        mk = klass(m["tak"], TAK_K); fk = [klass(l.get("tak", 99999), TAK_K) for l in L]
        tr = [l for l, f in zip(L, fk) if f == mk]
        if tr: res["tak"] += 1; vikt["tak"] += traff_vikt(tr); inslag.update(l["_grupp"] for l in tr if "_grupp" in l and "tak" in l and klass(l["tak"], TAK_K) != fk[0])
        else: miss.append("tak"); res["tak_optimistisk" if mk < min(fk) else "tak_pessimistisk"] += 1; vikt["tak"] += avstand(mk, fk)
        ok = False
        for l in L:
            if "ff" not in m or "ff" not in l: ok = True; break
            dok = m.get("dd") is None or l.get("dd") is None or m["ff"] < 10 or l["ff"] < 10 or min(abs(m["dd"] - l["dd"]), 360 - abs(m["dd"] - l["dd"])) <= 60
            sok = abs(m["ff"] - l["ff"]) <= 10
            gok = not (m.get("fx") and m["fx"] >= 25) or (l.get("fx") and abs(m["fx"] - l["fx"]) <= 10)
            if dok and sok and gok: ok = True; break
        if ok: res["vind"] += 1; vikt["vind"] += 1
        else: miss.append("vind")
        nb = lambda w: any(NB.search(x) and not x.startswith("VC") for x in w); dim = lambda w: any(re.search(r"(FG|BR)", x) and not x.startswith("VC") for x in w)
        tr = [l for l in L if nb(m["wx"]) == nb(l.get("wx", [])) and dim(m["wx"]) == dim(l.get("wx", []))]
        if tr:
            res["vader"] += 1; vikt["vader"] += traff_vikt(tr)
            bw = L[0].get("wx", []); inslag.update(l["_grupp"] for l in tr if "_grupp" in l and "wx" in l and (nb(l["wx"]), dim(l["wx"])) != (nb(bw), dim(bw)))
        else: miss.append("väder")
        if miss: res["missar"].append({"metar": m["raa"], "miss": miss})
        sk = amd_skal(m, L)
        if sk: res["amd_behov"] += 1; res["amd"].append({"metar": m["raa"], "skal": sk})
    n = max(1, len(met))
    # 14/12 (Jakob "kör"): _proc är nu viktad (avstånd, PROB-träff), _traff är gamla rena träffandelen
    for e in ("sikt", "tak", "vind", "vader"): res[e + "_traff"] = round(100 * res[e] / n); res[e + "_proc"] = round(100 * vikt[e] / n)
    res["amd_proc"] = round(100 * (len(met) - res["amd_behov"]) / n)
    # TEMPO/PROB som aldrig slog in ger avdrag - bedöms bara om minst GRUPP_MIN METAR (1,5 h) föll inom gruppens period
    # (en TAF utvärderas bara tills nästa TAF/AMD kommer, så grupper längre fram bedöms i senare TAF:ar)
    res["grupper"] = []; avdrag = 0
    # 14/12 (Jakob "kör"): nära träff räknas som inslagen - en skur eller dimma som missar banan precis var ju rätt
    for g in gr[1:]:
        if id(g) in inslag or not (g["typ"].endswith("TEMPO") or g["typ"].startswith("PROB")): continue
        for m in met:
            if g["fran"] <= m["t"] < g["till"] and nara_traff(m, g, tillatna(gr, m["t"])[0]): inslag.add(id(g)); g["_nara"] = True; break
    if met:
        for g in gr[1:]:
            if not (g["typ"].endswith("TEMPO") or g["typ"].startswith("PROB")): continue
            if sum(1 for m in met if g["fran"] <= m["t"] < g["till"]) < GRUPP_MIN: continue
            prob = g["typ"].startswith("PROB"); ja = id(g) in inslag
            res["grupper"].append({"grupp": (g["typ"] + " " + " ".join(g["tok"])).strip(), "prob": int(g["typ"][4:6]) if prob else None, "slog_in": ja, "nara": bool(g.get("_nara"))})
            if not ja: avdrag += AVDRAG_PROB if prob else AVDRAG_TEMPO
    res["avdrag_grupper"] = avdrag
    res["total_traff"] = round((res["sikt_traff"] + res["tak_traff"] + res["vind_traff"] + res["vader_traff"]) / 4)
    res["total_proc"] = max(0, round((res["sikt_proc"] + res["tak_proc"] + res["vind_proc"] + res["vader_proc"]) / 4) - avdrag)
    return res

if __name__ == "__main__":
    taf = sys.argv[1]; rader = [r for r in open(sys.argv[2]).read().splitlines() if r.strip()]
    print(json.dumps(poang(taf, rader), ensure_ascii=False, indent=1))
