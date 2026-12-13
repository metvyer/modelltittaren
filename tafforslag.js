// ===================================================================
//  TAF-FÖRSLAG (NYTT 30/11, Jakob "Kör TAF-förslag") - visas överst i fliken Experiment
// ===================================================================
// Automatiskt genererade TAF-förslag 06-15Z för de 12 TAF-flygplatserna, gjorda varje morgon ca 04:30-05:15Z av schemalagda
// uppdrag ur underlaget i grenen taf-data (MEPS-ensemble, METAR, SMHI, VViS, radar/satellit, klimat). Utvärderas mot
// METAR efter 15Z (verktyg/taf_poang.py). Filer: taf/forslag/datum.json (lista med datum) och taf/forslag/<datum>/<ICAO>.json.
// Inte riktiga TAF - märks tydligt. Den officiella TAF:ens utvärdering är PRIVAT och finns inte här.
const TF = { datum: [], val: "", data: {}, oppen: "" };
const TF_FLYG = ["ESIB", "ESIA", "ESCF", "ESCM", "ESDF", "ESMV", "ESSA", "ESGG", "ESMS", "ESSV", "ESPA", "ESPE"];
const tfEsc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
async function tfLaddaDatum() {
  try { const r = await fetch("taf/forslag/datum.json?t=" + Date.now()); TF.datum = r.ok ? (await r.json()).datum || [] : []; } catch (e) { TF.datum = []; }
  TF.datum.sort().reverse(); const s = $("tfDatum"); s.textContent = "";
  if (!TF.datum.length) { s.add(new Option("Inga förslag än", "")); $("tfInnehall").textContent = "Första förslaget kommer nästa morgon ca 05Z."; return; }
  for (const d of TF.datum) s.add(new Option(d, d)); TF.val = TF.datum[0]; s.value = TF.val; tfLaddaDag();
}
async function tfLaddaDag() {
  const d = TF.val, box = $("tfInnehall"); box.textContent = "Läser …"; TF.data = {};
  await Promise.all(TF_FLYG.map(async k => { try { const r = await fetch("taf/forslag/" + d + "/" + k + ".json?t=" + Date.now()); if (r.ok) TF.data[k] = await r.json(); } catch (e) {} }));
  tfRita();
}
function tfFarg(p) { return p == null ? "#94a3b8" : p >= 85 ? "#16a34a" : p >= 70 ? "#ca8a04" : "#dc2626"; }
function tfRita() {
  const box = $("tfInnehall"); box.textContent = ""; const finns = TF_FLYG.filter(k => TF.data[k]);
  if (!finns.length) { box.textContent = "Inga förslag för " + TF.val + "."; return; }
  for (const k of finns) {
    const f = TF.data[k], u = f.utvardering, d = document.createElement("div"); d.className = "tfKort";
    const p = u && u.poang ? u.poang.total_proc : null;
    d.innerHTML = '<div class="tfHuvud"><b>' + tfEsc(k) + '</b> <span class="karttips">' + tfEsc(f.namn || "") + (f.korning ? " · MEPS " + tfEsc(f.korning) : "") + '</span>' +
      (p != null ? '<span class="tfPoang" style="background:' + tfFarg(p) + '">' + p + ' %</span>' : '<span class="karttips" style="margin-left:auto">ej utvärderad än</span>') + '</div>' +
      '<pre class="tfTaf">' + tfEsc(f.taf) + '</pre>';
    const mer = document.createElement("div"); mer.hidden = TF.oppen !== k; mer.className = "tfMer";
    let h = '<div class="tfRub">Motivering</div><div class="tfText">' + tfEsc(f.motivering || "").replace(/\n/g, "<br>") + '</div>';
    if (u) { const q = u.poang || {};
      h += '<div class="tfRub">Utvärdering mot METAR (' + (q.antal || 0) + ' observationer)</div><div class="tfText">Sikt ' + q.sikt_proc + ' % · molntak ' + q.tak_proc + ' % · vind ' + q.vind_proc + ' % · väder ' + q.vader_proc + ' %' +
        (q.tak_optimistisk || q.sikt_optimistisk ? ' · för optimistisk: tak ' + (q.tak_optimistisk || 0) + ', sikt ' + (q.sikt_optimistisk || 0) : '') +
        (q.tak_pessimistisk || q.sikt_pessimistisk ? ' · för pessimistisk: tak ' + (q.tak_pessimistisk || 0) + ', sikt ' + (q.sikt_pessimistisk || 0) : '') + '</div>' +
        (q.amd_proc != null ? '<div class="tfText" title="Civila ändringskriterier: tak 100/200/500/1000/1500 ft, sikt 150/350/600/800/1500/3000/5000 m, vind ±10 kt/60°/by 10 kt, FZ/TS/måttlig nederbörd. FEW/SCT räknas inte.">AMD-koll: ' + q.amd_proc + ' % av observationerna utan AMD-behov' + (q.amd_behov ? ' (' + q.amd_behov + ' hade krävt AMD)' : '') + '</div>' : '') +
        ((q.amd || []).length ? '<details><summary class="karttips">Hade krävt AMD (' + q.amd.length + ')</summary><pre class="tfTaf" style="font-size:11px">' + q.amd.map(x => tfEsc(x.metar) + "  ← " + x.skal.join(", ")).join("\n") + '</pre></details>' : '') +
        (u.kommentar ? '<div class="tfText">' + tfEsc(u.kommentar).replace(/\n/g, "<br>") + '</div>' : '') +
        ((q.missar || []).length ? '<details><summary class="karttips">Missar (' + q.missar.length + ')</summary><pre class="tfTaf" style="font-size:11px">' + q.missar.map(x => tfEsc(x.metar) + "  ← " + x.miss.join(", ")).join("\n") + '</pre></details>' : ''); }
    mer.innerHTML = h; d.appendChild(mer);
    d.querySelector(".tfHuvud").addEventListener("click", () => { TF.oppen = TF.oppen === k ? "" : k; tfRita(); });
    box.appendChild(d);
  }
  // sammanfattning för dagen
  const pp = finns.map(k => TF.data[k].utvardering && TF.data[k].utvardering.poang && TF.data[k].utvardering.poang.total_proc).filter(x => x != null);
  if (pp.length) { const s = document.createElement("p"); s.className = "karttips"; s.textContent = "Dagens snitt: " + Math.round(pp.reduce((a, b) => a + b, 0) / pp.length) + " % (" + pp.length + " flygplatser). Klicka på en flygplats för motivering och utvärdering."; box.prepend(s); }
}
// 30/11 (Jakob): Experiment delas i två val - TAF-förslag eller graupel. Valet sparas (mt:expVal).
// 13/12 (Jakob "Flytta graupel"): graupel är inte längre ett val i Experiment utan en egen flik "Graupel" under rubriken
// Konvektion i Mer ▾ (flikKonv). Tekniskt är det samma läge ("exp") - KONV_PA säger vilken av de två flikarna man står i,
// så all graupelkod (exp.js) är orörd. Experiment har kvar TAF-förslag och Lågväder.
let KONV_PA = lasa("mt:konv") === "1";
const tfExpVal = () => KONV_PA ? "graupel" : lasa("mt:expVal") === "lag" ? "lag" : "taf";   // 2/12: + lag = Lågväder
function tfVisaVal() {
  const v = tfExpVal(); $("expValTaf").setAttribute("aria-pressed", String(v === "taf")); $("expValGraupel").setAttribute("aria-pressed", String(v === "graupel"));
  $("tfRuta").hidden = v !== "taf"; $("expGraupel").hidden = v !== "graupel";
  if ($("expValLag")) { $("expValLag").setAttribute("aria-pressed", String(v === "lag")); $("expLag").hidden = v !== "lag"; }
  if ($("expValRad")) $("expValRad").style.display = KONV_PA ? "none" : "";   // 13/12: i fliken Graupel finns inget att välja
  if (typeof lagLage === "function") lagLage();
  if (typeof lage !== "undefined" && lage === "exp" && $("underrubrik")) $("underrubrik").textContent = KONV_PA ? "Konvektion · graupel i hela kolumnen (MEPS medlem 0, 2,5 km)" : "Experiment · TAF-förslag och lågväder";
  if (typeof lage !== "undefined" && lage === "exp") { if (typeof expLage === "function") expLage("exp"); if (v === "taf" && !TF.datum.length) tfLaddaDatum(); }
}
(function tfInit() {
  if ($("expValTaf")) { $("expValTaf").addEventListener("click", () => { lagra("mt:expVal", "taf"); tfVisaVal(); }); $("expValGraupel").addEventListener("click", () => { lagra("mt:expVal", "graupel"); tfVisaVal(); });
    if ($("expValLag")) $("expValLag").addEventListener("click", () => { lagra("mt:expVal", "lag"); tfVisaVal(); }); tfVisaVal(); }
  if (!$("tfDatum")) return;
  $("tfDatum").addEventListener("change", e => { TF.val = e.target.value; tfLaddaDag(); });
  $("flikExp").addEventListener("click", () => { KONV_PA = false; lagra("mt:konv", "0"); tfVisaVal(); if (!TF.datum.length) tfLaddaDatum(); });
  if ($("flikKonv")) $("flikKonv").addEventListener("click", () => { KONV_PA = true; lagra("mt:konv", "1"); if (typeof bytLage === "function") bytLage("exp"); tfVisaVal(); });   // 13/12: fliken Graupel (Konvektion)
  if (typeof lage !== "undefined" && lage === "exp") tfLaddaDatum();
})();
