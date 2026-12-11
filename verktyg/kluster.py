#!/usr/bin/env python3
"""Modelltittaren - KLUSTRING av ensemblemedlemmarna (2/12, Jakob "Kör"): 2-5 troliga utvecklingar för Skandinavien.

Läser medlemsfälten (kluster_rut.py) för senaste körning med marktryck hos Bris, AIFS ENS och IFS ENS och klustrar
  * varje modell för sig ("bris", "aifs", "ifs") och
  * alla tillsammans ("alla", ~150 medlemmar; senaste körningen per modell, tiderna matchas på giltig tid).
Tidsfönster (från körningens start; för "alla" från den nyaste körningen):
  1 = dag 2-3 (+36..+72 h), 2 = dag 4-5 (+84..+120 h), 3 = dag 6-8 (+132..+192 h), 4 = dag 9-12 (+204..+288 h);
  var 12:e timme i fönstret. En modell som saknar någon av tiderna (Bris slutar +258 h) är inte med i det fönstret.
Metod (som ECMWF:s klustring men för vårt område och marktryck):
  1. avvikelse från alla medlemmars medel, tiderna i fönstret efter varandra
  2. EOF/PCA (SVD), behåll komponenter till 85 % förklarad varians (3-8 st)
  3. k-means för k = 2..5 (k-means++ med fast frö, 30 omstarter)
  4. välj k med bäst silhuett där varje kluster har minst max(4, 8 %) medlemmar; silhuett < 0,15 -> "en huvudutveckling"
  5. representant = medlemmen närmast klustrets mitt (ett riktigt modellfält, inte ett utsmetat medel)
Ut till R2 kluster/:
  index.json  = {"skapad", "korningar": {modell: dtg}, "set": {namn: {"fonster": [{"nr", "fran", "till", "tider", "k",
                 "silhuett", "medl", "kluster": [{"n", "andel", "rep": [modell, medlem], "per_modell": {...}}]}]}}}
  <set>_<nr>.bin.gz = för varje kluster och tid: representantens tryck (uint16 0,1 hPa, 47x54) + andel av
                 klustrets medlemmar med >= 1 mm/6 h (uint8 %, 255 = ingen nederbörd hämtad)
"""
import time, gzip, io, json, os, sys
from datetime import datetime, timezone
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kluster_rut import KL, K5, aws

MODELLER = ["bris", "aifs", "ifs"]
FONSTER = [(1, 36, 72), (2, 84, 120), (3, 132, 192), (4, 204, 288)]
B = "s3://modelltittaren-data/"


def las_modell(m, typ="p"):
    """typ p = marktryck (KL, med nederbörd), z = 500 hPa geopotentialhöjd (K5, bara AIFS/IFS)."""
    if aws("cp", B + m + "/index.json", f"ut/kl_{m}.json").returncode: return None
    idx = json.load(open(f"ut/kl_{m}.json", encoding="utf-8"))
    for dtg in sorted(idx.get("korningar", {}), reverse=True):
        K = idx["korningar"][dtg]
        if aws("cp", f"{B}{m}/{dtg}/medl_{typ}.npz", f"ut/kl_{m}_{typ}.npz").returncode: continue
        z = np.load(f"ut/kl_{m}_{typ}.npz"); ut = {"m": m, "dtg": dtg, "ref": K["ref"], "tider": K["tider"],
              "p": {int(i): z["v"][k] for k, i in enumerate(z["i"])}, "n": {}}
        if typ in ("z", "q"): print(f"{m} {dtg}: {typ} {len(ut['p'])} tider", flush=True); return ut
        if not aws("cp", f"{B}{m}/{dtg}/medl_n.npz", f"ut/kl_{m}_n.npz").returncode:
            zn = np.load(f"ut/kl_{m}_n.npz"); ut["n"] = {int(i): zn["v"][k] for k, i in enumerate(zn["i"])}
        print(f"{m} {dtg}: tryck {len(ut['p'])} tider, nederbörd {len(ut['n'])} tider", flush=True)
        return ut
    return None


def kmeans(X, k, frö, omstarter=30, varv=100):
    rng = np.random.default_rng(frö); bast = None
    for _ in range(omstarter):
        c = [X[rng.integers(len(X))]]
        for _ in range(1, k):   # k-means++
            d = np.min(((X[:, None, :] - np.array(c)[None]) ** 2).sum(-1), axis=1); c.append(X[rng.choice(len(X), p=d / d.sum())])
        c = np.array(c)
        for _ in range(varv):
            lab = np.argmin(((X[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
            ny = np.array([X[lab == j].mean(0) if np.any(lab == j) else c[j] for j in range(k)])
            if np.allclose(ny, c): break
            c = ny
        sse = sum(((X[lab == j] - c[j]) ** 2).sum() for j in range(k))
        if bast is None or sse < bast[0]: bast = (sse, lab, c)
    return bast[1], bast[2]


def silhuett(X, lab, per=False):
    """Medel av (b - a) / max(a, b): a = medelavstånd till det egna klustret, b = till närmaste andra. per = True -> varje medlems värde."""
    D = np.sqrt(np.maximum(0, (X ** 2).sum(1)[:, None] + (X ** 2).sum(1)[None] - 2 * X @ X.T)); s = []
    for i in range(len(X)):
        egen = lab == lab[i]
        if egen.sum() < 2: s.append(0); continue
        a = D[i, egen].sum() / (egen.sum() - 1)
        b = min(D[i, lab == j].mean() for j in set(lab) if j != lab[i])
        s.append((b - a) / max(a, b))
    return np.array(s) if per else float(np.mean(s))


# 10/12 (Jakob "Kör"): vad klustringen jämför. "tryck" = fälten som de är (en medlem med 2 hPa högre överallt är
# 2 hPa från en annan - halva skillnaden mellan IFS-medlemmarna dag 6-8 10/12 var sådan ren nivå), "monster" =
# varje medlems medel över området dras bort vid varje tid (bara mönstret), "gradient" = fältets lutning i x och y
# (geostrofisk vind, nivån försvinner av sig själv, styrkan räknas). Set-namn: <set>, <set>_m, <set>_g.
METODER = {"tryck": "", "monster": "_m", "gradient": "_g"}
def drag(P2, metod, G):
    """P2 = (tider, punkter) för en medlem -> den vektor som jämförs."""
    if metod == "monster": return (P2 - P2.mean(1, keepdims=True)).ravel()
    if metod == "gradient":
        F = P2.reshape(len(P2), G["ny"], G["nx"]); gy, gx = np.gradient(F, axis=(1, 2))
        return np.concatenate([gx.reshape(len(P2), -1), gy.reshape(len(P2), -1)], 1).ravel()
    return P2.ravel()


def klustra(delar, namn, base, G=KL, skala=0.1, metod="tryck"):
    """delar = lista av modeller (las_modell); base = referenstid (ms) för fönstren."""
    ut_f, binar = [], {}
    for nr, h0, h1 in FONSTER:
        giltiga = [base + h * 3600000 for h in range(h0, h1 + 1, 12)]
        rader, vem, nb, falt = [], [], [], []
        for d in delar:
            idx = [d["tider"].index(t) if t in d["tider"] else -1 for t in giltiga]
            if min(idx) < 0 or any(i not in d["p"] for i in idx): continue
            P = np.stack([d["p"][i] for i in idx]).astype(float)      # (tider, medl, punkter)
            P[P >= 65535] = np.nan; P *= skala
            ok = ~np.isnan(P).any(axis=(0, 2))
            N = np.stack([d["n"][i] if i in d["n"] else np.full_like(d["p"][i], 65535) for i in idx]).astype(float) if d["n"] else None
            for mm in np.where(ok)[0]:
                rader.append(drag(P[:, mm, :], metod, G)); falt.append(P[:, mm, :].ravel()); vem.append((d["m"], int(mm)))
                nb.append(N[:, mm, :] if N is not None else None)
        if len(rader) < 10: print(f"  {namn} fönster {nr}: för få medlemmar ({len(rader)})"); continue
        X = np.array(rader); X = X - X.mean(0)
        U, Sv, Vt = np.linalg.svd(X, full_matrices=False); v = Sv ** 2 / (Sv ** 2).sum()
        nk = int(np.clip(np.searchsorted(np.cumsum(v), 0.85) + 1, 3, 8)); Y = U[:, :nk] * Sv[:nk]
        bast = None; minst = max(4, int(np.ceil(0.08 * len(Y))))
        for k in range(2, 6):
            lab, c = kmeans(Y, k, 1000 + k)
            if np.bincount(lab, minlength=k).min() < minst: continue
            s = silhuett(Y, lab)
            if bast is None or s > bast[0]: bast = (s, k, lab, c)
        if bast is None or bast[0] < 0.15:
            lab = np.zeros(len(Y), int); c = Y.mean(0, keepdims=True); k = 1; s = bast[0] if bast else 0.0
        else: s, k, lab, c = bast
        ordning = np.argsort(-np.bincount(lab, minlength=k))            # störst först
        # 9/12 (Jakob "Kör"): silhuett per medlem (-> per kluster) och per tid i fönstret (hela fältet vid den tiden,
        # samma indelning) - sidan öppnar på den tid där grupperna syns tydligast
        sm = silhuett(Y, lab, True) if k > 1 else np.zeros(len(Y))
        Xt = np.array(rader).reshape(len(rader), len(giltiga), -1)
        silh_t = [round(float(silhuett(Xt[:, t] - Xt[:, t].mean(0), lab)), 3) if k > 1 else 0.0 for t in range(len(giltiga))]
        kl, blob = [], []
        for j in ordning:
            med = np.where(lab == j)[0]; avst = ((Y[med] - c[j]) ** 2).sum(1); rep = med[np.argmin(avst)]
            per = {}
            vilka = {}
            for q in med: per[vem[q][0]] = per.get(vem[q][0], 0) + 1; vilka.setdefault(vem[q][0], []).append(vem[q][1])
            kl.append({"n": int(len(med)), "andel": round(len(med) / len(Y), 3), "rep": list(vem[rep]), "per_modell": per, "vilka": vilka,
                       "silh": round(float(sm[med].mean()), 3), "ordning": [list(vem[q]) for q in med[np.argsort(avst)]]})   # ordning = mest typisk först
            repf = np.array(falt[rep]).reshape(len(giltiga), -1)   # representantens eget fält (inte måttet)
            fp = np.where(np.isfinite(repf), np.clip(np.round(repf / skala), 0, 65534), 65535).astype("<u2")
            nbs = [nb[q] for q in med if nb[q] is not None]
            if nbs:
                A = np.stack(nbs); A[A >= 65535] = np.nan; A *= 0.1                  # (medl, tider, punkter) mm
                frac = np.where(np.isnan(A).all(0), 255, np.round(100 * np.nansum(A >= 1.0, axis=0) / np.maximum(1, np.sum(np.isfinite(A), axis=0)))).astype(np.uint8)
            else: frac = np.full((len(giltiga), G["nx"] * G["ny"]), 255, np.uint8)
            blob.append(fp.tobytes() + frac.tobytes())
        ut_f.append({"nr": nr, "fran": h0, "till": h1, "tider": giltiga, "k": int(k), "silhuett": round(float(s), 3), "medl": len(Y), "metod": metod,
                     "modeller": sorted(set(x[0] for x in vem)), "eof": nk, "kluster": kl, "silh_t": silh_t})
        binar[f"{namn}_{nr}"] = b"".join(blob)
        print(f"  {namn} fönster {nr} (+{h0}..+{h1} h): {len(Y)} medlemmar, {nk} EOF, k = {k}, silhuett {s:.2f}, storlekar {[x['n'] for x in kl]}", flush=True)
    return ut_f, binar


def vilka_modeller(gammal, delar):
    """9/12 (Jakob): räkna bara om det som har ny data. Efter en tryckhämtning (MODELL = bris/aifs/ifs) bara den
    modellen. Vid "Räkna om" (MODELL = kluster) väljer sidan via VAD (mellanservern släpper bara igenom p/nb/bada/v):
    p = Bris, nb = AIFS, v = IFS, bada = alla modeller vars körning är nyare än klustren."""
    mod, vad = os.environ.get("MODELL", ""), os.environ.get("VAD", "")
    if mod in MODELLER: return {mod}
    val = {"p": "bris", "nb": "aifs", "v": "ifs"}.get(vad)
    if val: return {val}
    gk = gammal.get("korningar", {})
    return {d["m"] for d in delar if gk.get(d["m"]) != d["dtg"] or d["m"] not in gammal.get("set", {})}


def main():
    os.makedirs("ut/kluster", exist_ok=True)
    delar = [d for d in (las_modell(m) for m in MODELLER) if d]
    if not delar: print("Inga medlemsfält att klustra."); return 0
    gammal = {}
    if not aws("cp", B + "kluster/index.json", "ut/kl_gammal.json").returncode:
        try: gammal = json.load(open("ut/kl_gammal.json", encoding="utf-8"))
        except Exception: gammal = {}
    nya = vilka_modeller(gammal, delar)
    print("Räknar om:", sorted(nya) or "inget (ingen ny data)", "· behåller:", sorted(x for x in set(gammal.get("set", {})) if x.split("_")[0].rstrip("z") not in nya and not x.startswith("alla")), flush=True)
    index = {"skapad": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "rutnat": KL, "korningar": dict(gammal.get("korningar", {})), "set": dict(gammal.get("set", {}))}
    alla_bin = {}; omraknade = set()   # set som räknas om (deras gamla .bin tas bort)
    for d in delar:
        if d["m"] not in nya: continue
        for met, suf in METODER.items():
            f, b = klustra([d], d["m"] + suf, d["ref"], metod=met); index["set"][d["m"] + suf] = {"ref": d["ref"], "fonster": f, "metod": met}; alla_bin.update(b); omraknade.add(d["m"] + suf)
        index["korningar"][d["m"]] = d["dtg"]
    # 2/12 (Jakob): "alla" bara med körningar inom 12 h från den nyaste - annars delar klustren på körningsskillnad
    # 9/12: "alla" räknas om bara när någon av dess modeller räknats om
    base = max(d["ref"] for d in delar); nara = [d for d in delar if base - d["ref"] <= 12 * 3600e3]
    if nya and len(nara) > 1:
        for met, suf in METODER.items():
            f, b = klustra(nara, "alla" + suf, base, metod=met); index["set"]["alla" + suf] = {"ref": base, "fonster": f, "metod": met}; alla_bin.update(b); omraknade.add("alla" + suf)
    elif nya:
        print("  alla: färre än två körningar inom 12 h -", [(d["m"], d["dtg"]) for d in delar])
        for suf in METODER.values(): index["set"].pop("alla" + suf, None); omraknade.add("alla" + suf)
    # Frimärken (2/12): alla medlemmars marktryck per tid, <modell>/<dtg>/s_<i>.bin.gz = uint16 0,1 hPa (medlemmar x KL-punkter).
    # Filerna ändras aldrig för en given körning och tid, så bara nya tider laddas upp.
    gammalt = gammal.get("frimarken", {}); gammalt_serier = gammal.get("serier", {})
    index["frimarken"] = {}
    for d in delar:
        g = gammalt.get(d["m"], {}); finns = set(g.get("i", [])) if g.get("dtg") == d["dtg"] else set(); ant = 0   # 9/12: hette nya - skuggade mängden nya ovan (TypeError i 500 hPa-steget)
        for i, a in sorted(d["p"].items()):
            if i not in finns:
                fil = f"ut/kluster/s_{d['m']}_{i}.bin.gz"
                with gzip.open(fil, "wb", compresslevel=6) as fh: fh.write(np.ascontiguousarray(a, dtype="<u2").tobytes())
                if aws("cp", fil, f"{B}{d['m']}/{d['dtg']}/s_{i}.bin.gz", "--content-type", "application/octet-stream").returncode: continue
                ant += 1
            finns.add(i)
        index["frimarken"][d["m"]] = {"dtg": d["dtg"], "ref": d["ref"], "tider": d["tider"], "i": sorted(finns), "medl": int(next(iter(d["p"].values())).shape[0])}
        print(f"  frimärken {d['m']} {d['dtg']}: {len(finns)} tider ({ant} nya)", flush=True)
    # 9/12 (Jakob "Kör"): varje medlems nederbörd per tid, <modell>/<dtg>/n_<i>.bin.gz = uint16 0,1 mm/6 h (medlemmar x KL)
    # -> sidan kan visa den valda medlemmens nederbörd och räkna klusterandelar för "klustra på vald tid"
    gammaln = gammal.get("frimarkenn", {}); index["frimarkenn"] = {}
    for d in delar:
        if not d["n"]: continue
        g = gammaln.get(d["m"], {}); finns = set(g.get("i", [])) if g.get("dtg") == d["dtg"] else set(); ant = 0
        for i, a in sorted(d["n"].items()):
            if i not in finns:
                fil = f"ut/kluster/n_{d['m']}_{i}.bin.gz"
                with gzip.open(fil, "wb", compresslevel=6) as fh: fh.write(np.ascontiguousarray(a, dtype="<u2").tobytes())
                if aws("cp", fil, f"{B}{d['m']}/{d['dtg']}/n_{i}.bin.gz", "--content-type", "application/octet-stream").returncode: continue
                ant += 1
            finns.add(i)
        index["frimarkenn"][d["m"]] = {"dtg": d["dtg"], "ref": d["ref"], "tider": d["tider"], "i": sorted(finns), "medl": int(next(iter(d["n"].values())).shape[0])}
        print(f"  nederbörd per medlem {d['m']} {d['dtg']}: {len(finns)} tider ({ant} nya)", flush=True)
    # 2/12: 500 hPa (bara AIFS/IFS) på K5; set "aifsz", "ifsz", "allaz"; frimärken <modell>/<dtg>/z_<i>.bin.gz (uint16 meter)
    dz = [d for d in (las_modell(m, "z") for m in ("aifs", "ifs")) if d]
    for d in dz:
        if d["m"] not in nya: continue   # 9/12: bara modeller med ny data
        for met, suf in METODER.items():
            f, b = klustra([d], d["m"] + "z" + suf, d["ref"], K5, 1.0, met); index["set"][d["m"] + "z" + suf] = {"ref": d["ref"], "fonster": f, "var": "z", "rutnat": K5, "metod": met}; alla_bin.update(b); omraknade.add(d["m"] + "z" + suf)
    base = max(d["ref"] for d in dz) if dz else 0; dz_n = [d for d in dz if base - d["ref"] <= 12 * 3600e3]
    if len(dz_n) > 1 and nya & {"aifs", "ifs"}:
        for met, suf in METODER.items():
            f, b = klustra(dz_n, "allaz" + suf, base, K5, 1.0, met); index["set"]["allaz" + suf] = {"ref": base, "fonster": f, "var": "z", "rutnat": K5, "metod": met}; alla_bin.update(b); omraknade.add("allaz" + suf)
    index["rutnat5"] = K5; index["frimarkenz"] = {}
    gammalz = {}
    if os.path.exists("ut/kl_gammal.json"):
        try: gammalz = json.load(open("ut/kl_gammal.json", encoding="utf-8")).get("frimarkenz", {})
        except Exception: gammalz = {}
    for d in dz:
        g = gammalz.get(d["m"], {}); finns = set(g.get("i", [])) if g.get("dtg") == d["dtg"] else set(); ant = 0
        for i, a in sorted(d["p"].items()):
            if i not in finns:
                fil = f"ut/kluster/z_{d['m']}_{i}.bin.gz"
                with gzip.open(fil, "wb", compresslevel=6) as fh: fh.write(np.ascontiguousarray(a, dtype="<u2").tobytes())
                if aws("cp", fil, f"{B}{d['m']}/{d['dtg']}/z_{i}.bin.gz", "--content-type", "application/octet-stream").returncode: continue
                ant += 1
            finns.add(i)
        index["frimarkenz"][d["m"]] = {"dtg": d["dtg"], "ref": d["ref"], "tider": d["tider"], "i": sorted(finns), "medl": int(next(iter(d["p"].values())).shape[0])}
        print(f"  frimärken 500 hPa {d['m']} {d['dtg']}: {len(finns)} tider ({ant} nya)", flush=True)
    # 2/12: PUNKTSERIER för meteogram och vindros: alla medlemmar, alla tider, per block om 6 x 6 KL-punkter.
    # <modell>/<dtg>/<namn>_<blk>.bin.gz, namn = "b<mask>t<antal tider>" (ändras när innehållet växer -> ny fil, så
    # Cloudflares eviga cache aldrig visar en gammal). Innehåll: för varje variabel i "vars" uint16 [tider][medlemmar][36].
    # Kodning: p 0,1 hPa, n 0,1 mm/6 h, u/v (värde + 100) / 0,1 m/s, g 0,1 m/s; 65535 = saknas.
    BL = 6; nbx = -(-KL["nx"] // BL); nby = -(-KL["ny"] // BL)
    index["serier"] = {}
    for d in delar:
        m, dtg, nt = d["m"], d["dtg"], len(d["tider"])
        data = {"p": d["p"], "n": d["n"]}
        for typ in ("u", "v", "g"):
            if not aws("cp", f"{B}{m}/{dtg}/medl_{typ}.npz", f"ut/kl_{m}_{typ}.npz").returncode:
                z = np.load(f"ut/kl_{m}_{typ}.npz"); data[typ] = {int(i): z["v"][k] for k, i in enumerate(z["i"])}
        vars_ = [t for t in ("p", "n", "u", "v", "g") if data.get(t)]
        if "u" in vars_ and "v" not in vars_: vars_.remove("u")
        mask = sum({"p": 1, "n": 2, "u": 4, "v": 4, "g": 8}[t] for t in vars_ if t != "v")
        antal = max(len(data[t]) for t in vars_); namn = f"b{mask}t{antal}"
        medl = int(next(iter(d["p"].values())).shape[0])
        full = {}
        for t in vars_:
            A = np.full((nt, medl, KL["ny"] * KL["nx"]), 65535, np.uint16)
            for i, a in data[t].items():
                if i < nt: A[i, :min(medl, a.shape[0])] = a[:medl]
            full[t] = A.reshape(nt, medl, KL["ny"], KL["nx"])
        g = gammalt_serier.get(m, {})
        if g.get("dtg") == dtg and g.get("namn") == namn: print(f"  serier {m}: oförändrade ({namn})"); index["serier"][m] = g; continue
        for by in range(nby):
            for bx in range(nbx):
                blob = b""
                for t in vars_:
                    blk = np.full((nt, medl, BL, BL), 65535, np.uint16)
                    del_ = full[t][:, :, by * BL:(by + 1) * BL, bx * BL:(bx + 1) * BL]
                    blk[:, :, :del_.shape[2], :del_.shape[3]] = del_
                    blob += blk.astype("<u2").tobytes()
                nr = by * nbx + bx; fil = f"ut/kluster/{namn}_{m}_{nr}.bin.gz"
                with gzip.open(fil, "wb", compresslevel=6) as fh: fh.write(blob)
                aws("cp", fil, f"{B}{m}/{dtg}/{namn}_{nr}.bin.gz", "--content-type", "application/octet-stream")
        index["serier"][m] = {"dtg": dtg, "namn": namn, "ref": d["ref"], "tider": d["tider"], "medl": medl, "vars": vars_, "bl": BL, "nbx": nbx}
        print(f"  serier {m} {dtg}: {namn}, {vars_}, {nbx * nby} block", flush=True)
    # 2/12: marktryck på K5 (AIFS/IFS) för lågtrycken: <modell>/<dtg>/q_<i>.bin.gz (uint16 0,1 hPa)
    index["frimarkenq"] = {}
    gammalq = {}
    if os.path.exists("ut/kl_gammal.json"):
        try: gammalq = json.load(open("ut/kl_gammal.json", encoding="utf-8")).get("frimarkenq", {})
        except Exception: gammalq = {}
    for m in ("aifs", "ifs"):
        d = las_modell(m, "q")
        if not d: continue
        g = gammalq.get(m, {}); finns = set(g.get("i", [])) if g.get("dtg") == d["dtg"] else set(); ant = 0
        for i, a in sorted(d["p"].items()):
            if i not in finns:
                fil = f"ut/kluster/q_{m}_{i}.bin.gz"
                with gzip.open(fil, "wb", compresslevel=6) as fh: fh.write(np.ascontiguousarray(a, dtype="<u2").tobytes())
                if aws("cp", fil, f"{B}{m}/{d['dtg']}/q_{i}.bin.gz", "--content-type", "application/octet-stream").returncode: continue
                ant += 1
            finns.add(i)
        index["frimarkenq"][m] = {"dtg": d["dtg"], "ref": d["ref"], "tider": d["tider"], "i": sorted(finns), "medl": int(next(iter(d["p"].values())).shape[0])}
        print(f"  marktryck K5 {m} {d['dtg']}: {len(finns)} tider ({ant} nya)", flush=True)
    # 11/12 (felrapport 7): filerna får körningens tagg i namnet (<set>_<fönster>.<tagg>.bin.gz) och index["set"][x]["bin"] = tagg.
    # Ordning: nya filer upp -> index upp -> SIST bort med omräknade sets gamla filer. Förr togs de gamla bort FÖRE uppladdningen,
    # så en sida som bytte metod mitt i en körning fick 404 och behöll de gamla isobarerna (korten bytte, kartan inte).
    # Det otaggade namnet skrivs också (äldre sidor i cache) - tas bort i en senare version.
    tagg = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    for k in omraknade:
        if k in index["set"]: index["set"][k]["bin"] = tagg
    for namn, data in alla_bin.items():
        with gzip.open(f"ut/kluster/{namn}.bin.gz", "wb", compresslevel=6) as fh: fh.write(data)
        aws("cp", f"ut/kluster/{namn}.bin.gz", B + "kluster/" + namn + "." + tagg + ".bin.gz", "--content-type", "application/octet-stream")
        aws("cp", f"ut/kluster/{namn}.bin.gz", B + "kluster/" + namn + ".bin.gz", "--content-type", "application/octet-stream")
    with open("ut/kluster/index.json", "w", encoding="utf-8") as fh: json.dump(index, fh, ensure_ascii=False)
    aws("cp", "ut/kluster/index.json", B + "kluster/index.json", "--content-type", "application/json", "--cache-control", "no-store")
    # gamla taggade filer för omräknade set bort först nu (sidor med äldre index hinner byta). Mönstret <set>_<siffror>.<tagg> -
    # "ifs_*" skulle annars även träffa "ifs_m_*", därför exakt fönsternummer-mönster.
    time.sleep(60)
    for namn in sorted(omraknade):
        aws("rm", "--recursive", B + "kluster/", "--exclude", "*", "--include", namn + "_[0-9].*.bin.gz", "--include", namn + "_[0-9][0-9].*.bin.gz",
            "--exclude", namn + "_*." + tagg + ".bin.gz")
    print("Kluster klara:", {k: [(x["nr"], x["k"]) for x in v["fonster"]] for k, v in index["set"].items()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
