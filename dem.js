// ===================================================================
//  VERKLIG TERRÄNG I SNITTEN (NYTT 16/12, Jakob "Kör alt. 1")
// ===================================================================
// Knappen "Verklig terräng" i Fjällvinds tvärsnitt och i Strålgång (strålar + PE): en grön linje med den verkliga
// markhöjden ovanpå modellens terräng (MEPS 2,5 km), så att skillnaden syns. Höjderna: Copernicus DEM GLO-90 (90 m,
// ESA/Copernicus) via Open-Meteos höjd-API, genom mellanservern /dem (sparas 30 dygn). Punkt var ca 0,5 km längs linjen.
// OBS: Copernicus DEM är en ytmodell - skog och hus kan ge några meter extra (betyder inget i fjällen).
const DEM_URL = "https://modelltittaren.metvyer.workers.dev/dem";
const DEM = { pa: lasa("mt:dem") === "pa", c: new Map() };
// 17/12 (Jakob "kör 1-3"): i Sverige Lantmäteriets Markhöjdmodell grid 50+ (50 m, CC0) - mellanservern väljer själv och
// svarar k = "L"/"O" per punkt. Utanför Sverige (eller där LM saknas) Copernicus som förut. Tätare punkter: var 100:e m.
const DEM_KALLA_LM = "Lantmäteriet, Markhöjdmodell grid 50+ (CC0)", DEM_KALLA_OM = "Copernicus DEM GLO-90 (© DLR/Airbus, ESA Copernicus) via Open-Meteo";
let DEM_KALLA = "Verklig terräng: " + DEM_KALLA_LM + " i Sverige, annars " + DEM_KALLA_OM;
DEM.k = new Map();   // punkt -> "L"/"O"
function demKallaFor(ll) { let L = 0, O = 0; for (const q of ll) { const k = DEM.k.get(q[0].toFixed(4) + "," + q[1].toFixed(4)); if (k === "L") L++; else if (k === "O") O++; }
  return "Verklig terräng: " + (L && O ? DEM_KALLA_LM + " (Sverige) och " + DEM_KALLA_OM : L ? DEM_KALLA_LM : DEM_KALLA_OM); }

// [[lat, lon], ...] -> höjder (m), NaN där det inte gick
async function demHojder(ll) {
  const ut = new Array(ll.length).fill(NaN), saknas = [];
  ll.forEach((q, i) => { const k = q[0].toFixed(4) + "," + q[1].toFixed(4); if (DEM.c.has(k)) ut[i] = DEM.c.get(k); else saknas.push([i, k]); });
  const delar = []; for (let j = 0; j < saknas.length; j += 100) delar.push(saknas.slice(j, j + 100));
  // 16/12 (felrapport 31: västra delen saknades): Open-Meteo svarar 429 (för många anrop) när alla delar frågas samtidigt.
  // Nu två delar åt gången, och en del som misslyckas provas om upp till 4 gånger med 3, 6, 9, 12 s paus. Högst 300 punkter per linje (steget växer på långa linjer).
  const enDel = async del => { for (let f = 0; f < 5; f++) {
    if (f) await new Promise(r => setTimeout(r, 3000 * f));
    try { const r = await fetch(DEM_URL + "?p=" + del.map(d => d[1]).join(";"), { signal: AbortSignal.timeout(30000) }); const js = r.ok ? await r.json() : null;
      if (js && Array.isArray(js.e)) { del.forEach((d, k) => { const v = js.e[k]; if (typeof v === "number" && isFinite(v)) { DEM.c.set(d[1], v); DEM.k.set(d[1], (js.k || "")[k] || "O"); ut[d[0]] = v; } }); return; } } catch (e) {} } };
  let nasta = 0; const arb = async () => { while (nasta < delar.length) await enDel(delar[nasta++]); };
  await Promise.all([arb(), arb()]);
  return ut;
}
// punkter längs en linje i MEPS-rutnätet (fx, fy) -> [{ f (0-1), lat, lon }] var ca steg km
function demLangs(fa, fb, km, steg = 0.1) {
  const n = Math.max(2, Math.min(1200, Math.round(km / steg) + 1)), ut = [];   // 17/12: var 100:e m, högst 1200 punkter
  for (let i = 0; i < n; i++) { const f = i / (n - 1), ll = franRuta(fa[0] + (fb[0] - fa[0]) * f, fa[1] + (fb[1] - fa[1]) * f); ut.push({ f, lat: ll.lat, lon: ll.lon }); }
  return ut;
}
// knappen (samma val i alla snitt, sparas)
function demKnapp(efter) {
  const b = document.createElement("button"); b.type = "button"; b.className = "sek liten demKnapp";
  b.title = "Visa den verkliga markhöjden (grön linje) ovanpå modellens terräng (MEPS 2,5 km) – " + DEM_KALLA;
  b._satt = () => { b.textContent = "Verklig terräng: " + (DEM.pa ? "på" : "av"); b.setAttribute("aria-pressed", String(DEM.pa)); }; b._satt();
  b.addEventListener("click", () => { DEM.pa = !DEM.pa; lagra("mt:dem", DEM.pa ? "pa" : "av"); document.querySelectorAll(".demKnapp").forEach(x => x._satt && x._satt()); efter(); });
  return b;
}
// grön linje i ett SVG: pts = [[x, y], ...] i SVG:ets koordinater (NaN hoppas över), klipp = id för clipPath eller ""
function demRita(svg, pts, klipp, titel) {
  let d = "", ny = true; for (const [x, y] of pts) { if (!isFinite(y)) { ny = true; continue; } d += (ny ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1); ny = false; }
  if (!d) return null;
  const g = el("g", { class: "demLinje", "pointer-events": "none" }); if (klipp) g.setAttribute("clip-path", "url(#" + klipp + ")");
  g.appendChild(el("path", { d, fill: "none", stroke: "#fff", "stroke-width": 3.6, "stroke-linejoin": "round", opacity: 0.9 }));
  g.appendChild(el("path", { d, fill: "none", stroke: "#15803d", "stroke-width": 1.8, "stroke-linejoin": "round" }));
  if (titel) g.appendChild(el("title", {}, titel));
  svg.appendChild(g); return g;
}
// höjden vid andel f längs linjen ur en lista [{f, h}]
function demVid(L, f) { if (!L || !L.length) return NaN; let i = 0; while (i + 2 < L.length && L[i + 1].f < f) i++; const a = L[i], b = L[i + 1] || a; if (!isFinite(a.h) || !isFinite(b.h)) return isFinite(a.h) ? a.h : b.h;
  return b.f > a.f ? a.h + (b.h - a.h) * (f - a.f) / (b.f - a.f) : a.h; }
