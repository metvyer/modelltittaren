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
print("Alla prov ok" if not fel else f"{fel} prov FEL"); sys.exit(1 if fel else 0)
