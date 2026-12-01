// ===================================================================
//  POLÄRA SATELLITER (1/12, Jakob "Kör"): passager över vald punkt och bilder från NASA GIBS.
//  Banelement (TLE) för NOAA-20, NOAA-21, Suomi NPP och Aqua: GitHub (tle.yml) hämtar från CelesTrak var 6:e h
//  till R2 pol/tle.json, sidan läser via mellanservern /r2/pol/tle.json. Banorna räknas i webbläsaren med satellite.js (SGP4, lib/satellite.min.js, MIT). Ingen nyckel.
//  En passage "täcker" punkten när punkten ligger inom bildsvepet: VIIRS ±1500 km, MODIS ±1165 km från banan.
//  Bilderna i GIBS kommer normalt ca 3 h efter passagen (NRT). Suomi NPP saknar nya bilder sedan okt/nov 2026.
// ===================================================================
const POL_SVEP = { "NOAA-20": 1500, "NOAA-21": 1500, "Suomi NPP": 1500, "Aqua": 1165 };   // halva svepbredden, km
const POL_INSTR = { "NOAA-20": "VIIRS", "NOAA-21": "VIIRS", "Suomi NPP": "VIIRS (inga nya bilder)", "Aqua": "MODIS" };
const POL_FORDROJ_H = 3;   // ungefär när bilden finns i GIBS efter passagen
const POL = { tle: null, sat: [], lofte: null, valt: null, lista: [] };
const polRad = Math.PI / 180, R_JORD = 6371;
function polAvst(a1, o1, a2, o2) {   // storcirkel, km
  const d1 = (a2 - a1) * polRad, d2 = (o2 - o1) * polRad, h = Math.sin(d1 / 2) ** 2 + Math.cos(a1 * polRad) * Math.cos(a2 * polRad) * Math.sin(d2 / 2) ** 2;
  return 2 * R_JORD * Math.asin(Math.min(1, Math.sqrt(h)));
}
function polBaring(a1, o1, a2, o2) { const y = Math.sin((o2 - o1) * polRad) * Math.cos(a2 * polRad), x = Math.cos(a1 * polRad) * Math.sin(a2 * polRad) - Math.sin(a1 * polRad) * Math.cos(a2 * polRad) * Math.cos((o2 - o1) * polRad); return Math.atan2(y, x); }
function polDest(a, o, b, d) { const dr = d / R_JORD, a1 = a * polRad, o1 = o * polRad, a2 = Math.asin(Math.sin(a1) * Math.cos(dr) + Math.cos(a1) * Math.sin(dr) * Math.cos(b));
  return [a2 / polRad, (o1 + Math.atan2(Math.sin(b) * Math.sin(dr) * Math.cos(a1), Math.cos(dr) - Math.sin(a1) * Math.sin(a2))) / polRad]; }
// solens höjd (grader) vid lat/lon och tid - enkel formel (räcker för dag/natt/skymning)
function polSol(t, lat, lon) {
  const d = new Date(t), n = (t - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5, g = 2 * Math.PI / 365 * n;
  const dekl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const tim = d.getUTCHours() * 60 + d.getUTCMinutes() + eqt + 4 * lon, ha = (tim / 4 - 180) * polRad, la = lat * polRad;
  return Math.asin(Math.sin(la) * Math.sin(dekl) + Math.cos(la) * Math.cos(dekl) * Math.cos(ha)) / polRad;
}
async function polLadda() {
  if (POL.sat.length && Date.now() - POL.tle < 6 * 3600e3) return true;
  if (!POL.lofte) POL.lofte = (async () => {
    if (typeof satellite === "undefined") throw new Error("satellite.js saknas");
    const bas = MELLAN.replace(/mepslatest\/$/, ""), r = await fetch(bas + "r2/pol/tle.json", { cache: "no-store" }); if (!r.ok) throw new Error("banelement " + r.status);
    const j = await r.json(); POL.sat = j.sat.map(s => ({ ...s, rec: satellite.twoline2satrec(s.l1, s.l2) })); POL.tle = j.t; return true;
  })().catch(e => { console.log("polLadda", e); return false; }).finally(() => { POL.lofte = null; });
  return POL.lofte;
}
function polPunkt(s, t) {   // underpunkt lat/lon (grader) vid tid t (ms)
  const d = new Date(t), pv = satellite.propagate(s.rec, d); if (!pv || !pv.position) return null;
  const g = satellite.eciToGeodetic(pv.position, satellite.gstime(d)); return [satellite.degreesLat(g.latitude), satellite.degreesLong(g.longitude)];
}
// passager som täcker punkten (lat, lon) mellan t0 och t1 (ms): närmaste tid, avstånd från banan, sol, svepets riktning
function polPassager(lat, lon, t0, t1) {
  const ut = [];
  for (const s of POL.sat) {
    const svep = POL_SVEP[s.namn] || 1500; let inne = null;
    for (let t = t0; t <= t1; t += 60e3) {
      const p = polPunkt(s, t); if (!p) continue; const d = polAvst(lat, lon, p[0], p[1]);
      if (d <= svep) { if (!inne) inne = { start: t, t, d, p }; else if (d < inne.d) { inne.t = t; inne.d = d; inne.p = p; } inne.slut = t; }
      else if (inne) { ut.push({ sat: s.namn, ...inne }); inne = null; }
    }
    if (inne) ut.push({ sat: s.namn, ...inne });
  }
  for (const p of ut) { p.sol = polSol(p.t, lat, lon); p.vinkel = Math.atan(p.d / 833) / polRad; }   // ~833 km höjd: snedvinkel från lodlinjen
  return ut.sort((a, b) => a.t - b.t);
}
// ---------- ramar för Satellit-fliken (obs.js) ----------
// Passager: NOAA-20:s passager över Norden (punkt mitt i Sverige) senaste 36 h i dagsljus; varje ram = granulerna
// (6 min) under passagen. Dygn: senaste dygnen (n bilder i loopen -> 1-7 dygn).
async function polRamar(L, n) {
  if (L.dygn) {
    const dagar = n <= 1 ? 1 : Math.min(7, Math.ceil(n / 6) + 1), nu = new Date(), ramar = [];
    for (let k = dagar - 1; k >= 0; k--) { const d = new Date(Date.UTC(nu.getUTCFullYear(), nu.getUTCMonth(), nu.getUTCDate() - k)), dag = d.toISOString().slice(0, 10);
      ramar.push({ t: d.getTime() + 12 * 3600e3, nyckel: L.gibs + "|" + dag, etikett: "Dygnsmosaik " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + (k === 0 ? " (fylls på under dagen)" : ""),
        url: vy => obsGibs(L.gibs, dag, vy) }); }
    return ramar;
  }
  if (!(await polLadda())) { obsStatus("Kunde inte hämta banelementen (R2 pol/tle.json) – välj en dygnsmosaik så länge."); return []; }
  const s = POL.sat.find(x => x.namn === L.pass); if (!s) return [];
  const nu = Date.now(), ramar = [], box = p => p[0] > 52 && p[0] < 74 && p[1] > -2 && p[1] < 38;
  let pass = null;
  for (let t = nu - 36 * 3600e3; t <= nu; t += 60e3) {
    const p = polPunkt(s, t), i = p && box(p);
    if (i) { if (!pass) pass = { start: t, gr: new Set() }; pass.slut = t; pass.gr.add(Math.floor(t / 360e3) * 360e3); }
    else if (pass) { ramar.push(pass); pass = null; }
  }
  if (pass) ramar.push(pass);
  return ramar.filter(p => polSol((p.start + p.slut) / 2, 62, 16) > -2 || /BandI5|Brightness/.test(L.gibs)).slice(-Math.max(2, n)).map(p => {
    const mitt = (p.start + p.slut) / 2, gr = [...p.gr].sort(), vantar = nu - p.slut < POL_FORDROJ_H * 3600e3;
    return { t: mitt, nyckel: L.gibs + "|" + gr[0], etikett: s.namn + " passage " + obsTidTxt(p.start) + "–" + obsTidTxt(p.slut) + " (" + obsAlder(mitt) + ")" + (vantar ? " – bilden kanske inte är klar än" : ""),
      urls: vy => gr.map(g => obsGibs(L.gibs, new Date(g).toISOString().slice(0, 19) + "Z", vy)) };
  });
}
// ---------- panelen och banan på kartan ----------
function polPanelRita() {
  const p = $("polPanel"); if (!p) return;
  const visa = typeof OBS !== "undefined" && OBS.lage === "sat"; p.hidden = !visa; if (!visa) { polBana(null); return; }
  const lat = parseFloat($("lat").value.replace(",", ".")), lon = parseFloat($("lon").value.replace(",", "."));
  const lista = $("polLista"); if (!isFinite(lat) || !isFinite(lon)) { lista.textContent = "Välj en punkt i fältet Punkt."; return; }
  $("polVar").textContent = ($("punkt").selectedOptions[0] && $("punkt").value !== "egen" ? $("punkt").selectedOptions[0].textContent : lat.toFixed(2) + "N " + lon.toFixed(2) + "E");
  lista.textContent = "Räknar …";
  polLadda().then(ok => {
    if (!ok) { lista.textContent = "Kunde inte hämta banelementen (R2 pol/tle.json)."; return; }
    const nu = Date.now(); POL.lista = polPassager(lat, lon, nu - 12 * 3600e3, nu + 36 * 3600e3);
    lista.textContent = "";
    if (!POL.lista.length) { lista.textContent = "Inga passager."; return; }
    for (const [i, q] of POL.lista.entries()) {
      const li = document.createElement("li"), fram = q.t > nu, dag = q.sol > 5 ? "dag" : q.sol > -6 ? "skymning" : "natt";
      const bild = fram ? "bild ca " + obsTidTxt(q.t + POL_FORDROJ_H * 3600e3) : nu - q.t < POL_FORDROJ_H * 3600e3 ? "bilden kommer snart" : "bild finns";
      li.innerHTML = "<b>" + obsTidTxt(q.t) + "</b> " + (fram ? "" : '<span class="dim">(' + obsAlder(q.t) + ")</span> ") + q.sat + ' <span class="dim">' + (POL_INSTR[q.sat] || "") + "</span> · " +
        Math.round(q.d) + " km från banan (" + Math.round(q.vinkel) + "° snett) · " + dag + ' · <span class="dim">' + bild + "</span>";
      li.title = "Klicka = visa banan och bildsvepet på kartan (klicka igen = släck)" + (dag === "natt" ? "\nNatt: sant färg är svart – använd IR" : "");
      li.className = (fram ? "fram" : "forr") + (POL.valt === q.sat + q.t ? " akt" : "") + (dag === "natt" ? " natt" : "");
      li.addEventListener("click", () => { const av = POL.valt === q.sat + q.t; POL.valt = av ? null : q.sat + q.t; polBana(av ? null : q); polPanelRita(); });   // 1/12: klick igen = släck
      lista.appendChild(li);
    }
    // 1/12 kväll: ingen bana tänd från början (Jakob) - bara den man klickat på
    const vald = POL.valt && POL.lista.find(q => q.sat + q.t === POL.valt); polBana(vald || null);
  });
}
// banan ±12 min runt passagen och svepets kanter som linjer i kartan (grupp kPol)
function polBana(q) {
  let g = $("kPol"); if (!g) { g = el("g", { id: "kPol", style: "pointer-events:none" }); $("kMark").before(g); }
  g.textContent = ""; if (!q) return;
  const s = POL.sat.find(x => x.namn === q.sat); if (!s) return;
  const svep = POL_SVEP[q.sat] || 1500, mitt = [], v = [], h = [];
  for (let t = q.t - 12 * 60e3; t <= q.t + 12 * 60e3; t += 30e3) {
    const p = polPunkt(s, t), p2 = polPunkt(s, t + 30e3); if (!p || !p2) continue; const b = polBaring(p[0], p[1], p2[0], p2[1]);
    mitt.push(p); v.push(polDest(p[0], p[1], b - Math.PI / 2, svep)); h.push(polDest(p[0], p[1], b + Math.PI / 2, svep));
  }
  const d = pts => pts.map((p, i) => { const f = rutaF(p[0], p[1]); return (i ? "L" : "M") + f.fx.toFixed(1) + " " + (KY - 1 - f.fy).toFixed(1); }).join("");
  g.appendChild(el("path", { d: d(v) + d(h.slice().reverse()).replace(/^M/, "L") + "Z", fill: "rgba(250,204,21,0.10)", stroke: "#ca8a04", "stroke-width": 1.2, "stroke-dasharray": "5 4", "vector-effect": "non-scaling-stroke" }));
  g.appendChild(el("path", { d: d(mitt), fill: "none", stroke: "#ca8a04", "stroke-width": 2, "vector-effect": "non-scaling-stroke" }));
  const f = rutaF(q.p[0], q.p[1]);
  g.appendChild(el("text", { x: f.fx + 4, y: KY - 1 - f.fy, "font-size": 12 * vb.w / $("karta").getBoundingClientRect().width, fill: "#92400e", stroke: "#fff", "stroke-width": 3 * vb.w / $("karta").getBoundingClientRect().width, "paint-order": "stroke", "font-weight": 700 },
    q.sat + " " + obsTidTxt(q.t)));
}
(function polInit() {
  if (!$("polPanel")) return;
  setInterval(() => { if (typeof OBS !== "undefined" && OBS.lage === "sat" && !document.hidden) polPanelRita(); }, 5 * 60e3);
  for (const id of ["lat", "lon", "punkt"]) { const e = $(id); if (e) e.addEventListener("change", () => setTimeout(polPanelRita, 50)); }
})();
