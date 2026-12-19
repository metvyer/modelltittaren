// snitt.js - 19/12 (Jakob "Kör allt"): fliken SNITT - vertikalsnitt (vertical cross section) ur MEPS medlem 0.
// Sträckan på x-axeln, höjden (m ö.h.) på y-axeln: molnmängd / fuktighet / temperatur / vind som färg, isotermer 0, −10, −20 °C,
// vindflaggor och terrängen i botten. Två sorters linjer:
//  • vc-linje: met.no:s fasta snitt (meps_det_vc, 37 370 punkter längs ca 800 linjer). En timme för hela linjen = ETT litet anrop
//    (~1 s) - hela körningen går att bläddra/spela. Linjerna ritas lila på kartan; klick väljer.
//  • Egen rutt: klicka punkter på kartan. Varje punkt längs rutten (ca var 5:e km) hämtas ur vc om en vc-punkt ligger inom 3 km,
//    annars ur hela modellytan i små rutor (12 × 12 rutor per anrop, ~3 s styck, sex samtidigt). Ju mer av rutten som följer
//    lila linjer desto snabbare - remsan under diagrammet visar vad som kom ur vc.
// Tid: UNDER RESAN = varje punkt visas vid den tid man passerar den (avresa → ankomst, jämn fart), eller SAMTIDIGT = hela
// sträckan vid ett klockslag (reglage, ◀ ▶). Inga nycklar, inget sparas utanför webbläsaren (mt:sn*).
const SN_VC_KM = 3, SN_STEG_KM = 5, SN_BOX = 12, SN_SAMTIDIGT = 6, SN_MAXPKT = 170;
const SN = { lage: lasa("mt:snLage") === "rutt" ? "rutt" : "vc", linje: +(lasa("mt:snLinje") || -1), rutt: [], tid: lasa("mt:snTid") === "samt" ? "samt" : "resa",
  topp: +(lasa("mt:snTopp") || 4000), falt: lasa("mt:snFalt") || "moln", isb: lasa("mt:snIsb") === "ja", t: null, start: null, ank: null,
  namn: null, bnds: null, prof: new Map(), nr: 0, ab: null, pkt: [], hov: null };
try { const r = JSON.parse(lasa("mt:snRutt") || "[]"); if (Array.isArray(r)) SN.rutt = r.filter(p => isFinite(p.lat) && isFinite(p.lon)).slice(0, 20); } catch (e) {}

// ---------- hjälp ----------
const snKm = (a, b) => Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180)) * 111.2;
const snP2 = n => String(n).padStart(2, "0");
const snLokal = ms => { const d = new Date(ms); return snP2(d.getHours()) + ":" + snP2(d.getMinutes()); };
const snDagKl = ms => { const d = new Date(ms); return ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][d.getDay()] + " " + d.getDate() + "/" + (d.getMonth() + 1) + " " + snLokal(ms); };
const snTillInput = ms => { const d = new Date(ms); return d.getFullYear() + "-" + snP2(d.getMonth() + 1) + "-" + snP2(d.getDate()) + "T" + snP2(d.getHours()) + ":" + snP2(d.getMinutes()); };
function snStatus(t, fel) { const e = $("snStatus"); if (e) { e.textContent = t; e.className = fel ? "stFel" : ""; } }

// vc-linjernas namn och index (från körningens vc-fil, en gång per körning). Bara riktiga linjer (minst 10 punkter) visas.
async function snLinjer() {
  if (SN.namn && SN.namnDtg === M0F.dtg) return true;
  const res = await hamta(BAS + VC_FIL(M0F.dtg) + ".ascii?" + enc("vcross_name,vcross_bnds"), true, false, 0);
  if (res.st !== 200) throw new Error("vc-listan svar " + res.st);
  const delB = res.txt.split(/vcross_bnds\[\d+\]\[2\]/), delN = delB[0].split(/vcross_name\[\d+\]/);   // datadelen, inte rubriken (Dataset {...})
  const namn = delN.length > 1 ? [...delN[delN.length - 1].matchAll(/"([^"]*)"/g)].map(m => m[1]) : [];
  const b = delB.length > 1 ? [...delB[1].matchAll(/\[\d+\], (\d+), (\d+)/g)].map(m => [+m[1], +m[2]]) : [];
  if (!namn.length || namn.length !== b.length) throw new Error("vc-listan oväntad");
  SN.namn = namn; SN.bnds = b; SN.namnDtg = M0F.dtg; return true;
}
const snArLinje = j => SN.bnds && SN.bnds[j] && SN.bnds[j][1] - SN.bnds[j][0] >= 9;

// ---------- sträckan: punkter längs vald linje eller rutt ----------
// varje punkt: { lat, lon, km, src: "vc" + index eller "g" + iy:ix, vc, iy, ix, namn? }
function snPunkter() {
  const ut = [];
  if (SN.lage === "vc") {
    if (!snArLinje(SN.linje) || !vcPkt) return ut;
    const [a, b] = SN.bnds[SN.linje], n = b - a + 1, s = Math.max(1, Math.ceil(n / SN_MAXPKT)); let km = 0, f = null;
    for (let i = a; i <= b; i += s) { const p = { lat: vcPkt[2 * i], lon: vcPkt[2 * i + 1], vc: i }; if (f) km += snKm(f, p); p.km = km; ut.push(p); f = p; }
    const nm = SN.namn[SN.linje].split(/\s*-\s*/); if (nm.length === 2) { ut[0].namn = nm[0]; ut[ut.length - 1].namn = nm[1]; }
    return ut;
  }
  if (SN.rutt.length < 2) return ut;
  let tot = 0; for (let i = 1; i < SN.rutt.length; i++) tot += snKm(SN.rutt[i - 1], SN.rutt[i]);
  const steg = Math.max(SN_STEG_KM, tot / SN_MAXPKT); let km0 = 0;
  for (let i = 1; i < SN.rutt.length; i++) {
    const A = SN.rutt[i - 1], B = SN.rutt[i], d = snKm(A, B), n = Math.max(1, Math.round(d / steg));
    for (let j = (i === 1 ? 0 : 1); j <= n; j++) { const f = j / n, p = { lat: A.lat + (B.lat - A.lat) * f, lon: A.lon + (B.lon - A.lon) * f, km: km0 + d * f };
      if (j === 0) { p.namn = A.namn; p.wp = i - 1; } if (j === n) { p.namn = B.namn; p.wp = i; } ut.push(p); }
    km0 += d;
  }
  // källa per punkt: vc-punkt inom SN_VC_KM, annars modellrutan
  for (const p of ut) { const v = typeof vcNarmastNu === "function" ? vcNarmastNu(p.lat, p.lon) : null;
    if (v && v.km <= SN_VC_KM) p.vc = v.i; else { const r = ruta(p.lat, p.lon); if (r) { p.iy = r.iy; p.ix = r.ix; } } }
  return ut.filter(p => p.vc !== undefined || p.iy !== undefined);
}
const snSrc = p => p.vc !== undefined ? "v" + p.vc : "g" + p.iy + ":" + p.ix;

// tid per punkt (index i körningen)
function snTider(P) {
  const nt = M0F.nt, t0 = M0F.t0;
  if (SN.tid === "samt") { const t = Math.max(0, Math.min(nt - 1, SN.t === null ? Math.round((Date.now() - t0) / 3600e3) : SN.t)); SN.t = t; for (const p of P) { p.t = t; p.ms = t0 + t * 3600e3; } return; }
  const tot = P.length ? P[P.length - 1].km || 1 : 1;
  for (const p of P) { p.ms = SN.start + (SN.ank - SN.start) * (p.km / tot); const t = Math.round((p.ms - t0) / 3600e3); p.ute = t < 0 || t > nt - 1; p.t = Math.max(0, Math.min(nt - 1, t)); }
}

// ---------- hämtning ----------
async function snAB() {
  if (SN.ab && SN.ab.dtg === M0F.dtg) return SN.ab;
  const r = await hamta(BAS + VC_FIL(M0F.dtg) + ".ascii?" + enc("ap,b"), true, false, 0); if (r.st !== 200) throw new Error("ap/b svar " + r.st);
  const d = tolka(r.txt); SN.ab = { dtg: M0F.dtg, ap: d.ap, b: d.b }; return SN.ab;
}
function snKTop(ab) { const z = SN.topp + 300, pt = 101325 * Math.pow(1 - 2.25577e-5 * z, 5.25588); for (let k = 0; k < ab.ap.length; k++) if (ab.ap[k] + ab.b[k] * 101325 >= pt) return Math.max(0, k - 1); return 0; }
const SN_V = ["air_temperature_ml", "specific_humidity_ml", "cloud_area_fraction_ml", "x_wind_ml", "y_wind_ml"];
// en kolumn: höjder (m ö.h.) och värden per nivå kTop..64 (index 0 = översta)
function snKolumn(d, n, i, nk, ab, kTop) {
  const ps = d.surface_air_pressure[i], zs = Math.max(0, d.surface_geopotential[i] / G0), o = { ps, zs, z: new Float32Array(nk), T: new Float32Array(nk), rh: new Float32Array(nk), c: new Float32Array(nk), u: new Float32Array(nk), v: new Float32Array(nk) };
  let zf = zs, pf = ps, tvf = null;
  for (let j = nk - 1; j >= 0; j--) { const ix = j * n + i, T = d.air_temperature_ml[ix], q = d.specific_humidity_ml[ix], p = ab.ap[kTop + j] + ab.b[kTop + j] * ps, tv = T * (1 + 0.608 * q);
    if (tvf === null) tvf = tv; zf += RD / G0 * (tv + tvf) / 2 * Math.log(pf / p); pf = p; tvf = tv;
    const e = q * p / (0.622 + 0.378 * q), Tc = T - 273.15, es = 611.2 * Math.exp(17.62 * Tc / (243.12 + Tc));
    o.z[j] = zf; o.T[j] = T; o.rh[j] = Math.min(1.05, e / es); o.c[j] = d.cloud_area_fraction_ml[ix]; o.u[j] = d.x_wind_ml[ix]; o.v[j] = d.y_wind_ml[ix]; }
  return o;
}
async function snHamtaVc(t, idx, ab, kTop, sig) {
  const a = Math.min(...idx), b = Math.max(...idx), n = b - a + 1, nk = 65 - kTop, yx = "[0][" + a + ":" + b + "]", kk = "[" + kTop + ":64]", tt = "[" + t + "]";
  const q = SN_V.map(v => v + tt + kk + yx).concat(["surface_air_pressure" + tt + "[0]" + yx, "surface_geopotential[0][0]" + yx]).join(",");
  let res = await hamta(BAS + VC_FIL(M0F.dtg) + ".ascii?" + enc(q), true, false, 0, sig); if (res.st !== 200) res = await hamta(BAS + VC_FIL(M0F.dtg) + ".ascii?" + enc(q), true, false, 0, sig);
  if (res.st !== 200) throw new Error("vc svar " + res.st);
  const d = tolka(res.txt); if (!d.air_temperature_ml || d.air_temperature_ml.length < nk * n) throw new Error("vc oväntat svar");
  for (const i of idx) SN.prof.set(M0F.dtg + "|v" + i + "|" + t + "|" + kTop, snKolumn(d, n, i - a, nk, ab, kTop));
}
async function snHamtaGrid(t, ps, ab, kTop, sig) {
  const y0 = Math.min(...ps.map(p => p.iy)), y1 = Math.max(...ps.map(p => p.iy)), x0 = Math.min(...ps.map(p => p.ix)), x1 = Math.max(...ps.map(p => p.ix));
  const ny = y1 - y0 + 1, nx = x1 - x0 + 1, n = ny * nx, nk = 65 - kTop, yx = "[" + y0 + ":" + y1 + "][" + x0 + ":" + x1 + "]", kk = "[" + kTop + ":64]", tt = "[" + t + "]";
  const q = SN_V.map(v => v + tt + kk + yx).concat(["surface_air_pressure" + tt + "[0]" + yx, "surface_geopotential[0][0]" + yx]).join(",");
  let res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + enc(q), true, false, 0, sig); if (res.st !== 200) res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + enc(q), true, false, 0, sig);
  if (res.st !== 200) throw new Error("modellytan svar " + res.st);
  const d = tolka(res.txt); if (!d.air_temperature_ml || d.air_temperature_ml.length < nk * n) throw new Error("modellytan oväntat svar");
  for (const p of ps) SN.prof.set(M0F.dtg + "|g" + p.iy + ":" + p.ix + "|" + t + "|" + kTop, snKolumn(d, n, (p.iy - y0) * nx + (p.ix - x0), nk, ab, kTop));
}
// vad som saknas -> anrop: vc per timme (alla vc-punkter den timmen i EN fråga om spannet är rimligt), modellytan i små rutor
function snAnrop(P, kTop) {
  const per = new Map();
  for (const p of P) { const k = M0F.dtg + "|" + snSrc(p) + "|" + p.t + "|" + kTop; if (SN.prof.has(k)) continue;
    if (!per.has(p.t)) per.set(p.t, { vc: new Set(), g: new Map() }); const h = per.get(p.t);
    if (p.vc !== undefined) h.vc.add(p.vc); else h.g.set(p.iy + ":" + p.ix, p); }
  const jobb = [];
  for (const [t, h] of per) {
    // vc: dela i spann om punkterna ligger långt isär i filen (olika linjer)
    const v = [...h.vc].sort((a, b) => a - b); let grp = [];
    for (const i of v) { if (grp.length && i - grp[0] > 1500) { jobb.push({ t, vc: grp }); grp = []; } grp.push(i); } if (grp.length) jobb.push({ t, vc: grp });
    // modellytan: girigt i rutans ordning, ruta högst SN_BOX × SN_BOX
    let ru = []; const stang = () => { if (ru.length) jobb.push({ t, g: ru }); ru = []; };
    for (const p of h.g.values()) { const nya = ru.concat([p]), ys = nya.map(q => q.iy), xs = nya.map(q => q.ix);
      if (ru.length && (Math.max(...ys) - Math.min(...ys) >= SN_BOX || Math.max(...xs) - Math.min(...xs) >= SN_BOX)) { stang(); ru = [p]; } else ru = nya; }
    stang();
  }
  return jobb;
}
async function snUppdatera() {
  const nr = ++SN.nr; if (SN.ctrl) SN.ctrl.abort(); SN.ctrl = new AbortController(); const sig = SN.ctrl.signal;
  try {
    snStatus("Letar senaste körningen …");
    if (!(await m0Korning())) { snStatus("Hittade ingen körning.", true); return; }
    await snLinjer(); if (typeof vcNarmast === "function") await vcNarmast(60, 18);
    if (nr !== SN.nr) return;
    snFyllLinjer(); const P = snPunkter(); SN.pkt = P; snTidKontroller(); snKartRita();
    if (P.length < 2) { snStatus(SN.lage === "vc" ? "Välj en lila linje på kartan eller i listan." : "Klicka minst två punkter på kartan (start, ev. via-punkter, mål)."); snRita(); return; }
    snTider(P); snTidKontroller(); snKartRita();
    const ab = await snAB(), kTop = snKTop(ab); SN.kTop = kTop;
    const jobb = snAnrop(P, kTop), nvc = P.filter(p => p.vc !== undefined).length;
    snRita();
    if (!jobb.length) { snStatusKlar(P, 0, 0); return; }
    const t0 = performance.now(); let klara = 0, ngr = jobb.filter(j => j.g).length;
    snStatus("Hämtar " + jobb.length + " anrop (" + (jobb.length - ngr) + " ur vc, " + ngr + " ur modellytan) …");
    const ko = jobb.slice(); let fel = null;
    const kor = async () => { while (ko.length && nr === SN.nr) { const j = ko.shift();
      try { if (j.vc) await snHamtaVc(j.t, j.vc, ab, kTop, sig); else await snHamtaGrid(j.t, j.g, ab, kTop, sig); } catch (e) { if (sig.aborted) return; fel = e; }
      klara++; if (nr === SN.nr) { snStatus("Hämtar … " + klara + " av " + jobb.length + " klara"); snRita(); } } };
    await Promise.all(Array.from({ length: SN_SAMTIDIGT }, kor));
    if (nr !== SN.nr) return;
    snRita(); if (fel) snStatus("Delar saknas: " + fel.message + " – tryck ↻ för att försöka igen.", true); else snStatusKlar(P, (performance.now() - t0) / 1000, jobb.length, nvc);
    if (SN.tid === "samt" && SN.lage === "vc") snForhamta(P, ab, kTop, nr, sig);
  } catch (e) { if (!sig.aborted && nr === SN.nr) snStatus("Fel: " + e.message, true); }
}
function snStatusKlar(P, s, n) {
  const nvc = P.filter(p => p.vc !== undefined).length, andel = Math.round(100 * nvc / P.length);
  snStatus("Klart" + (n ? " på " + s.toFixed(1).replace(".", ",") + " s (" + n + " anrop)" : "") + ". " + P.length + " punkter, " + Math.round(P[P.length - 1].km) + " km – " +
    (andel === 100 ? "allt ur vc-linjer (snabbt)." : andel ? andel + " % ur vc-linjer (lila remsan), resten ur modellytan." : "allt ur modellytan (en lila linje i närheten går fortare)."));
}
// vc-linje, samtidigt: övriga timmar hämtas i bakgrunden så att reglaget och ▶ går direkt
async function snForhamta(P, ab, kTop, nr, sig) {
  const idx = P.map(p => p.vc), ts = []; for (let d = 1; d < M0F.nt; d++) for (const t of [SN.t + d, SN.t - d]) if (t >= 0 && t < M0F.nt) ts.push(t);
  const ko = ts.filter(t => !SN.prof.has(M0F.dtg + "|v" + idx[0] + "|" + t + "|" + kTop));
  const kor = async () => { while (ko.length && nr === SN.nr) { const t = ko.shift(); try { await snHamtaVc(t, idx, ab, kTop, sig); } catch (e) { return; } } };
  await Promise.all([kor(), kor(), kor()]);
}

// ---------- diagrammet ----------
const SN_FALT = { moln: "Molnmängd", rh: "Relativ fuktighet", T: "Temperatur", vind: "Vindstyrka" };
function snFarg(f, o, j) {
  if (f === "moln") { const c = o.c[j]; return c < 0.05 ? null : "rgba(71,85,105," + (0.12 + 0.68 * Math.min(1, c)).toFixed(2) + ")"; }
  if (f === "rh") { const r = o.rh[j]; const s = [[0.3, [214, 180, 120]], [0.6, [240, 230, 190]], [0.8, [180, 225, 170]], [0.9, [90, 190, 110]], [0.97, [30, 130, 70]]];
    let c = s[0][1]; for (const [g, k] of s) if (r >= g) c = k; return "rgba(" + c.join(",") + ",0.75)"; }
  if (f === "T") { const t = o.T[j] - 273.15, x = Math.max(-1, Math.min(1, t / 25)); return x < 0 ? "rgba(" + Math.round(255 + 200 * x) + "," + Math.round(255 + 120 * x) + ",255,0.8)" : "rgba(255," + Math.round(255 - 190 * x) + "," + Math.round(255 - 220 * x) + ",0.8)"; }
  const kt = Math.hypot(o.u[j], o.v[j]) * KT, s = [[10, "#e0f2fe"], [20, "#bae6fd"], [30, "#7dd3fc"], [40, "#fde68a"], [50, "#fb923c"], [60, "#ef4444"], [80, "#a21caf"]];
  let c = null; for (const [g, k] of s) if (kt >= g) c = k; return c;
}
function snRita() {
  const svg = $("snSvg"); if (!svg) return; svg.textContent = "";
  const P = SN.pkt, W = Math.max(320, svg.clientWidth || 900), H = Math.max(260, Math.min(520, Math.round(W * 0.42))), L = 52, R = 14, T = 24, B = SN.tid === "resa" ? 58 : 40;
  svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("height", H);
  const c = n => getComputedStyle(document.body).getPropertyValue(n).trim() || "#888";
  if (!P || P.length < 2) { svg.appendChild(el("text", { x: W / 2, y: H / 2, "text-anchor": "middle", fill: c("--dim"), "font-size": 13 }, SN.lage === "vc" ? "Välj en lila linje på kartan" : "Klicka start, via-punkter och mål på kartan")); return; }
  const kmMax = P[P.length - 1].km || 1, zMax = SN.topp, X = km => L + (W - L - R) * km / kmMax, Y = z => T + (H - T - B) * (1 - z / zMax);
  const prof = P.map(p => SN.prof.get(M0F.dtg + "|" + snSrc(p) + "|" + p.t + "|" + SN.kTop) || null);
  svg.appendChild(el("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: SN.falt === "moln" ? "#e0f2fe" : c("--panel") }));
  // fältet som rektanglar per punkt och nivå (bredd = halvvägs till grannarna)
  const g = el("g", { "shape-rendering": "crispEdges" }); svg.appendChild(g);
  for (let i = 0; i < P.length; i++) { const o = prof[i]; const xa = X(i ? (P[i - 1].km + P[i].km) / 2 : P[i].km), xb = X(i < P.length - 1 ? (P[i].km + P[i + 1].km) / 2 : P[i].km);
    if (!o) { g.appendChild(el("rect", { x: xa, y: T, width: Math.max(0.5, xb - xa), height: H - T - B, fill: "url(#snSaknas)" })); continue; }
    const nk = o.z.length;
    for (let j = 0; j < nk; j++) { const fa = snFarg(SN.falt, o, j); if (!fa) continue; const zt = j ? (o.z[j] + o.z[j - 1]) / 2 : o.z[j], zb = j < nk - 1 ? (o.z[j] + o.z[j + 1]) / 2 : o.zs;
      const ya = Y(Math.min(zMax, zt)), yb = Y(zb); if (yb <= T || ya >= H - B) continue; g.appendChild(el("rect", { x: xa, y: Math.max(T, ya), width: Math.max(0.5, xb - xa + 0.4), height: Math.max(0.5, Math.min(H - B, yb) - Math.max(T, ya) + 0.4), fill: fa })); } }
  const defs = el("defs", {}); const pat = el("pattern", { id: "snSaknas", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }); pat.appendChild(el("rect", { width: 2, height: 6, fill: c("--line") })); defs.appendChild(pat);
  { const cp = el("clipPath", { id: "snKlipp" }); cp.appendChild(el("rect", { x: L, y: T, width: W - L - R, height: H - T - B })); defs.appendChild(cp); } svg.prepend(defs);
  // isbildningsrisk: moln > 50 % och −15 till 0 °C (enkel tumregel)
  if (SN.isb) { const gi = el("g", {}); svg.appendChild(gi);
    for (let i = 0; i < P.length; i++) { const o = prof[i]; if (!o) continue; const xa = X(i ? (P[i - 1].km + P[i].km) / 2 : P[i].km), xb = X(i < P.length - 1 ? (P[i].km + P[i + 1].km) / 2 : P[i].km);
      for (let j = 0; j < o.z.length; j++) { const t = o.T[j] - 273.15; if (!(o.c[j] > 0.5 && t <= 0 && t > -15 && o.rh[j] > 0.85)) continue;
        const zt = j ? (o.z[j] + o.z[j - 1]) / 2 : o.z[j], zb = j < o.z.length - 1 ? (o.z[j] + o.z[j + 1]) / 2 : o.zs; if (zb > zMax) continue;
        gi.appendChild(el("rect", { x: xa, y: Y(Math.min(zMax, zt)), width: Math.max(0.5, xb - xa + 0.4), height: Math.max(0.5, Y(zb) - Y(Math.min(zMax, zt))), fill: "rgba(37,99,235,.35)", stroke: "none" })); } } }
  // isotermer 0, -10, -20 °C - "marching squares" över rutnätet (prov × modellnivå) så att linjerna hänger ihop även när de
  // hoppar i höjd (inversioner, flera nollgradersnivåer) och slutar först vid marken (19/12, Jakob: linjerna var avhuggna)
  for (const [iso, farg, bredd, streck] of [[0, "#dc2626", 2.2, ""], [-10, "#2563eb", 1.3, "5 3"], [-20, "#7c3aed", 1.1, "2 3"]]) {
    let d = "";
    const pt = (i, j) => { const o = prof[i]; return o ? [X(P[i].km), Y(Math.min(zMax * 1.02, o.z[j])), o.T[j] - 273.15 - iso] : null; };
    const mitt = (a, b) => { const f = a[2] / (a[2] - b[2]); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
    for (let i = 0; i + 1 < P.length; i++) { const oa = prof[i], ob = prof[i + 1]; if (!oa || !ob) continue; const nk = Math.min(oa.z.length, ob.z.length);
      for (let j = 0; j + 1 < nk; j++) {
        if (Math.min(oa.z[j + 1], ob.z[j + 1]) > zMax) continue;
        const A = pt(i, j), B = pt(i + 1, j), C = pt(i + 1, j + 1), D = pt(i, j + 1), ka = [[A, B], [B, C], [C, D], [D, A]], q = [];
        for (const [u, v] of ka) if ((u[2] < 0) !== (v[2] < 0)) q.push(mitt(u, v));
        if (q.length === 2) d += "M" + q[0][0].toFixed(1) + " " + q[0][1].toFixed(1) + "L" + q[1][0].toFixed(1) + " " + q[1][1].toFixed(1);
        else if (q.length === 4) { const m = (A[2] + B[2] + C[2] + D[2]) / 4, s0 = (A[2] < 0) === (m < 0);
          const par = s0 ? [[0, 3], [1, 2]] : [[0, 1], [2, 3]];
          for (const [u, v] of par) d += "M" + q[u][0].toFixed(1) + " " + q[u][1].toFixed(1) + "L" + q[v][0].toFixed(1) + " " + q[v][1].toFixed(1); } } }
    if (d) { svg.appendChild(el("path", { d, fill: "none", stroke: "#fff", "stroke-width": bredd + 2, opacity: 0.6, "stroke-linecap": "round", "clip-path": "url(#snKlipp)" })); svg.appendChild(el("path", { d, fill: "none", stroke: farg, "stroke-width": bredd, "stroke-dasharray": streck, "stroke-linecap": "round", "clip-path": "url(#snKlipp)" })); }
  }
  // terrängen
  let dT = "M" + X(0) + " " + Y(0);
  for (let i = 0; i < P.length; i++) { const o = prof[i]; dT += "L" + X(P[i].km).toFixed(1) + " " + Y(o ? Math.min(zMax, o.zs) : 0).toFixed(1); }
  dT += "L" + X(kmMax) + " " + Y(0) + "Z"; svg.appendChild(el("path", { d: dT, fill: "#8b6b47", stroke: "#5b4630", "stroke-width": 1 }));
  // vindflaggor: var ~45:e px, på höjder var 500:e m (1000 m över 5 km)
  // 19/12 (Jakob): tätheten följer diagrammets skala - minst ~34 px mellan raderna och ~38 px mellan kolumnerna
  if (typeof vindflagga === "function") { const gv = el("g", {}); svg.appendChild(gv); let senX = -1e9;
    const pxM = (H - T - B) / zMax, dz = [100, 150, 200, 250, 300, 500, 1000, 2000].find(v => v * pxM >= 34) || 3000;
    for (let i = 0; i < P.length; i++) { const o = prof[i], x = X(P[i].km); if (!o || x - senX < 38 || x > W - R - 8) continue; senX = x;
      const th = LCC.n * (P[i].lon - 15) * LCC.rad, cs = Math.cos(th), sn = Math.sin(th);
      for (let z = dz; z < zMax; z += dz) { if (z < o.zs + Math.max(40, dz / 3)) continue; let j = 0, bd = 1e9; for (let k = 0; k < o.z.length; k++) { const dd = Math.abs(o.z[k] - z); if (dd < bd) { bd = dd; j = k; } } if (bd > Math.max(60, dz / 2)) continue;
        const ue = o.u[j] * cs + o.v[j] * sn, ve = -o.u[j] * sn + o.v[j] * cs; vindflagga(gv, x, Y(z), (Math.atan2(-ue, -ve) * 180 / Math.PI + 360) % 360, Math.hypot(ue, ve) * KT, "#111827"); } } }
  // axlar
  const ax = el("g", { "font-size": 10.5, fill: c("--text") }); svg.appendChild(ax);
  const zSteg = zMax > 5000 ? 1000 : zMax > 2500 ? 500 : zMax > 1200 ? 250 : zMax > 600 ? 100 : 50;   // 19/12: 500 och 1000 m topp
  for (let z = 0; z <= zMax; z += zSteg) { ax.appendChild(el("line", { x1: L - 4, x2: L, y1: Y(z), y2: Y(z), stroke: c("--dim") }));
    ax.appendChild(el("text", { x: L - 6, y: Y(z) + 3.5, "text-anchor": "end" }, z ? z + " m" : "0")); }
  ax.appendChild(el("text", { x: 4, y: 11, "font-size": 9.5, fill: c("--dim") }, "m ö.h."));
  const stegKm = [5, 10, 20, 25, 50, 100, 200, 250, 500].find(s => (W - L - R) * s / kmMax > 55) || 1000;
  for (let k = 0; k <= kmMax; k += stegKm) { ax.appendChild(el("line", { x1: X(k), x2: X(k), y1: H - B, y2: H - B + 4, stroke: c("--dim") })); ax.appendChild(el("text", { x: X(k), y: H - B + 14, "text-anchor": "middle" }, k + " km")); }
  // 19/12 (Jakob): rutt-punkterna (A, 1, 2 … B) som på kartan - lodrät linje och röd ring där de ligger på sträckan
  const nWp = SN.rutt.length;
  if (SN.lage === "rutt") for (const p of P) { if (p.wp === undefined) continue; const x = Math.min(W - R - 9, Math.max(L + 9, X(p.km))), etk = p.wp === 0 ? "A" : p.wp === nWp - 1 ? "B" : String(p.wp);
    if (p.wp > 0 && p.wp < nWp - 1) ax.appendChild(el("line", { x1: X(p.km), x2: X(p.km), y1: T + 18, y2: H - B, stroke: "#dc2626", "stroke-width": 1, "stroke-dasharray": "2 3", opacity: 0.8 }));
    ax.appendChild(el("circle", { cx: x, cy: T + 9, r: 8.5, fill: "#dc2626", stroke: "#fff", "stroke-width": 2 }));
    ax.appendChild(el("text", { x, y: T + 12.8, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700, fill: "#fff" }, etk));
    if (p.namn) ax.appendChild(el("text", { x: p.wp === 0 ? x + 12 : p.wp === nWp - 1 ? x - 12 : x + 11, y: T + 13, "text-anchor": p.wp === nWp - 1 ? "end" : "start", "font-weight": 700, "font-size": 10.5, fill: "#0f172a", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, p.namn)); }
  // ortnamn vid linjepunkterna (vc-linje)
  if (SN.lage !== "rutt") for (const p of P) if (p.namn) ax.appendChild(el("text", { x: Math.min(W - R - 2, Math.max(L + 2, X(p.km))), y: T + 11, "text-anchor": p.km === 0 ? "start" : p.km >= kmMax ? "end" : "middle", "font-weight": 700, fill: "#0f172a", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, p.namn));
  // remsa: vad som kom ur vc (lila) och tider under resan
  for (let i = 0; i < P.length; i++) { if (P[i].vc === undefined) continue; const xa = X(i ? (P[i - 1].km + P[i].km) / 2 : P[i].km), xb = X(i < P.length - 1 ? (P[i].km + P[i + 1].km) / 2 : P[i].km);
    svg.appendChild(el("rect", { x: xa, y: H - B + 1, width: Math.max(0.5, xb - xa + 0.4), height: 3, fill: "#7c3aed" })); }
  if (SN.tid === "resa") { let senX = -1e9;
    for (let i = 0; i < P.length; i++) { const x = X(P[i].km); if (x - senX < 60 && i !== P.length - 1) continue; if (i === P.length - 1 && x - senX < 40) continue; senX = x;
      ax.appendChild(el("text", { x: Math.min(W - R - 2, x), y: H - B + 28, "text-anchor": i === P.length - 1 ? "end" : i ? "middle" : "start", fill: P[i].ute ? c("--red") : c("--text") }, snLokal(P[i].ms))); }
    const ute = P.some(p => p.ute); ax.appendChild(el("text", { x: L, y: H - 8, fill: ute ? c("--red") : c("--dim"), "font-size": 10 }, ute ? "Delar av resan ligger utanför körningen (+0–" + (M0F.nt - 1) + " h) – närmaste timme visas." : "Klockslag = när du passerar (svensk tid). Timmen avrundas till närmaste hela."));
  } else ax.appendChild(el("text", { x: L, y: H - 8, fill: c("--dim"), "font-size": 10 }, "Hela sträckan " + snDagKl(M0F.t0 + SN.t * 3600e3) + " (svensk tid)"));
  // hovringslinje
  const hv = el("line", { id: "snHovL", x1: 0, x2: 0, y1: T, y2: H - B, stroke: "#0f172a", "stroke-width": 1, "stroke-dasharray": "3 3", visibility: "hidden" }); svg.appendChild(hv);
  SN.geo = { L, R, T, B, W, H, kmMax, zMax, prof };
}
function snHovra(e) {
  const svg = $("snSvg"), G = SN.geo, P = SN.pkt; if (!G || !P || P.length < 2) return;
  const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * G.W / r.width, y = (e.clientY - r.top) * G.H / r.height;
  if (x < G.L || x > G.W - G.R || y < G.T || y > G.H - G.B) { snHovAv(); return; }
  const km = (x - G.L) / (G.W - G.L - G.R) * G.kmMax, z = (1 - (y - G.T) / (G.H - G.T - G.B)) * G.zMax;
  let i = 0, bd = 1e9; P.forEach((p, k) => { const d = Math.abs(p.km - km); if (d < bd) { bd = d; i = k; } });
  const o = G.prof[i], p = P[i], hl = $("snHovL"); hl.setAttribute("x1", x); hl.setAttribute("x2", x); hl.setAttribute("visibility", "visible");
  let t = (p.namn ? p.namn + " · " : "") + Math.round(p.km) + " km · " + snDagKl(p.ms) + (p.vc !== undefined ? " · vc" : "") + "\nHöjd " + Math.round(z) + " m (" + Math.round(z * FOT / 100) * 100 + " ft)";
  if (o) { let j = 0, b2 = 1e9; for (let k = 0; k < o.z.length; k++) { const d = Math.abs(o.z[k] - z); if (d < b2) { b2 = d; j = k; } }
    const th = LCC.n * (p.lon - 15) * LCC.rad, cs = Math.cos(th), sn = Math.sin(th), ue = o.u[j] * cs + o.v[j] * sn, ve = -o.u[j] * sn + o.v[j] * cs, dir = (Math.atan2(-ue, -ve) * 180 / Math.PI + 360) % 360;
    t += z < o.zs ? "\nUnder modellens mark (" + Math.round(o.zs) + " m)" : "\nTemp " + (o.T[j] - 273.15).toFixed(1).replace(".", ",") + " °C · RF " + Math.round(Math.min(100, o.rh[j] * 100)) + " % · moln " + Math.round(o.c[j] * 100) + " %" +
      "\nVind " + p2v(Math.round(dir / 10) * 10 || 360) + "° " + Math.round(Math.hypot(ue, ve) * KT) + " kt\nMark " + Math.round(o.zs) + " m"; }
  else t += "\nInte hämtat än";
  visaKTips(t, e.clientX + 14, e.clientY + 14);
  SN.hov = p; snKartHov();
}
const p2v = n => String(n).padStart(3, "0");
function snHovAv() { const hl = $("snHovL"); if (hl) hl.setAttribute("visibility", "hidden"); $("kTips").hidden = true; SN.hov = null; snKartHov(); }

// ---------- kartan ----------
function snKartRita() {
  let g = $("kSnitt"); if (!g) { g = el("g", { id: "kSnitt", "pointer-events": "none" }); const m = $("kMark"); m ? m.before(g) : $("karta").appendChild(g); }
  g.textContent = ""; if (lage !== "snitt" || !SN.bnds || !vcPkt) return;
  // alla riktiga vc-linjer (lila, tunna) - valt snitt tjockt
  let d = "";
  for (let j = 0; j < SN.bnds.length; j++) { if (!snArLinje(j)) continue; const [a, b] = SN.bnds[j], s = Math.max(1, Math.floor((b - a) / 40)); let f = true;
    for (let i = a; i <= b; i += s) { const k = tillKarta(vcPkt[2 * i], vcPkt[2 * i + 1]); d += (f ? "M" : "L") + k.x.toFixed(1) + "," + k.y.toFixed(1); f = false; }
    const k = tillKarta(vcPkt[2 * b], vcPkt[2 * b + 1]); d += "L" + k.x.toFixed(1) + "," + k.y.toFixed(1); }
  g.appendChild(el("path", { d, fill: "none", stroke: "#7c3aed", "stroke-opacity": SN.lage === "vc" ? 0.6 : 0.4, "stroke-width": SN.lage === "vc" ? 2.2 : 1.6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" }));
  const P = SN.pkt;
  if (P && P.length > 1) { const dd = P.map((p, i) => { const k = tillKarta(p.lat, p.lon); return (i ? "L" : "M") + k.x.toFixed(1) + "," + k.y.toFixed(1); }).join("");
    g.appendChild(el("path", { d: dd, fill: "none", stroke: "#fff", "stroke-width": 6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    g.appendChild(el("path", { d: dd, fill: "none", stroke: SN.lage === "vc" ? "#7c3aed" : "#dc2626", "stroke-width": 3.4, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    // delar ur vc lila ovanpå den röda rutten
    if (SN.lage === "rutt") { let dv = ""; for (let i = 1; i < P.length; i++) if (P[i].vc !== undefined && P[i - 1].vc !== undefined) { const a = tillKarta(P[i - 1].lat, P[i - 1].lon), b = tillKarta(P[i].lat, P[i].lon); dv += "M" + a.x.toFixed(1) + "," + a.y.toFixed(1) + "L" + b.x.toFixed(1) + "," + b.y.toFixed(1); }
      if (dv) g.appendChild(el("path", { d: dv, fill: "none", stroke: "#7c3aed", "stroke-width": 3.4, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" })); } }
  if (SN.lage === "rutt") { const s = vb.w / Math.max(1, $("karta").clientWidth);
    SN.rutt.forEach((p, i) => { const k = tillKarta(p.lat, p.lon), v = el("g", { transform: "translate(" + k.x + "," + k.y + ") scale(" + s + ")" });
      v.appendChild(el("circle", { r: 8, fill: "#dc2626", stroke: "#fff", "stroke-width": 2 })); v.appendChild(el("text", { y: 3.8, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700, fill: "#fff" }, i === 0 ? "A" : i === SN.rutt.length - 1 && i > 0 ? "B" : String(i))); g.appendChild(v); }); }
  snKartHov();
}
function snKartHov() {
  let g = $("kSnHov"); if (!g) { g = el("g", { id: "kSnHov", "pointer-events": "none" }); const m = $("kMark"); m ? m.after(g) : $("karta").appendChild(g); }
  g.textContent = ""; if (lage !== "snitt" || !SN.hov) return; const k = tillKarta(SN.hov.lat, SN.hov.lon), s = vb.w / Math.max(1, $("karta").clientWidth);
  const v = el("g", { transform: "translate(" + k.x + "," + k.y + ") scale(" + s + ")" }); v.appendChild(el("circle", { r: 7, fill: "none", stroke: "#fff", "stroke-width": 4 })); v.appendChild(el("circle", { r: 7, fill: "none", stroke: "#0f172a", "stroke-width": 2 })); g.appendChild(v);
}
// närmaste riktiga vc-linje inom ~10 px från en kartpunkt
function snLinjeVid(lat, lon) {
  if (!SN.bnds || !vcPkt) return null; const kx = Math.cos(lat * Math.PI / 180); let bi = -1, bd = Infinity;
  for (let i = 0; i < vcPkt.length / 2; i++) { const dy = vcPkt[2 * i] - lat; if (dy > 0.5 || dy < -0.5) continue; const dx = (vcPkt[2 * i + 1] - lon) * kx, d = dy * dy + dx * dx; if (d < bd) { bd = d; bi = i; } }
  if (bi < 0) return null; const km = Math.sqrt(bd) * 111.2, px = km / 2.5 / (vb.w / Math.max(1, $("karta").clientWidth));
  if (px > 12) return null; const j = SN.bnds.findIndex(([a, b]) => bi >= a && bi <= b); return j >= 0 && snArLinje(j) ? { j, i: bi, km } : null;
}
function snKlick(lat, lon) {
  if (SN.lage === "vc") { const h = snLinjeVid(lat, lon); if (!h) { snStatus("Klicka på en lila linje (eller välj i listan). Egen rutt: byt till Egen rutt."); return; }
    SN.linje = h.j; lagra("mt:snLinje", String(h.j)); $("snLinje").value = String(h.j); snNyStracka(); return; }
  const r = ruta(lat, lon); if (!r) return; if (SN.rutt.length >= 20) { snStatus("Högst 20 punkter."); return; }
  const n = platsNamn(lat, lon); SN.rutt.push({ lat, lon, namn: /\d+\.\d+N/.test(n) ? "" : n.replace(/\s*\(.*\)$/, "") });
  lagra("mt:snRutt", JSON.stringify(SN.rutt)); snNyStracka();
}
// 19/12 (Jakob): pekaren nära den valda sträckan på kartan -> samma plats markeras i diagrammet (lodrät linje) och på kartan
function snRuttVid(e) {
  const P = SN.pkt; if (!P || P.length < 2 || !SN.geo) return null;
  const k = kartPunkt(e), s = vb.w / Math.max(1, $("karta").clientWidth); let bi = -1, bd = Infinity;
  for (let i = 0; i < P.length; i++) { const q = tillKarta(P[i].lat, P[i].lon), d = Math.hypot(q.x - k.x, q.y - k.y); if (d < bd) { bd = d; bi = i; } }
  return bd / s <= 12 ? P[bi] : null;
}
function snDiagMark(p) {
  const hl = $("snHovL"), G = SN.geo; if (!hl || !G) return;
  if (!p) { hl.setAttribute("visibility", "hidden"); return; }
  const x = G.L + (G.W - G.L - G.R) * p.km / G.kmMax; hl.setAttribute("x1", x); hl.setAttribute("x2", x); hl.setAttribute("visibility", "visible");
}
function snTips(e) {
  const rp = snRuttVid(e);
  if (rp) { SN.hov = rp; snKartHov(); snDiagMark(rp); SN.kartHov = true;
    visaKTips((rp.namn ? rp.namn + " · " : "") + Math.round(rp.km) + " km · " + snDagKl(rp.ms) + (rp.vc !== undefined ? " · vc" : "") + "\nStreckad linje i snittet = här", e.clientX + 14, e.clientY + 14); return true; }
  if (SN.kartHov) { SN.kartHov = false; SN.hov = null; snKartHov(); snDiagMark(null); }
  if (SN.lage !== "vc") return false; const p = kartPunkt(e), ll = franRuta(p.x, KY - 1 - p.y), h = snLinjeVid(ll.lat, ll.lon); if (!h) return false;
  visaKTips(SN.namn[h.j] + "\nKlicka = snitt längs linjen (hela körningen, snabbt)", e.clientX + 14, e.clientY + 14); return true;
}

// ---------- kontrollerna ----------
function snFyllLinjer() {
  const s = $("snLinje"); if (!s || !SN.namn || s.dataset.dtg === SN.namnDtg) return; s.dataset.dtg = SN.namnDtg; s.textContent = "";
  s.add(new Option("– välj vc-linje (eller klicka på kartan) –", "-1"));
  const lista = SN.namn.map((n, j) => [n, j]).filter(([, j]) => snArLinje(j));
  // linjer som går genom Sverige/Östersjön först
  const ivart = j => { const [a, b] = SN.bnds[j]; for (let i = a; i <= b; i += 5) { const la = vcPkt[2 * i], lo = vcPkt[2 * i + 1]; if (la > 55 && la < 69.5 && lo > 11 && lo < 24.5) return true; } return false; };
  const og1 = document.createElement("optgroup"), og2 = document.createElement("optgroup"); og1.label = "Över Sverige och Östersjön"; og2.label = "Övriga";
  for (const [n, j] of lista) (vcPkt && ivart(j) ? og1 : og2).appendChild(new Option(n + " (" + Math.round((SN.bnds[j][1] - SN.bnds[j][0]) * 2.5) + " km)", String(j)));
  s.append(og1, og2); s.value = String(SN.linje); if (s.value !== String(SN.linje)) s.value = "-1";
}
function snTidKontroller() {
  for (const e of document.querySelectorAll(".snResa")) e.hidden = SN.tid !== "resa";
  for (const e of document.querySelectorAll(".snSamt")) e.hidden = SN.tid !== "samt";
  $("snTidResa").setAttribute("aria-pressed", String(SN.tid === "resa")); $("snTidSamt").setAttribute("aria-pressed", String(SN.tid === "samt"));
  $("snLageVc").setAttribute("aria-pressed", String(SN.lage === "vc")); $("snLageRutt").setAttribute("aria-pressed", String(SN.lage === "rutt"));
  for (const e of document.querySelectorAll(".snVc")) e.hidden = SN.lage !== "vc";
  for (const e of document.querySelectorAll(".snRutt")) e.hidden = SN.lage !== "rutt";
  if (M0F.nt) { const r = $("snReglage"); r.max = M0F.nt - 1; if (SN.t !== null) r.value = SN.t; $("snTidTxt").textContent = SN.t !== null && M0F.t0 ? snDagKl(M0F.t0 + SN.t * 3600e3) + " (+" + SN.t + " h)" : ""; }
  if (!SN.start) { const nu = new Date(); nu.setMinutes(0, 0, 0); SN.start = nu.getTime() + 3600e3; }
  const P = SN.pkt, km = P && P.length > 1 ? P[P.length - 1].km : 0;
  if (!SN.ank || SN.ank <= SN.start) SN.ank = SN.start + Math.max(1, Math.round((km || 300) / 75 * 4) / 4) * 3600e3;   // ~75 km/h
  if (document.activeElement !== $("snStart")) $("snStart").value = snTillInput(SN.start);
  if (document.activeElement !== $("snAnk")) $("snAnk").value = snTillInput(SN.ank);
  $("snRuttTxt").textContent = SN.rutt.length ? SN.rutt.map((p, i) => (i === 0 ? "A " : i === SN.rutt.length - 1 ? "B " : i + " ") + (p.namn || p.lat.toFixed(2) + ", " + p.lon.toFixed(2))).join(" → ") : "Ingen rutt än.";
}
let snTimer = null;
function snNyStracka() { SN.ank = null; snSnart(); }
function snSnart() { clearTimeout(snTimer); snTimer = setTimeout(snUppdatera, 250); }
function snittLage(nytt) {
  const pa = nytt === "snitt"; $("vySnitt").hidden = !pa; $("snittRuta").hidden = !pa; $("flikSnitt").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("snitt", pa);
  if (!pa) { for (const id of ["kSnitt", "kSnHov"]) { const g = $(id); if (g) g.textContent = ""; } return; }
  $("underrubrik").textContent = "Snitt · vertikalsnitt ur MEPS medlem 0 (2,5 km) – längs met.no:s vc-linjer eller en egen rutt";
  snTidKontroller(); snUppdatera();
}
(function snInit() {
  if (!$("vySnitt")) return;
  const tp = $("snTopp"); for (const v of [500, 1000, 2000, 3000, 4000, 6000, 9000, 12000]) tp.add(new Option("Topp " + v + " m", v)); tp.value = String(SN.topp); if (!tp.value) { tp.value = "4000"; SN.topp = 4000; }
  tp.addEventListener("change", () => { SN.topp = +tp.value; lagra("mt:snTopp", tp.value); snSnart(); });
  const fs = $("snFalt"); for (const k in SN_FALT) fs.add(new Option(SN_FALT[k], k)); fs.value = SN.falt; if (!fs.value) fs.value = SN.falt = "moln";
  fs.addEventListener("change", () => { SN.falt = fs.value; lagra("mt:snFalt", fs.value); snRita(); });
  const ib = $("snIsb"); ib.setAttribute("aria-pressed", String(SN.isb)); ib.addEventListener("click", () => { SN.isb = !SN.isb; ib.setAttribute("aria-pressed", String(SN.isb)); lagra("mt:snIsb", SN.isb ? "ja" : "nej"); snRita(); });
  $("snLageVc").addEventListener("click", () => { SN.lage = "vc"; lagra("mt:snLage", "vc"); snNyStracka(); });
  $("snLageRutt").addEventListener("click", () => { SN.lage = "rutt"; lagra("mt:snLage", "rutt"); snNyStracka(); });
  $("snTidResa").addEventListener("click", () => { SN.tid = "resa"; lagra("mt:snTid", "resa"); snSnart(); });
  $("snTidSamt").addEventListener("click", () => { SN.tid = "samt"; lagra("mt:snTid", "samt"); snSnart(); });
  $("snLinje").addEventListener("change", e => { SN.linje = +e.target.value; lagra("mt:snLinje", e.target.value); snNyStracka(); });
  $("snAngra").addEventListener("click", () => { SN.rutt.pop(); lagra("mt:snRutt", JSON.stringify(SN.rutt)); snNyStracka(); });
  $("snRensa").addEventListener("click", () => { SN.rutt = []; lagra("mt:snRutt", "[]"); snNyStracka(); });
  $("snVand").addEventListener("click", () => { SN.rutt.reverse(); lagra("mt:snRutt", JSON.stringify(SN.rutt)); snNyStracka(); });
  const dt = id => { const v = $(id).value; const d = v ? new Date(v) : null; return d && isFinite(d.getTime()) ? d.getTime() : null; };
  $("snStart").addEventListener("change", () => { const s = dt("snStart"); if (s) { const lang = SN.ank && SN.start ? SN.ank - SN.start : null; SN.start = s; if (lang) SN.ank = s + lang; snSnart(); } });
  $("snAnk").addEventListener("change", () => { const a = dt("snAnk"); if (a && a > SN.start) { SN.ank = a; snSnart(); } else snStatus("Ankomsten måste vara efter avresan.", true); });
  const steg = d => { if (!M0F.nt) return; SN.t = Math.max(0, Math.min(M0F.nt - 1, (SN.t || 0) + d)); snSnart(); };
  $("snBak").addEventListener("click", () => steg(-1)); $("snFram").addEventListener("click", () => steg(1));
  $("snReglage").addEventListener("input", () => { SN.t = +$("snReglage").value; snTidKontroller(); snSnart(); });
  $("snOm").addEventListener("click", () => snUppdatera());
  const svg = $("snSvg"); svg.addEventListener("pointermove", snHovra); svg.addEventListener("pointerleave", snHovAv);
  document.addEventListener("keydown", ev => { if (lage !== "snitt" || SN.tid !== "samt" || ev.altKey || ev.ctrlKey || ev.metaKey) return; const t = ev.target.tagName; if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
    if (ev.key === "ArrowLeft") { steg(-1); ev.preventDefault(); } else if (ev.key === "ArrowRight") { steg(1); ev.preventDefault(); } });
  let rs = null; addEventListener("resize", () => { clearTimeout(rs); rs = setTimeout(() => { if (lage === "snitt") snRita(); }, 200); });
  $("flikSnitt").addEventListener("click", () => bytLage("snitt"));
  if (typeof lage !== "undefined" && lage === "snitt") snittLage("snitt");
})();
