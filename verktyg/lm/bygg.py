# Lantmäteriet Topografi (CC0) -> kartlager för Modelltittaren (geo/lm.json.gz, geo/lmnamn.txt.gz)
import sys, json, gzip, sqlite3, os
sys.path.insert(0, "/tmp/lmv"); from gpkg import geom, karta
def rdp(P, tol):
    if len(P) < 3: return P
    (x1, y1), (x2, y2) = P[0], P[-1]; dx, dy = x2-x1, y2-y1; L = (dx*dx+dy*dy) ** 0.5 or 1e-9
    i, dm = 0, -1
    for k in range(1, len(P)-1):
        d = abs(dy*P[k][0]-dx*P[k][1]+x2*y1-y2*x1)/L
        if d > dm: i, dm = k, d
    if dm <= tol: return [P[0], P[-1]]
    return rdp(P[:i+1], tol)[:-1] + rdp(P[i:], tol)
def sv(R, tol, stang=False):
    d = ""
    for ring in R:
        P = [karta(x, y) for x, y in ring]
        if stang and len(P) > 4: h = len(P) // 2; P = rdp(P[:h+1], tol)[:-1] + rdp(P[h:], tol)   # sluten ring: förenkla i två halvor
        else: P = rdp(P, tol)
        if len(P) < (3 if stang else 2): continue
        d += "M" + "L".join(f"{x:.2f} {y:.2f}".replace(".00", "") for x, y in P) + ("Z" if stang else "")
    return d
def lager(fil, tab, falt, tol, stang=False, filt=None, typ=None):
    c = sqlite3.connect(fil); ut = []
    cols = [r[1] for r in c.execute(f'pragma table_info("{tab}")')]
    for row in c.execute(f'select * from "{tab}"'):
        r = dict(zip(cols, row));
        if filt and not filt(r): continue
        t, R = geom(r["geom"]); d = sv(R, tol, stang)
        if d: ut.append({"n": str(r.get(falt) or "") if falt else "", "t": (typ(r) if typ else ""), "d": d})
    return ut
ut = {}
G = {"Riksgräns": "r", "Länsgräns": "l", "Kommungräns": "k"}
ut["granser"] = lager("/tmp/lm/adm/administrativindelning_sverige.gpkg", "administrativ_grans", None, 0.08, filt=lambda r: r["objekttyp"] in G, typ=lambda r: G[r["objekttyp"]])
for extra in sys.argv[1:]:   # 1M: kommunikation, hydrografi (läggs till när de finns)
    pass
json.dump(ut, gzip.open("/tmp/lmv/lm_granser.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
# namn
K = {"Tätort": "t", "Bebyggelse": "b", "Hydrografi": "h", "Terrängnamn": "n", "Skyddad natur": "s", "Kyrka": None, "Upplysningstext": None, "Anläggningsområde/Byggnadsanläggning": "a", "Administrativ indelning": None, "Kulturhistorisk lämning": None}
c = sqlite3.connect("/tmp/lm/text/text_sverige.gpkg"); rad = []; sett = set()
for s, kat, st, g in c.execute("select textstrang, textkategori, textstorleksklass, geom from textpunkt"):
    k = K.get(kat); s = (s or "").strip()
    if not k or not s: continue
    t, R = geom(g); x, y = karta(*R[0][0]); key = (s, round(x), round(y))
    if key in sett: continue
    sett.add(key); rad.append(f"{s}|{x:.2f}|{y:.2f}|{k}|{st}")
rad.sort(key=lambda r: -int(r.split("|")[4]))
gzip.open("/tmp/lmv/lmnamn.txt.gz", "wt", encoding="utf-8").write("\n".join(rad))
print({k: len(v) for k, v in ut.items()}, len(rad), [os.path.getsize(f) for f in ("/tmp/lmv/lm_granser.json.gz", "/tmp/lmv/lmnamn.txt.gz")])
def vtyp(r):
    v = (r.get("vardvagnummer") or "")
    if v.startswith("E"): return "E"
    if r["objekttyp"] in ("Motorväg", "Mötesfri väg", "Motortrafikled") or (v.isdigit() and int(v) < 100): return "R"
    return "V"
V = lager("/tmp/lm/kom/kommunikation_sverige.gpkg", "vaglinje", "vardvagnummer", 0.06, typ=vtyp)
V += lager("/tmp/lm/kom/kommunikation_sverige.gpkg", "ralstrafik", None, 0.06, typ=lambda r: "J")
V.sort(key=lambda f: "VJRE".index(f["t"]))   # viktigast ritas sist (överst)
json.dump({"vagar": V}, gzip.open("/tmp/lmv/lm_vagar.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
A = lager("/tmp/lm/hyd/hydrografi_sverige.gpkg", "hydrolinje", None, 0.06, typ=lambda r: "A")
json.dump({"vatten": A}, gzip.open("/tmp/lmv/lm_vatten.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(V), len(A), [os.path.getsize(f) for f in ("/tmp/lmv/lm_vagar.json.gz", "/tmp/lmv/lm_vatten.json.gz")])
def slaihop(L, maxlen=60000):
    G = collections.OrderedDict()
    for f in L: G.setdefault((f["t"], f["n"]), []).append(f["d"])
    ut = []
    for (t, n), ds in G.items():
        cur = ""
        for d in ds:
            if len(cur) + len(d) > maxlen and cur: ut.append({"n": n, "t": t, "d": cur}); cur = ""
            cur += d
        if cur: ut.append({"n": n, "t": t, "d": cur})
    return ut
import collections
V2 = slaihop(V); A2 = slaihop(A); G2 = slaihop(ut["granser"])
json.dump({"vagar": V2}, gzip.open("/tmp/lmv/lm_vagar.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
json.dump({"vatten": A2}, gzip.open("/tmp/lmv/lm_vatten.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
json.dump({"granser": G2}, gzip.open("/tmp/lmv/lm_granser.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("ihop", len(V2), len(A2), len(G2))
# 16/12: sjöar (ytor) ur 1M marktäcke, objekttyp Vattenyta (hav utelämnas - kusten finns redan). Ritas under vattendragen.
S = lager("/tmp/lm/mark/mark_sverige.gpkg", "mark", None, 0.05, stang=True, filt=lambda r: r["objekttyp"] == "Vattenyta", typ=lambda r: "S")
A2 = slaihop(S, 60000) + slaihop(A)
json.dump({"vatten": A2}, gzip.open("/tmp/lmv/lm_vatten.json.gz", "wt", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("sjöar", len(S), os.path.getsize("/tmp/lmv/lm_vatten.json.gz"))
