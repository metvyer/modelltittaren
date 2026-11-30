// ===================================================================
//  OBSERVATIONER (NYTT 30/11, Jakob "Kör (synop)") - fliken Observationer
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
  return { visa: o.visa || "plot", smhi: o.smhi !== false, metar: o.metar !== false, autoPa: o.autoPa !== false, data: null, tid: "", lista: [], val: null, serie: null, hamtar: false }; })();
const obvSpara = () => lagra("mt:obv", JSON.stringify({ visa: OBV.visa, smhi: OBV.smhi, metar: OBV.metar, autoPa: OBV.autoPa }));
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
function obvStationer(d) {
  const ut = [];
  if (OBV.smhi) for (const s of d.st || []) { const v = s.v, lag = [];
    for (const [b, n] of [[28, 29], [30, 31], [32, 33]]) if (fin(v[b]) && fin(v[n]) && v[n] > 0) lag.push([OBV_OKTA[Math.min(9, v[n])], v[b] * OBV_FT]);
    ut.push({ typ: "s", id: s.id, n: s.n, lat: s.lat, lon: s.lon, h: s.h, T: v[1], Td: v[39], dd: v[3], ff: fin(v[4]) ? v[4] * OBV_KT : NaN, fx: fin(v[21]) ? v[21] * OBV_KT : NaN,
      vis: v[12], wx: obvWx(v[13]), wxk: v[13], N: fin(v[16]) ? Math.round(v[16] / 12.5) : NaN, bas: fin(v[36]) ? v[36] * OBV_FT : NaN, bas15: fin(v[37]) ? v[37] * OBV_FT : NaN, lag,
      p: v[9], rr: v[7], rr15: v[14] || [], q: s.q || [] }); }
  if (OBV.metar) for (const m of d.metar || []) { if (!fin(m.lat)) continue; const lag = (m.cl || []).filter(c => c[0] && c[0] !== "CLR" && c[0] !== "SKC" && c[0] !== "NSC" && c[0] !== "NCD" && fin(c[1]));
    const okt = { FEW: 2, SCT: 4, BKN: 6, OVC: 8 }, N = m.vv ? 9 : lag.reduce((a, c) => Math.max(a, okt[c[0]] || 0), 0);
    ut.push({ typ: "m", id: m.id, n: m.n, lat: m.lat, lon: m.lon, T: m.T, Td: m.Td, dd: m.dd, ff: m.ff, fx: m.fx || NaN, vis: m.vis, wx: m.wx, N: (m.cl || []).length || m.vv ? N : NaN,
      bas: m.vv ? m.vv : lag.length ? Math.min(...lag.map(c => c[1])) : (m.cl || []).length ? Infinity : NaN, lag: lag.map(c => [c[0], c[1]]), vv: m.vv, p: NaN, rr: NaN, raw: m.raw, t: m.t }); }
  return ut;
}

// ---------------- farger ----------------
const obvSteg = (v, S) => { if (!fin(v)) return null; for (const [g, c] of S) if (v < g) return c; return S[S.length - 1][1]; };
const OBV_SKALA = {
  ff: [[5, "#d1d5db"], [10, "#bbf7d0"], [15, "#4ade80"], [20, "#facc15"], [25, "#fb923c"], [34, "#ef4444"], [1e9, "#a21caf"]],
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
  if (v === "vis") return fin(s.vis) ? (s.vis >= 9999 ? "10+" : s.vis >= 5000 ? obvTal(s.vis / 1000) : obvTal(s.vis)) : "";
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
function obvRita() {
  const g = $("kObv"); if (!g) return; g.textContent = ""; if (lage !== "obsv" || !OBV.data) return;
  const svg = $("karta"), px = vb.w / Math.max(1, svg.clientWidth), st = obvStationer(OBV.data), v = OBV.visa, plot = v === "plot";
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
      txt(x + 7 * px, y + 3.5 * px, obvVarde(s, v), "#111", "start", 600); continue; }
    // stationsplott: molncirkel i mitten, hulling, T (uppe vanster), Td (nere vanster), vader (mitten vanster), sikt (under),
    // molnbas + mangd (nere hoger), tryck (uppe hoger), nederbord (under hoger). METAR = fyrkant runt cirkeln.
    const r = 4.2 * px;
    if (fin(s.dd) && fin(s.ff)) { const gb = el("g", { transform: "translate(" + x + " " + y + ") scale(" + (px * 1.15) + ")" }); vindflagga(gb, 0, 0, s.dd, s.ff, "#111"); g.appendChild(gb);
      if (s.fx > s.ff + 9) txt(x, y - 24 * px, "G" + Math.round(s.fx), "#7c2d12", "middle", 700); }
    g.appendChild(el(s.typ === "m" ? "rect" : "circle", s.typ === "m" ? { x: x - r - 1.5 * px, y: y - r - 1.5 * px, width: 2 * r + 3 * px, height: 2 * r + 3 * px, fill: "#fff", stroke: "#111", "stroke-width": 0.9 * px }
      : { cx: x, cy: y, r: r + 0.8 * px, fill: "#fff", stroke: "#111", "stroke-width": 0.9 * px }));
    if (fin(s.N)) { const n = Math.min(8, s.N);
      if (s.N > 8) { g.appendChild(el("line", { x1: x - r * 0.7, y1: y - r * 0.7, x2: x + r * 0.7, y2: y + r * 0.7, stroke: "#111", "stroke-width": 1.1 * px })); g.appendChild(el("line", { x1: x - r * 0.7, y1: y + r * 0.7, x2: x + r * 0.7, y2: y - r * 0.7, stroke: "#111", "stroke-width": 1.1 * px })); }
      else if (n >= 8) g.appendChild(el("circle", { cx: x, cy: y, r, fill: "#111" }));
      else if (n > 0) { const a = n / 8 * 2 * Math.PI; g.appendChild(el("path", { d: "M" + x + " " + y + "L" + x + " " + (y - r) + "A" + r + " " + r + " 0 " + (a > Math.PI ? 1 : 0) + " 1 " + (x + r * Math.sin(a)) + " " + (y - r * Math.cos(a)) + "Z", fill: "#111" })); } }
    else g.appendChild(el("text", { x, y: y + 3 * px, "font-size": 7 * px, "text-anchor": "middle", fill: "#555" }, "?"));
    if (valdSt) g.appendChild(el("circle", { cx: x, cy: y, r: 13 * px, fill: "none", stroke: "#7c3aed", "stroke-width": 2 * px }));
    txt(x - 9 * px, y - 4 * px, obvTal(s.T, 1), s.T < 0 ? "#2563eb" : "#dc2626", "end");   // 30/11: blå under 0 °C
    txt(x - 9 * px, y + 12 * px, obvTal(s.Td, 1), "#15803d", "end");
    const visT = fin(s.vis) ? (s.vis >= 9999 ? "" : s.vis >= 5000 ? Math.round(s.vis / 1000) + "km" : String(Math.round(s.vis / 100) * 100)) : "";
    const wxF = /FZ|TS|GR|\+/.test(s.wx) ? "#dc2626" : s.wx ? "#1d4ed8" : "#111", radT = txt(x, y + 22 * px, [visT, s.wx].filter(Boolean).join(" "), wxF, "middle");
    // 30/11: vadersymbol framfor raden (sikt + vader)
    if (s.wx && radT) { let b = 0; try { b = radT.getComputedTextLength(); } catch (e) {} obvWxSym(g, x - b / 2 - 8 * px, y + 18.5 * px, px * 1.3, s.wx, obvSymFarg(s.wx, s.T, wxF)); }
    const basT = s.vv ? "VV" + String(Math.round(s.vv / 100)).padStart(3, "0") : s.lag && s.lag.length ? s.lag[0][0] + String(Math.round(s.lag[0][1] / 100)).padStart(3, "0") : fin(s.bas) && s.bas !== Infinity ? String(Math.round(s.bas / 100)).padStart(3, "0") : "";
    txt(x + 9 * px, y + 12 * px, basT, fin(s.bas) && s.bas < 400 ? "#dc2626" : fin(s.bas) && s.bas < 1000 ? "#1d4ed8" : "#334155");
    if (fin(s.p)) txt(x + 9 * px, y - 4 * px, String(Math.round(s.p * 10) % 1000).padStart(3, "0"), "#475569");
    if (s.rr > 0) txt(x + 9 * px, y + 3.5 * px, obvTal(s.rr, 1) + "mm", "#15803d", "start");
  }
  obvForkl();
}
function obvForkl() {
  const f = $("obvForkl"); if (!f) return; f.textContent = ""; const v = OBV.visa;
  const rad = (c, t) => { const sp = document.createElement("span"), i = document.createElement("i"); i.className = "pruta"; i.style.background = c; sp.append(i, t); f.append(sp); };
  if (v === "ff" || v === "fx") ["< 5", "5–10", "10–15", "15–20", "20–25", "25–34", "≥ 34 kt"].forEach((t, i) => rad(OBV_SKALA.ff[i][1], t));
  if (v === "vis") ["< 800 m", "< 1500", "< 3000", "< 5000", "< 8000", "≥ 8 km"].forEach((t, i) => rad(OBV_SKALA.vis[i][1], t));
  if (v === "bas") { if (typeof basForklaring === "function") basForklaring(f, obvRita); else ["< 200 ft", "< 500", "< 1000", "< 1500", "< 3000", "≥ 3000"].forEach((t, i) => rad(OBV_SKALA.bas[i][1], t)); rad("#e5e7eb", "inga moln"); }
  if (v === "spr") ["< 1 °C", "1–2", "2–3", "3–5", "5–10", "≥ 10"].forEach((t, i) => rad(OBV_SKALA.spr[i][1], t));
  if (v === "rr") ["0,05–0,5 mm", "0,5–1", "1–2", "2–5", "≥ 5"].forEach((t, i) => rad(OBV_SKALA.rr[i + 1][1], t));
  if (v === "wx") [["#16a34a", "regn/duggregn"], ["#2563eb", "snö"], ["#dc2626", "underkylt"], ["#a21caf", "åska/hagel"], ["#eab308", "dimma/dis"], ["#6b7280", "övrigt"]].forEach(x => rad(x[0], x[1]));
  if (v === "plot") f.append("Rund = SMHI, fyrkant = METAR. T röd (uppe vänster), Td grön, molnbas i hft (nere höger, blå under 1000 ft, röd under 400 ft), sikt + vädersymbol + väder under, tryck uppe höger. ] efter symbolen = senaste timmen (RE).");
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
    obvKartTid(); obvRita(); if (OBV.val) obvVisaStation(OBV.val, true);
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
function obvText(s) {
  const r = [(s.typ === "m" ? "METAR " + s.id : "SMHI") + " · " + s.n];
  if (s.raw) r.push(s.raw);
  else { const lagT = (s.lag || []).map(l => l[0] + String(Math.round(l[1] / 100)).padStart(3, "0")).join(" ");
    r.push("T " + obvTal(s.T, 1) + " / Td " + obvTal(s.Td, 1) + " °C · vind " + (fin(s.dd) ? Math.round(s.dd) + "°/" : "") + obvTal(s.ff) + (fin(s.fx) ? " by " + obvTal(s.fx) : "") + " kt");
    r.push("Sikt " + (fin(s.vis) ? Math.round(s.vis) + " m" : "–") + (s.wx ? " · " + s.wx + " (kod " + s.wxk + ")" : "") + " · moln " + (fin(s.N) ? s.N + "/8" : "–") + (lagT ? " " + lagT : "") +
      (fin(s.bas) ? " · lägsta bas " + Math.round(s.bas) + " ft" : "") + (fin(s.bas15) ? " (min 15 min " + Math.round(s.bas15) + ")" : ""));
    r.push((fin(s.p) ? "QFF " + obvTal(s.p, 1) + " hPa · " : "") + "nederbörd 1 h " + (fin(s.rr) ? obvTal(s.rr, 1) + " mm" : "–") + (s.rr15 && s.rr15.length ? " (kvart: " + s.rr15.map(x => obvTal(x[1], 1)).join(" / ") + ")" : "") + (s.q && s.q.length ? " · okontrollerat: " + s.q.length + " värden" : "")); }
  return r.join("\n");
}
async function obvVisaStation(s, tyst) {
  OBV.val = { id: s.id, typ: s.typ }; const box = $("obvStation"); box.hidden = false; $("obvStNamn").textContent = (s.typ === "m" ? s.id + " " : "") + s.n; $("obvStText").textContent = obvText(s);
  if (!tyst) obvRita();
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
  $("obvSerieInfo").textContent = "Senaste dygnet" + (OBV.serie.s.typ === "m" ? " (METAR, var 30:e min)" : " (SMHI timvärden)") + ".";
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
function obvTips(e) { const s = obvNarmast(e, 14); if (!s) { $("kTips").hidden = true; return true; } visaKTips(obvText(s) + "\nKlicka = senaste dygnet", e.clientX + 14, e.clientY + 14); return true; }
(function obvInit() {
  if (!$("flikObsv")) return;
  const vs = $("obvVisa"); for (const [k, t] of OBV_VISA) vs.add(new Option(t, k)); vs.value = OBV.visa; if (vs.selectedIndex < 0) vs.value = "plot";
  vs.addEventListener("change", () => { OBV.visa = vs.value; obvSpara(); obvRita(); });
  for (const [id, k] of [["obvSmhi", "smhi"], ["obvMetar", "metar"]]) { const b = $(id); b.setAttribute("aria-pressed", String(OBV[k]));
    b.addEventListener("click", () => { OBV[k] = !OBV[k]; b.setAttribute("aria-pressed", String(OBV[k])); obvSpara(); obvRita(); }); }
  $("obvAuto").addEventListener("click", () => { OBV.autoPa = !OBV.autoPa; obvSpara(); obvAutoStart(); obvKartTid();
    if (OBV.autoPa && !OBV.tid && OBV.data && Date.now() - (OBV.data.hamtad || 0) > 600e3) obvHamta(""); });
  $("obvBak").addEventListener("click", () => obvTidSteg(-1)); $("obvFram").addEventListener("click", () => obvTidSteg(1)); $("obvNu").addEventListener("click", () => obvHamta(""));
  $("obvStang").addEventListener("click", () => { OBV.val = null; $("obvStation").hidden = true; obvRita(); });
  $("flikObsv").addEventListener("click", () => bytLage("obsv"));
  new MutationObserver(() => { if (lage === "obsv") obvRitaSnart(); }).observe($("karta"), { attributes: true, attributeFilter: ["viewBox"] });
  window.addEventListener("resize", () => { if (lage === "obsv") obvRitaSnart(); });
  if (typeof lage !== "undefined" && lage === "obsv") obvLage("obsv");
})();
