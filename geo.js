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
  if (GEO.pa.includes("orter") || GEO.pa.includes("ovrigt")) { try { await geoOrter(); } catch (e) { return; } geoEtiketter(); }
}
// Namnen: bara de som får plats i vyn, viktigast först, inga överlapp. Ritas om vid zoom/flytt.
let geoEtikNyckel = "";
function geoEtiketter() {
  const g = $("kGeoData"); if (!g || !GEO.orter) return;
  g.querySelectorAll(".geoetik").forEach(e => e.remove());
  const visaO = GEO.pa.includes("orter"), visaA = GEO.pa.includes("ovrigt"); if (!visaO && !visaA) return;
  const rekt = $("karta").getBoundingClientRect(); if (!rekt.width) return;
  const ppu = rekt.width / vb.w, fs = 11 / ppu, max = 90, satta = [], gg = el("g", { class: "geoetik" });
  for (const [ix, a] of GEO.orter.entries()) {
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
  g.appendChild(gg);
}
// ---------- Hovring ----------
function geoTips(e) {
  if (!GEO.pa.length || e.pointerType === "touch") return false;
  const m = e.target && e.target.closest ? e.target.closest("[data-gl],[data-gn]") : null; if (!m) return false;
  let t = "";
  if (m.dataset.gn !== undefined && GEO.orter) { const a = GEO.orter[+m.dataset.gn]; if (a) t = geoText(a); }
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
  const not = document.createElement("div"); not.className = "dim";
  not.textContent = "Fler namn syns när man zoomar in. Hovra över en linje eller ett namn för namnet. Sjöar, vattendrag, öar och vikar finns i sökrutan. Källor: GeoNames (CC BY 4.0), Natural Earth (public domain).";
  m.appendChild(not);
  k.setAttribute("aria-pressed", String(GEO.pa.length > 0));
  k.addEventListener("click", ev => { ev.stopPropagation(); m.hidden = !m.hidden; });
  document.addEventListener("click", ev => { if (!m.hidden && !m.contains(ev.target) && ev.target !== k) m.hidden = true; });
  if (GEO.pa.length) geoRita();
  setInterval(() => { if (!GEO.pa.some(x => x === "orter" || x === "ovrigt") || !GEO.orter) return;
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
