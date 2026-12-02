# S59 (2/12): dynamical.org - IFS ENS 15 dygn 0,25° (00Z): aktualitet och tid för Norden-utsnitt; nederbördens betydelse.
import time, dynamical_catalog, numpy as np
from datetime import datetime, timezone
open("sida.md", "w").write("S59\n")
nu = datetime.now(timezone.utc); print("nu", nu.isoformat())
for namn in ["ecmwf-ifs-ens-forecast-15-day-0-25-degree", "ecmwf-aifs-ens-forecast"]:
    t0 = time.time(); ds = dynamical_catalog.open(namn, chunks=None); print("\n==", namn, f"öppnad {time.time()-t0:.1f} s", dict(ds.sizes))
    print("init_time sista 4:", ds.init_time.values[-4:]); print("ingested:", ds.ingested_forecast_length.values[-4:], "expected:", ds.expected_forecast_length.values[-4:])
    print("lead_time:", ds.lead_time.values[:4], "...", ds.lead_time.values[-2:])
    for v in ["pressure_reduced_to_mean_sea_level", "precipitation_surface"]:
        a = ds[v]; print(v, "attrs:", {k: a.attrs[k] for k in list(a.attrs)[:12]}, "chunks:", a.encoding.get("chunks"))
        t0 = time.time(); x = a.isel(init_time=-1).sel(latitude=slice(76, 46), longitude=slice(-25, 60)).values
        print(f"  utsnitt 46-76N -25..60E {x.shape} {x.nbytes/1e6:.0f} MB på {time.time()-t0:.1f} s, NaN {np.isnan(x).mean():.3f}, min/max {np.nanmin(x):.4g}/{np.nanmax(x):.4g}")
        if v.startswith("prec"): print("  lead 0 NaN-andel:", np.isnan(x[0]).mean(), "medel lead1:", np.nanmean(x[1]) * 21600, "mm/6h")
