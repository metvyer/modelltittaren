// rymd.js - NYTT 3/12 (Jakob "Bygg"): fliken RYMDVÄDER.
// Källor (alla öppna, hämtas direkt av webbläsaren - CORS tillåtet):
//   NOAA SWPC services.swpc.noaa.gov: NOAA-skalorna R/S/G (nu + 3 dygn), Kp (7 dygn + prognos 3 dygn), solvind (DSCOVR/ACE,
//     1-minutersvärden), GOES röntgen (flares) och protoner, larm/varningar, ICAO-meddelanden, norrskensovalen (OVATION).
//     Amerikanska statens data - fri att använda, NOAA ska anges som källa.
//   NASA SDO: senaste solbilderna (AIA 193/171/131/304 Å, HMI). Ej upphovsrättsskyddade; krediteras
//     "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams".
//   FMI magnetometrar (IMAGE, öppna data CC BY 4.0): X-komponentens variation i norra Finland.
// Larm på sidan: fliken får en varningsmarkering när G >= 1 (Kp >= 5) nu, R >= 2, S >= 1 eller Kp-prognos >= 6 närmaste dygnet.
const RM_SWPC = "https://services.swpc.noaa.gov/";
const RM_SDO = [["0193", "AIA 193 Å – korona", "Koronan (~1,5 miljoner grader). Mörka områden = koronahål, källor till snabb solvind (ger ofta geomagnetisk aktivitet 2–4 dygn senare, återkommer efter ~27 dygn). Ljusa = aktiva områden."],
  ["0171", "AIA 171 Å – magnetiska slingor", "Övre övergångsregionen/korona (~0,6 MK). Magnetfältslingor över aktiva områden syns tydligt."],
  ["0131", "AIA 131 Å – flares", "Mycket het plasma (~10 MK) – flares lyser upp kraftigt här."],
  ["0304", "AIA 304 Å – kromosfär", "Kromosfären och protuberanser/filament. Filament som lyfter kan ge koronamassutkastningar (CME)."],
  ["HMIIC", "HMI – solfläckar", "Synligt ljus: solfläckarna. Stora, komplexa fläckgrupper ger flest och kraftigast flares."]];
// stationer i FMI:s magnetometernät (koordinat -> namn), norr till söder
const RM_MAG = { "69.75637 27.00678": "Kevo", "69.46000 23.70000": "Masi", "69.05800 20.77470": "Kilpisjärvi", "68.55900 27.28900": "Ivalo", "68.02240 23.52010": "Muonio",
  "66.90420 24.07980": "Pello", "65.89567 26.40917": "Ranua", "64.51070 27.22670": "Oulujärvi", "62.77400 30.96800": "Mekrijärvi", "62.25400 26.59650": "Hankasalmi" };
const RM_MAG_VISA = ["Kilpisjärvi", "Kevo", "Muonio", "Pello", "Ranua", "Oulujärvi"];
const RM_MAG_FARG = ["#7c3aed", "#2563eb", "#0891b2", "#16a34a", "#ca8a04", "#dc2626"];
let RM = { sdo: lasa("mt:rmSdo") || "0193", oval: lasa("mt:rmOval") !== "nej", data: {}, tid: 0, larm: [], ovalData: null };
const rmPa = () => typeof lage !== "undefined" && lage === "rymd";
const rmKl = t => { const d = new Date(t); return p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + "Z"; };
const rmDag = t => { const d = new Date(t); return VECKODAG[d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1); };
const rmT = s => Date.parse(/Z$/.test(s) ? s : s.replace(" ", "T") + "Z");
async function rmJson(sti) { const r = await fetch(RM_SWPC + sti + (sti.includes("?") ? "&" : "?") + "t=" + Math.floor(Date.now() / 120e3), { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error(sti + ": " + r.status); return r.json(); }

// ---------- hämtning ----------
async function rmHamta() {
  const jobb = { skalor: "products/noaa-scales.json", kp: "products/noaa-planetary-k-index-forecast.json", kp1m: "json/planetary_k_index_1m.json",
    vind: "json/rtsw/rtsw_wind_1m.json", mag: "json/rtsw/rtsw_mag_1m.json", xray: "json/goes/primary/xrays-1-day.json", prot: "json/goes/primary/integral-protons-1-day.json",
    elek: "json/goes/primary/integral-electrons-1-day.json", larm: "products/alerts.json", icao: "json/icao-space-weather-advisories.json" };
  const svar = await Promise.all(Object.entries(jobb).map(([k, s]) => rmJson(s).then(v => [k, v]).catch(e => [k, null, e.message])));
  const MSV = "https://modelltittaren.metvyer.workers.dev/", d0 = new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10), d1 = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
  const extra = [["hp30", MSV + "gfz?typ=hp30"], ["hpprog", MSV + "gfz?typ=prog"], ["cme", "https://ccmc.gsfc.nasa.gov/DONKI-API/get/CME?startDate=" + d0 + "&endDate=" + d1], ["enlil", RM_SWPC + "json/enlil_time_series.json"]];
  svar.push(...await Promise.all(extra.map(([k, u]) => fetch(u, { signal: AbortSignal.timeout(30000) }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(v => [k, v]).catch(e => [k, null, e.message]))));
  // 6/12 (Jakob): solfläckstal och F10.7 - SWPC:s dagliga soldata (30 dygn, text) + månadsmedel (SILSO) ur solcykelfilen
  svar.push(await fetch(RM_SWPC + "text/daily-solar-indices.txt?t=" + Math.floor(Date.now() / 600e3), { signal: AbortSignal.timeout(25000) }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then(t => ["dsd", t.split("\n").filter(r => /^\d{4} \d\d \d\d/.test(r)).map(r => { const c = r.trim().split(/\s+/); return { t: Date.UTC(+c[0], +c[1] - 1, +c[2]), f: +c[3], ssn: +c[4], yta: +c[5], nya: +c[6], C: +c[9], M: +c[10], X: +c[11] }; })]).catch(e => ["dsd", null, e.message]));
  svar.push(await rmJson("json/solar-cycle/observed-solar-cycle-indices.json").then(v => ["cykel", v.slice(-14)]).catch(e => ["cykel", null, e.message]));
  // 13/12 (Jakob "Kör"): fler NOAA-produkter (samma källa och villkor som resten): aktiva regioner med flaresannolikhet,
  // Dst ur Geospace-modellen (612 kB för 7 dygn - hämtas därför högst var 30:e minut), prognostexterna (diskussion,
  // 3 dygn) och 27-dygnsutsikten. Texterna visas som NOAA skrivit dem (amerikanska statens text, fri att använda).
  svar.push(await rmJson("json/solar_regions.json").then(v => { const d = v.reduce((m, x) => x.observed_date > m ? x.observed_date : m, ""); return ["regioner", v.filter(x => x.observed_date === d)]; }).catch(e => ["regioner", null, e.message]));
  if (!RM.data.dst || Date.now() - (RM.dstTid || 0) > 30 * 60e3) svar.push(await rmJson("json/geospace/geospace_dst_7_day.json").then(v => { RM.dstTid = Date.now(); return ["dst", v]; }).catch(e => ["dst", null, e.message]));
  const txt = k => fetch(RM_SWPC + "text/" + k + ".txt?t=" + Math.floor(Date.now() / 600e3), { signal: AbortSignal.timeout(25000) }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
  svar.push(await Promise.all([txt("discussion"), txt("3-day-forecast"), txt("27-day-outlook")]).then(([a, b, c]) => ["txt", { disk: a, tre: b, m27: c }]).catch(e => ["txt", null, e.message]));
  // 13/12 kväll (Jakob "bygg 1-4"): senaste bilderna ur NOAA:s bildlistor - GloTEC (jonosfärens elektroninnehåll, GNSS),
  // koronagrafen CCOR-1 (NOAA GOES-19) och SOHO LASCO C3 (ESA/NASA, via NOAA). Listorna är små; bara sista adressen sparas.
  const sist = k => rmJson("products/animations/" + k + ".json").then(v => v.length ? { url: RM_SWPC + v[v.length - 1].url.replace(/^\//, ""), t: v[v.length - 1].time_tag ? rmT(v[v.length - 1].time_tag) : null } : null).catch(() => null);
  svar.push(await Promise.all([sist("glotec/100asm_urt"), sist("glotec/anomaly_urt"), sist("ccor1/ccor1"), sist("lasco-c3")]).then(([tec, anom, ccor, c3]) => ["bilder", { tec, anom, ccor, c3 }]));
  const fel = []; for (const [k, v, e] of svar) { if (v) RM.data[k] = v; else fel.push(k + " (" + e + ")"); }
  RM.tid = Date.now(); return fel;
}
async function rmMagnetometer() {
  const st = new Date(Date.now() - 12 * 3600e3).toISOString().slice(0, 16) + ":00Z";
  const r = await fetch("https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::observations::magnetometer::simple&starttime=" + st + "&timestep=5&parameters=MAGNX_PT1M_AVG", { signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error("FMI " + r.status);
  const x = await r.text(), ut = {};
  for (const m of x.matchAll(/<gml:pos>([^<]+)<\/gml:pos>[\s\S]*?<BsWfs:Time>([^<]+)<\/BsWfs:Time>[\s\S]*?<BsWfs:ParameterValue>([^<]+)</g)) {
    const namn = RM_MAG[m[1].trim()]; if (!namn) continue; const v = parseFloat(m[3]); if (!isFinite(v)) continue; (ut[namn] = ut[namn] || []).push([Date.parse(m[2]), v]); }
  for (const k in ut) ut[k].sort((a, b) => a[0] - b[0]);
  return ut;
}


// 13/12 kväll: SVENSKA magnetometrar (SGU:s observatorier Abisko, Lycksele och Uppsala/Fiby) via INTERMAGNET:s datanod
// hos BGS (öppen webbtjänst, CORS tillåtet). Villkor: CC BY-NC 4.0 - icke-kommersiell användning, SGU och INTERMAGNET
// ska anges som källa. Data hämtas direkt av webbläsaren och sparas inte av sidan. (Kiruna = IRF: bara länk, tas inte med.)
const RM_MAGSE = [["ABK", "Abisko", "#7c3aed"], ["LYC", "Lycksele", "#16a34a"], ["UPS", "Uppsala", "#dc2626"]];
async function rmMagnetometerSe() {
  const d0 = new Date(Date.now() - 12 * 3600e3).toISOString().slice(0, 10), ut = {};
  await Promise.all(RM_MAGSE.map(async ([kod, namn]) => {
    const r = await fetch("https://imag-data.bgs.ac.uk/GIN_V1/GINServices?Request=GetData&format=json&testObsys=0&observatoryIagaCode=" + kod + "&samplesPerDay=minute&publicationState=adj-or-rep&dataStartDate=" + d0 + "&dataDuration=2", { signal: AbortSignal.timeout(40000) });
    if (!r.ok) return; const j = await r.json(), X = j.X || j.H; if (!X || !j.datetime) return;
    const p = []; for (let i = 0; i < X.length; i++) { const v = X[i]; if (v != null && isFinite(v) && Math.abs(v) < 90000) p.push([Date.parse(j.datetime[i]), v]); }
    if (p.length > 30) ut[namn] = rmMedel(p.filter(q => q[0] > Date.now() - 12 * 3600e3), 5 * 60e3);
  }));
  return ut;
}
// toppkortet Magnetometrar: lägsta ΔX senaste timmen bland alla stationer som hunnit hämtas (FMI och SGU)
function rmKortMagUpp() {
  const alla = Object.values(RM.magLagst || {}).filter(Boolean); if (!alla.length) return;
  const v = alla.reduce((b, r) => r[0] < b[0] ? r : b);
  rmKortSatt("rmKortMag", String(v[0]).replace("-", "−"), "lägst ΔX senaste timmen (" + v[1] + ") · −100 = aktivt, −500 = kraftig substorm", v[0] <= -500 ? "#dc2626" : v[0] <= -100 ? "#ca8a04" : "#16a34a");
}
// CME:er från DONKI som Enlil-modellen räknar med träffar jorden: [{start, fart, typ, ank, snudd, kp, lank}]
function rmCmeLista() {
  const ut = []; for (const c of (RM.data.cme || [])) { const a = (c.cmeAnalyses || []).find(x => x.isMostAccurate) || (c.cmeAnalyses || [])[0]; if (!a) continue;
    const en = (a.enlilList || []).filter(e => e.estimatedShockArrivalTime).pop(); if (!en) continue;
    const kp = [en.kp_90, en.kp_135, en.kp_180].filter(v => v != null);
    ut.push({ id: c.activityID, start: rmT(c.startTime), fart: a.speed, typ: a.type, ank: rmT(en.estimatedShockArrivalTime), snudd: !!en.isEarthGB, kp: kp.length ? [Math.min(...kp), Math.max(...kp)] : null, lank: c.link || a.link }); }
  return ut.sort((x, y) => y.start - x.start);
}
// ---------- larm ----------
function rmLarmKoll() {
  const L = [], D = RM.data, sk = D.skalor;
  if (sk && sk["0"]) { const n = sk["0"], g = +n.G.Scale || 0, rr = +n.R.Scale || 0, s = +n.S.Scale || 0;
    if (g >= 1) L.push("geomagnetisk storm G" + g + " pågår"); if (rr >= 2) L.push("radiostörning R" + rr + " (kraftig flare)"); if (s >= 1) L.push("strålningsstorm S" + s + " (protoner)"); }
  if (D.kp) { const nu = Date.now(); const fram = D.kp.filter(k => k.observed === "predicted" && rmT(k.time_tag) - nu < 24 * 3600e3 && rmT(k.time_tag) > nu - 3 * 3600e3);
    const mx = Math.max(0, ...fram.map(k => k.kp)); if (mx >= 6) L.push("Kp " + mx.toFixed(1).replace(".", ",") + " väntas inom ett dygn"); }
  const cm = rmCmeLista().filter(c => c.ank > Date.now() - 6 * 3600e3 && c.ank < Date.now() + 3 * 86400e3 && !c.snudd);
  if (cm.length) L.push("CME väntas nå jorden " + cm.map(c => rmDag(c.ank) + " " + rmKl(c.ank)).join(", ") + " (NASA/DONKI)");
  RM.larm = L;
  const f = $("flikRymd"); if (f) { f.classList.toggle("rmLarm", L.length > 0); f.title = L.length ? "RYMDVÄDER – " + L.join(", ") : "Rymdväder: solen, solvinden, Kp, norrsken och larm"; }
  return L;
}
async function rmBakgrund() {   // körs vid start och var 15:e minut även när fliken inte är öppen (bara skalor + Kp, några kB)
  try { const [sk, kp] = await Promise.all([rmJson("products/noaa-scales.json"), rmJson("products/noaa-planetary-k-index-forecast.json")]); RM.data.skalor = sk; RM.data.kp = kp; rmLarmKoll(); } catch (e) {}
}

// ---------- diagram ----------
// linjediagram över tid: serier [{p:[[t,v]], farg, namn, bredd}], gränser [[v, text, farg]]
function rmDiagram(o) {
  const W = 680, H = o.hojd || 200, m = { v: 52, h: 12, o: 10, n: 24 }, t0 = o.t0, t1 = o.t1, log = !!o.log;
  const tv = v => log ? Math.log10(Math.max(v, 1e-12)) : v, ya = tv(o.ymin), yb = tv(o.ymax);
  const X = t => m.v + (t - t0) / (t1 - t0) * (W - m.v - m.h), Y = v => H - m.n - (Math.min(yb, Math.max(ya, tv(v))) - ya) / (yb - ya) * (H - m.o - m.n);
  let s = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;max-width:720px;display:block' role='img' aria-label='" + (o.namn || "diagram") + "'>";
  if (log) for (let e = Math.ceil(ya); e <= yb; e++) s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y(10 ** e) + "' y2='" + Y(10 ** e) + "' stroke='#e2e8f0' stroke-width='0.7'/><text x='" + (m.v - 4) + "' y='" + (Y(10 ** e) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>1e" + e + "</text>";
  else { const st = o.steg || 10; for (let v = Math.ceil(o.ymin / st) * st; v <= o.ymax; v += st) s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y(v) + "' y2='" + Y(v) + "' stroke='" + (v === 0 ? "#64748b" : "#e2e8f0") + "' stroke-width='0.7'/><text x='" + (m.v - 4) + "' y='" + (Y(v) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + v + "</text>"; }
  const tsteg = (t1 - t0) > 4 * 86400e3 ? 86400e3 : (t1 - t0) > 30 * 3600e3 ? 6 * 3600e3 : 3 * 3600e3;
  for (let t = Math.ceil(t0 / tsteg) * tsteg; t <= t1; t += tsteg) { const d = new Date(t); s += "<line x1='" + X(t) + "' x2='" + X(t) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='" + (d.getUTCHours() ? "#f1f5f9" : "#cbd5e1") + "' stroke-width='0.7'/><text x='" + X(t) + "' y='" + (H - m.n + 12) + "' font-size='9' text-anchor='middle' fill='#475569'>" + (d.getUTCHours() ? p2(d.getUTCHours()) + "Z" : rmDag(t)) + "</text>"; }
  for (const [v, txt, f] of (o.granser || [])) { if (tv(v) < ya || tv(v) > yb) continue; s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y(v) + "' y2='" + Y(v) + "' stroke='" + f + "' stroke-width='1' stroke-dasharray='5 3'/><text x='" + (W - m.h - 2) + "' y='" + (Y(v) - 3) + "' font-size='9' text-anchor='end' fill='" + f + "'>" + txt + "</text>"; }
  if (o.nu) s += "<line x1='" + X(o.nu) + "' x2='" + X(o.nu) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#7c3aed' stroke-width='1.2'/>";
  for (const se of o.serier) { let d = "", pen = false; for (const [t, v] of se.p) { if (!isFinite(v) || t < t0 || t > t1) { pen = false; continue; } d += (pen ? "L" : "M") + X(t).toFixed(1) + " " + Y(v).toFixed(1); pen = true; }
    s += "<path d='" + d + "' fill='none' stroke='" + se.farg + "' stroke-width='" + (se.bredd || 1.4) + "'/>"; }
  s += "<text x='" + (m.v + 4) + "' y='" + (m.o + 9) + "' font-size='10' fill='#475569'>" + (o.enhet || "") + "</text>";
  if (o.serier.length > 1 || o.legend) { let x = m.v + 60; for (const se of o.serier) if (se.namn) { s += "<text x='" + x + "' y='" + (m.o + 9) + "' font-size='10' fill='" + se.farg + "'>━ " + se.namn + "</text>"; x += 14 + se.namn.length * 6; } }
  return s + "</svg>";
}
const rmMedel = (p, steg) => { const ut = new Map(); for (const [t, v] of p) { if (!isFinite(v)) continue; const k = Math.floor(t / steg) * steg; const a = ut.get(k) || [0, 0]; a[0] += v; a[1]++; ut.set(k, a); } return [...ut.entries()].sort((a, b) => a[0] - b[0]).map(([k, [s, n]]) => [k + steg / 2, s / n]); };
const RM_INFO = (titel, text) => "<details class='rmInfo'><summary>" + titel + "</summary><div>" + text + "</div></details>";

// ---------- rita panelen ----------
function rmRita() {
  const D = RM.data, box = $("rmInnehall"); if (!box) return; const nu = Date.now(); let h = "";
  // 13/12 (Jakob: sidan kändes rörig - en lång spalt, 14 avsnitt i blandad ordning, värdena inne i meningar):
  // varje avsnitt byggs som förut men samlas i del[namn] (ny("namn") byter avsnitt), och sidan sätts ihop sist:
  // toppkort med de värden man oftast tittar på + fem block efter kedjan solen -> solvinden -> jorden -> påverkan.
  const del = {}; let akt = null; const ny = k => { if (akt) del[akt] = (del[akt] || "") + h; h = ""; akt = k; };
  const KORT = [], GR = "#16a34a", GUL = "#ca8a04", OR = "#ea580c", ROD = "#dc2626", GRA = "#64748b", kom = (v, n) => (+v).toFixed(n).replace(".", ",").replace("-", "−");
  const kortet = (mal, varde, namn, txt, farg, id) => "<a class='rmKort rmKortL' href='#rmS-" + mal + "' data-mal='" + mal + "' style='border-color:" + farg + "'" + (id ? " id='" + id + "'" : "") +
    "><div class='rmKortBok' style='background:" + farg + "'>" + varde + "</div><div><b>" + namn + "</b><br><span class='dim'>" + txt + "</span></div></a>";
  const L = rmLarmKoll();
  h += L.length ? "<div class='rmBanner rmRod'><b>OBS:</b> " + L.join(" · ") + "</div>" : "<div class='rmBanner'>Inga larm just nu (G, R och S under larmgräns, ingen Kp ≥ 6 väntad inom ett dygn).</div>";
  const banner = h; h = ""; ny("skalor");
  // NOAA-skalor
  if (D.skalor) { const S = D.skalor, nivfarg = n => ["#16a34a", "#eab308", "#f97316", "#dc2626", "#b91c1c", "#7f1d1d"][Math.min(5, +n || 0)];
    const kort = (bok, namn, n, txt) => "<div class='rmKort' style='border-color:" + nivfarg(n) + "'><div class='rmKortBok' style='background:" + nivfarg(n) + "'>" + bok + (+n || 0) + "</div><div><b>" + namn + "</b><br><span class='dim'>" + txt + "</span></div></div>";
    const n0 = S["0"], kGSR = (bok, namn, n, txt) => kortet("skalor", bok + (+n || 0), namn, txt, nivfarg(n));
    KORT.push([1, kGSR("G", "Geomagnetisk storm", n0.G.Scale, ["ingen", "G1 liten", "G2 måttlig", "G3 kraftig", "G4 svår", "G5 extrem"][+n0.G.Scale || 0]) +
      kGSR("S", "Strålningsstorm", n0.S.Scale, ["ingen", "S1 liten", "S2 måttlig", "S3 kraftig", "S4 svår", "S5 extrem"][+n0.S.Scale || 0]) +
      kGSR("R", "Radiostörning", n0.R.Scale, ["ingen", "R1 liten", "R2 måttlig", "R3 kraftig", "R4 svår", "R5 extrem"][+n0.R.Scale || 0])]);
    h += "<div class='ljRub'>NOAA-skalorna G, S och R – prognos tre dygn (läget " + n0.TimeStamp.slice(0, 5) + "Z står i korten överst)</div>";
    if (S["-1"]) h += "<div class='dim' style='font-size:12px'>Senaste dygnet högst: G" + (+S["-1"].G.Scale || 0) + ", S" + (+S["-1"].S.Scale || 0) + ", R" + (+S["-1"].R.Scale || 0) + ".</div>";
    h += "<table class='ljTab'><tbody><tr><td><b>Prognos</b></td><td>Geomagnetiskt</td><td>Radiostörning R1–R2 / R3+</td><td>Strålningsstorm S1+</td></tr>" + ["1", "2", "3"].filter(k => S[k]).map(k => { const f = S[k];
      return "<tr><td>" + rmDag(Date.parse(f.DateStamp + "T00:00:00Z")) + "</td><td style='color:" + nivfarg(f.G.Scale) + "'><b>" + (+f.G.Scale ? "G" + f.G.Scale + " " + f.G.Text : "ingen storm") + "</b></td><td>" + (f.R.MinorProb ?? "–") + " % / " + (f.R.MajorProb ?? "–") + " %</td><td>" + (f.S.Prob ?? "–") + " %</td></tr>"; }).join("") + "</tbody></table>";
    h += RM_INFO("Vad betyder G, S och R?", "<b>G – geomagnetisk storm</b> (jordens magnetfält störs av solvinden; följer Kp): G1 = Kp 5, G2 = Kp 6, G3 = Kp 7, G4 = Kp 8, G5 = Kp 9. Påverkar kraftnät (inducerade strömmar), GNSS-noggrannhet och HF-radio i norr, satellitbanor (ökat luftmotstånd) och ger norrsken långt söderut. Kommer 1–4 dygn efter en CME eller när en snabb solvindström från ett koronahål når jorden.<br>" +
      "<b>S – strålningsstorm</b> (energirika protoner ≥ 10 MeV): S1 = 10 pfu, S2 = 100, S3 = 1 000, S4 = 10 000, S5 = 100 000. Ger kraftig dämpning av HF-radio över polarområdena (PCA – polar cap absorption, i timmar–dygn, <b>särskilt Norden</b>), högre stråldos på hög flyghöjd och höga breddgrader, störningar på satelliter. Kommer minuter–timmar efter en kraftig flare/CME.<br>" +
      "<b>R – radiostörning</b> (röntgen från flares): R1 = M1, R2 = M5, R3 = X1, R4 = X10, R5 = X20. Slår ut eller dämpar HF-radio på <b>dagsidan</b> av jorden i minuter–timmar, ger fel i lågfrekvent navigering. Kommer med ljusets hastighet – ingen förvarning.");
  }
  ny("sol");
  // 6/12: solfläckstal och F10.7
  if (D.dsd && D.dsd.length) { const A = D.dsd, sen = A[A.length - 1], W = 300, H = 60, n = A.length;
    const mxS = Math.max(50, ...A.map(a => a.ssn)), mnF = Math.min(...A.map(a => a.f)) - 5, mxF = Math.max(...A.map(a => a.f)) + 5;
    const lin = (k, mn, mx) => A.map((a, i) => (i ? "L" : "M") + (4 + i * (W - 8) / Math.max(1, n - 1)).toFixed(1) + "," + (H - 4 - (a[k] - mn) / Math.max(1, mx - mn) * (H - 10)).toFixed(1)).join(" ");
    const sv = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;max-width:" + W + "px;display:block' role='img' aria-label='Solfläckstal och F10.7 senaste 30 dygnen'>" +
      "<path d='" + lin("ssn", 0, mxS) + "' fill='none' stroke='#b45309' stroke-width='2'/><path d='" + lin("f", mnF, mxF) + "' fill='none' stroke='#2563eb' stroke-width='1.4' stroke-dasharray='4 3'/></svg>";
    const man = (D.cykel || []).filter(c => c.ssn >= 0).slice(-3), fl = A.slice(-1)[0];
    h += "<div class='ljRub'>Solen: solfläckstal och radioflöde</div><div class='rmKortRad'>" +
      "<div class='rmKort' style='border-color:#b45309'><div class='rmKortBok' style='background:#b45309'>" + sen.ssn + "</div><div><b>Solfläckstal</b><br><span class='dim'>" + rmDag(sen.t) + " (SWPC) · fläckarea " + sen.yta + " miljondelar av halvklotet" + (sen.nya ? " · " + sen.nya + " nya grupper" : "") + "</span></div></div>" +
      "<div class='rmKort' style='border-color:#2563eb'><div class='rmKortBok' style='background:#2563eb'>" + sen.f + "</div><div><b>F10.7</b> (sfu)<br><span class='dim'>radioflöde vid 10,7 cm · flares senaste dygnet: C " + fl.C + ", M " + fl.M + ", X " + fl.X + "</span></div></div></div>" +
      sv + "<div class='dim' style='font-size:12px'>Senaste 30 dygnen: <span style='color:#b45309'>━ solfläckstal</span> (0–" + mxS + "), <span style='color:#2563eb'>┅ F10.7</span> (" + Math.round(mnF) + "–" + Math.round(mxF) + " sfu)." +
      (man.length ? " Månadsmedel (SILSO): " + man.map(c => c["time-tag"].slice(5) + "/" + c["time-tag"].slice(2, 4) + " " + Math.round(c.ssn)).join(", ") + "." : "") + "</div>";
    h += RM_INFO("Solfläckstal och F10.7", "Solfläckstalet räknar fläckarna och fläckgrupperna på solen (grupper × 10 + enskilda fläckar). Det följer den ungefär elvaåriga solcykeln: cykel 25 hade sitt maximum kring 2024–2025 och är nu på väg ned, men stora fläckgrupper och kraftiga flares kommer även på nedgången. <b>F10.7</b> är solens radioflöde vid 10,7 cm (2800 MHz) i sfu – ett jämnare mått på aktiviteten som även används för jonosfärsmodeller (HF-radio) och luftmotstånd för satelliter. Ungefär: under 80 = lugnt, 100–150 = måttligt, över 200 = mycket aktivt. SWPC:s dagliga tal (SESC) brukar ligga något över det officiella belgiska (SILSO) som används i månadsmedlen.");
  }
  ny("hf");
  // 6/12 (Jakob): HF-radio - NOAA D-RAP (dämpning i D-skiktet) och BoM:s timvisa HAP-kartor för Stockholm Radio (Area 2 och 3)
  { const tt = Math.floor(nu / 600e3);
    // 6/12 (Jakob): BoM tillåter bara personligt/internt bruk utan tillstånd -> bara länkar till deras egna öppna sidor, inga inbäddade bilder
    const kortL = (rub, lank, txt) => "<a class='rmLank' href='" + lank + "' target='_blank' rel='noopener'><b>" + rub + " ↗</b><span class='dim'>" + txt + "</span></a>";
    const bild = (src, alt, lank, txt) => "<figure class='rmHf'><a href='" + lank + "' target='_blank' rel='noopener'><img src='" + src + "' alt='" + alt + "' loading='lazy' style='width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:4px'></a><figcaption class='dim' style='font-size:12px'>" + txt + "</figcaption></figure>";
    h += "<div class='ljRub'>HF-radio</div><div class='rmHfRad'>" +
      bild(RM_SWPC + "images/d-rap/north-pole.png?t=" + tt, "D-RAP norra polområdet", "https://www.swpc.noaa.gov/products/d-region-absorption-predictions-d-rap", "NOAA D-RAP, norra polområdet: hur mycket HF dämpas i D-skiktet just nu (flares på dagsidan, protoner/PCA över polen). Färgen = högsta frekvens som påverkas (MHz).") +
      bild(RM_SWPC + "images/d-rap/global.png?t=" + tt, "D-RAP globalt", "https://www.swpc.noaa.gov/products/d-region-absorption-predictions-d-rap", "NOAA D-RAP globalt.") +
      "</div><div class='rmLankRad'>" +
      kortL("BoM: global foF2-karta", "https://www.sws.bom.gov.au/HF_Systems/6/5", "F2-skiktets kritiska frekvens i nära realtid (Australian Space Weather Forecasting Centre). Lågt foF2 över Norden = bara låga HF-frekvenser studsar.") +
      kortL("BoM: HAP Stockholm Radio Area 2", "https://sws.bom.gov.au/Products_and_Services/5/15/1/STO%20RADIO%20AREA2", "Timvis prognos för bästa HF-frekvens från Stockholm Radio till flygplan i området.") +
      kortL("BoM: HAP Stockholm Radio Area 3", "https://sws.bom.gov.au/Products_and_Services/5/15/1/STO%20RADIO%20AREA3", "Samma för Area 3.") +
      kortL("BoM: dagliga HAP för Stockholm Radio", "https://sws.bom.gov.au/Products_and_Services/5/15/2", "Dygnsöversikt per timme.") + "</div>";
    h += RM_INFO("Hur läser man D-RAP och HAP?", "<b>D-RAP</b> visar dämpningen i jonosfärens D-skikt: färgen är den högsta frekvens (MHz) som påverkas märkbart (polkartan 10 dB, den globala 1 dB). Vid en kraftig flare blir hela dagsidan färgad i minuter–timmar (R-skalan); vid en protonstorm (S-skalan) blir polarkalotten färgad i timmar–dygn (PCA) – det drabbar HF i Norden och på polarrutter. Lugnt = nästan ingen färg. <b>HAP</b> (Hourly Area Prediction) är BoM:s prognos för bästa arbetsfrekvens från en markstation – här Stockholm Radio – till mottagare i området, byggd på deras jonosfärskarta i nära realtid och aktuellt röntgenflöde. Färgen är frekvensen som bör fungera (lägre frekvens på natten och i norr), rött eller rutat = ingen lämplig frekvens eller för hög dämpning.");
  }
  ny("gnss");
  // 13/12 kväll: GNSS och jonosfären - NOAA GloTEC (totalt elektroninnehåll, uppdateras var 10:e minut)
  { const B = D.bilder || {};
    if (B.tec || B.anom) { const fig = (b, alt, txt) => b ? "<figure class='rmHf'><a href='https://www.swpc.noaa.gov/products/glotec' target='_blank' rel='noopener'><img src='" + b.url + "' alt='" + alt + "' loading='lazy' style='width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:4px;background:#fff'></a><figcaption class='dim' style='font-size:12px'>" + txt + "</figcaption></figure>" : "";
      h += "<div class='ljRub'>GNSS och jonosfären (NOAA GloTEC" + (B.tec && B.tec.t ? ", " + rmKl(B.tec.t) : "") + ")</div><div class='rmHfRad'>" +
        fig(B.tec, "GloTEC: elektroninnehåll och GPS-fel", "Totalt elektroninnehåll (TEC, vänstra skalan) och motsvarande avståndsfel för enkelfrekvent GPS L1 (högra skalan, meter).") +
        fig(B.anom, "GloTEC: avvikelse från 30-dygnsmedian", "Avvikelse från medianen de senaste 30 dygnen – här syns stormens påverkan: brunt = mer elektroner än normalt, lila = mindre.") + "</div>" +
        "<div class='rmLankRad'><a class='rmLank' href='https://sesolstorm.kartverket.no/' target='_blank' rel='noopener'><b>Kartverket: seSolstorm ↗</b><span class='dim'>Jonosfärsstörningar och scintillation över Norge och Norden, mätt med det norska GNSS-nätet – den bästa bilden av GNSS-läget i vårt område.</span></a></div>";
      h += RM_INFO("Hur påverkas GNSS?", "Signalen från satelliten bromsas av elektronerna i jonosfären; felet är proportionellt mot <b>TEC</b> (1 TECU ≈ 16 cm på GPS L1). Tvåfrekvensmottagare och SBAS/EGNOS räknar bort det mesta i lugnt läge, men vid geomagnetisk storm ändras TEC snabbt och ojämnt: <b>enkelfrekvens</b> får meterfel, <b>RTK/nätverks-RTK</b> tappar fixlösningen, och i <b>norrskensovalen</b> ger små oregelbundenheter <b>scintillation</b> – signalen fladdrar och mottagaren kan tappa låsningen helt. " +
        "På våra breddgrader är scintillationen i ovalen (Kp ≥ 4–5, natt) oftast ett större problem än själva TEC-värdet, som är lågt här jämfört med tropikerna. Den globala kartan är grov (2,5° × 5°) och visar storskaligt läge; för Norden ger Kartverkets tjänst detaljerna. Avvikelsekartan: stora lila eller bruna fält över Europa under en storm = negativ eller positiv jonosfärstorm, som också flyttar de användbara HF-frekvenserna."); }
  }
  ny("kp");
  // Kp
  if (D.kp) { const kp = D.kp.map(k => [rmT(k.time_tag), k.kp, k.observed]), t0 = nu - 4 * 86400e3, t1 = Math.max(...kp.map(k => k[0])) + 3 * 3600e3;
    const W = 680, H = 190, m = { v: 30, h: 12, o: 10, n: 24 }, X = t => m.v + (t - t0) / (t1 - t0) * (W - m.v - m.h), Y = v => H - m.n - v / 9 * (H - m.o - m.n);
    const fk = v => v >= 8 ? "#7f1d1d" : v >= 7 ? "#b91c1c" : v >= 6 ? "#dc2626" : v >= 5 ? "#f97316" : v >= 4 ? "#eab308" : "#16a34a";
    let s = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;max-width:720px;display:block' role='img' aria-label='Kp-index'>";
    for (let v = 0; v <= 9; v++) s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y(v) + "' y2='" + Y(v) + "' stroke='" + (v === 5 ? "#f97316" : "#eef2f7") + "' stroke-width='" + (v === 5 ? 1 : 0.7) + "'" + (v === 5 ? " stroke-dasharray='5 3'" : "") + "/><text x='" + (m.v - 4) + "' y='" + (Y(v) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + v + "</text>";
    for (let t = Math.ceil(t0 / 86400e3) * 86400e3; t <= t1; t += 86400e3) s += "<line x1='" + X(t) + "' x2='" + X(t) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#cbd5e1' stroke-width='0.7'/><text x='" + (X(t) + 3) + "' y='" + (H - m.n + 12) + "' font-size='9' fill='#475569'>" + rmDag(t) + "</text>";
    const bw = (X(t0 + 3 * 3600e3) - X(t0)) * 0.85;
    for (const [t, v, o] of kp) { if (t < t0) continue; s += "<rect x='" + X(t).toFixed(1) + "' y='" + Y(v).toFixed(1) + "' width='" + bw.toFixed(1) + "' height='" + (Y(0) - Y(v)).toFixed(1) + "' fill='" + fk(v) + "' opacity='" + (o === "observed" ? 1 : o === "estimated" ? 0.75 : 0.4) + "'" + (o === "predicted" ? " stroke='" + fk(v) + "' stroke-dasharray='2 2'" : "") + "/>"; }
    s += "<line x1='" + X(nu) + "' x2='" + X(nu) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#7c3aed' stroke-width='1.2'/><text x='" + (W - m.h - 2) + "' y='" + (Y(5) - 3) + "' font-size='9' text-anchor='end' fill='#f97316'>G1 – storm</text></svg>";
    const sen = kp.filter(k => k[2] !== "predicted" && k[0] <= nu).pop() || kp[0], mxF = Math.max(...kp.filter(k => k[2] === "predicted").map(k => k[1]));
    let k1 = ""; if (D.kp1m && D.kp1m.length) { const a = D.kp1m[D.kp1m.length - 1]; const kv = a.estimated_kp ?? a.kp_index; k1 = " Just nu (1-minutsvärde): Kp ≈ " + (isFinite(kv) ? (+kv).toFixed(1).replace(".", ",") : "–") + "."; }
    { const fram = kp.filter(k => k[2] === "predicted" && k[0] - nu < 24 * 3600e3 && k[0] > nu - 3 * 3600e3), mx24 = Math.max(0, ...fram.map(k => k[1]));   // 13/12: toppkort
      KORT.push([2, kortet("kp", kom(sen[1], 1), "Kp", "senaste 3 h (" + rmKl(sen[0]) + ") · högst väntat 24 h: <b>" + kom(mx24, 1) + "</b>", fk(Math.max(sen[1], mx24)))]); }
    h += "<div class='ljRub'>Kp-index – senaste 4 dygnen och prognos</div>" + s + "<div class='dim' style='font-size:12px'>Fyllda staplar = uppmätt, ljusare = uppskattat, streckade = prognos (3-timmarsvärden). Senaste: Kp " + sen[1].toFixed(2).replace(".", ",") + " (" + rmKl(sen[0]) + "). Högsta prognos: Kp " + mxF.toFixed(1).replace(".", ",") + "." + k1 + "</div>";
    // 6/12 (Jakob): IRF:s (Svenska rymdvädercentret, Lund) Kp-prognos 0-3 h framåt ur solvinden vid L1
    h += "<div class='rmLankRad'><a class='rmLank' href='https://spaceweather.irf.se/forecast/kp/' target='_blank' rel='noopener'><b>IRF: Kp-prognos de närmaste timmarna ↗</b><span class='dim'>Svenska rymdvädercentret (Lund): Kp 0–3 h framåt (+ gångtiden från L1) ur uppmätt solvind, jämfört med uppmätt Kp från GFZ.</span></a></div>";
    h += RM_INFO("Kp och norrsken i Sverige", "Kp (0–9) mäter hur störd jordens magnetfält är globalt under 3 timmar. Ungefär var norrsken kan synas (mörkt och klart): <b>Kp 1–2</b> Kiruna–Abisko (ovalen i norr), <b>Kp 3–4</b> hela Norrbotten och Västerbotten, <b>Kp 5</b> (G1) Mellannorrland–Dalarna, <b>Kp 6</b> (G2) Uppland/Stockholm, <b>Kp 7+</b> (G3+) hela Sverige, ofta rakt ovanför i norr. Kp ≥ 5 = geomagnetisk storm. Lokalt i norr säger magnetometrarna mer än Kp (nedan)." +
      "<br><b>Påverkan i norr vid höga Kp:</b> sämre GNSS-noggrannhet och scintillation (särskilt i norrskensovalen), HF-radio störs, kompass/magnetiska mätningar avviker, inducerade strömmar i kraftnät och långa ledningar.");
  }
  ny("hp30");
  if (D.hp30 && D.hp30.datetime) { const obs = D.hp30.datetime.map((t, i) => [Date.parse(t) + 15 * 60e3, D.hp30.Hp30[i]]), pm = D.hpprog ? Object.entries(D.hpprog.MEDIAN).map(([t, v]) => [Date.parse(t + "Z") + 15 * 60e3, v]) : [], px = D.hpprog ? Object.entries(D.hpprog.MAX).map(([t, v]) => [Date.parse(t + "Z") + 15 * 60e3, v]) : [];
    const t0 = nu - 2 * 86400e3, t1 = Math.max(nu + 3600e3, ...pm.map(q => q[0])), top = Math.max(6, Math.ceil(Math.max(...obs.map(q => q[1]), ...px.map(q => q[1])) + 1));
    { const v = obs[obs.length - 1][1], mxp = px.filter(q => q[0] > nu && q[0] < nu + 24 * 3600e3).reduce((b, q) => Math.max(b, q[1]), 0);   // 13/12: toppkort
      KORT.push([3, kortet("hp30", kom(v, 1), "Hp30", "senaste halvtimmen" + (px.length ? " · prognos max 24 h: <b>" + kom(mxp, 1) + "</b>" : ""), v >= 5 || mxp >= 6 ? ROD : v >= 4 || mxp >= 5 ? OR : GR)]); }
    h += "<div class='ljRub'>Hp30 – geomagnetisk aktivitet var 30:e minut (GFZ Potsdam)</div>" + rmDiagram({ t0, t1, ymin: 0, ymax: top, steg: 1, enhet: "Hp30", namn: "Hp30", nu, hojd: 170,
      serier: [{ p: obs, farg: "#16a34a", namn: "uppmätt", bredd: 2 }, { p: pm, farg: "#2563eb", namn: "prognos median" }, { p: px, farg: "#dc2626", namn: "prognos max (ensemble)" }], granser: [[5, "storm-nivå", "#f97316"]] }) +
      "<div class='dim' style='font-size:12px'>Senaste: Hp30 " + obs[obs.length - 1][1].toFixed(2).replace(".", ",") + " (" + rmKl(obs[obs.length - 1][0] - 15 * 60e3) + "–" + rmKl(obs[obs.length - 1][0] + 15 * 60e3) + ").</div>";
    h += RM_INFO("Vad är Hp30?", "Hp30 är GFZ:s Kp-liknande index men per halvtimme (Kp är per tre timmar). Samma skala – 5 motsvarar stormnivå – men det fångar korta substormar som Kp jämnar ut, och det kommer snabbare. GFZ i Potsdam beräknar också det officiella Kp. Prognosen är en ensemble av flera solvindsmodeller: blå = median, röd = högsta medlemmen. Stor skillnad mellan dem = osäkert läge.");
  }
  ny("oval");
  KORT.push([10, kortet("oval", "…", "Norrsken", "högsta sannolikhet över Sverige – hämtar", GRA, "rmKortOval")]);
  h += "<div class='ljRub'>Norrskensovalen just nu</div><div id='rmOval' class='dim'>Hämtar …</div>";
  // 13/12 kväll: himmelskameror - bara länkar (FMI:s och Sodankyläs bilder får användas för undervisning och forskning, inte visas vidare; IRF bara länk)
  h += "<div class='rmLankRad'><a class='rmLank' href='https://space.fmi.fi/image/realtime/SSA/RAF_SSA/raf_allskyimages.php' target='_blank' rel='noopener'><b>FMI: himmelskameror Kilpisjärvi och Kevo ↗</b><span class='dim'>Hela himlen i nära realtid (mörka årstiden, nattetid). Kilpisjärvi ligger vid Treriksröset.</span></a>" +
    "<a class='rmLank' href='https://www2.irf.se/maggraphs/' target='_blank' rel='noopener'><b>IRF Kiruna: norrskenskamera och magnetogram ↗</b><span class='dim'>Institutet för rymdfysik, Kiruna.</span></a>" +
    "<a class='rmLank' href='https://sgo.fi/Data/AllSky/allskyDescr.php' target='_blank' rel='noopener'><b>Sodankylä (SGO): himmelskamera ↗</b><span class='dim'>Sodankylä geofysiska observatorium, finska Lappland.</span></a></div>";
  ny("vind");
  // solvind
  if (D.vind && D.mag) { const t1 = nu, t0 = nu - 24 * 3600e3, st = 10 * 60e3;
    const v = rmMedel(D.vind.filter(a => a.active !== false || true).map(a => [rmT(a.time_tag), a.proton_speed]), st), n = rmMedel(D.vind.map(a => [rmT(a.time_tag), a.proton_density]), st);
    const bz = rmMedel(D.mag.map(a => [rmT(a.time_tag), a.bz_gsm]), st), bt = rmMedel(D.mag.map(a => [rmT(a.time_tag), a.bt]), st);
    const sista = p => p.length ? p[p.length - 1][1] : NaN, bz1 = rmMedel(D.mag.map(a => [rmT(a.time_tag), a.bz_gsm]), 3600e3);
    const bzSyd = bz1.slice(-3).every(q => q[1] < -10);
    { const vv = sista(v), bb = sista(bz), b1 = bz1.length ? bz1[bz1.length - 1][1] : NaN;   // 13/12: toppkort
      if (isFinite(vv)) KORT.push([5, kortet("vind", Math.round(vv), "Solvind km/s", "fart vid L1 · täthet " + kom(sista(n), 1) + " /cm³", vv >= 700 ? ROD : vv >= 500 ? GUL : GR)]);
      if (isFinite(bb)) KORT.push([6, kortet("vind", kom(bb, 1), "Bz nT", (bb < 0 ? "sydlig" : "nordlig") + " nu · senaste timmen " + (isFinite(b1) ? kom(b1, 1) : "–") + " · Bt " + kom(sista(bt), 1), bzSyd || b1 <= -10 ? ROD : b1 <= -5 ? GUL : GR)]); }
    h += "<div class='ljRub'>Solvinden vid L1 (ca 1,5 miljoner km mot solen – når jorden 30–60 min senare)</div>";
    h += "<div class='dim' style='font-size:12px'>Nu: hastighet <b>" + Math.round(sista(v)) + " km/s</b>, täthet <b>" + sista(n).toFixed(1).replace(".", ",") + " /cm³</b>, Bt <b>" + sista(bt).toFixed(1).replace(".", ",") + " nT</b>, Bz <b>" + sista(bz).toFixed(1).replace(".", ",") + " nT</b>" + (bzSyd ? " – <b style='color:#dc2626'>Bz har varit kraftigt sydlig (< −10 nT) i 3 timmar</b>" : "") + ". 10-minutersmedel.</div>";
    h += rmDiagram({ t0, t1, ymin: 200, ymax: Math.max(800, Math.ceil(Math.max(...v.map(q => q[1])) / 100) * 100), steg: 100, enhet: "km/s", namn: "Solvindens hastighet", serier: [{ p: v, farg: "#ea580c", namn: "hastighet" }], granser: [[500, "förhöjd", "#eab308"], [700, "hög", "#dc2626"]], hojd: 160 });
    h += rmDiagram({ t0, t1, ymin: -30, ymax: 30, steg: 10, enhet: "nT", namn: "Magnetfältet", serier: [{ p: bt, farg: "#94a3b8", namn: "Bt (styrka)" }, { p: bz, farg: "#dc2626", namn: "Bz (nord–syd)", bredd: 1.8 }], granser: [[-10, "Bz −10: storm möjlig", "#dc2626"]], hojd: 170 });
    h += rmDiagram({ t0, t1, ymin: 0, ymax: Math.max(20, Math.ceil(Math.max(...n.map(q => q[1])) / 10) * 10), steg: 10, enhet: "protoner/cm³", namn: "Täthet", serier: [{ p: n, farg: "#0891b2", namn: "täthet" }], granser: [[20, "hög", "#dc2626"]], hojd: 130 });
    h += RM_INFO("Hur läser man solvinden?", "<b>Bz</b> är det viktigaste: när solvindens magnetfält pekar söderut (negativt Bz) kopplar det ihop med jordens fält och energi strömmar in – då blir det norrsken och storm. Kortvarigt negativt Bz betyder lite; <b>Bz under −10 nT i flera timmar</b> ger ofta G1–G2, under −20 nT kraftiga stormar. <b>Hastigheten</b>: normalt 300–450 km/s, 500–700 km/s i snabba strömmar från koronahål, över 700–800 km/s vid kraftiga CME:er. Hög hastighet förstärker effekten av negativt Bz. <b>Tätheten</b> stiger kraftigt (> 20) när en chockfront från en CME passerar – ofta följd av stark Bt och kraftigt varierande Bz. <b>Bt</b> = fältets totala styrka (normalt 3–8 nT, CME 20–50 nT). Mätningarna är från DSCOVR/ACE vid L1 – det som syns nu når jorden inom ungefär en timme.");
  }
  ny("cme");
  // CME:er på väg (NASA DONKI) och Enlil
  { const cm = rmCmeLista().filter(c => c.ank > nu - 2 * 86400e3);
    { const kom_ = cm.filter(c => c.ank > nu - 3 * 3600e3).sort((a, b) => a.ank - b.ank)[0];   // 13/12: toppkort - närmast väntade CME
      KORT.push([7, kom_ ? kortet("cme", rmKl(kom_.ank).slice(0, 2) + "Z", "CME väntas " + rmDag(kom_.ank), (kom_.snudd ? "snuddar" : "direkt träff") + " · " + Math.round(kom_.fart) + " km/s" + (kom_.kp ? " · Kp " + kom_.kp[0] + (kom_.kp[1] !== kom_.kp[0] ? "–" + kom_.kp[1] : "") : "") + " (modell)", kom_.snudd ? GUL : OR)
        : kortet("cme", "–", "CME", "ingen med beräknad ankomst till jorden", GR)]); }
    h += "<div class='ljRub'>CME:er mot jorden (NASA DONKI, Enlil-modellen)</div>" + (cm.length ? "<table class='ljTab'><tbody><tr><td><b>Utbrott</b></td><td>Fart</td><td>Beräknad ankomst</td><td>Träff</td><td>Kp enligt modellen</td></tr>" +
      cm.map(c => "<tr><td>" + rmDag(c.start) + " " + rmKl(c.start) + "</td><td>" + Math.round(c.fart) + " km/s</td><td" + (c.ank > nu && !c.snudd ? " style='color:#dc2626;font-weight:700'" : "") + ">" + rmDag(c.ank) + " " + rmKl(c.ank) + (c.ank < nu ? " <span class='dim'>(passerat)</span>" : "") + "</td><td>" + (c.snudd ? "snuddar" : "direkt") +
        "</td><td>" + (c.kp ? c.kp[0] + (c.kp[1] !== c.kp[0] ? "–" + c.kp[1] : "") : "–") + (c.lank ? " <a href='" + c.lank + "' target='_blank' rel='noopener'>DONKI</a>" : "") + "</td></tr>").join("") + "</tbody></table>" : "<div class='dim'>Ingen CME med beräknad ankomst till jorden senaste veckan.</div>");
    if (D.enlil && D.enlil.length) { const E_ = D.enlil.map(q => [rmT(q.time_tag), q.v_r, q.earth_particles_per_cm3]), t0 = nu - 12 * 3600e3, t1 = Math.max(...E_.map(q => q[0]));
      h += rmDiagram({ t0, t1, ymin: 200, ymax: Math.max(800, Math.ceil(Math.max(...E_.map(q => q[1])) / 100) * 100), steg: 100, enhet: "km/s", namn: "Enlil", nu, hojd: 150, serier: [{ p: E_.map(q => [q[0], q[1]]), farg: "#ea580c", namn: "solvindens fart (Enlil)" }], granser: [[500, "förhöjd", "#eab308"], [700, "hög", "#dc2626"]] }) +
        rmDiagram({ t0, t1, ymin: 0, ymax: Math.max(20, Math.ceil(Math.max(...E_.map(q => q[2])) / 10) * 10), steg: 10, enhet: "/cm³", namn: "Enlil täthet", nu, hojd: 120, serier: [{ p: E_.map(q => [q[0], q[2]]), farg: "#0891b2", namn: "täthet (Enlil)" }] }); }
    h += RM_INFO("CME, DONKI och Enlil", "En koronamassutkastning (CME) är ett moln av plasma och magnetfält som slungas ut från solen, ofta i samband med en flare eller ett filament som lyfter. Snabba CME:er (> 1 000 km/s) når jorden på 1–2 dygn, långsamma på 3–4. När chockfronten slår till syns det i solvinden (hopp i fart, täthet och Bt) och ofta som en plötslig störning i magnetometrarna; stormens styrka avgörs sedan av Bz i molnet – det kan ingen förutse innan det når L1. <b>DONKI</b> är NASA:s katalog där deras analytiker mäter upp varje CME och kör modellen <b>Enlil</b> som räknar fram ankomsttid (osäkerhet typiskt ±7–10 timmar) och om den träffar direkt eller bara snuddar. Kurvorna är NOAA:s Enlil-körning för jorden: en tydlig puckel i fart och täthet = väntad ankomst. Räkna med att det är modellerat, inte uppmätt.");
  }
  ny("korona");
  // 13/12 kväll: koronagrafen - här syns en CME lämna solen (NOAA CCOR-1; SOHO LASCO C3 som alternativ)
  { const B = D.bilder || {}, val = RM.kor === "c3" && B.c3 ? "c3" : "ccor", bild = val === "c3" ? B.c3 : B.ccor;
    if (bild) { h += "<div class='ljRub'>Koronagrafen – ser CME:er lämna solen</div><div class='rad' style='flex-wrap:wrap;gap:4px;margin:4px 0'>" +
        (B.ccor ? "<button class='sek liten' data-kor='ccor' aria-pressed='" + (val === "ccor") + "'>CCOR-1 (NOAA GOES-19)</button>" : "") + (B.c3 ? "<button class='sek liten' data-kor='c3' aria-pressed='" + (val === "c3") + "'>LASCO C3 (SOHO)</button>" : "") + "</div>" +
        "<img src='" + bild.url + "' alt='Koronagrafbild' style='width:100%;max-width:520px;display:block;border-radius:8px;background:#000' loading='lazy'>" +
        "<div class='dim' style='font-size:12px'>" + (val === "c3" ? "SOHO LASCO C3: koronan ut till ca 30 solradier. Courtesy of SOHO/LASCO consortium. SOHO is a project of international cooperation between ESA and NASA." : "NOAA:s koronagraf CCOR-1 på GOES-19" + (bild.t ? ", " + rmDag(bild.t) + " " + rmKl(bild.t) : "") + ". Den svarta skivan täcker solen (vita ringen = solens storlek).") + "</div>";
      h += RM_INFO("Hur läser man koronagrafen?", "Koronagrafen skymmer solskivan så att den svaga koronan runt om syns. De ljusa strålarna är <b>strömmar</b> (streamers) som alltid finns. En <b>CME</b> syns som ett ljust moln eller en bubbla som växer utåt från skivan under någon timme. En CME som breder ut sig <b>runt hela skivan (halo)</b> är riktad mot eller från jorden – det är de som kan ge geomagnetisk storm 1–4 dygn senare. En CME åt bara ena sidan missar oftast jorden eller snuddar. Snöstormsliknande prickar = energirika protoner som träffar kameran (strålningsstorm pågår). " +
        "Det tar ungefär ett dygn från att en CME syns här tills NASA/NOAA har kört Enlil-modellen och den dyker upp i tabellen ovanför – koronagrafen är alltså den tidigaste förvarningen."); }
  }
  ny("xray");
  // röntgen + protoner + elektroner
  if (D.xray) { const t1 = nu, t0 = nu - 24 * 3600e3, lang = D.xray.filter(a => a.energy === "0.1-0.8nm").map(a => [rmT(a.time_tag), a.flux]), kort = D.xray.filter(a => a.energy === "0.05-0.4nm").map(a => [rmT(a.time_tag), a.flux]);
    const mx = lang.reduce((b, q) => q[1] > b[1] ? q : b, [0, 0]), kl = f => f >= 1e-4 ? "X" + (f / 1e-4).toFixed(1) : f >= 1e-5 ? "M" + (f / 1e-5).toFixed(1) : f >= 1e-6 ? "C" + (f / 1e-6).toFixed(1) : f >= 1e-7 ? "B" + (f / 1e-7).toFixed(1) : "A" + (f / 1e-8).toFixed(1);
    { const f = lang[lang.length - 1][1], fm = Math.max(f, mx[1]);   // 13/12: toppkort
      KORT.push([8, kortet("xray", kl(f), "Röntgen (flare)", "nu · högst senaste dygnet <b>" + kl(mx[1]) + "</b> " + rmKl(mx[0]), f >= 1e-4 || mx[1] >= 1e-4 ? ROD : fm >= 5e-5 ? OR : fm >= 1e-5 ? GUL : GR)]); }
    h += "<div class='ljRub'>Röntgen från solen (GOES) – flares senaste dygnet</div><div class='dim' style='font-size:12px'>Nu: " + kl(lang[lang.length - 1][1]) + ". Högst senaste dygnet: <b>" + kl(mx[1]) + "</b> kl " + rmKl(mx[0]) + ".</div>";
    h += rmDiagram({ t0, t1, ymin: 1e-9, ymax: 1e-3, log: true, enhet: "W/m²", namn: "Röntgenflöde", serier: [{ p: kort, farg: "#a78bfa", namn: "0,05–0,4 nm" }, { p: lang, farg: "#dc2626", namn: "0,1–0,8 nm", bredd: 1.8 }],
      granser: [[1e-6, "C", "#94a3b8"], [1e-5, "M (R1)", "#f97316"], [5e-5, "M5 (R2)", "#dc2626"], [1e-4, "X (R3)", "#7f1d1d"]], hojd: 170 });
    h += RM_INFO("Flareklasser", "Flares klassas efter röntgenflödet 0,1–0,8 nm: A, B, C, M, X – varje steg tio gånger starkare (C1 = 10⁻⁶ W/m², M1 = 10⁻⁵, X1 = 10⁻⁴). <b>M- och X-flares</b> ger radiostörning (R1–R5) på jordens solbelysta sida direkt: HF-radio dämpas eller slås ut i minuter–timmar, mest i låga frekvenser och nära middagssolen. Kraftiga flares följs ofta av CME (storm 1–4 dygn senare) och ibland av protoner (S).");
  }
  ny("prot");
  if (D.prot) { const t1 = nu, t0 = nu - 24 * 3600e3, p10 = D.prot.filter(a => a.energy === ">=10 MeV").map(a => [rmT(a.time_tag), a.flux]), p100 = D.prot.filter(a => a.energy === ">=100 MeV").map(a => [rmT(a.time_tag), a.flux]);
    const e2 = D.elek ? D.elek.filter(a => a.energy === ">=2 MeV").map(a => [rmT(a.time_tag), a.flux]) : [];
    { const f = p10.length ? p10[p10.length - 1][1] : NaN, e = e2.length ? e2[e2.length - 1][1] : NaN;   // 13/12: toppkort
      if (isFinite(f)) KORT.push([9, kortet("prot", f >= 100 ? Math.round(f) : kom(f, f >= 10 ? 0 : 1), "Protoner pfu", "≥ 10 MeV (S1 vid 10)" + (isFinite(e) ? " · elektroner ≥ 2 MeV " + Math.round(e) + (e >= 1000 ? " <b>högt</b>" : "") : ""), f >= 100 ? ROD : f >= 10 ? OR : GR)]); }
    h += "<div class='ljRub'>Partiklar (GOES) – protoner och elektroner</div>";
    h += rmDiagram({ t0, t1, ymin: 1e-2, ymax: 1e5, log: true, enhet: "pfu", namn: "Partikelflöde", serier: [{ p: p10, farg: "#dc2626", namn: "protoner ≥ 10 MeV", bredd: 1.8 }, { p: p100, farg: "#7f1d1d", namn: "≥ 100 MeV" }, { p: e2, farg: "#0891b2", namn: "elektroner ≥ 2 MeV" }],
      granser: [[10, "S1", "#eab308"], [100, "S2", "#f97316"], [1000, "S3 / elektronlarm", "#dc2626"]], hojd: 170 });
    h += RM_INFO("Protoner och elektroner", "<b>Protoner ≥ 10 MeV</b> över 10 pfu = strålningsstorm S1. Över polerna tränger de ner i atmosfären och ger <b>PCA – kraftig dämpning av HF-radio över hela polarområdet, ofta flera dygn</b>; det drabbar Norden direkt. Även ökad stråldos på flyghöjd vid höga breddgrader (S2 och uppåt räknas för luftfart). <b>≥ 100 MeV</b> når ända ner till marken vid stora händelser. <b>Elektroner ≥ 2 MeV</b> över 1 000 pfu (NOAA-larm) laddar upp satelliter i geostationär bana – risk för störningar på satelliter, inte på marken.");
  }
  ny("mag");
  KORT.push([11, kortet("mag", "…", "Magnetometrar nT", "största utslag senaste timmen – hämtar", GRA, "rmKortMag")]);
  // magnetometrar
  h += "<div class='ljRub'>Magnetometrar i norra Finland (FMI) – senaste 12 timmarna</div><div id='rmMag' class='dim'>Hämtar …</div>";
  h += RM_INFO("Hur läser man magnetometrarna?", "Kurvorna visar hur magnetfältets nordkomponent (X) avviker från sitt normala värde på stationerna, i nT. Kilpisjärvi ligger vid Treriksröset – närmast svenska fjällen. När norrskensovalen med sina elektriska strömmar ligger över en station dyker X neråt (negativ 'bay'): <b>−100 nT</b> = aktivt, norrsken troligt rakt ovanför, <b>−300 till −500 nT</b> = kraftig substorm, <b>under −1 000 nT</b> = mycket kraftig storm. Snabba ändringar (hundratals nT på några minuter) driver inducerade strömmar i kraftnät och rör, och sammanfaller med kraftigt fladdrande norrsken och GNSS-störningar. Magnetometrarna visar alltså det som händer <b>här och nu</b> i norr – före och tydligare än det globala Kp.");
  ny("magse");
  h += "<div class='ljRub'>Magnetometrar i Sverige (SGU) – Abisko, Lycksele och Uppsala, senaste 12 timmarna</div><div id='rmMagSe' class='dim'>Hämtar …</div>";
  h += RM_INFO("Varför svenska stationer också?", "De finska stationerna ligger alla norr om 64,5° N. <b>Abisko</b> (68,4° N) ligger under norrskensovalen de flesta nätter, <b>Lycksele</b> (64,6° N) visar när ovalen har flyttat söderut över Västerbotten, och <b>Uppsala</b> (59,9° N) ger bara utslag vid riktiga stormar (Kp 6–7 och uppåt) – ett tydligt utslag i Uppsala betyder att störningen nått Mellansverige, med norrsken över Svealand och risk för inducerade strömmar i kraftnätet där. Läs kurvorna som de finska: negativ ΔX = västgående elektrojet (substorm).");
  ny("sdo");
  // solbild
  const sd = RM_SDO.find(s => s[0] === RM.sdo) || RM_SDO[0];
  h += "<div class='ljRub'>Solen just nu (NASA SDO)</div><div class='rad' style='flex-wrap:wrap;gap:4px;margin:4px 0'>" + RM_SDO.map(s => "<button class='sek liten' data-sdo='" + s[0] + "' aria-pressed='" + (s[0] === RM.sdo) + "'>" + s[1] + "</button>").join("") + "</div>" +
    "<img src='https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_" + sd[0] + ".jpg?t=" + Math.floor(nu / 600e3) + "' alt='" + sd[1] + "' style='width:100%;max-width:420px;display:block;border-radius:8px;background:#000' loading='lazy'>" +
    "<div class='dim' style='font-size:12px'>" + sd[2] + " Bilden uppdateras ungefär var 15:e minut. Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.</div>";
  ny("larm");
  // larmlista (13/12: senaste dygnet syns, äldre bakom "Visa äldre" - listan var mest upprepningar av samma elektronlarm)
  if (D.larm) { const lista = D.larm.slice(0, 20), ny24 = lista.filter(a => nu - rmT(a.issue_datetime) < 24 * 3600e3), aldre = lista.filter(a => nu - rmT(a.issue_datetime) >= 24 * 3600e3);
    const larmRad = a => { const rad = a.message.split("\n").map(x => x.trim()).filter(Boolean), rub = rad.find(x => /^(ALERT|WARNING|WATCH|SUMMARY|EXTENDED WARNING|CONTINUED ALERT|CANCEL)/.test(x)) || rad[2] || "";
      return "<details class='rmLarmRad'><summary><b>" + a.product_id + "</b> " + rmDag(rmT(a.issue_datetime)) + " " + rmKl(rmT(a.issue_datetime)) + " – " + rub.replace(/</g, "&lt;") + "</summary><pre>" + a.message.replace(/</g, "&lt;") + "</pre></details>"; };
    h += "<div class='ljRub'>Larm och varningar från NOAA – senaste dygnet</div>" + (ny24.length ? ny24.map(larmRad).join("") : "<div class='dim'>Inga det senaste dygnet.</div>") +
      (aldre.length ? "<details class='rmInfo'><summary>Visa äldre (" + aldre.length + ")</summary><div>" + aldre.map(larmRad).join("") + "</div></details>" : "");
    h += RM_INFO("Koderna i larmen", "Första bokstäverna: <b>ALT</b> = larm (gräns passerad), <b>WAR</b> = varning (väntas inom kort), <b>WAT</b> = bevakning (väntas om 1–3 dygn), <b>SUM</b> = sammanfattning. Sedan vad: <b>K</b> = Kp (t.ex. ALTK05 = Kp 5 nådd), <b>A</b> = geomagnetisk storm, <b>X</b>/<b>XM</b> = röntgen/flare (ALTXMF = M5-flare), <b>PX</b> = protoner ≥ 10 MeV, <b>PC</b> = protoner ≥ 100 MeV, <b>EF</b> = elektroner ≥ 2 MeV, <b>TII</b>/<b>TIV</b> = radiosvep (typ II = CME på väg, typ IV = förlängd radiostörning), <b>SUD</b> = plötslig störning i magnetfältet (en chockfront har slagit till).");
  }
  ny("icao");
  // ICAO
  if (D.icao) h += "<div class='ljRub'>ICAO rymdvädersmeddelanden till luftfarten</div>" + (D.icao.length ? D.icao.slice(0, 5).map(a => "<pre class='rmPre'>" + JSON.stringify(a, null, 1).replace(/</g, "&lt;").slice(0, 1500) + "</pre>").join("") : "<div class='dim'>Inga aktiva meddelanden.</div>") +
    RM_INFO("Om ICAO-meddelandena", "Rymdvädercentren (bl.a. PECASUS, där FMI ingår) ger meddelanden till luftfarten om HF-kommunikation, GNSS-navigering och strålning på flyghöjd (MOD = måttlig, SEV = svår), med område och tid. De är det som gäller operativt för flyg.");
  ny("lankar");
  h += "<div class='ljRub'>Fler rymdvädertjänster</div><ul style='font-size:13px;margin:4px 0;padding-left:18px'>" +
    "<li><a href='https://weather.metoffice.gov.uk/specialist-forecasts/space-weather' target='_blank' rel='noopener'>Met Office (MOSWOC)</a> – brittiska rymdväderprognosen, skriven av meteorolog, Kp tre dygn framåt.</li>" +
    "<li><a href='https://swe.ssa.esa.int/' target='_blank' rel='noopener'>ESA Space Weather Service Network</a> – europeiska nätverket (bl.a. IRF Kiruna, BGS, DTU), många produkter kräver inloggning.</li>" +
    "<li><a href='https://www2.irf.se/maggraphs/' target='_blank' rel='noopener'>IRF Kiruna – magnetogram och norrskenskamera</a></li>" +
    "<li><a href='https://rwc-finland.fmi.fi/index.php/space-weather-in-finland/' target='_blank' rel='noopener'>FMI (ISES-centrum Finland) – norrskenssannolikhet och prognos för magnetisk aktivitet nästa timme</a></li>" +
    "<li><a href='https://wdc.kugi.kyoto-u.ac.jp/dst_realtime/presentmonth/index.html' target='_blank' rel='noopener'>WDC Kyoto – uppmätt Dst i nära realtid</a> · <a href='https://sesolstorm.kartverket.no/' target='_blank' rel='noopener'>Kartverket seSolstorm – jonosfärsstörningar och GNSS över Norge/Norden</a></li>" +
    "<li><a href='https://kp.gfz.de/en/' target='_blank' rel='noopener'>GFZ Potsdam – Kp och Hp30</a> · <a href='https://www.swpc.noaa.gov/' target='_blank' rel='noopener'>NOAA SWPC</a> · <a href='https://ccmc.gsfc.nasa.gov/tools/DONKI/' target='_blank' rel='noopener'>NASA DONKI</a></li></ul>";
  ny("dst");
  // 13/12: Dst (ringströmmen) ur NOAA:s Geospace-modell - det vanliga måttet på hur kraftig en geomagnetisk storm är
  if (D.dst && D.dst.length) { const p = rmMedel(D.dst.map(a => [rmT(a.time_tag), a.dst]), 30 * 60e3), sen = p[p.length - 1], t0 = nu - 3 * 86400e3, mn = Math.min(...p.filter(q => q[0] >= t0).map(q => q[1]));
    const fd = v => v <= -100 ? ROD : v <= -50 ? OR : v <= -30 ? GUL : GR;
    KORT.push([4, kortet("dst", kom(sen[1], 0), "Dst nT", "ringströmmen (modell) · lägst 3 dygn " + kom(mn, 0), fd(sen[1]))]);
    h += "<div class='ljRub'>Dst – ringströmmen runt jorden (NOAA Geospace-modellen)</div>" + rmDiagram({ t0, t1: nu, ymin: Math.min(-100, Math.floor(mn / 50) * 50), ymax: 50, steg: 50, enhet: "nT", namn: "Dst", hojd: 160,
      serier: [{ p, farg: "#7c3aed", namn: "Dst (modell)", bredd: 1.8 }], granser: [[-30, "−30 svag storm", "#eab308"], [-50, "−50 måttlig", "#f97316"], [-100, "−100 kraftig", "#dc2626"]] }) +
      "<div class='dim' style='font-size:12px'>Senaste: Dst " + kom(sen[1], 0) + " nT (gäller " + rmKl(sen[0]) + " – modellen drivs av solvinden vid L1 och ligger därför upp till en timme före). Lägst senaste 3 dygnen: " + kom(mn, 0) + " nT.</div>";
    h += RM_INFO("Vad är Dst?", "Dst (disturbance storm time, nT) mäter ringströmmen av laddade partiklar runt jorden vid ekvatorn. Under en geomagnetisk storm fylls ringströmmen på och Dst sjunker: <b>under −30</b> svag storm, <b>under −50</b> måttlig, <b>under −100</b> kraftig, <b>under −250</b> mycket kraftig. Dst visar stormens <i>huvudfas och återhämtning</i> över dygn, medan Kp visar hur stört fältet är just nu. Ett kort positivt hopp i början (plötsligt stormanslag) kommer när en chockfront trycker ihop magnetosfären. " +
      "Värdet här är <b>modellberäknat</b> (NOAA Geospace, drivet av uppmätt solvind) och kan skilja sig tydligt från det uppmätta – uppmätt Dst i nära realtid finns hos WDC Kyoto (länk under Fler rymdvädertjänster).");
  }
  ny("regioner");
  // 13/12: aktiva regioner på solen med NOAA:s flaresannolikhet per region
  if (D.regioner && D.regioner.length) { const R = D.regioner.filter(r => r.area != null || r.number_spots != null).sort((a, b) => (b.m_flare_probability || 0) - (a.m_flare_probability || 0) || (b.area || 0) - (a.area || 0));
    const mag = { A: "alfa", B: "beta", G: "gamma", BG: "beta-gamma", BD: "beta-delta", BGD: "beta-gamma-delta", GD: "gamma-delta" };
    h += "<div class='ljRub'>Aktiva regioner på solen (NOAA, " + rmDag(Date.parse(D.regioner[0].observed_date + "T00:00:00Z")) + ")</div>" + (R.length ? "<table class='ljTab'><tbody><tr><td><b>Region</b></td><td>Läge</td><td>Area</td><td>Fläckar</td><td>Magnetklass</td><td>C</td><td>M</td><td>X</td><td>Protoner</td></tr>" +
      R.map(r => "<tr><td><b>" + r.region + "</b></td><td>" + (r.location || "–") + "</td><td>" + (r.area ?? "–") + "</td><td>" + (r.number_spots ?? "–") + "</td><td" + (/D/.test(r.mag_class || "") ? " style='color:#dc2626;font-weight:700'" : "") + ">" + (mag[r.mag_class] || r.mag_class || "–") + "</td><td>" + (r.c_flare_probability ?? "–") + " %</td><td" + (r.m_flare_probability >= 30 ? " style='color:#ea580c;font-weight:700'" : "") + ">" + (r.m_flare_probability ?? "–") + " %</td><td" + (r.x_flare_probability >= 10 ? " style='color:#dc2626;font-weight:700'" : "") + ">" + (r.x_flare_probability ?? "–") + " %</td><td>" + (r.proton_probability ?? "–") + " %</td></tr>").join("") + "</tbody></table>" : "<div class='dim'>Inga numrerade regioner med fläckar.</div>") +
      "<div class='dim' style='font-size:12px'>Sannolikhet för flare av klass C, M, X och för protonutbrott det närmaste dygnet, per region. Area i miljondelar av solhalvklotet.</div>";
    h += RM_INFO("Hur läser man regiontabellen?", "<b>Läge</b>: N/S = norr/söder om solekvatorn, E/W = öster/väster om mittmeridianen sett från jorden (W90 = västra randen). Regioner nära <b>mitten</b> (E30–W30) skickar CME:er rakt mot jorden; regioner på <b>västra</b> halvan (W30–W80) är magnetiskt bäst kopplade till jorden för protoner – strålningsstormar kommer oftast därifrån. " +
      "<b>Magnetklass</b>: alfa (en pol) och beta (två poler, enkel gräns) är lugna; <b>beta-gamma</b> är komplex; <b>delta</b> (motsatta poler tätt ihop i samma fläck) ger de kraftigaste flarerna – en stor beta-gamma-delta-region är den som ger X-flares. <b>Area</b> över ca 300 är en stor region. Regionnumret är NOAA:s löpnummer (står även i prognostexten).");
  }
  ny("prognos");
  // 13/12: NOAA:s egna prognostexter - varför läget är som det är (visas som NOAA skrivit dem, på engelska)
  if (D.txt) { const ren = t => t.split("\n").filter(r => !/^[:#]/.test(r)).join("\n").trim().replace(/</g, "&lt;"), utf = t => (t.match(/^:Issued: (.*)$/m) || [])[1] || "";
    h += "<div class='ljRub'>NOAA:s prognostexter</div>" +
      "<details class='rmInfo'><summary>Prognosdiskussionen – vad har hänt och varför (" + utf(D.txt.disk) + ")</summary><pre class='rmPre' style='max-height:420px'>" + ren(D.txt.disk) + "</pre></details>" +
      "<details class='rmInfo'><summary>Tredygnsprognosen – Kp per 3 timmar, S och R (" + utf(D.txt.tre) + ")</summary><pre class='rmPre' style='max-height:420px'>" + ren(D.txt.tre) + "</pre></details>";
    const rad27 = D.txt.m27.split("\n").map(r => r.match(/^(\d{4}) (\w{3}) (\d\d)\s+(\d+)\s+(\d+)\s+(\d+)/)).filter(Boolean).map(m => ({ t: Date.parse(m[2] + " " + m[3] + " " + m[1] + " UTC"), f: +m[4], a: +m[5], kp: +m[6] })).filter(r => r.t > nu - 86400e3);
    if (rad27.length) { const fk27 = v => v >= 6 ? "#dc2626" : v >= 5 ? "#f97316" : v >= 4 ? "#eab308" : "#16a34a", W = 680, H = 110, bw = (W - 40) / rad27.length;
      let sv = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;max-width:720px;display:block' role='img' aria-label='27-dygnsutsikt, högsta Kp per dygn'>";
      rad27.forEach((r, i) => { const x = 30 + i * bw, hh = r.kp / 9 * (H - 34); sv += "<rect x='" + (x + 1).toFixed(1) + "' y='" + (H - 22 - hh).toFixed(1) + "' width='" + (bw - 2).toFixed(1) + "' height='" + hh.toFixed(1) + "' fill='" + fk27(r.kp) + "'/><text x='" + (x + bw / 2).toFixed(1) + "' y='" + (H - 25 - hh).toFixed(1) + "' font-size='9' text-anchor='middle' fill='#475569'>" + r.kp + "</text>" +
        (i % 3 === 0 ? "<text x='" + (x + bw / 2).toFixed(1) + "' y='" + (H - 10) + "' font-size='9' text-anchor='middle' fill='#475569'>" + new Date(r.t).getUTCDate() + "/" + (new Date(r.t).getUTCMonth() + 1) + "</text>" : ""); });
      const stor = rad27.filter(r => r.kp >= 5);
      h += "<div style='font-size:13px;margin-top:6px'><b>27-dygnsutsikten</b> – högsta väntade Kp per dygn (" + utf(D.txt.m27) + ")</div>" + sv + "</svg>" +
        "<div class='dim' style='font-size:12px'>" + (stor.length ? "Dygn med Kp ≥ 5 väntat: " + stor.map(r => rmDag(r.t)).join(", ") + "." : "Inget dygn med Kp ≥ 5 i utsikten.") + " F10.7 väntas ligga på " + Math.min(...rad27.map(r => r.f)) + "–" + Math.max(...rad27.map(r => r.f)) + " sfu. Utsikten bygger mest på att koronahål återkommer efter 27 dygn (solens rotation) – den ser inte CME:er i förväg.</div>"; }
  }
  ny(null);
  // ---------- sätt ihop sidan ----------
  const hel = { hf: 1, lankar: 1, oval: 1, gnss: 1 };   // avsnitt som tar hela bredden
  const sek = k => del[k] ? "<section class='rmDel" + (hel[k] ? " rmHel" : "") + "' id='rmS-" + k + "'>" + del[k] + "</section>" : "";
  const stangda = (lasa("mt:rmStangd") || "").split(",");
  const block = (id, rub, under, nycklar) => { const inne = nycklar.map(sek).join(""); if (!inne) return "";
    return "<details class='rmBlock' data-block='" + id + "'" + (stangda.includes(id) ? "" : " open") + "><summary><span class='rmBlockRub'>" + rub + "</span><span class='dim'> " + under + "</span></summary><div class='rmSpalter'>" + inne + "</div></details>"; };
  box.innerHTML = banner +
    "<div class='rmKortRad rmTopp' aria-label='Läget nu'>" + KORT.sort((a, b) => a[0] - b[0]).map(k => k[1]).join("") + "</div><div class='dim' style='font-size:12px;margin:-2px 0 6px'>Klicka på ett kort för att hoppa till dess avsnitt. Färgen följer samma gränser som diagrammen.</div>" +
    block("laget", "1. Läget och prognosen", "NOAA-skalorna tre dygn, prognostexterna, 27-dygnsutsikten", ["skalor", "prognos"]) +
    block("solen", "2. Solen", "fläckar, aktiva regioner, flares, partiklar, solbilden", ["sol", "regioner", "xray", "prot", "sdo"]) +
    block("vagen", "3. På väg mot jorden", "solvinden vid L1, koronamassutkastningar, koronagrafen", ["vind", "cme", "korona"]) +
    block("jorden", "4. Vid jorden", "Kp, Hp30, Dst, magnetometrar i Finland och Sverige, norrskensovalen", ["kp", "hp30", "dst", "mag", "magse", "oval"]) +
    block("paverkan", "5. Påverkan och meddelanden", "HF-radio, GNSS, ICAO-meddelanden, larm, länkar", ["hf", "gnss", "icao", "larm", "lankar"]) +
    "<div class='dim' style='font-size:12px;margin-top:10px'>Källor: NOAA Space Weather Prediction Center (amerikanska statens data, fritt att använda), NASA/SDO, NASA CCMC DONKI, GFZ Potsdam (Hp30), FMI (magnetometrar, CC BY 4.0), SGU via INTERMAGNET (svenska magnetometrar, CC BY-NC 4.0), SOHO (ESA &amp; NASA). Hämtat " + rmKl(RM.tid) + ".</div>";
  box.querySelectorAll("[data-kor]").forEach(b => b.addEventListener("click", () => { RM.kor = b.dataset.kor; rmRita(); }));
  box.querySelectorAll(".rmBlock").forEach(b => b.addEventListener("toggle", () => { const st = [...box.querySelectorAll(".rmBlock")].filter(x => !x.open).map(x => x.dataset.block); lagra("mt:rmStangd", st.join(",")); }));
  box.querySelectorAll(".rmKortL").forEach(a => a.addEventListener("click", e => { e.preventDefault(); const m = $("rmS-" + a.dataset.mal); if (!m) return; const b = m.closest(".rmBlock"); if (b && !b.open) b.open = true; m.scrollIntoView({ behavior: "smooth", block: "start" }); m.classList.add("rmBlink"); setTimeout(() => m.classList.remove("rmBlink"), 1600); }));
  box.querySelectorAll("[data-sdo]").forEach(b => b.addEventListener("click", () => { RM.sdo = b.dataset.sdo; lagra("mt:rmSdo", RM.sdo); rmRita(); }));
  rmRitaMag(); rmRitaMagSe(); rmOval();
}
// 13/12: fyller ett toppkort vars värde kommer senare (norrskensovalen, magnetometrarna)
function rmKortSatt(id, varde, txt, farg) { const k = $(id); if (!k) return; k.style.borderColor = farg; const b = k.querySelector(".rmKortBok"); b.style.background = farg; b.textContent = varde; k.querySelector("span.dim").innerHTML = txt; }
async function rmRitaMag() {
  const box = $("rmMag"); if (!box) return;
  try { if (!RM.magData || Date.now() - RM.magTid > 5 * 60e3) { RM.magData = await rmMagnetometer(); RM.magTid = Date.now(); } } catch (e) { box.textContent = "Kunde inte hämta magnetometrarna: " + e.message; rmKortSatt("rmKortMag", "–", "kunde inte hämtas", "#64748b"); return; }
  const nu = Date.now(), t0 = nu - 12 * 3600e3, serier = [], rad = [];
  RM_MAG_VISA.forEach((n, i) => { const p = RM.magData[n]; if (!p || p.length < 5) return; const v = p.map(q => q[1]).sort((a, b) => a - b), med = v[Math.floor(v.length / 2)];
    const d = p.map(([t, x]) => [t, x - med]); serier.push({ p: d, farg: RM_MAG_FARG[i], namn: n });
    const sen = d.filter(q => q[0] > nu - 3600e3); let dmax = 0; for (let k = 1; k < sen.length; k++) dmax = Math.max(dmax, Math.abs(sen[k][1] - sen[k - 1][1]));
    const mn = sen.length ? Math.round(Math.min(...sen.map(q => q[1]))) : "–"; rad.push([n, Math.round(d[d.length - 1][1]), mn, sen.length > 1 ? Math.round(dmax) : "–", RM_MAG_FARG[i]]); });
  if (!serier.length) { box.textContent = "Inga magnetometerdata."; rmKortSatt("rmKortMag", "–", "inga data", "#64748b"); return; }
  { const tal = rad.filter(r => typeof r[2] === "number"), varst = tal.reduce((b, r) => !b || r[2] < b[2] ? r : b, null);   // 13/12: toppkort - djupaste utslaget senaste timmen
    RM.magLagst = RM.magLagst || {}; RM.magLagst.fmi = varst ? [varst[2], varst[0]] : null; rmKortMagUpp(); }
  const lo = Math.min(-200, ...serier.flatMap(s => s.p.map(q => q[1]))), hi = Math.max(100, ...serier.flatMap(s => s.p.map(q => q[1])));
  const st = hi - lo > 1200 ? 500 : hi - lo > 500 ? 200 : 100;
  box.className = ""; box.innerHTML = rmDiagram({ t0, t1: nu, ymin: Math.floor(lo / st) * st, ymax: Math.ceil(hi / st) * st, steg: st, enhet: "ΔX nT", namn: "Magnetometrar", serier, granser: [[-100, "−100 aktivt", "#eab308"], [-500, "−500 kraftig substorm", "#dc2626"]], hojd: 210 }) +
    "<table class='ljTab'><tbody><tr><td><b>Station</b></td><td>ΔX nu</td><td>lägst senaste timmen</td><td>största ändring på 5 min</td></tr>" + rad.map(([n, a, b, c, f]) => "<tr><td><span style='color:" + f + "'>━</span> " + n + "</td><td>" + a + " nT</td><td" + (b <= -100 ? " style='color:#dc2626;font-weight:700'" : "") + ">" + b + " nT</td><td" + (c >= 100 ? " style='color:#dc2626;font-weight:700'" : "") + ">" + c + " nT</td></tr>").join("") + "</tbody></table>" +
    "<div class='dim' style='font-size:12px'>ΔX = avvikelse från medianen senaste 12 timmarna (5-minutersvärden). Data: FMI, IMAGE-nätet.</div>";
}

async function rmRitaMagSe() {
  const box = $("rmMagSe"); if (!box) return;
  try { if (!RM.magSeData || Date.now() - RM.magSeTid > 10 * 60e3) { RM.magSeData = await rmMagnetometerSe(); RM.magSeTid = Date.now(); } } catch (e) { box.textContent = "Kunde inte hämta de svenska magnetometrarna: " + e.message; return; }
  const nu = Date.now(), t0 = nu - 12 * 3600e3, serier = [], rad = [];
  for (const [kod, n, f] of RM_MAGSE) { const p = RM.magSeData[n]; if (!p || p.length < 5) continue; const v = p.map(q => q[1]).sort((a, b) => a - b), med = v[Math.floor(v.length / 2)];
    const d = p.map(([t, x]) => [t, x - med]); serier.push({ p: d, farg: f, namn: n });
    const sen = d.filter(q => q[0] > nu - 3600e3); let dmax = 0; for (let k = 1; k < sen.length; k++) dmax = Math.max(dmax, Math.abs(sen[k][1] - sen[k - 1][1]));
    rad.push([n, Math.round(d[d.length - 1][1]), sen.length ? Math.round(Math.min(...sen.map(q => q[1]))) : "–", sen.length > 1 ? Math.round(dmax) : "–", f, d[d.length - 1][0]]); }
  if (!serier.length) { box.textContent = "Inga data från de svenska magnetometrarna just nu."; return; }
  const lo = Math.min(-200, ...serier.flatMap(s => s.p.map(q => q[1]))), hi = Math.max(100, ...serier.flatMap(s => s.p.map(q => q[1]))), st = hi - lo > 1200 ? 500 : hi - lo > 500 ? 200 : 100;
  const tal = rad.filter(r => typeof r[2] === "number"), varst = tal.reduce((b, r) => !b || r[2] < b[2] ? r : b, null);
  RM.magLagst = RM.magLagst || {}; RM.magLagst.se = varst ? [varst[2], varst[0]] : null; rmKortMagUpp();
  box.className = ""; box.innerHTML = rmDiagram({ t0, t1: nu, ymin: Math.floor(lo / st) * st, ymax: Math.ceil(hi / st) * st, steg: st, enhet: "ΔX nT", namn: "Svenska magnetometrar", serier, granser: [[-100, "−100 aktivt", "#eab308"], [-500, "−500 kraftig substorm", "#dc2626"]], hojd: 210 }) +
    "<table class='ljTab'><tbody><tr><td><b>Station</b></td><td>ΔX nu</td><td>lägst senaste timmen</td><td>största ändring på 5 min</td><td>senaste värde</td></tr>" + rad.map(([n, a, b, c, f, t]) => "<tr><td><span style='color:" + f + "'>━</span> " + n + "</td><td>" + a + " nT</td><td" + (b <= -100 ? " style='color:#dc2626;font-weight:700'" : "") + ">" + b + " nT</td><td>" + c + " nT</td><td>" + rmKl(t) + "</td></tr>").join("") + "</tbody></table>" +
    "<div class='dim' style='font-size:12px'>ΔX = avvikelse från medianen senaste 12 timmarna (5-minutersmedel av minutvärden, preliminära data, ca 20 min efter realtid). Data: SGU (Sveriges geologiska undersökning) via INTERMAGNET, CC BY-NC 4.0.</div>";
}

// ---------- norrskensovalen (3/12 em: NOAA:s bild i panelen i stället för lager på Sverigekartan, som oftast låg söder om ovalen) ----------
const RM_OMR = [["Norra Norrland/fjällen (66–70° N)", 66, 70, 14, 25], ["Södra Norrland (62–66° N)", 62, 66, 12, 21], ["Svealand (59–62° N)", 59, 62, 11, 19], ["Götaland (55–59° N)", 55, 59, 11, 19]];
async function rmOval() {
  const box = $("rmOval"); if (!box) return;
  try { if (!RM.ovalData || Date.now() - RM.ovalTid > 10 * 60e3) { RM.ovalData = await rmJson("json/ovation_aurora_latest.json"); RM.ovalTid = Date.now(); } } catch (e) { box.textContent = "Norrskensovalen kunde inte hämtas: " + e.message; rmKortSatt("rmKortOval", "–", "kunde inte hämtas", "#64748b"); return; }
  const O = RM.ovalData, mx = RM_OMR.map(([n, la0, la1, lo0, lo1]) => [n, Math.max(0, ...O.coordinates.filter(([lo, la]) => la >= la0 && la <= la1 && lo >= lo0 && lo <= lo1).map(q => q[2]))]);
  const f = p => p >= 50 ? "#dc2626" : p >= 30 ? "#f97316" : p >= 10 ? "#16a34a" : "#64748b";
  { const topp = mx.reduce((b, q) => q[1] > b[1] ? q : b, mx[0]), kortn = n => n.replace(/ \(.*/, "").replace("Norra Norrland/fjällen", "N Norrland").replace("Södra Norrland", "S Norrland");   // 13/12: toppkort
    rmKortSatt("rmKortOval", topp[1] + " %", mx.map(q => kortn(q[0]) + " " + q[1]).join(", ") + " % (" + rmKl(rmT(O["Forecast Time"])) + ", om mörkt och klart)", f(topp[1])); }
  box.innerHTML = "<div style='display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start'><img src='" + RM_SWPC + "images/animations/ovation/north/latest.jpg?t=" + Math.floor(Date.now() / 300e3) + "' alt='NOAA norrskensprognos norra halvklotet' style='width:100%;max-width:420px;border-radius:8px'>" +
    "<div style='min-width:220px;font-size:13px'><b>Högsta sannolikhet för norrsken</b> (om det är mörkt och klart), gäller " + rmKl(rmT(O["Forecast Time"])) + ":<table class='ljTab'><tbody>" +
    mx.map(([n, p]) => "<tr><td>" + n + "</td><td style='color:" + f(p) + ";font-weight:700'>" + p + " %</td></tr>").join("") + "</tbody></table>" +
    "<div class='dim' style='font-size:12px'>Bilden: NOAA OVATION, prognos ca 30–90 min framåt utifrån solvinden vid L1. Grönt = ovalen; ju gulare/rödare desto högre sannolikhet. Den skuggade delen är natt. Ovalen ligger normalt över nordligaste Skandinavien på kvällen–natten och flyttar söderut när aktiviteten ökar.</div></div></div>";
}

// ---------- flik ----------
async function rmLas() {
  $("rmStatus").textContent = "Hämtar från NOAA …";
  const fel = await rmHamta(); $("rmStatus").textContent = (fel.length ? "Kunde inte hämta: " + fel.join(", ") + ". " : "") + "Uppdaterad " + rmKl(RM.tid) + ". Uppdateras själv var 5:e minut medan fliken är öppen.";
  rmRita();
}
function rymdLage(nytt) {
  const pa = nytt === "rymd", v = $("vyRymd"); if (!v) return; v.hidden = !pa; $("flikRymd").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("rymd", pa);
  clearInterval(RM.iv);
  if (!pa) return;
  $("underrubrik").textContent = "Rymdväder · solen, solvinden, Kp, magnetometrar, norrsken och larm";
  rmLas(); RM.iv = setInterval(() => { if (rmPa()) rmLas(); }, 5 * 60e3);
}
(function rmInit() {
  if (!$("flikRymd")) return;
  $("flikRymd").addEventListener("click", () => bytLage("rymd"));
  $("rmUppdatera").addEventListener("click", () => { RM.magTid = 0; RM.ovalTid = 0; rmLas(); });
  rmBakgrund(); setInterval(rmBakgrund, 15 * 60e3);
})();
