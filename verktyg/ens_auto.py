#!/usr/bin/env python3
"""Modelltittaren - AUTOMATISK ensemblehämtning för scenarierna (kluster) (15/12, Jakob).

Onsdag och fredag morgon (UTC): dagens 00Z-körningar. AIFS 00Z hämtas så fort den är komplett (oftast före IFS).
När IFS 00Z är komplett hämtas den + senaste Bris (50 medlemmar, 6 h) (+ AIFS 00Z om den inte redan är hämtad),
tryck och vind, och klustren räknas om. Markeringar i R2 (auto/aifs_<DTG>.json, auto/ifs_<DTG>.json) gör att varje
körning bara hämtas en gång. Skriver beslutet till GITHUB_OUTPUT: aifs (DTG eller tomt), ifs (DTG eller tomt).
TVANG=1 (manuellt): dagens 00Z oavsett veckodag och markeringar.
"""
import os, subprocess, sys
from datetime import datetime, timezone
import numpy as np

E = "https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"
B = "s3://modelltittaren-data/"
DATASET = {"aifs": "ecmwf-aifs-ens-forecast", "ifs": "ecmwf-ifs-ens-forecast-15-day-0-25-degree"}


def ut(**kv):
    f = os.environ.get("GITHUB_OUTPUT")
    with (open(f, "a") if f else sys.stdout) as o:
        for k, v in kv.items(): o.write(f"{k}={v}\n")


def gjord(namn):
    return subprocess.run(["aws", "s3", "cp", B + f"auto/{namn}.json", "-", "--endpoint-url", E, "--only-show-errors"], capture_output=True, text=True).returncode == 0


def komplett(mod, dtg):
    """True om körningen dtg finns hos dynamical.org och sista tiden har data (medlem 0, en punkt i Norden)."""
    import dynamical_catalog
    ds = dynamical_catalog.open(DATASET[mod], chunks=None)
    hit = np.where(ds.init_time.values == np.datetime64(datetime.strptime(dtg, "%Y%m%dT%HZ")))[0]
    if not len(hit): return False
    v = ds["pressure_reduced_to_mean_sea_level"].isel(init_time=int(hit[0]), lead_time=ds.sizes["lead_time"] - 1, ensemble_member=0).sel(latitude=60, longitude=15, method="nearest").values
    return bool(np.isfinite(v))


def main():
    nu = datetime.now(timezone.utc); dtg = nu.strftime("%Y%m%d") + "T00Z"; tvang = os.environ.get("TVANG", "") == "1"
    if not tvang and nu.isoweekday() not in (3, 5): print("Bara onsdag och fredag."); ut(aifs="", ifs=""); return 0
    import dynamical_catalog
    dynamical_catalog.identify("metvyer")
    svar = {}
    for mod in ("aifs", "ifs"):
        if not tvang and gjord(f"{mod}_{dtg}"): print(f"{mod.upper()} {dtg} redan hämtad."); svar[mod] = ""; continue
        ok = komplett(mod, dtg); print(f"{mod.upper()} {dtg}: {'komplett' if ok else 'inte komplett än'}"); svar[mod] = dtg if ok else ""
    ut(**svar)
    return 0


if __name__ == "__main__":
    sys.exit(main())
