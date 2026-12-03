#!/usr/bin/env python3
# Modelltittaren - FJÄLLVIND (2/12 Jakob "Kör").
# Efter varje MEPS-körning 00/06/12/18Z hämtas 2,5 km-data för nio rutor som täcker fjällkedjan från Idre-Sälen
# till Treriksröset (överlappande, något förskjutna västerut så att luften uppströms vid västlig vind kommer med):
#   ytfält varje timme +3..+48: byvind, vind 10 m (x/y i rutnätets riktning), temperatur 2 m, tryck vid havsytan,
#     tryck vid marken, total molnmängd (+ modellens terränghöjd en gång)
#   (3/12: + nederbörd och snöfall per timme, snö på marken)
#   modellnivåer var 3:e timme +3..+48 (34 nivåer upp till ca 500 hPa, glesare ovanför ca 840 hPa): vind x/y,
#     temperatur, vertikalvind - för tvärsnitten (höjden räknas på sidan ur ap, b, marktrycket och temperaturen)
# Sparas i R2 fjall/<dtg>/ (y_<ruta>.bin.gz och h_<ruta>_<tt>.bin.gz, int16, gzip) + fjall/index.json.
# Kör bara när det finns en ny komplett körning (annars slutar skriptet direkt).
# 3/12: modellnivåer bara för rutor där byvinden når GRANS_KT; övriga kan beställas från sidan (BARA_H=<ruta>).
import gzip, json, os, subprocess, sys, time
from datetime import datetime, timedelta, timezone
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import forhamta as F

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B = "s3://modelltittaren-data/"
MS = "https://modelltittaren.metvyer.workers.dev/r2/"
UT = "ut_fjall"
W, H = 84, 60   # rutans storlek i rutnätspunkter (210 x 150 km)
# (id, namn, mittpunkt lat, lon) - rutan läggs med mitten 8 punkter öster om (x0 = fx - 50)
RUTOR = [("idre", "Idre–Sälen", 61.55, 12.9), ("funas", "Funäsdalen", 62.55, 12.55), ("jamt", "Jämtlandsfjällen", 63.4, 12.75),
         ("frost", "Frostviken–Borgafjäll", 64.55, 14.1), ("hema", "Hemavan–Tärnaby", 65.65, 15.25), ("amma", "Ammarnäs–Arjeplog", 66.35, 16.4),
         ("sarek", "Sarek–Kvikkjokk", 67.2, 17.55), ("kebne", "Kebnekaise–Abisko", 68.05, 18.8), ("treri", "Treriksröset–Kilpisjärvi", 68.85, 20.6)]
NIV_GLES, NIV_TAT = (22, 2, 38), (40, 1, 64)   # [22:2:38] + [40:1:64] = 9 + 25 = 34 nivåer
YT_TIDER = list(range(3, 49)); H_TIDER = list(range(3, 49, 3))
# ytfält: (variabel, skala, förskjutning) -> int16 = round((v - förskj) * skala)
YT = [("wind_speed_of_gust", 10, 0), ("x_wind_10m", 10, 0), ("y_wind_10m", 10, 0), ("air_temperature_2m", 10, 273.15),
      ("air_pressure_at_sea_level", 0.1, 100000), ("surface_air_pressure", 0.2, 80000), ("cloud_area_fraction", 100, 0),
      ("liquid_water_content_of_surface_snow", 1, 0)]   # 3/12: snö på marken (vatteninnehåll, mm)
# 3/12: ackumulerade fält -> mängd per timme (mm, 0,1 mm-steg), hämtas från +2 för att få timme +3
ACC = [("precipitation_amount_acc", 10), ("snowfall_amount_acc", 10)]
GRANS_KT = 40   # 3/12: modellnivåer (tvärsnitt) hämtas bara för rutor där byvinden någon gång når hit (annars på beställning)
HV = [("x_wind_ml", 10, 0), ("y_wind_ml", 10, 0), ("air_temperature_ml", 100, 273.15), ("upward_air_velocity_ml", 100, 0)]


def aws(*a):
    return subprocess.run(["aws", "s3", *a, "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)


def i16(v, s, f):
    a = np.round((np.asarray(v, dtype=np.float64) - f) * s); a[~np.isfinite(a)] = -32768
    return np.clip(a, -32767, 32767).astype("<i2")


def senaste():
    nu = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    d = nu - timedelta(hours=nu.hour % 6)
    for i in range(3):
        dtg = F.dtg_text(d - timedelta(hours=6 * i)); n = F.antal_tider(dtg)
        print(f"Körning {dtg}: {n} tider", flush=True)
        if n >= F.KRAV_TIDER: return dtg
    return None


def rutans_lage(la, lo):
    fy, fx = F.ruta(la, lo); x0 = fx - 50; y0 = fy - H // 2   # ruta() ger (iy, ix)
    return x0, y0, f"[{y0}:1:{y0 + H - 1}][{x0}:1:{x0 + W - 1}]"


def hamta_yt(dtg, rid, la, lo):
    """Ytfälten för en ruta -> fil y_<rid>.bin.gz. Returnerar högsta byvind (kt) eller None."""
    x0, y0, yx = rutans_lage(la, lo); n = W * H
    zs = F.hamta_bin(F.BAS + F.FIL(dtg) + ".dods?" + F.enc(f"surface_geopotential[0][0]{yx}"), n)
    if zs is None: print("  saknar terräng", rid); return None
    delar = [i16(np.asarray(zs) / 9.80665, 1, 0)]
    a, c = YT_TIDER[0], YT_TIDER[-1]; nt = c - a + 1; maxby = 0.0
    for var, s, f in YT:
        v = F.hamta_bin(F.BAS + F.FIL(dtg) + ".dods?" + F.enc(f"{var}[{a}:1:{c}][0]{yx}"), nt * n)
        if v is None: print("  saknar", var, rid); return None
        if var == "wind_speed_of_gust": maxby = float(np.nanmax(np.asarray(v))) * 1.94384
        delar.append(i16(v, s, f))
    for var, s in ACC:
        v = F.hamta_bin(F.BAS + F.FIL(dtg) + ".dods?" + F.enc(f"{var}[{a - 1}:1:{c}][0]{yx}"), (nt + 1) * n)
        if v is None: print("  saknar", var, rid); return None
        v = np.asarray(v, dtype=np.float64).reshape(nt + 1, n); delar.append(i16(np.clip(np.diff(v, axis=0), 0, None), s, 0))
    with gzip.open(os.path.join(UT, dtg, f"y_{rid}.bin.gz"), "wb", compresslevel=6) as fh: fh.write(b"".join(x.tobytes() for x in delar))
    return maxby


def hamta_h(dtg, rid, la, lo):
    """Modellnivåerna för en ruta -> h_<rid>_<tt>.bin.gz. True om det gick."""
    x0, y0, yx = rutans_lage(la, lo); n = W * H
    ha, hc, hs = H_TIDER[0], H_TIDER[-1], 3; nh = len(H_TIDER); falt = {}
    for var, s, f in HV:
        g = F.hamta_bin(F.BAS + F.FIL(dtg) + ".dods?" + F.enc(f"{var}[{ha}:{hs}:{hc}][{NIV_GLES[0]}:{NIV_GLES[1]}:{NIV_GLES[2]}]{yx}"), nh * 9 * n)
        t_ = F.hamta_bin(F.BAS + F.FIL(dtg) + ".dods?" + F.enc(f"{var}[{ha}:{hs}:{hc}][{NIV_TAT[0]}:{NIV_TAT[1]}:{NIV_TAT[2]}]{yx}"), nh * 25 * n)
        if g is None or t_ is None: print("  saknar", var, rid); return False
        falt[var] = np.concatenate([np.asarray(g).reshape(nh, 9, n), np.asarray(t_).reshape(nh, 25, n)], axis=1)
    for k, tt in enumerate(H_TIDER):
        with gzip.open(os.path.join(UT, dtg, f"h_{rid}_{tt}.bin.gz"), "wb", compresslevel=6) as fh:
            fh.write(b"".join(i16(falt[var][k], s, f).tobytes() for var, s, f in HV))
    return True


def ladda_upp(dtg):
    r = aws("cp", "--recursive", os.path.join(UT, dtg), B + f"fjall/{dtg}/", "--content-type", "application/octet-stream")
    if r.returncode: print(r.stderr); return False
    aws("cp", os.path.join(UT, "index.json"), B + "fjall/index.json", "--content-type", "application/json")
    return True


def main():
    t0 = time.time()
    try:
        gammal = json.loads(F.hamta(MS + "fjall/index.json?x=" + str(time.time()), forsok=1, tidsgrans=30)[1] or "{}")
    except Exception: gammal = {}
    # 3/12: beställning från sidan - modellnivåer för EN ruta i den körning som redan finns
    bh = os.environ.get("BARA_H", "").strip()
    if bh:
        dtg = gammal.get("dtg"); R = next((r for r in gammal.get("rutor", []) if r["id"] == bh), None); rd = next((r for r in RUTOR if r[0] == bh), None)
        if not dtg or not R or not rd: print("Okänd ruta/körning:", bh, dtg); return 1
        if R.get("h"): print("Redan hämtad:", bh); return 0
        os.makedirs(os.path.join(UT, dtg), exist_ok=True)
        if not hamta_h(dtg, bh, rd[2], rd[3]): return 1
        # läs om index (en ny körning kan ha hunnit komma - då är den här beställningen överspelad)
        ny = json.loads(F.hamta(MS + "fjall/index.json?x=" + str(time.time()), forsok=2, tidsgrans=30)[1] or "{}")
        if ny.get("dtg") != dtg: print("Ny körning under tiden - hoppar över"); return 0
        for r in ny["rutor"]:
            if r["id"] == bh: r["h"] = True
        json.dump(ny, open(os.path.join(UT, "index.json"), "w"), ensure_ascii=False)
        print(f"{bh}: modellnivåer klara ({F.STAT['byte'] / 1e6:.0f} MB, {time.time() - t0:.0f} s)")
        if os.environ.get("TORR"): return 0
        return 0 if ladda_upp(dtg) else 1
    dtg = senaste()
    if not dtg: print("Ingen komplett körning"); return 0
    if gammal.get("dtg") == dtg and not os.environ.get("TVINGA"): print("Redan klar:", dtg); return 0
    os.makedirs(os.path.join(UT, dtg), exist_ok=True)
    st, txt = F.hamta(F.BAS + F.FIL(dtg) + ".ascii?ap,b", forsok=3, tidsgrans=60)
    ap = [float(x) for x in txt.split("ap[65]")[1].split("\n")[1].split(",")]; b = [float(x) for x in txt.split("b[65]")[1].split("\n")[1].split(",")]
    niv = list(range(NIV_GLES[0], NIV_GLES[2] + 1, NIV_GLES[1])) + list(range(NIV_TAT[0], NIV_TAT[2] + 1))

    def en_ruta(rid, namn, la, lo):
        maxby = hamta_yt(dtg, rid, la, lo)
        if maxby is None: return None
        x0, y0, _ = rutans_lage(la, lo); h = False
        if maxby >= GRANS_KT or os.environ.get("ALLA_H"): h = hamta_h(dtg, rid, la, lo)
        print(f"  {namn}: byvind max {maxby:.0f} kt, modellnivåer {'ja' if h else 'nej'} ({time.time() - t0:.0f} s, {F.STAT['byte'] / 1e6:.0f} MB hittills)", flush=True)
        return {"id": rid, "namn": namn, "x0": x0, "y0": y0, "nx": W, "ny": H, "h": bool(h), "maxBy": round(maxby)}
    from concurrent.futures import ThreadPoolExecutor
    val = [r for r in RUTOR if not os.environ.get("BARA") or r[0] == os.environ["BARA"]]
    with ThreadPoolExecutor(3) as ex: rutor = [r for r in ex.map(lambda r: en_ruta(*r), val) if r]
    if not rutor: print("Inga rutor"); return 1
    index = {"dtg": dtg, "skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "rutor": rutor, "niv": niv,
             "ap": [ap[k] for k in niv], "b": [b[k] for k in niv], "ytTider": YT_TIDER, "hTider": H_TIDER,
             "yt": [[v, s, f] for v, s, f in YT] + [[v, s, 0] for v, s in ACC], "hv": [[v, s, f] for v, s, f in HV], "zsForst": True,
             "grans": GRANS_KT, "mb": round(F.STAT["byte"] / 1e6)}
    json.dump(index, open(os.path.join(UT, "index.json"), "w"), ensure_ascii=False)
    mb = sum(os.path.getsize(os.path.join(UT, dtg, f)) for f in os.listdir(os.path.join(UT, dtg))) / 1e6
    print(f"Hämtat {F.STAT['byte'] / 1e6:.0f} MB från thredds på {time.time() - t0:.0f} s, {mb:.1f} MB filer", flush=True)
    if os.environ.get("TORR"): return 0
    if not ladda_upp(dtg): return 1
    # äldre körningar bort (behåll den förra)
    r = aws("ls", B + "fjall/")
    kat = sorted(rad.split()[-1].rstrip("/") for rad in r.stdout.splitlines() if rad.strip().startswith("PRE"))
    for k in kat[:-2]: aws("rm", "--recursive", B + f"fjall/{k}/")
    print("Klart", flush=True); return 0


if __name__ == "__main__":
    sys.exit(main())
