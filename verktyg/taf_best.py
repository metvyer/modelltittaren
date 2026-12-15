#!/usr/bin/env python3
"""Modelltittaren - BESTÄLLD TAF (15/12, Jakob). Hjälp för det schemalagda uppdraget som skriver beställda TAF:ar
(04:45, 07:45, 10:45Z; kön ligger i D1-tabellen tafbestall via mellanservern /tafbestall).

  python3 verktyg/taf_best.py huvud ESCF        -> "TAF ESCF DDHH30Z DDHH/DDHH" (9 h från nästa 3-timmarsgräns)
  python3 verktyg/taf_best.py kolla "<taf>"      -> OK, eller en rad per fel (format, onödiga grupper, borde vara CAVOK)
Samma kontroller som esdf_taf.py spara.
"""
import sys, os
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import taf_poang, taf_kontroll
from esdf_taf import ren

def huvud(icao):
    t = datetime.now(timezone.utc); s = (t + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
    while s.hour % 3: s += timedelta(hours=1)
    e = s + timedelta(hours=9); u = s - timedelta(minutes=30)
    slut = f"{(e - timedelta(days=1)).strftime('%d')}24" if e.hour == 0 else e.strftime("%d%H")
    return f"TAF {icao.upper()} {u.strftime('%d%H%M')}Z {s.strftime('%d%H')}/{slut}"

def kolla(taf):
    taf = " ".join(taf.split()).rstrip("="); fel = taf_kontroll.kontroll(ren(taf))
    try: fel += ["gruppen '" + x + "' når inget ändringskriterium mot läget före - stryk den" for x in taf_poang.onodiga(ren(taf))]
    except Exception as x: fel.append("ändringsgrupperna gick inte att kontrollera (" + str(x)[:80] + ")")
    try: fel += ["'" + x + "' ska skrivas CAVOK (9999, inga moln under 050, inget väder)" for x in taf_poang.borde_cavok(ren(taf))]
    except Exception: pass
    return fel

if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "huvud": print(huvud(sys.argv[2]))
    elif len(sys.argv) >= 3 and sys.argv[1] == "kolla":
        f = kolla(sys.argv[2]); print("OK" if not f else "FEL:\n" + "\n".join(f)); sys.exit(1 if f else 0)
    else: print(__doc__); sys.exit(1)
