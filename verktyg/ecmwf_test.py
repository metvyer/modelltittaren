#!/usr/bin/env python3
# Modelltittaren - ENGÅNGSTEST (8/12, Jakob): vad ger Jakobs personliga ECMWF-konto?
# 1) who-am-i: vilket konto nyckeln hör till
# 2) en liten MARS-hämtning: IFS temperatur (param 130) på ALLA modellnivåer (1-137) för en ruta 0,2 x 0,2 grader
#    runt Arlanda, gårdagens 00Z-körning, steg 12. Svaret är några kB. Inget sparas, nyckeln skrivs aldrig ut.
# Nyckeln läses från GitHub-hemligheterna ECMWF_NYCKEL och ECMWF_EPOST (inte i repot).
import json, os, sys, urllib.request

NYCKEL, EPOST = os.environ.get("ECMWF_NYCKEL", "").strip(), os.environ.get("ECMWF_EPOST", "").strip()
URL = "https://api.ecmwf.int/v1"
if not NYCKEL or not EPOST:
    print("Hemligheterna ECMWF_NYCKEL och/eller ECMWF_EPOST saknas."); sys.exit(1)

def anrop(sokvag):
    req = urllib.request.Request(URL + sokvag, headers={"X-ECMWF-KEY": NYCKEL, "From": EPOST, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r: return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read().decode())
        except Exception: return e.code, {}

st, j = anrop("/who-am-i")
print("1) who-am-i: svar", st)
if st == 200:
    print("   konto:", j.get("uid"), "| namn:", j.get("full_name"), "| e-post stämmer:", j.get("email", "").lower() == EPOST.lower())
else:
    print("   ", j); sys.exit(1)

print("2) MARS: IFS temperatur på modellnivå 1-137, ruta vid Arlanda, gårdagens 00Z +12 h")
os.environ["ECMWF_API_URL"], os.environ["ECMWF_API_KEY"], os.environ["ECMWF_API_EMAIL"] = URL, NYCKEL, EPOST
from ecmwfapi import ECMWFService
try:
    ECMWFService("mars", url=URL, key=NYCKEL, email=EPOST).execute({
        "class": "od", "stream": "oper", "type": "fc", "expver": "1", "date": "-1", "time": "00", "step": "12",
        "levtype": "ml", "levelist": "1/to/137", "param": "130", "area": "59.75/17.8/59.55/18.0", "grid": "0.1/0.1"}, "ml_test.grib")
    print("   LYCKADES:", os.path.getsize("ml_test.grib"), "byte - kontot får hämta IFS på modellnivåer via MARS")
except Exception as e:
    print("   GICK INTE:", str(e)[:600])
