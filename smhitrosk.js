// smhitrosk.js - 8/12 (Jakob "Kör"): SMHI:s tröskelvärden för konsekvensbaserade vädervarningar (version 3.1)
// * Lagret "SMHI varningströsklar" i menyn Områden (omr.js): länen färgade efter tröskelgrupp för vald typ.
// * Kombinationerna "SMHI: snöfall / snöfall + vind / byvind" i Ensemble (kombo.js): varje ruta får tröskeln
//   för sitt eget län (eller delområde) och sannolikheten att gul, orange eller röd nivå nås någon gång i perioden.
// Delområdena (Storgöteborg, Bohuslän + Göteborg, Öland) är byggda av kommungränser och är UNGEFÄRLIGA -
// SMHI anger inte exakt vilka kommuner de omfattar. Fjällen (kalfjäll) har egna trösklar som inte räknas här.
const VT_FIL = "varning_omraden.json?v=20261208";
const VT_NIVA = ["gul", "orange", "röd"], VT_NIVAFARG = ["#facc15", "#f97316", "#dc2626"];
// grupp -> [[mm, timmar] gul, orange, röd] eller [m/s gul, orange, röd]
const VT_TYP = {
  sno: { namn: "Snöfall", kort: "snöfall", enh: "mm", niv: { 1: [[10, 6], [25, 12], [60, 24]], 2: [[7, 6], [20, 12], [40, 24]], 3: [[5, 6], [15, 12], [30, 24]] } },
  snv: { namn: "Snöfall + vind (medelvind ≥ 7 m/s)", kort: "snöfall + vind", enh: "mm", niv: { 1: [[10, 24], [25, 24], [50, 24]], 2: [[7, 24], [20, 24], [30, 24]], 3: [[5, 24], [15, 24], [25, 24]] } },
  by: { namn: "Byvind (lågterräng)", kort: "byvind", enh: "m/s", niv: { 1: [25, 30, 33], 2: [23, 27, 30], 3: [21, 25, 30] } },
  // 10/12 (Jakob "Kör"): samma i hela landet (riks) - null = SMHI har ingen sådan nivå
  regn: { namn: "Regn", kort: "regn", enh: "mm", riks: true, falt: "nb", niv: { 1: [[70, 24], null, null] } },
  skyf: { namn: "Skyfallsliknande regn", kort: "skyfall", enh: "mm", riks: true, falt: "nb", niv: { 1: [[35, 3], [70, 6], null] } }
};
VT_TYP.sno.falt = "sno";
for (const k in VT_TYP) if (VT_TYP[k].riks) VT_TYP[k].niv[2] = VT_TYP[k].niv[3] = VT_TYP[k].niv[1];
const VT_GRUPPFARG = { 1: "#60a5fa", 2: "#fbbf24", 3: "#ef4444" };
const VT_MEDELVIND = 7;   // m/s, villkoret för snöfall + vind
const VT_RIKS = "Samma i hela landet: regn gul 70 mm/24 h · skyfall gul 35 mm/3 h, orange 70 mm/6 h · " +
  "ishalka gul ≥ 1 mm regn/6 h på frusen väg, orange ≥ 3 mm underkylt regn/6 h · höga temperaturer gul ≥ 30 °C 3–4 dygn i följd.";
const VT_FJALL = "Kalfjäll (egna trösklar): medelvind 18/25/33 m/s; vind + snö per 12 h 14 m/s & 5 mm / 18 m/s & 10 mm / 25 m/s & 25 mm.";
let VT = { typ: (typeof lasa === "function" && lasa("mt:vtTyp")) || "sno", data: null, laddar: null, raster: new Map() };
if (!VT_TYP[VT.typ] || VT_TYP[VT.typ].riks) VT.typ = "sno";

// "gul 5 mm/6 h · orange 15 mm/12 h · röd 30 mm/24 h"
function vtNivaText(typ, g) {
  const T = VT_TYP[typ], n = T.niv[g]; if (!n) return "";
  return n.map((x, i) => x == null ? "" : VT_NIVA[i] + " " + (Array.isArray(x) ? x[0] + " mm/" + x[1] + " h" : x + " m/s")).filter(x => x).join(" · ");
}
async function vtLadda() {
  if (VT.data) return VT.data;
  if (!VT.laddar) VT.laddar = fetch(VT_FIL).then(r => { if (!r.ok) throw new Error("svar " + r.status); return r.json(); }).then(js => {
    for (const a of js.omraden) { let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
      for (const { r } of omrRingarVT(a.g, [])) for (const p of r) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      a.bb = [x0, y0, x1, y1]; a.ringar = omrRingarVT(a.g, []).map(x => x.r); }
    VT.data = js.omraden; return VT.data; }).catch(e => { VT.laddar = null; throw e; });
  return VT.laddar;
}
function omrRingarVT(g, ut) {
  if (g.type === "Polygon") g.coordinates.forEach(r => ut.push({ r }));
  else if (g.type === "MultiPolygon") g.coordinates.forEach(p => p.forEach(r => ut.push({ r })));
  return ut;
}
// punkt i polygon (jämn-udda över alla ringar, så hål blir rätt)
function vtInne(a, lon, lat) {
  const b = a.bb; if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) return false;
  let inne = false;
  for (const r of a.ringar) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inne = !inne;
  }
  return inne;
}
// området som gäller för typen i punkten: delområde före län. null utanför Sverige.
function vtOmrade(lat, lon, typ) {
  if (!VT.data) return null;
  for (const a of VT.data) if (a.t && a.t.includes(typ) && vtInne(a, lon, lat)) return a;
  for (const a of VT.data) if (!a.t && vtInne(a, lon, lat)) return a;
  return null;
}
// grupp per ruta för ett rutnät o (0 = utanför Sverige)
async function vtRaster(o, typ) {
  await vtLadda();
  if (VT_TYP[typ] && VT_TYP[typ].riks) { const r = await vtRaster(o, "by"), g = new Uint8Array(r.g.length); for (let i = 0; i < g.length; i++) g[i] = r.g[i] ? 1 : 0; return { g, idx: r.idx }; }
  const k = [typ, o.s, o.y0, o.x0, o.ny, o.nx].join(":"); if (VT.raster.has(k)) return VT.raster.get(k);
  const ut = new Uint8Array(o.ny * o.nx), idx = new Int16Array(o.ny * o.nx).fill(-1);
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
    const ll = franRuta(o.x0 + x * o.s, o.y0 + y * o.s), a = vtOmrade(ll.lat, ll.lon, typ);
    if (a) { ut[y * o.nx + x] = a[typ]; idx[y * o.nx + x] = VT.data.indexOf(a); }
  }
  const r = { g: ut, idx }; if (VT.raster.size > 20) VT.raster.clear(); VT.raster.set(k, r); return r;
}

// ---------- Ensemble: sannolikheten för gul/orange/röd nivå ----------
// Timmar som behövs: varje dt-timme från (periodens start − 24 h) till slutet (fönstren kan börja före perioden).
// 9/12 (Jakob: SMHI-snöfall gav HÖGRE sannolikhet än nederbörd >= 5 mm för samma period): fönstren fick börja före
// perioden (upp till 24 h) och räknade då snö som föll före den valda perioden. Nu ligger fönstren INOM perioden:
// start >= fran (timmen före Från, som summorna i Ensemble). Är perioden kortare än fönstret räknas hela perioden.
function smhiPar(a, b, dt, w) {   // [[slut, start], ...] för fönsterlängden w
  const fran = Math.max(0, a - 1);
  if (b - fran < w) return [[b, fran]];
  const u = []; for (let t = a; t <= b; t++) if ((t % dt === 0 || t === b) && t - w >= fran) u.push([t, t - w]);
  return u.length ? u : [[b, b - w]];
}
function smhiTimmar(K, p) {
  const [a, b, dt] = P.komboPer || komboPeriod(), slut = [];
  for (let t = a; t <= b; t++) if (t % dt === 0) slut.push(t); if (!slut.length) slut.push(b);
  if (K.smhi === "by") return slut;
  const fran = Math.max(0, a - 1), L = [fran, b];
  const T = VT_TYP[K.smhi];
  if (T.falt) { for (const x of T.niv[1]) if (x) for (const [t1, t0] of smhiPar(a, b, dt, x[1])) L.push(t1, t0); }
  else for (let t = fran; t <= b; t += dt) L.push(t);
  return [...new Set(L)].sort((x, y) => x - y);
}
const VT_MAX_MB = 150;
async function smhiOmrade(o, K, niva) {
  const typ = K.smhi, T = VT_TYP[typ], n = o.ny * o.nx, N = ENS_MEDL * n;
  let rs; try { rs = await vtRaster(o, typ); } catch (e) { status("SMHI-trösklarna kunde inte läsas (" + (e.message || e) + ").", "fel"); return null; }
  const G = rs.g;
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  const dt = +$("pDt").value || 1, slut = []; for (let t = a; t <= b; t++) if (t % dt === 0) slut.push(t); if (!slut.length) slut.push(b);
  const traff = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)], harData = new Uint8Array(ENS_MEDL);
  // fönster som börjar före +0 räknas från +0 (äldre medlemmar i den eftersläpande filen har redan ackumulerat vid +0)
  const hamta = async (p, t) => { t = Math.max(0, t); const d = await timData({ ...o, v: p }, t); if (!d) P.komboSakn = { p, t, s: o.s }; return d; };
  // tröskel per grupp och nivå i lagringsenheten
  const tr = {}; for (const g of [1, 2, 3]) tr[g] = T.niv[g].map(x => x == null ? null : Array.isArray(x) ? x[0] : x * KT);
  if (typ === "by") {
    const pa = PPARAM.by, ms = SAKN[pa.bitar];
    for (const t of slut) { const d = await hamta("by", t); if (!d) return null;
      for (let i = 0; i < N; i++) { if (d[i] === ms) continue; const m = (i / n) | 0, g = G[i - m * n]; harData[m] = 1; if (!g) continue;
        const w = d[i] * pa.steg; for (let l = 0; l < 3; l++) if (w >= tr[g][l] - 0.05) traff[l][i] = 1; } }
  } else if (T.falt) {   // snöfall, regn, skyfall: summa i glidande fönster
    const F = T.falt, pa = PPARAM[F], ms = SAKN[pa.bitar];
    for (let l = 0; l < 3; l++) { if (!T.niv[1][l]) continue;   // 10/12: nivå som SMHI inte har
      // fönstren för nivån l (alla grupper har samma timmar för en nivå), alla inom perioden
      for (const [t, t0] of smhiPar(a, b, dt, T.niv[1][l][1])) {
        const dB = await hamta(F, t); let dA = await hamta(F, t0); if (!dB || !dA) return null;
        dA = svLikna(o, t, Math.max(0, t0), dA, P.dtg);   // 10/12: samma punkter över gränsen 5/10 km
        for (let i = 0; i < N; i++) { if (dB[i] === ms || (dA && dA[i] === ms)) continue; const m = (i / n) | 0, g = G[i - m * n]; harData[m] = 1; if (!g) continue;
          if (Math.max(0, dB[i] - (dA ? dA[i] : 0)) * pa.steg >= tr[g][l] - 0.005) traff[l][i] = 1; }
      }
    }
  } else {   // snv: snöfall som faller när medelvinden (10 m) är minst 7 m/s, summerat över 24 h
    // 10/12 (Jakob "Hämtning fail"): bara de kumulativa summor som behövs som fönsterstart (t - 24 för slutet t i
    // perioden) sparas - en kort period behöver då bara några få i minnet, inte 25 timmar för hela rutan
    const W = 24, tider0 = smhiTimmar(K, "sno"), behov = new Set(tider0.filter(t => t >= a).map(t => t - W)), mb = N * 2 * (behov.size + 2) / 1048576;
    if (mb > VT_MAX_MB) { status("Snöfall + vind: för stort område för en så lång period (" + Math.round(mb) + " MB i minnet) – välj kortare period, grövre upplösning eller mindre område.", "fel"); P.fragar = true; return null; }
    const tider = tider0, ps = PPARAM.sno, ms = SAKN[ps.bitar], mu = SAKN[PPARAM.u10.bitar];
    const Q = new Map();   // t -> kvalificerad ackumulerad snö (tiondels mm, Uint16)
    let fore = null, foreQ = null;
    for (const t of tider) {
      const s = await hamta("sno", t); if (!s) return null;
      if (fore) fore = svLikna(o, t, tider[tider.indexOf(t) - 1], fore, P.dtg);   // 10/12: gränsen 5/10 km
      const forst = fore === null, u = forst ? null : await hamta("u10", t), v = forst ? null : await hamta("v10", t); if (!forst && (!u || !v)) return null;
      const q = new Uint16Array(N);
      if (!forst) for (let i = 0; i < N; i++) {
        let inc = 0;
        if (s[i] !== ms && fore[i] !== ms && u[i] !== mu && v[i] !== mu) { harData[(i / n) | 0] = 1;
          const sp = Math.hypot(u[i] * PPARAM.u10.steg - (PPARAM.u10.off || 0), v[i] * PPARAM.v10.steg - (PPARAM.v10.off || 0));   // 10/12: off
          if (sp >= VT_MEDELVIND) inc = Math.max(0, s[i] - fore[i]); }
        q[i] = Math.min(65535, foreQ[i] + inc);
      }
      if (behov.has(t)) Q.set(t, q); fore = s; foreQ = q;
      for (const k of [...Q.keys()]) if (k < t - W) Q.delete(k);
      const kort = b - tider[0] < W;   // perioden kortare än 24 h -> hela perioden är fönstret
      if ((kort && t === b) || (!kort && t >= a && t - W >= tider[0] && Q.has(t - W))) {
        const q0 = kort ? null : Q.get(t - W);
        for (let i = 0; i < N; i++) { const g = G[i % n]; if (!g) continue; const sum = (q[i] - (q0 ? q0[i] : 0)) * ps.steg;
          for (let l = 0; l < 3; l++) if (sum >= tr[g][l] - 0.005) traff[l][i] = 1; }
      }
    }
  }
  const ute = new Set(); for (let m = 0; m < ENS_MEDL; m++) if (!iUrval(m) || !harData[m]) ute.add(m);
  const nAnv = Math.max(1, ENS_MEDL - ute.size), p3 = [0, 1, 2].map(() => new Float32Array(n));
  for (let l = 0; l < 3; l++) for (let p = 0; p < n; p++) { if (!G[p]) continue; let c = 0; for (let m = 0; m < ENS_MEDL; m++) if (!ute.has(m) && traff[l][m * n + p]) c++; p3[l][p] = c / nAnv; }
  // 10/12: MBR0 (Favoriter) - medlem 0:s högsta nivå per ruta (0 = ingen, 1 gul, 2 orange, 3 röd); null utan data
  let m0niv = null; if (harData[0]) { m0niv = new Uint8Array(n); for (let l = 0; l < 3; l++) for (let p = 0; p < n; p++) if (G[p] && traff[l][p]) m0niv[p] = l + 1; }
  const lv = Math.min(3, Math.max(1, niva | 0)) - 1, agg = new Float32Array(N);
  for (let i = 0; i < N; i++) agg[i] = ute.has((i / n) | 0) ? NaN : traff[lv][i];
  return { o, agg, prob: p3[lv], p3, m0niv, grp: rs, utan: [...ute].filter(m => iUrval(m)), nAnv, timmar: slut.length, smhi: true };
}
function smhiText(typ, niva) {
  const T = VT_TYP[typ], l = Math.min(3, Math.max(1, niva | 0)) - 1;
  if (!T.niv[1][l]) return VT_NIVA[l] + " nivå för " + T.kort + " finns inte hos SMHI (" + vtNivaText(typ, 1) + ")";
  if (T.riks) return VT_NIVA[l] + " nivå för " + T.kort + " enligt SMHI – " + T.niv[1][l][0] + " mm på " + T.niv[1][l][1] + " h, samma i hela landet";
  const g = [1, 2, 3].map(x => { const v = T.niv[x][l]; return Array.isArray(v) ? v[0] : v; }).join("/");
  const w = Array.isArray(T.niv[1][l]) ? " mm på " + T.niv[1][l][1] + " h" : " m/s";
  return VT_NIVA[l] + " nivå för " + T.kort + " enligt SMHI – " + g + w + " i grupp 1/2/3, varje ruta efter sitt län" +
    (typ === "snv" ? " (bara snö som faller med medelvind ≥ " + VT_MEDELVIND + " m/s)" : "") + (typ === "by" ? " (lågterräng – kalfjällets trösklar räknas inte)" : "");
}
function smhiTips(e, r, i) {
  const V = P.varden, K = V.kombo, o = r.o, n = o.ny * o.nx, x = i % o.nx, y = (i / o.nx) | 0, ll = franRuta(o.x0 + x * o.s, o.y0 + y * o.s);
  const ai = r.grp.idx[i], A = ai >= 0 && VT.data ? VT.data[ai] : null;
  if (!A) { visaKTips("Utanför Sverige – ingen SMHI-tröskel här.\n" + ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E", e.clientX + 14, e.clientY + 14); return; }
  const T = VT_TYP[K.smhi], g = T.riks ? 1 : A[K.smhi];
  let t = A.n + " – " + T.namn.toLowerCase() + (T.riks ? " (samma i hela landet)" : ", grupp " + g) + "\n" + vtNivaText(K.smhi, g) + "\n";
  if (fav && P.smhiM0 && r.m0niv) t += "\nMBR0 (medlem 0): " + (r.m0niv[i] ? VT_NIVA[r.m0niv[i] - 1] + " nivå" : "ingen nivå") + "\n";
  for (let l = 0; l < 3; l++) if (T.niv[1][l]) t += "\n" + VT_NIVA[l] + ": " + Math.round(r.p3[l][i] * 100) + " %";
  t += " (av " + r.nAnv + " medlemmar)\n" + ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E (rutnät " + (o.s * 2.5).toLocaleString("sv-SE") + " km)";
  if (A.del) t += "\nDelområde: " + A.del;
  visaKTips(t, e.clientX + 14, e.clientY + 14);
}
// nivåvalet (ersätter sifferrutan B när en SMHI-kombination är vald)
(function smhiInit() {
  const inp = $("pKomboB"); if (!inp) return;
  const s = document.createElement("select"); s.id = "pSmhiNiva"; s.hidden = true;
  VT_NIVA.forEach((n, i) => s.add(new Option(n[0].toUpperCase() + n.slice(1), String(i + 1))));
  s.title = "Vilken av SMHI:s nivåer sannolikheten gäller. Tröskeln och tidsfönstret tas från länet (eller delområdet) där rutan ligger.";
  inp.after(s);
  s.addEventListener("change", () => { inp.value = s.value; inp.dispatchEvent(new Event("input")); });
  if (typeof komboSynka === "function") komboSynka();
})();
