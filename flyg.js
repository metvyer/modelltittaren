// flyg.js - 17/12 (Jakob "Kör"): BRYTPUNKTER OCH RADIOFYRAR ur AIP Sverige, LFV:s öppna karttjänst (daim.lfv.se, WFS, CC BY 4.0).
// Femställiga brytpunkter (5LNC, lagret DNPT), procedurpunkter (WPT, sifferkoder som KS702), NDB, DME och VOR.
// Hämtas direkt i webbläsaren (LFV tillåter CORS) och sparas ett dygn i webbläsaren - LFV uppdaterar per AIRAC (ca 28 dagar).
// - Sökrutan "Sök plats": punkterna läggs till bland orterna (t.ex. MAKUR -> "Brytpunkt (5LNC) · AIP Sverige").
// - Geodata-menyn: tre kryssrutor (brytpunkter, radiofyrar, procedurpunkter) ritar symboler; namn när man zoomat in.
// Inte för navigering. LFV ansvarar inte för tjänstens tillgänglighet eller kvalitet.
const FP_WFS = "https://daim.lfv.se/geoserver/mais/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=mais:";
const FP_LAGER = ["DNPT", "WPT", "NDB", "DME", "VOR"];
const FP_TYP = { DNPT: "Brytpunkt (5LNC)", WPT: "Procedurpunkt (RNAV)", NDB: "NDB (radiofyr)", DME: "DME", VOR: "VOR" };
const FP_KALLA = "LFV, AIP Sverige (daim.lfv.se), CC BY 4.0 – inte för navigering";
const FP_VAL = [["bryt", "✈ Brytpunkter (5LNC)", ["DNPT"]], ["fyr", "✈ Radiofyrar (NDB, DME, VOR)", ["NDB", "DME", "VOR"]], ["proc", "✈ Procedurpunkter (RNAV)", ["WPT"]]];
const FP = { lista: null, lofte: null, pa: (() => { try { return JSON.parse(lasa("mt:fp") || "[]"); } catch (e) { return []; } })(), iNamn: false };

function fpLadda() {
  if (FP.lista) return Promise.resolve(FP.lista);
  if (!FP.lofte) FP.lofte = (async () => {
    try { const c = JSON.parse(localStorage.getItem("mt:fpCache") || "null"); if (c && Date.now() - c.t < 24 * 3600e3 && c.l && c.l.length) return (FP.lista = c.l); } catch (e) {}
    const ut = [];
    await Promise.all(FP_LAGER.map(async L => {
      const r = await fetch(FP_WFS + L); if (!r.ok) throw new Error("LFV " + L + " " + r.status); const j = await r.json();
      for (const f of j.features || []) { const p = f.properties || {}, g = f.geometry && f.geometry.coordinates; if (!g || !isFinite(g[0]) || !p.NAMEOFPOINT) continue;
        ut.push({ n: String(p.NAMEOFPOINT), t: L, lat: +g[1].toFixed(5), lon: +g[0].toFixed(5), ort: p.LOCATION || "", fr: p.FREQ || "", ad: p.POSITIONINDICATOR || "" }); }
    }));
    ut.sort((a, b) => a.n < b.n ? -1 : 1);
    try { localStorage.setItem("mt:fpCache", JSON.stringify({ t: Date.now(), l: ut })); } catch (e) {}
    return (FP.lista = ut);
  })().catch(e => { FP.lofte = null; throw e; });
  return FP.lofte;
}
const fpText = p => p.n + "\n" + FP_TYP[p.t] + (p.ort ? " · " + p.ort : "") + (p.fr ? " · " + String(p.fr).trim() : "") + (p.ad && p.ad !== "ESAA" ? " · " + p.ad : "") +
  "\n" + p.lat.toFixed(4) + "N " + p.lon.toFixed(4) + "E\nKälla: " + FP_KALLA;

// ---------- sökrutan: punkterna läggs till bland GeoNames-namnen ----------
for (const [k, t] of Object.entries(FP_TYP)) GEO_KOD["fp" + k] = t;
const fpGeoNamn = geoNamn;
geoNamn = () => fpGeoNamn().then(async n => {
  try { await fpLadda(); } catch (e) { return n; }
  if (!FP.iNamn && GEO.namn) { FP.iNamn = true;
    for (const p of FP.lista) { const k = tillKarta(p.lat, p.lon); GEO.namn.push({ n: p.n, s: geoNorm(p.n), k: "fp" + p.t, land: "AIP Sverige", lat: p.lat, lon: p.lon, x: k.x, y: k.y, pop: 0 }); } }
  return n;
});

// ---------- kartlagret ----------
function fpRita() {
  let g = $("kFlyg"); if (!g) { g = el("g", { id: "kFlyg" }); const gd = $("kGeoData"); (gd || $("kOmraden")).after(g); }
  g.textContent = ""; const typer = new Set(FP_VAL.filter(v => FP.pa.includes(v[0])).flatMap(v => v[2])); if (!typer.size) return;
  if (!FP.lista) { fpLadda().then(fpRita).catch(() => { $("kartPos").textContent = "Kunde inte hämta punkterna från LFV."; }); return; }
  const s = vb.w / Math.max(300, $("karta").clientWidth), r = 4.2 * s, fs = 10 * s, namn = vb.w < 150, x0 = vb.x - 5, x1 = vb.x + vb.w + 5, y0 = vb.y - 5, y1 = vb.y + vb.h + 5;
  FP.lista.forEach((p, i) => {
    if (!typer.has(p.t) || (p.t === "WPT" && vb.w > 90)) return;   // procedurpunkterna först inzoomat (tätt runt flygplatserna)
    const k = tillKarta(p.lat, p.lon); if (k.x < x0 || k.x > x1 || k.y < y0 || k.y > y1) return;
    const c = el("g", { transform: "translate(" + k.x.toFixed(2) + "," + k.y.toFixed(2) + ")", "data-fp": i, style: "cursor:default" }), f = p.t === "WPT" ? "#7c3aed" : p.t === "DNPT" ? "#0f172a" : "#b45309";
    if (p.t === "DNPT" || p.t === "WPT") c.appendChild(el("path", { d: "M0," + (-r) + "L" + (r * 0.87) + "," + (r * 0.5) + "L" + (-r * 0.87) + "," + (r * 0.5) + "Z", fill: p.t === "WPT" ? "none" : "#fff", stroke: f, "stroke-width": s * 1.4 }));
    else if (p.t === "NDB") { c.appendChild(el("circle", { r, fill: "none", stroke: f, "stroke-width": s * 1.2, "stroke-dasharray": (s * 1.2) + " " + (s * 1.2) })); c.appendChild(el("circle", { r: r * 0.3, fill: f })); }
    else { c.appendChild(el("rect", { x: -r * 0.8, y: -r * 0.8, width: r * 1.6, height: r * 1.6, fill: "#fff", stroke: f, "stroke-width": s * 1.3 })); if (p.t === "VOR") c.appendChild(el("circle", { r: r * 0.3, fill: f })); }
    if (namn) c.appendChild(el("text", { x: r * 1.2, y: -r * 0.6, "font-size": fs, "font-weight": 600, fill: f, stroke: "#fff", "stroke-width": fs * 0.25, "paint-order": "stroke" }, p.n));
    g.appendChild(c);
  });
}
function fpTips(e) {
  if (!FP.lista || e.pointerType === "touch") return false;
  const m = e.target && e.target.closest ? e.target.closest("[data-fp]") : null; if (!m) return false;
  const p = FP.lista[+m.dataset.fp]; if (!p) return false; visaKTips(fpText(p), e.clientX + 14, e.clientY + 14); return true;
}
(function fpInit() {
  const m = $("geoMeny"), svg = $("karta"); if (!m || !svg) return;
  const ram = document.createElement("div"); ram.style.cssText = "border-top:1px solid var(--line);margin-top:4px;padding-top:4px";
  for (const [id, txt] of FP_VAL) { const lb = document.createElement("label"), cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = FP.pa.includes(id);
    cb.addEventListener("change", () => { FP.pa = FP.pa.filter(x => x !== id); if (cb.checked) FP.pa.push(id); lagra("mt:fp", JSON.stringify(FP.pa)); fpRita();
      const k = $("geoKnapp"); if (k && cb.checked) k.setAttribute("aria-pressed", "true"); });
    lb.append(cb, " " + txt); ram.appendChild(lb); }
  const not = document.createElement("div"); not.className = "dim"; not.textContent = "Punkterna finns också i sökrutan (t.ex. MAKUR). Källa: " + FP_KALLA + ".";
  ram.appendChild(not); const sista = m.querySelector(".dim"); sista ? sista.before(ram) : m.appendChild(ram);
  let t = 0; new MutationObserver(() => { if (!FP.pa.length) return; clearTimeout(t); t = setTimeout(fpRita, 200); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  const ga = window.geoAllaAv; window.geoAllaAv = () => { if (ga) ga(); FP.pa = []; lagra("mt:fp", "[]"); fpRita(); };   // krysset på Geodata släcker även punkterna
  if (FP.pa.length) fpRita();
})();
