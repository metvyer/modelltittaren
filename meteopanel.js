// meteopanel.js - 9/12 (Jakob "Kör"): METEOGRAMMET
// * Parameterval i meteogrammets huvud (alla fält i ensemblefilen) - byter meteogrammet utan att röra kartan (P.meteoV).
// * "+ Diagram": fler diagram under, var och ett med eget fält - ALLA MEPS-fält: ensemblefilens (30 medlemmar:
//   band min-max, 25-75 %, median, medlem 0) och det-körningens (bara medlem 0, en linje eller staplar för mängder).
//   Samma punkt, körning och tidsaxel som meteogrammet ovanför; hovring visar samma timme i alla diagram.
//   Valen sparas (mt:meteoPaneler). Timkörning: det-fälten tas ur 3-timmarskörningen (treTim), samma giltighetstid.
const MPAN = { lista: [], data: new Map(), tryck: new Map(), max: 4 };
try { const a = JSON.parse(lasa("mt:meteoPaneler") || "[]"); if (Array.isArray(a)) MPAN.lista = a.filter(k => typeof k === "string").slice(0, MPAN.max); } catch (e) {}
const mpanSpara = () => lagra("mt:meteoPaneler", JSON.stringify(MPAN.lista));

// valbara fält: e:<PPARAM-nyckel> (ensemblen) och d:<M0P-nyckel> (medlem 0)
function mpanFyll(sel, medDet) {
  sel.innerHTML = ""; const grp = {};
  const lagg = (g, val, txt) => { if (!grp[g]) { grp[g] = document.createElement("optgroup"); grp[g].label = g; sel.appendChild(grp[g]); } grp[g].appendChild(new Option(txt, val)); };
  for (const k in PPARAM) { const pa = PPARAM[k]; if ((pa.dold && !pa.meteo) || pa.gomd) continue;   /* 17/12: meteo = bara i meteogrammen (daggpunkt) */ lagg("Ensemblen (30 medlemmar)" + (pa.grupp ? ": " + pa.grupp : ""), (medDet ? "e:" : "") + k, pa.namn.split(", summa")[0] + (typeof extraFinnsText === "function" ? extraFinnsText(k) : "")); }   // 13/12: + vilka andra modeller som har fältet
  if (medDet && typeof M0P !== "undefined") for (const k in M0P) { const pa = M0P[k]; if (pa.typ === "isb" || pa.hela) continue;
    lagg("Bara medlem 0: " + pa.g, "d:" + k, pa.namn + (pa.enh ? " (" + pa.enh + ")" : "")); }
}
(function mpanInit() {
  const huv = document.querySelector("#pMeteoRuta .meteohuvud"); if (!huv) return;
  const s = document.createElement("select"); s.id = "pMeteoParam"; s.className = "meteoParamVal";
  s.title = "Byt fält i meteogrammet (kartan behåller sitt). Fälten under rubrikerna hämtas vid behov.";
  mpanFyll(s, false); huv.insertBefore(s, huv.children[1] || null);
  // extra.js laddas efter den här filen - fyll om listan när allt är laddat så att märkningen "+ IFS, GFS ..." kommer med
  document.addEventListener("DOMContentLoaded", () => { const v = s.value; mpanFyll(s, false); if (v) s.value = v; });
  s.addEventListener("change", () => { P.meteoV = s.value; visaMeteogram(); });
  const k = document.createElement("button"); k.className = "sek liten"; k.id = "pMeteoPlus"; k.textContent = "+ Diagram";
  k.title = "Lägg till ett diagram under med ett annat fält – alla MEPS-fält, också de som bara finns för medlem 0 (högst " + MPAN.max + "). Modellknapparna (MEPS, AIFS, IFS, GFS …) gäller även diagrammen under, för de fält modellen har.";
  huv.lastElementChild.insertBefore(k, huv.lastElementChild.firstChild);
  k.addEventListener("click", () => { if (MPAN.lista.length >= MPAN.max) return; MPAN.lista.push("e:" + (P.meteo ? P.meteo.v : "t2")); mpanSpara(); meteoPanelerRita(); });
  const c = document.createElement("div"); c.id = "pMeteoPaneler"; $("pMeteoRuta").appendChild(c);
  // samma vågräta skrollning som meteogrammet
  const sk = document.querySelector("#pMeteoRuta .meteoskroll");
  if (sk) sk.addEventListener("scroll", () => { for (const e of c.querySelectorAll(".meteoskroll")) e.scrollLeft = sk.scrollLeft; });
})();

// det-körningens tidsserie i punkten (medlem 0), längd ENS_TIDER, på meteogrammets tidsaxel
async function m0Serie(v, dtg, iy, ix) {
  const pa = M0P[v], b = arTim(dtg) ? treTim(dtg) : dtg, off = Math.round((dtgDatum(dtg) - dtgDatum(b)) / 3600e3);
  let ni = pa.niv === undefined ? 0 : pa.niv;
  if (typeof ni === "string" && ni[0] === "p") {
    if (!MPAN.tryck.has(b)) { const r = await hamta(BAS + FIL(b) + ".ascii?pressure"); MPAN.tryck.set(b, r.st === 200 ? tolka(r.txt).pressure : null); }
    const T = MPAN.tryck.get(b), mal = +ni.slice(1); let bi = -1, bd = Infinity;
    (T || []).forEach((p, i) => { const h = p > 2000 ? p / 100 : p, d = Math.abs(h - mal); if (d < bd) { bd = d; bi = i; } });
    if (bd > 5) throw new Error("tryckytan finns inte"); ni = bi;
  }
  const a0 = Math.max(0, off - (pa.diff ? 1 : 0)), a1 = off + ENS_TIDER - 1, n = a1 - a0 + 1;
  const hv = async vn => { const q = enc(vn + "[" + a0 + ":1:" + a1 + "]" + (ni === null ? "" : "[" + ni + "]") + "[" + iy + "][" + ix + "]");
    const r = await hamta(BAS + FIL(b) + ".ascii?" + q); if (r.st !== 200) throw new Error("svar " + r.st);
    const x = tolka(r.txt)[vn]; if (!x || x.length < n) throw new Error("oväntat svar"); return x; };
  const d = new Float32Array(ENS_TIDER).fill(NaN), i0 = off - a0;   // index i rådata för t = 0
  if (pa.diff) { const x = await hv(pa.var);
    for (let t = 0; t < ENS_TIDER; t++) { const j = i0 + t; if (j < 1 || !isFinite(x[j]) || !isFinite(x[j - 1])) continue; d[t] = Math.max(0, pa.konv(x[j] - x[j - 1])); } }
  else if (Array.isArray(pa.var)) { const L = []; for (const vn of pa.var) L.push(await hv(vn));
    for (let t = 0; t < ENS_TIDER; t++) { const j = i0 + t, a = L[0][j], c = L[1][j];
      if (pa.typ === "dagg") d[t] = daggpunkt(a - 273.15, c > 1.5 ? c : c * 100);
      else if (pa.typ === "rimfrost") d[t] = (a - 273.15) - daggpunkt(c - 273.15, L[2][j] > 1.5 ? L[2][j] : L[2][j] * 100);
      else d[t] = isFinite(a) && isFinite(c) ? pa.konv(Math.hypot(a, c)) : NaN; } }
  else { const x = await hv(pa.var); for (let t = 0; t < ENS_TIDER; t++) { const w = x[i0 + t]; d[t] = isFinite(w) ? pa.konv(w) : NaN; } }
  return { d, kalla: b };
}
// panelens data: { ens: [t][m] eller null, det: [t] eller null, namn, enh, mangd (staplar) }
async function mpanData(k, M) {
  const nyck = [M.dtg, k, M.iy, M.ix].join(":"); if (MPAN.data.has(nyck)) return MPAN.data.get(nyck);
  let ut;
  if (k[0] === "e") { const v = k.slice(2), pa = PPARAM[v]; if (!pa) throw new Error("okänt fält");
    const raa = await meteoHamta(M.dtg, v, M.iy, M.ix), nb = pa.agg === "summa", d = new Float32Array(ENS_TIDER * ENS_MEDL).fill(NaN);
    for (let t = 0; t < ENS_TIDER; t++) for (let m = 0; m < ENS_MEDL; m++) {
      const w = raa[t * ENS_MEDL + m]; if (!nb) { d[t * ENS_MEDL + m] = w; continue; }
      if (t > 0) { const f = raa[(t - 1) * ENS_MEDL + m]; if (isFinite(w) && isFinite(f)) d[t * ENS_MEDL + m] = Math.max(0, w - f); } }
    ut = { ens: d, namn: pa.namn.split(", summa")[0] + (nb ? ", per timme" : ""), enh: pa.enhet + (nb && pa.enhet === "mm" ? "/h" : ""), mangd: nb };
  } else { const v = k.slice(2), pa = M0P[v]; if (!pa) throw new Error("okänt fält");
    const r = await m0Serie(v, M.dtg, M.iy, M.ix);
    ut = { det: r.d, namn: pa.namn + " – medlem 0" + (r.kalla !== M.dtg ? " (" + r.kalla.slice(9, 12) + ")" : ""), enh: pa.enh || "", mangd: !!pa.diff, kat: pa.etik }; }
  MPAN.data.set(nyck, ut); if (MPAN.data.size > 40) MPAN.data.delete(MPAN.data.keys().next().value);
  return ut;
}
function meteoPanelerRita() {
  const c = $("pMeteoPaneler"), M = P.meteo; if (!c) return;
  if (!M) { c.innerHTML = ""; return; }
  const kn = $("pMeteoPlus"); if (kn) kn.disabled = MPAN.lista.length >= MPAN.max;
  // bygg om rutorna om antalet ändrats, annars rita om innehållet
  while (c.children.length > MPAN.lista.length) c.lastElementChild.remove();
  while (c.children.length < MPAN.lista.length) {
    const i = c.children.length, r = document.createElement("div"); r.className = "mpan";
    r.innerHTML = "<div class='meteohuvud'><select class='mpanVal'></select><span class='dim mpanInfo'></span><button class='sek liten mpanStang' title='Ta bort diagrammet'>✕</button></div><div class='meteoskroll'><svg></svg></div>";
    const s = r.querySelector("select"); mpanFyll(s, true);
    s.addEventListener("change", () => { const j = [...c.children].indexOf(r); MPAN.lista[j] = s.value; mpanSpara(); mpanRitaEn(r, s.value); });
    r.querySelector(".mpanStang").addEventListener("click", () => { const j = [...c.children].indexOf(r); MPAN.lista.splice(j, 1); mpanSpara(); r.remove(); meteoPanelerRita(); });
    c.appendChild(r);
  }
  [...c.children].forEach((r, i) => { const s = r.querySelector("select"); if (s.value !== MPAN.lista[i]) s.value = MPAN.lista[i]; if (!s.value) { s.selectedIndex = 0; MPAN.lista[i] = s.value; } mpanRitaEn(r, MPAN.lista[i]); });
}
async function mpanRitaEn(r, k) {
  const M = P.meteo, info = r.querySelector(".mpanInfo"), svg = r.querySelector("svg"), G = meteoGeo; if (!M || !G) return;
  const tok = (r.dataset.tok = String(Math.random()));
  info.textContent = "hämtar …"; let D;
  const nyck = [M.dtg, k, M.iy, M.ix].join(":"); if (r.dataset.nyck !== nyck) { svg.textContent = ""; r.dataset.nyck = nyck; }
  try { D = await mpanData(k, M); } catch (e) { if (r.dataset.tok === tok) { info.textContent = "gick inte att hämta (" + (e.message || e) + ")"; svg.textContent = ""; } return; }
  if (r.dataset.tok !== tok || P.meteo !== M) return;
  // 13/12 (Jakob "Kör 4"): samma modellval och samma tidsaxel som meteogrammet ovanför - med IFS/AIFS/GFS på blir axeln
  // längre (smalare timmar efter MEPS slut), och modellerna ritas som band/linjer ovanpå för de fält de har.
  const nt = ENS_TIDER, nm = ENS_MEDL, { KOL, VM } = G, H = 110, TOPP = 8, UNDER = 14, NT = Math.max(nt, G.nt || nt);
  const xh = G.xh || (t => VM + t * KOL), xm = G.xm || (t => VM + (t + 0.5) * KOL), W = xh(NT) + 8, bas = dtgDatum(M.dtg).getTime();
  const mepsPa = !D.ens || P.meteoMeps !== false;
  let EX = [], saknas = [];
  if (D.ens && typeof extraSerier === "function") {
    const v = k.slice(2), pa_ = Object.keys(EXTRA_KALLOR).filter(q => EXTRA_PA[q]); saknas = pa_.filter(q => !extraFinns(q, v)).map(q => EXTRA_KALLOR[q].namn);
    const har = pa_.filter(q => extraFinns(q, v));
    if (har.length) { const X = {};
      await Promise.all(har.map(async q => { try { const d = await extraHamtaEn(q, v, M.lat, M.lon); if (d && !d.tom) X[q] = d; else saknas.push(EXTRA_KALLOR[q].namn); } catch (e) { saknas.push(EXTRA_KALLOR[q].namn + " (" + e.message + ")"); } }));
      if (r.dataset.tok !== tok || P.meteo !== M) return;
      EX = extraSerier({ v, extra: X }, D.mangd ? "h1" : null, 0, bas, NT); }
  }
  // värden per timme
  const st = []; let lo = Infinity, hi = -Infinity, harAlla = 0;
  for (let t = 0; t < nt; t++) {
    if (D.ens) { const a = []; if (mepsPa) for (let m = 0; m < nm; m++) { if (!iUrval(m)) continue; const w = D.ens[t * nm + m]; if (isFinite(w)) a.push(w); }
      a.sort((x, y) => x - y); const q = f => a.length ? a[Math.min(a.length - 1, Math.floor(f * (a.length - 1) + 0.5))] : NaN;
      const m0 = D.ens[t * nm]; st.push({ n: a.length, mn: a[0], q1: q(0.25), md: q(0.5), q3: q(0.75), mx: a[a.length - 1], m0 });
      if (a.length) { lo = Math.min(lo, a[0]); hi = Math.max(hi, a[a.length - 1]); harAlla = Math.max(harAlla, a.length); } }
    else { const w = D.det[t]; st.push({ v: w }); if (isFinite(w)) { lo = Math.min(lo, w); hi = Math.max(hi, w); } }
  }
  for (const w of EX.length ? extraVarden(EX) : []) if (isFinite(w)) { lo = Math.min(lo, w); hi = Math.max(hi, w); }
  // 19/12 kväll (Jakob): texten sa "ingen annan modell har fältet" fast IFS har byvind - den gällde bara de PÅSLAGNA modellerna.
  // Nu: vilka som är på, vilka av dem som saknar fältet/inte svarade, och vilka man kan slå på.
  if (!isFinite(lo)) { let txt = "inga värden i punkten";
    if (!mepsPa) { const vv = k.slice(2), paN = Object.keys(EXTRA_KALLOR || {}).filter(q => EXTRA_PA[q]), kan = (EXTRA_FINNS[vv] || []).filter(q => EXTRA_KALLOR[q] && !EXTRA_PA[q]).map(q => EXTRA_KALLOR[q].namn);
      txt = "MEPS är avslagen" + (paN.length ? " och " + (saknas.length ? saknas.join(", ") : paN.map(q => EXTRA_KALLOR[q].namn).join(", ")) + " har inte fältet (eller svarade inte)" : " och ingen annan modell är påslagen") +
        (kan.length ? " – slå på " + kan.join(" eller ") + " ovanför meteogrammet" : ""); }
    info.textContent = txt; svg.textContent = ""; return; }
  if (D.mangd) lo = Math.min(0, lo);
  if (hi - lo < 1e-6) { hi += 1; lo -= D.mangd ? 0 : 1; }
  const steg = (() => { const r_ = (hi - lo) / 4, e = 10 ** Math.floor(Math.log10(r_)); for (const f of [1, 2, 2.5, 5, 10]) if (f * e >= r_) return f * e; })();
  lo = Math.floor(lo / steg) * steg; hi = Math.ceil(hi / steg) * steg;
  const y = w => TOPP + H - (Math.max(lo, Math.min(hi, w)) - lo) / (hi - lo) * H;
  svg.textContent = ""; svg.setAttribute("width", W); svg.setAttribute("height", TOPP + H + UNDER);
  const g = (n, a, t) => svg.appendChild(el(n, a, t));
  const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim() || "#94a3b8";
  for (let t = 0; t < NT; t++) { const h = new Date(bas + t * 3600e3).getUTCHours(); if (h % 6 === 0 && (t < nt || h === 0)) {
    g("line", { x1: xh(t), x2: xh(t), y1: TOPP, y2: TOPP + H, stroke: h === 0 ? "#64748b" : "#cbd5e1", "stroke-width": h === 0 ? 1 : 0.6 });
    if (h === 0 || (h === 12 && t < nt)) g("text", { x: xh(t) + 2, y: TOPP + H + 11, "font-size": 9, fill: "#64748b" }, h === 0 ? VECKODAG[new Date(bas + t * 3600e3).getUTCDay()] : "12"); } }
  for (let w = lo; w <= hi + steg / 2; w += steg) { g("line", { x1: VM, x2: W - 8, y1: y(w), y2: y(w), stroke: "#e2e8f0", "stroke-width": 0.6 });
    g("text", { x: VM - 4, y: y(w) + 3, "text-anchor": "end", "font-size": 9, fill: "#475569" }, (+w.toFixed(4)).toLocaleString("sv-SE")); }
  if (D.ens) {
    for (let t = 0; t < nt; t++) { const s = st[t]; if (!s.n) continue; const x0 = xh(t) + 1.5, w_ = KOL - 3;
      g("rect", { x: x0, width: w_, y: y(s.mx), height: Math.max(1, y(s.mn) - y(s.mx)), fill: "#bfdbfe" });
      g("rect", { x: x0, width: w_, y: y(s.q3), height: Math.max(1, y(s.q1) - y(s.q3)), fill: "#60a5fa" });
      g("line", { x1: x0, x2: x0 + w_, y1: y(s.md), y2: y(s.md), stroke: "#1e3a8a", "stroke-width": 1.5 }); }
    const p = mepsPa ? st.map((s, t) => isFinite(s.m0) ? xm(t) + "," + y(s.m0) : null).filter(Boolean) : [];
    if (p.length > 1) g("polyline", { points: p.join(" "), fill: "none", stroke: "#111827", "stroke-width": 1, "stroke-dasharray": "3 2" });
  } else if (D.mangd) {
    for (let t = 0; t < nt; t++) { const w = st[t].v; if (!isFinite(w) || w <= 0) continue; g("rect", { x: xh(t) + 1.5, width: KOL - 3, y: y(w), height: Math.max(1, y(lo) - y(w)), fill: "#16a34a" }); }
  } else {
    const p = st.map((s, t) => isFinite(s.v) ? xm(t) + "," + y(s.v) : null).filter(Boolean);
    g("polyline", { points: p.join(" "), fill: "none", stroke: "#111827", "stroke-width": 1.6 });
  }
  if (EX.length) extraRita(svg, EX, xm, y, h => { const d = new Date(bas + h * 3600e3); return p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + "Z"; });
  // hovring: värdena för timmen + markör i alla diagram
  const hit = g("rect", { x: VM, y: TOPP, width: xh(NT) - VM, height: H, fill: "transparent" });
  hit.addEventListener("mousemove", ev => { const q = svg.getBoundingClientRect(), t = Math.max(0, Math.min(NT - 1, G.xinv ? G.xinv(ev.clientX - q.left) : Math.floor((ev.clientX - q.left - VM) / KOL))), s = st[t] || { n: 0 };
    const f = w => isFinite(w) ? (+w.toFixed(2)).toLocaleString("sv-SE") : "–";
    const andra = EX.map(S => { const b = S.band && S.band.find(x => x.h === t), pk = S.pkt && S.pkt.find(x => Math.round(x.h) === t);
      return b ? "\n" + S.namn + ": median " + f(b.mid) + ", 10–90 % " + f(b.lo) + "–" + f(b.hi) : pk ? "\n" + S.namn + ": " + f(pk.v) : ""; }).join("");
    const txt = tidText(t) + " (+" + t + " h)\n" + D.namn + (D.enh ? " (" + D.enh + ")" : "") + "\n" +
      (D.ens ? (s.n ? "MEPS: median " + f(s.md) + ", 25–75 % " + f(s.q1) + "–" + f(s.q3) + ", min–max " + f(s.mn) + "–" + f(s.mx) + "\nmedlem 0: " + f(s.m0) + " · " + s.n + " medlemmar" : mepsPa && t < nt ? "inga värden" : t >= nt ? "MEPS: slut" : "MEPS: avslagen") : (D.kat && isFinite(s.v) ? D.kat[s.v] || f(s.v) : f(s.v))) + andra;
    visaKTips(txt, ev.clientX + 14, ev.clientY + 14); mpanMarkor(t); });
  hit.addEventListener("mouseleave", () => { $("kTips").hidden = true; mpanMarkor(null); });
  const ensN = D.ens ? harAlla : 0;
  info.textContent = (D.ens ? (!mepsPa ? "" : ensN < 2 ? "bara medlem 0 har värden här" : ensN < 30 ? ensN + " medlemmar har värden" : "") : (typeof EXTRA_PA !== "undefined" && Object.keys(EXTRA_PA).some(q => EXTRA_PA[q]) ? "bara MEPS medlem 0 har det här fältet" : "")) +
    (EX.length ? " + " + EX.map(S => S.namn).join(", ") : "") + (saknas.length ? " · finns inte här: " + saknas.join(", ") : "");
  // titel i listan räcker; enheten på y-axeln
  g("text", { x: 2, y: TOPP + 8, "font-size": 9, fill: "#475569" }, D.enh || "");
  /* 17/12 (felrapport 37, Jakob "Kör"): fast y-axel som i meteogrammet ovanför - en kopia av skalan som följer med vid sidledsrullning */
  { const ax = el("g", { class: "mpanAxel" });
    ax.appendChild(el("rect", { x: 0, y: 0, width: VM - 1, height: TOPP + H + 4, fill: col("--panel") || "#fff", opacity: 0.94 }));
    for (let w = lo; w <= hi + steg / 2; w += steg) ax.appendChild(el("text", { x: VM - 4, y: y(w) + 3, "text-anchor": "end", "font-size": 9, fill: "#475569" }, (+w.toFixed(4)).toLocaleString("sv-SE")));
    ax.appendChild(el("text", { x: 2, y: TOPP + 8, "font-size": 9, fill: "#475569" }, D.enh || ""));
    ax.appendChild(el("line", { x1: VM - 1, x2: VM - 1, y1: TOPP, y2: TOPP + H, stroke: col("--line") }));
    svg.appendChild(ax); }
  const sk = document.querySelector("#pMeteoRuta > .meteoskroll"), egen = r.querySelector(".meteoskroll"); if (sk && egen) egen.scrollLeft = sk.scrollLeft;
  if (egen) { mpanAxelFlytta(egen); if (!egen.dataset.axel) { egen.dataset.axel = "1"; egen.addEventListener("scroll", () => mpanAxelFlytta(egen)); } }
}
function mpanAxelFlytta(e) { const ax = e.querySelector(".mpanAxel"); if (ax) ax.setAttribute("transform", "translate(" + e.scrollLeft + ",0)"); }
function mpanMarkor(t) {
  const G = meteoGeo; if (!G) return;
  for (const svg of document.querySelectorAll("#pMeteoPaneler svg")) {
    let m = svg.querySelector(".mpanMarkor"); if (t === null) { if (m) m.remove(); continue; }
    if (!m) { m = el("rect", { class: "mpanMarkor", fill: "rgba(234,88,12,0.18)", "pointer-events": "none" }); svg.appendChild(m); }
    m.setAttribute("x", G.xh ? G.xh(t) : G.VM + t * G.KOL); m.setAttribute("width", G.xh ? G.xh(t + 1) - G.xh(t) : G.KOL); m.setAttribute("y", 0); m.setAttribute("height", svg.getAttribute("height"));
  }
}

// ---------------------------------------------------------------------------------------------------------
// 9/12 em (Jakob "Lägg till alla parametrar"): ALLA FÄLT I DET-FILEN i MBR0 och i meteogrammens diagram.
// m0alla.json = det-filens variabler med enhet och nivåer (läst ur .dds/.das 9/12 - mellanservern släpper inte
// igenom .dds/.das). Det som redan finns i M0P (med egna färgskalor) hoppas över; resten får automatisk färgskala
// efter fältets värden (auto) och enkel enhetsomräkning: K -> °C, Pa -> hPa, andel -> %, ackumulerade flöden
// (J/m², W s/m²) -> W/m² som timmedel, ackumulerade mängder (kg/m²) -> mm/h. Modellnivåfält: bara lägsta nivån.
const M0_ALLA = { p: null };
function m0Alla() {
  if (M0_ALLA.p) return M0_ALLA.p;
  M0_ALLA.p = fetch("m0alla.json?v=20261209").then(r => r.json()).then(js => {
    const anv = new Set();
    for (const k in M0P) { const pa = M0P[k]; const vs = Array.isArray(pa.var) ? pa.var : [pa.var];
      for (const vn of vs) anv.add(vn + "|" + (typeof pa.niv === "string" ? pa.niv : pa.niv === undefined ? 0 : pa.niv)); }
    let n = 0;
    for (const f of js.falt) {
      const niv = f.p ? "p" + f.p : f.n; if (anv.has(f.v + "|" + niv) || anv.has(f.v + "|" + f.n)) continue;
      const u = f.u || "", acc = /^integral_of_/.test(f.v) || /W s\/m\^?2|J\/m\^?2|J m-2/.test(u), mangd = !acc && /(amount|_acc)$/.test(f.v) && /kg/.test(u);
      let konv = v => v, enh = u, diff = false;
      if (acc) { konv = v => v / 3600; enh = "W/m² (timmedel)"; diff = true; }
      else if (mangd) { enh = "mm/h"; diff = true; }
      else if (u === "K") { konv = v => v - 273.15; enh = "°C"; }
      else if (u === "Pa") { konv = v => v / 100; enh = "hPa"; }
      else if (/fraction/.test(f.v) && (u === "1" || u === "")) { konv = v => (v > 1.5 ? v : v * 100); enh = "%"; }
      else if (/potential_vorticity/.test(f.v)) { konv = v => v * 1e6; enh = "PVU"; }   // 1 PVU = 1e-6 K m² kg⁻¹ s⁻¹
      const g = /^SFX_/.test(f.v) ? "SURFEX: mark, snö, is, sjöar" : /_ml$/.test(f.v) ? "lägsta modellnivån" : /_pl$/.test(f.v) ? "tryckytor" : /_z$/.test(f.v) ? "höjder över marken"
        : acc || /flux/.test(f.v) ? "strålning och flöden" : /aerosol|ozone/.test(f.v) ? "aerosoler och ozon" : "övrigt";
      const k = "x_" + f.v + (f.n === null ? "" : "_" + f.n);
      M0P[k] = { g: "Alla fält i det-filen: " + g, namn: f.ln + f.lt + " [" + f.v + "]", var: f.v, niv: niv === undefined ? 0 : niv, enh, konv, diff, auto: true, klass: [0], iso: [], isoVal: [] };
      n++;
    }
    // listorna i MBR0 och diagrammens listor
    const lagg = (sel, behall) => { if (!sel) return; const v = sel.value, grp = {};
      for (const k in M0P) { const pa = M0P[k]; if (!pa.auto) continue;
        if (!grp[pa.g]) { grp[pa.g] = document.createElement("optgroup"); grp[pa.g].label = pa.g; sel.appendChild(grp[pa.g]); }
        grp[pa.g].appendChild(new Option(pa.namn + (pa.enh ? " (" + pa.enh + ")" : ""), behall + k)); }
      if (behall === "" && v) sel.value = v; };
    lagg($("m0Param"), ""); lagg($("m0Linjer"), "");
    for (const s of document.querySelectorAll("#pMeteoPaneler .mpanVal")) { const v = s.value; mpanFyll(s, true); s.value = v; }
    // sparade val som pekar på de nya fälten
    const sp = lasa("mt:m0Param"); if (sp && M0P[sp] && $("m0Param")) { $("m0Param").value = sp; if (typeof M0F !== "undefined") M0F.v = sp; }
    if (typeof meteoPanelerRita === "function" && P.meteo) meteoPanelerRita();
    return n;
  }).catch(e => { M0_ALLA.p = null; console.warn("m0alla", e); });
  return M0_ALLA.p;
}
// automatisk färgskala: 6 jämna steg mellan 5 % och 95 % av värdena i fältet
function m0AutoKlass(d) {
  const a = []; for (const w of d) if (isFinite(w)) a.push(w); if (!a.length) return [0];
  a.sort((x, y) => x - y); const lo = a[Math.floor(a.length * 0.05)], hi = a[Math.floor(a.length * 0.95)];
  if (!(hi > lo)) return [lo];
  const r = (hi - lo) / 6, e = 10 ** Math.floor(Math.log10(r)), st = [1, 2, 2.5, 5, 10].map(f => f * e).find(x => x >= r);
  const k = []; for (let v = Math.floor(lo / st) * st; v <= hi + st * 0.01 && k.length < 8; v += st) k.push(+(+v.toPrecision(6)).toFixed(10)); return k;
}
setTimeout(() => { if (typeof M0P !== "undefined") m0Alla(); }, 4000);   // listan fylls i bakgrunden (49 kB)
