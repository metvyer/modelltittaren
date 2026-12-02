# Diagnos (2/12): varför delar sig Bris i samma 33/17 i alla klusterfönster?
import json, re, sys, os, urllib.request
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kluster_rut import aws
from kluster import kmeans, FONSTER
B = "s3://modelltittaren-data/"
aws("cp", B + "bris/index.json", "ut/bi.json"); idx = json.load(open("ut/bi.json"))
dtg = sorted(idx["korningar"])[-1]
for d in sorted(idx["korningar"], reverse=True):
    if aws("cp", f"{B}bris/{d}/medl_p.npz", "ut/bm.npz").returncode == 0: dtg = d; break
K = idx["korningar"][dtg]; z = np.load("ut/bm.npz"); P = {int(i): z["v"][k].astype(float) * 0.1 for k, i in enumerate(z["i"])}
print("körning", dtg, "tider", len(P), "medlemmar", next(iter(P.values())).shape[0])
grupper = []
for nr, h0, h1 in FONSTER:
    idxs = [K["tider"].index(K["ref"] + h * 3600000) for h in range(h0, h1 + 1, 12) if K["ref"] + h * 3600000 in K["tider"]]
    if len(idxs) < (h1 - h0) // 12 + 1: continue
    X = np.concatenate([P[i] for i in idxs], axis=1); X = X - X.mean(0)
    U, S, Vt = np.linalg.svd(X, full_matrices=False); Y = U[:, :7] * S[:7]
    lab, c = kmeans(Y, 2, 1002); g = sorted(np.where(lab == np.argmin(np.bincount(lab)))[0].tolist())
    grupper.append(set(g)); print(f"fönster {nr}: lilla gruppen ({len(g)}): {g}")
if len(grupper) > 1: print("samma lilla grupp i alla fönster:", all(g == grupper[0] for g in grupper), "gemensamma:", sorted(set.intersection(*grupper)))
g = sorted(grupper[0]); a = [m for m in range(next(iter(P.values())).shape[0]) if m not in g]
print("\nskillnad gruppmedel (lilla - stora), RMS över området, per tid:")
for i in sorted(P)[:12] + sorted(P)[12::4]:
    d = P[i][g].mean(0) - P[i][a].mean(0); s = P[i].std(0).mean()
    print(f"  +{(K['tider'][i] - K['ref']) / 3600e3:5.0f} h: RMS {np.sqrt(np.mean(d * d)):.2f} hPa, max {np.abs(d).max():.2f}, medel spridning {s:.2f}")
print("\n+0 h: medlemmarnas avvikelse från medlet (RMS), lilla vs stora gruppen:")
x = P[0] - P[0].mean(0); r = np.sqrt((x * x).mean(1)); print("  lilla:", np.round(r[g], 2).tolist()); print("  stora:", np.round(r[a], 2).tolist())
print("\nkorrelation mellan medlemmars avvikelse +0 h och +120 h (samma medlem):")
i120 = min(P, key=lambda i: abs((K['tider'][i] - K['ref']) / 3600e3 - 120)); y = P[i120] - P[i120].mean(0)
print("  ", np.round([np.corrcoef(x[m], y[m])[0, 1] for m in range(len(x))], 2).tolist())
# filens metadata
T = "https://thredds.met.no/thredds/dodsC/brisnordiclatest/" + K["fil"] if not K["fil"].startswith("http") else K["fil"]
for u in [T + ".das"]:
    try:
        das = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Modelltittaren"}), timeout=120).read().decode()
        for v in ["ensemble_member", "NC_GLOBAL"]:
            m = re.search(v + r" \{([^}]*)\}", das); print(f"\nDAS {v}:", re.sub(r"\s+", " ", m.group(1))[:3000] if m else "-")
        e = urllib.request.urlopen(urllib.request.Request(T + ".ascii?ensemble_member", headers={"User-Agent": "Modelltittaren"}), timeout=120).read().decode()
        print("ensemble_member värden:", e.split("ensemble_member")[-1][:400])
    except Exception as ex: print("DAS-fel", u, ex)
