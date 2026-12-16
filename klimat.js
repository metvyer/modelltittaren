// ===================================================================
//  KLIMAT (NYTT 30/11, Jakob "Kör") - fliken Klimat: statistik ur SMHI:s stationsobservationer, hela historiken
// ===================================================================
// Arkivet byggs av GitHub (klimat.yml / verktyg/klimat.py) och ligger i Cloudflare R2 (klimat/<station>/p<param>.bin.gz,
// Int16 per timme). Saknas en station bestaller sidan den (/klimat/bestall) - klar efter nagon minut, sedan sparad for alltid
// (uppdateras manadsvis). Sidan hamtar bara de parametrar fragan behover och raknar sjalv (600 000 timmar tar nagra ms).
// Fraga: arstid (datum ± dygn), timmar, ar, villkor (vind, riktning, T - Td ...) -> fordelning for en storhet (t.ex. lagsta
// molnbas): antal fall, sannolikhet under/over troskel, percentiler, lagsta fallen med datum.
const KL_URL = "https://modelltittaren.metvyer.workers.dev", KL_SMHI = "https://opendata-download-metobs.smhi.se/api/version/1.0";
const KL_KT = 1.943844, KL_FT = 3.28084;
// storheter: namn, enhet, SMHI-parametrar som behovs, varde(i) ur de inlasta serierna (null = saknas)
const KL_STOR = {
  bas: { n: "Lägsta molnbas", e: "ft", p: [36, 28], f: (D, i) => { const a = D[36] ? D[36](i) : NaN; const b = isFinite(a) ? a : D[28] ? D[28](i) : NaN; return isFinite(b) ? b * KL_FT : NaN; } },
  vis: { n: "Sikt", e: "m", p: [12], f: (D, i) => D[12](i) },
  ff: { n: "Medelvind", e: "kt", p: [4], f: (D, i) => D[4](i) * KL_KT },
  fx: { n: "Byvind", e: "kt", p: [21], f: (D, i) => D[21](i) * KL_KT },
  dd: { n: "Vindriktning", e: "°", p: [3], f: (D, i) => D[3](i) },
  T: { n: "Temperatur", e: "°C", p: [1], f: (D, i) => D[1](i) },
  Td: { n: "Daggpunkt", e: "°C", p: [39], f: (D, i) => D[39](i) },
  spr: { n: "T − Td", e: "°C", p: [1, 39], f: (D, i) => D[1](i) - D[39](i) },
  N: { n: "Total molnmängd", e: "/8", p: [16], f: (D, i) => D[16](i) / 12.5 },
  p: { n: "Tryck (havsnivå)", e: "hPa", p: [9], f: (D, i) => D[9](i) },
  rr: { n: "Nederbörd 1 h", e: "mm", p: [7], f: (D, i) => D[7](i) },
  // 30/11 (Jakob): molntak BKN/OVC/VV även för SMHI-stationer: lägsta molnlager med mängd >= 5/8 (eller 9 = skymd)
  // ur molnlagren 1-3; saknas lagren den timmen: total molnmängd >= 5/8 -> lägsta molnbas (uppskattning), annars inget tak
  tak: { n: "Molntak BKN/OVC/VV", e: "ft", p: [900, 28, 29, 30, 31, 32, 33, 16, 36], f: (D, i) => {
    if (D[900]) { const x = D[900](i); return isFinite(x) ? (x >= 9998 ? 99999 : x * KL_FT) : NaN; }
    let lager = false, tak = Infinity;
    for (const [b, m] of [[28, 29], [30, 31], [32, 33]]) { if (!D[b] || !D[m]) continue; const h = D[b](i), n = D[m](i); if (!isFinite(n)) continue; lager = true; if (n >= 5 && isFinite(h)) tak = Math.min(tak, h); }
    if (lager) return isFinite(tak) ? tak * KL_FT : 99999;
    const N = D[16] ? D[16](i) : NaN, h = D[36] ? D[36](i) : NaN; if (!isFinite(N)) return NaN;
    return N < 62.5 ? 99999 : isFinite(h) ? h * KL_FT : NaN; } },
  // 30/11: tryckgradient ur tre SMHI-stationer (plan genom de tre trycken) -> geostrofisk vind
  gv: { n: "Geostrofisk vind", e: "kt", grad: true, f: (D, i) => D.G(i).v },
  gd: { n: "Geostrofisk riktning", e: "°", grad: true, f: (D, i) => D.G(i).d },
  gg: { n: "Tryckgradient", e: "hPa/100 km", grad: true, f: (D, i) => D.G(i).g },
};
let KL = (() => { let o = {}; try { o = JSON.parse(lasa("mt:klim") || "{}"); } catch (e) {}
  return { st: o.st || "97530", dagar: o.dagar ?? 15, h0: o.h0 ?? 0, h1: o.h1 ?? 23, ar0: o.ar0 || "", ar1: o.ar1 || "", mal: o.mal || "bas", malOp: o.malOp || "<", malV: o.malV ?? 500,
    villkor: Array.isArray(o.villkor) ? o.villkor : [{ s: "ff", op: "mellan", a: 15, b: 25 }], kalla: o.kalla === "metar" || o.kalla === "utland" ? o.kalla : "smhi", utland: [],
    grad: Array.isArray(o.grad) ? o.grad.slice(0, 8) : [], tryckSt: [], valjGrad: false, datum: "", idx: null, smhi: [], meta: null, serie: {}, laddar: false, bestallTimer: 0 }; })();
const klSpara = () => lagra("mt:klim", JSON.stringify({ st: KL.st, dagar: KL.dagar, h0: KL.h0, h1: KL.h1, ar0: KL.ar0, ar1: KL.ar1, mal: KL.mal, malOp: KL.malOp, malV: KL.malV, villkor: KL.villkor, kalla: KL.kalla, grad: KL.grad }));
const klTal = (x, d) => isFinite(x) ? x.toFixed(d || 0).replace(".", ",").replace("-", "−") : "–";
const klStatus = t => { const e = $("klStInfo"); if (e) e.textContent = t; };
// 14/12 (Jakob): snurra medan något pågår - klSnurra("text") = på med text, klSnurra(false) = av
const klSnurra = t => { const s = $("klSnurra"); if (s) s.hidden = !t; if (t) klStatus(t); };
const klVila = () => new Promise(r => setTimeout(r, 0));   // låter sidan rita snurran/texten innan en tung beräkning
const klDatumText = t => { const d = new Date(t); return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()) + " " + p2(d.getUTCHours()) + "Z"; };

// ---------------- stationer: arkivets lista + SMHI:s lista (for kartan och sokning) ----------------
async function klIndex() {
  try { const r = await fetch(KL_URL + "/r2/klimat/index.json", { cache: "no-store" }); KL.idx = r.ok ? await r.json() : { stationer: [] }; } catch (e) { KL.idx = { stationer: [] }; }
  if (!KL.smhi.length) try { const r = await fetch(KL_SMHI + "/parameter/1.json"); const j = await r.json();
    KL.smhi = (j.station || []).filter(s => isFinite(s.latitude)).map(s => ({ id: String(s.key), namn: s.name, lat: s.latitude, lon: s.longitude, aktiv: !!s.active, fran: s.from, till: s.to })); } catch (e) {}
  await klUtlandLadda();   // 16/12: alla källor i samma lista
  klStationLista(); klRitaKarta(); if (KL.lage === "fragaplus") klVillkorRita();
}
// ---------------- UTLAND (13/12, Jakob "kör 1 och 2") ----------------
// Tredje källan: stationer utanför Sverige. Listan klimat_utland.json (verktyg/klimat_utland.py) har tre delkällor:
//   ghcnh = NOAA GHCNh (SYNOP + METAR, hela Europa): molnbas, molntak, sikt, väder, temperatur, vind, tryck
//   fmi   = Finlands meteorologiska institut, timvärden från ca 2003: byvind, nederbörd, vind, temperatur, tryck
//   dmi   = DMI timvärden: byvind, nederbörd, vind, temperatur, tryck
// Arkivet har samma format och parameternummer som SMHI-stationerna (verktyg/klimat.py), så resten av koden är densamma.
const KL_UKALLA = { ghcnh: { kort: "NOAA", ger: "moln, sikt, väder, temperatur, vind", tid: "2–4 min", fran: "NOAA (GHCNh)" },
  fmi: { kort: "FMI", ger: "byvind, nederbörd, vind, temperatur (från ca 2003)", tid: "ca 5 min", fran: "Finlands meteorologiska institut" },
  dmi: { kort: "DMI", ger: "byvind, nederbörd, vind, temperatur", tid: "5–8 min", fran: "DMI" },
  // 16/12 (Jakob "kör"): MET Norways Frost - norska stationer med byvind och nederbörd (flygplatser även sikt och lägsta molnbas)
  frost: { kort: "MET", ger: "byvind, nederbörd, vind, temperatur, tryck; flygplatser även molntak, molnbas och sikt ur METAR från ca 1995; synop var 6:e timme från 1957", tid: "5–15 min", fran: "MET Norway (Frost, CC BY 4.0)" } };
const KL_LAND = { NO: "Norge", SJ: "Svalbard och Jan Mayen", FI: "Finland", DK: "Danmark", EE: "Estland", LV: "Lettland", LT: "Litauen", PL: "Polen", DE: "Tyskland", GB: "Storbritannien", IS: "Island", NL: "Nederländerna", BE: "Belgien",
  FR: "Frankrike", RU: "Ryssland", BY: "Belarus", UA: "Ukraina", IE: "Irland", FO: "Färöarna", GL: "Grönland", AT: "Österrike", CH: "Schweiz", CZ: "Tjeckien", SK: "Slovakien", HU: "Ungern", ES: "Spanien", IT: "Italien", RO: "Rumänien" };
const KL_LANDORDN = ["NO", "SJ", "FI", "DK", "EE", "LV", "LT", "PL", "DE", "IS", "FO", "GB", "IE", "NL", "BE", "RU", "BY"];   // närmast först, övriga i bokstavsordning efter
const klArUtland = s => { const k = s && s.kalla; return k === "ghcnh" || k === "fmi" || k === "dmi" || k === "frost"; };
const klGrupp = s => klArUtland(s) ? "utland" : (s.kalla || "smhi");
const klKat = () => KL.smhi.map(x => x.kalla ? x : Object.assign(x, { kalla: "smhi" })).concat(KL.utland, klMetarKand());   // 16/12: alla källor (även stationer som inte hämtats än)
const klUtl = id => KL.utland.find(x => x.id === String(id)) || (KL.idx && KL.idx.stationer.find(x => x.id === String(id) && klArUtland(x))) || null;
async function klUtlandLadda() {
  if (KL.utland.length) return;
  try { const j = await (await fetch("klimat_utland.json?v=20261216")).json(); KL.utland = (j.stationer || []).map(x => ({ ...x, aktiv: true }));
    // 16/12: en norsk NOAA-station utan flygplatskod med en Frost-station inom 5 km visas inte (samma plats, Frost har byvind och nederbörd)
    { const fr = KL.utland.filter(x => x.kalla === "frost"); for (const x of KL.utland) if (x.kalla === "ghcnh" && x.land === "NO" && !x.icao && fr.some(f => Math.hypot((f.lon - x.lon) * 55, (f.lat - x.lat) * 111) < 5)) x.aktiv = false; } } catch (e) { klStatus("Kunde inte läsa listan över utländska stationer (" + e.message + ")."); }
}
const klUtlText = s => { const K = KL_UKALLA[s.kalla]; return K ? K.kort + " – " + K.ger : ""; };
// SMHI:s titel ser ut som "Lufttemperatur - Uppsala Flygplats: Välj tidsutsnitt" - plocka ut stationsnamnet
const klNamn = (id, n) => { if (/^[A-Z]{4}$/.test(String(id))) return String(id); const u = /^[A-Z]/.test(String(id)) ? klUtl(id) : null; if (u) return u.namn + " (" + (KL_UKALLA[u.kalla] || {}).kort + ")"; const s = KL.smhi.find(x => x.id === String(id)) || KL.tryckSt.find(x => x.id === String(id)); if (s) return s.namn; return String(n || id).replace(/^.*? - /, "").replace(/:.*$/, ""); };
const klArkiv = k => (KL.idx ? KL.idx.stationer : []).filter(s => klGrupp(s) === k);
const klIArkiv = id => KL.idx && KL.idx.stationer.find(s => s.id === id);
// 16/12 (Jakob "kör sammanslagning"): EN lista och EN karta för alla källor - SMHI-stationer, METAR (flygplatser) och utland.
// Källan (KL.kalla) följer av vald station: siffror = SMHI, fyra bokstäver = METAR, annat = utland (NOAA/FMI/DMI/MET Norway).
const klKallaFor = id => /^\d+$/.test(String(id)) ? "smhi" : /^[A-Z]{4}$/.test(String(id)) ? "metar" : "utland";
const klMetarKand = () => { const a = klArkiv("metar"), har = new Set(a.map(s => s.id));
  return a.filter(s => isFinite(s.lat)).map(s => ({ ...s, kalla: "metar", aktiv: true })).concat((typeof FLYG !== "undefined" ? FLYG : []).filter(x => /^ES/.test(x[0]) && x[4] && !har.has(x[0])).map(x => ({ id: x[0], namn: x[1], lat: x[2], lon: x[3], kalla: "metar", aktiv: true }))); };
function klStationLista() {
  const sel = $("klStation"); if (!sel) return; sel.textContent = "";
  const opt = (g, t, id) => g.appendChild(new Option(t, id)), grp = l => { const g = document.createElement("optgroup"); g.label = l; return g; };
  const g1 = grp("I arkivet (klar att räkna)");
  for (const s of (KL.idx ? KL.idx.stationer : []).slice().sort((a, b) => (klNamn(a.id, a.namn) || "").localeCompare(klNamn(b.id, b.namn) || "", "sv")))
    opt(g1, klKallaFor(s.id) === "metar" ? s.id + " (METAR från " + new Date(s.fran).getUTCFullYear() + ")" : klNamn(s.id, s.namn) + (klKallaFor(s.id) === "smhi" ? " (SMHI " + s.id + ")" : "") + " · från " + new Date(s.fran).getUTCFullYear(), s.id);
  sel.append(g1);
  const g2 = grp("Sverige – flygplatser, METAR (hämtas vid val)");
  for (const s of klMetarKand().filter(s => !klIArkiv(s.id)).sort((a, b) => a.id.localeCompare(b.id))) opt(g2, s.id + " " + (s.namn || "") + " · METAR", s.id);
  if (g2.children.length) sel.append(g2);
  const g3 = grp("Sverige – SMHI-stationer (hämtas vid val)");
  for (const s of KL.smhi.filter(s => s.aktiv && !klIArkiv(s.id)).sort((a, b) => a.namn.localeCompare(b.namn, "sv"))) opt(g3, s.namn + " (SMHI " + s.id + ")", s.id);
  sel.append(g3);
  const lander = [...new Set(KL.utland.map(s => s.land || "XX"))].sort((a, b) => { const ia = KL_LANDORDN.indexOf(a), ib = KL_LANDORDN.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (KL_LAND[a] || a).localeCompare(KL_LAND[b] || b, "sv"); });
  for (const L of lander) { const g = grp((KL_LAND[L] || (L === "XX" ? "Övriga" : L)) + " (hämtas vid val)");
    for (const s of KL.utland.filter(s => (s.land || "XX") === L && s.aktiv !== false && !klIArkiv(s.id)).sort((a, b) => (a.namn || "").localeCompare(b.namn || "", "sv"))) opt(g, s.namn + " · " + (KL_UKALLA[s.kalla] || {}).kort + (s.icao ? " " + s.icao : ""), s.id);
    if (g.children.length) sel.append(g); }
  sel.value = KL.st; if (sel.selectedIndex < 0 && KL.st) { sel.add(new Option("Station " + KL.st, KL.st)); sel.value = KL.st; }
}
function klRitaKarta() {
  const g = $("kKlim"); if (!g) return; g.textContent = ""; if (lage !== "klim") return;
  const px = vb.w / Math.max(1, $("karta").clientWidth);
  if (KL.lage === "taf") {   // 14/12 (Jakob): i TAF-kontrollen bara flygplatser med TAF - grön = METAR-arkivet finns, vit = hämtas vid klick
    for (const s of KL.tafPl || []) { const p = tillKarta(s.lat, s.lon), v = s.id === KL.st, a = klIArkiv(s.id), r = (v ? 6.5 : 5) * px;
      g.appendChild(el("rect", { x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r, fill: a ? "#16a34a" : "#fff", stroke: v ? "#7c3aed" : a ? "#14532d" : "#475569", "stroke-width": (v ? 2.5 : 1.2) * px })); }
    return; }
  // tryckstationerna for gradienten: blå trianglar + linjer
  const gs = KL.grad.map(id => KL.tryckSt.find(s => s.id === id) || KL.smhi.find(s => s.id === id)).filter(Boolean);
  const mitt = KL.meta || klArkiv(KL.kalla).find(s => s.id === KL.st) || klKat().find(s => s.id === KL.st);
  if (mitt && isFinite(mitt.lat)) gs.sort((a, b) => Math.atan2(a.lat - mitt.lat, (a.lon - mitt.lon) * 0.5) - Math.atan2(b.lat - mitt.lat, (b.lon - mitt.lon) * 0.5));
  if (gs.length >= 3) g.appendChild(el("path", { d: gs.map((s, k) => (k ? "L" : "M") + tillKarta(s.lat, s.lon).x + " " + tillKarta(s.lat, s.lon).y).join("") + "Z", fill: "rgba(37,99,235,.08)", stroke: "#2563eb", "stroke-width": 1.5 * px, "stroke-dasharray": (4 * px) + " " + (3 * px) }));
  for (const s of gs) { const p = tillKarta(s.lat, s.lon), r = 6 * px; g.appendChild(el("path", { d: "M" + p.x + " " + (p.y - r) + "L" + (p.x + r) + " " + (p.y + r * 0.8) + "L" + (p.x - r) + " " + (p.y + r * 0.8) + "Z", fill: "#2563eb", stroke: "#fff", "stroke-width": 1 * px })); }
  if (KL.valjGrad) for (const s of KL.tryckSt) { if (!s.aktiv) continue; const p = tillKarta(s.lat, s.lon); g.appendChild(el("circle", { cx: p.x, cy: p.y, r: 3 * px, fill: "#93c5fd", stroke: "#1d4ed8", "stroke-width": 0.6 * px })); }
  // 16/12: alla källor på samma karta. Rund = synop/automat (grå SMHI/NOAA, ljusblå FMI, ljusröd DMI, gul MET Norway),
  // fyrkant = METAR (svensk flygplats). Grön fylld = finns i arkivet. Lila ring = vald.
  const UF = { smhi: "#94a3b8", ghcnh: "#94a3b8", fmi: "#7dd3fc", dmi: "#fca5a5", frost: "#fde047", metar: "#fff" };
  const prick = (s, r, fill, strk, sw) => { const p = tillKarta(s.lat, s.lon);
    g.appendChild(klKallaFor(s.id) === "metar" ? el("rect", { x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r, fill, stroke: strk, "stroke-width": sw }) : el("circle", { cx: p.x, cy: p.y, r, fill, stroke: strk, "stroke-width": sw })); };
  for (const s of klKat()) { if (!s.aktiv || klIArkiv(s.id) || !isFinite(s.lat)) continue; prick(s, (s.kalla === "metar" ? 3.4 : 2.4) * px, UF[s.kalla] || "#94a3b8", "#475569", (s.kalla === "metar" ? 0.9 : 0.5) * px); }
  for (const s of KL.idx ? KL.idx.stationer : []) { if (!isFinite(s.lat)) continue; const v = s.id === KL.st; prick(s, (v ? 7 : 5) * px, "#16a34a", v ? "#7c3aed" : "#14532d", (v ? 2.5 : 1) * px); }
  const v = klKat().find(s => s.id === KL.st); if (v && !klIArkiv(v.id) && isFinite(v.lat)) { const p = tillKarta(v.lat, v.lon); g.appendChild(el("circle", { cx: p.x, cy: p.y, r: 7 * px, fill: "none", stroke: "#7c3aed", "stroke-width": 2.5 * px })); }
}
function klNarmast(e, maxPx) {
  const p = kartPunkt(e), px = vb.w / Math.max(1, $("karta").clientWidth); let b = null, bd = (maxPx || 14) * px;
  const alla = KL.lage === "taf" ? (KL.tafPl || []) : KL.valjGrad ? KL.tryckSt.filter(s => s.aktiv) : (KL.idx ? KL.idx.stationer : []).filter(s => isFinite(s.lat)).concat(klKat().filter(s => s.aktiv !== false && isFinite(s.lat)));
  for (const s of alla) { const q = tillKarta(s.lat, s.lon), d = Math.hypot(q.x - p.x, q.y - p.y) - (klIArkiv(s.id) ? 4 * px : 0); if (d < bd) { bd = d; b = s; } } return b;
}
function klKartKlick(e) { const s = klNarmast(e, 18); if (!s) return;
  if (KL.lage === "taf") { klTafValj(s.id); return; }
  if (KL.valjGrad) { KL.grad = KL.grad.includes(s.id) ? KL.grad.filter(x => x !== s.id) : KL.grad.concat(s.id).slice(-8); klSpara(); klGradRita(); klRitaKarta(); return; }
  KL.st = s.id; klSpara(); klStationLista(); klValjStation(); }
function klTips(e) { const s = klNarmast(e, 12); if (!s) { $("kTips").hidden = true; return true; } const a = klIArkiv(s.id);
  if (KL.lage === "taf") { visaKTips(s.id + " " + (s.namn || "") + "\n" + (a ? "METAR-arkiv " + new Date(a.fran).getUTCFullYear() + "–" + new Date(a.till).getUTCFullYear() : "METAR-arkivet hämtas först (3–5 min)") + "\nKlicka: hämta gällande TAF och kontrollera", e.clientX + 14, e.clientY + 14); return true; }
  visaKTips(klNamn(s.id, s.namn) + " (" + s.id + ")\n" + (klArUtland(s) ? klUtlText(s) + "\n" : "") + (a ? "I arkivet: " + new Date(a.fran).getUTCFullYear() + "–" + new Date(a.till).getUTCFullYear() + (a.par ? ", " + a.par.length + " parametrar" : "") : "Inte i arkivet än – klicka för att hämta"), e.clientX + 14, e.clientY + 14); return true; }

// 16/12: andra källor på samma plats (inom 4 km) - t.ex. Arlanda: SMHI-automat och METAR ESSA - som knappar i stationsraden
function klAltVisa() {
  const ut = $("klAlt"); if (!ut) return; ut.textContent = "";
  const all = (KL.idx ? KL.idx.stationer : []).concat(klKat()), mig = all.find(s => s.id === KL.st); if (!mig || !isFinite(mig.lat)) return;
  const km = s => Math.hypot((s.lon - mig.lon) * 111.32 * Math.cos(mig.lat * Math.PI / 180), (s.lat - mig.lat) * 110.57), sett = new Set([KL.st]);
  const nara = all.filter(s => isFinite(s.lat) && s.aktiv !== false && km(s) < 4 && !sett.has(s.id) && sett.add(s.id)).slice(0, 4);
  if (!nara.length) return; ut.appendChild(document.createTextNode("Samma plats: "));
  for (const s of nara) { const k = klKallaFor(s.id), b = document.createElement("button"); b.className = "sek liten"; b.type = "button";
    b.textContent = k === "metar" ? "METAR " + s.id : k === "smhi" ? "SMHI-automat" : (KL_UKALLA[s.kalla] || {}).kort || s.id;
    b.title = (k === "metar" ? "METAR: molntak, sikt, väder (timvis)" : k === "smhi" ? "SMHI: synop/automat – byvind, nederbörd, temperatur, ofta långt bakåt" : klUtlText(s)) + (klIArkiv(s.id) ? " · i arkivet" : " · hämtas vid val");
    b.addEventListener("click", () => { KL.st = s.id; klSpara(); klStationLista(); klValjStation(); }); ut.appendChild(b); }
}
// ---------------- en station: meta + serier (bara de som behovs) ----------------
async function klValjStation() {
  KL.kalla = klKallaFor(KL.st); klAltVisa();
  KL.meta = null; KL.serie = {}; if ($("klStDet")) $("klStDet").hidden = true; $("klResultat").textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = ""; klRitaKarta();
  const a = klIArkiv(KL.st); $("klBestall").hidden = !!a;
  if (!a) { const s = klKat().find(x => x.id === KL.st), U = s && KL_UKALLA[s.kalla];
    klStatus((KL.kalla === "metar" ? KL.st + " (METAR)" : s ? s.namn : "Stationen") + " finns inte i arkivet än. Tryck \"Hämta till arkivet\" – GitHub hämtar hela historiken från " + (KL.kalla === "metar" ? "Iowa Environmental Mesonet (kan ta 3–5 min)" : U ? U.fran + " (" + U.tid + "; ger " + U.ger + ")" : "SMHI (1–3 min)") + ", sedan sparas den för alla."); return; }
  try { const r = await fetch(KL_URL + "/r2/klimat/" + KL.st + "/meta.json"); KL.meta = await r.json(); } catch (e) { klStatus("Kunde inte läsa arkivet (" + e.message + ")."); return; }
  const m = KL.meta; m.steg = m.steg || 60; const ar0 = new Date(m.t0).getUTCFullYear(), ar1 = new Date(m.t0 + (m.n - 1) * m.steg * 60e3).getUTCFullYear();
  const pn = { 1: "T", 39: "Td", 3: "vindriktning", 4: "vind", 21: "by", 12: "sikt", 13: "väder", 16: "molnmängd", 36: "molnbas", 28: "molnlager", 9: m.kalla === "metar" ? "QNH" : "tryck", 7: "nederbörd", 900: "molntak" };
  klStatus(klNamn(m.id, m.namn) + " · " + ar0 + "–" + ar1);   // 13/12: listan över mätningar ligger i den utfällbara raden under
  if ($("klStDet")) { $("klStDetTxt").textContent = " " + Object.entries(m.par).filter(([k]) => pn[k]).map(([k, x]) => pn[k] + " från " + new Date(x.fran).getUTCFullYear()).join(", ") + " · arkivet byggt " + (m.byggd || "").slice(0, 10); $("klStDet").hidden = false; }
  if (!$("klAr0").value) $("klAr0").placeholder = ar0; if (!$("klAr1").value) $("klAr1").placeholder = ar1;
}
// 13/12: källan Utland använder sidans Europakarta (annars syns bara stationerna inom MEPS-rutan)
function klEuropa() {
  const pa = typeof lage !== "undefined" && lage === "klim" && KL.kalla === "utland", var_ = document.body.classList.contains("klimEU");
  document.body.classList.toggle("klimEU", pa); if (pa === var_ || lage !== "klim") return;   // när fliken lämnas sköter bytLage utsnittet
  const vy = () => { if (typeof satVb !== "function") return; const a = kartAspekt();
    if (pa && KARTA_EU) { const w = 1700; satVb(550 - w / 2, 560 - w * a / 2, w); }       // Norden, Östersjön och Nordsjön till att börja med - resten av Europa nås med panorering/zoom
    else { const w = Math.max(KX, KY / a); satVb(KX / 2 - w / 2, KY / 2 - w * a / 2, w); }
    klRitaKarta(); };
  if (pa && typeof tafLaddaEuropa === "function") tafLaddaEuropa().then(() => setTimeout(vy, 0)).catch(() => {}); else setTimeout(vy, 0);
}
const KL_ANDRA = {};   // andra stationers meta + serier (tryckgradienten)
async function klSerieAv(st, p) {
  const c = KL_ANDRA[st] || (KL_ANDRA[st] = { meta: null, serie: {} });
  if (!c.meta) { const r = await fetch(KL_URL + "/r2/klimat/" + st + "/meta.json"); if (!r.ok) return null; c.meta = await r.json(); c.meta.steg = c.meta.steg || 60; }
  if (c.serie[p]) return c; const info = c.meta.par[String(p)]; if (!info) return null;
  const r = await fetch(KL_URL + "/r2/klimat/" + st + "/p" + p + ".bin.gz"); if (!r.ok) return null;
  const a = new Int16Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()), sk = info.skala, fs = info.forskj;
  c.serie[p] = i => { const x = a[i]; return x === -32768 || x === undefined ? NaN : x * sk + fs; }; return c;
}
async function klSerie(p) {
  if (KL.serie[p]) return KL.serie[p]; const info = KL.meta && KL.meta.par[String(p)]; if (!info) return null;
  const r = await fetch(KL_URL + "/r2/klimat/" + KL.st + "/p" + p + ".bin.gz"); if (!r.ok) return null;
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const a = new Int16Array(buf), sk = info.skala, fs = info.forskj;
  KL.serie[p] = i => { const x = a[i]; return x === -32768 || x === undefined ? NaN : x * sk + fs; };
  return KL.serie[p];
}
// 30/11 (Jakob): synligt att något händer medan GitHub hämtar - rörlig stapel + sekunder
function klForlopp(pa, t0) {
  const f = $("klForlopp"); if (!f) return; clearInterval(KL.forloppTimer); f.hidden = !pa; if (!pa) return;
  const k0 = KL.kalla, U = k0 === "utland" ? KL_UKALLA[(klUtl(KL.st) || {}).kalla] : null;   // källan när hämtningen startade - texten ska inte byta om man väljer en annan station under tiden
  const txt = $("klForloppText"), upd = () => { const s_ = Math.round((Date.now() - t0) / 1000); txt.textContent = "Hämtar " + (k0 === "metar" ? "från Iowa" : U ? "från " + U.kort : "från SMHI") + " via GitHub … " + Math.floor(s_ / 60) + ":" + p2(s_ % 60) + (k0 === "metar" ? " (brukar ta 3–5 min)" : U ? " (brukar ta " + U.tid + ")" : " (brukar ta 1–2 min)"); };
  upd(); KL.forloppTimer = setInterval(upd, 1000); }
async function klBestall() {
  const b = $("klBestall"); b.disabled = true;
  try { const r = await fetch(KL_URL + "/klimat/bestall?st=" + encodeURIComponent(KL.st)); const j = await r.json();
    if (j.fel) { klStatus("Beställningen gick inte: " + j.fel); b.disabled = false; return; }
    if (j.status === "finns") { await klIndex(); await klValjStation(); b.disabled = false; klEfterBestall(KL.st); return; }
    klStatus("Beställd " + (j.tid || "").slice(11, 16) + "Z – GitHub hämtar hela historiken " + (KL.kalla === "metar" ? "från Iowa (brukar ta 3–5 min)" : KL.kalla === "utland" ? "från " + ((KL_UKALLA[(klUtl(KL.st) || {}).kalla] || {}).kort || "utlandskällan") + " (brukar ta " + ((KL_UKALLA[(klUtl(KL.st) || {}).kalla] || {}).tid || "några min") + ")" : "från SMHI (brukar ta 1–2 min)") + (KL.efterBestall ? ", sedan kontrolleras TAF:en automatiskt" : "") + " …");
    const t0 = Date.now(), st = KL.st; clearInterval(KL.bestallTimer); klForlopp(true, t0);
    KL.bestallTimer = setInterval(async () => {
      if (KL.st !== st || Date.now() - t0 > 15 * 60e3) { clearInterval(KL.bestallTimer); klForlopp(false); b.disabled = false; if (KL.st === st) klStatus("Det tog för lång tid – försök igen om en stund."); return; }
      try { const r2 = await fetch(KL_URL + "/r2/klimat/" + st + "/meta.json", { cache: "no-store" }); if (r2.ok) { clearInterval(KL.bestallTimer); klForlopp(false); b.disabled = false; await klIndex(); await klValjStation(); klStatus($("klStInfo").textContent + " · Klar – tryck Räkna."); klEfterBestall(st); } } catch (e) {} }, 10e3);
  } catch (e) { klStatus("Beställningen gick inte (" + e.message + ")."); b.disabled = false; }
}

// ================= 14/12 (Jakob "Kör 1-5"): TAF-KONTROLL MED KARTA, AUTOMATISK TAF, TEMPERATUR OCH T − Td =================
// TAF-flygplatserna: alla ES-flygplatser i flygplatser.json frågas (20 åt gången) + en ruta över grannländerna.
// Listan sparas ett dygn i webbläsaren (mt:klTafPl). TAF och METAR hämtas från aviationweather.gov, annars via mellanservern.
const KL_AWC = ["https://aviationweather.gov/api/data/", KL_URL + "/"];
async function klAwc(typ, fraga) {
  for (const bas of KL_AWC) { try { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
    const r = await fetch(bas + typ + "?" + fraga + "&format=json", { signal: c.signal }); clearTimeout(t); if (r.ok) return await r.json(); } catch (e) {} }
  return null;
}
async function klTafPlatser() {
  if (KL.tafPl && KL.tafPl.length) return KL.tafPl;
  // 16/12 (Jakob: ESCF, ESCM, ESIB, ESDF gick inte att klicka): militära flygplatser har bara TAF under öppettid. Förut sparades
  // listan i 24 h - byggd en kväll/helg saknades de hela nästa dag. Nu: listan är unionen av alla flygplatser som haft TAF
  // senaste 30 dygnen, och den frågas om i bakgrunden efter 30 min (kartan ritas om när svaret kommer).
  let gml = null; try { gml = JSON.parse(lasa("mt:klTafPl") || "null"); } catch (e) {}
  if (gml && gml.l && gml.l.length && gml.v === 2) { KL.tafPl = gml.l;
    if (Date.now() - gml.t > 1800e3 && !KL.tafPlP) { KL.tafPlP = klTafPlatserHamta(gml.l); KL.tafPlP.then(() => { if (KL.lage === "taf") klRitaKarta(); }); }
    return KL.tafPl; }
  if (KL.tafPlP) return KL.tafPlP;
  return (KL.tafPlP = klTafPlatserHamta([]));
}
async function klTafPlatserHamta(gamla) {
  {
    klSnurra("Letar flygplatser med TAF …");
    let fl = typeof FLYG !== "undefined" && FLYG.length ? FLYG : null; if (!fl) { try { fl = await (await fetch("flygplatser.json")).json(); } catch (e) { fl = []; } }
    const es = fl.filter(f => /^ES/.test(f[0])).map(f => f[0]), svar = [];
    const delar = []; for (let i = 0; i < es.length; i += 20) delar.push(klAwc("taf", "ids=" + es.slice(i, i + 20).join(",")));
    delar.push(klAwc("taf", "bbox=53.5,3,71,33"));
    for (const j of await Promise.all(delar)) if (Array.isArray(j)) svar.push(...j);
    const m = new Map(); for (const x of svar) if (x && x.icaoId && isFinite(x.lat) && !m.has(x.icaoId)) { const f = fl.find(q => q[0] === x.icaoId); m.set(x.icaoId, { id: x.icaoId, namn: f ? f[1] : (x.name || ""), lat: +x.lat, lon: +x.lon }); }
    const nu = Date.now(); for (const x of m.values()) x.s = nu;   // s = senast sedd med TAF
    for (const g of gamla) if (!m.has(g.id) && nu - (g.s || 0) < 30 * 86400e3) m.set(g.id, g);
    if (!svar.length && gamla.length) { KL.tafPlP = null; klSnurra(false); return (KL.tafPl = gamla); }   // AWC svarade inte - behåll
    KL.tafPl = [...m.values()]; KL.tafPlP = null; klSnurra(false);
    if (KL.tafPl.length) lagra("mt:klTafPl", JSON.stringify({ v: 2, t: nu, l: KL.tafPl }));
    klStatus(KL.tafPl.length ? KL.tafPl.length + " flygplatser med TAF – klicka på en för att hämta och kontrollera dess TAF." : "Hittade inga TAF just nu (aviationweather.gov svarar inte?) – klistra in en TAF i stället.");
    return KL.tafPl; }
}
// klick på en flygplats: källa METAR, flygplatsens arkiv, gällande TAF in i rutan och kontroll (arkivet hämtas först vid behov)
async function klTafValj(icao) {
  KL.efterBestall = null;
  if (KL.kalla !== "metar") { $("klKallaMetar").click(); await new Promise(r => setTimeout(r, 300)); }
  KL.st = icao; klSpara(); klStationLista(); klRitaKarta();
  klSnurra("Hämtar gällande TAF för " + icao + " …");
  const j = await klAwc("taf", "ids=" + icao); const t = Array.isArray(j) && j.length ? j.slice().sort((a, b) => (b.issueTime || "").localeCompare(a.issueTime || ""))[0] : null;
  if (!t || !t.rawTAF) { klSnurra(false); klStatus("Ingen gällande TAF för " + icao + " just nu."); return; }
  $("klTafText").value = t.rawTAF; $("klTafManad").value = new Date().getUTCMonth();
  klSnurra("Läser " + icao + ":s METAR-arkiv …"); await klValjStation();
  if (KL.meta) { await klTafKollSnurra(); return; }
  KL.efterBestall = icao; klSnurra(icao + " finns inte i METAR-arkivet än – hämtas från Iowa (3–5 min), sedan kontrolleras TAF:en automatiskt …"); await klBestall();
}
function klEfterBestall(st) { if (KL.efterBestall && KL.efterBestall === st && KL.lage === "taf") { KL.efterBestall = null; klTafKollSnurra(); } }
// 16/12 (Jakob): Kolla TAF-knappen blir gul med snurra medan den räknar. Ändras en inställning efter en körning
// räknas INTE om automatiskt - knappen blir orange "Kolla TAF igen" och en rad över resultatet säger att det gäller de gamla inställningarna.
const KL_TAFK = { kor: false, klar: false };
function klTafKnapp(lage) { const b = $("klTafKolla"); if (!b) return; b.classList.toggle("tsHamtar", lage === "kor"); b.classList.toggle("klInaktuell", lage === "gammal");
  b.textContent = lage === "kor" ? "Räknar …" : lage === "gammal" ? "Kolla TAF igen ↻" : "Kolla TAF";
  const r = $("klResultat"); let n = $("klGammal");
  if (lage === "gammal" && r && r.firstChild) { if (!n) { n = document.createElement("div"); n.id = "klGammal"; n.className = "klGammal"; n.textContent = "⚠ Du har ändrat inställningarna – resultatet nedan gäller de gamla. Tryck Kolla TAF igen för att räkna om."; } r.prepend(n); }
  else if (n) n.remove(); }
document.addEventListener("change", klTafAndrad, true); document.addEventListener("input", klTafAndrad, true);
function klTafAndrad(e) { const id = e.target && e.target.id || ""; if (!KL_TAFK.klar || KL_TAFK.kor || KL.lage !== "taf") return;
  if (!/^kl/.test(id) || /^(klTafIcao|klEx|klF[12T]|klLage)/.test(id)) return; klTafKnapp("gammal"); }
async function klTafKollSnurra() { if (KL_TAFK.kor) return; KL_TAFK.kor = true; klTafKnapp("kor"); klSnurra("Kontrollerar TAF:en …"); try { await klTafKoll(); KL_TAFK.klar = true; } catch (e) { klStatus("Fel: " + e.message); } finally { KL_TAFK.kor = false; klTafKnapp(""); const s = $("klSnurra"); if (s) s.hidden = true; if (/^(Kontrollerar|Läser|Hämtar senaste)/.test($("klStInfo").textContent)) klStatus("Klart."); } }
// Prognos för TAF:ens timmar: senaste METAR för timmar inom 1,5 h från observationen, annars MET Nordic (MEPS-baserad,
// Open-Meteo). Returnerar null om TAF:en inte gäller nu (gammal eller inklistrad från ett annat datum).
async function klTafPrognos(T, lat, lon) {
  const nu = Date.now(); let start = null;
  for (const dm of [-1, 0, 1]) { const d = new Date(nu); const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dm, T.dag, T.h0); if (Math.abs(t - nu) < 2 * 86400e3 && (start === null || Math.abs(t - nu) < Math.abs(start - nu))) start = t; }
  if (start === null || !isFinite(lat)) return null;
  const ut = { start, metar: null, mod: {}, modNamn: "" };
  const [m, om] = await Promise.all([klAwc("metar", "ids=" + T.icao + "&hours=3"),
    fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(3) + "&longitude=" + lon.toFixed(3) + "&hourly=temperature_2m,dew_point_2m&models=metno_nordic&past_hours=3&forecast_hours=48&timezone=GMT").then(r => r.ok ? r.json() : null).catch(() => null)]);
  if (Array.isArray(m)) { const x = m.filter(q => isFinite(q.temp) && isFinite(q.dewp)).sort((a, b) => (b.obsTime || 0) - (a.obsTime || 0))[0]; if (x) ut.metar = { t: x.obsTime * 1000, T: +x.temp, Td: +x.dewp }; }
  if (om && om.hourly && om.hourly.time) { om.hourly.time.forEach((tt, k) => { const T0 = om.hourly.temperature_2m[k], D0 = om.hourly.dew_point_2m[k]; if (T0 != null && D0 != null) ut.mod[Date.parse(tt + "Z")] = { T: T0, Td: D0 }; }); ut.modNamn = "MET Nordic/MEPS"; }
  ut.vid = h => { const tt = start + h * 3600e3; if (ut.metar && Math.abs(tt - ut.metar.t) <= 1.5 * 3600e3) return { ...ut.metar, k: "METAR" };
    const q = ut.mod[Math.floor(tt / 3600e3) * 3600e3]; if (q) return { ...q, k: "modell" }; if (ut.metar && Math.abs(tt - ut.metar.t) <= 3 * 3600e3) return { ...ut.metar, k: "METAR" }; return null; };
  return ut;
}
const klTKlass = t => !isFinite(t) ? null : t < -1 ? "minus" : t <= 1 ? "noll" : "plus";
const KL_TKLASS = { minus: "minusgrader (under −1 °C)", noll: "runt noll (−1 till +1 °C)", plus: "plusgrader (över +1 °C)" };
const klMedian = a => { const b = a.filter(isFinite).sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : NaN; };

// ---------------- villkoren ----------------
function klVillkorRita() {
  const box = $("klVillkor"); box.textContent = "";
  KL.villkor.forEach((v, k) => {
    const rad = document.createElement("div"); rad.className = "pkontroller"; rad.style.margin = "2px 0";
    const s = document.createElement("select"); for (const [x, o] of Object.entries(KL_STOR)) s.add(new Option(o.n + " (" + o.e + ")", x)); s.value = v.s;
    const op = document.createElement("select"); for (const [x, t] of [[">=", "minst"], ["<=", "högst"], ["mellan", "mellan"]]) op.add(new Option(t, x)); op.value = v.op;
    const a = document.createElement("input"), b = document.createElement("input"), och = document.createElement("span"), bort = document.createElement("button");
    a.className = b.className = "koord"; a.style.width = b.style.width = "5em"; a.inputMode = b.inputMode = "decimal"; a.value = v.a; b.value = v.b ?? ""; och.textContent = "och"; b.hidden = och.hidden = v.op !== "mellan";
    bort.className = "sek liten"; bort.textContent = "✕"; bort.title = "Ta bort villkoret";
    const upd = () => { v.s = s.value; v.op = op.value; v.a = a.value; v.b = b.value; b.hidden = och.hidden = v.op !== "mellan"; klSpara(); klGradSyn(); };
    s.addEventListener("change", upd); op.addEventListener("change", upd); a.addEventListener("input", upd); b.addEventListener("input", upd);
    bort.addEventListener("click", () => { KL.villkor.splice(k, 1); klSpara(); klVillkorRita(); klGradSyn(); });
    // 30/11 (Jakob): liten kompass som visar vald sektor (varifrån vinden kommer) för riktningsvillkor
    const kompass = document.createElementNS("http://www.w3.org/2000/svg", "svg"); kompass.setAttribute("viewBox", "-12 -12 24 24"); kompass.setAttribute("width", "30"); kompass.setAttribute("height", "30");
    kompass.style.verticalAlign = "middle"; kompass.style.flex = "none";
    const ritaK = () => { kompass.textContent = ""; const riktn = v.s === "dd" || v.s === "gd"; kompass.style.display = riktn ? "" : "none"; if (!riktn) return;
      kompass.appendChild(el("circle", { r: 10, fill: "none", stroke: "#94a3b8", "stroke-width": 1 })); kompass.appendChild(el("text", { y: -6.2, "font-size": 5.5, "text-anchor": "middle", fill: "#64748b", "font-weight": 700 }, "N"));
      let a1 = klNum(v.a), a2 = klNum(v.b); if (v.op === ">=") a2 = 360; if (v.op === "<=") { a2 = a1; a1 = 0; } if (!isFinite(a1) || !isFinite(a2)) return;
      let sp = ((a2 - a1) % 360 + 360) % 360; if (sp === 0 && a2 !== a1) sp = 360; const P = g => [9 * Math.sin(g * Math.PI / 180), -9 * Math.cos(g * Math.PI / 180)];
      const [x1, y1] = P(a1), [x2, y2] = P(a1 + sp); const t_ = document.createElementNS("http://www.w3.org/2000/svg", "title"); t_.textContent = "Vind från " + Math.round(a1) + "° till " + Math.round((a1 + sp) % 360) + "° (medurs)";
      kompass.appendChild(el("path", { d: "M0 0L" + x1 + " " + y1 + "A9 9 0 " + (sp > 180 ? 1 : 0) + " 1 " + x2 + " " + y2 + "Z", fill: "rgba(37,99,235,.45)", stroke: "#1d4ed8", "stroke-width": 0.8 })); kompass.appendChild(t_); };
    for (const x of [s, op, a, b]) x.addEventListener("input", ritaK); s.addEventListener("change", ritaK); op.addEventListener("change", ritaK); ritaK();
    rad.append(s, op, a, och, b, kompass);
    // 30/11 (Jakob "Kör"): Fråga+ - villkoret kan gälla en annan station och/eller timmar tidigare
    if (KL.lage === "fragaplus") {
      const st = document.createElement("select"); st.title = "Station för villkoret"; st.style.maxWidth = "13em";
      st.add(new Option("på huvudstationen", ""));
      for (const x of (KL.idx ? KL.idx.stationer : [])) if (x.id !== KL.st) st.add(new Option("på " + klNamn(x.id, x.namn) + ((x.kalla || "smhi") === "metar" ? " (METAR)" : ""), x.id));
      st.value = v.st || ""; if (st.selectedIndex < 0) st.value = "";
      const dt = document.createElement("input"); dt.className = "koord"; dt.inputMode = "numeric"; dt.style.width = "3em"; dt.value = v.dt || 0; dt.title = "Hur många timmar FÖRE frågans tid villkoret ska gälla (0 = samma tid)";
      const dtT = document.createElement("span"); dtT.className = "karttips"; dtT.textContent = "h tidigare";
      st.addEventListener("change", () => { v.st = st.value; klSpara(); }); dt.addEventListener("input", () => { v.dt = dt.value; klSpara(); });
      rad.append(st, dt, dtT); }
    rad.append(bort); box.appendChild(rad); });
}
const klNum = x => parseFloat(String(x).replace(",", ".").replace("−", "-"));
function klUppfyller(v, x) {
  if (!isFinite(x)) return false; const a = klNum(v.a), b = klNum(v.b);
  if (v.op === ">=") return x >= a; if (v.op === "<=") return x <= a;
  if (v.s === "dd" && a > b) return x >= a || x <= b;   // sektor over norr (t.ex. 330-30)
  return x >= Math.min(a, b) && x <= Math.max(a, b);
}
// "Fyll från senaste observationen": stationens senaste timme (Observationer/mellanservern /obs)
async function klFranNu() {
  let d = typeof OBV !== "undefined" && OBV.data ? OBV.data : null;
  if (!d) try { d = await (await fetch(KL_URL + "/obs")).json(); } catch (e) {}
  let s = d && (d.st || []).find(x => String(x.id) === KL.st);
  if (!s && d) { const m_ = (d.metar || []).find(x => x.id === KL.st); if (m_) s = { n: m_.id, v: { 4: m_.ff / KL_KT, 3: m_.dd, 1: m_.T, 39: m_.Td } }; }
  if (!s) { klStatus("Ingen aktuell observation från stationen just nu."); return; }
  const v = s.v, ff = v[4] * KL_KT, nu = new Date(), V = [];
  if (isFinite(ff)) V.push({ s: "ff", op: "mellan", a: Math.max(0, Math.round(ff - 4)), b: Math.round(ff + 4) });
  if (isFinite(v[3]) && ff >= 3) V.push({ s: "dd", op: "mellan", a: Math.round((v[3] + 330) % 360), b: Math.round((v[3] + 30) % 360) });
  if (isFinite(v[1]) && isFinite(v[39])) { const sp = v[1] - v[39]; V.push({ s: "spr", op: "mellan", a: Math.max(0, Math.round((sp - 1) * 10) / 10), b: Math.round((sp + 1) * 10) / 10 }); }
  KL.villkor = V; $("klDatum").value = nu.toISOString().slice(0, 10); const h = nu.getUTCHours(); KL.h0 = (h + 21) % 24; KL.h1 = (h + 3) % 24; $("klH0").value = KL.h0; $("klH1").value = KL.h1;
  klSpara(); klVillkorRita();
  klStatus("Villkoren satta från " + s.n + " " + new Date(d.t).toISOString().slice(11, 16) + "Z: vind " + klTal(ff) + " kt" + (isFinite(v[3]) ? " från " + Math.round(v[3]) + "°" : "") + ", T − Td " + klTal(v[1] - v[39], 1) + " °C. Ändra gärna och tryck Räkna.");
}

// ---------------- tryckgradient (30/11, 3-8 stationer - Jakob "Kör på 2") ----------------
// Varje timme: de valda stationer som HAR tryck används (minst 3), och flygplatsen måste ligga innanför dem (största
// vinkelglappet sett från flygplatsen < 180°) - annars räknas timmen inte. Plan p = a + b*x + c*y anpassas med viktad
// minsta kvadrat (x, y i km från flygplatsen, vikt 1 / (1 + (r/150 km)^2) - närmare stationer väger mer).
// Geostrofisk vind: V = |grad p| / (rho f), rho = 1,25, f = 2 Omega sin(lat); lågtrycket till vänster.
// Räknar också hur ofta alla stationer fanns (D.G.stat) - redovisas i resultatet.
function klGradFunk(cs, t0, stegMs, la0, lo0) {
  const kx = 111.32 * Math.cos(la0 * Math.PI / 180), f = 2 * 7.2921e-5 * Math.sin(la0 * Math.PI / 180), rf = 1.25 * f;
  const Q = cs.map(c => { const x = (c.meta.lon - lo0) * kx, y = (c.meta.lat - la0) * 110.57, r = Math.hypot(x, y);
    return { f: c.serie[9], t0: c.meta.t0, st: c.meta.steg * 60e3, x, y, w: 1 / (1 + (r / 150) ** 2), vin: Math.atan2(y, x) }; });
  let senI = -1, sen = null; const ingen = { v: NaN, d: NaN, g: NaN, n: 0 }, stat = { timmar: 0, alla: 0, summaN: 0 };
  const G = i => { if (i === senI) return sen; senI = i; const t = t0 + i * stegMs, A = [];
    for (const q of Q) { const j = (t - q.t0) / q.st; if (!Number.isInteger(j)) continue; const p = q.f(j); if (isFinite(p)) A.push([q, p]); }
    if (A.length < 3) return (sen = ingen);
    const v = A.map(a => a[0].vin).sort((a, b) => a - b); let glapp = 2 * Math.PI - (v[v.length - 1] - v[0]); for (let k = 1; k < v.length; k++) glapp = Math.max(glapp, v[k] - v[k - 1]);
    if (glapp >= Math.PI) return (sen = ingen);   // flygplatsen ligger utanför stationerna den här timmen
    // viktad minsta kvadrat: normalekvationer 3x3 för (a, b, c)
    let S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0];
    for (const [q, p] of A) { const r = [1, q.x, q.y]; for (let a = 0; a < 3; a++) { B[a] += q.w * r[a] * p; for (let b = 0; b < 3; b++) S[a][b] += q.w * r[a] * r[b]; } }
    const det3 = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    const D0 = det3(S); if (Math.abs(D0) < 1e-9) return (sen = ingen);
    const ers = k => S.map((rad, a) => rad.map((x, b) => b === k ? B[a] : x)), bx = det3(ers(1)) / D0, by = det3(ers(2)) / D0;   // hPa/km
    const u = -(by * 0.1) / rf, vv = (bx * 0.1) / rf;
    stat.timmar++; stat.summaN += A.length; if (A.length === Q.length) stat.alla++;
    return (sen = { v: Math.hypot(u, vv) * KL_KT, d: (Math.atan2(-u, -vv) * 180 / Math.PI + 360) % 360, g: Math.hypot(bx, by) * 100, n: A.length }); };
  G.stat = stat; G.antal = Q.length; return G;
}
async function klTryckLista() {
  if (KL.tryckSt.length) return; try { const j = await (await fetch(KL_SMHI + "/parameter/9.json")).json();
    KL.tryckSt = (j.station || []).filter(s => isFinite(s.latitude)).map(s => ({ id: String(s.key), namn: s.name, lat: s.latitude, lon: s.longitude, aktiv: !!s.active, fran: s.from, till: s.to })); } catch (e) {}
}
// Automatiskt: en aktiv tryckstation per 60°-sektor runt stationen (högst 6), 40-250 km bort, helst med lång serie
// (från före 1970) och så nära som möjligt. Minst 3 sektorer måste få en station och de måste omsluta stationen.
async function klGradAuto() {
  await klTryckLista(); const mal = KL.meta || klArkiv(KL.kalla).find(s => s.id === KL.st) || klKat().find(s => s.id === KL.st); if (!mal || !isFinite(mal.lat)) return;
  const la0 = mal.lat, lo0 = mal.lon, kx = 111.32 * Math.cos(la0 * Math.PI / 180), val = [];
  const kand = KL.tryckSt.filter(s => s.aktiv && s.id !== KL.st).map(s => { const x = (s.lon - lo0) * kx, y = (s.lat - la0) * 110.57; return { s, r: Math.hypot(x, y), v: (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 }; }).filter(k => k.r > 40 && k.r < 250);
  for (let sek = 0; sek < 6; sek++) {
    const i = kand.filter(k => Math.floor(k.v / 60) === sek).sort((a, b) => (a.r + (a.s.fran > Date.UTC(1970, 0, 1) ? 80 : 0)) - (b.r + (b.s.fran > Date.UTC(1970, 0, 1) ? 80 : 0)))[0];
    if (i) val.push(i); }
  if (val.length >= 3) { KL.grad = val.map(q => q.s.id); klSpara(); } else klStatus("Hittade inte stationer runt om (minst 3 sektorer inom 250 km).");
  klGradRita(); klRitaKarta();
}
// 13/12: raden med tryckstationer visas bara när något i frågan använder geostrofisk vind/tryckgradient (eller man väljer på kartan)
function klGradSyn() { const r = $("klGradRad"); if (r) r.hidden = !((KL_STOR[KL.mal] && KL_STOR[KL.mal].grad) || KL.villkor.some(v => KL_STOR[v.s] && KL_STOR[v.s].grad) || KL.valjGrad); }
function klGradRita() {
  klGradSyn();
  const n = $("klGradNamn"); if (!n) return;
  n.textContent = KL.grad.length ? KL.grad.map(id => { const s = KL.tryckSt.find(x => x.id === id); return (s ? s.namn : klNamn(id)) + (klIArkiv(id) ? "" : " (ej hämtad)"); }).join(" · ") : "inga valda";
  $("klGradHamta").hidden = !(KL.grad.length >= 3 && KL.grad.some(id => !klIArkiv(id)));
  $("klGradValj").setAttribute("aria-pressed", String(KL.valjGrad));
}
async function klGradHamta() {
  const sakn = KL.grad.filter(id => !klIArkiv(id)); if (!sakn.length) return; const b = $("klGradHamta"); b.disabled = true;
  try { const j = await (await fetch(KL_URL + "/klimat/bestall?st=" + sakn.join(","))).json();
    if (j.fel) { klStatus("Beställningen gick inte: " + j.fel); b.disabled = false; return; }
    const t0 = Date.now(); klForlopp(true, t0); klStatus("Tryckstationerna hämtas från SMHI …");
    const tim = setInterval(async () => { let klara = 0; for (const id of sakn) { try { const r = await fetch(KL_URL + "/r2/klimat/" + id + "/meta.json", { cache: "no-store" }); if (r.ok) klara++; } catch (e) {} }
      if (klara === sakn.length || Date.now() - t0 > 15 * 60e3) { clearInterval(tim); klForlopp(false); b.disabled = false; await klIndex(); klGradRita(); klStatus(klara === sakn.length ? "Tryckstationerna är klara – tryck Räkna." : "Det tog för lång tid – försök igen."); } }, 10e3);
  } catch (e) { klStatus("Beställningen gick inte (" + e.message + ")."); b.disabled = false; }
}

// ---------------- rakna ----------------
async function klRakna() {
  if (!KL.meta) { const b = $("klBestall");
    if (b && !b.hidden) { klStatus("Stationen finns inte i arkivet än – tryck \"Hämta till arkivet\" först (tar ca 1–2 min), sedan Räkna."); b.classList.remove("klPuls"); void b.offsetWidth; b.classList.add("klPuls"); }
    else klStatus("Välj en station som finns i arkivet först."); return; }
  const M = KL_STOR[KL.mal], beh = new Set(M.p || []); for (const v of KL.villkor) for (const p of KL_STOR[v.s].p || []) beh.add(p);
  const D = {};
  // 30/11: tryckgradient - tre stationers tryck (SMHI) -> D.G(i)
  if (M.grad || KL.villkor.some(v => KL_STOR[v.s].grad)) {
    if (KL.grad.length < 3) await klGradAuto();
    if (KL.grad.length < 3) { klStatus("Välj 3–8 tryckstationer runt stationen (automatiskt eller på kartan) för den geostrofiska vinden."); return; }
    const saknar = KL.grad.filter(id => !klIArkiv(id)); if (saknar.length) { klStatus("Tryckstationerna " + saknar.map(id => klNamn(id)).join(", ") + " finns inte i arkivet – tryck \"Hämta tryckstationerna\" först."); klGradRita(); const b = $("klGradHamta"); b.classList.remove("klPuls"); void b.offsetWidth; b.classList.add("klPuls"); return; }
    klStatus("Läser trycket för " + KL.grad.length + " stationer …");
    const cs = []; for (const id of KL.grad) { const c = await klSerieAv(id, 9); if (c && c.serie[9]) cs.push(c); }
    if (cs.length < 3) { klStatus("Färre än tre av tryckstationerna har tryck."); return; }
    D.G = klGradFunk(cs, KL.meta.t0, (KL.meta.steg || 60) * 60e3, KL.meta.lat, KL.meta.lon);
  }
  klStatus("Läser " + beh.size + " parametrar …");
  for (const p of beh) { const f = await klSerie(p); if (f) D[p] = f; }
  const saknas = M.grad ? false : M.p.every(p => !D[p]); if (saknas) { klStatus(klNamn(KL.meta.id, KL.meta.namn) + " har inte " + M.n.toLowerCase() + "." + (M.p && M.p.includes(7) && /^[A-Z]{4}$/.test(KL.meta.id) ? " METAR anger ingen nederbördsmängd – välj en SMHI-station (SMHI i steg 1), t.ex. en nära flygplatsen." : "")); return; }
  for (const v of KL.villkor) if (!(KL.lage === "fragaplus" && v.st && v.st !== KL.st) && !KL_STOR[v.s].grad && (v.s === "bas" || v.s === "tak" ? KL_STOR[v.s].p.every(p => !D[p]) : KL_STOR[v.s].p.some(p => !D[p]))) { klStatus(klNamn(KL.meta.id, KL.meta.namn) + " saknar " + KL_STOR[v.s].n.toLowerCase() + " – ta bort det villkoret."); return; }
  const fx = (s, i) => { try { return KL_STOR[s].f(D, i); } catch (e) { return NaN; } };
  // 30/11: Fråga+ - villkor på annan station (tidsmatchat) och/eller timmar tidigare
  const plus = KL.lage === "fragaplus", stgM = (KL.meta.steg || 60) * 60e3, VE = [];
  for (const v of KL.villkor) {
    const st = plus && v.st && v.st !== KL.st ? v.st : null, dt = plus ? (+String(v.dt || 0).replace(",", ".") || 0) : 0;
    if (!st && !dt) { VE.push(i => fx(v.s, i)); continue; }
    if (!st) { const off = Math.round(dt * 3600e3 / stgM); VE.push(i => fx(v.s, i - off)); continue; }
    if (KL_STOR[v.s].grad) { klStatus("Tryckgradienten räknas alltid kring huvudstationen – välj \"på huvudstationen\" för det villkoret."); return; }
    for (const p of KL_STOR[v.s].p || []) await klSerieAv(st, p);
    const cc = KL_ANDRA[st]; if (!cc || !cc.meta || !Object.keys(cc.serie).length) { klStatus(klNamn(st) + " saknar " + KL_STOR[v.s].n.toLowerCase() + "."); return; }
    const stg2 = cc.meta.steg * 60e3, t02 = cc.meta.t0, Dp = {};
    for (const p in cc.serie) Dp[p] = i => { const j = (KL.meta.t0 + i * stgM - dt * 3600e3 - t02) / stg2; return Number.isInteger(j) ? cc.serie[p](j) : NaN; };
    VE.push(i => { try { return KL_STOR[v.s].f(Dp, i); } catch (e) { return NaN; } });
  }
  const m = KL.meta, dat = $("klDatum").value ? new Date($("klDatum").value + "T12:00:00Z") : new Date(), dag = 86400e3;
  const mittDag = (Date.UTC(2001, dat.getUTCMonth(), dat.getUTCDate()) - Date.UTC(2001, 0, 1)) / dag, dd = +KL.dagar || 0;
  const h0 = +KL.h0, h1 = +KL.h1, ar0 = +KL.ar0 || 0, ar1 = +KL.ar1 || 9999, troskel = klNum(KL.malV), under = KL.malOp === "<";
  const varden = [], dagMin = new Map(); let n = 0, traff = 0; const dagar = new Set(), dagarTraff = new Set(), arSet = new Set();
  const t00 = performance.now();
  const stg = (m.steg || 60) * 60e3, perDag = Math.round(dag / stg);   // 30/11: METAR = halvtimmar
  for (let i0 = 0; i0 < m.n; i0 += perDag) {
    const t = m.t0 + i0 * stg, d = new Date(t), ar = d.getUTCFullYear(); if (ar < ar0 || ar > ar1) continue;
    const doy = (Date.UTC(2001, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2001, 0, 1)) / dag; let avst = Math.abs(doy - mittDag); avst = Math.min(avst, 365 - avst);
    if (avst > dd + 1) continue;
    for (let i = i0; i < Math.min(m.n, i0 + perDag); i++) {
      const tt = m.t0 + i * stg, h = Math.floor(tt / 3600e3) % 24, dk = Math.floor(tt / dag);
      if (h0 <= h1 ? (h < h0 || h > h1) : (h < h0 && h > h1)) continue;
      const di = new Date(tt), dy = (Date.UTC(2001, di.getUTCMonth(), di.getUTCDate()) - Date.UTC(2001, 0, 1)) / dag; let a2 = Math.abs(dy - mittDag); a2 = Math.min(a2, 365 - a2); if (a2 > dd) continue;
      const x = fx(KL.mal, i); if (!isFinite(x)) continue;
      let ok = true; for (let k = 0; k < VE.length; k++) if (!klUppfyller(KL.villkor[k], VE[k](i))) { ok = false; break; } if (!ok) continue;
      n++; varden.push(x); dagar.add(dk); arSet.add(di.getUTCFullYear());
      const hit = under ? x < troskel : x >= troskel; if (hit) { traff++; dagarTraff.add(dk); }
      const q = dagMin.get(dk); if (!q || (under ? x < q[0] : x > q[0])) dagMin.set(dk, [x, tt]);
    }
  }
  const ms = Math.round(performance.now() - t00);
  const gradStat = D.G ? { ...D.G.stat, antal: D.G.antal } : null;
  klVisa({ gradStat, M, n, traff, varden, dagar: dagar.size, dagarTraff: dagarTraff.size, ar: [...arSet].sort((a, b) => a - b), dagMin, troskel, under, ms });
}
function klVisa(R) {
  const box = $("klResultat"), M = R.M, e = M.e; box.textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = "";
  const villT = KL.villkor.map(v => KL_STOR[v.s].n.toLowerCase() + " " + (v.op === "mellan" ? klTal(klNum(v.a)) + "–" + klTal(klNum(v.b)) : (v.op === ">=" ? "≥ " : "≤ ") + klTal(klNum(v.a))) + " " + KL_STOR[v.s].e +
    (KL.lage === "fragaplus" && v.st && v.st !== KL.st ? " på " + klNamn(v.st) : "") + (KL.lage === "fragaplus" && +v.dt ? " " + v.dt + " h tidigare" : "")).join(", ");
  const dat = $("klDatum").value || "i dag", h = +KL.h0 === 0 && +KL.h1 === 23 ? "alla timmar" : "kl " + p2(+KL.h0) + "–" + p2(+KL.h1) + "Z";
  const rub = document.createElement("p"); rub.style.margin = "6px 0"; rub.innerHTML = "";
  rub.append(klNamn(KL.meta.id, KL.meta.namn) + " · " + dat + klDygnTxt() + " · " + h + (R.ar.length ? " · " + R.ar[0] + "–" + R.ar[R.ar.length - 1] + " (" + R.ar.length + " år)" : "") + (villT ? " · när " + villT : ""));
  box.appendChild(rub);
  if (!R.n) { box.append("Inga timmar uppfyller villkoren (och har " + M.n.toLowerCase() + "). Vidga villkoren eller årstiden."); return; }
  const v = R.varden.sort((a, b) => a - b), pc = q => v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))], d = M.e === "ft" || M.e === "m" ? 0 : 1;
  const fv = x => KL.mal === "tak" && x >= 99999 ? "inget tak" : klTal(x, d), enh = (KL.meta.steg || 60) === 30 ? "halvtimmar" : "timmar";   // 30/11: METAR = halvtimmar
  const tab = document.createElement("table"); tab.className = "obvstat";
  const rad = (a, b) => { const tr = document.createElement("tr"), t1 = document.createElement("th"), t2 = document.createElement("td"); t1.textContent = a; t2.textContent = b; tr.append(t1, t2); tab.appendChild(tr); };
  rad("Underlag", R.n + " " + enh + " på " + R.dagar + " dygn" + (R.n < 200 ? " – LITET UNDERLAG" : ""));
  if (R.gradStat && R.gradStat.timmar) rad("Tryckstationer", "alla " + R.gradStat.antal + " fanns " + klTal(100 * R.gradStat.alla / R.gradStat.timmar) + " % av de timmar gradienten kunde räknas, i snitt " + klTal(R.gradStat.summaN / R.gradStat.timmar, 1) + " stationer (minst 3 som omsluter stationen)");
  rad((R.under ? "Under " : "Minst ") + klTal(R.troskel) + " " + e, klTal(100 * R.traff / R.n, 1) + " % av " + enh + "na (" + R.traff + ") · " + klTal(100 * R.dagarTraff / R.dagar, 1) + " % av dygnen (" + R.dagarTraff + ")");
  rad("Lägsta / högsta", fv(v[0]) + " / " + fv(v[v.length - 1]) + " " + e);
  rad("Percentiler", "1 %: " + fv(pc(0.01)) + " · 5 %: " + fv(pc(0.05)) + " · 10 %: " + fv(pc(0.1)) + " · median: " + fv(pc(0.5)) + " · 90 %: " + fv(pc(0.9)) + " " + e);
  box.appendChild(tab);
  if (R.traff === 0) { const p = document.createElement("p"); p.style.margin = "4px 0"; p.style.fontWeight = "700";
    p.textContent = "Har aldrig hänt i underlaget (" + R.n + " timmar). " + (R.n >= 500 ? "Går det dit är det ovanligt för läget." : "Underlaget är dock litet."); box.appendChild(p); }
  // fordelning
  const sv = $("klHist"); let kanter;
  if (M.e === "ft") kanter = [0, 200, 300, 500, 800, 1000, 1500, 2000, 3000, 5000, 1e9]; else if (KL.mal === "vis") kanter = [0, 800, 1500, 3000, 5000, 8000, 10000, 1e9];
  else { const sp = Math.max(1e-6, v[v.length - 1] - v[0]), st = [0.5, 1, 2, 5, 10, 20, 50].find(q => sp / q <= 14) || 100; kanter = []; for (let x = Math.floor(v[0] / st) * st; x <= v[v.length - 1] + st * 0.001; x += st) kanter.push(+x.toFixed(6)); kanter.push(kanter[kanter.length - 1] + st); }
  const nb = kanter.length - 1, c = new Array(nb).fill(0); for (const x of v) { let k = kanter.findIndex((a, j) => j < nb && x >= a && x < kanter[j + 1]); if (k < 0) k = nb - 1; c[k]++; }
  const W = 380, H = 150, xL = 34, xR = W - 6, yT = 8, yB = H - 32, bw = (xR - xL) / nb, ymax = Math.max(1, ...c) / R.n * 100, Y = q => yB - q / ymax * (yB - yT);
  sv.setAttribute("viewBox", "0 0 " + W + " " + H); sv.style.width = "100%"; const dim = ledFarg("--dim"), fg = ledFarg("--fg");
  for (const q of [0, ymax / 2, ymax]) sv.appendChild(el("text", { x: xL - 4, y: Y(q) + 3, "font-size": 9, "text-anchor": "end", fill: dim }, Math.round(q) + " %"));
  c.forEach((k, j) => { const q = 100 * k / R.n, a = kanter[j], b = kanter[j + 1], x0 = xL + j * bw, hit = R.under ? b <= R.troskel : a >= R.troskel;
    const r = el("rect", { x: x0 + 1, y: Y(q), width: bw - 2, height: yB - Y(q), fill: hit ? "#dc2626" : "#60a5fa" }); const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
    t.textContent = klTal(a, d) + (b < 1e8 ? "–" + klTal(b, d) : "+") + " " + e + ": " + k + " timmar (" + klTal(q, 1) + " %)"; r.appendChild(t); sv.appendChild(r);
    sv.appendChild(el("text", { x: x0 + bw / 2, y: yB + 11, "font-size": 8.5, "text-anchor": "middle", fill: dim }, b < 1e8 ? (M.e === "ft" ? String(a) : klTal(a, d)) : "≥" + klTal(a, d))); });
  sv.appendChild(el("line", { x1: xL, x2: xR, y1: yB, y2: yB, stroke: fg, "stroke-width": 0.8 }));
  sv.appendChild(el("text", { x: (xL + xR) / 2, y: yB + 25, "font-size": 9.5, "text-anchor": "middle", fill: dim }, M.n + " (" + e + ") · andel av timmarna · rött = " + (R.under ? "under" : "minst") + " tröskeln"));
  // lagsta (eller hogsta) fallen, ett per dygn
  const L = [...R.dagMin.values()].sort((a, b) => R.under ? a[0] - b[0] : b[0] - a[0]).slice(0, 12), ut = $("klLista");
  const h4 = document.createElement("b"); h4.textContent = (R.under ? "Lägsta" : "Högsta") + " fallen (ett per dygn):"; ut.appendChild(h4);
  const ul = document.createElement("div"); ul.style.fontSize = "12px"; ul.style.columns = "2"; for (const [x, t] of L) { const r = document.createElement("div"); r.textContent = klDatumText(t).replace(/(\d\d)Z$/, (q, h) => h + ":" + p2(new Date(t).getUTCMinutes()) + "Z") + "  " + fv(x) + " " + e; ul.appendChild(r); } ut.appendChild(ul);
  const not = document.createElement("p"); not.className = "karttips"; not.style.margin = "4px 0";
  not.textContent = "Räknat på " + R.ms + " ms. Timmar inom samma väderläge hänger ihop - räkna hellre i dygn än i timmar. Mätsätten har bytts (manuellt → automat/ceilometer) - välj gärna bara senare år. Väljer man \"bara 2000 och senare\" blir jämförelsen rättvisare för molnbas och sikt.";
  ut.appendChild(not); klStatus("Klart.");
}

// ---------------- flik ----------------
function klimLage(nytt) {
  const pa = nytt === "klim", v = $("vyKlim"); if (!v) return; v.hidden = !pa; $("flikKlim").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("klim", pa);
  document.body.classList.toggle("klimTaf", pa && KL.lage === "taf");
  if (!pa) { const g = $("kKlim"); if (g) g.textContent = ""; klEuropa(); return; }
  $("underrubrik").textContent = "TAF-kontroll · vad flygplatserna och stationerna har observerat under liknande förhållanden (METAR, SMHI och utland, hela historiken)"; klEuropa();
  if (KL.lage === "taf") klTafPlatser().then(() => klRitaKarta());
  if (!KL.idx) klIndex().then(klValjStation); else { klRitaKarta(); if (!KL.meta) klValjStation(); }
}
(function klimInit() {
  if (!$("flikKlim")) return;
  const fyll = (id, k) => { const e = $(id); e.value = KL[k]; e.addEventListener("input", () => { KL[k] = e.value; klSpara(); }); };
  fyll("klDagar", "dagar"); fyll("klH0", "h0"); fyll("klH1", "h1"); fyll("klAr0", "ar0"); fyll("klAr1", "ar1"); fyll("klMalV", "malV");
  // 16/12 (Jakob): knappar Hela året (± 183 dygn) och Alla tider (00-23 UTC). Knappen visas intryckt när värdet stämmer.
  { const ha = $("klHelaAret"), at = $("klAllaTider"), syn = () => { if (ha) ha.setAttribute("aria-pressed", +KL.dagar >= 183); if (at) at.setAttribute("aria-pressed", +KL.h0 === 0 && +KL.h1 === 23); };
    const satt = (id, k, v) => { const e = $(id); e.value = v; KL[k] = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
    if (ha) ha.addEventListener("click", () => { satt("klDagar", "dagar", +KL.dagar >= 183 ? 15 : 183); syn(); });
    if (at) at.addEventListener("click", () => { if (+KL.h0 === 0 && +KL.h1 === 23) { const h = new Date().getUTCHours(); satt("klH0", "h0", (h + 21) % 24); satt("klH1", "h1", (h + 3) % 24); } else { satt("klH0", "h0", 0); satt("klH1", "h1", 23); } syn(); });
    for (const id of ["klDagar", "klH0", "klH1"]) $(id).addEventListener("input", syn); syn(); }
  const ms = $("klMal"); for (const [x, o] of Object.entries(KL_STOR)) if (x !== "dd" && x !== "gd") ms.add(new Option(o.n, x)); ms.value = KL.mal;
  const enh = () => { $("klMalEnh").textContent = KL_STOR[KL.mal].e; }; enh();
  ms.addEventListener("change", () => { KL.mal = ms.value; klGradSyn(); const std = { bas: 500, vis: 1500, ff: 25, fx: 35, T: 0, Td: 0, spr: 1, N: 7, p: 1000, rr: 1 }; KL.malV = std[KL.mal] ?? 0; $("klMalV").value = KL.malV; KL.malOp = ["bas", "vis", "T", "spr", "p"].includes(KL.mal) ? "<" : ">="; $("klMalOp").value = KL.malOp; enh(); klSpara(); });
  $("klMalOp").value = KL.malOp; $("klMalOp").addEventListener("change", e => { KL.malOp = e.target.value; klSpara(); });
  $("klDatum").value = new Date().toISOString().slice(0, 10);
  $("klStation").addEventListener("change", e => { KL.st = e.target.value; klSpara(); klValjStation(); });
  // 16/12 (Jakob): sökfält - namn, stationsnummer eller ICAO, i alla källor. Högst 12 träffar som knappar; Enter väljer den första.
  { const sok = $("klSok"), tr = $("klSokTraff"), norm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae");
    const valj = s => { KL.st = s.id; klSpara(); sok.value = ""; tr.hidden = true; tr.textContent = ""; klStationLista(); klValjStation();
      if (isFinite(s.lat) && typeof satVb === "function") { const k = tillKarta(s.lat, s.lon); satVb(k.x - 60, k.y - 45, 120); } };
    let traff = [];
    sok.addEventListener("input", () => { const q = norm(sok.value.trim()); tr.textContent = ""; traff = [];
      if (q.length < 2) { tr.hidden = true; return; }
      const sett = new Set(), alla = (KL.idx ? KL.idx.stationer : []).concat(klKat());
      for (const s of alla) { if (sett.has(s.id) || s.aktiv === false) continue; const n = norm(s.namn) + " " + norm(s.id) + " " + norm(s.icao);
        if (n.includes(q)) { sett.add(s.id); traff.push(s); } }
      traff.sort((a, b) => (norm(a.namn).startsWith(q) || norm(a.id) === q || norm(a.icao) === q ? 0 : 1) - (norm(b.namn).startsWith(q) || norm(b.id) === q || norm(b.icao) === q ? 0 : 1) || (klIArkiv(a.id) ? 0 : 1) - (klIArkiv(b.id) ? 0 : 1));
      for (const s of traff.slice(0, 12)) { const k = klKallaFor(s.id), b = document.createElement("button"); b.type = "button"; b.className = "sek liten";
        b.textContent = (k === "metar" ? s.id + (s.namn && s.namn !== s.id ? " " + s.namn : "") + " · METAR" : klNamn(s.id, s.namn) + (k === "smhi" ? " · SMHI" : "")) + (klIArkiv(s.id) ? " ✓" : "");
        b.title = klIArkiv(s.id) ? "Finns i arkivet" : "Hämtas till arkivet vid val"; b.addEventListener("click", () => valj(s)); tr.appendChild(b); }
      if (!traff.length) tr.appendChild(document.createTextNode("Inga träffar – för en flygplats som saknas: skriv ICAO-koden i rutan Annan flygplats."));
      tr.hidden = false; });
    sok.addEventListener("keydown", e => { if (e.key === "Enter" && traff.length) { e.preventDefault(); valj(traff[0]); } if (e.key === "Escape") { sok.value = ""; tr.hidden = true; } }); }
  $("klBestall").addEventListener("click", klBestall); $("klRakna").addEventListener("click", async () => { klSnurra("Räknar …"); await klVila(); try { await klRakna(); } catch (e) { klStatus("Fel: " + e.message); } finally { $("klSnurra").hidden = true; if (/^Räknar/.test($("klStInfo").textContent)) klStatus("Klart."); } });
  $("klLagg").addEventListener("click", () => { KL.villkor.push({ s: "ff", op: ">=", a: 20, b: "" }); klSpara(); klVillkorRita(); });
  $("klNu").addEventListener("click", klFranNu);
  klVillkorRita();
  // 30/11: källa SMHI-station / METAR (Iowa)
  const kal = () => { $("klKallaSmhi").setAttribute("aria-pressed", String(KL.kalla === "smhi")); $("klKallaMetar").setAttribute("aria-pressed", String(KL.kalla === "metar")); if ($("klKallaUtland")) $("klKallaUtland").setAttribute("aria-pressed", String(KL.kalla === "utland")); klEuropa(); $("klIcaoRad").hidden = KL.kalla !== "metar" || KL.lage === "taf"; };
  const bytKalla = async k => { if (KL.kalla === k) return; KL.senast = KL.senast || {}; KL.senast[KL.kalla] = KL.st; KL.kalla = k; if (k === "utland") await klUtlandLadda(); const a = klArkiv(k);
    KL.st = k === "metar" ? (a[0] ? a[0].id : "ESCM") : k === "utland" ? (a[0] ? a[0].id : "FIMU0002974") : (klArkiv("smhi")[0] || { id: "97530" }).id; if (KL.senast[k]) KL.st = KL.senast[k];   /* tillbaka till stationen man hade i den källan */ klSpara(); kal(); klStationLista(); klValjStation(); };
  if ($("klKallaUtland")) $("klKallaUtland").addEventListener("click", () => bytKalla("utland"));
  $("klKallaSmhi").addEventListener("click", () => bytKalla("smhi")); $("klKallaMetar").addEventListener("click", () => bytKalla("metar")); kal();
  $("klIcaoOk").addEventListener("click", () => { const v = $("klIcao").value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(v)) { klStatus("Skriv en ICAO-kod med fyra bokstäver, t.ex. ESCM."); return; } KL.st = v; klSpara(); klStationLista(); klValjStation(); });
  $("klGradAuto").addEventListener("click", () => klGradAuto());
  $("klGradValj").addEventListener("click", async () => { KL.valjGrad = !KL.valjGrad; if (KL.valjGrad) { await klTryckLista(); klStatus("Klicka på tre tryckstationer (blå prickar) på kartan. Den äldsta byts ut när du väljer en fjärde."); } klGradRita(); klRitaKarta(); });
  $("klGradHamta").addEventListener("click", klGradHamta);
  klTryckLista().then(klGradRita);
  $("flikKlim").addEventListener("click", () => bytLage("klim"));
  new MutationObserver(() => { if (lage === "klim") klRitaKarta(); }).observe($("karta"), { attributes: true, attributeFilter: ["viewBox"] });
  if (typeof lage !== "undefined" && lage === "klim") klimLage("klim");
})();

// ===================================================================
//  KLIMAT: TAF-KOLL OCH FÖRLOPP (NYTT 30/11, Jakob "kör")
// ===================================================================
// Läge "TAF-koll": klistra in en TAF -> flygplatsens station (SMHI-station närmast flygplatsen, eller METAR-arkivet)
// -> för varje grupp: hur vanligt är vindläget vid den årstiden och de timmarna, och hur ofta har molnbas/sikt/by
// varit som i gruppen när vinden var liknande (± 30°, ± 5 kt). PROB30/40 jämförs med andelen dygn.
// Läge "Förlopp": villkor kl T1 (t.ex. sikt < 1000 m kl 06Z) -> hur ofta och när utfallet inträffar före kl T2.
// Båda räknar på samma årstid (datum ± dygn) och år som "Fråga". Villkorad klimatologi - en rimlighetskontroll, inte facit.
const KL_DAG = 86400e3;
const KL_LAGETEXT = {   // 13/12: en rad om vad läget gör och vad man fyller i
  fraga: "Hur har en storhet (t.ex. lägsta molnbas) fördelat sig när villkoren var uppfyllda? Välj station i listan eller på kartan (grön = finns i arkivet, grå = kan hämtas), årstid, villkor och vad du vill titta på – tryck Räkna.",
  taf: "Klicka på en flygplats på kartan – gällande TAF hämtas och för varje grupp visas hur vanligt vädret i gruppen har varit vid samma årstid, vind, temperaturläge och T − Td (flygplatsens METAR-arkiv). Du kan också klistra in en TAF.",
  extrem: "Högsta och lägsta värden för en storhet vid stationen – välj station, årstid (± 183 dygn = hela året), timmar och år, och storheten – tryck Räkna. Datum och tid för varje fall och årets rekord.",
  forlopp: "Ett villkor vid en tid och ett utfall senare samma dygn, t.ex. hur ofta och när morgondimman lättar. Välj station i listan eller på kartan, årstid och de två raderna – tryck Räkna." };
function klLageVal(l) {
  KL.lage = l; lagra("mt:klimLage", l);
  const frag = l === "fraga" || l === "fragaplus", taf = l === "taf", forl = l === "forlopp", ext = l === "extrem"; if (frag) { KL.plus = l === "fragaplus"; lagra("mt:klimPlus", KL.plus ? "1" : ""); }
  $("klLageFraga").setAttribute("aria-pressed", String(frag)); $("klLagePlus").setAttribute("aria-pressed", String(l === "fragaplus")); $("klLageTaf").setAttribute("aria-pressed", String(taf)); $("klLageForlopp").setAttribute("aria-pressed", String(forl)); if ($("klLageExtrem")) { $("klLageExtrem").setAttribute("aria-pressed", String(ext)); $("klExtremDel").hidden = $("klExtremSteg").hidden = !ext; }
  $("klFragaDel").hidden = !frag; $("klTafDel").hidden = $("klTafSteg").hidden = !taf; $("klForloppDel").hidden = $("klForloppSteg").hidden = !forl;
  // TAF-koll tar stationen ur TAF:ens flygplatskod och dagen ur TAF:en - stationslistan och datumet styr inget där
  $("klTimRad").hidden = !(frag || ext); $("klDatumFalt").hidden = taf; $("klStationFalt").hidden = taf; $("klSokFalt").hidden = taf; if (taf) $("klSokTraff").hidden = true; $("klIcaoRad").hidden = taf;   /* 16/12: alltid (en lista för alla källor) */
  $("klSteg2Text").textContent = taf ? "Källa (stationen tas ur TAF:en)" : "Station";
  if (taf) { klStatus("Stationen väljs ur TAF:ens flygplatskod när du trycker Kolla TAF."); $("klStDet").hidden = true; }
  else if (KL.meta) { const m = KL.meta, st = (m.steg || 60) * 60e3; klStatus(klNamn(m.id, m.namn) + " · " + new Date(m.t0).getUTCFullYear() + "–" + new Date(m.t0 + (m.n - 1) * st).getUTCFullYear()); $("klStDet").hidden = false; }
  $("klLageText").textContent = KL_LAGETEXT[frag ? "fraga" : l] || "";
  document.body.classList.toggle("klimTaf", taf);
  if (taf) klTafPlatser().then(() => klRitaKarta()); else klRitaKarta();   // 14/12: kartan visar TAF-flygplatserna i TAF-kontrollen
  const vt = $("klVillkorText"); if (vt) vt.textContent = l === "fragaplus" ? "(alla ska gälla – var och en på sin station och sin tid: samma timme som frågan, eller så många timmar tidigare som anges)" : "(alla ska gälla samma timme)";
  klVillkorRita();   // 30/11: Fråga+ visar station och tidsförskjutning per villkor
  $("klResultat").textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = "";
}
// gemensam genomgång: alla index som ligger inom årstiden (mitt ± dd dygn) och åren
function klIter(m, mittDag, dd, ar0, ar1, cb) {
  const stg = (m.steg || 60) * 60e3, perDag = Math.round(KL_DAG / stg);
  for (let i0 = 0; i0 < m.n; i0 += perDag) {
    const t = m.t0 + i0 * stg, d = new Date(t), ar = d.getUTCFullYear(); if (ar < ar0 || ar > ar1) continue;
    const doy = (Date.UTC(2001, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2001, 0, 1)) / KL_DAG; let a = Math.abs(doy - mittDag); a = Math.min(a, 365 - a); if (a > dd) continue;
    for (let i = i0; i < Math.min(m.n, i0 + perDag); i++) { const tt = m.t0 + i * stg; cb(i, tt, Math.floor(tt / KL_DAG), Math.floor(tt / 3600e3) % 24, Math.floor(tt / 60e3) % 60); }
  }
}
const klDygnTxt = () => +KL.dagar >= 183 ? " · hela året" : " ± " + KL.dagar + " dygn";   // 16/12
// 16/12 (Jakob: "händer inget" med nederbörd i Extremer): statusraden står högst upp, långt från knappen. Nu blir knappen gul
// med snurra medan det räknas, och blir det inget resultat visas orsaken (statusraden) som en ruta där resultatet skulle stått.
async function klKorMedInfo(knappId, txt, fn) {
  const b = $(knappId), ut = $("klResultat"); if (b.classList.contains("tsHamtar")) return; const t0 = b.textContent;
  b.classList.add("tsHamtar"); b.textContent = "Räknar …"; ut.textContent = ""; klSnurra(txt); await klVila();
  try { await fn(); } catch (e) { klStatus("Fel: " + e.message); }
  finally { b.classList.remove("tsHamtar"); b.textContent = t0; $("klSnurra").hidden = true; if (/^(Räknar|Letar|Läser)/.test($("klStInfo").textContent)) klStatus("Klart.");
    if (!ut.firstChild) { const d = document.createElement("div"); d.className = "klGammal"; d.textContent = "ⓘ Inget resultat: " + ($("klStInfo").textContent || "okänd orsak"); ut.appendChild(d); } }
}
// 16/12: vindvalet i TAF-kontroll (sparas i mt:klTafVind)
function klTafVindVal() { const egen = $("klTafEgenKn") && $("klTafEgenKn").getAttribute("aria-pressed") === "true";
  return { ingen: !egen && $("klTafVind") && $("klTafVind").value === "ingen", egen, dd: klNum($("klTafEgDd") ? $("klTafEgDd").value : ""), ff: klNum($("klTafEgFf") ? $("klTafEgFf").value : ""),
    tD: +($("klTafVtD") ? $("klTafVtD").value : 30) || 30, tF: +($("klTafVtF") ? $("klTafVtF").value : 5) || 5 }; }
function klTafVindTxt() { const V = klTafVindVal(); if (V.ingen) return " · alla vindar (inget vindfilter)";
  return (V.egen ? " · egen vind " + (isFinite(V.dd) ? p3(Math.round(V.dd)) + "°" : "") + (isFinite(V.ff) ? " " + Math.round(V.ff) + " kt" : "") : " · TAF:ens vind") + " ± " + V.tD + "° och ± " + V.tF + " kt"; }
const klMittDag = d => (Date.UTC(2001, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2001, 0, 1)) / KL_DAG;
async function klLadda(stor) { const D = {}; for (const s of stor) for (const p of KL_STOR[s].p || []) if (!D[p]) { const f = await klSerie(p); if (f) D[p] = f; } return D; }
const klV = (D, s, i) => { try { return KL_STOR[s].f(D, i); } catch (e) { return NaN; } };

// ---------------- TAF-tolkning (som verktyg/taf_poang.py) ----------------
function klTafGrupp(tok) {
  const o = {};
  for (const t of tok) {
    let m = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT$/.exec(t); if (m) { o.dd = m[1] === "VRB" ? null : +m[1]; o.ff = +m[2]; o.fx = m[3] ? +m[3] : null; continue; }
    if (t === "CAVOK") { o.sikt = 9999; o.tak = 99999; o.wx = []; continue; }
    if (/^\d{4}$/.test(t)) { o.sikt = +t; continue; }
    m = /^(FEW|SCT|BKN|OVC|VV)(\d{3})/.exec(t); if (m) { if (/BKN|OVC|VV/.test(m[1])) o.tak = Math.min(o.tak ?? 99999, +m[2] * 100); else o.tak = o.tak ?? 99999; o.lagsta = Math.min(o.lagsta ?? 99999, +m[2] * 100); continue; }
    if (/^(NSC|SKC|NCD|CLR)$/.test(t)) { o.tak = 99999; continue; }
    if (t === "NSW") { o.wx = []; continue; }
    if (/^[+-]?(VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|HZ)+$/.test(t)) (o.wx = o.wx || []).push(t);
  }
  return o;
}
function klLasTaf(txt) {
  const t = txt.toUpperCase().replace(/=/g, " ").split(/\s+/).filter(Boolean);
  const icao = t.find(x => /^[A-Z]{4}$/.test(x) && !["TAF", "AMD", "COR", "BECMG", "TEMPO", "CAVOK", "PROB"].includes(x));
  const vi = t.findIndex(x => /^\d{4}\/\d{4}$/.test(x)); if (vi < 0 || !icao) throw new Error("hittar inte flygplats eller giltighet (t.ex. 0606/0615)");
  const [g0, g1] = t[vi].split("/"), d0 = +g0.slice(0, 2), h0 = +g0.slice(2), rel = s => { let d = +s.slice(0, 2) - d0; if (d < 0) d += 31; return d * 24 + +s.slice(2, 4) - h0; };
  const slut = rel(g1), G = []; let akt = { typ: "Grundläge", fran: 0, till: slut, tok: [] };
  for (let k = vi + 1; k < t.length; k++) { const x = t[k];
    if (x === "BECMG" || x === "TEMPO" || /^PROB\d0$/.test(x) || /^FM\d{6}$/.test(x)) {
      G.push(akt); let typ = x; if (/^PROB/.test(x) && t[k + 1] === "TEMPO") { typ += " TEMPO"; k++; }
      if (/^FM/.test(x)) { akt = { typ: "FM", fran: rel(x.slice(2, 6)), till: slut, tok: [] }; continue; }
      const m = /^(\d{4})\/(\d{4})$/.exec(t[k + 1] || ""); akt = { typ, fran: m ? rel(m[1]) : 0, till: m ? rel(m[2]) : slut, tok: [] }; if (m) k++; continue; }
    akt.tok.push(x); }
  G.push(akt); for (const g of G) g.el = klTafGrupp(g.tok);
  // effektivt läge per grupp: grundläge + BECMG/FM före gruppen; TEMPO/PROB = läget + gruppens element
  let bas = { ...G[0].el };
  for (const g of G) { if (g.typ === "Grundläge") { g.eff = { ...bas }; continue; }
    if (g.typ === "FM") { bas = { ...g.el }; g.eff = { ...bas }; continue; }
    if (g.typ === "BECMG") { bas = { ...bas, ...g.el }; g.eff = { ...bas }; g.till = slut; continue; }
    g.eff = { ...bas, ...g.el }; }
  return { icao, dag: d0, h0, slut, grupper: G, text: t.join(" ") };
}
// flygplats -> närmaste SMHI-station (helst "Flygplats" i namnet inom 15 km)
// 16/12 (sammanslagningen): TAF-kontrollen väljer källa själv - METAR först (den har molntak). Svensk flygplats = METAR-arkivet
// (Iowa). Utländsk: NOAA-stationen med samma flygplatskod (METAR), annars MET Norway (Frost) med samma kod, annars närmaste NOAA
// inom 25 km, annars METAR från Iowa.
function klStationFor(icao) {
  if (/^ES/.test(icao)) return { id: icao };
  const u = KL.utland.find(s => s.icao === icao && s.kalla === "ghcnh") || KL.utland.find(s => s.icao === icao && s.kalla === "frost"); if (u) return u;
  const f = (typeof FLYG !== "undefined" ? FLYG : []).find(x => x[0] === icao) || (typeof FLYG_EU !== "undefined" ? FLYG_EU : []).find(x => x[0] === icao);
  if (f) { const km0 = s => Math.hypot((s.lon - f[3]) * 111.32 * Math.cos(f[2] * Math.PI / 180), (s.lat - f[2]) * 110.57);
    const n = KL.utland.filter(s => s.kalla === "ghcnh").map(s => ({ s, d: km0(s) })).sort((a, b) => a.d - b.d)[0]; if (n && n.d < 25) return n.s; }
  return { id: icao };
}
async function klTafKoll() {
  const ut = $("klResultat"); ut.textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = "";
  let T; try { T = klLasTaf($("klTafText").value); } catch (e) { klStatus("Kunde inte läsa TAF:en: " + e.message); return; }
  // station
  await klUtlandLadda(); { const st = klStationFor(T.icao); if (KL.st !== st.id || !KL.meta) { KL.st = st.id; klSpara(); klStationLista(); await klValjStation(); } }
  if (!KL.meta) { klStatus(T.icao + ": stationen (" + klNamn(KL.st) + ") finns inte i arkivet än – tryck \"Hämta till arkivet\" och sedan Kolla TAF igen."); const b = $("klBestall"); b.classList.remove("klPuls"); void b.offsetWidth; b.classList.add("klPuls"); return; }
  const man = +$("klTafManad").value, ar = new Date().getUTCFullYear(), datum = new Date(Date.UTC(ar, man, Math.min(T.dag, 28 + (man === 1 ? 0 : 2)), T.h0));
  const metar = KL.meta.kalla === "metar", takS = $("klTafMoln").value === "bas" && !metar ? "bas" : "tak";
  klSnurra("Läser arkivet för " + klNamn(KL.st, KL.meta.namn) + " …"); await klVila();
  const D = await klLadda(["ff", "dd", "fx", "vis", takS, "rr", "T", "Td"]); const m = KL.meta, mitt = klMittDag(datum), dd = +KL.dagar || 15, ar0 = +KL.ar0 || 0, ar1 = +KL.ar1 || 9999;
  // 14/12: temperaturläge och T − Td som prognosen (valfria villkor)
  const villT = $("klTafTemp") && $("klTafTemp").checked, villS = $("klTafSpr") && $("klTafSpr").checked; let P = null;
  if (villT || villS) { klSnurra("Hämtar senaste METAR och prognos för temperatur och daggpunkt …"); const pl = (KL.tafPl || []).find(x => x.id === T.icao) || klIArkiv(KL.st) || {}; P = await klTafPrognos(T, +pl.lat, +pl.lon); }
  const rad = []; const pr = x => klTal(x, x < 10 ? 1 : 0) + " %";
  for (const g of T.grupper) {
    const tim = new Set(); for (let k = g.fran; k < g.till; k++) tim.add((T.h0 + k) % 24); if (!tim.size) continue;
    const e = g.eff, harVind = isFinite(e.ff);
    // prognosens temperatur och T − Td för gruppens timmar (median) -> villkor på arkivtimmarna
    let pT = NaN, pS = NaN, pK = new Set(); if (P) { const v = []; for (let k = g.fran; k < g.till; k++) { const q = P.vid(k); if (q) { v.push(q); pK.add(q.k); } } pT = klMedian(v.map(q => q.T)); pS = Math.max(0, klMedian(v.map(q => q.T - q.Td))); }
    const tKl = villT ? klTKlass(pT) : null, sOk = villS && isFinite(pS);
    const tempOk = i => { if (tKl) { const t = klV(D, "T", i); if (!isFinite(t) || klTKlass(t) !== tKl) return false; }
      if (sOk) { const t = klV(D, "T", i), d_ = klV(D, "Td", i); if (!isFinite(t) || !isFinite(d_)) return false; const s_ = t - d_; if (s_ < pS - 1.5 || s_ > pS + 1.5) return false; } return true; };
    // 16/12 (Jakob): vinden kan vara TAF:ens, egen (samma för alla grupper) eller inget filter; toleranser valbara
    const VV = klTafVindVal(), ev = VV.egen ? { dd: VV.dd, ff: VV.ff } : { dd: e.dd, ff: e.ff }, harV = !VV.ingen && isFinite(ev.ff);
    const vindOk = i => { if (!harV) return true; const ff = klV(D, "ff", i), d_ = klV(D, "dd", i); if (!isFinite(ff) || Math.abs(ff - ev.ff) > VV.tF) return false;
      if (ev.dd == null || !isFinite(ev.dd) || ev.ff < 5 || ff < 5) return true; if (!isFinite(d_)) return false; const x = Math.abs(d_ - ev.dd); return Math.min(x, 360 - x) <= VV.tD; };
    // påståenden att kolla i gruppen
    const pst = [];
    const takV = g.typ === "Grundläge" || g.el.tak !== undefined ? e.tak : undefined;
    if (takV !== undefined) pst.push(takV < 5000 ? { n: (takS === "tak" ? "molntak" : "lägsta molnbas") + " ≤ " + takV + " ft", f: i => { const x = klV(D, takS, i); return isFinite(x) ? x <= takV + 50 : null; } }
                                                : { n: (takS === "tak" ? "inget molntak under 1500 ft" : "lägsta molnbas ≥ 1500 ft"), f: i => { const x = klV(D, takS, i); return isFinite(x) ? x >= 1500 : null; } });
    const siktV = g.typ === "Grundläge" || g.el.sikt !== undefined ? e.sikt : undefined;
    if (siktV !== undefined && D[12]) pst.push(siktV < 5000 ? { n: "sikt ≤ " + siktV + " m", f: i => { const x = klV(D, "vis", i); return isFinite(x) ? x <= siktV * 1.05 : null; } }
                                                    : { n: "sikt ≥ 5 km", f: i => { const x = klV(D, "vis", i); return isFinite(x) ? x >= 5000 : null; } });
    if (g.el.fx && D[21]) pst.push({ n: "by ≥ " + (g.el.fx - 5) + " kt", f: i => { const x = klV(D, "fx", i); return isFinite(x) ? x >= g.el.fx - 5 : null; } });
    if ((g.el.wx || []).some(w => /RA|SN|DZ|SH|PL|SG/.test(w)) && D[7]) pst.push({ n: "nederbörd ≥ 0,1 mm/h", f: i => { const x = klV(D, "rr", i); return isFinite(x) ? x >= 0.1 : null; } });
    if ((g.el.wx || []).some(w => /FG/.test(w)) && D[12]) pst.push({ n: "dimma (sikt < 1000 m)", f: i => { const x = klV(D, "vis", i); return isFinite(x) ? x < 1000 : null; } });
    let nAlla = 0, nVind = 0, nTemp = 0; const R = pst.map(() => ({ n: 0, ja: 0, dagar: new Set(), dagarJa: new Set() }));
    klSnurra("Kontrollerar " + g.typ.toLowerCase() + " (grupp " + (rad.length + 1) + " av " + T.grupper.length + ") …"); await klVila();
    klIter(m, mitt, dd, ar0, ar1, (i, tt, dk, h) => { if (!tim.has(h)) return; if (!isFinite(klV(D, "ff", i))) return; nAlla++; if (!vindOk(i)) return; nVind++; if (!tempOk(i)) return; nTemp++;
      pst.forEach((p, k) => { const v = p.f(i); if (v === null) return; R[k].n++; R[k].dagar.add(dk); if (v) { R[k].ja++; R[k].dagarJa.add(dk); } }); });
    const prob = /^PROB(\d0)/.exec(g.typ), vindT = (VV.ingen ? "<s>" : "") + (harVind ? (e.dd == null ? "VRB" : String(e.dd).padStart(3, "0")) + "/" + e.ff + " kt" : "–") + (VV.ingen ? "</s><br><span class='karttips'>inget vindfilter</span>" : VV.egen ? "<br><span class='karttips'>räknat med egen " + (isFinite(ev.dd) ? p3(Math.round(ev.dd)) : "–") + "/" + (isFinite(ev.ff) ? Math.round(ev.ff) : "–") + " kt</span>" : "");
    rad.push({ g, vindT, vindAndel: nAlla ? 100 * nVind / nAlla : NaN, nVind, nTemp, tKl, pT, pS: sOk ? pS : NaN, pK: [...pK], R, pst, prob: prob ? +prob[1] : null });
  }
  // visning
  const p0 = document.createElement("p"); p0.style.margin = "6px 0";
  p0.textContent = T.icao + " → " + klNamn(KL.st, KL.meta.namn) + (metar ? " (METAR)" : KL.kalla === "utland" ? "" : " (SMHI-station)") + " · " + (dd >= 183 ? "hela året" : datum.toISOString().slice(0, 10) + " ± " + dd + " dygn") +
    klTafVindTxt() + (villT ? " · temperaturläge som väntat" : "") + (villS ? " · T − Td ± 1,5 °C" : "") + (P ? " (väntat enligt: " + (P.metar ? "METAR " + new Date(P.metar.t).toISOString().slice(11, 16) + "Z för de närmaste timmarna" : "") + (P.metar && P.modNamn ? ", sedan " : "") + (P.modNamn || "") + ")" : (villT || villS) ? " (ingen prognos – TAF:en gäller inte nu eller prognosen gick inte att hämta; villkoren används inte)" : "") + " · " + (takS === "tak" ? "molntak = lägsta BKN/OVC/VV" + (metar || KL.meta.kalla === "frost" ? (KL.meta.kalla === "frost" ? " (MET Norway: ur flygplatsens METAR-molnlager)" : "") : " (" + (KL.kalla === "utland" ? "NOAA" : "SMHI") + ": ur molnlagren; saknas lagren används lägsta molnbas när totala molnmängden är minst 5/8 – en uppskattning)") : "lägsta molnbas = alla molnmängder (även FEW/SCT) – strängare än molntak");
  ut.appendChild(p0);
  const tab = document.createElement("table"); tab.className = "obvstat"; tab.innerHTML = "<tr><th>Grupp</th><th>Vind</th><th>Temp · T − Td<br><span class='karttips'>prognos</span></th><th>Underlag</th><th>Påstående (när vind" + (villT || villS ? ", temperatur och fukt" : "") + " var liknande)</th></tr>";
  const VV0 = klTafVindVal();
  const bed = (x, n) => n < 30 ? "för litet underlag" : x < 2 ? "mycket ovanligt" : x < 10 ? "ovanligt" : x < 30 ? "förekommer" : "vanligt";
  for (const r of rad) {
    const tr = document.createElement("tr"), td = h => { const c = document.createElement("td"); c.innerHTML = h; tr.appendChild(c); return c; };
    td("<b>" + tfEscK(r.g.typ) + "</b><br><span class='karttips'>" + tfEscK(r.g.tok.join(" ")) + "</span>"); td(r.vindT);
    td(isFinite(r.pT) ? klTal(r.pT, 1) + " °C" + (r.tKl ? "<br><span class='karttips'>" + KL_TKLASS[r.tKl].split(" (")[0] + "</span>" : "") + (isFinite(r.pS) ? "<br>T − Td " + klTal(r.pS, 1) : "") + "<br><span class='karttips'>" + r.pK.join("/") + "</span>" : "–");
    const sista = r.tKl || isFinite(r.pS) ? r.nTemp : r.nVind;
    td(isFinite(r.vindAndel) ? (VV0.ingen ? "alla vindar: " : VV0.egen ? "vind som den egna: " : "vind som TAF:en: ") + pr(r.vindAndel) + " av timmarna (" + r.nVind + " tim)" + (r.tKl || isFinite(r.pS) ? "<br>+ temp/fukt: <b" + (sista < 30 ? " style='color:#c2410c'" : "") + ">" + r.nTemp + " tim</b>" : "") : "–");
    td(r.pst.map((p, k) => { const q = r.R[k], x = q.n ? 100 * q.ja / q.n : NaN, xd = q.dagar.size ? 100 * q.dagarJa.size / q.dagar.size : NaN;
      const b = bed(x, q.n), farg = b === "mycket ovanligt" ? "#dc2626" : b === "ovanligt" ? "#c2410c" : "inherit";
      return tfEscK(p.n) + ": <b style='color:" + farg + "'>" + (isFinite(x) ? pr(x) : "–") + "</b> av timmarna, " + (isFinite(xd) ? pr(xd) : "–") + " av dygnen (" + q.n + " tim) – <i>" + b + "</i>" +
        (r.prob ? "<br><span class='karttips'>Angiven sannolikhet " + r.prob + " % – klimatologin: " + (isFinite(xd) ? pr(xd) : "–") + " av dygnen</span>" : ""); }).join("<br>") || "<span class='karttips'>inget att kolla</span>");
    tab.appendChild(tr); }
  ut.appendChild(tab);
  const not = document.createElement("p"); not.className = "karttips"; not.textContent = "Villkorad klimatologi: hur ofta det har hänt vid liknande vind, årstid och timmar – en rimlighetskontroll, inte facit. Ett ovanligt läge kan vara helt rätt prognos. Ändra ± dygn och år ovan för att se hur känsligt det är.";
  ut.appendChild(not); klStatus("TAF-kontrollen klar – " + T.icao + ".");
}
const tfEscK = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------------- Förlopp ----------------
async function klForloppRakna() {
  const ut = $("klResultat"); ut.textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = "";
  if (!KL.meta) { klStatus("Välj en station som finns i arkivet först."); return; }
  const v1 = { s: $("klF1s").value, op: $("klF1op").value, a: $("klF1v").value }, v2 = { s: $("klF2s").value, op: $("klF2op").value, a: $("klF2v").value };
  const T1 = +$("klFT1").value, T2 = +$("klFT2").value; if (!(T2 > T1)) { klStatus("Utfallets sluttid måste vara efter villkorets tid."); return; }
  const D = await klLadda([v1.s, v2.s]), m = KL.meta, dat = $("klDatum").value ? new Date($("klDatum").value + "T12:00:00Z") : new Date();
  const dagar = new Map();   // dygn -> { villkor: bool|null, forst: timme|null }
  klIter(m, klMittDag(dat), +KL.dagar || 15, +KL.ar0 || 0, +KL.ar1 || 9999, (i, tt, dk, h, mi) => {
    if (h === T1 && mi < 30 && !dagar.has(dk)) { const x = klV(D, v1.s, i); if (isFinite(x)) dagar.set(dk, { ok: klUppfyller(v1, x), forst: null }); }
    const q = dagar.get(dk); if (!q || !q.ok || q.forst !== null) return;
    if (h * 60 + mi > T1 * 60 && h * 60 + mi <= T2 * 60) { const y = klV(D, v2.s, i); if (isFinite(y) && klUppfyller(v2, y)) q.forst = h + mi / 60; }
  });
  const med = [...dagar.values()].filter(q => q.ok), ja = med.filter(q => q.forst !== null);
  const fn = s => KL_STOR[s].n.toLowerCase(), opT = v => v.op === ">=" ? "≥" : v.op === "<=" ? "≤" : "mellan";
  const p = document.createElement("p"); p.style.margin = "6px 0";
  p.textContent = klNamn(KL.meta.id, KL.meta.namn) + " · " + (($("klDatum").value) || "i dag") + klDygnTxt() + " · dygn med " + fn(v1.s) + " " + opT(v1) + " " + v1.a + " " + KL_STOR[v1.s].e + " kl " + p2(T1) + "Z";
  ut.appendChild(p);
  if (!med.length) { ut.append("Inga dygn uppfyller villkoret (eller data saknas kl " + p2(T1) + "Z)."); return; }
  const tab = document.createElement("table"); tab.className = "obvstat";
  const r = (a, b) => { const tr = document.createElement("tr"), t1 = document.createElement("th"), t2 = document.createElement("td"); t1.textContent = a; t2.textContent = b; tr.append(t1, t2); tab.appendChild(tr); };
  r("Underlag", med.length + " dygn" + (med.length < 30 ? " – LITET UNDERLAG" : "") + " (av " + dagar.size + " dygn med data kl " + p2(T1) + "Z)");
  r(fn(v2.s) + " " + opT(v2) + " " + v2.a + " " + KL_STOR[v2.s].e + " senast " + p2(T2) + "Z", klTal(100 * ja.length / med.length, 0) + " % (" + ja.length + " dygn)");
  if (ja.length) { const t = ja.map(q => q.forst).sort((a, b) => a - b), md = t[Math.floor(t.length / 2)]; r("Median: första observation med utfallet", p2(Math.floor(md)) + ":" + p2(Math.round((md % 1) * 60)) + "Z"); }
  ut.appendChild(tab);
  // fördelning per timme
  const sv = $("klHist"), n = T2 - T1, c = new Array(n + 1).fill(0); for (const q of med) c[q.forst === null ? n : Math.max(0, Math.min(n - 1, Math.ceil(q.forst) - T1 - 1))]++;   // obs kl 07 = hände 06-07
  const W = 380, H = 140, xL = 34, xR = W - 6, yB = H - 30, bw = (xR - xL) / (n + 1), ymax = Math.max(1, ...c), Y = q => yB - q / ymax * (yB - 8);
  sv.setAttribute("viewBox", "0 0 " + W + " " + H); const dim = ledFarg("--dim");
  c.forEach((k, j) => { const x0 = xL + j * bw; sv.appendChild(el("rect", { x: x0 + 1, y: Y(k), width: bw - 2, height: yB - Y(k), fill: j === n ? "#94a3b8" : "#60a5fa" }));
    sv.appendChild(el("text", { x: x0 + bw / 2, y: yB + 11, "font-size": 8.5, "text-anchor": "middle", fill: dim }, j === n ? "ej" : p2(T1 + j) + "–" + p2(T1 + j + 1)));
    if (k) sv.appendChild(el("text", { x: x0 + bw / 2, y: Y(k) - 2, "font-size": 8.5, "text-anchor": "middle", fill: dim }, String(k))); });
  sv.appendChild(el("text", { x: (xL + xR) / 2, y: yB + 24, "font-size": 9.5, "text-anchor": "middle", fill: dim }, "Antal dygn per timme då det först inträffade (grått = inte före " + p2(T2) + "Z)"));
  klStatus("Förlopp klart.");
}
(function klTafInit() {
  if (!$("klLageFraga")) return;
  $("klLageFraga").addEventListener("click", () => klLageVal(KL.plus ? "fragaplus" : "fraga")); $("klLagePlus").addEventListener("click", () => klLageVal(KL.plus ? "fraga" : "fragaplus")); $("klLageTaf").addEventListener("click", () => klLageVal("taf")); $("klLageForlopp").addEventListener("click", () => klLageVal("forlopp"));   // 13/12: Flera stationer/tider är en knapp inne i Fördelning
  const mn = $("klTafManad"); ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"].forEach((x, k) => mn.add(new Option(x, k))); mn.value = new Date().getUTCMonth();
  $("klTafKolla").addEventListener("click", () => klTafKollSnurra());
  { const ids = ["klTafVind", "klTafVtD", "klTafVtF", "klTafEgDd", "klTafEgFf"], kn = $("klTafEgenKn");
    let sp = {}; try { sp = JSON.parse(lasa("mt:klTafVind") || "{}"); } catch (e) {}
    for (const id of ids) if (sp[id] != null && $(id)) $(id).value = sp[id];
    const syn = () => { const pa = kn.getAttribute("aria-pressed") === "true"; $("klTafEgen").hidden = !pa; $("klTafVind").disabled = pa; };
    if (kn) { kn.setAttribute("aria-pressed", String(!!sp.egen)); syn();
      kn.addEventListener("click", () => { kn.setAttribute("aria-pressed", String(kn.getAttribute("aria-pressed") !== "true")); syn(); spara(); if (KL_TAFK.klar) klTafKnapp("gammal"); }); }
    function spara() { const o = { egen: kn && kn.getAttribute("aria-pressed") === "true" }; for (const id of ids) if ($(id)) o[id] = $(id).value; lagra("mt:klTafVind", JSON.stringify(o)); }
    for (const id of ids) if ($(id)) $(id).addEventListener("change", spara); }
  if ($("klLageExtrem")) { $("klLageExtrem").addEventListener("click", () => klLageVal("extrem"));
    const es = $("klExSt"); for (const [x, o] of Object.entries(KL_STOR)) if (!o.grad && x !== "dd") es.add(new Option(o.n + " (" + o.e + ")", x)); es.value = lasa("mt:klExSt") || "fx";
    es.addEventListener("change", () => lagra("mt:klExSt", es.value));
    $("klExKnapp").addEventListener("click", () => klKorMedInfo("klExKnapp", "Letar extremer …", klExtremRakna)); }
  for (const id of ["klF1s", "klF2s"]) { const s = $(id); for (const [x, o] of Object.entries(KL_STOR)) if (!o.grad) s.add(new Option(o.n + " (" + o.e + ")", x)); }
  $("klF1s").value = "vis"; $("klF1op").value = "<="; $("klF1v").value = 1000; $("klF2s").value = "vis"; $("klF2op").value = ">="; $("klF2v").value = 3000; $("klFT1").value = 6; $("klFT2").value = 9;
  $("klForloppKnapp").addEventListener("click", () => klKorMedInfo("klForloppKnapp", "Räknar förloppet …", klForloppRakna));
  KL.plus = lasa("mt:klimPlus") === "1";
  klLageVal(lasa("mt:klimLage") || "taf");   // 14/12 (Jakob): TAF-kontroll är förvald för den som kommer första gången
})();

// 16/12 (Jakob "Kör 2"): Hämta TAF i steg 4 - ICAO-ruta + knapp (gul med snurra medan den hämtar). Inklistring fungerar som förut.
(function klTafHamtaInit() {
  const b = $("klTafHamta"), i = $("klTafIcao"); if (!b || !i) { setTimeout(klTafHamtaInit, 300); return; }
  if (b._klar) return; b._klar = true;
  const kor = async () => { const icao = (i.value || "").trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(icao)) { klStatus("Skriv en ICAO-kod, t.ex. ESCF."); return; }
    if (b.classList.contains("tsHamtar")) return; b.classList.add("tsHamtar"); b.textContent = "Hämtar …";
    try { await klTafValj(icao); } catch (e) { klStatus("Kunde inte hämta TAF: " + e.message); } finally { b.classList.remove("tsHamtar"); b.textContent = "Hämta TAF"; } };
  b.addEventListener("click", kor); i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); kor(); } });
  // klick på en flygplats i kartan fyller också i rutan
  const k0 = klTafValj; klTafValj = function (icao) { if (i && icao) i.value = icao; return k0.apply(this, arguments); };
})();

// 16/12 (Jakob "Kör 3"): EXTREMER - högsta och lägsta värden för en storhet (årstid, timmar, år som i steg 3), med datum och tid,
// och varje års högsta/lägsta som staplar. Molntak: "inget tak" räknas inte som högsta.
async function klExtremRakna() {
  if (!KL.meta) { klStatus("Välj en station som finns i arkivet först (grön på kartan) – eller hämta den till arkivet."); return; }
  const s = $("klExSt").value, M = KL_STOR[s], N = +$("klExAnt").value || 10, perDygn = $("klExDygn").checked;
  klStatus("Läser " + M.n.toLowerCase() + " …"); const D = await klLadda([s]);
  if ((M.p || []).every(p => !D[p])) { klStatus(klNamn(KL.meta.id, KL.meta.namn) + " har inte " + M.n.toLowerCase() + "." + (M.p && M.p.includes(7) && /^[A-Z]{4}$/.test(KL.meta.id) ? " METAR anger ingen nederbördsmängd – välj en SMHI-station (SMHI i steg 1), t.ex. en nära flygplatsen." : "")); return; }
  const m = KL.meta, dat = $("klDatum").value ? new Date($("klDatum").value + "T12:00:00Z") : new Date(), dd = Math.min(183, +KL.dagar || 0);
  const h0 = +KL.h0, h1 = +KL.h1, ar0 = +KL.ar0 || 0, ar1 = +KL.ar1 || 9999;
  const dyg = new Map(), arH = new Map(), arL = new Map(), alla = []; let n = 0;
  klIter(m, klMittDag(dat), dd, ar0, ar1, (i, tt, dk, h) => {
    if (h0 <= h1 ? (h < h0 || h > h1) : (h < h0 && h > h1)) return;
    const x = klV(D, s, i); if (!isFinite(x)) return; const ingetTak = s === "tak" && x >= 99999; n++;
    const ar = new Date(tt).getUTCFullYear();
    if (!ingetTak) { const a = arH.get(ar); if (!a || x > a[0]) arH.set(ar, [x, tt]); }
    { const a = arL.get(ar); if (!ingetTak && (!a || x < a[0])) arL.set(ar, [x, tt]); }
    if (perDygn) { const q = dyg.get(dk) || {}; if (!ingetTak && (!q.h || x > q.h[0])) q.h = [x, tt]; if (!ingetTak && (!q.l || x < q.l[0])) q.l = [x, tt]; dyg.set(dk, q); }
    else if (!ingetTak) alla.push([x, tt]);
  });
  if (!n) { klStatus("Inga timmar med " + M.n.toLowerCase() + " i den valda årstiden och åren."); return; }
  const hog = perDygn ? [...dyg.values()].map(q => q.h).filter(Boolean) : alla.slice(), lag = perDygn ? [...dyg.values()].map(q => q.l).filter(Boolean) : alla.slice();
  hog.sort((a, b) => b[0] - a[0]); lag.sort((a, b) => a[0] - b[0]);
  const d = M.e === "ft" || M.e === "m" ? 0 : 1, fv = x => klTal(x, d) + " " + M.e, tid = t => klDatumText(t).replace(/(\d\d)Z$/, (q, h) => h + ":" + p2(new Date(t).getUTCMinutes()) + "Z");
  const ut = $("klResultat"); ut.textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = "";
  const datT = dd >= 183 ? "hela året" : ($("klDatum").value || "i dag") + " ± " + dd + " dygn", hT = h0 === 0 && h1 === 23 ? "alla timmar" : "kl " + p2(h0) + "–" + p2(h1) + "Z";
  const ar = [...new Set([...arH.keys(), ...arL.keys()])].sort((a, b) => a - b);
  const rub = document.createElement("p"); rub.style.margin = "6px 0"; rub.textContent = klNamn(KL.meta.id, KL.meta.namn) + " · " + M.n + " · " + datT + " · " + hT + (ar.length ? " · " + ar[0] + "–" + ar[ar.length - 1] + " (" + ar.length + " år)" : "") + " · " + n + " " + ((m.steg || 60) === 30 ? "halvtimmar" : "timmar");
  ut.appendChild(rub);
  const tab = document.createElement("table"); tab.className = "obvstat"; tab.style.width = "100%";
  // 16/12 (Jakob): lägsta byvind säger inget (byar rapporteras bara när de finns) - bara Högsta för byvind
  const utanLag = s === "fx"; if (utanLag) { lag.length = 0; arL.clear(); }
  const tr0 = document.createElement("tr"); for (const t of utanLag ? ["", "Högsta", ""] : ["", "Högsta", "", "Lägsta", ""]) { const th = document.createElement("th"); th.textContent = t; tr0.appendChild(th); } tab.appendChild(tr0);
  for (let k = 0; k < Math.min(N, Math.max(hog.length, lag.length)); k++) { const tr = document.createElement("tr");
    for (const c of [String(k + 1) + ".", hog[k] ? fv(hog[k][0]) : "", hog[k] ? tid(hog[k][1]) : ""].concat(utanLag ? [] : [lag[k] ? fv(lag[k][0]) : "", lag[k] ? tid(lag[k][1]) : ""])) { const td = document.createElement("td"); td.textContent = c; tr.appendChild(td); }
    tab.appendChild(tr); }
  ut.appendChild(tab);
  // varje års rekord: staplar (högsta) och prickar (lägsta)
  const sv = $("klHist"); if (ar.length) {
    const W = 380, H = 170, xL = 40, xR = W - 6, yT = 10, yB = H - 30, vals = [...arH.values(), ...arL.values()].map(q => q[0]), lo = Math.min(...vals), hi = Math.max(...vals), sp = Math.max(1e-6, hi - lo);
    const y0 = lo - sp * 0.08, y1 = hi + sp * 0.08, Y = v => yB - (v - y0) / (y1 - y0) * (yB - yT), bw = (xR - xL) / ar.length, dim = ledFarg("--dim"), fg = ledFarg("--fg");
    sv.setAttribute("viewBox", "0 0 " + W + " " + H); sv.style.width = "100%";
    for (const q of [y0 + (y1 - y0) * 0.05, (y0 + y1) / 2, y1 - (y1 - y0) * 0.05]) sv.appendChild(el("text", { x: xL - 4, y: Y(q) + 3, "font-size": 9, "text-anchor": "end", fill: dim }, klTal(q, d)));
    ar.forEach((a, j) => { const x0 = xL + j * bw, hh = arH.get(a), ll = arL.get(a);
      if (hh) { const r = el("rect", { x: x0 + 1, y: Y(hh[0]), width: Math.max(1, bw - 2), height: Math.max(1, yB - Y(hh[0])), fill: "#f97316", opacity: 0.85 }); r.appendChild(el("title", {}, a + ": högsta " + fv(hh[0]) + " " + tid(hh[1]))); sv.appendChild(r); }
      if (ll) { const c = el("circle", { cx: x0 + bw / 2, cy: Y(ll[0]), r: Math.max(1.6, Math.min(3, bw / 3)), fill: "#2563eb" }); c.appendChild(el("title", {}, a + ": lägsta " + fv(ll[0]) + " " + tid(ll[1]))); sv.appendChild(c); }
      if (ar.length <= 25 || j % Math.ceil(ar.length / 12) === 0) sv.appendChild(el("text", { x: x0 + bw / 2, y: yB + 11, "font-size": 8.5, "text-anchor": "middle", fill: dim }, String(a).slice(ar.length > 25 ? 2 : 0))); });
    sv.appendChild(el("line", { x1: xL, x2: xR, y1: yB, y2: yB, stroke: fg, "stroke-width": 0.8 }));
    sv.appendChild(el("text", { x: (xL + xR) / 2, y: yB + 24, "font-size": 9.5, "text-anchor": "middle", fill: dim }, (utanLag ? "Varje års högsta (orange stapel) – " : "Varje års högsta (orange stapel) och lägsta (blå prick) – ") + M.n.toLowerCase() + " (" + M.e + ") · hovra för datum")); }
  const not = document.createElement("p"); not.className = "karttips"; not.style.margin = "4px 0";
  not.textContent = "Mätsätten har bytts genom åren (manuellt → automat), och enstaka felvärden finns i arkiven – kontrollera ett misstänkt rekord mot timmarna runt omkring." + (s === "tak" ? " Molntak: timmar utan tak räknas inte." : "");
  $("klLista").appendChild(not); klStatus("Extremer klara.");
}
