# copernicus_prov.py - ENGÅNGSPROV 12/12: fungerar Copernicus Marine-kontot, och hur ser ytsalthalten ut?
#   Hämtar ytsalthalten ("so", översta nivån, senaste dygnsmedel) ur Östersjöprodukten och skriver ut rutnät,
#   täckning, filstorlek, tid och kontrollvärden. Sparar INGENTING i repot eller R2 och ändrar inget på sidan.
#   Inloggningen kommer ur miljövariablerna COPERNICUSMARINE_SERVICE_USERNAME / _PASSWORD (GitHub-secrets,
#   JIn:s privata konto). De skrivs aldrig ut här.
import os, sys, time, logging
from datetime import datetime, timedelta, timezone
import numpy as np
import copernicusmarine as cm
import xarray as xr

PRODUKT = "BALTICSEA_ANALYSISFORECAST_PHY_003_006"
DATASET = "cmems_mod_bal_phy_anfc_P1D-m"      # dygnsmedel (kollat 12/12 med describe - kräver ingen inloggning)
UT = "/tmp/copernicus"
# Kontrollpunkter: namn, lat, lon, ungefärlig väntad ytsalthalt (psu)
PUNKTER = [("Bottenviken", 65.0, 23.0, "ca 3"), ("Bottenhavet", 62.0, 19.5, "ca 5"), ("Finska viken", 59.8, 25.0, "ca 5"),
           ("Norra Egentliga Östersjön", 58.5, 20.0, "ca 6-7"), ("Södra Östersjön", 55.5, 17.5, "ca 7-8"),
           ("Öresund", 55.8, 12.8, "ca 8-15"), ("Kattegatt", 57.0, 11.7, "ca 20-25"), ("Skagerrak", 58.2, 10.0, "ca 30+"),
           ("Nordsjön väst om Danmark", 56.5, 7.0, "ca 33-35 (om produkten når dit)")]

logging.getLogger("copernicusmarine").setLevel(logging.WARNING)   # håll loggen kort (den är publik)
if not os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME") or not os.environ.get("COPERNICUSMARINE_SERVICE_PASSWORD"):
    print("FEL: secreterna COPERNICUS_ANVANDARE / COPERNICUS_LOSEN saknas eller är tomma"); sys.exit(1)

print("copernicusmarine", cm.__version__)
t0 = time.time()
try:
    ok = cm.login(username=os.environ["COPERNICUSMARINE_SERVICE_USERNAME"], password=os.environ["COPERNICUSMARINE_SERVICE_PASSWORD"],
                  check_credentials_valid=True)
except Exception as e:
    print("FEL vid inloggning:", type(e).__name__, str(e)[:200]); sys.exit(1)
print("Inloggning:", "OK" if ok else "NEKAD (fel användarnamn eller lösenord)", "(%.1f s)" % (time.time() - t0))
if not ok: sys.exit(1)

nu = datetime.now(timezone.utc)
os.makedirs(UT, exist_ok=True)
t0 = time.time()
try:
    svar = cm.subset(dataset_id=DATASET, variables=["so"], minimum_depth=0, maximum_depth=1,
                     start_datetime=(nu - timedelta(days=2)).strftime("%Y-%m-%dT00:00:00"), end_datetime=nu.strftime("%Y-%m-%dT23:59:59"),
                     output_directory=UT, output_filename="so.nc", disable_progress_bar=True)
except Exception as e:
    print("FEL vid hämtning:", type(e).__name__, str(e)[:400]); sys.exit(1)
fil = os.path.join(UT, "so.nc")
print("Hämtning: %.1f s, fil %.2f MB" % (time.time() - t0, os.path.getsize(fil) / 1e6))

d = xr.open_dataset(fil)
print("Dimensioner:", dict(d.sizes))
la = d["latitude"].values; lo = d["longitude"].values
print("Latitud  %.3f - %.3f, steg %.4f grader (ca %.1f km)" % (la.min(), la.max(), abs(la[1] - la[0]), abs(la[1] - la[0]) * 111.2))
print("Longitud %.3f - %.3f, steg %.4f grader (ca %.1f km vid 58N)" % (lo.min(), lo.max(), abs(lo[1] - lo[0]), abs(lo[1] - lo[0]) * 111.2 * np.cos(np.radians(58))))
if "depth" in d.coords: print("Djup (m):", [round(float(x), 2) for x in np.atleast_1d(d["depth"].values)])
print("Tider:", [str(x)[:16] for x in d["time"].values])
so = d["so"]
if "depth" in so.dims: so = so.isel(depth=0)
s = so.isel(time=-1)
v = s.values
print("Senaste tiden: hav %d rutor av %d (%.0f %%), salthalt min %.2f / median %.2f / max %.2f" %
      (np.isfinite(v).sum(), v.size, 100 * np.isfinite(v).mean(), np.nanmin(v), np.nanmedian(v), np.nanmax(v)))
print("Enhet:", so.attrs.get("units"), "| namn:", so.attrs.get("long_name") or so.attrs.get("standard_name"))
print("\nKontrollpunkter (närmaste havsruta inom 0,3 grader):")
LA, LO = np.meshgrid(la, lo, indexing="ij")
for namn, pla, plo, vantat in PUNKTER:
    if not (la.min() <= pla <= la.max() and lo.min() <= plo <= lo.max()): print("  %-28s UTANFÖR produkten" % namn); continue
    a = ((LA - pla) ** 2 + ((LO - plo) * np.cos(np.radians(pla))) ** 2); a[~np.isfinite(v)] = 1e9
    i = np.unravel_index(np.argmin(a), a.shape)
    if a[i] > 0.3 ** 2: print("  %-28s ingen havsruta i närheten" % namn); continue
    print("  %-28s %5.2f   (väntat %s)   ruta %.2fN %.2fE" % (namn, v[i], vantat, LA[i], LO[i]))
# Hur mycket ändras fältet från dygn till dygn? (avgör hur ofta det behöver hämtas)
if so.sizes["time"] > 1:
    dv = np.abs(so.isel(time=-1).values - so.isel(time=-2).values)
    print("\nÄndring mellan de två senaste dygnen: median %.3f, 95 %% %.2f, max %.2f" % (np.nanmedian(dv), np.nanpercentile(dv, 95), np.nanmax(dv)))
# Hur stort blir ett glesare rutnät som en byte per ruta (0,2 psu-steg)?
for n in (2, 4, 8):
    g = v[::n, ::n]; print("Var %d:e ruta: %d x %d = %.0f kB som en byte per ruta" % (n, g.shape[0], g.shape[1], g.size / 1e3))
print("\nKlart - inget sparat.")
