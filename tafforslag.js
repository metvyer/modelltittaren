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
  if (typeof lage !== "undefined" && lage === "exp") { if (typeof expLage === "function") expLage("exp"); if (v === "taf" && !TF.datum.length) tfLaddaDatum(); if (v === "taf") teLadda(); }
}
// ===================================================================
//  14/12 (Jakob "Kör 2"): LÖPANDE TAF-FÖRSLAG FÖR ESDF. Skrivs av schemalagda uppdrag via verktyg/esdf_taf.py till
//  grenen esdf-taf (gallande.json, logg/<datum>.json, index.json) - läses härifrån direkt från GitHub (inte ur main, så
//  sidan inte behöver publiceras om varje halvtimme). Slutar 24/12. Den officiella TAF:en finns aldrig här.
// ===================================================================
const TE = { bas: "https://raw.githubusercontent.com/metvyer/modelltittaren/esdf-taf/", datum: [], val: "", logg: [], gall: null, t: 0, visaKoll: false };
async function teLas(fil) { try { const r = await fetch(TE.bas + fil + "?t=" + Math.floor(Date.now() / 120e3)); return r.ok ? await r.json() : null; } catch (e) { return null; } }
async function teLadda(tvinga) {
  const box = $("tfEsdf"); if (!box) return; if (!tvinga && Date.now() - TE.t < 120e3) return; TE.t = Date.now();
  const [idx, gall] = await Promise.all([teLas("index.json"), teLas("gallande.json")]);
  TE.datum = idx && idx.datum ? idx.datum.slice().sort().reverse() : []; TE.gall = gall; TE.kal = idx && idx.prob_kalibrering || null;
  if (!TE.val || !TE.datum.includes(TE.val)) TE.val = TE.datum[0] || "";
  TE.logg = TE.val ? (await teLas("logg/" + TE.val + ".json")) || [] : [];
  teRita();
}
function tePoang(p) {
  const q = p.utvardering && p.utvardering.poang; if (!q) return '<span class="karttips" style="margin-left:auto">ej utvärderad än</span>';
  if (!q.antal) return '<span class="karttips" style="margin-left:auto">gällde ' + tfEsc(q.gallde || "") + ' – ingen METAR under tiden</span>';
  return '<span class="karttips" style="margin-left:auto">gällde ' + tfEsc(q.gallde || "") + ' · ' + q.antal + ' METAR' + (q.amd_behov ? ' · <b style="color:#b91c1c">' + q.amd_behov + ' hade krävt AMD</b>' : ' · ingen AMD behövdes') + '</span><span class="tfPoang" style="margin-left:6px;background:' + tfFarg(q.total_proc) + '">' + q.total_proc + ' %</span>';
}
function teRita() {
  const box = $("tfEsdf"); box.textContent = "";
  if (!TE.gall && !TE.datum.length) { box.innerHTML = '<p class="karttips">Inget förslag än – det första kommer vid nästa hel eller halv timme.</p>'; return; }
  const g = TE.gall;
  if (g) { const d = document.createElement("div"); d.className = "tfKort";
    d.innerHTML = '<div class="tfHuvud" style="cursor:default"><b>Gäller nu</b> <span class="karttips">' + (g.typ === "AMD" ? "ändrad (AMD) " : "utfärdad ") + tfEsc(g.tid || "") + (g.korning ? " · MEPS " + tfEsc(g.korning) : "") + '</span></div><pre class="tfTaf">' + tfEsc(g.taf) + '</pre><div class="tfText">' + tfEsc(g.motivering || "").replace(/\n/g, "<br>") + '</div>';
    box.appendChild(d); }
  const rad = document.createElement("div"); rad.className = "pkontroller";
  rad.innerHTML = '<div class="falt"><label for="teDatum">Dygn (UTC)</label><select id="teDatum">' + TE.datum.map(d => '<option' + (d === TE.val ? " selected" : "") + '>' + d + '</option>').join("") + '</select></div>' +
    '<button class="sek liten" id="teKoll" aria-pressed="' + TE.visaKoll + '" title="Visa även halvtimmeskollarna som inte ledde till någon ändring">Visa kollar utan ändring</button><button class="sek liten" id="teOm">Läs om</button>';
  box.appendChild(rad);
  // 14/12 (Jakob): PROB följs upp över tid - PROB30 ska slå in ungefär var tredje gång, PROB40 lite oftare
  if (TE.kal && Object.keys(TE.kal).length) { const k = document.createElement("p"); k.className = "karttips";
    k.textContent = "Hur ofta grupperna slog in (alla dygn): " + Object.keys(TE.kal).sort().map(n => n + " " + TE.kal[n].slog_in + " av " + TE.kal[n].antal + (TE.kal[n].proc != null ? " (" + TE.kal[n].proc + " %)" : "")).join(" · ") + ". PROB30 bör ligga runt 30 %, PROB40 runt 40 %.";
    box.appendChild(k); }
  $("teDatum").addEventListener("change", async e => { TE.val = e.target.value; TE.logg = (await teLas("logg/" + TE.val + ".json")) || []; teRita(); });
  $("teKoll").addEventListener("click", () => { TE.visaKoll = !TE.visaKoll; teRita(); }); $("teOm").addEventListener("click", () => teLadda(true));
  const L = TE.logg.slice().reverse(), taf = L.filter(p => p.typ !== "KOLL"), koll = L.filter(p => p.typ === "KOLL");
  const pp = taf.map(p => p.utvardering && p.utvardering.poang && p.utvardering.poang.antal ? p.utvardering.poang.total_proc : null).filter(x => x != null);
  const s = document.createElement("p"); s.className = "karttips";
  s.textContent = TE.val + ": " + taf.filter(p => p.typ === "TAF").length + " TAF, " + taf.filter(p => p.typ === "AMD").length + " AMD, " + koll.length + " kollar utan ändring" + (pp.length ? " · snitt " + Math.round(pp.reduce((a, b) => a + b, 0) / pp.length) + " % (" + pp.length + " utvärderade)" : "") + ". Klicka på en rad för motiveringen.";
  box.appendChild(s);
  for (const p of L) {
    if (p.typ === "KOLL") { if (!TE.visaKoll) continue; const d = document.createElement("div"); d.className = "tfText"; d.style.cssText = "border-left:3px solid #cbd5e1;padding-left:8px;margin:3px 0";
      d.innerHTML = '<b>' + tfEsc(p.tid) + ' koll</b> – ' + tfEsc(p.motivering || "").replace(/\n/g, "<br>"); box.appendChild(d); continue; }
    const d = document.createElement("div"); d.className = "tfKort"; const q = p.utvardering && p.utvardering.poang, nyck = p.t;
    d.innerHTML = '<div class="tfHuvud"><b>' + (p.typ === "AMD" ? '<span style="color:#b45309">AMD</span>' : "TAF") + ' ' + tfEsc(p.tid) + '</b> <span class="karttips">' + tfEsc(p.period || "") + (p.korning ? " · MEPS " + tfEsc(p.korning) : "") + '</span>' + tePoang(p) + '</div><pre class="tfTaf">' + tfEsc(p.taf) + '</pre>';
    const mer = document.createElement("div"); mer.className = "tfMer"; mer.hidden = TE.oppen !== nyck;
    let h = '<div class="tfRub">Motivering</div><div class="tfText">' + tfEsc(p.motivering || "").replace(/\n/g, "<br>") + '</div>';
    if (q && q.antal) h += '<div class="tfRub">Mot METAR medan den gällde (' + q.antal + ' observationer)</div><div class="tfText">Sikt ' + q.sikt_proc + ' % · molntak ' + q.tak_proc + ' % · vind ' + q.vind_proc + ' % · väder ' + q.vader_proc + ' % · utan AMD-behov ' + q.amd_proc + ' %' +
        (q.total_traff != null ? '<br><span class="karttips">Poängen är viktad: en miss kostar mer ju fler klasser fel, mest när det blev sämre än TAF:en; en träff bara mot en PROB räknas 90 %. Ren träffandel ' + q.total_traff + ' %.</span>' : '') + '</div>' +
      ((q.grupper || []).length ? '<div class="tfText">TEMPO/PROB: ' + q.grupper.map(g => tfEsc(g.grupp) + (g.slog_in ? (g.nara ? ' – nära träff (i närheten/på väg)' : ' – slog in') : ' – <b>slog inte in</b>')).join(" · ") + (q.avdrag_grupper ? ' (avdrag ' + q.avdrag_grupper + ' procentenheter)' : '') + '</div>' : '') +
      ((q.amd || []).length ? '<pre class="tfTaf" style="font-size:11px">' + q.amd.map(x => tfEsc(x.metar) + "  ← AMD: " + x.skal.join(", ")).join("\n") + '</pre>' : '') +
      ((q.missar || []).length ? '<details><summary class="karttips">Missar (' + q.missar.length + ')</summary><pre class="tfTaf" style="font-size:11px">' + q.missar.map(x => tfEsc(x.metar) + "  ← " + x.miss.join(", ")).join("\n") + '</pre></details>' : '');
    mer.innerHTML = h; d.appendChild(mer);
    d.querySelector(".tfHuvud").addEventListener("click", () => { TE.oppen = TE.oppen === nyck ? "" : nyck; teRita(); });
    box.appendChild(d);
  }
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
