// ===================================================================
//  OBSERVATIONER (NYTT 30/11, Jakob "Kör (synop)") - fliken Obs
// ===================================================================
// Kallor direkt fran instituten via mellanservern (/obs): SMHI oppna data (CC BY 4.0), senaste timmen for alla stationer
// (temperatur, daggpunkt, vind, by, sikt, vader, molnmangd, molnlager, molnbas, tryck, nederbord), och METAR for Norden
// (aviationweather.gov). Mellanservern sparar varje timme i R2 FOR ALLTID (fraga Jakob 1 ar efter start om vi ska fortsatta).
// Visning: stationsplottar (T/Td, vindhulling, molncirkel, vader, sikt, molnbas, tryck) ELLER farg efter en parameter.
// Klick pa en station = tidsserie senaste dygnet. Pilar/knappar = tidigare timmar ur arkivet.
// Senare (planerat): modellen i utgangslaget (obs minus MEPS).
const OBV_URL = "https://modelltittaren.metvyer.workers.dev/obs";
const OBV_KT = 1.943844, OBV_FT = 3.28084;
const fin = v => typeof v === "number" && isFinite(v);   // isFinite(null) ar true - darfor egen kontroll (saknade METAR-varden)
let OBV = (() => { let o = {}; try { o = JSON.parse(lasa("mt:obv") || "{}"); } catch (e) {}
  return { visa: o.visa || "plot", smhi: o.smhi !== false, metar: o.metar !== false, autoPa: o.autoPa !== false, wxVis: ["bada", "symbol", "text"].includes(o.wxVis) ? o.wxVis : "bada", tryck: o.tryck === true ? 1 : [0, 1, 2].includes(o.tryck) ? o.tryck : 0,   // 30/11: 0 av, 1 siffror, 2 siffror + isobarer
   
    omr: o.omr || "bild", vvis: o.vvis === true, histPct: o.histPct !== false, stat: o.stat || "T", vvLista: [], vvT: 0, data: null, tid: "", lista: [], val: null, serie: null, hamtar: false }; })();
const obvSpara = () => lagra("mt:obv", JSON.stringify({ visa: OBV.visa, smhi: OBV.smhi, metar: OBV.metar, autoPa: OBV.autoPa, wxVis: OBV.wxVis, tryck: OBV.tryck, omr: OBV.omr, vvis: OBV.vvis, stat: OBV.stat, histPct: OBV.histPct }));
const obvStatus = t => { const e = $("obvStatus"); if (e) e.textContent = t; };
const OBV_VISA = [["plot", "Stationsplottar"], ["T", "Temperatur"], ["Td", "Daggpunkt"], ["spr", "T − Td (spridning)"], ["ff", "Medelvind (kt)"], ["fx", "Byvind (kt)"],
  ["vis", "Sikt"], ["bas", "Lägsta molnbas"], ["N", "Total molnmängd"], ["rr", "Nederbörd senaste timmen"], ["p", "Tryck (havsnivå)"], ["wx", "Väder"]];

// ---------------- vaderkoder -> kort METAR-liknande text ----------------
// SMHI "Rådande väder": 0-99 = WMO 4677 (ww, manuell), 100-199 = WMO 4680 (wawa, automatstation) + 100
const OBV_WW = { 4: "FU", 5: "HZ", 10: "BR", 11: "MIFG", 12: "MIFG", 13: "VCTS", 17: "TS", 18: "SQ", 20: "REDZ", 21: "RERA", 22: "RESN", 23: "RERASN", 24: "REFZRA",
  25: "RESHRA", 26: "RESHSN", 27: "RESHGR", 28: "REFG", 29: "RETS", 36: "DRSN", 37: "DRSN", 38: "BLSN", 39: "BLSN", 40: "VCFG", 41: "BCFG", 42: "FG", 43: "FG", 44: "FG", 45: "FG",
  46: "FG", 47: "FG", 48: "FZFG", 49: "FZFG", 50: "-DZ", 51: "-DZ", 52: "DZ", 53: "DZ", 54: "+DZ", 55: "+DZ", 56: "-FZDZ", 57: "FZDZ", 58: "-RADZ", 59: "RADZ", 60: "-RA", 61: "-RA",
  62: "RA", 63: "RA", 64: "+RA", 65: "+RA", 66: "-FZRA", 67: "FZRA", 68: "-RASN", 69: "RASN", 70: "-SN", 71: "-SN", 72: "SN", 73: "SN", 74: "+SN", 75: "+SN", 76: "IC", 77: "SG",
  78: "SN", 79: "PL", 80: "-SHRA", 81: "SHRA", 82: "+SHRA", 83: "-SHRASN", 84: "SHRASN", 85: "-SHSN", 86: "SHSN", 87: "SHGS", 88: "SHGS", 89: "SHGR", 90: "SHGR", 91: "RETS -RA",
  92: "RETS RA", 93: "RETS -SN", 94: "RETS SN", 95: "TS", 96: "TSGR", 97: "+TS", 98: "TSSS", 99: "+TSGR" };
const OBV_WA = { 4: "HZ", 5: "HZ", 10: "BR", 11: "IC", 12: "VCTS", 18: "SQ", 20: "REFG", 21: "REUP", 22: "REDZ", 23: "RERA", 24: "RESN", 25: "REFZRA", 26: "RETS", 27: "BLSN", 28: "BLSN",
  29: "BLSN", 30: "FG", 31: "BCFG", 32: "FG", 33: "FG", 34: "FG", 35: "FZFG", 40: "UP", 41: "-UP", 42: "+UP", 43: "-RA", 44: "+RA", 45: "-SN", 46: "+SN", 47: "-FZUP", 48: "+FZUP",
  50: "DZ", 51: "-DZ", 52: "DZ", 53: "+DZ", 54: "-FZDZ", 55: "FZDZ", 56: "+FZDZ", 57: "-RADZ", 58: "RADZ", 60: "RA", 61: "-RA", 62: "RA", 63: "+RA", 64: "-FZRA", 65: "FZRA",
  66: "+FZRA", 67: "-RASN", 68: "RASN", 70: "SN", 71: "-SN", 72: "SN", 73: "+SN", 74: "-PL", 75: "PL", 76: "+PL", 77: "SG", 78: "IC", 80: "SH", 81: "-SHRA", 82: "SHRA", 83: "+SHRA",
  84: "+SHRA", 85: "-SHSN", 86: "SHSN", 87: "+SHSN", 89: "GR", 90: "TS", 91: "TS", 92: "TSRA", 93: "TSSN", 94: "TSGR", 95: "+TS", 96: "+TSRA", 97: "+TSSN", 98: "+TSGR", 99: "+FC" };
const obvWx = k => !fin(k) ? "" : k >= 100 ? (OBV_WA[k - 100] || "") : (OBV_WW[k] || "");
const OBV_OKTA = ["SKC", "FEW", "FEW", "SCT", "SCT", "BKN", "BKN", "BKN", "OVC", "VV"];

// ---------------- data -> enhetliga stationer ----------------
// 30/11: QNH ur METAR-texten (Q1013 eller A2992 i tum Hg) - visas som tryck for METAR (SMHI ger QFF)
function obvQnh(raw) { const q = / Q(\d{4})\b/.exec(raw || ""); if (q) return +q[1]; const a = / A(\d{4})\b/.exec(raw || ""); return a ? Math.round(+a[1] * 0.338639) / 10 : NaN; }
// 30/11: sikt i km utan enhet (synop-stil): under 5 km en decimal, annars hela km. METAR 9999 = 10.
const obvKm = m => !fin(m) ? "" : m >= 9999 && m < 10000 ? "10" : m < 5000 ? obvTal(m / 1000, 1) : obvTal(Math.round(m / 1000));
// 30/11: landsdelar (ungefärliga gränser efter län, i grader) och Sverige = SMHI, VViS och ES-flygplatser
function obvLandsdel(lat, lon) {
  const gs = lon < 12.9 ? 59.25 : lon < 16.8 ? 58.9 : 58.7, sn = lon < 14.6 ? 61.9 : lon < 15.5 ? 61.4 : lon < 16.3 ? 61.0 : 60.5;
  return lat < gs ? "gl" : lat < sn ? "sv" : "no"; }
function obvIOmr(s) {
  const o = OBV.omr; if (o === "bild") return true;
  const se = (s.typ === "s" && !(s.kalla && s.kalla !== "SMHI")) || s.typ === "v" || (s.typ === "m" && /^ES/.test(s.id)); if (!se) return false;
  return o === "se" || obvLandsdel(s.lat, s.lon) === o; }
function obvStationer(d, smhi = OBV.smhi, metar = OBV.metar) {   // 4/12: källor kan väljas (obslager.js)
  const ut = [];
  if (smhi) for (const s of d.st || []) { const v = s.v, lag = [];
    for (const [b, n] of [[28, 29], [30, 31], [32, 33]]) if (fin(v[b]) && fin(v[n]) && v[n] > 0) lag.push([OBV_OKTA[Math.min(9, v[n])], v[b] * OBV_FT]);
    ut.push({ typ: "s", kalla: s.k || "SMHI", id: s.id, n: s.n, lat: s.lat, lon: s.lon, h: s.h, T: v[1], Td: v[39], dd: v[3], ff: fin(v[4]) ? v[4] * OBV_KT : NaN, fx: fin(v[21]) ? v[21] * OBV_KT : NaN,
      vis: v[12], wx: s.w || obvWx(v[13]), wxk: v[13], N: fin(v[16]) ? Math.round(v[16] / 12.5) : NaN, bas: fin(v[36]) ? v[36] * OBV_FT : NaN, bas15: fin(v[37]) ? v[37] * OBV_FT : NaN, lag,
      p: v[9], rr: v[7], rr15: v[14] || [], q: s.q || [] }); }
  if (metar) for (let m of d.metar || []) { if (!fin(m.lat)) continue;
    if (!fin(m.T) && m.raw) { const tt = / (M?\d\d)\/(M?\d\d)? /.exec(m.raw), tal = x => x ? (x[0] === "M" ? -1 : 1) * +x.replace("M", "") : NaN;   // 4/12: mellanservern skickar inte T/Td för METAR - läs ur texten
      if (tt) m = { ...m, T: tal(tt[1]), Td: tal(tt[2]) }; } const lag = (m.cl || []).filter(c => c[0] && c[0] !== "CLR" && c[0] !== "SKC" && c[0] !== "NSC" && c[0] !== "NCD" && fin(c[1]));
    const okt = { FEW: 2, SCT: 4, BKN: 6, OVC: 8 }, N = m.vv ? 9 : lag.reduce((a, c) => Math.max(a, okt[c[0]] || 0), 0);
    ut.push({ typ: "m", id: m.id, n: m.n, lat: m.lat, lon: m.lon, h: m.h, T: m.T, Td: m.Td, dd: m.dd, ff: m.ff, fx: m.fx || NaN, vis: m.vis, wx: m.wx, N: (m.cl || []).length || m.vv ? N : NaN,
      bas: m.vv ? m.vv : lag.length ? Math.min(...lag.map(c => c[1])) : (m.cl || []).length ? Infinity : NaN, lag: lag.map(c => [c[0], c[1]]), vv: m.vv, p: obvQnh(m.raw), rr: NaN, raw: m.raw, t: m.t }); }
  return ut;
}

// ---------------- farger ----------------
const obvSteg = (v, S) => { if (!fin(v)) return null; for (const [g, c] of S) if (v < g) return c; return S[S.length - 1][1]; };
const OBV_SKALA = {
  ff: [[5, "#d1d5db"], [10, "#bbf7d0"], [15, "#4ade80"], [20, "#fde047"], [25, "#fbbf24"], [32, "#f97316"], [1e9, "#c026d3"]],   // 30/11: tydlig gräns vid 32 kt
  vis: [[800, "#a21caf"], [1500, "#dc2626"], [3000, "#f97316"], [5000, "#facc15"], [8000, "#86efac"], [1e9, "#16a34a"]],
  bas: [[200, "#a21caf"], [500, "#dc2626"], [1000, "#f97316"], [1500, "#facc15"], [3000, "#86efac"], [1e9, "#16a34a"]],
  rr: [[0.05, null], [0.5, "#bbf7d0"], [1, "#4ade80"], [2, "#15803d"], [5, "#facc15"], [1e9, "#dc2626"]],
  spr: [[1, "#a21caf"], [2, "#dc2626"], [3, "#f97316"], [5, "#facc15"], [10, "#86efac"], [1e9, "#16a34a"]] };
function obvFarg(s, v) {
  if (v === "T" || v === "Td") { const x = s[v]; if (!fin(x)) return null; const t = Math.max(-25, Math.min(30, x)); return t < 0 ? "hsl(" + Math.round(220 - (-t) * 2) + ",80%," + Math.round(70 - (-t) * 1.2) + "%)" : "hsl(" + Math.round(60 - t * 2) + ",85%," + Math.round(60 - t * 0.6) + "%)"; }
  if (v === "spr") return obvSteg(s.T - s.Td, OBV_SKALA.spr);
  if (v === "ff" || v === "fx") return obvSteg(s[v], OBV_SKALA.ff);
  if (v === "vis") return obvSteg(s.vis, OBV_SKALA.vis);
  if (v === "bas") return s.bas === Infinity ? "#e5e7eb" : typeof basFarg === "function" ? basFarg(s.bas) : obvSteg(s.bas, OBV_SKALA.bas);
  if (v === "N") return fin(s.N) ? "hsl(210,10%," + Math.round(95 - Math.min(8, s.N) * 8) + "%)" : null;
  if (v === "rr") return obvSteg(s.rr, OBV_SKALA.rr);
  if (v === "p") { if (!fin(s.p)) return null; const t = Math.max(-1, Math.min(1, (s.p - 1013) / 30)); return t < 0 ? "hsl(220,80%," + Math.round(85 + t * 40) + "%)" : "hsl(10,80%," + Math.round(85 - t * 40) + "%)"; }
  if (v === "wx") return !s.wx ? null : /TS|GR/.test(s.wx) ? "#a21caf" : /FZ/.test(s.wx) ? "#dc2626" : /SN|SG|PL|IC/.test(s.wx) ? "#2563eb" : /RA|DZ|UP|SH/.test(s.wx) ? "#16a34a" : /FG|BR/.test(s.wx) ? "#eab308" : "#6b7280";
  return null;
}
const obvTal = (x, d) => fin(x) ? x.toFixed(d || 0).replace(".", ",").replace("-", "−") : "";
function obvVarde(s, v) {
  if (v === "T" || v === "Td") return obvTal(s[v], 1); if (v === "spr") return obvTal(s.T - s.Td, 1); if (v === "ff" || v === "fx") return obvTal(s[v]);
  if (v === "vis") return obvKm(s.vis);
  if (v === "bas") return s.bas === Infinity ? "–" : fin(s.bas) ? String(Math.round(s.bas / 100)).padStart(3, "0") : "";
  if (v === "N") return fin(s.N) ? (s.N > 8 ? "/" : String(s.N)) : ""; if (v === "rr") return s.rr > 0 ? obvTal(s.rr, 1) : ""; if (v === "p") return obvTal(s.p, 1); if (v === "wx") return s.wx;
  return "";
}

// ---------------- ritning ----------------
// ---------------- vadersymboler (30/11, Jakob) ----------------
// Forenklade synopsymboler ritade fran den METAR-lika texten (fran SMHI-koden eller METAR). Viktigaste gruppen valjs:
// aska > underkylt > skurar/hagel > nederbord > snodrev > dimma > dis/rok. Styrka: - = 1 tecken, ingen = 2, + = 3.
// VC = inom parentes, RE (senaste timmen) = "]" efter. Enhet: rutan ar ca 10 x 10 (u = skala), mitten i (cx, cy).
// 30/11 (Jakob): dis grå, dimma gul - båda röda under 0 °C (eller FZ). Övrigt som texten.
function obvSymFarg(wx, T, annars) {
  const grp = String(wx || "").split(/\s+/), bara = grp.every(q => /BR|HZ|FU|FG/.test(q));
  if (!bara) return annars; if (/FZ/.test(wx) || T < 0) return "#dc2626"; return /FG/.test(wx) ? "#ca8a04" : "#6b7280"; }
function obvWxSym(g, cx, cy, u, wx, farg) {
  const grp = String(wx || "").split(/\s+/).filter(Boolean); if (!grp.length) return;
  const vikt = t => /TS/.test(t) ? 7 : /FZ(RA|DZ|UP)/.test(t) ? 6 : /GR|GS|SH|PL/.test(t) ? 5 : /RA|DZ|SN|SG|UP|IC/.test(t) ? 4 : /BL|DR/.test(t) ? 3 : /FG/.test(t) ? 2 : /BR|HZ|FU/.test(t) ? 1 : 0;
  const t = grp.reduce((a, b) => vikt(b) > vikt(a) ? b : a); if (!vikt(t)) return;
  const n = t[0] === "-" ? 1 : t[0] === "+" ? 3 : 2, k = t.replace(/^[-+]/, ""), re = /^RE/.test(k), vc = /^VC/.test(k), w = k.replace(/^(RE|VC)/, "");
  const G = el("g", { transform: "translate(" + cx + " " + cy + ") scale(" + u + ")", fill: "none", stroke: farg, "stroke-width": 1, "stroke-linecap": "round", opacity: re ? 0.75 : 1 });
  const P = d => G.appendChild(el("path", { d })), prick = (x, y) => G.appendChild(el("circle", { cx: x, cy: y, r: 1.25, fill: farg, stroke: "none" }));
  const komma = (x, y) => { prick(x, y); P("M" + (x + 1.2) + " " + y + "q0.2 2.2 -1.8 3.2"); };
  const stjarna = (x, y) => { P("M" + (x - 1.6) + " " + y + "h3.2M" + (x - 0.8) + " " + (y - 1.4) + "l1.6 2.8M" + (x + 0.8) + " " + (y - 1.4) + "l-1.6 2.8"); };
  const tri = (x, y, fylld) => G.appendChild(el("path", { d: "M" + (x - 1.6) + " " + (y + 1.1) + "h3.2l-1.6 -2.8z", fill: fylld ? farg : "none" }));
  const tecken = (typ, x, y) => typ === "DZ" ? komma(x, y) : typ === "SN" || typ === "SG" ? stjarna(x, y) : typ === "PL" || typ === "GS" ? tri(x, y, false) : typ === "GR" ? tri(x, y, true) : typ === "IC" ? P("M" + (x - 1.6) + " " + y + "h3.2") : prick(x, y);
  const typer = (w.match(/RA|DZ|SN|SG|PL|GS|GR|IC|UP/g) || []);
  const nbd = (y0, max) => {   // nederbordstecken: en typ = 1-3 st efter styrka, tva typer = en av varje (overst/underst)
    if (typer.length >= 2) { tecken(typer[0], 0, y0 - 1.8); tecken(typer[1], 0, y0 + 1.8); return; }
    const ty = typer[0] || "RA", m = Math.min(n, max);
    if (m === 1) tecken(ty, 0, y0); else if (m === 2) { tecken(ty, -1.9, y0); tecken(ty, 1.9, y0); } else { tecken(ty, -1.9, y0 + 1.2); tecken(ty, 1.9, y0 + 1.2); tecken(ty, 0, y0 - 2); } };
  if (/TS/.test(w)) {   // aska: ram + blixt med pilspets, ev. nederbord ovanfor
    P("M-3.2 4.5V-3.5H2.6L-0.4 0.6H2.6L0.2 4.6"); P("M-0.9 3.6l1.1 1 0.6 -1.4");
    if (typer.length || n === 3) { tecken(typer[0] || (/GR/.test(w) ? "GR" : "RA"), 0, -6.2); } }
  else if (/SH/.test(w)) {   // skur: triangel nedat med nederbord ovanfor
    P("M-2.8 0.6H2.8L0 5.2Z"); if (n === 3) G.lastChild.setAttribute("fill", farg); tecken(typer[0] || "RA", 0, -2.2); if (typer[1]) tecken(typer[1], 0, -5.2); }
  else if (/FZ(RA|DZ|UP)/.test(w)) { nbd(-1.2, 2); P("M-4 3.6q1 -1.6 2 0t2 0t2 0t2 0"); }   // underkylt: vag under
  else if (/BL|DR/.test(w)) { P("M-4.2 1.5H3.4M1.8 -0.1l1.6 1.6 -1.6 1.6"); stjarna(-0.6, -2.4); if (/BL/.test(w)) P("M-4.2 3.6H3.4"); }   // drev
  else if (typer.length) nbd(0, 3);
  else if (/FG/.test(w)) { P("M-4 -2.6H4M-4 0H4M-4 2.6H4"); if (/FZ/.test(w)) P("M-2.2 -3.8V3.8M2.2 -3.8V3.8"); if (/BC|MI/.test(w)) G.lastChild.setAttribute("stroke-dasharray", "1.6 1.2"); }
  else if (/BR/.test(w)) P("M-4 -1.3H4M-4 1.3H4");
  else if (/HZ|FU/.test(w)) { G.appendChild(el("circle", { cx: -1.5, cy: 0, r: 1.5 })); G.appendChild(el("circle", { cx: 1.5, cy: 0, r: 1.5 })); }
  if (vc) P("M-5.2 -4.5q-1.6 4.5 0 9M5.2 -4.5q1.6 4.5 0 9");
  if (re) P("M4.8 -4.5h1.3v9h-1.3");
  g.appendChild(G);
}
// ---------------- isobarer ur observationerna (30/11, Jakob: var 2:a hPa, grå och diskreta) ----------------
// Tryck: SMHI QFF och METAR QNH utanför Sverige (QNH ≈ QFF nära havsnivån; svenska METAR har SMHI-station bredvid).
// Bort: SMHI-stationer över 400 m (QFF-reduktionen blir osäker) och avvikare (> 2,5 hPa från medianen av grannarna inom
// ca 150 km). Interpolation: Barnes (två pass, L ≈ 75 km) på ett rutnät med 20 km steg i kartans koordinater.
// Linjer bara där det finns stationer: närmaste station inom ca 75 km och minst 3 stationer inom ca 150 km.
// Beräknas en gång per datamängd (cache), ritas om vid zoom.
let OBV_ISO = { nyckel: "", f: null, o: null, bort: [] };
function obvIsoFalt(st) {
  const nyckel = (OBV.data && OBV.data.t) + ":" + OBV.tid + ":" + OBV.smhi + OBV.metar + OBV.omr;
  if (OBV_ISO.nyckel === nyckel) return OBV_ISO;
  let pts = st.filter(s => fin(s.p) && s.p > 940 && s.p < 1070 && (s.typ === "s" ? !(s.h > 400) : !/^ES/.test(s.id)))
    .map(s => { const f = rutaF(s.lat, s.lon); return { x: f.fx, y: f.fy, p: s.p, s }; });
  const bort = [];
  pts = pts.filter(a => { const g = pts.filter(b => b !== a && Math.hypot(a.x - b.x, a.y - b.y) < 60).map(b => b.p).sort((u, v) => u - v);
    if (g.length < 3) return true; const m = g.length % 2 ? g[(g.length - 1) / 2] : (g[g.length / 2 - 1] + g[g.length / 2]) / 2;
    if (Math.abs(a.p - m) > 2.5) { bort.push(a.s.typ === "m" ? a.s.id : a.s.n); return false; } return true; });
  if (pts.length < 4) { OBV_ISO = { nyckel, f: null, o: null, bort }; return OBV_ISO; }
  const S = 8, L2 = 30 * 30, x0 = Math.floor(Math.min(...pts.map(q => q.x)) / S) * S - S, y0 = Math.floor(Math.min(...pts.map(q => q.y)) / S) * S - S;
  const nx = Math.ceil((Math.max(...pts.map(q => q.x)) - x0) / S) + 2, ny = Math.ceil((Math.max(...pts.map(q => q.y)) - y0) / S) + 2;
  const barnes = (x, y, varden, k) => { let sw = 0, sv = 0; for (let i = 0; i < pts.length; i++) { const d2 = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2; if (d2 > 9 * k) continue; const w = Math.exp(-d2 / k); sw += w; sv += w * varden[i]; } return sw > 1e-6 ? sv / sw : NaN; };
  const p0 = pts.map(q => q.p), f = new Float32Array(nx * ny).fill(NaN);
  // pass 1 i stationerna -> rester -> pass 2 (gamma 0,3)
  const vid1 = pts.map(q => barnes(q.x, q.y, p0, L2)), rest = pts.map((q, i) => q.p - vid1[i]);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const x = x0 + ix * S, y = y0 + iy * S; let nara = Infinity, inom = 0;
    for (const q of pts) { const d = Math.hypot(q.x - x, q.y - y); if (d < nara) nara = d; if (d < 60) inom++; }
    if (nara > 30 || inom < 3) continue;
    f[iy * nx + ix] = barnes(x, y, p0, L2) + barnes(x, y, rest, L2 * 0.3); }
  OBV_ISO = { nyckel, f, o: { x0, y0, s: S, nx, ny }, bort, n: pts.length };
  return OBV_ISO;
}
function obvIsobarer(g, st, px) {
  const I = obvIsoFalt(st); if (!I.f) return;
  let lo = Infinity, hi = -Infinity; for (const v of I.f) if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const G = el("g", { "pointer-events": "none" }), et = [];
  for (let n = Math.ceil(lo / 2) * 2; n <= hi; n += 2) {
    const d = isoSegment(I.f, I.o, n); if (!d) continue;
    G.appendChild(el("path", { d, fill: "none", stroke: "#64748b", "stroke-width": (n % 4 ? 1.1 : 1.6) * px, opacity: 0.85, "stroke-linecap": "round" }));
    et.push({ d, text: String(n) }); }
  if (typeof isoKantEtiketter === "function") isoKantEtiketter(G, et, "#64748b", "obvIsoEt");   // 30/11: värdena vid kartans kant (qff.js)
  g.appendChild(G);
}
function obvRita() {
  const g = $("kObv"); if (!g) return; g.textContent = ""; if (lage !== "obsv" || !OBV.data) return;
  const svg = $("karta"), px = vb.w / Math.max(1, svg.clientWidth), st = obvStationer(OBV.data).filter(obvIOmr), v = OBV.visa, plot = v === "plot";
  if (OBV.tryck === 2) obvIsobarer(g, st, px);
  const syns = st.map(s => { const f = rutaF(s.lat, s.lon); return { s, x: f.fx, y: KY - 1 - f.fy }; }).filter(o => o.x >= vb.x && o.x <= vb.x + vb.w && o.y >= vb.y && o.y <= vb.y + vb.h);
  // prioritet: METAR forst, sedan stationer med flest varden (sa att glesningen behaller de viktigaste)
  const vikt = o => (o.s.typ === "m" ? 100 : 0) + ["T", "Td", "ff", "vis", "bas", "wx", "N"].filter(k => fin(o.s[k]) || (k === "wx" && o.s.wx)).length + (OBV.val && OBV.val.id === o.s.id ? 1000 : 0);
  syns.sort((a, b) => vikt(b) - vikt(a));
  const D = (plot ? 80 : 22) * px, vald = [];
  for (const o of syns) { if (!plot && !obvFarg(o.s, v) && !obvVarde(o.s, v)) continue; if (vald.some(q => Math.abs(q.x - o.x) < D && Math.abs(q.y - o.y) < D * 0.6)) continue; vald.push(o); }
  OBV.ritade = vald;
  const fs = 10.5 * px, txt = (x, y, t, farg, anchor, vikt_) => { if (!t) return; const e = el("text", { x, y, "font-size": fs, "text-anchor": anchor || "start", fill: farg, "font-weight": vikt_ || 600, stroke: "#fff", "stroke-width": 2.6 * px, "paint-order": "stroke" }); e.textContent = t; g.appendChild(e); return e; };
  for (const { s, x, y } of vald) {
    const valdSt = OBV.val && OBV.val.id === s.id && OBV.val.typ === s.typ;
    if (!plot) { const c = obvFarg(s, v);
      g.appendChild(el("circle", { cx: x, cy: y, r: (s.typ === "m" ? 5.5 : 4.5) * px, fill: c || "#fff", stroke: valdSt ? "#7c3aed" : s.typ === "m" ? "#111" : "#555", "stroke-width": (valdSt ? 2.5 : s.typ === "m" ? 1.4 : 0.8) * px }));
      // 30/11: vind/by - pil i vindens riktning (dit det blåser), längd efter styrka
      if ((v === "ff" || v === "fx") && fin(s.dd) && fin(s[v]) && s[v] > 0) { const a = s.dd * Math.PI / 180, r0 = 6 * px, L = r0 + Math.min(26, 6 + s[v] * 0.6) * px,
        ux = -Math.sin(a), uy = Math.cos(a), x1 = x + ux * r0, y1 = y + uy * r0, x2 = x + ux * L, y2 = y + uy * L, h = 4 * px;
        g.appendChild(el("path", { d: "M" + x1 + " " + y1 + "L" + x2 + " " + y2 + "M" + (x2 - ux * h - uy * h * 0.6) + " " + (y2 - uy * h + ux * h * 0.6) + "L" + x2 + " " + y2 + "L" + (x2 - ux * h + uy * h * 0.6) + " " + (y2 - uy * h - ux * h * 0.6),
          fill: "none", stroke: "#334155", "stroke-width": 1.3 * px, "stroke-linecap": "round", "stroke-linejoin": "round" })); }
      if (v === "wx" && s.wx) { if (OBV.wxVis !== "text") obvWxSym(g, x + 13 * px, y, px * 1.3, s.wx, obvSymFarg(s.wx, s.T, "#111"));
        if (OBV.wxVis !== "symbol") txt(x + (OBV.wxVis === "text" ? 7 : 21) * px, y + 3.5 * px, s.wx, "#111", "start", 600); continue; }
      txt(x + 7 * px, y + 3.5 * px, obvVarde(s, v), "#111", "start", 600); continue; }
    obvPlott(g, s, x, y, px, { T: 1, Td: 1, vind: 1, by: 1, N: 1, vis: 1, wx: OBV.wxVis, bas: 1, p: OBV.tryck > 0, rr: 1 }, valdSt);
  }
  obvForkl(); obvStatRita(); if (typeof pfAvvRita === "function") pfAvvRita();   // 17/12: Obs − modell (profilfalt.js)
  if (OBV.tryck === 2 && OBV_ISO.f) { const f = $("obvForkl"), sp = document.createElement("span"); sp.style.display = "block"; sp.style.color = "#6b7280";
    sp.textContent = "Isobarer var 2:a hPa ur " + OBV_ISO.n + " stationer (SMHI QFF under 400 m, METAR QNH utanför Sverige)" + (OBV_ISO.bort.length ? "; avvikande, ej med: " + OBV_ISO.bort.join(", ") : "") + "."; f.appendChild(sp); }
}
// 4/12: stationsplotten som egen funktion - används både här och av observationslagret (obslager.js).
// F = vilka fält: T, Td, spr, vind, by, N (molncirkel), vis, wx ("bada"/"symbol"/"text"/falskt), bas, p, rr. Varje fält har en
// fast plats runt stationen, så fälten krockar aldrig med varandra.
function obvPlott(g, s, x, y, px, F, valdSt) {
  const fs = 10.5 * px, txt = (x, y, t, farg, anchor, vikt_) => { if (!t) return; const e = el("text", { x, y, "font-size": fs, "text-anchor": anchor || "start", fill: farg, "font-weight": vikt_ || 600, stroke: "#fff", "stroke-width": 2.6 * px, "paint-order": "stroke" }); e.textContent = t; g.appendChild(e); return e; };
  // stationsplott: molncirkel i mitten, hulling, T (uppe vanster), Td (nere vanster), vader (mitten vanster), sikt (under),
  // molnbas + mangd (nere hoger), tryck (uppe hoger), nederbord (under hoger). METAR = fyrkant runt cirkeln.
  // 4/12 (Jakob): bara ETT fält och ingen vind/molncirkel -> värdet skrivs mitt på stationen, ingen prick
  const enda = ["T", "Td", "spr", "vis", "wx", "bas", "p", "rr"].filter(k => F[k]);
  if (F.ram === false && !F.vind && enda.length === 1) { const k = enda[0];
    if (k === "wx") { if (s.wx) { if (F.wx !== "text") obvWxSym(g, x, y, px * 1.3, s.wx, obvSymFarg(s.wx, s.T, "#1d4ed8")); else txt(x, y + 3.5 * px, s.wx, "#1d4ed8", "middle"); } return; }
    const t = k === "T" || k === "Td" ? obvTal(s[k], 1) : k === "spr" ? (fin(s.T) && fin(s.Td) ? obvTal(s.T - s.Td, 1) : "") : k === "vis" ? obvKm(s.vis) : k === "p" ? (fin(s.p) ? String(Math.round(s.p * 10) % 1000).padStart(3, "0") : "")
      : k === "rr" ? (s.rr > 0 ? obvTal(s.rr, 1) : "") : obvVarde(s, "bas");
    const f = k === "T" ? (s.T < 0 ? "#2563eb" : "#dc2626") : k === "Td" ? "#15803d" : k === "vis" ? (s.vis < 1500 ? "#dc2626" : s.vis < 5000 ? "#c2410c" : "#111") : k === "bas" ? (s.bas < 400 ? "#dc2626" : s.bas < 1000 ? "#1d4ed8" : "#334155") : k === "rr" ? "#15803d" : "#334155";
    txt(x, y + 3.5 * px, t, f, "middle"); return; }
  const r = 4.2 * px;
  if (F.vind && fin(s.dd) && fin(s.ff)) { const gb = el("g", { transform: "translate(" + x + " " + y + ") scale(" + (px * 1.15) + ")" }); vindflagga(gb, 0, 0, s.dd, s.ff, "#111"); g.appendChild(gb);
    if (F.by && fin(s.fx) && (s.fx >= s.ff + 10 || s.fx >= 25)) txt(x, y - 24 * px, "G" + Math.round(s.fx), "#7c2d12", "middle", 700); }   // 30/11: by ≥ medel + 10 kt ELLER ≥ 25 kt
  if (F.ram === false) { g.appendChild(el("circle", { cx: x, cy: y, r: 1.8 * px, fill: "#334155" })); }
  else g.appendChild(el(s.typ === "m" ? "rect" : "circle", s.typ === "m" ? { x: x - r - 1.5 * px, y: y - r - 1.5 * px, width: 2 * r + 3 * px, height: 2 * r + 3 * px, fill: "#fff", stroke: "#111", "stroke-width": 0.9 * px }
    : { cx: x, cy: y, r: r + 0.8 * px, fill: "#fff", stroke: "#111", "stroke-width": 0.9 * px }));
  if (F.ram === false) {}
  else if (!F.N) g.appendChild(el("circle", { cx: x, cy: y, r: 1.4 * px, fill: "#111" }));
  else if (fin(s.N)) { const n = Math.min(8, s.N);
    if (s.N > 8) { g.appendChild(el("line", { x1: x - r * 0.7, y1: y - r * 0.7, x2: x + r * 0.7, y2: y + r * 0.7, stroke: "#111", "stroke-width": 1.1 * px })); g.appendChild(el("line", { x1: x - r * 0.7, y1: y + r * 0.7, x2: x + r * 0.7, y2: y - r * 0.7, stroke: "#111", "stroke-width": 1.1 * px })); }
    else if (n >= 8) g.appendChild(el("circle", { cx: x, cy: y, r, fill: "#111" }));
    else if (n > 0) { const a = n / 8 * 2 * Math.PI; g.appendChild(el("path", { d: "M" + x + " " + y + "L" + x + " " + (y - r) + "A" + r + " " + r + " 0 " + (a > Math.PI ? 1 : 0) + " 1 " + (x + r * Math.sin(a)) + " " + (y - r * Math.cos(a)) + "Z", fill: "#111" })); } }
  else g.appendChild(el("text", { x, y: y + 3 * px, "font-size": 7 * px, "text-anchor": "middle", fill: "#555" }, "?"));
  if (valdSt) g.appendChild(el("circle", { cx: x, cy: y, r: 13 * px, fill: "none", stroke: "#7c3aed", "stroke-width": 2 * px }));
  if (F.T) txt(x - 9 * px, y - 4 * px, obvTal(s.T, 1), s.T < 0 ? "#2563eb" : "#dc2626", "end");   // 30/11: blå under 0 °C
  if (F.Td) txt(x - 9 * px, y + 12 * px, obvTal(s.Td, 1), "#15803d", "end");
  const visT = F.vis ? obvKm(s.vis) : "", wxT = !F.wx || F.wx === "symbol" ? "" : s.wx;   // 30/11: sikt i km utan enhet; väder som text/symbol/båda
  const wxF = /FZ|TS|GR|\+/.test(s.wx) ? "#dc2626" : s.wx ? "#1d4ed8" : "#111", radT = txt(x, y + 22 * px, [visT, wxT].filter(Boolean).join(" "), wxF, "middle");
  // 30/11: vadersymbol framfor raden (sikt + vader)
  if (F.wx && s.wx && F.wx !== "text") { let b = 0; try { if (radT) b = radT.getComputedTextLength(); } catch (e) {} obvWxSym(g, x - b / 2 - (radT ? 8 : 0) * px, y + 18.5 * px, px * 1.3, s.wx, obvSymFarg(s.wx, s.T, wxF)); }
  const basT = s.vv ? "VV" + String(Math.round(s.vv / 100)).padStart(3, "0") : s.lag && s.lag.length ? s.lag[0][0] + String(Math.round(s.lag[0][1] / 100)).padStart(3, "0") : fin(s.bas) && s.bas !== Infinity ? String(Math.round(s.bas / 100)).padStart(3, "0") : "";
  if (F.bas) txt(x + 9 * px, y + 12 * px, basT, fin(s.bas) && s.bas < 400 ? "#dc2626" : fin(s.bas) && s.bas < 1000 ? "#1d4ed8" : "#334155");
  if (F.p && fin(s.p)) txt(x + 9 * px, y - 4 * px, String(Math.round(s.p * 10) % 1000).padStart(3, "0"), "#475569");
  if (F.rr && s.rr > 0) txt(x + 9 * px, y + 3.5 * px, obvTal(s.rr, 1) + "mm", "#15803d", "start");
  if (F.spr && fin(s.T) && fin(s.Td)) { const d = s.T - s.Td, ys = !F.p ? y - 4 * px : !F.rr ? y + 3.5 * px : y + 28 * px;
    txt(x + 9 * px, ys, "Δ" + obvTal(d, 1), d < 1 ? "#a21caf" : d < 3 ? "#c2410c" : "#475569"); }
}
function obvForkl() {
  const f = $("obvForkl"); if (!f) return; f.textContent = ""; const v = OBV.visa;
  const rad = (c, t) => { const sp = document.createElement("span"), i = document.createElement("i"); i.className = "pruta"; i.style.background = c; sp.append(i, t); f.append(sp); };
  if (v === "ff" || v === "fx") ["< 5", "5–10", "10–15", "15–20", "20–25", "25–32", "≥ 32 kt"].forEach((t, i) => rad(OBV_SKALA.ff[i][1], t));
  if (v === "vis") ["< 0,8 km", "< 1,5", "< 3", "< 5", "< 8", "≥ 8 km"].forEach((t, i) => rad(OBV_SKALA.vis[i][1], t));
  if (v === "bas") { if (typeof basForklaring === "function") basForklaring(f, obvRita); else ["< 200 ft", "< 500", "< 1000", "< 1500", "< 3000", "≥ 3000"].forEach((t, i) => rad(OBV_SKALA.bas[i][1], t)); rad("#e5e7eb", "inga moln"); }
  if (v === "spr") ["< 1 °C", "1–2", "2–3", "3–5", "5–10", "≥ 10"].forEach((t, i) => rad(OBV_SKALA.spr[i][1], t));
  if (v === "rr") ["0,05–0,5 mm", "0,5–1", "1–2", "2–5", "≥ 5"].forEach((t, i) => rad(OBV_SKALA.rr[i + 1][1], t));
  if (v === "wx") [["#16a34a", "regn/duggregn"], ["#2563eb", "snö"], ["#dc2626", "underkylt"], ["#a21caf", "åska/hagel"], ["#eab308", "dimma/dis"], ["#6b7280", "övrigt"]].forEach(x => rad(x[0], x[1]));
  if (v === "plot") f.append("Rund = synop (SMHI, FMI Finland, DMI Danmark, Estland, IMGW Polen, DWD Tyskland/Baltikum, LHMT Litauen), fyrkant = METAR. T röd (uppe vänster), Td grön, molnbas i hft (nere höger, blå under 1000 ft, röd under 400 ft), sikt i km + vädersymbol + väder under, tryck uppe höger (knappen Tryck; SMHI QFF, METAR QNH, tre sista siffrorna i tiondels hPa; tredje läget ritar isobarer var 2:a hPa ur observationerna). ] efter symbolen = senaste timmen (RE).");
}
let obvTimer = 0; const obvRitaSnart = () => { clearTimeout(obvTimer); obvTimer = setTimeout(obvRita, 60); };

// ---------------- hamtning ----------------
async function obvHamta(tid) {
  if (OBV.hamtar) return; OBV.hamtar = true; obvStatus("Hämtar observationer …");
  try { const r = await fetch(tid ? OBV_URL + "/arkiv?t=" + tid : OBV_URL); if (!r.ok) throw new Error("svar " + r.status);
    const d = await r.json(); if (!d.st) throw new Error("tomt svar"); OBV.data = d; OBV.tid = tid || "";
    const t = new Date(d.t);
    $("obvTid").textContent = (tid ? "Arkiv " : "Senaste ") + VECKODAG[t.getUTCDay()] + " " + t.getUTCDate() + "/" + (t.getUTCMonth() + 1) + " " + p2(t.getUTCHours()) + ":" + p2(t.getUTCMinutes()) + "Z";
    obvStatus(d.st.length + " SMHI-stationer, " + (d.metar || []).length + " METAR" + (tid ? "" : " · hämtat " + new Date(d.hamtad).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })) + ". SMHI:s timvärden kommer ca 40 min efter hel timme.");
    obvKartTid(); obvRita(); if (OBV.val) obvVisaStation(OBV.val, true); obvVvisHamta();
  } catch (e) { obvStatus("Kunde inte hämta observationer (" + e.message + ")."); }
  finally { OBV.hamtar = false; }
}
async function obvArkiv() { try { const r = await fetch(OBV_URL + "/arkivlista"); OBV.lista = r.ok ? (await r.json()).sort() : []; } catch (e) { OBV.lista = []; }
  $("obvBak").disabled = !OBV.lista.length; $("obvArkivInfo").textContent = OBV.lista.length ? OBV.lista.length + " timmar sparade senaste 48 h" : "Arkivet fylls på varje timme från och med i dag."; }
function obvTidSteg(d) {
  if (!OBV.lista.length) return; let i = OBV.tid ? OBV.lista.indexOf(OBV.tid) : OBV.lista.length; i = Math.max(0, i + d);
  if (i >= OBV.lista.length) obvHamta(""); else obvHamta(OBV.lista[i]);
}

// ---------------- station: info + tidsserie ----------------
function obvNarmast(e, maxPx) {
  if (!OBV.ritade) return null; const p = kartPunkt(e), px = vb.w / Math.max(1, $("karta").clientWidth); let b = null, bd = (maxPx || 16) * px;
  for (const o of OBV.ritade) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < bd) { bd = d; b = o.s; } } return b;
}
// 4/12: synopkällor utanför Sverige (mellanservern + GitHub-jobbet synop_ext.py)
const OBV_KALLNAMN = { SMHI: "SMHI", FMI: "FMI (Finland)", DMI: "DMI (Danmark)", EE: "Keskkonnaagentuur (Estland)", IMGW: "IMGW (Polen)", DWD: "DWD-synop (Tyskland/Baltikum)", LHMT: "LHMT (Litauen)" };
function obvText(s) {
  const r = [(s.typ === "m" ? "METAR " + s.id : OBV_KALLNAMN[s.kalla] || s.kalla || "SMHI") + " · " + s.n];
  if (s.raw) r.push(s.raw);
  else { const lagT = (s.lag || []).map(l => l[0] + String(Math.round(l[1] / 100)).padStart(3, "0")).join(" ");
    r.push("T " + obvTal(s.T, 1) + " / Td " + obvTal(s.Td, 1) + " °C · vind " + (fin(s.dd) ? Math.round(s.dd) + "°/" : "") + obvTal(s.ff) + (fin(s.fx) ? " by " + obvTal(s.fx) : "") + " kt");
    r.push("Sikt " + (fin(s.vis) ? Math.round(s.vis) + " m" : "–") + (s.wx ? " · " + s.wx + (fin(s.wxk) ? " (kod " + s.wxk + ")" : "") : "") + " · moln " + (fin(s.N) ? s.N + "/8" : "–") + (lagT ? " " + lagT : "") +
      (fin(s.bas) ? " · lägsta bas " + Math.round(s.bas) + " ft" : "") + (fin(s.bas15) ? " (min 15 min " + Math.round(s.bas15) + ")" : ""));
    r.push((fin(s.p) ? (s.typ === "m" ? "QNH " : "QFF ") + obvTal(s.p, 1) + " hPa · " : "") + "nederbörd 1 h " + (fin(s.rr) ? obvTal(s.rr, 1) + " mm" : "–") + (s.rr15 && s.rr15.length ? " (kvart: " + s.rr15.map(x => obvTal(x[1], 1)).join(" / ") + ")" : "") + (s.q && s.q.length ? " · okontrollerat: " + s.q.length + " värden" : "")); }
  return r.join("\n");
}
async function obvVisaStation(s, tyst) {
  OBV.val = { id: s.id, typ: s.typ }; const box = $("obvStation"); box.hidden = false; $("obvStNamn").textContent = (s.typ === "m" ? s.id + " " : "") + s.n; $("obvStText").textContent = obvText(s);
  if (!tyst) obvRita();
  if (s.kalla && s.kalla !== "SMHI") { $("obvSerieSvg").textContent = ""; $("obvSerieInfo").textContent = "Tidsserie finns bara för SMHI och METAR – " + s.kalla + " visas timme för timme."; return; }   // 4/12
  const nyck = s.typ + s.id; if (OBV.serie && OBV.serie.nyck === nyck && Date.now() - OBV.serie.t < 300e3) { obvRitaSerie(); return; }
  $("obvSerieSvg").textContent = ""; $("obvSerieInfo").textContent = "Hämtar senaste dygnet …";
  try { const r = await fetch(s.typ === "m" ? OBV_URL + "/metar?id=" + s.id : OBV_URL + "/st?id=" + s.id); const j = await r.json();
    let P; if (s.typ === "m") { const l = (Array.isArray(j) ? j : []).sort((a, b) => a.t - b.t);
      P = { T: l.map(m => [m.t, m.T]), Td: l.map(m => [m.t, m.Td]), ff: l.map(m => [m.t, m.ff]), fx: l.map(m => [m.t, m.fx]), dd: l.map(m => [m.t, m.dd]), vis: l.map(m => [m.t, m.vis]),
        bas: l.map(m => [m.t, m.vv ? m.vv : (m.cl || []).filter(c => /FEW|SCT|BKN|OVC/.test(c[0])).reduce((a, c) => Math.min(a, c[1]), Infinity)]), rr: [], wx: l.map(m => [m.t, m.wx]) }; }
    else { const S = j.serie || {}, m = (p, f) => (S[p] || []).filter(x => x[1] !== null).map(x => [x[0], f ? f(x[1]) : x[1]]);
      P = { T: m(1), Td: m(39), ff: m(4, v => v * OBV_KT), fx: m(21, v => v * OBV_KT), dd: m(3), vis: m(12), bas: m(36, v => v * OBV_FT), rr: m(7), p: m(9), wx: (S[13] || []).map(x => [x[0], obvWx(x[1])]) }; }
    OBV.serie = { nyck, t: Date.now(), P, s }; obvRitaSerie();
  } catch (e) { $("obvSerieInfo").textContent = "Kunde inte hämta tidsserien (" + e.message + ")."; }
}
function obvRitaSerie() {
  const S = $("obvSerieSvg"), P = OBV.serie.P; S.textContent = ""; const W = 420, H = 520; S.setAttribute("viewBox", "0 0 " + W + " " + H);
  const alla = [].concat(P.T, P.ff, P.vis).map(x => x[0]); if (!alla.length) { $("obvSerieInfo").textContent = "Ingen tidsserie för stationen."; return; }
  const t1 = Math.max(...alla), t0 = t1 - 24 * 3600e3, xL = 44, xR = W - 34, X = t => xL + (t - t0) / (t1 - t0) * (xR - xL), fg = ledFarg("--fg"), dim = ledFarg("--dim"), grid = ledFarg("--grid");
  const panel = (y0, h, rubrik, ymin, ymax, logg) => { const Y = v => { const a = logg ? Math.log(Math.max(v, ymin)) : v, lo = logg ? Math.log(ymin) : ymin, hi = logg ? Math.log(ymax) : ymax; return y0 + h - (Math.min(hi, Math.max(lo, a)) - lo) / (hi - lo) * h; };
    S.appendChild(el("rect", { x: xL, y: y0, width: xR - xL, height: h, fill: "none", stroke: grid }));
    S.appendChild(el("text", { x: xL, y: y0 - 4, "font-size": 10.5, "font-weight": 700, fill: fg }, rubrik));
    for (let t = Math.ceil(t0 / 3 / 3600e3) * 3 * 3600e3; t <= t1; t += 3 * 3600e3) { S.appendChild(el("line", { x1: X(t), x2: X(t), y1: y0, y2: y0 + h, stroke: grid, "stroke-width": 0.5 })); }
    return Y; };
  const linje = (ser, X_, Y, farg, w, streck) => { let d = ""; for (const [t, v] of ser) { if (!fin(v) || t < t0) { continue; } d += (d ? "L" : "M") + X_(t).toFixed(1) + " " + Y(v).toFixed(1); } if (d) S.appendChild(el("path", { d, fill: "none", stroke: farg, "stroke-width": w, "stroke-dasharray": streck || "none" })); };
  const prickar = (ser, Y, farg, r) => { for (const [t, v] of ser) if (fin(v) && t >= t0) S.appendChild(el("circle", { cx: X(t), cy: Y(v), r, fill: farg })); };
  const ax = (Y, vals, y0, enhet) => { for (const v of vals) S.appendChild(el("text", { x: xL - 4, y: Y(v) + 3, "font-size": 9, "text-anchor": "end", fill: dim }, String(v).replace("-", "−"))); S.appendChild(el("text", { x: xR + 3, y: y0 + 10, "font-size": 9, fill: dim }, enhet)); };
  // 1) T och Td
  const tv = [...P.T, ...P.Td].map(x => x[1]).filter(isFinite); let lo = Math.floor(Math.min(...tv, 0) - 1), hi = Math.ceil(Math.max(...tv, 0) + 1); if (hi - lo < 6) hi = lo + 6;
  let Y = panel(22, 105, "Temperatur (röd) och daggpunkt (grön)", lo, hi); if (lo < 0 && hi > 0) S.appendChild(el("line", { x1: xL, x2: xR, y1: Y(0), y2: Y(0), stroke: "#2563eb", "stroke-width": 0.8 }));
  linje(P.T, X, Y, "#dc2626", 2); linje(P.Td, X, Y, "#16a34a", 1.8, "5 3"); ax(Y, [lo, Math.round((lo + hi) / 2), hi], 22, "°C");
  // 2) vind och by
  const fv = [...P.ff, ...P.fx].map(x => x[1]).filter(isFinite), fmax = Math.max(10, Math.ceil((Math.max(...fv, 0) + 3) / 5) * 5);
  Y = panel(152, 95, "Medelvind (linje) och by (prickar), kt – pilar = riktning", 0, fmax); linje(P.ff, X, Y, "#111", 1.8); prickar(P.fx, Y, "#c2410c", 2.4); ax(Y, [0, fmax / 2, fmax], 152, "kt");
  for (const [t, d] of P.dd) if (fin(d) && t >= t0) { const a = d * Math.PI / 180, x = X(t), y = 152 + 88, l = 6; S.appendChild(el("line", { x1: x + Math.sin(a) * l, y1: y - Math.cos(a) * l, x2: x - Math.sin(a) * l, y2: y + Math.cos(a) * l, stroke: "#475569", "stroke-width": 1.2, "marker-end": "" })); S.appendChild(el("circle", { cx: x - Math.sin(a) * l, cy: y + Math.cos(a) * l, r: 1.5, fill: "#475569" })); }
  // 3) sikt och molnbas (log)
  Y = panel(272, 120, "Sikt (blå, m) och lägsta molnbas (orange, ft) – log", 50, 30000, true);
  for (const v of [200, 500, 1000, 3000, 10000]) { S.appendChild(el("line", { x1: xL, x2: xR, y1: Y(v), y2: Y(v), stroke: grid, "stroke-width": 0.4 })); S.appendChild(el("text", { x: xL - 4, y: Y(v) + 3, "font-size": 9, "text-anchor": "end", fill: dim }, v >= 1000 ? v / 1000 + "k" : String(v))); }
  linje(P.vis, X, Y, "#2563eb", 1.8); prickar(P.bas.filter(x => fin(x[1])), Y, "#ea580c", 2.6);
  // 4) nederbord + vader
  const rv = P.rr.map(x => x[1]).filter(isFinite), rmax = Math.max(1, Math.ceil(Math.max(...rv, 0)));
  Y = panel(417, 70, "Nederbörd per timme (mm) och väder", 0, rmax); const bw = (xR - xL) / 24 * 0.7;
  for (const [t, v] of P.rr) if (v > 0 && t >= t0) S.appendChild(el("rect", { x: X(t) - bw, y: Y(v), width: bw, height: Y(0) - Y(v), fill: "#16a34a" }));
  let senX = -99; for (const [t, w] of P.wx) { if (!w || t < t0) continue; const x = X(t); if (x - senX < 22) continue; senX = x; const wf = /FZ|TS/.test(w) ? "#dc2626" : "#1d4ed8", tT = (P.T.find(q => q[0] === t) || [])[1]; S.appendChild(el("text", { x, y: 417 + 66, "font-size": 8.5, "text-anchor": "middle", fill: wf, "font-weight": 700 }, w)); obvWxSym(S, x, 417 + 52, 1.1, w, obvSymFarg(w, tT, wf)); }
  ax(Y, [0, rmax], 417, "mm");
  for (let t = Math.ceil(t0 / 3 / 3600e3) * 3 * 3600e3; t <= t1; t += 3 * 3600e3) S.appendChild(el("text", { x: X(t), y: H - 16, "font-size": 9.5, "text-anchor": "middle", fill: dim }, p2(new Date(t).getUTCHours()) + "Z"));
  $("obvSerieInfo").textContent = "Senaste dygnet" + (OBV.serie.s.typ === "m" ? " (METAR, var 30:e min)" : " (SMHI timvärden)") + ". Hovra i diagrammet för värden.";
  // 30/11: hovring - lodrät linje och ruta med alla värden närmast tiden
  const tider = [...new Set([].concat(...Object.values(P).map(a => a.map(x => x[0]))))].filter(t => t >= t0).sort((a, b) => a - b);
  const lod = el("line", { x1: 0, x2: 0, y1: 18, y2: 490, stroke: "#7c3aed", "stroke-width": 1, visibility: "hidden" }); S.appendChild(lod);
  const yta = el("rect", { x: xL, y: 10, width: xR - xL, height: 485, fill: "transparent", style: "cursor:crosshair" }); S.appendChild(yta);
  const vid = (ser, t) => { const q = (ser || []).find(x => x[0] === t); return q ? q[1] : undefined; };
  yta.addEventListener("mousemove", e => { if (!tider.length) return; const r = S.getBoundingClientRect(), xs = (e.clientX - r.left) / r.width * W;
    const t = tider.reduce((b, u) => Math.abs(X(u) - xs) < Math.abs(X(b) - xs) ? u : b); lod.setAttribute("x1", X(t)); lod.setAttribute("x2", X(t)); lod.setAttribute("visibility", "visible");
    const d = new Date(t), T = vid(P.T, t), Td = vid(P.Td, t), ff = vid(P.ff, t), fx = vid(P.fx, t), dd = vid(P.dd, t), vi = vid(P.vis, t), ba = vid(P.bas, t), rr = vid(P.rr, t), pp = vid(P.p, t), w = vid(P.wx, t);
    const rad = [VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + "Z"];
    if (fin(T) || fin(Td)) rad.push("T " + obvTal(T, 1) + " / Td " + obvTal(Td, 1) + " °C");
    if (fin(ff) || fin(fx)) rad.push("Vind " + (fin(dd) ? Math.round(dd) + "° " : "") + obvTal(ff) + (fin(fx) ? " by " + obvTal(fx) : "") + " kt");
    if (fin(vi)) rad.push("Sikt " + obvKm(vi) + " km"); if (fin(ba)) rad.push("Molnbas " + Math.round(ba) + " ft"); else if (ba === Infinity) rad.push("Inga moln");
    if (fin(rr)) rad.push("Nederbörd " + obvTal(rr, 1) + " mm"); if (fin(pp)) rad.push("Tryck " + obvTal(pp, 1) + " hPa"); if (w) rad.push("Väder " + w);
    visaKTips(rad.join("\n"), e.clientX + 14, e.clientY + 14); });
  yta.addEventListener("mouseleave", () => { lod.setAttribute("visibility", "hidden"); $("kTips").hidden = true; });
}

// 30/11 (Jakob): tiden i kartan + om automatisk uppdatering ar pa. Auto galler bara "Senaste" (inte arkivtimmar).
function obvKartTid() {
  const e = $("kartTidObv"), b = $("obvAuto"); if (b) { b.setAttribute("aria-pressed", String(OBV.autoPa)); b.textContent = "Auto: " + (OBV.autoPa ? "på" : "av"); }
  if (!e) return; e.textContent = ""; if (!OBV.data) return;
  const t = new Date(OBV.data.t); e.append("Obs " + VECKODAG[t.getUTCDay()] + " " + t.getUTCDate() + "/" + (t.getUTCMonth() + 1) + " " + p2(t.getUTCHours()) + ":" + p2(t.getUTCMinutes()) + "Z");
  const sm = document.createElement("small");
  sm.textContent = (OBV.tid ? "Arkiv · auto av (gäller bara Senaste)" : "Senaste · auto " + (OBV.autoPa ? "PÅ (var 10:e min)" : "AV")) + " · METAR = senaste per flygplats";
  sm.style.color = OBV.tid || !OBV.autoPa ? "#b45309" : "#15803d"; e.appendChild(sm);
}
function obvAutoStart() { clearInterval(OBV.auto); OBV.auto = 0;
  if (OBV.autoPa && lage === "obsv") OBV.auto = setInterval(() => { if (lage === "obsv" && !OBV.tid && OBV.autoPa) obvHamta(""); }, 600e3); }
// ---------------- statistik i panelen (30/11, Jakob "Kör") ----------------
// Lägsta/högsta/medel/median per källa (SMHI, METAR, VViS) för en parameter, för det som syns i bilden eller en landsdel,
// plus fördelning som staplar (stapelns färg = kartans skala, kontur = källa). VViS hämtas från mellanservern (/vvis,
// senaste mätningen, äldre än 90 min tas inte med) och finns bara för "Senaste" - inte för arkivtimmar.
const OBV_STAT = { T: ["Temperatur", "°C", 1], Td: ["Daggpunkt", "°C", 1], spr: ["T − Td", "°C", 1], ff: ["Medelvind", "kt", 0], fx: ["Byvind", "kt", 0],
  vis: ["Sikt", "km", 1], bas: ["Lägsta molnbas", "ft", 0], p: ["Tryck (QFF/QNH)", "hPa", 1], rr: ["Nederbörd 1 h", "mm", 1], N: ["Molnmängd", "/8", 0] };
const OBV_OMR = [["bild", "Bilden"], ["se", "Sverige"], ["gl", "Götaland"], ["sv", "Svealand"], ["no", "Norrland"]];
const OBV_KALLA = { s: ["SMHI", "#111827"], m: ["METAR", "#7c3aed"], v: ["VViS", "#ea580c"] };
function obvVal(s, p) {
  if (p === "spr") return fin(s.T) && fin(s.Td) ? s.T - s.Td : NaN;
  if (p === "vis") return fin(s.vis) ? s.vis / 1000 : NaN;
  if (p === "bas") return fin(s.bas) ? s.bas : NaN;   // Infinity (inga moln) räknas inte
  if (p === "rr") return fin(s.rr) ? s.rr : NaN;
  return fin(s[p]) ? s[p] : NaN; }
async function obvVvisHamta() {
  if (!OBV.vvis || Date.now() - OBV.vvT < 5 * 60e3) return;
  OBV.vvT = Date.now();
  try { const r = await fetch(typeof VVIS_URL !== "undefined" ? VVIS_URL : "https://modelltittaren.metvyer.workers.dev/vvis"); const js = r.ok ? await r.json() : null;
    if (Array.isArray(js)) OBV.vvLista = js; } catch (e) {}
  obvStatRita();
}
function obvVvisStationer() {
  if (!OBV.vvis || OBV.tid) return [];
  return OBV.vvLista.filter(v => fin(v.lat) && fin(v.lon) && (!v.t || Date.now() - new Date(v.t) < 90 * 60e3)).map(v => ({ typ: "v", id: "vv" + v.id, n: v.n || "", lat: v.lat, lon: v.lon,
    T: fin(v.tl) ? v.tl : NaN, Td: fin(v.td) ? v.td : NaN, ff: fin(v.v) ? v.v * OBV_KT : NaN, fx: fin(v.vb) ? v.vb * OBV_KT : NaN, vis: fin(v.s) ? v.s : NaN, bas: NaN, p: NaN, rr: NaN, N: NaN }));
}
// 30/11: hovring över lägsta/högsta i tabellen -> blinkande ring runt stationen i kartan (även VViS)
function obvMarkera(st) {
  const g = $("kObv"); if (!g) return; const gl = document.getElementById("obvMark"); if (gl) gl.remove(); if (!st) return;
  const f = rutaF(st.lat, st.lon), x = f.fx, y = KY - 1 - f.fy, px = vb.w / Math.max(1, $("karta").clientWidth);
  const m = el("g", { id: "obvMark" }); m.appendChild(el("circle", { cx: x, cy: y, r: 16 * px, fill: "none", stroke: "#f59e0b", "stroke-width": 4 * px }));
  m.appendChild(el("circle", { cx: x, cy: y, r: 16 * px, fill: "none", stroke: "#7c3aed", "stroke-width": 1.6 * px }));
  const a = el("animate", { attributeName: "r", values: (12 * px) + ";" + (22 * px) + ";" + (12 * px), dur: "1.2s", repeatCount: "indefinite" }); m.lastChild.appendChild(a);
  g.appendChild(m); }
const obvIBild = s => { const f = rutaF(s.lat, s.lon), x = f.fx, y = KY - 1 - f.fy; return x >= vb.x && x <= vb.x + vb.w && y >= vb.y && y <= vb.y + vb.h; };
function obvStatRita() {
  const box = $("obvStatTab"), sv = $("obvHist"); if (!box || !sv || lage !== "obsv") return;
  box.textContent = ""; sv.textContent = ""; const p = OBV.stat, [pn, enh, dec] = OBV_STAT[p] || OBV_STAT.T;
  if (!OBV.data) return;
  const alla = obvStationer(OBV.data).concat(obvVvisStationer()).filter(s => obvIOmr(s) && (OBV.omr !== "bild" || obvIBild(s)));
  const grupper = ["s", "m", "v"].map(k => [k, alla.filter(s => s.typ === k).map(s => [obvVal(s, p), s]).filter(x => fin(x[0])).sort((a, b) => a[0] - b[0])]).filter(g => g[1].length);
  const f = x => obvTal(x, dec), omrT = (OBV_OMR.find(o => o[0] === OBV.omr) || [0, ""])[1];
  if (!grupper.length) { box.textContent = "Inga värden för " + pn.toLowerCase() + " i " + omrT.toLowerCase() + "." + (OBV.vvis && OBV.tid ? " (VViS finns bara för Senaste.)" : ""); return; }
  const tab = document.createElement("table"); tab.className = "obvstat";
  tab.innerHTML = "<tr><th></th><th>antal</th><th>lägsta</th><th>median</th><th>medel</th><th>högsta</th></tr>";
  for (const [k, L] of grupper) {
    const v = L.map(x => x[0]), n = v.length, med = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2, mdl = v.reduce((a, b) => a + b, 0) / n;
    const tr = document.createElement("tr"), td = (t, ti) => { const c = document.createElement("td"); c.textContent = t; if (ti) c.title = ti; tr.appendChild(c); return c; };
    const th = document.createElement("th"); th.textContent = OBV_KALLA[k][0]; th.style.color = OBV_KALLA[k][1]; tr.appendChild(th);
    td(String(n)); const lo = L[0][1], hi = L[n - 1][1];
    const namn = s => (s.typ === "m" ? s.id : s.n) || "";
    const cMin = td(f(v[0]) + " " + namn(lo)), cMed = td(f(med)), cMdl = td(f(mdl)), cMax = td(f(v[n - 1]) + " " + namn(hi));
    for (const [c, st] of [[cMin, lo], [cMax, hi]]) { c.addEventListener("mouseenter", () => obvMarkera(st)); c.addEventListener("mouseleave", () => obvMarkera(null));
      if (st.typ !== "v") { c.className = "lank"; c.title = "Hovra = markera i kartan, klick = visa stationen"; c.addEventListener("click", () => obvVisaStation(st)); } else c.title = "Hovra = markera i kartan"; }
    tab.appendChild(tr); }
  const cap = document.createElement("caption"); cap.textContent = pn + " (" + enh + ") · " + omrT + (OBV.omr === "bild" ? " (det som syns i kartan)" : " (ungefärliga gränser)"); tab.prepend(cap);
  box.appendChild(tab);
  // --- fördelning ---
  const v = grupper.flatMap(g => g[1].map(x => x[0])), lo = v[0] !== undefined ? Math.min(...v) : 0, hi = Math.max(...v);
  let kanter;
  if (p === "vis") kanter = [0, 0.8, 1.5, 3, 5, 8, 10, Infinity];
  else if (p === "bas" && typeof basSkala === "function") kanter = [0, ...basSkala().gr];
  else { const span = Math.max(hi - lo, 1e-6); let st = [0.5, 1, 2, 5, 10, 20, 50].find(q => span / q <= 14) || 100; if (p === "N") st = 1;
    const a = Math.floor(lo / st) * st; kanter = []; for (let x = a; x <= hi + st * 0.001; x += st) kanter.push(+x.toFixed(6)); kanter.push(kanter[kanter.length - 1] + st); }
  const nb = kanter.length - 1, kalla = grupper.map(g => g[0]), rakna = {};
  for (const [k, L] of grupper) { const c = new Array(nb).fill(0); for (const [x] of L) { let i = kanter.findIndex((e, j) => j < nb && x >= e && x < kanter[j + 1]); if (i < 0) i = x < kanter[0] ? 0 : nb - 1; c[i]++; } rakna[k] = c; }
  // tomma kanter i ändarna (fasta skalor) tas bort
  let i0 = 0, i1 = nb - 1; const tot = i => kalla.reduce((a, k) => a + rakna[k][i], 0); while (i0 < i1 && !tot(i0)) i0++; while (i1 > i0 && !tot(i1)) i1--;
  const W = 360, H = 150, xL = 30, xR = W - 6, yT = 8, yB = H - 34, bw = (xR - xL) / (i1 - i0 + 1);
  // andel (%) av varje källas stationer - annars drunknar SMHI/METAR bland 700+ VViS
  const antal = {}; for (const k of kalla) antal[k] = rakna[k].reduce((a, b) => a + b, 0);
  const pct = OBV.histPct !== false, pr = (k, i) => pct ? 100 * rakna[k][i] / Math.max(1, antal[k]) : rakna[k][i], ymax = Math.max(pct ? 5 : 1, ...kalla.flatMap(k => rakna[k].slice(i0, i1 + 1).map((_, j) => pr(k, i0 + j))));
  sv.setAttribute("viewBox", "0 0 " + W + " " + H); const fg = ledFarg("--fg"), dim = ledFarg("--dim"), grid = ledFarg("--grid");
  const Y = c => yB - c / ymax * (yB - yT);
  for (const c of [0, Math.round(ymax / 2), Math.round(ymax)]) { sv.appendChild(el("line", { x1: xL, x2: xR, y1: Y(c), y2: Y(c), stroke: grid, "stroke-width": 0.5 })); sv.appendChild(el("text", { x: xL - 4, y: Y(c) + 3, "font-size": 9, "text-anchor": "end", fill: dim }, c + (pct ? " %" : ""))); }
  const fake = c => p === "spr" ? { T: c, Td: 0 } : p === "vis" ? { vis: c * 1000 } : { [p]: c };
  for (let i = i0; i <= i1; i++) {
    const a = kanter[i], b = kanter[i + 1], mitt = isFinite(b) ? (a + b) / 2 : a + 1, farg = obvFarg(fake(mitt), p) || "#cbd5e1", x0 = xL + (i - i0) * bw, sb = (bw - 2) / kalla.length;
    kalla.forEach((k, j) => { const c = rakna[k][i]; if (!c) return; const q = pr(k, i); const r = el("rect", { x: x0 + 1 + j * sb, y: Y(q), width: Math.max(1, sb - 0.6), height: yB - Y(q), fill: farg, stroke: OBV_KALLA[k][1], "stroke-width": 1.2 });
      const t = document.createElementNS("http://www.w3.org/2000/svg", "title"); t.textContent = OBV_KALLA[k][0] + ": " + c + " st (" + Math.round(q) + " %), " + f(a) + (isFinite(b) ? "–" + f(b) : "+") + " " + enh; r.appendChild(t); sv.appendChild(r); });
    const steg = Math.ceil((i1 - i0 + 1) / 9); if ((i - i0) % steg === 0) sv.appendChild(el("text", { x: x0, y: yB + 11, "font-size": 9, "text-anchor": "middle", fill: dim }, p === "bas" ? String(a / 100) : Number.isInteger(a) ? obvTal(a) : f(a))); }
  sv.appendChild(el("line", { x1: xL, x2: xR, y1: yB, y2: yB, stroke: fg, "stroke-width": 0.8 }));
  sv.appendChild(el("text", { x: (xL + xR) / 2, y: yB + 24, "font-size": 9.5, "text-anchor": "middle", fill: dim }, pn + " (" + (p === "bas" ? "hft" : enh) + ")" + (pct ? " · andel av källans stationer" : " · antal stationer") + " · kontur: " + kalla.map(k => OBV_KALLA[k][0]).join(", ")));
}
// ---------------- flik, karta, klick ----------------
function obvLage(nytt) {
  const pa = nytt === "obsv"; $("vyObsv").hidden = !pa; $("flikObsv").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("obsv", pa);
  if (!pa) { const g = $("kObv"); if (g) g.textContent = ""; clearInterval(OBV.auto); OBV.auto = 0; return; }
  $("underrubrik").textContent = "Observationer · SMHI (timvärden) och METAR";
  if (!OBV.data || (!OBV.tid && Date.now() - (OBV.data.hamtad || 0) > 600e3)) obvHamta(""); else obvRita();
  obvArkiv();
  obvAutoStart(); obvKartTid();
}
function obvKartKlick(e) { const s = obvNarmast(e, 18); if (s) obvVisaStation(s); return !!s; }
// 1/12: verklig höjd mot modellens markhöjd (terrang.js) - förklarar ofta varför modellens T/molnbas avviker
const obvHojd = s => typeof terrJamfor === "function" && isFinite(s.lat) ? terrJamfor(s.lat, s.lon, isFinite(s.h) ? s.h : NaN) : "";
function obvTips(e) { const s = obvNarmast(e, 14); if (!s) { $("kTips").hidden = true; return true; } const hr = obvHojd(s); const pm = typeof pfAvvText === "function" ? pfAvvText(s) : ""; visaKTips(obvText(s) + (hr ? "\n" + hr : "") + (pm ? "\n" + pm : "") + "\nKlicka = senaste dygnet", e.clientX + 14, e.clientY + 14); return true; }
(function obvInit() {
  if (!$("flikObsv")) return;
  const vs = $("obvVisa"); for (const [k, t] of OBV_VISA) vs.add(new Option(t, k)); vs.value = OBV.visa; if (vs.selectedIndex < 0) vs.value = "plot";
  vs.addEventListener("change", () => { OBV.visa = vs.value; obvSpara(); obvRita(); });
  for (const [id, k] of [["obvSmhi", "smhi"], ["obvMetar", "metar"]]) { const b = $(id); b.setAttribute("aria-pressed", String(OBV[k]));
    b.addEventListener("click", () => { OBV[k] = !OBV[k]; b.setAttribute("aria-pressed", String(OBV[k])); obvSpara(); obvRita(); }); }
  // 30/11: väder som symbol/text/båda, tryck av/på, statistik (parameter, område, VViS)
  const WXV = { bada: "Väder: symbol + text", symbol: "Väder: symbol", text: "Väder: text" }, wb = $("obvWxVis"), tb = $("obvTryck");
  const knappar = () => { wb.textContent = WXV[OBV.wxVis]; tb.setAttribute("aria-pressed", String(OBV.tryck > 0)); tb.textContent = ["Tryck: av", "Tryck: siffror", "Tryck: + isobarer"][OBV.tryck]; $("obvVvis").setAttribute("aria-pressed", String(OBV.vvis)); $("obvPct").textContent = OBV.histPct ? "Fördelning: %" : "Fördelning: antal";
    for (const b of $("obvOmr").children) b.setAttribute("aria-pressed", String(b.dataset.o === OBV.omr)); };
  wb.addEventListener("click", () => { OBV.wxVis = { bada: "symbol", symbol: "text", text: "bada" }[OBV.wxVis]; obvSpara(); knappar(); obvRita(); });
  tb.addEventListener("click", () => { OBV.tryck = (OBV.tryck + 1) % 3; obvSpara(); knappar(); obvRita(); });
  const sp = $("obvStatPar"); for (const [k, x] of Object.entries(OBV_STAT)) sp.add(new Option(x[0], k)); sp.value = OBV.stat; if (sp.selectedIndex < 0) sp.value = OBV.stat = "T";
  sp.addEventListener("change", () => { OBV.stat = sp.value; obvSpara(); obvStatRita(); });
  for (const [k, t] of OBV_OMR) { const b = document.createElement("button"); b.className = "sek liten"; b.dataset.o = k; b.textContent = t;
    b.addEventListener("click", () => { OBV.omr = k; obvSpara(); knappar(); obvRita(); }); $("obvOmr").appendChild(b); }
  $("obvVvis").addEventListener("click", () => { OBV.vvis = !OBV.vvis; obvSpara(); knappar(); OBV.vvT = 0; obvVvisHamta(); obvStatRita(); });
  $("obvPct").addEventListener("click", () => { OBV.histPct = !OBV.histPct; obvSpara(); knappar(); obvStatRita(); });
  knappar();
  $("obvAuto").addEventListener("click", () => { OBV.autoPa = !OBV.autoPa; obvSpara(); obvAutoStart(); obvKartTid();
    if (OBV.autoPa && !OBV.tid && OBV.data && Date.now() - (OBV.data.hamtad || 0) > 600e3) obvHamta(""); });
  $("obvBak").addEventListener("click", () => obvTidSteg(-1)); $("obvFram").addEventListener("click", () => obvTidSteg(1)); $("obvNu").addEventListener("click", () => obvHamta(""));
  $("obvStang").addEventListener("click", () => { OBV.val = null; $("obvStation").hidden = true; obvRita(); });
  $("flikObsv").addEventListener("click", () => bytLage("obsv"));
  new MutationObserver(() => { if (lage === "obsv") obvRitaSnart(); }).observe($("karta"), { attributes: true, attributeFilter: ["viewBox"] });
  window.addEventListener("resize", () => { if (lage === "obsv") obvRitaSnart(); });
  if (typeof lage !== "undefined" && lage === "obsv") obvLage("obsv");
})();
