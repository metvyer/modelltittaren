// ===================================================================
//  STRALGANG (NYTT 28/11 kvall, Jakob: "kor 1, 2 och 3") - del av fliken Ledskikt
// ===================================================================
// 1) Stralgang i punktens profil: solfjader av strålar fran antennhojden, platt jord med modifierad refraktivitet M
//    (jordens krokning ingar i M): dtheta/dx = 1e-6 * dM/dz, dz/dx = theta. Reflektion i ytan. Luften antas lika overallt.
// 2) Langs en linje (tva klick pa kartan, start = antennen): M-profiler var ~2,5 km for vald timme (MEPS medlem 0),
//    strålarna gar genom en M som andras med avstandet. Kostnad hos thredds: rutan runt linjen = samma antal falt som en
//    punkt (35-45 nivaer x T och q for en timme) - uppackning av hela falt ar det dyra, inte antal punkter.
// 3) Parabolisk ekvation (split-step Fourier, smal vinkel, Levy 2000): falt over hojd och avstand for vald frekvens,
//    horisontell polarisation, perfekt ledande plan yta (udda spegling), absorberande skikt i ovre halvan, gaussisk
//    antenn (halveffektsbredd STR_BETA) riktad horisontellt. Visas som utbredningsfaktor F (dB mot fritt rum).
// Under lagsta modellnivan (ca 12 m): over hav ytskiktsmodellen (ledAvd i led.js), over land standardgradient.
// Terrang ingar INTE (ytan ar plan, hojd over modellens mark). Allt raknas i webblasaren.
// Bryter: STR_PA = false slacker allt (knappar, rutor, kartlinje) utan att koden tas bort.
const STR_PA = true;   // 15/12 Jakob: pa igen (var slackt 28/11)
const STR_BETA = 3;           // antennens halveffektsbredd (grader) i PE
const STR_STD = 0.118;        // standardgradient dM/dz (M per m) = dN/dz -39 N/km, anvands utanfor profilen
const STR_FREKV = [[1e8, "100 MHz"], [3e8, "300 MHz"], [1e9, "1 GHz"], [3e9, "3 GHz"], [5.6e9, "5,6 GHz"], [9.4e9, "9,4 GHz"]];
let STR = (() => { let o = {}; try { o = JSON.parse(lasa("mt:stral") || "{}"); } catch (e) {}
  return { pa: o.pa === true, ant: o.ant || 20, vink: o.vink || "lag", v0: isFinite(o.v0) ? o.v0 : -0.5, v1: isFinite(o.v1) ? o.v1 : 1, km: o.km || 200, hmax: o.hmax || 1000, lage: o.lage || "punkt", pe: o.pe === true, f: o.f || 3e9,
    linje: o.linje || null, valj: 0, ldata: null, lnyck: "", lpagar: "", peRes: null, peNyck: "", peRaknar: false }; })();
const strSpara = () => lagra("mt:stral", JSON.stringify({ pa: STR.pa, ant: STR.ant, vink: STR.vink, v0: STR.v0, v1: STR.v1, km: STR.km, hmax: STR.hmax, lage: STR.lage, pe: STR.pe, f: STR.f, linje: STR.linje }));
// 15/12 (Jakob): snurra medan något pågår (text som slutar med "…"), och samma text mitt i diagrammet som väntar
let strSnurrT = 0, strSnurrN = 0;
const strStatus = (t, svgId) => { const e = $("strStatus"); clearInterval(strSnurrT); if (!e) return; t = t || "";
  const pagar = /…\s*$/.test(t), snurr = "◐◓◑◒"; e.textContent = (pagar ? snurr[0] + " " : "") + t;
  if (pagar) strSnurrT = setInterval(() => { e.textContent = snurr[++strSnurrN % 4] + " " + t; }, 300);
  if (svgId && pagar) { const S = $(svgId); if (S) { S.textContent = ""; S.setAttribute("viewBox", "0 0 900 300");
    S.appendChild(el("rect", { x: 0, y: 0, width: 900, height: 300, fill: "none", stroke: ledFarg("--grid") }));
    S.appendChild(el("text", { x: 450, y: 150, "font-size": 15, "text-anchor": "middle", fill: ledFarg("--dim") }, t)); } } };
const STR_VINK = { lag: [-0.5, 1, 0.05, "−0,5° till +1°"], smal: [-0.2, 0.5, 0.025, "−0,2° till +0,5°"], bred: [-1, 3, 0.1, "−1° till +3°"] };

// ---------------- M-profil for en kolumn ----------------
// T, q (nerifran och upp, modellnivaer), p (Pa) och ps -> punkter {z, M} nerifran och upp, med ytskiktsmodellen under
// lagsta nivan over hav. Samma hojdberakning som ledProfil (hypsometriskt med virtuell temperatur).
function strKolumn(T, q, p, ps, sst, ws) {
  const pt = []; let zf = 0, pf = ps, tvf = T[0] * (1 + 0.608 * q[0]);
  for (let i = 0; i < T.length; i++) { if (!isFinite(T[i])) continue; const tv = T[i] * (1 + 0.608 * q[i]), z = zf + RD / G0 * (tv + tvf) / 2 * Math.log(pf / p[i]);
    const e = q[i] * (p[i] / 100) / (0.622 + 0.378 * q[i]); pt.push({ z, M: 77.6 * (p[i] / 100) / T[i] + 3.73e5 * e / (T[i] * T[i]) + 0.157 * z, T: T[i], q: q[i], p: p[i] }); zf = z; pf = p[i]; tvf = tv; }
  if (!pt.length) return null;
  const lv = pt[0], avd = ledAvd(sst, ps, lv.T, lv.q, lv.p, lv.z, ws);
  const ut = []; if (avd) { const d = lv.M - avd.prof.reduce((a, b) => Math.abs(b.z - lv.z) < Math.abs(a.z - lv.z) ? b : a).M;   // skarva ihop vid lagsta nivan
    for (const a of avd.prof) if (a.z < lv.z) ut.push({ z: a.z, M: a.M + d * a.z / lv.z }); }
  return { pt: ut.concat(pt.map(a => ({ z: a.z, M: a.M }))), hav: !!avd, avd };
}
// M pa jamnt rutnat (dz m, nz punkter); utanfor profilen standardgradient
function strGrid(kol, dz, nz) {
  const g = new Float64Array(nz), P = kol.pt; let j = 0;
  for (let i = 0; i < nz; i++) { const z = i * dz;
    if (z <= P[0].z) { g[i] = P[0].M - STR_STD * (P[0].z - z); continue; }
    while (j + 1 < P.length && P[j + 1].z < z) j++;
    if (j + 1 >= P.length) { g[i] = P[P.length - 1].M + STR_STD * (z - P[P.length - 1].z); continue; }
    const a = P[j], b = P[j + 1]; g[i] = a.M + (b.M - a.M) * (z - a.z) / (b.z - a.z || 1); }
  return g;
}
// punktens profil for vald timme ur LED.data (samma data som diagrammen)
function strPunktKol() {
  const D = LED.data; if (!D) return null; const t = LED.t, ps = D.ps[t]; if (!(ps > 0)) return null;
  const T = [], q = [], p = [];
  for (let k = EXP_NIV - 1; k >= D.kTop; k--) { const j = t * D.nk + (k - D.kTop); T.push(D.T[j]); q.push(D.q[j]); p.push(D.ab.ap[k] + D.ab.b[k] * ps); }
  return strKolumn(T, q, p, ps, D.sst ? D.sst[t] : NaN, D.ws ? D.ws[t] : NaN);
}

// ---------------- linjens data (steg 2) ----------------
function strLinjePunkter() {   // rutor langs linjen var ~2,5 km (start = antennen)
  const L = STR.linje; if (!L) return null; const a = ruta(L[0], L[1]), b = ruta(L[2], L[3]); if (!a || !b) return null;
  const km = Math.min(400, avstand(L[0], L[1], L[2], L[3])), n = Math.max(2, Math.round(km / 2.5) + 1), u = [];
  for (let i = 0; i < n; i++) { const f = i / (n - 1), fa = rutaF(L[0], L[1]), fb = rutaF(L[2], L[3]); u.push({ r: f * km, ix: Math.round(fa.fx + (fb.fx - fa.fx) * f), iy: Math.round(fa.fy + (fb.fy - fa.fy) * f) }); }
  return { km, u };
}
async function strHamtaLinje() {
  const LP = strLinjePunkter(); if (!LP || !LED.data) return null;
  const t = LED.t, nyck = "terr2:" + M0F.dtg + ":" + t + ":" + STR.linje.map(v => v.toFixed(3)).join(",");
  if (typeof terrLadda === "function") await terrLadda();   // 15/12: modellterrängen (sparad hos oss, ingen hämtning från met.no)
  if (STR.ldata && STR.lnyck === nyck) return STR.ldata; if (STR.lpagar === nyck) return null; STR.lpagar = nyck;
  const ab = await expAB(), kTop = LED.data.kTop, nk = EXP_NIV - kTop;
  let y0 = 1e9, y1 = -1, x0 = 1e9, x1 = -1; for (const q of LP.u) { y0 = Math.min(y0, q.iy); y1 = Math.max(y1, q.iy); x0 = Math.min(x0, q.ix); x1 = Math.max(x1, q.ix); }
  const ny = y1 - y0 + 1, nx = x1 - x0 + 1, n = ny * nx, yx = "[" + y0 + ":" + y1 + "][" + x0 + ":" + x1 + "]", t0 = performance.now();
  const txt = "Hämtar profiler längs linjen (" + Math.round(LP.km) + " km, " + ny + "×" + nx + " rutor, " + nk + " nivåer, timme +" + t + ")", klara = [0];
  strStatus(txt + " – 0 av 5 delar …", "strSvg");
  const del = pr => pr.then(v => { klara[0]++; strStatus(txt + " – " + klara[0] + " av 5 delar …", "strSvg"); return v; });
  try {
    const [T, Q, PS, SST, WS] = await Promise.all([del(expVar("air_temperature_ml", "[" + t + "][" + kTop + ":" + (EXP_NIV - 1) + "]" + yx, nk * n)), del(expVar("specific_humidity_ml", "[" + t + "][" + kTop + ":" + (EXP_NIV - 1) + "]" + yx, nk * n)),
      del(expVar("surface_air_pressure", "[" + t + "][0]" + yx, n)), del(expVar("SFX_SST", "[" + t + "][0]" + yx, n).catch(() => null)), del(expVar("wind_speed", "[" + t + "][0]" + yx, n).catch(() => null))]);
    const prof = [];
    for (const q of LP.u) { const c = (q.iy - y0) * nx + (q.ix - x0), ps = PS[c], Tk = [], Qk = [], Pk = [];
      for (let k = EXP_NIV - 1; k >= kTop; k--) { const j = (k - kTop) * n + c; Tk.push(T[j]); Qk.push(Math.max(0, Q[j])); Pk.push(ab.ap[k] + ab.b[k] * ps); }
      const kol = strKolumn(Tk, Qk, Pk, ps, SST ? SST[c] : NaN, WS ? WS[c] : NaN);
      const zt = typeof terrH === "function" ? Math.max(0, terrH(q.ix, q.iy) || 0) : 0, land = typeof terrL === "function" ? terrL(q.ix, q.iy) >= 50 : !(kol && kol.hav);
      if (kol) prof.push({ r: q.r, kol, zt, land }); }
    STR.ldata = { km: LP.km, prof, t, dtg: M0F.dtg }; STR.lnyck = nyck;
    strStatus("Linjen klar på " + ((performance.now() - t0) / 1000).toFixed(1) + " s: " + prof.length + " profiler, " + prof.filter(p => p.kol.hav).length + " över hav.");
    return STR.ldata;
  } catch (e) { strStatus("Linjen kunde inte hämtas (" + e.message + ")."); return null; }
  finally { if (STR.lpagar === nyck) STR.lpagar = ""; }
}

// ---------------- underlag: M som funktion av avstand och hojd ----------------
// Returnerar { r: [km], g: [Float64Array M per 1 m], dz: 1, nz } - en profil (punkt) eller manga (linje)
function strUnderlag(hTopp) {
  const nz = Math.ceil(hTopp) + 1;
  if (STR.lage === "linje") { const L = STR.ldata; if (!L || L.t !== LED.t || L.dtg !== M0F.dtg) return null;
    // 15/12 (Jakob): höjd över havet - varje profil flyttas upp med terrängen (M ökar med 0,157/m, så M-nivån följer med)
    const g = L.prof.map(p => { const G = strGrid(p.kol, 1, nz), zt = Math.round(p.zt || 0); if (!zt) return G; const H = new Float64Array(nz);
      for (let z = 0; z < nz; z++) H[z] = z < zt ? G[0] + 0.157 * zt - 0.118 * (zt - z) : G[Math.min(nz - 1, z - zt)] + 0.157 * zt; return H; });
    return { r: L.prof.map(p => p.r), g, dz: 1, nz, km: L.km, hav: L.prof.map(p => p.kol.hav), zt: L.prof.map(p => p.zt || 0), land: L.prof.map(p => p.land), msl: true }; }
  const k = strPunktKol(); if (!k) return null; return { r: [0], g: [strGrid(k, 1, nz)], dz: 1, nz, km: STR.km, hav: [k.hav] };
}
// terrängen (m ö. havet) och om det är land vid x km längs linjen
function strTerr(U, x) { if (!U.zt) return [0, false]; let i = 0; while (i + 2 < U.r.length && U.r[i + 1] < x) i++;
  const f = Math.max(0, Math.min(1, (x - U.r[i]) / (U.r[i + 1] - U.r[i] || 1))), j = i + 1 < U.r.length ? i + 1 : i; return [(1 - f) * U.zt[i] + f * U.zt[j], f < 0.5 ? U.land[i] : U.land[j]]; }
// M och dM/dz i (x km, z m) - linjar interpolation i avstand mellan profilerna
function strMvid(U, x) { if (U.r.length === 1) return [U.g[0], U.g[0], 0]; let i = 0; while (i + 2 < U.r.length && U.r[i + 1] < x) i++;
  const f = Math.max(0, Math.min(1, (x - U.r[i]) / (U.r[i + 1] - U.r[i] || 1))); return [U.g[i], U.g[i + 1], f]; }

// ---------------- 1) stralgang ----------------
function strStralar(U, km, h0, vink) {
  const dx = 100, nsteg = Math.round(km * 1000 / dx), [a0, a1, st] = vink, ut = [], zMax = U.nz - 2;
  const dMdz = (G, z) => { const i = Math.max(0, Math.min(zMax - 1, Math.floor(z))); return G[i + 1] - G[i]; };
  // 15/12: tan/cos i stegen så att även branta vinklar (utbildning, upp till ±89°) blir rätt
  for (let a = a0; a <= a1 + 1e-9; a += st) {
    let z = h0, th = a * Math.PI / 180, stopp = false; const pts = [[0, z]];
    for (let s = 1; s <= nsteg; s++) { const x = s * dx / 1000, [G1, G2, f] = strMvid(U, x), g = (1 - f) * dMdz(G1, z) + f * dMdz(G2, z);
      th += 1e-6 * g * dx * Math.cos(th); z += Math.tan(th) * dx;
      // 15/12 (Jakob): mot ytan - studs över vatten, stopp (kryss) över land och mot terräng som reser sig
      const [zt, land] = strTerr(U, x);
      if (z < zt) { if (land) { pts.push([x, zt]); stopp = true; break; } z = 2 * zt - z; th = -th; }
      if (z > zMax) { pts.push([x, z]); break; } if (s % 5 === 0) pts.push([x, z]); }
    ut.push({ a, pts, stopp });
  }
  return ut;
}
// ---------------- 3) parabolisk ekvation ----------------
function strFFT(re, im, inv) {   // radix 2, pa plats
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const ang = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const a = i + k, b = a + h, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
// Returnerar { F: Float32Array (kolumn x rad) utbredningsfaktor dB, nk, nr, km, hTopp, dz, thMax, N } - kors i bitar (async)
async function strPE(U, km, h0, f, hTopp, avbryt) {
  const lam = 3e8 / f, k = 2 * Math.PI / lam, beta = STR_BETA * Math.PI / 180;
  const Zt = 2 * hTopp; let thMax = 5 * Math.PI / 180, dz = lam / (2 * Math.sin(thMax)), N = 1; while (N * dz < Zt) N <<= 1;
  if (N > 8192) { N = 8192; dz = Zt / N; thMax = Math.asin(Math.min(1, lam / (2 * dz))); }
  const L = 2 * N, re = new Float64Array(L), im = new Float64Array(L), A = k * beta / (2 * Math.sqrt(2 * Math.PI * Math.LN2)), c = k * k * beta * beta / (8 * Math.LN2);
  for (let j = 0; j < L; j++) { const z = (j < N ? j : j - L) * dz; re[j] = A * (Math.exp(-c * (z - h0) ** 2) - Math.exp(-c * (z + h0) ** 2)); }
  const dx = km <= 100 ? 250 : 500, nsteg = Math.round(km * 1000 / dx), pr = new Float64Array(L), pi_ = new Float64Array(L);
  // vinkelfilter: vagor brantare an ca thMax dampas mjukt (annars viks de tillbaka som brus i skuggan)
  const pM = k * Math.sin(thMax);
  for (let j = 0; j < L; j++) { const p = 2 * Math.PI * (j < N ? j : j - L) / (L * dz), ph = -p * p * dx / (2 * k), ap = Math.abs(p) / pM;
    const w = ap < 0.6 ? 1 : ap > 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * (ap - 0.6) / 0.4)); pr[j] = Math.cos(ph) * w; pi_[j] = Math.sin(ph) * w; }
  const fon = new Float64Array(N); for (let j = 0; j < N; j++) { const z = j * dz; fon[j] = z < hTopp * 1.25 ? 1 : 0.5 * (1 + Math.cos(Math.PI * (z - hTopp * 1.25) / (Zt - hTopp * 1.25))); }
  const nr = 200, F = new Float32Array(nsteg * nr), mz = new Float64Array(N);
  for (let s = 1; s <= nsteg; s++) {
    const x = s * dx; strFFT(re, im, false);
    for (let j = 0; j < L; j++) { const a = re[j], b = im[j]; re[j] = a * pr[j] - b * pi_[j]; im[j] = a * pi_[j] + b * pr[j]; }
    strFFT(re, im, true);
    const [G1, G2, fr] = strMvid(U, x / 1000), gz = Math.min(U.nz - 1, 1e9);
    for (let j = 0; j < N; j++) { const z = j * dz, i = Math.min(gz - 1, Math.floor(z)), w = z - i;
      const M1 = G1[i] + (G1[Math.min(gz - 1, i + 1)] - G1[i]) * w, M2 = G2[i] + (G2[Math.min(gz - 1, i + 1)] - G2[i]) * w; mz[j] = ((1 - fr) * M1 + fr * M2) * 1e-6; }
    const m0 = mz[0];
    for (let j = 0; j < N; j++) { const ph = k * dx * (mz[j] - m0), cr = Math.cos(ph) * fon[j], ci = Math.sin(ph) * fon[j], a = re[j], b = im[j];
      re[j] = a * cr - b * ci; im[j] = a * ci + b * cr; if (j) { re[L - j] = -re[j]; im[L - j] = -im[j]; } }
    re[0] = 0; im[0] = 0; re[N] = 0; im[N] = 0;
    if (U.zt) { const zt = strTerr(U, x / 1000)[0]; if (zt > 0) { const jt = Math.min(N - 1, Math.ceil(zt / dz)); for (let j = 1; j <= jt; j++) { re[j] = 0; im[j] = 0; re[L - j] = 0; im[L - j] = 0; } } }   // 15/12: terrängen skuggar (trappsteg)
    for (let r = 0; r < nr; r++) { const z = (r + 0.5) / nr * hTopp, j = Math.min(N - 2, Math.floor(z / dz)), w = z / dz - j, a = Math.hypot(re[j] * (1 - w) + re[j + 1] * w, im[j] * (1 - w) + im[j + 1] * w);
      F[(s - 1) * nr + r] = 20 * Math.log10(a + 1e-30) + 10 * Math.log10(x) + 10 * Math.log10(lam); }
    if (s % 25 === 0) { strStatus("Räknar PE " + Math.round(s / nsteg * 100) + " % (" + N + " punkter i höjdled, Δz " + ledKomma(dz, 2) + " m) …", s === 25 ? "strPeSvg" : null);
      if (s > 25) { const tx = $("strPeSvg").querySelector("text"); if (tx && !$("strPeSvg")._E) tx.textContent = "Räknar PE " + Math.round(s / nsteg * 100) + " % …"; } await new Promise(r => setTimeout(r, 0)); if (avbryt()) return null; }
  }
  return { F, nk: nsteg, nr, km, hTopp, dz, thMax: thMax * 180 / Math.PI, N, f };
}

// ---------------- ritning ----------------
const strFFarg = v => { const S = [[-40, "#1e1b4b"], [-30, "#312e81"], [-20, "#3b82f6"], [-10, "#93c5fd"], [-3, "#f1f5f9"], [3, "#fde68a"], [6, "#f59e0b"], [10, "#dc2626"], [1e9, "#7f1d1d"]]; for (const [g, c] of S) if (v < g) return c; return "#7f1d1d"; };
function strAxlar(S, G, km, hTopp, rubrik, msl) {
  const fg = ledFarg("--fg"), dim = ledFarg("--dim"), grid = ledFarg("--grid");
  const sh = ledStegM(hTopp); for (let z = 0; z <= hTopp + 1e-6; z += sh) { const y = G.yB - z / hTopp * (G.yB - G.yT);
    S.appendChild(el("line", { x1: G.xL, x2: G.xR, y1: y, y2: y, stroke: grid, "stroke-width": 0.5 })); S.appendChild(el("text", { x: G.xL - 4, y: y + 3, "font-size": 10, "text-anchor": "end", fill: dim }, String(z))); }
  const sx = km > 200 ? 50 : km > 80 ? 20 : 10; for (let x = 0; x <= km + 1e-6; x += sx) { const px = G.xL + x / km * (G.xR - G.xL);
    S.appendChild(el("line", { x1: px, x2: px, y1: G.yT, y2: G.yB, stroke: grid, "stroke-width": 0.5 })); S.appendChild(el("text", { x: px, y: G.yB + 14, "font-size": 10, "text-anchor": "middle", fill: dim }, String(x))); }
  S.appendChild(el("rect", { x: G.xL, y: G.yT, width: G.xR - G.xL, height: G.yB - G.yT, fill: "none", stroke: fg }));
  S.appendChild(el("text", { x: G.xL, y: 13, "font-size": 11.5, "font-weight": 700, fill: fg }, rubrik));
  S.appendChild(el("text", { x: G.xR, y: G.yB + 27, "font-size": 10, "text-anchor": "end", fill: dim }, "km från antennen"));
  S.appendChild(el("text", { x: 2, y: G.yT - 6, "font-size": 9.5, fill: dim }, msl ? "m ö. havet" : "m ö. ytan"));
}
async function strRita() {
  const ram = $("strRam"); if (!ram) return; ram.hidden = !(STR_PA && STR.pa); if (ram.hidden || lage !== "led" || !LED.data) { strKartLinje(); return; }
  strKartLinje();
  let hTopp = STR.hmax; const km0 = STR.lage === "linje" ? null : STR.km;
  if (STR.lage === "linje") { if (!STR.linje) { strStatus("Välj en linje: tryck ”✏ Välj linje” och klicka start (antennen) och slut på kartan."); $("strSvg").textContent = ""; $("strPeSvg").textContent = ""; return; }
    const L = await strHamtaLinje(); if (!L) return; }
  const U = strUnderlag(Math.max(hTopp * 2.2, 6000) + 2500); if (!U) { strStatus("Profilen saknas för timmen."); return; }
  // 15/12 (Jakob): längs linjen höjd över havet - antennen står på terrängen vid startpunkten, diagrammet minst 300 m över högsta terrängen
  const zt0 = U.msl ? U.zt[0] : 0, h0 = STR.ant + zt0, tMax = U.msl ? Math.max(...U.zt) : 0;
  if (U.msl && (tMax + 300 > hTopp || h0 * 1.2 > hTopp)) hTopp = STR_HOJDER.find(h => h >= Math.max(tMax + 300, h0 * 1.2)) || 5000;
  const km = km0 || U.km, W = 900, H = 300, G = { xL: 52, xR: W - 14, yT: 22, yB: H - 32 };
  // --- strålar ---
  const S = $("strSvg"); S.textContent = ""; S.setAttribute("viewBox", "0 0 " + W + " " + H);
  // 15/12 (Jakob): fria vinklar - lägsta och högsta väljs själv (snabbvalen fyller i dem), ca 30 strålar
  const st_ = Math.max(0.005, (STR.v1 - STR.v0) / 30), vink = [STR.v0, STR.v1, st_, ledKomma(STR.v0, 2).replace(/,?0+$/, "").replace(/,$/, "") + "° till " + (STR.v1 > 0 ? "+" : "") + ledKomma(STR.v1, 2).replace(/,?0+$/, "").replace(/,$/, "") + "°"], R = strStralar(U, km, h0, vink);
  strAxlar(S, G, km, hTopp, "Strålgång " + (STR.lage === "linje" ? "längs linjen (" + Math.round(km) + " km)" : "i punktens profil") + " · " + ledTidText(LED.t) + " · antenn " + STR.ant + " m" + (zt0 > 5 ? " över marken (" + Math.round(h0) + " m ö.h.)" : "") + ", " + vink[3], U.msl);
  const cp = el("clipPath", { id: "strKlipp" }); cp.appendChild(el("rect", { x: G.xL, y: G.yT, width: G.xR - G.xL, height: G.yB - G.yT })); const defs = el("defs"); defs.appendChild(cp); S.appendChild(defs);
  const g = el("g", { "clip-path": "url(#strKlipp)" }); S.appendChild(g);
  const xP = x => G.xL + x / km * (G.xR - G.xL), yP = z => G.yB - z / hTopp * (G.yB - G.yT);
  // 15/12: terrängen längs linjen (modellterrängen) - land brungrått, vatten blått
  const terrRita = (par, ovanpa) => { if (!U.msl) return; const gt = el("g", { "clip-path": "url(#" + (par === S ? "strKlipp" : "strKlippP") + ")" });
    let d = "M" + xP(0).toFixed(1) + " " + G.yB; for (let i = 0; i < U.r.length; i++) d += "L" + xP(U.r[i]).toFixed(1) + " " + yP(U.zt[i]).toFixed(1); d += "L" + xP(U.r[U.r.length - 1]).toFixed(1) + " " + G.yB + "Z";
    gt.appendChild(el("path", { d, fill: "#a8a29e", stroke: "#57534e", "stroke-width": 1, opacity: ovanpa ? 0.95 : 1 }));
    for (let i = 0; i + 1 < U.r.length; i++) if (!U.land[i]) gt.appendChild(el("rect", { x: xP(U.r[i]), y: yP(U.zt[i]) - 2, width: xP(U.r[i + 1]) - xP(U.r[i]) + 0.5, height: 4, fill: "#60a5fa" }));
    par.appendChild(gt); };
  for (const r of R) { let d = ""; for (const [x, z] of r.pts) d += (d ? "L" : "M") + xP(x).toFixed(1) + " " + yP(z).toFixed(1);
    const fang = r.pts.length > 3 && Math.max(...r.pts.slice(Math.floor(r.pts.length / 2)).map(p => p[1])) < hTopp * 0.8 && r.pts[r.pts.length - 1][0] >= km * 0.98;
    const t = (r.a - vink[0]) / (vink[1] - vink[0]); g.appendChild(el("path", { d, fill: "none", stroke: "hsl(" + Math.round(260 - 220 * t) + ",70%," + (fang ? 35 : 55) + "%)", "stroke-width": fang ? 1.3 : 0.8, opacity: 0.9 })); }
  terrRita(S, false);
  // 16/12 (Jakob "Kör alt. 1"): verklig terräng (Copernicus DEM) som grön linje - längs linjen, höjd över havet
  let demL = null;
  if (U.msl && STR.lage === "linje" && typeof DEM !== "undefined" && DEM.pa) { const L_ = STR.linje, fa = rutaF(L_[0], L_[1]), fb = rutaF(L_[2], L_[3]), nyckD = L_.join(",");
    if (STR.demN !== nyckD) { const Pd = demLangs([fa.fx, fa.fy], [fb.fx, fb.fy], km), Hd = await demHojder(Pd.map(q => [q.lat, q.lon])); STR.dem = Pd.map((q, k) => ({ f: q.f, h: Hd[k] })); STR.demN = nyckD; }
    demL = STR.dem.map(q => [xP(q.f * km), yP(Math.max(0, q.h))]);
    if (!demRita(S, demL, "strKlipp", demKallaFor(demLangs([fa.fx, fa.fy], [fb.fx, fb.fy], km).map(q => [q.lat, q.lon])))) demL = null; }
  for (const r of R) if (r.stopp) { const [x, z] = r.pts[r.pts.length - 1], X = xP(x), Y = yP(z);
    g.appendChild(el("path", { d: "M" + (X - 3) + " " + (Y - 3) + "L" + (X + 3) + " " + (Y + 3) + "M" + (X - 3) + " " + (Y + 3) + "L" + (X + 3) + " " + (Y - 3), stroke: "#7f1d1d", "stroke-width": 1.4 })); }
  const ant = el("circle", { cx: xP(0) + 2, cy: yP(h0), r: 6, fill: "#111", stroke: "#fff", "stroke-width": 1.5, style: "cursor:ns-resize" }); ant.appendChild(el("title", {}, "Dra antennen upp eller ner"));
  S.appendChild(ant); S._ant = { ant, G, hTopp, yP, zt0 };
  S.appendChild(el("text", { x: G.xR - 4, y: G.yT + 12, "font-size": 9.5, "text-anchor": "end", fill: ledFarg("--dim") }, "färg = utgångsvinkel (lila lägst, gul högst) · mörkare = stannar under " + Math.round(hTopp * 0.8) + " m hela vägen" + (demL ? " · grön = verklig terräng (Copernicus DEM via Open-Meteo)" : "") + (U.msl ? " · terräng = modellens (MEPS 2,5 km, utjämnad) · × = stoppad mot land (studs bara över vatten)" : "")));
  // --- PE ---
  const P = $("strPeSvg"); $("strPeRam").hidden = !STR.pe; if (!STR.pe) { P.textContent = ""; return; }
  const nyck = [STR.lage, STR.lnyck, LED.t, M0F.dtg, STR.ant, STR.f, hTopp, km, LED.data.ry, LED.data.rx, "t2"].join("|");
  if (STR.peNyck !== nyck || !STR.peRes) {
    if (STR.peRaknar) { STR.peVantar = true; return; } STR.peRaknar = true; $("strPeSvg")._E = null; const egen = ++STR.peNr; const t0 = performance.now();
    try { const res = await strPE(U, km, h0, STR.f, hTopp, () => egen !== STR.peNr); if (!res) return; STR.peRes = res; STR.peNyck = nyck;
      strStatus("PE klar på " + ((performance.now() - t0) / 1000).toFixed(1) + " s (" + res.N + " punkter i höjdled, Δz " + ledKomma(res.dz, 2) + " m, vinklar upp till " + ledKomma(res.thMax, 1) + "°)."); }
    finally { STR.peRaknar = false; if (STR.peVantar) { STR.peVantar = false; setTimeout(strRita, 0); } }
  }
  const E = STR.peRes; P.textContent = ""; P.setAttribute("viewBox", "0 0 " + W + " " + H);
  strAxlar(P, G, km, hTopp, "Utbredningsfaktor F (dB mot fritt rum) – " + ledFText(STR.f) + ", PE, antenn " + STR.ant + " m (lob " + STR_BETA + "°, horisontell pol.)" + (U.msl ? " · modellens terräng (2,5 km) skuggar" : ""), U.msl);
  const cv = document.createElement("canvas"); cv.width = E.nk; cv.height = E.nr; const cx = cv.getContext("2d"), img = cx.createImageData(E.nk, E.nr), px = img.data;
  for (let c = 0; c < E.nk; c++) for (let r = 0; r < E.nr; r++) { const v = E.F[c * E.nr + r], col = strFFarg(v), o = ((E.nr - 1 - r) * E.nk + c) * 4;
    px[o] = parseInt(col.slice(1, 3), 16); px[o + 1] = parseInt(col.slice(3, 5), 16); px[o + 2] = parseInt(col.slice(5, 7), 16); px[o + 3] = 255; }
  cx.putImageData(img, 0, 0);
  P.insertBefore(el("image", { href: cv.toDataURL("image/png"), x: G.xL, y: G.yT, width: G.xR - G.xL, height: G.yB - G.yT, preserveAspectRatio: "none" }), P.firstChild.nextSibling);
  P._E = E; P._G = G;
  { const cp2 = el("clipPath", { id: "strKlippP" }); cp2.appendChild(el("rect", { x: G.xL, y: G.yT, width: G.xR - G.xL, height: G.yB - G.yT })); const d2 = el("defs"); d2.appendChild(cp2); P.appendChild(d2); terrRita(P, true); if (demL) demRita(P, demL, "strKlippP", DEM_KALLA); }
  // 15/12 (Jakob): antennen även i PE-diagrammet - samma värde som i strålgången, dras i vilket som helst av dem
  const antP = el("circle", { cx: xP(0) + 2, cy: yP(h0), r: 6, fill: "#111", stroke: "#fff", "stroke-width": 1.5, style: "cursor:ns-resize" }); antP.appendChild(el("title", {}, "Dra antennen upp eller ner"));
  P.appendChild(antP); P._ant = { ant: antP, G, hTopp, yP, zt0 };
  const lg = $("strPeLeg"); if (lg) { lg.textContent = ""; for (const [v, t] of [[-35, "< −30"], [-25, "−30…−20"], [-15, "−20…−10"], [-5, "−10…−3"], [0, "±3 (som fritt rum)"], [4, "+3…+6"], [8, "+6…+10"], [12, "> +10 (fångat)"]]) {
    const sp = document.createElement("span"), i = document.createElement("i"); i.style.background = strFFarg(v); sp.append(i, t + " dB"); lg.append(sp); } }
}
const STR_HOJDER = [200, 500, 1000, 2000, 3000, 5000];
// 15/12: diagrammets höjd minst 20 % över antennen (antennen upp till 4500 m - datan går till ca 5 km)
function strHojdFoljer() { if (STR.ant * 1.2 <= STR.hmax) return; STR.hmax = STR_HOJDER.find(h => h >= STR.ant * 1.2) || 5000; const s = $("strH"); if (s) s.value = String(STR.hmax); }
// 15/12 (Jakob): liten kopia av kartan vid strålgången medan man väljer linje (<use> på kartans lager - samma innehåll)
// (kopior av lagren - <use> fick inte sidans stilar). Egen linje/prick ritas i minikartan.
const STR_MINI_LAGER = ["kGeo", "kLedK", "kKust", "kLed"];   // havet = bakgrundsfärgen
function strMini() {
  const ram = $("strMiniRam"), S = $("strMini"); if (!ram || !S) return; ram.hidden = !(STR_PA && STR.pa && STR.valj && lage === "led"); if (ram.hidden) return;
  if (!S._klar) { S.textContent = ""; for (const id of STR_MINI_LAGER) { const o = $(id); if (!o) continue; const k = o.cloneNode(true); k.removeAttribute("id"); k.querySelectorAll("[id]").forEach(e => e.removeAttribute("id")); S.appendChild(k); }
    S.appendChild(el("g", { class: "strMiniLinje" })); S._klar = true; }
  S.setAttribute("viewBox", vb.x + " " + vb.y + " " + vb.w + " " + vb.h); strMiniLinje();
}
function strMiniLinje() {
  const S = $("strMini"), g = S && S.querySelector(".strMiniLinje"); if (!g) return; g.textContent = ""; if (STR.valj !== 2 || !STR.nyStart) return;
  const a = rutaF(STR.nyStart[0], STR.nyStart[1]), ya = KY - 1 - a.fy, sk = vb.w / Math.max(1, S.clientWidth);
  if (STR.mus) g.appendChild(el("line", { x1: a.fx, y1: ya, x2: STR.mus.x, y2: STR.mus.y, stroke: "#7c3aed", "stroke-width": 2.5, "stroke-dasharray": "6 4", "vector-effect": "non-scaling-stroke" }));
  g.appendChild(el("circle", { cx: a.fx, cy: ya, r: 5 * sk, fill: "#7c3aed", stroke: "#fff", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke" }));
}
// linjen pa kartan (lila streckad, antennen = fylld prick)
function strKartLinje() {
  const g = $("kStral"); if (!g) return; g.textContent = ""; if (!(STR_PA && STR.pa) || lage !== "led") return;
  // 15/12 (Jakob): efter första klicket syns startpunkten och en linje till muspekaren
  if (STR.valj === 2 && STR.nyStart) { const a = rutaF(STR.nyStart[0], STR.nyStart[1]), svg = $("karta"), s = vb.w / Math.max(1, svg.clientWidth), ya = KY - 1 - a.fy;
    if (STR.mus) for (const [f, w] of [["#fff", 5], ["#7c3aed", 2.5]]) g.appendChild(el("line", { x1: a.fx, y1: ya, x2: STR.mus.x, y2: STR.mus.y, stroke: f, "stroke-width": w, "stroke-dasharray": f === "#fff" ? null : "6 4", "vector-effect": "non-scaling-stroke", style: "pointer-events:none" }));
    g.appendChild(el("circle", { cx: a.fx, cy: ya, r: 5 * s, fill: "#7c3aed", stroke: "#fff", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke", style: "pointer-events:none" })); return; }
  if (STR.lage !== "linje" || !STR.linje) return;
  const a = rutaF(STR.linje[0], STR.linje[1]), b = rutaF(STR.linje[2], STR.linje[3]), svg = $("karta"), s = vb.w / Math.max(1, svg.clientWidth);
  const ya = KY - 1 - a.fy, yb = KY - 1 - b.fy;
  for (const [f, w] of [["#fff", 5], ["#7c3aed", 2.5]]) g.appendChild(el("line", { x1: a.fx, y1: ya, x2: b.fx, y2: yb, stroke: f, "stroke-width": w, "stroke-dasharray": f === "#fff" ? null : "6 4", "vector-effect": "non-scaling-stroke" }));
  g.appendChild(el("circle", { cx: a.fx, cy: ya, r: 5 * s, fill: "#7c3aed", stroke: "#fff", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke" }));
  g.appendChild(el("circle", { cx: b.fx, cy: yb, r: 4 * s, fill: "#fff", stroke: "#7c3aed", "stroke-width": 2, "vector-effect": "non-scaling-stroke" }));
}
// klick pa kartan nar man valjer linje - returnerar true om klicket togs
function strKartKlick(lat, lon) {
  if (!(STR_PA && STR.pa) || !STR.valj) return false;
  if (STR.valj === 1) { STR.nyStart = [lat, lon]; STR.valj = 2; strStatus("Klicka slutpunkten (högst 400 km bort) – Esc avbryter."); strKartLinje(); return true; }
  STR.linje = [STR.nyStart[0], STR.nyStart[1], lat, lon]; STR.valj = 0; STR.ldata = null; STR.lnyck = ""; STR.lage = "linje"; $("strLage").value = "linje"; strSpara();
  $("strValj").setAttribute("aria-pressed", "false"); strMini(); strRita(); return true;
}
let strTimer = 0; const strRitaSnart = () => { if (!(STR_PA && STR.pa)) { strKartLinje(); return; } clearTimeout(strTimer); strTimer = setTimeout(strRita, STR.lage === "linje" ? 700 : 250); };
(function strInit() {
  if (!$("strRam") || !STR_PA) { const k = $("strKnapp"); if (k) k.hidden = true; return; }
  const kn = $("strKnapp"); kn.hidden = false; kn.setAttribute("aria-pressed", String(STR.pa));
  kn.addEventListener("click", () => { STR.pa = !STR.pa; kn.setAttribute("aria-pressed", String(STR.pa)); strSpara(); strRita(); if (STR.pa) setTimeout(() => $("strRam").scrollIntoView({ behavior: "smooth", block: "nearest" }), 50); });
  const sel = (id, lista, nyckel, tal) => { const s = $(id); for (const [v, t] of lista) s.add(new Option(t, v)); s.value = String(STR[nyckel]); if (s.selectedIndex < 0) s.selectedIndex = 0;
    s.addEventListener("change", () => { STR[nyckel] = tal ? +s.value : s.value; strSpara(); strRita(); }); };
  sel("strVink", [["egen", "Egna"], ...Object.entries(STR_VINK).map(([k, v]) => [k, v[3]])], "vink", false);
  const v0 = $("strV0"), v1 = $("strV1"); v0.value = STR.v0; v1.value = STR.v1;
  const vinkNy = () => { let a = +v0.value, b = +v1.value; if (!isFinite(a) || !isFinite(b)) return; a = Math.max(-89, Math.min(89, a)); b = Math.max(-89, Math.min(89, b)); if (b <= a) b = a + 0.1;
    STR.v0 = a; STR.v1 = b; v0.value = a; v1.value = +b.toFixed(3); STR.vink = "egen"; $("strVink").value = "egen"; strSpara(); strRita(); };
  v0.addEventListener("change", vinkNy); v1.addEventListener("change", vinkNy);
  $("strVink").addEventListener("change", () => { const p_ = STR_VINK[$("strVink").value]; if (!p_) return; STR.v0 = p_[0]; STR.v1 = p_[1]; v0.value = p_[0]; v1.value = p_[1]; strSpara(); strRita(); });
  sel("strKm", [[50, "50 km"], [100, "100 km"], [200, "200 km"], [300, "300 km"]], "km", true);
  sel("strH", STR_HOJDER.map(h => [h, h + " m"]), "hmax", true);
  sel("strLage", [["punkt", "Punktens profil (samma överallt)"], ["linje", "Längs en linje på kartan"]], "lage", false);
  sel("strF", STR_FREKV.map(([f, t]) => [f, t]), "f", true);
  const an = $("strAnt"); an.value = STR.ant; an.addEventListener("change", () => { STR.ant = Math.max(1, Math.min(4500, +an.value || 20)); an.value = STR.ant; strHojdFoljer(); strSpara(); strRita(); });
  const pe = $("strPe"); pe.checked = STR.pe; pe.addEventListener("change", () => { STR.pe = pe.checked; strSpara(); strRita(); });
  // 15/12: linje till muspekaren medan slutpunkten väljs, Esc avbryter; antennen dras i diagrammet
  $("karta").addEventListener("mousemove", ev => { if (STR.valj !== 2 || lage !== "led") return; STR.mus = kartPunkt(ev); strKartLinje(); strMiniLinje(); });
  document.addEventListener("keydown", ev => { if (ev.key === "Escape" && STR.valj) { STR.valj = 0; STR.nyStart = null; STR.mus = null; $("strValj").setAttribute("aria-pressed", "false"); strStatus("Avbrutet."); strKartLinje(); strMini(); } });
  for (const id of ["strSvg", "strPeSvg"]) { const S_ = $(id); let drar = false;
    const zUr = ev => { const A = S_._ant; if (!A) return NaN; const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(S_.getScreenCTM().inverse()); const z = Math.max(1, Math.min(4500, (A.G.yB - p.y) / (A.G.yB - A.G.yT) * A.hTopp - (A.zt0 || 0)));
      // 15/12 (Jakob): dragen antenn i jämna steg - 10 m upp till 100 m, 50 m upp till 1000 m, sedan 100 m (rutan tar hela meter)
      const st = z < 100 ? 10 : z < 1000 ? 50 : 100; return Math.max(10, Math.min(4500, Math.round(z / st) * st)); };
    S_.addEventListener("pointerdown", ev => { const A = S_._ant; if (!A || ev.target !== A.ant) return; drar = true; S_.setPointerCapture(ev.pointerId); ev.preventDefault(); });
    S_.addEventListener("pointermove", ev => { if (!drar) return; const z = zUr(ev); if (!isFinite(z)) return;
      for (const id2 of ["strSvg", "strPeSvg"]) { const A = $(id2)._ant; if (A) A.ant.setAttribute("cy", A.yP(Math.min(z + (A.zt0 || 0), A.hTopp))); }   // båda prickarna följer med
      strStatus("Antenn " + z + " m – släpp för att räkna om"); });
    S_.addEventListener("pointerup", ev => { if (!drar) return; drar = false; const z = zUr(ev); if (!isFinite(z)) return; STR.ant = z; $("strAnt").value = z; strHojdFoljer(); strSpara(); strRita(); }); }
  { const M_ = $("strMini"), pt = ev => new DOMPoint(ev.clientX, ev.clientY).matrixTransform(M_.getScreenCTM().inverse());
    M_.addEventListener("mousemove", ev => { if (STR.valj !== 2) return; const p = pt(ev); STR.mus = { x: p.x, y: p.y }; strKartLinje(); strMiniLinje(); });
    M_.addEventListener("click", ev => { if (!STR.valj) return; const p = pt(ev), ll = franRuta(p.x, KY - 1 - p.y); strKartKlick(ll.lat, ll.lon); strMini(); }); }
  { const tryck = () => { if (typeof demKnapp === "function") { const kb = demKnapp(() => strRita()); kb.style.marginLeft = "6px"; $("strValj").after(kb); } else setTimeout(tryck, 300); }; tryck(); }   /* 16/12: Verklig terräng (dem.js) */
  $("strValj").addEventListener("click", () => { STR.valj = STR.valj ? 0 : 1; STR.nyStart = null; STR.mus = null; $("strMini")._klar = false; setTimeout(strMini, 0); $("strValj").setAttribute("aria-pressed", String(!!STR.valj)); strStatus(STR.valj ? "Klicka startpunkten (antennen) på kartan." : ""); });
  STR.peNr = 0;
})();
