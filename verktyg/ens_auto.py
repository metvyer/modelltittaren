#!/usr/bin/env python3
"""Modelltittaren - AUTOMATISK ensemblehämtning för scenarierna (kluster) (15/12, Jakob "kör alt 1").

Schema (UTC): tisdag och torsdag = AIFS 12Z (IFS 12Z finns inte hos dynamical.org - bara 00Z), onsdag och fredag =
IFS 00Z. När målkörningen är komplett hämtas den + senaste kompletta AIFS (IFS-dagar) + senaste Bris (50 medlemmar,
6 h), tryck och vind, och klustren räknas om. En markering i R2 (auto/<DTG>.json) gör att det bara sker en gång
per målkörning - övriga timmar avslutar jobbet direkt. Skriver beslutet till GITHUB_OUTPUT: kor, ifs_dtg, aifs_dtg.
"""
import json, os, subprocess, sys
from datetime import datetime, timezone
import numpy as np

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"
B = "s3://modelltittaren-data/"
DATASET = {"aifs": "ecmwf-aifs-ens-forecast", "ifs": "ecmwf-ifs-ens-forecast-15-day-0-25-degree"}


def ut(**kv):
    f = os.environ.get("GITHUB_OUTPUT")
    with open(f, "a") if f else sys.stdout as o:
        for k, v in kv.items(): o.write(f"{k}={v}\n")


def komplett(ds, dtg):
    """True om körningen dtg finns och sista tiden har data (medlem 0, en punkt i Norden)."""
    mal = np.datetime64(datetime.strptime(dtg, "%Y%m%dT%HZ"))
    hit = np.where(ds.init_time.values == mal)[0]
    if not len(hit): return False
    v = ds["pressure_reduced_to_mean_sea_level"].isel(init_time=int(hit[0]), lead_time=ds.sizes["lead_time"] - 1, ensemble_member=0).sel(latitude=60, longitude=15, method="nearest").values
    return bool(np.isfinite(v))


def main():
    nu = datetime.now(timezone.utc); dag = nu.strftime("%Y%m%d"); vd = nu.isoweekday()   # 1 = måndag
    tvang = os.environ.get("TVANG", "")   # manuell körning: "ifs" eller "aifs" = gör det oavsett veckodag och markering
    if tvang in ("ifs", "aifs"): mod = tvang
    elif vd in (3, 5): mod = "ifs"
    elif vd in (2, 4): mod = "aifs"
    else: print("Ingen automatisk hämtning den här veckodagen."); ut(kor=0); return 0
    dtg = dag + ("T00Z" if mod == "ifs" else "T12Z")
    if not tvang:
        r = subprocess.run(["aws", "s3", "cp", B + f"auto/{dtg}.json", "-", "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True)
        if r.returncode == 0: print(f"Redan hämtat ({dtg}): {r.stdout.strip()[:200]}"); ut(kor=0); return 0
    import dynamical_catalog
    dynamical_catalog.identify("metvyer")
    ds = dynamical_catalog.open(DATASET[mod], chunks=None)
    if not komplett(ds, dtg): print(f"{mod.upper()} {dtg} är inte komplett än - nytt försök nästa timme."); ut(kor=0); return 0
    print(f"{mod.upper()} {dtg} är komplett - hämtar.")
    ut(kor=1, ifs_dtg=dtg if mod == "ifs" else "", aifs_dtg=dtg if mod == "aifs" else "", mal=dtg)
    return 0


if __name__ == "__main__":
    sys.exit(main())
