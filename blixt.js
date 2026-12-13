// blixt.js - NYTT 13/12 (Jakob "Kör"): BLIXTAR pa kartan (knappen "⚡ Blixt FMI" under Lager), observerade urladdningar
// fran Finlands meteorologiska institut (FMI oppna data, CC BY 4.0). FMI:s tjanst ger hela det nordiska natet,
// inte bara Finland (provat 10/7, 20/7 och 5/8 2026: Vastsverige, Skane, Baltikum, ner till ca 52 N).
// Webblasaren hamtar direkt fran opendata.fmi.fi (CORS oppet, ingen nyckel). Ett anrop for hela perioden forsta gangen,
// darefter bara de senaste minuterna var 5:e minut. 6 h en askdag = ca 40-200 kB.
//
// VILKEN TID: i Radar och Satellit foljer blixtarna bildens tid (de senaste X fore bilden som visas) - de gar med i loopen.
// I alla andra kartor galler de NU (de senaste X fore datorns klocka), inte kartans prognostid - som Vagvader och Observationer.
// Farg = alder inom den valda perioden (rod = nyast, sedan orange, gul, gra). + = urladdning mot mark, x = i moln.
// Ritas som fa stora banor (en per aldersklass), inte en figur per blixt - en askdag kan ha tiotusentals.
const BLIXT_URL = "https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::observations::lightning::multipointcoverage&parameters=peak_current,cloud_indicator,multiplicity";
const BLIXT_BBOX = "-10,50,45,75";            // lon V, lat S, lon O, lat N - storre an FMI:s tackning
const BLIXT_PERIODER = [[15, "15 min"], [60, "1 h"], [180, "3 h"], [360, "6 h"]];
const BLIXT_MAX_H = 12;                       // sa langt bak sparas/hamtas som mest (loop 6 h + period 6 h)
const BLIXT_OM_MS = 5 * 60e3;                 // ny hamtning av de senaste minuterna
const BLIXT_OVERLAPP_MS = 15 * 60e3;          // sa mycket hamtas om varje gang (sent inkomna urladdningar)
const BLIXT_FARG = ["#dc2626", "#f97316", "#facc15", "#d1d5db"];   // nyast -> aldst (fjardedelar av perioden)
const BLIXT_PX = 4.5;                         // symbolens halva storlek pa skarmen
const BLIXT_TRAFF_PX = 9;                     // sa nara maste muspekaren vara for att fa upp en blixt
let BX = { pa: lasa("mt:blixt") === "ja", per: +lasa("mt:blixtPer") || 60, data: [], fran: 0, till: 0, hamtad: 0, fel: "", pagar: false, tim: 0, proj: "", synliga: [], tref: 0, loop: false };
if (!BLIXT_PERIODER.some(p => p[0] === BX.per)) BX.per = 60;

function blixtTolka(xml) {   // -> [{t (ms), lat, lon, ka, moln, mult}]
  const ut = [], pos = [...xml.matchAll(/<gmlcov:positions>([\s\S]*?)<\/gmlcov:positions>/g)], val = [...xml.matchAll(/<gml:doubleOrNilReasonTupleList>([\s\S]*?)<\/gml:doubleOrNilReasonTupleList>/g)];
  for (let k = 0; k < pos.length; k++) {
    const P = pos[k][1].trim().split(/\s+/), V = val[k] ? val[k][1].trim().split(/\s+/) : [];
    for (let i = 0, j = 0; i + 2 < P.length; i += 3, j += 3) {
      const lat = +P[i], lon = +P[i + 1], t = +P[i + 2] * 1000;
      if (!isFinite(lat) || !isFinite(lon) || !isFinite(t)) continue;
      const ka = +V[j], moln = +V[j + 1], mult = +V[j + 2];
      ut.push({ t, lat, lon, ka: isFinite(ka) ? ka : null, moln: moln === 1, mult: isFinite(mult) ? mult : null });
    }
  }
  return ut;
}
const blixtIso = ms => new Date(ms).toISOString().slice(0, 19) + "Z";
function blixtLoop() {   // Radar/Satellit: bildens tid styr
  if (typeof lage === "undefined" || (lage !== "rad" && lage !== "sat") || typeof OBS === "undefined" || !OBS.ramar || !OBS.ramar.length) return null;
  const r = OBS.ramar[OBS.i]; if (!r || !isFinite(r.t)) return null;
  return { t: r.t, forst: OBS.ramar[0].t };
}
function blixtBehov() {   // fran vilken tid data behovs
  const nu = Date.now(), L = blixtLoop(), tidigast = L && isFinite(L.forst) ? Math.min(nu, L.forst) : nu;
  return Math.max(nu - BLIXT_MAX_H * 3600e3, tidigast - BX.per * 60e3);
}
async function blixtHamta(tvinga) {
  if (!BX.pa || BX.pagar) return;
  const nu = Date.now(), behov = blixtBehov();
  const allt = !BX.hamtad || behov < BX.fran - 60e3;                      // forsta gangen, eller langre period/loop an vi har
  if (!allt && !tvinga && nu - BX.hamtad < BLIXT_OM_MS) { blixtRita(); return; }
  const start = allt ? behov : Math.max(behov, BX.till - BLIXT_OVERLAPP_MS);
  BX.pagar = true; blixtKnapp();
  try {
    const r = await fetch(BLIXT_URL + "&bbox=" + BLIXT_BBOX + "&starttime=" + blixtIso(start) + "&endtime=" + blixtIso(nu), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const txt = await r.text();
    if (!/<wfs:FeatureCollection/.test(txt)) throw new Error("oväntat svar från FMI");
    const nya = blixtTolka(txt), golv = nu - (BLIXT_MAX_H * 3600e3 + 15 * 60e3);
    BX.data = (allt ? [] : BX.data.filter(b => b.t < start && b.t >= golv)).concat(nya).sort((a, b) => a.t - b.t);
    if (allt) BX.fran = start; BX.till = nu; BX.hamtad = nu; BX.fel = ""; BX.proj = "";
  } catch (e) { BX.fel = String(e && e.message || e); }
  BX.pagar = false; blixtRita();
}
function blixtProj() {   // kartlagen raknas en gang (om kartans projektion andras raknas de om)
  const p0 = tillKarta(60, 15), nyckel = p0.x.toFixed(2) + "," + p0.y.toFixed(2) + "," + BX.data.length + "," + BX.hamtad;
  if (nyckel === BX.proj) return;
  for (const b of BX.data) { const p = tillKarta(b.lat, b.lon); b.x = p.x; b.y = p.y; }
  BX.proj = nyckel;
}
function blixtRita() {
  const g = $("kBlixt"); if (!g) return; g.textContent = ""; BX.synliga = [];
  if (!BX.pa) { blixtKnapp(); return; }
  const L = blixtLoop(); BX.loop = !!L; BX.tref = L ? L.t : Date.now();
  const per = BX.per * 60e3, t0 = BX.tref - per, t1 = BX.tref;
  if (BX.data.length) {
    blixtProj();
    const svg = $("karta"), bw = svg && svg.getBoundingClientRect().width || 800, enh = (typeof vb !== "undefined" ? vb.w : 949) / bw;
    const s = BLIXT_PX * enh, m = s * 0.62, d = ["", "", "", ""];
    for (const b of BX.data) {
      if (b.t <= t0) continue; if (b.t > t1) break;
      if (!isFinite(b.x) || !isFinite(b.y)) continue;
      const kl = Math.min(3, Math.floor((t1 - b.t) / per * 4)), x = b.x.toFixed(1), y = b.y.toFixed(1);
      d[kl] += b.moln ? "M" + (b.x - m).toFixed(1) + " " + (b.y - m).toFixed(1) + "l" + (2 * m).toFixed(1) + " " + (2 * m).toFixed(1) + "M" + (b.x - m).toFixed(1) + " " + (b.y + m).toFixed(1) + "l" + (2 * m).toFixed(1) + " " + (-2 * m).toFixed(1)
        : "M" + (b.x - s).toFixed(1) + " " + y + "h" + (2 * s).toFixed(1) + "M" + x + " " + (b.y - s).toFixed(1) + "v" + (2 * s).toFixed(1);
      BX.synliga.push(b);
    }
    for (let kl = 3; kl >= 0; kl--) { if (!d[kl]) continue;   // aldst underst, nyast overst
      g.appendChild(el("path", { d: d[kl], fill: "none", stroke: "#111827", "stroke-width": 3.4, "stroke-linecap": "round", "vector-effect": "non-scaling-stroke", opacity: 0.85 }));
      g.appendChild(el("path", { d: d[kl], fill: "none", stroke: BLIXT_FARG[kl], "stroke-width": 1.7, "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" })); }
  }
  blixtKnapp();
}
const blixtKl = ms => { const d = new Date(ms); return p2(d.getUTCHours()) + p2(d.getUTCMinutes()); };
const blixtPerTxt = () => (BLIXT_PERIODER.find(p => p[0] === BX.per) || [0, BX.per + " min"])[1];
function blixtEtikett() {   // texten pa etiketten i kartraden (kartmeny.js)
  if (!BX.pa) return "⚡ Blixt FMI";
  if (BX.fel && !BX.hamtad) return "⚡ Blixt FMI: kunde inte hämtas";
  if (!BX.hamtad) return "⚡ Blixt FMI: hämtar …";
  return "⚡ Blixt FMI " + blixtPerTxt() + (BX.loop ? " före bilden" : "") + ": " + BX.synliga.length + " st";
}
function blixtKnapp() {
  const b = $("blixtKnapp"); if (!b) return;
  const sel = $("blixtPer"); if (sel) sel.hidden = !BX.pa;
  const lagesTxt = !BX.pa ? "" : BX.fel && !BX.hamtad ? "\nKunde inte hämta från FMI: " + BX.fel
    : !BX.hamtad ? "\nHämtar …"
    : "\n" + BX.synliga.length + " urladdningar " + blixtKl(BX.tref - BX.per * 60e3) + "–" + blixtKl(BX.tref) + "Z" + (BX.loop ? " (följer bildens tid)" : " (nu – inte kartans prognostid)") +
      ". Senast hämtat " + blixtKl(BX.hamtad) + "Z." + (BX.fel ? " Senaste försöket misslyckades: " + BX.fel : "");
  b.title = "Observerade blixtar (urladdningar) från det nordiska blixtlokaliseringsnätet, via FMI öppna data. + = mot mark, × = i moln. Färg = ålder inom perioden: röd nyast, sedan orange, gul, grå. " +
    "I Radar och Satellit följer de bildens tid, i övriga kartor gäller de nu (inte kartans prognostid). Hovra en blixt för tid och strömstyrka. (Knappen Blixtar i Radar/Satellit är något annat: MTG-satellitens blixtkamera som bild.) Källa: Finlands meteorologiska institut, CC BY 4.0." + lagesTxt;
  b.textContent = BX.pa && BX.hamtad ? "⚡ Blixt FMI · " + BX.synliga.length : "⚡ Blixt FMI";
  b.setAttribute("aria-pressed", String(BX.pa));   // satts alltid: kartmenyn lyssnar pa attributet och skriver om etiketten
}
function blixtNara(e) {   // narmaste synliga blixt under pekaren
  if (!BX.pa || !BX.synliga.length || typeof kartPunkt !== "function") return null;
  const p = kartPunkt(e), svg = $("karta"), bw = svg && svg.getBoundingClientRect().width || 800, enh = (typeof vb !== "undefined" ? vb.w : 949) / bw;
  const gr = BLIXT_TRAFF_PX * enh * (e.pointerType === "touch" ? 2 : 1); let bast = null, bd = gr * gr;
  for (let i = BX.synliga.length - 1; i >= 0; i--) { const b = BX.synliga[i], dx = b.x - p.x, dy = b.y - p.y, a = dx * dx + dy * dy; if (a < bd) { bd = a; bast = b; } }
  return bast;
}
function blixtTipsText(b) {
  const d = new Date(b.t), min = Math.round((BX.tref - b.t) / 60e3);
  return ["<b>⚡ Blixt " + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + ":" + p2(d.getUTCSeconds()) + "Z</b> <span style='color:#6b7280'>" + (min < 1 ? "under 1 min" : min + " min") + (BX.loop ? " före bilden" : " sedan") + "</span>",
    (b.moln ? "Urladdning i moln" : "Urladdning mot mark") + (b.ka !== null ? " · " + (b.ka < 0 ? "−" : "+") + Math.abs(b.ka) + " kA" : "") + (b.mult !== null && b.mult > 1 ? " · " + b.mult + " delurladdningar" : ""),
    b.lat.toFixed(2) + "°N " + b.lon.toFixed(2) + "°E",
    "<span style='color:#6b7280;font-size:11px'>Finlands meteorologiska institut (FMI), CC BY 4.0</span>"].join("\n");
}
// anropas fran kartTips och kartKlick i index.html
function blixtTips(e) { const b = blixtNara(e); if (!b) return false; visaKTips(blixtTipsText(b), e.clientX + 14, e.clientY + 14, true); return true; }
function blixtKlick(e) { if (e.pointerType !== "touch") return false; const b = blixtNara(e); if (!b) return false; visaKTips(blixtTipsText(b), (e.clientX || 20) + 14, (e.clientY || 20) + 14, true); return true; }
(function blixtInit() {
  const b = $("blixtKnapp"), sel = $("blixtPer"); if (!b) return;
  if (sel) { sel.innerHTML = BLIXT_PERIODER.map(p => '<option value="' + p[0] + '">' + p[1] + '</option>').join(""); sel.value = String(BX.per);
    sel.addEventListener("change", () => { BX.per = +sel.value || 60; lagra("mt:blixtPer", String(BX.per)); blixtHamta(); blixtRita(); }); }
  b.addEventListener("click", () => { BX.pa = !BX.pa; lagra("mt:blixt", BX.pa ? "ja" : ""); blixtRita(); if (BX.pa) blixtHamta(true); });
  const senare = ms => { clearTimeout(BX.tim); BX.tim = setTimeout(() => { if (!BX.pa) return; if (blixtBehov() < BX.fran - 60e3) blixtHamta(); else blixtRita(); }, ms); };
  setInterval(() => { if (BX.pa && !document.hidden) blixtHamta(); }, 60e3);   // hamtar bara om det gatt 5 min; ritar annars om (aldern andras)
  document.addEventListener("visibilitychange", () => { if (BX.pa && !document.hidden) blixtHamta(); });
  const svg = $("karta"); if (window.MutationObserver && svg) new MutationObserver(() => senare(250)).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  if (window.MutationObserver) new MutationObserver(() => senare(150)).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  const ot = $("obsTid"); if (ot && window.MutationObserver) new MutationObserver(() => { if (BX.pa && (lage === "rad" || lage === "sat")) senare(0); }).observe(ot, { childList: true, characterData: true, subtree: true });
  blixtKnapp(); if (BX.pa) setTimeout(() => blixtHamta(true), 1500);
})();
