// vc.js - 19/12 (Jakob "Kör"): MET Norways VERTIKALSNITT-FIL (vc) i Profil och som kartlager.
// meps_det_vc_2_5km_<dtg>.ncml har hela profilen (T, q, vind, molnmängd per nivå, marktryck) i 37 370 punkter längs
// ca 800 fasta linjer (breddgrader, varannan längdgrad, flygplatslinjer). Ur den går en punkts nivåer på några sekunder
// i stället för en halv minut eller mer ur hela modellytan. Molnvatten, graupel, tryckytor och ytfält finns inte i vc -
// de hämtas som förut ur klickad ruta (molnvattnet bara när Isbildning, Molnvatten eller Lyftkurva är tänd).
// Punktlistan (vc_punkter.bin), VC_FIL, VC_MAX_KM och vcNarmast finns i led.js.
const VC = { pa: lasa("mt:vcLinjer") === "ja", linjer: null, punkter: "", enstaka: [], koll: new Map() };

// Rätt vc-punkt för Profil: närmaste inom VC_MAX_KM från rutans mittpunkt, kontrollerad mot körningens vc-fil
// (filens lat/lon för punkten) - en gång per körning och punkt. null = hämta som förut.
async function vcForPunkt(dtg, iy, ix) {
  if (typeof vcNarmast !== "function") return null;
  const ll = franRuta(ix, iy); let vc = null;
  try { vc = await vcNarmast(ll.lat, ll.lon); } catch (e) { return null; }
  if (!vc || vc.km > VC_MAX_KM) return null;
  const k = dtg + ":" + vc.i; if (VC.koll.has(k)) return VC.koll.get(k) ? vc : null;
  let ok = false;
  try { const res = await hamta(BAS + VC_FIL(dtg) + ".ascii?" + enc("latitude[0][" + vc.i + "],longitude[0][" + vc.i + "]"), true, false, 0);
    if (res.st === 200) { const d = tolka(res.txt); ok = !!(d.latitude && Math.abs(d.latitude[0] - vc.lat) < 0.01 && Math.abs(d.longitude[0] - vc.lon) < 0.01); } } catch (e) {}
  VC.koll.set(k, ok); return ok ? vc : null;
}
const vcText = vc => "Modellnivåerna ur met.no:s vertikalsnitt (vc), punkt " + vc.km.toFixed(1).replace(".", ",") + " km från rutan – ytvärdena i rutan.";

// ---------- kartlagret: tunna linjer där vc finns ----------
async function vcLinjer() {
  if (VC.linjer) return VC.linjer;
  await vcNarmast(60, 18);   // laddar punktlistan (vcPkt i led.js)
  // punkterna i filordning; mer än 4 km till nästa = ny linje. Var 3:e punkt plus linjens första och sista räcker (snitten är raka).
  const P = vcPkt, n = P.length / 2, ut = []; let lin = [];
  const km = (i, j) => Math.hypot(P[2 * j] - P[2 * i], (P[2 * j + 1] - P[2 * i + 1]) * Math.cos(P[2 * i] * Math.PI / 180)) * 111.2;
  for (let i = 0; i < n; i++) {
    const bryt = i === n - 1 || km(i, i + 1) > 4;
    if (!lin.length || bryt || i % 3 === 0) { const k = tillKarta(P[2 * i], P[2 * i + 1]); lin.push([k.x, k.y]); }
    if (bryt) { if (lin.length > 1) ut.push(lin); else if (lin.length === 1) VC.enstaka.push(lin[0]); lin = []; }   // 19/12: enstaka punkter (flygplatser, orter som RIGA, VISBY)
  }
  VC.punkter = VC.enstaka.map(p => "M" + p[0].toFixed(1) + "," + p[1].toFixed(1) + "l0.01,0").join("");
  VC.linjer = ut.map(l => "M" + l.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join("L")).join("");
  return VC.linjer;
}
async function vcRita() {
  let g = $("kVc"); if (!g) { g = el("g", { id: "kVc", "pointer-events": "none" }); const gd = $("kGeoData"); (gd || $("kOmraden")).after(g); }
  g.textContent = ""; if (!VC.pa) return;
  let d; try { d = await vcLinjer(); } catch (e) { $("kartPos").textContent = "Kunde inte läsa vc-punkterna."; return; }
  if (!VC.pa) return;
  g.textContent = ""; g.appendChild(el("path", { d, fill: "none", stroke: "#7c3aed", "stroke-opacity": 0.45, "stroke-width": 1.2, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" }));
  // 19/12 (Jakob, Riga): met.no:s vc-"snitt" som bara är EN punkt (ca 580: flygplatser och orter) - lila prickar
  if (VC.punkter) g.appendChild(el("path", { d: VC.punkter, fill: "none", stroke: "#7c3aed", "stroke-opacity": 0.75, "stroke-width": 5, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" }));
}
// Utan väntan (hovring): närmaste vc-punkt, eller null om punktlistan inte är laddad än (den laddas då i bakgrunden)
let vcLaddas = false;
function vcNarmastNu(lat, lon) {
  if (!vcPkt) { if (!vcLaddas) { vcLaddas = true; vcNarmast(lat, lon).catch(() => {}); } return null; }
  const kx = Math.cos(lat * Math.PI / 180); let bi = -1, bd = Infinity;
  for (let i = 0; i < vcPkt.length; i += 2) { const dy = vcPkt[i] - lat; if (dy > 0.15 || dy < -0.15) continue; const dx = (vcPkt[i + 1] - lon) * kx, d = dy * dy + dx * dx; if (d < bd) { bd = d; bi = i / 2; } }
  return bi < 0 ? null : { i: bi, km: Math.sqrt(bd) * 111.2, lat: vcPkt[2 * bi], lon: vcPkt[2 * bi + 1] };
}
// Koordinatraden: avstånd till närmaste vc-punkt när lagret är tänt (ritas av kartans pointermove)
let vcHovSen = { k: "", txt: "" };
function vcHover(lat, lon) {
  if (!VC.pa || !vcPkt) return "";
  const nyck = lat.toFixed(3) + "," + lon.toFixed(3); if (nyck === vcHovSen.k) return vcHovSen.txt; vcHovSen.k = nyck;
  const kx = Math.cos(lat * Math.PI / 180); let bd = Infinity;
  for (let i = 0; i < vcPkt.length; i += 2) { const dy = vcPkt[i] - lat; if (dy > 0.3 || dy < -0.3) continue; const dx = (vcPkt[i + 1] - lon) * kx, d = dy * dy + dx * dx; if (d < bd) bd = d; }
  const km = Math.sqrt(bd) * 111.2;
  vcHovSen.txt = km <= VC_MAX_KM ? " · vc-snitt " + km.toFixed(1).replace(".", ",") + " km – snabb profil" : km < 30 ? " · vc-snitt " + km.toFixed(0) + " km bort" : "";
  return vcHovSen.txt;
}
// 19/12 (Jakob "Kör 1"): egen knapp i Lager-listan direkt under Förhämtat (båda svarar på "var går det snabbt?")
(function vcInit() {
  const b = $("vcKnapp"); if (!b) return;   // knappen finns i index.html (Lager-listan, egen rad och etikett med × via kartmeny.js)
  b.setAttribute("aria-pressed", String(VC.pa));
  b.addEventListener("click", () => { VC.pa = !VC.pa; lagra("mt:vcLinjer", VC.pa ? "ja" : "nej"); b.setAttribute("aria-pressed", String(VC.pa)); vcRita(); });
  // etikettens × i kartmenyn klickar på knappen - samma väg
  if (VC.pa) vcRita();
})();
