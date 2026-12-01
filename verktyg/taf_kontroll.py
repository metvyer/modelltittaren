# Formkontroll av ett TAF-forslag (1/12). Anvands av de schemalagda TAF-forslagen innan de sparas.
# python3 verktyg/taf_kontroll.py "TAF ESCM 010500Z 0106/0115 ..."  -> "OK" (kod 0) eller felrader (kod 1)
import re, sys

def kontroll(taf):
    fel = []
    t = taf.replace("=", " ").split()
    if len(t) < 4 or t[0] != "TAF": return ["ska börja med 'TAF <ICAO> <DDHHMM>Z <DDHH/DDHH>'"]
    if not re.fullmatch(r"[A-Z]{4}", t[1]): fel.append("ICAO saknas efter TAF: " + t[1])
    if not re.fullmatch(r"\d{6}Z", t[2]): fel.append("utfärdandetid ska vara DDHHMMZ: " + t[2])
    m = re.fullmatch(r"(\d{2})(\d{2})/(\d{2})(\d{2})", t[3])
    if not m: return fel + ["giltighet ska vara DDHH/DDHH: " + t[3]]
    mi = lambda d, h: int(d) * 1440 + int(h) * 60
    start, slut = mi(m[1], m[2]), mi(m[3], m[4])
    for k in range(4, len(t)):
        x = t[k]
        if x in ("BECMG", "TEMPO") or re.fullmatch(r"PROB(30|40)", x):
            nxt = t[k + 1] if k + 1 < len(t) else ""
            if x.startswith("PROB") and nxt == "TEMPO": continue   # perioden kommer efter TEMPO
            p = re.fullmatch(r"(\d{2})(\d{2})/(\d{2})(\d{2})", nxt)
            if not p:
                fel.append(f"'{x}' ska följas av period DDHH/DDHH (t.ex. {x} {m[1]}08/{m[1]}10), inte '{nxt}'"); continue
            f, ti = mi(p[1], p[2]), mi(p[3], p[4])
            if not (start <= f < ti <= slut): fel.append(f"perioden {nxt} ligger utanför giltigheten {t[3]} eller är baklänges")
        elif re.fullmatch(r"PROB\d+", x): fel.append("bara PROB30 eller PROB40 är tillåtet: " + x)
    if not re.search(r"(\d{3}|VRB)\d{2,3}(G\d{2,3})?KT", taf): fel.append("grundläget saknar vind (dddffKT)")
    return fel

if __name__ == "__main__":
    f = kontroll(" ".join(sys.argv[1:]))
    print("OK" if not f else "\n".join("FEL: " + x for x in f)); sys.exit(1 if f else 0)
