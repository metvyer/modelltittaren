# S50 (1/12): NASA GIBS (lagernamn, tider, WMS-bild över Sverige) och CelesTrak (banelement) - bara läsning.
import re, urllib.request
UA = {"User-Agent": "Modelltittaren (metvyer.github.io/modelltittaren)"}
open("sida.md", "w").write("S50\n")
def get(u, t=60, b=False):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as r: d = r.read(); return (r.status, dict(r.headers), d if b else d.decode("utf-8", "replace"))
    except Exception as e: return (0, {}, "FEL " + str(e))
st, h, x = get("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0", 120)
print("caps", st, len(x))
for m in re.finditer(r"<Layer[^>]*>\s*<Name>([^<]+)</Name>(.{0,3000}?)</Layer>", x, re.S):
    n = m.group(1)
    if re.search(r"(VIIRS_(NOAA20|NOAA21|SNPP)_(CorrectedReflectance|Brightness_Temp)|MODIS_(Aqua|Terra)_CorrectedReflectance)", n):
        d = re.search(r'<Dimension name="time"[^>]*>([^<]{0,200})', m.group(2)); print("LAGER", n, "|", (d.group(1)[-80:] if d else "-"))
for lager in ["VIIRS_NOAA20_CorrectedReflectance_TrueColor", "VIIRS_NOAA21_CorrectedReflectance_TrueColor", "VIIRS_NOAA20_Brightness_Temp_BandI5_Night"]:
    u = f"https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS={lager}&STYLES=&CRS=EPSG:4326&BBOX=55,10,69,25&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg&TIME=2026-11-30"
    st, h, d = get(u, 120, True); print("GETMAP", lager, st, h.get("Content-Type"), h.get("Access-Control-Allow-Origin"), len(d))
for nr, namn in [(43013, "NOAA 20"), (54234, "NOAA 21"), (37849, "SUOMI NPP"), (27424, "AQUA")]:
    st, h, x = get(f"https://celestrak.org/NORAD/elements/gp.php?CATNR={nr}&FORMAT=TLE", 60); print("TLE", namn, st, h.get("Access-Control-Allow-Origin"), x.replace("\r", "").split("\n")[:3])
