// ===================================================================
//  GEODATA OCH SÖK (1/12, Jakob "Kör"): orter, vägar, vattendrag och sjöar att tända på kartan, namn vid
//  hovring, och en sökruta för platser. Allt ligger i repot (geo/, hämtat EN gång av geo.yml):
//   geo/orter.txt.gz  GeoNames (CC BY 4.0) - städer, orter med invånare, flygplatser, berg (SE/NO): kartans namn (0,4 MB)
//   geo/namn.txt.gz   GeoNames - alla 415 000 namn (även sjöar, vattendrag, öar, vikar) - laddas först när man söker (3,7 MB)
//                     rad: namn|fx|fy|kod|invånare|land (lat/lon räknas ur rutnätet)
//   geo/linjer.json.gz Natural Earth 10m (public domain): { vagar, alvar, sjoar: [{ n, d }] } i kartans koordinater
//  Inget hämtas från någon annan källa - fungerar även på jobbets nät.
// ===================================================================
const GEO = { namn: null, orter: null, linjer: null, lofte: {}, pa: [] };
const GEO_LAGER = [
  { id: "orter", namn: "Orter (namn)", farg: "#111827" },
  { id: "vagar", namn: "Större vägar", farg: "#b45309" },
  { id: "alvar", namn: "Vattendrag", farg: "#2563eb" },
  { id: "sjoar", namn: "Sjöar (namn vid hovring)", farg: "#3b82f6" },
  { id: "ovrigt", namn: "Berg, öar, flygplatser (namn)", farg: "#6b7280" },
  // 16/12 (Jakob "Kör 4"): Lantmäteriets Topografi (CC0) - detaljerade svenska lager
  { id: "lmnamn", namn: "Namn ur Lantmäteriets karta (orter, sjöar, terräng)", farg: "#0f766e", lm: true },
  { id: "lmvag", namn: "Vägar och järnvägar (Lantmäteriet)", farg: "#c2410c", lm: true },
  { id: "lmvatten", namn: "Sjöar och vattendrag (Lantmäteriet)", farg: "#1d4ed8", lm: true },
  { id: "lmgr", namn: "Gränser: riks, län, kommun (Lantmäteriet)", farg: "#7c3aed", lm: true },
];
const GEO_KOD = { h: "Stad/huvudort", o: "Ort", s: "Sjö", v: "Vattendrag", f: "Fjord/vik/sund", b: "Berg", i: "Ö", a: "Flygplats" };
try { const a = JSON.parse(lasa("mt:geo") || "[]"); if (Array.isArray(a)) GEO.pa = a.filter(x => GEO_LAGER.some(L => L.id === x)); } catch (e) {}

async function geoLas(f) {
  const r = await fetch("geo/" + f); if (!r.ok) throw new Error(f + " " + r.status);
  return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text();
}
// rad -> objekt; lat/lon räknas ur rutnätet. Störst först: städer, flygplatser, sedan efter invånare.
function geoTolka(t) {
  const ut = t.split("\n").map(r => { const p = r.split("|"), fx = +p[1], fy = +p[2], ll = franRuta(fx, fy);
    return { n: p[0], x: fx, y: KY - 1 - fy, k: p[3], pop: +p[4], land: p[5], lat: ll.lat, lon: ll.lon, s: geoNorm(p[0]) }; });
  const vikt = a => (a.k === "h" ? 2e7 : a.k === "a" ? 1e7 : 0) + a.pop;
  return ut.sort((a, b) => vikt(b) - vikt(a));
}
function geoNamn() {   // alla namn - bara för sök
  if (!GEO.lofte.namn) GEO.lofte.namn = geoLas("namn.txt.gz").then(t => (GEO.namn = geoTolka(t))).catch(e => { GEO.lofte.namn = null; throw e; });
  return GEO.lofte.namn;
}
function geoOrter() {   // kartans namn
  if (!GEO.lofte.orter) GEO.lofte.orter = geoLas("orter.txt.gz").then(t => (GEO.orter = geoTolka(t))).catch(e => { GEO.lofte.orter = null; throw e; });
  return GEO.lofte.orter;
}
function geoLinjer() {
  if (!GEO.lofte.linjer) GEO.lofte.linjer = geoLas("linjer.json.gz").then(t => (GEO.linjer = JSON.parse(t))).catch(e => { GEO.lofte.linjer = null; throw e; });
  return GEO.lofte.linjer;
}
// 16/12: Lantmäteriets lager (geo/lm_*.json.gz, geo/lmnamn.txt.gz) - laddas först när de tänds
function geoLm(f) {
  if (!GEO.lofte[f]) GEO.lofte[f] = geoLas(f).then(t => (GEO[f] = f.endsWith(".json.gz") ? JSON.parse(t) : t.split("\n").map(r => { const p = r.split("|"); return { n: p[0], x: +p[1], y: +p[2], k: p[3], st: +p[4] }; })))
    .catch(e => { GEO.lofte[f] = null; throw e; });
  return GEO.lofte[f];
}
const GEO_LM_LINJE = { lmgr: ["lm_granser.json.gz", "granser"], lmvag: ["lm_vagar.json.gz", "vagar"], lmvatten: ["lm_vatten.json.gz", "vatten"] };
const GEO_LM_STIL = { r: ["#4c1d95", 1.6, ""], l: ["#7c3aed", 1.1, "6 3"], k: ["#a78bfa", 0.7, "2 2"],   // gränser: riks, län, kommun
  E: ["#b91c1c", 1.5, ""], R: ["#c2410c", 1.1, ""], V: ["#d97706", 0.7, ""], J: ["#374151", 0.9, "4 2"],   // vägar: europaväg, riksväg, övrig väg, järnväg
  S: ["#1d4ed8", 0.5, ""], A: ["#2563eb", 0.8, ""] };   // sjö (yta), vattendrag
const GEO_LM_TYP = { r: "Riksgräns", l: "Länsgräns", k: "Kommungräns", E: "Europaväg", R: "Riksväg", V: "Väg", J: "Järnväg", S: "Sjö", A: "Vattendrag" };
// sökbar form: små bokstäver, utan accenter (Göteborg = goteborg; å ä ö behålls som a a o så "gavle" hittar Gävle)
const geoNorm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss");

// ---------- Rita ----------
async function geoRita() {
  const g = $("kGeoData"); if (!g) return; g.textContent = "";
  if (!GEO.pa.length) return;
  const linjerPa = ["vagar", "alvar", "sjoar"].filter(k => GEO.pa.includes(k));
  if (linjerPa.length) { try { await geoLinjer(); } catch (e) { return; }
    for (const k of linjerPa) {
      const L = GEO_LAGER.find(x => x.id === k), gg = el("g", { class: "geo geo-" + k });
      for (const [i, f] of GEO.linjer[k].entries())
        gg.appendChild(el("path", { d: f.d, "data-gl": k, "data-gi": i, fill: k === "sjoar" ? "rgba(59,130,246,0.06)" : "none", stroke: L.farg,
          "stroke-width": k === "vagar" ? 1.1 : k === "alvar" ? 0.9 : 0.5, opacity: k === "sjoar" ? 0.7 : 0.8, "vector-effect": "non-scaling-stroke" }));
      g.appendChild(gg);
    }
  }
  for (const id of Object.keys(GEO_LM_LINJE).filter(k => GEO.pa.includes(k))) {
    const [fil, nyck] = GEO_LM_LINJE[id]; let D; try { D = await geoLm(fil); } catch (e) { continue; }
    if (!GEO.pa.includes(id)) continue;
    const gg = el("g", { class: "geo geo-" + id });
    for (const [i, f] of (D[nyck] || []).entries()) { const st = GEO_LM_STIL[f.t] || ["#555", 0.8, ""];
      gg.appendChild(el("path", { d: f.d, "data-lm": id + ":" + i, "data-t": f.t, fill: f.t === "S" ? "rgba(37,99,235,0.22)" : "none", "fill-rule": "evenodd", stroke: st[0], "stroke-width": st[1], ...(st[2] ? { "stroke-dasharray": st[2] } : {}),
        opacity: 0.85, "vector-effect": "non-scaling-stroke" })); }
    g.appendChild(gg);
  }
  if (GEO.pa.includes("orter") || GEO.pa.includes("ovrigt")) { try { await geoOrter(); } catch (e) { return; } }
  if (GEO.pa.includes("lmnamn")) { try { await geoLm("lmnamn.txt.gz"); } catch (e) {} }
  geoEtiketter();
}
// Namnen: bara de som får plats i vyn, viktigast först, inga överlapp. Ritas om vid zoom/flytt.
let geoEtikNyckel = "";
function geoEtiketter() {
  const g = $("kGeoData"); if (!g) return;
  g.querySelectorAll(".geoetik").forEach(e => e.remove());
  const visaO = GEO.pa.includes("orter"), visaA = GEO.pa.includes("ovrigt"); if (!visaO && !visaA && !GEO.pa.includes("lmnamn")) return;
  const rekt = $("karta").getBoundingClientRect(); if (!rekt.width) return;
  const ppu = rekt.width / vb.w, fs = 11 / ppu, max = 90, satta = [], gg = el("g", { class: "geoetik" });
  for (const [ix, a] of (GEO.orter || []).entries()) {
    if (satta.length >= max) break;
    const ort = a.k === "h" || a.k === "o"; if (ort ? !visaO : !visaA) continue;
    if (a.k === "s" || a.k === "v") continue;   // sjöar/vattendrag: namn vid hovring på linjerna i stället
    if (a.x < vb.x || a.x > vb.x + vb.w || a.y < vb.y || a.y > vb.y + vb.h) continue;
    if (a.k === "o" && a.pop < (vb.w > 500 ? 5000 : vb.w > 200 ? 1000 : vb.w > 80 ? 200 : 0)) continue;   // småorter först inzoomat
    const bx = a.n.length * fs * 0.55 + fs, by = fs * 1.3;
    if (satta.some(([x, y, w]) => Math.abs(x - a.x) < (w + bx) / 2 && Math.abs(y - a.y) < by)) continue;
    satta.push([a.x, a.y, bx]);
    gg.appendChild(el("circle", { cx: a.x, cy: a.y, r: (a.k === "h" ? 2.6 : 1.8) / ppu, fill: a.k === "a" ? "#7c3aed" : a.k === "b" ? "#6b7280" : "#111827", "data-gn": ix }));
    gg.appendChild(el("text", { x: a.x + 4 / ppu, y: a.y, "font-size": (a.k === "h" ? 1.1 : 0.95) * fs, "dominant-baseline": "central", "font-weight": a.k === "h" ? 700 : 500,
      fill: a.k === "a" ? "#5b21b6" : a.k === "b" ? "#4b5563" : "#111827", stroke: "#fff", "stroke-width": fs / 4, "paint-order": "stroke", "data-gn": ix }, a.n));
  }
  // 16/12: Lantmäteriets namn - större textklass först, fler när man zoomar in
  const L = GEO["lmnamn.txt.gz"];
  if (GEO.pa.includes("lmnamn") && L) { const min = vb.w > 500 ? 6 : vb.w > 250 ? 4 : vb.w > 120 ? 3 : vb.w > 50 ? 2 : 1; let nlm = 0;
    const F = { t: ["#111827", 700, 1.05, ""], b: ["#374151", 500, 0.9, ""], h: ["#1d4ed8", 500, 0.9, "italic"], n: ["#78350f", 500, 0.85, ""], s: ["#15803d", 500, 0.85, "italic"], a: ["#4b5563", 500, 0.85, ""] };
    for (const [ix, a] of L.entries()) {
      if (nlm >= 120) break; if (a.st < min) break;   // sorterad efter textklass
      if (a.x < vb.x || a.x > vb.x + vb.w || a.y < vb.y || a.y > vb.y + vb.h) continue;
      const f = F[a.k] || F.b, fs2 = fs * f[2], bx = a.n.length * fs2 * 0.55 + fs2, by = fs2 * 1.3;
      if (satta.some(([x, y, w]) => Math.abs(x - a.x) < (w + bx) / 2 && Math.abs(y - a.y) < by)) continue;
      satta.push([a.x, a.y, bx]); nlm++;
      gg.appendChild(el("text", { x: a.x, y: a.y, "font-size": fs2, "text-anchor": "middle", "dominant-baseline": "central", "font-weight": f[1], "font-style": f[3] || "normal",
        fill: f[0], stroke: "#fff", "stroke-width": fs2 / 4, "paint-order": "stroke", "data-lmn": ix }, a.n)); } }
  g.appendChild(gg);
}
// ---------- Hovring ----------
function geoTips(e) {
  if (!GEO.pa.length || e.pointerType === "touch") return false;
  const m = e.target && e.target.closest ? e.target.closest("[data-gl],[data-gn],[data-lm],[data-lmn]") : null; if (!m) return false;
  let t = "";
  if (m.dataset.lm) { const [id, i] = m.dataset.lm.split(":"), D = GEO[GEO_LM_LINJE[id][0]], f = D && D[GEO_LM_LINJE[id][1]][+i];
    if (f) t = (f.n ? f.n + "\n" : "") + (GEO_LM_TYP[f.t] || "") + "\nKälla: Lantmäteriet (CC0)"; }
  else if (m.dataset.lmn !== undefined && GEO["lmnamn.txt.gz"]) { const a = GEO["lmnamn.txt.gz"][+m.dataset.lmn]; if (a) t = a.n + "\n" + ({ t: "Tätort", b: "Bebyggelse", h: "Vatten", n: "Terrängnamn", s: "Skyddad natur", a: "Anläggning" }[a.k] || "") + "\nKälla: Lantmäteriet (CC0)"; }
  else if (m.dataset.gn !== undefined && GEO.orter) { const a = GEO.orter[+m.dataset.gn]; if (a) t = geoText(a); }
  else if (m.dataset.gl && GEO.linjer) { const f = GEO.linjer[m.dataset.gl][+m.dataset.gi], L = GEO_LAGER.find(x => x.id === m.dataset.gl);
    t = (f && f.n ? f.n : "(namn saknas)") + "\n" + L.namn.replace(/ \(.*\)$/, "") + "\nKälla: Natural Earth"; }
  if (!t) return false;
  visaKTips(t, e.clientX + 14, e.clientY + 14); return true;
}
const geoText = a => a.n + "\n" + (GEO_KOD[a.k] || "") + (a.pop ? ", " + a.pop.toLocaleString("sv-SE") + " inv." : "") + " (" + a.land + ")\n" + a.lat.toFixed(3) + "N " + a.lon.toFixed(3) + "E" +
  (typeof terrJamfor === "function" ? "\n" + terrJamfor(a.lat, a.lon, NaN) : "") + "\nKälla: GeoNames";

// ---------- Sök ----------
let geoRing = null;
function geoSok(q) {
  const s = geoNorm(q.trim()); if (s.length < 2 || !GEO.namn) return [];
  const ut = [], borjar = [], innehaller = [];
  for (const a of GEO.namn) { if (a.s.startsWith(s)) borjar.push(a); else if (s.length >= 3 && a.s.includes(s)) innehaller.push(a); if (borjar.length >= 12) break; }
  return [...borjar, ...innehaller].slice(0, 12);
}
function geoGaTill(a) {
  const w = Math.min(vb.w, a.k === "h" ? 120 : 60), asp = typeof kartAspekt === "function" ? kartAspekt() : KY / KX;
  satVb(a.x - w / 2, a.y - w * asp / 2, w);
  const g = $("kGeoData"); if (geoRing) geoRing.remove();
  geoRing = el("g", { class: "geoRing", style: "pointer-events:none" });
  geoRing.appendChild(el("circle", { cx: a.x, cy: a.y, r: 3, fill: "none", stroke: "#dc2626", "stroke-width": 2.5, "vector-effect": "non-scaling-stroke" }));
  geoRing.appendChild(el("circle", { cx: a.x, cy: a.y, r: 6, fill: "none", stroke: "#dc2626", "stroke-width": 1.2, opacity: 0.6, "vector-effect": "non-scaling-stroke" }));
  g.appendChild(geoRing); setTimeout(() => { if (geoRing) { geoRing.remove(); geoRing = null; } }, 15000);
  $("kartPos").textContent = a.n + ": " + a.lat.toFixed(3) + "N " + a.lon.toFixed(3) + "E";
}
(function geoInit() {
  const svg = $("karta"), k = $("geoKnapp"), m = $("geoMeny"); if (!svg || !k || !m) return;
  // lagret ovanpå fälten och terrängen, under markeringar och ritade linjer
  const g = el("g", { id: "kGeoData" }); $("kOmraden").before(g);
  for (const L of GEO_LAGER) {
    const lb = document.createElement("label"), cb = document.createElement("input"), pr = document.createElement("i");
    cb.type = "checkbox"; cb.checked = GEO.pa.includes(L.id); pr.className = "omrprick"; pr.style.borderColor = L.farg;
    cb.addEventListener("change", () => { GEO.pa = GEO.pa.filter(x => x !== L.id); if (cb.checked) GEO.pa.push(L.id);
      lagra("mt:geo", JSON.stringify(GEO.pa)); k.setAttribute("aria-pressed", String(GEO.pa.length > 0)); geoRita(); });
    lb.append(cb, pr, L.namn); m.appendChild(lb);
  }
  // 16/12 (Jakob): krysset på etiketten "Geodata" i lagerraden släcker alla geodatalager
  window.geoAllaAv = () => { for (const cb of m.querySelectorAll("input[type=checkbox]")) cb.checked = false; GEO.pa = []; lagra("mt:geo", "[]"); k.setAttribute("aria-pressed", "false"); m.hidden = true; geoRita(); };
  const not = document.createElement("div"); not.className = "dim";
  not.textContent = "Fler namn syns när man zoomar in. Hovra över en linje eller ett namn för namnet. Sjöar, vattendrag, öar och vikar finns i sökrutan. Källor: GeoNames (CC BY 4.0), Natural Earth (public domain), Lantmäteriet Topografi 250/1M (CC0).";
  m.appendChild(not);
  k.setAttribute("aria-pressed", String(GEO.pa.length > 0));
  k.addEventListener("click", ev => { ev.stopPropagation(); m.hidden = !m.hidden; });
  document.addEventListener("click", ev => { if (!m.hidden && !m.contains(ev.target) && ev.target !== k) m.hidden = true; });
  if (GEO.pa.length) geoRita();
  // 16/12: utzoomat (mer än ca 600 km brett) döljs småvägar, kommungränser och vattendrag - annars blir kartan grå
  const utz = () => g.classList.toggle("geoUt", vb.w > 240); utz();
  new MutationObserver(utz).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  setInterval(() => { if (!GEO.pa.some(x => x === "orter" || x === "ovrigt" || x === "lmnamn")) return;
    const n = [vb.x, vb.y, vb.w].map(Math.round).join(",") + GEO.pa.join(); if (n !== geoEtikNyckel) { geoEtikNyckel = n; geoEtiketter(); } }, 600);
  // sökrutan
  const inp = $("geoSok"), lista = $("geoTraff"); if (!inp || !lista) return;
  let val = [], akt = -1;
  const visa = () => { lista.textContent = ""; lista.hidden = !val.length;
    val.forEach((a, i) => { const li = document.createElement("li"); li.textContent = a.n; const sp = document.createElement("span"); sp.className = "dim";
      sp.textContent = " " + (GEO_KOD[a.k] || "") + (a.pop ? ", " + a.pop.toLocaleString("sv-SE") + " inv." : "") + " · " + a.land; li.appendChild(sp);
      if (i === akt) li.className = "akt"; li.addEventListener("mousedown", ev => { ev.preventDefault(); valj(a); }); lista.appendChild(li); }); };
  const valj = a => { inp.value = a.n; val = []; visa(); inp.blur(); geoGaTill(a); };
  inp.addEventListener("focus", () => { geoNamn().catch(() => { inp.placeholder = "Kunde inte ladda namnen"; }); });
  inp.addEventListener("input", async () => { try { await geoNamn(); } catch (e) { return; } val = geoSok(inp.value); akt = val.length ? 0 : -1; visa(); });
  inp.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" && val.length) { akt = (akt + 1) % val.length; visa(); e.preventDefault(); }
    else if (e.key === "ArrowUp" && val.length) { akt = (akt - 1 + val.length) % val.length; visa(); e.preventDefault(); }
    else if (e.key === "Enter" && val[akt]) { valj(val[akt]); e.preventDefault(); }
    else if (e.key === "Escape") { val = []; visa(); inp.blur(); }
  });
  inp.addEventListener("blur", () => setTimeout(() => { val = []; visa(); }, 150));
})();
