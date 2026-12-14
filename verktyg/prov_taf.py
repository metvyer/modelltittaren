# Prov utan nät (1/12): TAF-formkontrollen och poängskriptets tolkning av ändringsgrupper.
# Körs: python3 verktyg/prov_taf.py (prov.yml vid varje push).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import taf_kontroll as K, taf_poang as T
fel = 0
def ok(namn, villkor, info=""):
    global fel
    print(("ok  " if villkor else "FEL ") + namn + ("" if villkor else " " + str(info)))
    if not villkor: fel += 1
RATT = "TAF ESCM 010500Z 0106/0115 20012KT 8000 -RA OVC006 TEMPO 0106/0110 4000 RA BR OVC004 BECMG 0110/0112 21009KT PROB30 TEMPO 0112/0115 1200 BR OVC002"
KORT = "TAF ESDF 010500Z 0106/0115 20007KT 0400 FG OVC001 BECMG 0810 2500 BR OVC003 PROB30 TEMPO 0811 0600 FG OVC001"
ok("kontroll: rätt form godkänns", K.kontroll(RATT) == [], K.kontroll(RATT))
ok("kontroll: kortform HHHH underkänns", len(K.kontroll(KORT)) == 2, K.kontroll(KORT))
ok("kontroll: period utanför giltigheten", any("utanför" in f for f in K.kontroll(RATT.replace("0112/0115", "0113/0118"))))
ok("kontroll: PROB50 underkänns", any("PROB30" in f for f in K.kontroll(RATT.replace("PROB30", "PROB50"))))
s, e, g = T.las_taf(RATT)
ok("poäng: perioder med dag", [(x["typ"], x["fran"], x["till"]) for x in g[1:]] == [("TEMPO", 1800, 2040), ("BECMG", 2040, 2160), ("PROB30 TEMPO", 2160, 2340)], g)
s, e, g = T.las_taf(KORT)
ok("poäng: kortform 0810 = 08-10Z, inte sikt 810 m", g[1]["fran"] == 1920 and g[1]["till"] == 2040 and g[1]["el"].get("sikt") == 2500, g[1])
ok("poäng: PROB30 TEMPO 0811", g[2]["typ"] == "PROB30 TEMPO" and g[2]["fran"] == 1920 and g[2]["till"] == 2100, g[2])
s, e, g = T.las_taf("TAF ESSA 302300Z 3100/0106 20010KT 9999 BKN012 BECMG 2302 OVC008")
ok("poäng: kortform över dygnsgräns (23-02Z)", g[1]["fran"] == 31 * 1440 + 23 * 60 and g[1]["till"] == 32 * 1440 + 2 * 60, g[1])
# 1/12 kväll: AMD-koll (Jakobs exempel: 500 ft med TEMPO 900 ft, det blir 1000 ft -> AMD; TEMPO 1000 klarar 1400; SCT spelar ingen roll)
A = "TAF ESDF 010500Z 0106/0115 20010KT 9999 BKN005 TEMPO 0106/0115 BKN009"
M = lambda r: ["METAR ESDF 0108" + r + " Q1020"]
ok("amd: TEMPO 900, blir OVC010 -> AMD tak", T.poang(A, M("20Z 20010KT 9999 OVC010 04/03"))["amd"][0]["skal"] == ["tak"])
ok("amd: TEMPO 1000, blir BKN014 -> ingen AMD", T.poang(A.replace("BKN009", "BKN010"), M("20Z 20010KT 9999 BKN014 04/03"))["amd_behov"] == 0)
ok("amd: SCT009 i TAF, blir SKC (tak 1500+ i båda) -> ingen AMD", T.poang("TAF ESDF 010500Z 0106/0115 20010KT 9999 SCT009", M("20Z 20010KT 9999 SKC 04/03"))["amd_behov"] == 0)
ok("amd: sikt 0400 -> 0300 passerar 350 m", T.poang("TAF ESDF 010500Z 0106/0115 20010KT 0400 FG VV001", M("20Z 20010KT 0300 FG VV001 04/03"))["amd"][0]["skal"] == ["sikt"])
ok("amd: -RA ingen AMD, RA (måttlig) start = AMD", T.poang(A, M("20Z 20010KT 9999 -RA BKN005 04/03"))["amd_behov"] == 0 and T.poang(A, M("20Z 20010KT 9999 RA BKN005 04/03"))["amd"][0]["skal"] == ["väder"])
ok("amd: vind 20010 -> 20022 (+12 kt) = AMD", T.poang(A, M("20Z 20022KT 9999 BKN005 04/03"))["amd"][0]["skal"] == ["vind"])

# 14/12 (Jakob "kör"): viktad poäng - avstånd, PROB-träff 90 %, TEMPO/PROB som aldrig slog in ger avdrag
MM = lambda r: ["METAR ESDF 15%02d%02dZ %s Q1020" % (h, mi, r) for h in range(0, 3) for mi in (20, 50)]
G = "TAF ESDF 150000Z 1500/1506 30004KT CAVOK PROB30 TEMPO 1500/1506 0300 FG VV001"
r = T.poang(G, MM("30004KT CAVOK 01/M03"))
ok("viktad: PROB som inte slog in ger 3 i avdrag", r["avdrag_grupper"] == 3 and r["total_proc"] == 97, r)
r = T.poang(G, MM("30004KT 0200 FG VV001 M01/M01"))
ok("viktad: träff bara mot PROB räknas 90 %", r["sikt_proc"] == 90 and r["total_traff"] == 100, r)
r = T.poang(G.replace("PROB30 ", ""), MM("30004KT CAVOK 01/M03"))
ok("viktad: TEMPO som inte slog in ger 10 i avdrag", r["avdrag_grupper"] == 10, r)
r = T.poang("TAF ESDF 150000Z 1500/1506 30004KT CAVOK", MM("30004KT 4000 BR BKN012 M01/M01"))
ok("viktad: en klass för optimistisk sikt = 50 %", r["sikt_proc"] == 50, r)

# 14/12: nära träff räknas som inslagen
S = "TAF ESDF 150000Z 1500/1506 30012KT 9999 BKN030 TEMPO 1500/1506 2000 SHSN BKN010"
r = T.poang(S, MM("30012KT 9999 VCSH FEW020CB BKN030 01/M03"))
ok("nära: VCSH/CB räknas som att skur-TEMPO slog in", r["avdrag_grupper"] == 0 and r["grupper"][0]["nara"], r["grupper"])
r = T.poang(S, MM("30012KT 9999 BKN030 01/M03"))
ok("nära: inget i närheten = avdrag", r["avdrag_grupper"] == 10, r["grupper"])
r = T.poang("TAF ESDF 150000Z 1500/1506 30004KT CAVOK PROB30 TEMPO 1500/1506 0300 FG VV001", MM("30004KT 9999 BCFG NSC 01/M01"))
ok("nära: BCFG räknas för dimm-PROB", r["avdrag_grupper"] == 0, r["grupper"])
r = T.poang(S.replace("BKN010", "BKN008"), MM("30012KT 9999 BKN012 01/M03"))
ok("nära: molnbas en klass mot gruppen räknas", r["avdrag_grupper"] == 0, r["grupper"])

print("Alla prov ok" if not fel else f"{fel} prov FEL"); sys.exit(1 if fel else 0)
