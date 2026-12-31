// Modelltittaren – mellanserver (Cloudflare Worker) till thredds.met.no och aviationweather.gov (+ SMHI öppna data för observationer, 30/11)
// Hämtar MEPS-data och METAR åt sidan metvyer.github.io/modelltittaren när källan inte nås direkt.
// Släpper bara igenom läsning (GET) av MEPS-filer i katalogen mepslatest och METAR, och bara från vår sida.
// Ingen nyckel, inget lösenord. Data från MET Norway (CC BY 4.0) och NOAA aviationweather.gov.
//
// NYTT 21/11: DELA VY (/dela). Sidan sparar en liten beskrivning av vad man tittar på (flik, parameter, tröskel, tid,
// område, zoom, körning - inga data, inga namn) i D1-tabellen "delning". Kollegor öppnar länken …/#v=<id> och
// följer med när ägaren ändrar (sidan frågar var 15:e sekund). Bara den som har ägarnyckeln kan ändra vyn.
// Egna namn (…/#v=metocc). Ingen automatisk radering. Tittare säger "jag är här" var 30:e s (namn de skrivit själva).
// NYTT 19/11: statistik i D1-databasen "modelltittaren-statistik" (binding DB): varje anrop räknas per dag och typ,
// och varje verklig hämtning från met.no/aviationweather (cachemiss) sparas med storlek. Visas via /statistik
// (sidan statistik.html). Inga IP-adresser eller personuppgifter sparas - bara vad som hämtades, när och hur stort.
// NYTT 18/11 kväll: /taf (senaste TAF). NYTT 18/11: delad cache (Cloudflare Workers Caching). Laddas upp automatiskt av Cloudflare
// (Workers Builds, kopplat till detta repo, mapp verktyg) – klistra INTE in koden för hand längre,
// då försvinner cache-inställningen. Inställningen finns i verktyg/wrangler.toml.
//
// Två delar:
//  * default (ingen cache): kollar avsändare och sökväg, lägger på CORS. Körs vid varje anrop.
//  * Kalla (med cache): hämtar från thredds/aviationweather och sätter Cache-Control.
//    Har någon redan frågat samma sak hämtar Cloudflare svaret ur cachen och Kalla körs inte alls,
//    så met.no får bara en fråga även om många kollegor tittar på samma flygplats.

import { WorkerEntrypoint, DurableObject } from "cloudflare:workers";

const TILLATNA_SIDOR = ["https://metvyer.github.io"];
const THREDDS = "https://thredds.met.no/thredds/dodsC/mepslatest/";
// Tillåtna filnamn: meps_….ncml.ascii / .ncml.dods / .nc.ascii / .nc.dods
const TILLATEN_FIL = /^\/mepslatest\/(meps_[A-Za-z0-9_]+\.(?:ncml|nc)\.(?:ascii|dods))$/;
// METAR: /metar?ids=ESSA,ESGG&hours=6 -> aviationweather.gov, bara 1-20 ICAO-koder och 1-24 timmar
const AWC = "https://aviationweather.gov/api/data/";

// NYTT 21/11: polska TAF/METAR fran IMGW:s flyg-API (/imgw?params=taf|metar|gamet|new_sigmet), cache 4 min
const IMGW = "https://aviation-api.imgw.pl/data/last?format=json&count=1&params=", CACHE_IMGW = 240;   // + metar / taf
// NYTT 22/11: SMHI:s vadervarningar (konsekvensbaserade, IBW) - /varningar (test: /varningar?test=1..5), cache 5 min
const SMHI_VARN = "https://opendata-download-warnings.smhi.se/ibww/", CACHE_VARN = 300;
// NYTT 22/11: omraden pa kartan - /omraden?k=TRA|RSTA|DNGA|CTR|TMAW|ATZ (LFV:s oppna AIP-data, WFS) eller k=SMHI
// (SMHI:s varningsomraden: sjovaderomraden + lan). Andras sallan (LFV per AIRAC) -> cache 1 dygn.
// Svaret gors om till en kompakt lista [{n,l,u,c,w,g}] med koordinater avrundade till 4 decimaler.
const LFV_WFS = "https://daim.lfv.se/geoserver/mais/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&typeNames=mais:";
const OMR_TYPER = ["TRA", "RSTA", "DNGA", "CTR", "TMAW", "ATZ", "ATCCS_ESOS", "ATCCS_ESMM", "SMHI"], CACHE_OMR = 86400;   // 22/11: + flygledningssektorer
const omrR4 = g => Array.isArray(g) ? (typeof g[0] === "number" ? [Math.round(g[0] * 1e4) / 1e4, Math.round(g[1] * 1e4) / 1e4] : g.map(omrR4)) : g;
const omrGeo = g => !g ? null : g.type === "Feature" ? omrGeo(g.geometry) : g.type === "GeometryCollection" ? { type: g.type, geometries: (g.geometries || []).map(omrGeo) } : { type: g.type, coordinates: omrR4(g.coordinates) };
function omrKompakt(k, js) {
  if (k === "SMHI") {
    const lista = Array.isArray(js) ? js : (Object.values(js || {}).find(Array.isArray) || []);
    return lista.filter(a => /SEA|COUNT/.test(a.code || "")).map(a => ({ n: a.sv || a.en || "", k: /SEA/.test(a.code) ? "SJO" : "LAN", g: omrGeo(a.area && (a.area.geometry || a.area)) })).filter(a => a.g);
  }
  return ((js && js.features) || []).map(f => { const p = f.properties || {};
    return { n: String(p.NAMEOFAREA || "").trim(), l: p.LOWER, u: p.UPPER, c: [p.COMMENT_1, p.COMMENT_2].filter(Boolean).join("\n"), w: p.WEF || "", g: omrGeo(f.geometry) }; }).filter(a => a.g);
}
const DELA_MAX = 20000;   // 21/11: storre (ritlinjer foljer med). Delningar raderas inte automatiskt.
const slump = (n, tecken) => { const b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map(x => tecken[x % tecken.length]).join(""); };
const UA = { "User-Agent": "Modelltittaren-mellanserver (github.com/metvyer/modelltittaren)" };

// Hur länge ett svar får ligga i cachen (sekunder)
const CACHE_TIDFRAGA = 60;        // "?time" = koll om körningen är klar - ändras medan körningen fylls på
const CACHE_NY_KORNING = 300;     // körning yngre än 3 h: kan fortfarande fyllas på
const CACHE_GAMMAL_KORNING = 21600; // äldre körning: ändras inte längre -> 6 h
const CACHE_LATEST = 300;         // filer utan körningstid i namnet (…_latest)
const CACHE_METAR = 120;          // METAR: 2 min
const CACHE_TAF = 300;            // TAF: 5 min

// Cachetid för en thredds-fråga: beror på frågan och körningens ålder (från filnamnet)
function cachetid(fil, fraga) {
  if (fraga === "?time") return CACHE_TIDFRAGA;
  const m = fil.match(/_(\d{4})(\d{2})(\d{2})T(\d{2})Z/);
  if (!m) return CACHE_LATEST;
  // 19/11 kvall: sidan hamtar bara ur KOMPLETTA korningar, och ett lyckat svar for en timme andras inte -> 6 h aven
  // for nya korningar (fasta block: kollegor som tittar pa samma omrade far svaret ur cachen)
  return CACHE_GAMMAL_KORNING;
}

// ---- Statistik ----
const SPARA_SENASTE = 2000;   // så många detaljrader behålls (äldre raderas)
// Typ av anrop: tidhojd (det-filen), sannolikhet (ensemblen), koll (finns körningen?), metar, taf
function typAv(url) {
  if (url.pathname === "/metar") return "metar";
  if (url.pathname === "/taf") return "taf";
  if (url.pathname === "/imgw") return "imgw";
  if (url.pathname === "/varningar") return "varningar";
  if (url.pathname === "/omraden") return "omraden";
  if (url.search === "?time") return "koll";
  if (/meps_det/.test(url.pathname)) return "tidhojd";
  if (/meps_lagged/.test(url.pathname)) return "sannolikhet";
  return "ovrigt";
}
// Kort beskrivning: fil + variabelnamn (utan index), max 300 tecken
function vadAv(url) {
  if (url.pathname === "/metar" || url.pathname === "/taf") return url.searchParams.get("ids") || "";
  const fil = url.pathname.replace(/^\/mepslatest\//, "").replace(/\.(ascii|dods)$/, "");
  const vars = decodeURIComponent(url.search.slice(1)).replace(/\[[^\]]*\]/g, "").split(",").filter(Boolean);
  return (fil + " " + [...new Set(vars)].join(",")).slice(0, 300);
}
const idag = () => new Date().toISOString().slice(0, 10);
async function raknaAnrop(db, typ) {
  if (!db) return;
  try {
    await db.prepare("INSERT INTO dag (datum, typ, anrop) VALUES (?, ?, 1) ON CONFLICT(datum, typ) DO UPDATE SET anrop = anrop + 1")
      .bind(idag(), typ).run();
  } catch (e) {}
}
async function loggaHamtning(db, typ, vad, status, byte, ms) {
  if (!db) return;
  try {
    await db.batch([
      db.prepare("INSERT INTO dag (datum, typ, metno, byte, fel) VALUES (?, ?, 1, ?, ?) ON CONFLICT(datum, typ) DO UPDATE SET metno = metno + 1, byte = byte + excluded.byte, fel = fel + excluded.fel")
        // 20/11: 404 i "koll" (nasta korning finns inte an) och 204 (METAR: ingen observation) ar inte fel
        .bind(idag(), typ, byte, status === 200 || status === 204 || (typ === "koll" && status === 404) ? 0 : 1),
      db.prepare("INSERT INTO senaste (tid, typ, vad, status, byte, ms) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(new Date().toISOString(), typ, vad, status, byte, ms),
    ]);
    if (Math.random() < 0.02) await db.prepare("DELETE FROM senaste WHERE id <= (SELECT MAX(id) FROM senaste) - ?").bind(SPARA_SENASTE).run();
  } catch (e) {}
}

// ---- Register over det som ligger i cachen (NYTT 19/11 natt) ----
// Varje lyckad hamtning fran thredds bokfors i D1-tabellen cachereg med exakt fraga och vad den innehaller
// (omrade/timmar/medlemmar for ensemblen, punkt for tid-hojd). Sidan laser registret (/register) och kan
// da stalla exakt samma fraga -> svaret kommer ur cachen. Raden "gar ut" nar cachetiden ar slut.
// Cachen ligger per Cloudflare-datacenter och kan tommas tidigare - da blir det bara en vanlig hamtning.
const OMR_RE = /^(\w+)\[(\d+):(\d+):(\d+)\]\[0\]\[(\d+):(\d+)\]\[(\d+):(\d+):(\d+)\]\[(\d+):(\d+):(\d+)\]$/;
async function bokfor(db, fil, sok, byte, tid) {
  if (!db || !sok) return;
  const m0 = fil.match(/_(\d{8}T\d{2}Z)\.ncml/); if (!m0) return;
  const dtg = m0[1], fraga = decodeURIComponent(sok.slice(1)), forsta = fraga.split(",")[0];
  let rad = null;
  const m = /meps_lagged/.test(fil) ? forsta.match(OMR_RE) : null;
  if (m) rad = ["omr", m[1], +m[2], +m[4], +m[3], +m[5], +m[6], +m[7], +m[9], +m[10], +m[12], +m[8]];
  else if (/meps_det/.test(fil)) { const p = fraga.match(/\[(\d+)\]\[(\d+)\](?:,|$)/); if (p) rad = ["punkt", null, null, null, null, null, null, +p[1], +p[1], +p[2], +p[2], null]; }
  if (!rad) return;
  try {
    await db.prepare("INSERT OR REPLACE INTO cachereg (typ, var, t0, t1, st, m0, m1, y0, y1, x0, x1, s, dtg, fil, fraga, byte, skapad, utgar) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(...rad, dtg, fil, sok, byte, new Date().toISOString(), Date.now() + tid * 1000).run();
    if (Math.random() < 0.05) await db.prepare("DELETE FROM cachereg WHERE utgar < ?").bind(Date.now()).run();
  } catch (e) {}
}

// ---- 10/12 (Jakob "Kör"): PARVIS HÄMTNING AV TID-HÖJD ----
// Sidan kan hämta två punkter i ett anrop: alla fält slutar med "[y0:sy:y1][x0:sx:x1]" (rutan vars hörn är de två
// punkterna) och adressen har "&mtpar=jiji" (punkternas läge i rutan). Thredds kostnad sitter i uppackningen av
// fältet, inte i antalet punkter, så två punkter tar ungefär samma tid som en. Ingången tar bort mtpar (paret cachas
// som vanligt) och fyller sedan cachen med en vanlig enpunktsfråga per punkt (parFyll): Kalla får frågan med
// X-Mt-Par = paradressen, läser paret UR CACHEN (X-Mt-BaraCache - aldrig thredds) och delar upp svaret (delaPar,
// samma som forhamta.dela_par). Kollegor som klickar en av punkterna får då cacheträff och punkten grön ring.
// Går något fel (paret inte i cachen än, CPU-gräns) blir det bara ingen fyllning - sidan har redan sitt svar.
function delaPar(txt, j, i, ny, nx) {
  if (ny === 1 && nx === 1) return txt;
  const ut = []; let akt = null, start = false;
  for (const rad of txt.split("\n")) {
    if (!start) { if (rad.startsWith("----------")) { start = true; ut.push(rad); continue; }
      ut.push(rad.replace(/\[y = \d+\]/g, "[y = 1]").replace(/\[x = \d+\]/g, "[x = 1]")); continue; }
    let r = rad.replace(/\r$/, ""); const m = /^([\w.]+)((?:\[\d+\])+)$/.exec(r.trim());
    if (m) { const namn = m[1], dims = m[2].match(/\d+/g);
      if (namn.endsWith(".y") && dims.length === 1 && +dims[0] === ny) { akt = "y"; r = namn + "[1]"; }
      else if (namn.endsWith(".x") && dims.length === 1 && +dims[0] === nx) { akt = "x"; r = namn + "[1]"; }
      else if (dims.length >= 2 && +dims[dims.length - 2] === ny && +dims[dims.length - 1] === nx) { akt = "falt"; dims[dims.length - 2] = "1"; dims[dims.length - 1] = "1"; r = namn + dims.map(d => "[" + d + "]").join(""); }
      else akt = null;
      ut.push(r); continue; }
    if (!r.trim() || akt === null) { ut.push(r); continue; }
    if (akt === "y" || akt === "x") { const v = r.split(",").map(x => x.trim()); ut.push(v[akt === "y" ? j : i]); continue; }
    const p = r.indexOf(","), pre = r.slice(0, p), v = r.slice(p + 1).split(",").map(x => x.trim()), idx = pre.match(/\[(\d+)\]/g).map(x => x.slice(1, -1));
    if (+idx[idx.length - 1] !== j) continue;
    idx[idx.length - 1] = "0"; ut.push(idx.map(d => "[" + d + "]").join("") + ", " + v[i]);
  }
  return ut.join("\n");
}
const encB = x => x.replace(/\[/g, "%5B").replace(/\]/g, "%5D");
async function parFyll(ctx, vidare, par, klar) {
  try {
    await klar; await new Promise(r => setTimeout(r, 1500));   // låt cachen skriva klart paret
    const u = new URL(vidare), q = decodeURIComponent(u.search.slice(1).replace(/&mtfornya=\d+$/, ""));
    const m = q.split(",")[0].match(/\[(\d+)(?::(\d+):(\d+))?\]\[(\d+)(?::(\d+):(\d+))?\]$/); if (!m) return;
    const ys = m[2] ? [+m[1], +m[3]] : [+m[1]], xs = m[5] ? [+m[4], +m[6]] : [+m[4]], ny = ys.length, nx = xs.length;
    if (ny * nx < 2 || !q.split(",").every(d => d.endsWith(m[0]))) return;
    for (const [j, i] of par) { if (j >= ny || i >= nx) continue;
      const enkel = u.origin + u.pathname + "?" + encB(q.split(m[0]).join("[" + ys[j] + "][" + xs[i] + "]"));
      const r = await ctx.exports.Kalla.fetch(new Request(enkel, { headers: { "X-Mt-Par": vidare, "X-Mt-Pos": [j, i, ny, nx].join(",") } }));
      await r.arrayBuffer(); }
  } catch (e) { console.log("parFyll", e); }
}

// ---- Delen med cache: hämtar från källan ----
// Körs BARA när cachen saknar svaret -> varje körning här är en verklig hämtning från met.no/aviationweather.
export class Kalla extends WorkerEntrypoint {
  async fetch(req) {
    const url = new URL(req.url), start = Date.now();
    // 10/12: parvis hämtning - se parFyll. BaraCache: körs Kalla alls finns paret inte i cachen -> inget thredds-anrop.
    if (req.headers.get("X-Mt-BaraCache") === "1") return new Response("finns inte i cachen", { status: 503, headers: { "Cache-Control": "no-store" } });
    const parUrl = req.headers.get("X-Mt-Par");
    if (parUrl && /^\/mepslatest\/meps_det/.test(url.pathname)) {
      const r = await this.ctx.exports.Kalla.fetch(new Request(parUrl, { headers: { "X-Mt-BaraCache": "1" } }));
      if (r.status !== 200) { await r.arrayBuffer().catch(() => {}); return new Response("paret finns inte i cachen", { status: 503, headers: { "Cache-Control": "no-store" } }); }
      const [j, i, ny, nx] = (req.headers.get("X-Mt-Pos") || "").split(",").map(Number), txt = delaPar(await r.text(), j, i, ny, nx);
      const fil = url.pathname.replace(/^\/mepslatest\//, ""), tid = cachetid(fil, url.search);
      this.ctx.waitUntil(bokfor(this.env.DB, fil, url.search, txt.length, tid));
      return new Response(txt, { status: 200, headers: { "Content-Type": r.headers.get("Content-Type") || "text/plain; charset=utf-8", "Cache-Control": "public, max-age=" + tid } });
    }
    // NYTT 21/11 kvall: "osynligt" val i sidan - hamtningen bokfors inte i cachereg och syns inte i statistiken
    const dold = req.headers.get("X-Mt-Dold") === "1";
    let kalla, tid;
    // 1/12: banelementen (polara satelliter) hamtas av GitHub (tle.yml) till R2 pol/tle.json - CelesTrak svarade inte mellanservern
    if (url.pathname === "/metar" || url.pathname === "/taf") {
      kalla = AWC + url.pathname.slice(1) + url.search; tid = url.pathname === "/taf" ? CACHE_TAF : CACHE_METAR;
    } else if (url.pathname === "/imgw") {
      kalla = IMGW + url.searchParams.get("params"); tid = CACHE_IMGW;
    } else if (url.pathname === "/varningar") {
      const t = url.searchParams.get("test");
      kalla = SMHI_VARN + (t ? "test/test_" + t + ".json" : "api/version/1/warning.json"); tid = CACHE_VARN;
    } else if (url.pathname === "/omraden") {
      const k = url.searchParams.get("k");
      kalla = k === "SMHI" ? SMHI_VARN + "api/version/1/metadata/area.json" : LFV_WFS + k; tid = CACHE_OMR;
    } else {
      const fil = url.pathname.replace(/^\/mepslatest\//, ""), sok = url.search.replace(/[?&]mtfornya=\d{1,13}$/, "");   // 1/12
      kalla = THREDDS + fil + sok; tid = cachetid(fil, sok);
    }
    let svar = await fetch(kalla, { headers: UA });
    // NYTT 19/11: vid fel sparas borjan av felsvaret + vem som svarade (Server/Via) i statistiken,
    // sa vi ser om 500-felen kommer fran thredds sjalv eller nagot mellanled. Felsvar ar sma.
    let feltext = "";
    if (svar.status !== 200) {
      const txt = await svar.text().catch(() => "");
      const vem = ["Server", "Via"].map(k => svar.headers.get(k) ? k + "=" + svar.headers.get(k) : "").filter(Boolean).join(" ");
      feltext = (" || " + (vem ? vem + " | " : "") + txt.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()).slice(0, 250);
      svar = new Response(txt, { status: svar.status, headers: svar.headers });
    }
    if (url.pathname === "/omraden" && svar.status === 200) {
      try { const js = await svar.json(); svar = new Response(JSON.stringify(omrKompakt(url.searchParams.get("k"), js)), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }); }
      catch (e) { feltext = " || kunde inte tolka källan"; svar = new Response("Kunde inte tolka källan", { status: 502, headers: { "Content-Type": "text/plain" } }); }
    }
    const h = new Headers();
    for (const k of ["Content-Type", "Content-Length"]) { const v = svar.headers.get(k); if (v) h.set(k, v); }
    // Bara lyckade svar cachas; fel (404, 429, 500 …) ska frågas på nytt nästa gång
    h.set("Cache-Control", svar.status === 200 ? "public, max-age=" + tid : "no-store");
    // Räkna byten medan svaret strömmar igenom, logga när det är klart
    let byte = 0, klar; const fardig = new Promise(r => (klar = r));
    const raknare = new TransformStream({
      transform(bit, k) { byte += bit.byteLength; k.enqueue(bit); },
      flush() { klar(); },
    });
    this.ctx.waitUntil(fardig.then(async () => {
      await loggaHamtning(this.env.DB, typAv(url), dold ? "(osynlig hämtning)" + feltext : vadAv(url) + feltext, svar.status, byte, Date.now() - start);
      if (!dold && svar.status === 200 && url.pathname.startsWith("/mepslatest/") && url.search !== "?time") await bokfor(this.env.DB, url.pathname.replace(/^\/mepslatest\//, ""), url.search.replace(/[?&]mtfornya=\d{1,13}$/, ""), byte, tid);
    }));
    if (!svar.body) klar();
    return new Response(svar.body ? svar.body.pipeThrough(raknare) : null, { status: svar.status, headers: h });
  }
}

// ---- Ingången (ingen cache): kontroller + CORS ----
// ---- SMHI-radarn samlas (NYTT 21/11 natt) ----
// SMHI lagger bara ut SENASTE kompositbilden oppet som png (aldre bara som h5). Var 5:e minut (cron i
// wrangler.toml) hamtar mellanservern den senaste och sparar den i D1-tabellen radar_smhi (t = bildens tid,
// ms; png = bilden). Bilder aldre an 6 h tas bort. Sidan laser /radar/smhi/lista och /radar/smhi/<t>.png
// och far darmed en hel loop direkt. Bara SMHI:s oppna data - inget om vem som tittar.
const SMHI_RADAR = "https://opendata-download-radar.smhi.se/api/version/latest/area/sweden/product/comp";
const SMHI_SPARA_H = 6;          // D1 (gammalt, tas bort efterhand)
const SMHI_R2_H = 48;            // NYTT 23/11: i R2 sparas 48 h (radar/smhi/<t>.png)
// ---------------- OBSERVATIONER (NYTT 30/11) ----------------
// SMHI metobs, "senaste timmen, alla stationer", en parameter per anrop. Parametrar (SMHI:s nummer):
// 1 T, 39 Td, 3 vindriktning, 4 vind (10 min, m/s), 21 by (max, m/s), 12 sikt (m), 13 rådande väder (kod), 16 total molnmängd (%),
// 36 lägsta molnbas (m), 37 lägsta molnbas min 15 min (m), 28/29 30/31 32/33 molnlager 1-3 bas (m) / mängd (oktas, 9 = skymd),
// 9 tryck havsnivå (hPa), 7 nederbörd 1 h (mm), 14 nederbörd 15 min (mm, 4 värden).
const SMHI_OBS = "https://opendata-download-metobs.smhi.se/api/version/1.0";
const OBS_PARAM = [1, 39, 3, 4, 21, 12, 13, 16, 36, 37, 28, 29, 30, 31, 32, 33, 9, 7, 14];
const OBS_SERIE = [1, 39, 3, 4, 21, 12, 36, 16, 7, 9, 13];
const OBS_METAR_BBOX = "54,4,71.5,32";   // Norden + Baltikum + norra Tyskland/Polen (lat0,lon0,lat1,lon1)
const obsNyckel = d => "obs/" + d.getUTCFullYear() + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCHours()).padStart(2, "0") + ".json.gz";
// METAR (AWC json) -> kompakt: id, namn, lat, lon, tid, raw, T, Td, vind (grader, kt, by kt), sikt (m ur raw), väder, moln [[täckning, bas ft]]
function obsMetar(m) {
  const raw = m.rawOb || "", sm = raw.match(/\s(\d{4})(?:NDV)?\s/), cav = /\sCAVOK\b/.test(raw);
  return { id: m.icaoId, n: m.name || "", lat: m.lat, lon: m.lon, h: isFinite(m.elev) ? m.elev : undefined, t: (m.obsTime || 0) * 1000, raw, T: m.temp, Td: m.dewp,   // 1/12: h = flygplatsens höjd (m); 4/12: T/Td hade hamnat i kommentaren
    dd: m.wdir === "VRB" ? null : m.wdir, ff: m.wspd, fx: m.wgst || null, vis: cav ? 9999 : sm ? +sm[1] : null, wx: m.wxString || "",
    cl: cav ? [] : (m.clouds || []).map(c => [c.cover, c.base]) , vv: /\sVV(\d{3})/.test(raw) ? +raw.match(/\sVV(\d{3})/)[1] * 100 : null };
}
// 4/12 (Jakob "Kör"): synop även från Finland (FMI öppna WFS) och Danmark (DMI metObs, ingen nyckel sedan 2/12 2025), samma timme
// som SMHI. Läggs i samma lista "st" med SMHI:s parameternummer (v) och k = källa, id med prefix (fi/dk) så de inte krockar.
// Molnmängd som % (som SMHI 16), väderkod som wawa + 100 (som SMHI:s automatstationer). Fel hos FMI/DMI stoppar inte SMHI.
const FMI_WFS = "https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::observations::weather::multipointcoverage&bbox=19,59,32,71";
const FMI_PAR = ["t2m", "td", "ws_10min", "wd_10min", "wg_10min", "vis", "n_man", "p_sea", "r_1h", "wawa", "clhb"];
const FMI_TILL = [1, 39, 4, 3, 21, 12, 16, 9, 7, 13, 36];
async function obsFmi(H) {
  const ut = []; const iso = new Date(H).toISOString().replace(".000", "");
  try { const r = await fetch(FMI_WFS + "&starttime=" + iso + "&endtime=" + iso + "&parameters=" + FMI_PAR.join(","), { headers: UA }); if (!r.ok) return ut;
    const s = await r.text(), namn = {}, pos = {};
    for (const m of s.matchAll(/fmisid">(\d+)<\/gml:identifier>\s*<gml:name[^>]*>([^<]+)<\/gml:name>/g)) namn["n" + m[1]] = m[2];
    for (const m of s.matchAll(/<gml:Point gml:id="point-(\d+)"[^>]*>\s*(?:<gml:name>[^<]*<\/gml:name>\s*)?<gml:pos>([-\d.]+) ([-\d.]+)/g)) pos[(+m[2]).toFixed(4) + " " + (+m[3]).toFixed(4)] = m[1];
    const P = /<gmlcov:positions>([\s\S]*?)<\/gmlcov:positions>/.exec(s), V = /<gml:doubleOrNilReasonTupleList>([\s\S]*?)<\/gml:doubleOrNilReasonTupleList>/.exec(s);
    if (!P || !V) return ut;
    const pl = P[1].trim().split(/\n/), vl = V[1].trim().split(/\n/);
    for (let i = 0; i < pl.length && i < vl.length; i++) { const p = pl[i].trim().split(/\s+/), v = vl[i].trim().split(/\s+/).map(Number), id = pos[(+p[0]).toFixed(4) + " " + (+p[1]).toFixed(4)];
      const o = { id: "fi" + (id || i), n: namn["n" + id] || "FMI", lat: +p[0], lon: +p[1], k: "FMI", v: {} };
      FMI_TILL.forEach((k, j) => { const x = v[j]; if (!isFinite(x)) return; o.v[k] = k === 16 ? (x > 8 ? 112.5 : x * 12.5) : k === 13 ? x + 100 : k === 7 && x < 0 ? 0 : x; });
      if (Object.keys(o.v).length) ut.push(o); } } catch (e) {}
  return ut;
}
const DMI_API = "https://opendataapi.dmi.dk/v2/metObs/collections/";
const DMI_TILL = { temp_dry: 1, temp_dew: 39, wind_dir: 3, wind_speed: 4, wind_gust_always_past1h: 21, visibility: 12, weather: 13, cloud_cover: 16, cloud_height: 36, pressure_at_sea: 9, precip_past1h: 7 };
async function obsDmi(H, env) {
  const ut = [];
  try {
    // stationsnamn/höjd: R2 (obs/dmi_stationer.json), förnyas var 7:e dag
    let nam = null; const ko = env && env.R2 ? await env.R2.get("obs/dmi_stationer.json") : null;
    if (ko && Date.now() - ko.uploaded.getTime() < 7 * 864e5) nam = await ko.json();
    if (!nam) { const r = await fetch(DMI_API + "station/items?status=Active&bbox=-8,53,16,63&limit=5000", { headers: UA }); nam = {};
      if (r.ok) for (const f of (await r.json()).features || []) { const q = f.properties; if (!q.validTo || Date.parse(q.validTo) > Date.now()) nam[q.stationId] = [q.name, q.stationHeight]; }
      if (env && env.R2 && Object.keys(nam).length) await env.R2.put("obs/dmi_stationer.json", JSON.stringify(nam)); }
    const r = await fetch(DMI_API + "observation/items?datetime=" + new Date(H).toISOString().replace(".000", "") + "&bbox=-8,53,16,63&limit=20000", { headers: UA }); if (!r.ok) return ut;
    const st = {};
    for (const f of (await r.json()).features || []) { const q = f.properties, k = DMI_TILL[q.parameterId]; if (!k || q.value === null || !isFinite(q.value)) continue;
      const o = st[q.stationId] || (st[q.stationId] = { id: "dk" + q.stationId, n: (nam[q.stationId] || [])[0] || "DMI " + q.stationId, h: (nam[q.stationId] || [])[1], lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], k: "DMI", v: {} });
      o.v[k] = +q.value; }
    for (const o of Object.values(st)) if (o.v[1] !== undefined || o.v[4] !== undefined || o.v[12] !== undefined) ut.push(o);
  } catch (e) {}
  return ut;
}
// 4/12 (Jakob "Kör 1 och 2 och 3"): Estland (Keskkonnaagentuur, en XML med ca 150 stationer, 10 min efter hel timme) och Polen
// (IMGW, ett JSON-anrop, ca 60 synopstationer; bara T, fukt, vind, tryck, nederbörd - koordinater ur R2 obs/synop_stationer.json).
// Daggpunkt ur T och relativ fukt (Magnus) där den saknas.
const EE_XML = "https://www.ilmateenistus.ee/ilma_andmed/xml/observations.php", IMGW_SYNOP = "https://danepubliczne.imgw.pl/api/data/synop";
const tdUr = (T, RH) => { if (!isFinite(T) || !isFinite(RH) || RH <= 0) return undefined; const a = Math.log(RH / 100) + 17.62 * T / (243.12 + T); return Math.round(243.12 * a / (17.62 - a) * 10) / 10; };
const EE_WX = [[/thunder/i, "TS"], [/glaze|freezing rain/i, "FZRA"], [/hail/i, "GR"], [/heavy snow/i, "+SN"], [/light snow shower/i, "-SHSN"], [/snow shower/i, "SHSN"], [/light snow/i, "-SN"], [/snowfall|snow/i, "SN"],
  [/sleet/i, "RASN"], [/heavy shower|heavy rain/i, "+RA"], [/light shower/i, "-SHRA"], [/shower/i, "SHRA"], [/light rain/i, "-RA"], [/rain/i, "RA"], [/drizzle/i, "DZ"], [/fog/i, "FG"], [/mist/i, "BR"], [/haze/i, "HZ"], [/blowing snow|drifting/i, "BLSN"]];
async function obsEe() {
  const ut = [];
  try { const r = await fetch(EE_XML, { headers: UA }); if (!r.ok) return ut; const s = await r.text();
    for (const m of s.matchAll(/<station>([\s\S]*?)<\/station>/g)) { const b = m[1], f = n => { const x = new RegExp("<" + n + ">([^<]*)</" + n + ">").exec(b); return x ? x[1].trim() : ""; }, nr = n => { const x = f(n); return x === "" ? undefined : +x; };
      const lat = nr("latitude"), lon = nr("longitude"); if (!isFinite(lat) || !isFinite(lon)) continue;
      const v = {}, T = nr("airtemperature"), RH = nr("relativehumidity"), vis = nr("visibility");
      if (isFinite(T)) v[1] = T; const td = tdUr(T, RH); if (td !== undefined) v[39] = td;
      for (const [n, k] of [["winddirection", 3], ["windspeed", 4], ["windspeedmax", 21], ["airpressure", 9], ["precipitations", 7]]) { const x = nr(n); if (isFinite(x)) v[k] = x; }
      if (isFinite(vis)) v[12] = vis * 1000;
      if (!Object.keys(v).length) continue;
      const fen = f("phenomenon"), w = (EE_WX.find(q => q[0].test(fen)) || [])[1];
      ut.push({ id: "ee" + f("name").replace(/[^A-Za-z0-9]/g, "").slice(0, 20), n: f("name"), lat, lon, k: "EE", wmo: f("wmocode") || undefined, v, w }); } } catch (e) {}
  return ut;
}
async function obsImgw(env) {
  const ut = [];
  try { const [r, ko] = await Promise.all([fetch(IMGW_SYNOP, { headers: UA }), env && env.R2 ? env.R2.get("obs/synop_stationer.json") : null]); if (!r.ok || !ko) return ut;
    const tab = await ko.json();
    for (const x of await r.json()) { const p = tab[x.id_stacji]; if (!p) continue; const n = k => x[k] === null || x[k] === "" || x[k] === undefined ? undefined : +x[k];
      const v = {}, T = n("temperatura"); if (isFinite(T)) v[1] = T; const td = tdUr(T, n("wilgotnosc_wzgledna")); if (td !== undefined) v[39] = td;
      for (const [q, k] of [["kierunek_wiatru", 3], ["predkosc_wiatru", 4], ["cisnienie", 9], ["suma_opadu", 7]]) { const y = n(q); if (isFinite(y)) v[k] = y; }
      ut.push({ id: "pl" + x.id_stacji, n: x.stacja, lat: p[1], lon: p[2], h: p[3], k: "IMGW", wmo: x.id_stacji, v }); } } catch (e) {}
  return ut;
}
// Stationer från GitHub-jobbet (DWD: Tyskland, Polen, Baltikum; LHMT: Litauen) läggs till när sidan frågar - R2 obs/ext/<timme>.json.
// Dubbletter bort: samma WMO-nummer eller inom ca 3 km från en station som redan finns. IMGW-stationer som DWD också har tas bort
// (DWD har sikt och moln). Tyst om filen saknas.
async function obsExt(env, d) {
  if (!env || !env.R2 || !d || !d.t) return d;
  try { const t = new Date(Math.floor(d.t / 3600e3) * 3600e3), nyck = t.getUTCFullYear() + String(t.getUTCMonth() + 1).padStart(2, "0") + String(t.getUTCDate()).padStart(2, "0") + String(t.getUTCHours()).padStart(2, "0");
    const o = await env.R2.get("obs/ext/" + nyck + ".json"); if (!o) return d; const e = await o.json();
    const bas = (d.st || []).filter(s => s.k !== "IMGW"), wmo = new Set(bas.map(s => s.wmo).filter(Boolean)), nara = (a, L) => L.some(b => Math.abs(a.lat - b.lat) < 0.03 && Math.abs(a.lon - b.lon) < 0.05);
    const ny = []; for (const s of e.st || []) { const w = s.k === "DWD" ? s.id.slice(2) : null; if ((w && wmo.has(w)) || nara(s, bas) || nara(s, ny)) continue; if (w) s.wmo = w; ny.push(s); }
    const dwdW = new Set(ny.map(s => s.wmo).filter(Boolean)), imgw = (d.st || []).filter(s => s.k === "IMGW" && !dwdW.has(s.wmo));
    return { ...d, st: bas.concat(imgw, ny), ext: ny.length, kalla: d.kalla + ", DWD Open Data, LHMT" };
  } catch (e) { return d; }
}
async function obsHamta(env) {
  const st = {}, t0 = Date.now(); let tid = 0;
  await Promise.all(OBS_PARAM.map(async p => {
    try { const r = await fetch(SMHI_OBS + "/parameter/" + p + "/station-set/all/period/latest-hour/data.json", { headers: UA }); if (!r.ok) return;
      const j = await r.json();
      for (const s of j.station || []) { const v = (s.value || []).filter(x => x.value !== null && x.value !== ""); if (!v.length) continue;
        const o = st[s.key] || (st[s.key] = { id: s.key, n: s.name, lat: s.latitude, lon: s.longitude, h: s.height, v: {} });
        if (p === 14) o.v[14] = v.map(x => [x.date, +x.value]); else { const x = v[v.length - 1]; o.v[p] = +x.value; if (x.quality !== "G") (o.q || (o.q = [])).push(p); tid = Math.max(tid, x.date); } }
    } catch (e) {}
  }));
  let metar = [];
  try { const r = await fetch(AWC + "metar?bbox=" + OBS_METAR_BBOX + "&format=json&hours=2", { headers: UA }); const j = r.ok ? await r.json() : [];
    const senast = {}; for (const m of Array.isArray(j) ? j : []) if (!senast[m.icaoId] || m.obsTime > senast[m.icaoId].obsTime) senast[m.icaoId] = m;
    metar = Object.values(senast).map(obsMetar); } catch (e) {}
  // 4/12: FMI och DMI för samma timme som SMHI (eller senaste hela timmen om SMHI inte svarat)
  const H = tid ? Math.floor(tid / 3600e3) * 3600e3 : Math.floor((Date.now() - 20 * 60e3) / 3600e3) * 3600e3;
  const [fi, dk, ee, pl] = await Promise.all([obsFmi(H), obsDmi(H, env), obsEe(), obsImgw(env)]);
  return { t: tid, hamtad: Date.now(), ms: Date.now() - t0, kalla: "SMHI öppna data (CC BY 4.0), FMI öppna data (CC BY 4.0), DMI frie data, Keskkonnaagentuur, IMGW-PIB, METAR via aviationweather.gov", st: Object.values(st).concat(fi, dk, ee, pl), metar, fi: fi.length, dk: dk.length, ee: ee.length, pl: pl.length };
}
// cron var 5:e minut: mellan :40 och :59 sparas senaste timmen till R2 (om den inte redan finns och SMHI har den) - FOR ALLTID
async function obsSamla(env) {
  if (!env.R2) return "ingen R2"; const nu = new Date(); if (nu.getUTCMinutes() < 40) return "vantar till :40";
  const d = new Date(Date.UTC(nu.getUTCFullYear(), nu.getUTCMonth(), nu.getUTCDate(), nu.getUTCHours())), nyck = obsNyckel(d);
  if (await env.R2.head(nyck)) return "fanns " + nyck;
  const o = await obsHamta(env); if (o.t < d.getTime()) return "SMHI har inte " + d.toISOString() + " an (senast " + new Date(o.t).toISOString() + ")";
  const gz = await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  await env.R2.put(nyck, gz, { httpMetadata: { contentType: "application/json", contentEncoding: "gzip" } });
  return "sparad " + nyck + " " + gz.byteLength + " B, " + o.st.length + " st + " + o.metar.length + " METAR";
}

async function smhiSamla(env) {
  if (!env.DB) return "ingen DB";
  const j = await (await fetch(SMHI_RADAR + ".json", { headers: UA })).json();
  const f = (j.lastFiles || []).find(x => (x.formats || []).some(y => y.key === "png"));
  if (!f) return "ingen png i lastFiles";
  const m = String(f.valid || "").match(/(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/); if (!m) return "ingen tid";
  const t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  // 23/11: R2 om den finns (48 h), annars D1 som forut. Gamla D1-rader tas bort efter 6 h.
  const finns = env.R2 ? await env.R2.head("radar/smhi/" + t + ".png") : await env.DB.prepare("SELECT 1 FROM radar_smhi WHERE t = ?").bind(t).first();
  let ut = "fanns redan " + f.valid;
  if (!finns) {
    const r = await fetch(SMHI_RADAR + "/latest.png?t=" + t, { headers: UA });
    ut = "png " + r.status;
    if (r.ok) { const b = await r.arrayBuffer();
      if (b.byteLength > 1000) {
        if (env.R2) await env.R2.put("radar/smhi/" + t + ".png", b, { httpMetadata: { contentType: "image/png" } });
        else await env.DB.prepare("INSERT OR IGNORE INTO radar_smhi (t, png, byte, hamtad) VALUES (?, ?, ?, ?)").bind(t, b, b.byteLength, new Date().toISOString()).run();
        ut = "sparad " + f.valid + " " + b.byteLength + " B" + (env.R2 ? " (R2)" : ""); } }
  }
  await env.DB.prepare("DELETE FROM radar_smhi WHERE t < ?").bind(Date.now() - SMHI_SPARA_H * 3600e3).run();
  if (env.R2 && Math.random() < 0.1) {   // stada R2 ibland: bilder aldre an 48 h
    const grans = Date.now() - SMHI_R2_H * 3600e3, l = await env.R2.list({ prefix: "radar/smhi/", limit: 1000 });
    const bort = l.objects.map(o => o.key).filter(k => +k.slice(11, 24) < grans); if (bort.length) await env.R2.delete(bort.slice(0, 500));
  }
  return ut;
}

// NYTT 22/11: STARTA FORHAMTNINGEN DIREKT NAR EN NY MEPS-KORNING FINNS.
// GitHubs schema ("var 10:e minut") startar i praktiken bara ca en gang i timmen. Var 5:e minut (cron) kollar vi
// om det-filen (>= 67 tider) eller ensemblefilen (>= 62 tider) for senaste 3-timmarskorningen ar klar pa met.no.
// Ar nagon av dem ny (inte redan startad, tabellen gh_start) -> workflow_dispatch av forhamta.yml.
// Nyckeln GH_NYCKEL (fine-grained, bara Actions read/write i detta repo) ligger som Secret i Cloudflare - aldrig i koden.
// /gh/status visar de senaste starterna (bara korningstider, inget hemligt).
const GH_REPO = "metvyer/modelltittaren", GH_FLODE = "forhamta.yml";
const MEPS_KOLL = [["det", d => "meps_det_2_5km_" + d + ".ncml", 67], ["ens", d => "meps_lagged_6_h_subset_2_5km_" + d + ".ncml", 62]];
const dtgAv = t => { const d = new Date(t); return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0") + "T" + String(d.getUTCHours()).padStart(2, "0") + "Z"; };
async function antalTider(fil) {
  try { const r = await fetch(THREDDS + fil + ".ascii?time", { headers: UA, cf: { cacheTtl: 0 } }); if (!r.ok) return 0;
    const m = (await r.text()).match(/(?:^|\n)time\[(\d+)\]/); return m ? +m[1] : 0; } catch (e) { return 0; }
}
async function ghForhamta(env, tvinga) {
  if (!env.GH_NYCKEL) return "ingen GH_NYCKEL";
  if (!env.DB) return "ingen DB";
  const DB = env.DB;
  await DB.prepare("CREATE TABLE IF NOT EXISTS gh_start (nyckel TEXT PRIMARY KEY, tid TEXT, status INTEGER, svar TEXT)").run();
  const nu = Date.now(), t3 = Math.floor(nu / 3600e3 / 3) * 3 * 3600e3, nya = [];
  for (const [typ, fil, krav] of MEPS_KOLL) {
    for (const t of [t3, t3 - 3 * 3600e3]) {           // senaste och forra 3-timmarskorningen
      const nyckel = typ + ":" + dtgAv(t);
      if (await DB.prepare("SELECT 1 FROM gh_start WHERE nyckel = ? AND status = 204").bind(nyckel).first()) break;   // redan startad
      if (await antalTider(fil(dtgAv(t))) >= krav) { nya.push(nyckel); break; }
    }
  }
  if (!nya.length && !tvinga) return "inget nytt";
  const senast = await DB.prepare("SELECT tid FROM gh_start WHERE status = 204 ORDER BY tid DESC LIMIT 1").first();
  if (!tvinga && senast && nu - Date.parse(senast.tid) < 4 * 60e3) return "startade nyss, väntar";
  const start = Date.now();
  const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/actions/workflows/" + GH_FLODE + "/dispatches", { method: "POST",
    headers: { "Authorization": "Bearer " + env.GH_NYCKEL, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...UA },
    body: JSON.stringify({ ref: "main" }) });
  const svar = r.status === 204 ? "" : (await r.text()).slice(0, 200);
  const tid = new Date().toISOString();
  for (const k of (nya.length ? nya : ["manuell:" + tid])) await DB.prepare("INSERT OR REPLACE INTO gh_start (nyckel, tid, status, svar) VALUES (?, ?, ?, ?)").bind(k, tid, r.status, svar).run();
  await DB.prepare("DELETE FROM gh_start WHERE tid < ?").bind(new Date(nu - 7 * 86400e3).toISOString()).run();
  await loggaHamtning(DB, "github", "starta förhämtning " + (nya.join(", ") || "manuellt") + (svar ? " || " + svar : ""), r.status, 0, Date.now() - start);
  return (r.status === 204 ? "startade " : "FEL " + r.status + " ") + (nya.join(", ") || "manuellt") + (svar ? " " + svar : "");
}

// NYTT 30/11: TAF-FÖRSLAG - startar GitHub-flödet taf.yml en gång per dag och del (cron var 5:e min, mer pålitligt än
// GitHubs egen schemaläggning): underlag från 03:55Z, officiell TAF (privat artefakt) från 05:50Z, utfall från 15:05Z.
// 14/12 (Jakob "Kör 2"): de dagliga förslagen för alla flygplatser är avslutade (TAF_DELAR tom). I stället LÖPANDE TAF FÖR
// ESDF: underlaget (taf.yml del=esdf) startas :25 och :55 varje timme, strax efter METAR :20/:50. Slutar helt 24/12 (TAF_SLUT).
const TAF_DELAR = [];
const TAF_SLUT = "2026-12-24";
async function tafStart(env) {
  if (!env.GH_NYCKEL || !env.DB) return "";
  const nu = new Date(), min = nu.getUTCHours() * 60 + nu.getUTCMinutes(), datum = nu.toISOString().slice(0, 10), ut = [];
  if (datum >= TAF_SLUT) return "";
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS taf_start (nyckel TEXT PRIMARY KEY, tid TEXT, status INTEGER)").run();
  { const m = nu.getUTCMinutes(), halv = m >= 25 && m < 40 ? "25" : m >= 55 || m < 10 ? "55" : "";
    if (halv) { const tt = new Date(nu.getTime() - (m < 10 ? 600e3 : 0)), nyckel = "esdf:" + tt.toISOString().slice(0, 13) + ":" + halv;
      if (!(await env.DB.prepare("SELECT 1 FROM taf_start WHERE nyckel = ? AND status = 204").bind(nyckel).first())) {
        const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/actions/workflows/taf.yml/dispatches", { method: "POST",
          headers: { "Authorization": "Bearer " + env.GH_NYCKEL, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...UA },
          body: JSON.stringify({ ref: "main", inputs: { del: "esdf" } }) });
        await env.DB.prepare("INSERT OR REPLACE INTO taf_start (nyckel, tid, status) VALUES (?, ?, ?)").bind(nyckel, nu.toISOString(), r.status).run();
        await env.DB.prepare("DELETE FROM taf_start WHERE nyckel LIKE 'esdf:%' AND tid < ?").bind(new Date(nu.getTime() - 3 * 86400e3).toISOString()).run();
        ut.push("esdf " + r.status); } } }
  for (const [del, fran, till] of TAF_DELAR) {
    if (min < fran || min > till) continue;
    const nyckel = datum + ":" + del;
    if (await env.DB.prepare("SELECT 1 FROM taf_start WHERE nyckel = ? AND status = 204").bind(nyckel).first()) continue;
    const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/actions/workflows/taf.yml/dispatches", { method: "POST",
      headers: { "Authorization": "Bearer " + env.GH_NYCKEL, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...UA },
      body: JSON.stringify({ ref: "main", inputs: { del } }) });
    await env.DB.prepare("INSERT OR REPLACE INTO taf_start (nyckel, tid, status) VALUES (?, ?, ?)").bind(nyckel, nu.toISOString(), r.status).run();
    ut.push(del + " " + r.status);
  }
  return ut.join(", ");
}

// 11/12: felrapporternas kartbilder kopieras till R2 (felrapport/<id>.jpg) så att ett GitHub-flöde med R2-nyckeln kan
// hämta dem åt Claude (D1-frågan blir för stor för bilder). Högst 20 per körning; felbild_r2 håller reda på vilka.
async function felbilderTillR2(env) {
  if (!env.DB || !env.R2) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS felbild_r2 (id INTEGER PRIMARY KEY)").run();
  const rader = (await env.DB.prepare("SELECT b.id, b.bild FROM felbilder b WHERE b.id NOT IN (SELECT id FROM felbild_r2) ORDER BY b.id LIMIT 20").all()).results || [];
  for (const r of rader) {
    const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(r.bild || ""); if (m) {
      const bin = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
      await env.R2.put("felrapport/" + r.id + (m[1] === "png" ? ".png" : ".jpg"), bin, { httpMetadata: { contentType: "image/" + m[1] } }); }
    await env.DB.prepare("INSERT OR IGNORE INTO felbild_r2 (id) VALUES (?)").bind(r.id).run();
  }
  // 16/12: skärmdumparna (felskarm) -> felrapport/<id>_skarm.jpg
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS felskarm (id INTEGER PRIMARY KEY, bild TEXT)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS felskarm_r2 (id INTEGER PRIMARY KEY)").run();
  const sk = (await env.DB.prepare("SELECT b.id, b.bild FROM felskarm b WHERE b.id NOT IN (SELECT id FROM felskarm_r2) ORDER BY b.id LIMIT 10").all()).results || [];
  for (const r of sk) {
    const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(r.bild || ""); if (m) {
      const bin = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
      await env.R2.put("felrapport/" + r.id + "_skarm" + (m[1] === "png" ? ".png" : ".jpg"), bin, { httpMetadata: { contentType: "image/" + m[1] } }); }
    await env.DB.prepare("INSERT OR IGNORE INTO felskarm_r2 (id) VALUES (?)").bind(r.id).run();
  }
  return rader.length;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(smhiSamla(env).catch(e => console.log("smhiSamla", e)));
    ctx.waitUntil(obsSamla(env).then(x => console.log("obsSamla", x)).catch(e => console.log("obsSamla", e)));   // 30/11: observationer varje timme
    ctx.waitUntil(ghForhamta(env).catch(e => console.log("ghForhamta", e)));
    ctx.waitUntil(tafStart(env).then(x => x && console.log("tafStart", x)).catch(e => console.log("tafStart", e)));   // 30/11: TAF-förslag
    ctx.waitUntil(felbilderTillR2(env).catch(e => console.log("felbilder", e)));   // 11/12: felrapporternas bilder -> R2 (Claude hämtar via GitHub)
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const ursprung = req.headers.get("Origin") || "";
    const ok = TILLATNA_SIDOR.includes(ursprung);
    const cors = { "Access-Control-Allow-Origin": ok ? ursprung : TILLATNA_SIDOR[0], "Vary": "Origin",
                   "Access-Control-Expose-Headers": "Cf-Cache-Status" };

    if (req.method === "OPTIONS")
      return new Response(null, { headers: { ...cors, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type, X-Mt-Nyckel", "Access-Control-Max-Age": "86400" } });

    // Testsida: öppna adressen i webbläsaren för att se att mellanservern nås
    if (url.pathname === "/" || url.pathname === "")
      return new Response("Modelltittaren mellanserver OK (med cache)", { headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });

    // NYTT 21/11: DELAD VY (se overst). Namn = id: eget (a-z, 0-9, bindestreck, 3-20 tecken) eller slump.
    //  GET  /dela?id=X[&sess=S&namn=N][&nyckel=K] -> {vy, andrad, vem, lista, tittare, agare}
    //        sess = tittaren sager "jag ar har" (skickas var 30:e s), nyckel = agaren sander (halls levande i listan)
    //  GET  /dela/aktiva                 -> delningar med "Visa i listan" vars agare sander just nu
    //  GET  /dela/ledigt?namn=X          -> {ledigt}
    //  POST /dela  {vy, namn?, lista?, vem?}             -> ny delning {id, nyckel}  (409 om namnet ar upptaget)
    //  POST /dela?id=X&nyckel=K {vy?, lista?, vem?}      -> andra;  &tabort=1 -> ta bort delningen
    //  Delningar raderas aldrig automatiskt (bara med tabort). Tittare som inte horts av pa 2 min visas inte.
    //  NYTT 21/11 - ANTECKNING (vy.not, kopieras till kolumnen anteckning for listan) och TA OVER STYRET:
    //  POST /dela/styr?id=X&sess=S {namn}  -> tittaren ber att fa styra: {nyckel} direkt om agaren kryssat "vem som helst",
    //                                         annars {vantar} (agaren ser fragan i GET med sin nyckel)
    //  POST /dela?id=X&nyckel=K {ge: "fraga" | "neka" | "tillbaka", oppen}  -> agaren lamnar over / nekar / tar tillbaka
    //  POST /dela?id=X&styrnyckel=N {vy}  -> den som styr sander;  &lamna=1 -> lamnar tillbaka
    //  Den som styr maste hora av sig (sess) minst varje minut, annars gar styret tillbaka till agaren.
    if (url.pathname.startsWith("/dela")) {
      const json = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
      if (!env.DB) return json({ fel: "ingen databas" }, 500);
      const nu = Date.now(), DB = env.DB, NAMN = /^[a-z0-9][a-z0-9-]{2,19}$/;
      const id = (url.searchParams.get("id") || "").toLowerCase(), nyckel = url.searchParams.get("nyckel") || "";
      const ren = (t, n) => String(t || "").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, n);
      const tittare = async i => (await DB.prepare("SELECT namn FROM tittare WHERE id = ? AND sedd > ? ORDER BY sedd DESC LIMIT 50").bind(i, nu - 120000).all()).results.map(r => r.namn || "");
      // NYTT 23/11 kvall: REALTID via Durable Object (DelaRum, ett rum per delning). GET /dela/ws?id=X[&nyckel=K|&styrnyckel=N]&namn=
      // med Upgrade: websocket. Agaren (ratt nyckel) eller den som styr (ratt styrnyckel) blir "sandare" och far skicka
      // {typ:"vy"} och {typ:"mus"}; alla andra bara tar emot. D1 ar fortfarande sanningen (polling = reserv).
      // NYTT 24/11: BILDSPEL - agarens forberedda vyer sparas med sandningen (foljer med agarlanken till andra datorer).
      // GET/POST /dela/bilder?id=X&nyckel=K, kropp = JSON-lista (hogst 300 kB). Bara ratt agarnyckel.
      if (url.pathname === "/dela/bilder") {
        if (!NAMN.test(id) || !nyckel) return json({ fel: "saknas" }, 400);
        const r = await DB.prepare("SELECT nyckel FROM delning WHERE id = ?").bind(id).first();
        if (!r || r.nyckel !== nyckel) return json({ fel: "fel nyckel" }, 403);
        await DB.prepare("CREATE TABLE IF NOT EXISTS dela_bilder (id TEXT PRIMARY KEY, data TEXT, andrad INTEGER)").run();
        if (req.method === "POST") {
          const t = await req.text(); if (t.length > 300000) return json({ fel: "för stort" }, 413);
          let l; try { l = JSON.parse(t); } catch (e) { return json({ fel: "trasig" }, 400); }
          if (!Array.isArray(l) || l.length > 60) return json({ fel: "högst 60 bilder" }, 400);
          await DB.prepare("INSERT INTO dela_bilder (id, data, andrad) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, andrad = excluded.andrad").bind(id, t, nu).run();
          return json({ ok: true, andrad: nu });
        }
        const b = await DB.prepare("SELECT data, andrad FROM dela_bilder WHERE id = ?").bind(id).first();
        return json({ bilder: b ? JSON.parse(b.data) : [], andrad: b ? b.andrad : 0 });
      }
      if (url.pathname === "/dela/ws") {
        if ((req.headers.get("Upgrade") || "").toLowerCase() !== "websocket") return json({ fel: "bara websocket" }, 426);
        if (!env.RUM || !NAMN.test(id)) return json({ fel: "saknas" }, 404);
        const r = await DB.prepare("SELECT nyckel, styr_nyckel FROM delning WHERE id = ?").bind(id).first();
        if (!r) return json({ fel: "finns inte" }, 404);
        const sn = url.searchParams.get("styrnyckel") || "";
        const roll = (nyckel && nyckel === r.nyckel) || (sn && r.styr_nyckel && sn === r.styr_nyckel) ? "s" : "t";
        const u = "https://rum/ws?roll=" + roll + "&namn=" + encodeURIComponent(ren(url.searchParams.get("namn"), 30));
        await raknaAnrop(DB, "dela-ws");
        return env.RUM.get(env.RUM.idFromName(id)).fetch(new Request(u, req));
      }
      if (req.method === "GET") {
        if (url.pathname === "/dela/aktiva") {
          const r = (await DB.prepare("SELECT d.id, d.vem, d.anteckning, (SELECT COUNT(*) FROM tittare t WHERE t.id = d.id AND t.sedd > ?) AS antal FROM delning d WHERE d.lista = 1 AND d.levande > ? ORDER BY d.levande DESC LIMIT 30").bind(nu - 120000, nu - 120000).all()).results;
          return json(r);
        }
        if (url.pathname === "/dela/ledigt") {
          const n = (url.searchParams.get("namn") || "").toLowerCase();
          if (!NAMN.test(n)) return json({ ledigt: false, fel: "Namnet får bara ha a–z, 0–9 och bindestreck, 3–20 tecken." });
          return json({ ledigt: !(await DB.prepare("SELECT 1 FROM delning WHERE id = ?").bind(n).first()) });
        }
        if (!NAMN.test(id)) return json({ fel: "fel id" }, 400);
        const r = await DB.prepare("SELECT vy, andrad, skapad, vem, lista, nyckel, anteckning, oppen, styr_sess, styr_nyckel, styr_namn, fraga_sess, fraga_namn, fraga_tid FROM delning WHERE id = ?").bind(id).first();
        if (!r) return json({ fel: "finns inte" }, 404);
        const agare = !!nyckel && nyckel === r.nyckel, sess = url.searchParams.get("sess") || "";
        // den som styr har inte hort av sig pa en minut -> styret tillbaka till agaren
        if (r.styr_sess) { const t = await DB.prepare("SELECT sedd FROM tittare WHERE id = ? AND sess = ?").bind(id, r.styr_sess).first();
          if (!t || t.sedd < nu - 60000) { await DB.prepare("UPDATE delning SET styr_sess = NULL, styr_nyckel = NULL, styr_namn = NULL WHERE id = ?").bind(id).run(); r.styr_sess = null; } }
        if (agare) ctx.waitUntil(DB.prepare("UPDATE delning SET levande = ? WHERE id = ?").bind(nu, id).run());
        if (/^[a-z0-9]{8,24}$/.test(sess)) {
          await DB.prepare("INSERT INTO tittare (id, sess, namn, sedd) VALUES (?, ?, ?, ?) ON CONFLICT(id, sess) DO UPDATE SET namn = excluded.namn, sedd = excluded.sedd").bind(id, sess, ren(url.searchParams.get("namn"), 30), nu).run();
          if (Math.random() < 0.05) ctx.waitUntil(DB.prepare("DELETE FROM tittare WHERE sedd < ?").bind(nu - 600000).run());
        }
        const styr = r.styr_sess ? { namn: r.styr_namn || "", du: !!sess && sess === r.styr_sess } : null;
        if (styr && styr.du) styr.nyckel = r.styr_nyckel;   // bara till den som styr (sess ar hemlig for andra)
        const fraga = agare && r.fraga_sess && r.fraga_tid > nu - 120000 ? { namn: r.fraga_namn || "" } : null;
        const vantar = !!sess && r.fraga_sess === sess && r.fraga_tid > nu - 120000;
        return json({ vy: JSON.parse(r.vy), andrad: r.andrad, skapad: r.skapad, vem: r.vem || "", lista: !!r.lista, oppen: !!r.oppen, agare, styr, fraga, vantar, tittare: await tittare(id) });
      }
      if (req.method !== "POST") return json({ fel: "fel metod" }, 405);
      if (!ok) return json({ fel: "Bara från metvyer.github.io" }, 403);
      const text = await req.text();
      if (text.length > DELA_MAX) return json({ fel: "för stor" }, 413);
      let k = {}; if (text) { try { k = JSON.parse(text); } catch (e) { return json({ fel: "fel format" }, 400); } }
      if (k.vy !== undefined && (!k.vy || typeof k.vy !== "object")) return json({ fel: "fel format" }, 400);
      if (url.pathname === "/dela/styr") {   // tittaren ber att fa styra
        const sess = url.searchParams.get("sess") || "";
        if (!NAMN.test(id) || !/^[a-z0-9]{8,24}$/.test(sess)) return json({ fel: "fel id/sess" }, 400);
        const d = await DB.prepare("SELECT oppen, styr_sess FROM delning WHERE id = ?").bind(id).first();
        if (!d) return json({ fel: "finns inte" }, 404);
        const namn = ren(k.namn, 30);
        await DB.prepare("INSERT INTO tittare (id, sess, namn, sedd) VALUES (?, ?, ?, ?) ON CONFLICT(id, sess) DO UPDATE SET namn = excluded.namn, sedd = excluded.sedd").bind(id, sess, namn, nu).run();
        if (d.oppen) { const sn = slump(24, "abcdefghijklmnopqrstuvwxyz0123456789");
          await DB.prepare("UPDATE delning SET styr_sess = ?, styr_nyckel = ?, styr_namn = ?, fraga_sess = NULL, levande = ? WHERE id = ?").bind(sess, sn, namn, nu, id).run();
          return json({ nyckel: sn }); }
        await DB.prepare("UPDATE delning SET fraga_sess = ?, fraga_namn = ?, fraga_tid = ? WHERE id = ?").bind(sess, namn, nu, id).run();
        return json({ vantar: true });
      }
      if (!id) {   // ny delning
        if (!k.vy) return json({ fel: "fel format" }, 400);
        let nyId = (k.namn || "").toLowerCase();
        if (nyId && !NAMN.test(nyId)) return json({ fel: "Namnet får bara ha a–z, 0–9 och bindestreck, 3–20 tecken." }, 400);
        if (!nyId) nyId = slump(7, "abcdefghijkmnpqrstuvwxyz23456789");
        const ny = slump(24, "abcdefghijklmnopqrstuvwxyz0123456789");
        try { await DB.prepare("INSERT INTO delning (id, nyckel, vy, skapad, andrad, lista, vem, levande) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(nyId, ny, JSON.stringify(k.vy), nu, nu, k.lista ? 1 : 0, ren(k.vem, 30), nu).run(); }
        catch (e) { return json({ fel: "Namnet är upptaget." }, 409); }
        return json({ id: nyId, nyckel: ny, andrad: nu });
      }
      const rad = await DB.prepare("SELECT nyckel, styr_sess, styr_nyckel, fraga_sess, fraga_namn FROM delning WHERE id = ?").bind(id).first();
      if (!rad) return json({ fel: "finns inte" }, 404);
      const sn = url.searchParams.get("styrnyckel") || "";
      if (sn) {   // den som fatt styret
        if (!rad.styr_nyckel || sn !== rad.styr_nyckel) return json({ fel: "styret är inte ditt längre", styrSlut: true }, 409);
        if (url.searchParams.get("lamna") === "1") { await DB.prepare("UPDATE delning SET styr_sess = NULL, styr_nyckel = NULL, styr_namn = NULL WHERE id = ?").bind(id).run(); return json({ id, lamnat: true }); }
        if (!k.vy) return json({ fel: "fel format" }, 400);
        const vy = { ...k.vy, not: k.vy.not };
        await DB.prepare("UPDATE delning SET vy = ?, andrad = ?, anteckning = ?, levande = ? WHERE id = ?").bind(JSON.stringify(vy), nu, ren(vy.not, 120), nu, id).run();
        return json({ id, andrad: nu });
      }
      if (rad.nyckel !== nyckel) return json({ fel: "fel nyckel" }, 403);
      if (k.ge === "fraga" && rad.fraga_sess) {   // agaren lamnar over till den som fragade
        await DB.prepare("UPDATE delning SET styr_sess = fraga_sess, styr_nyckel = ?, styr_namn = fraga_namn, fraga_sess = NULL WHERE id = ?").bind(slump(24, "abcdefghijklmnopqrstuvwxyz0123456789"), id).run();
        return json({ id, overlamnat: true });
      }
      if (k.ge === "neka") { await DB.prepare("UPDATE delning SET fraga_sess = NULL WHERE id = ?").bind(id).run(); return json({ id }); }
      if (k.ge === "tillbaka") { await DB.prepare("UPDATE delning SET styr_sess = NULL, styr_nyckel = NULL, styr_namn = NULL, fraga_sess = NULL WHERE id = ?").bind(id).run(); return json({ id }); }
      if (k.vy && rad.styr_sess) return json({ fel: "någon annan styr just nu", styrAnnan: true }, 409);
      if (url.searchParams.get("tabort") === "1") {
        await DB.batch([DB.prepare("DELETE FROM delning WHERE id = ?").bind(id), DB.prepare("DELETE FROM tittare WHERE id = ?").bind(id)]);
        try { await DB.prepare("DELETE FROM dela_bilder WHERE id = ?").bind(id).run(); } catch (e) {}   // 24/11: bildspelet foljer med
        return json({ id, borttagen: true });
      }
      const satt = [], varden = [];
      if (k.vy) { satt.push("vy = ?", "andrad = ?", "anteckning = ?"); varden.push(JSON.stringify(k.vy), nu, ren(k.vy.not, 120)); }
      if (k.oppen !== undefined) { satt.push("oppen = ?"); varden.push(k.oppen ? 1 : 0); }
      if (k.lista !== undefined) { satt.push("lista = ?"); varden.push(k.lista ? 1 : 0); }
      if (k.vem !== undefined) { satt.push("vem = ?"); varden.push(ren(k.vem, 30)); }
      satt.push("levande = ?"); varden.push(nu);
      await DB.prepare("UPDATE delning SET " + satt.join(", ") + " WHERE id = ?").bind(...varden, id).run();
      return json({ id, andrad: nu });
    }

    // (23/11: dessa tva POST-vagar maste ligga fore "Bara GET" nedan)
    // NYTT 23/11: TRAFIK FRAN GITHUB PAGES. Sidan summerar hur manga kB den laddat fran metvyer.github.io (PerformanceObserver,
    // transferSize - 0 om webblasaren hade filen sparad) och skickar summan med sendBeacon: POST /gh-trafik?kb=N.
    // Bara en siffra per dag sparas (ingen IP, inget om vad). GitHub Pages har en mjuk grans pa 100 GB/manad.
    if (url.pathname === "/gh-trafik") {
      const kb = +(url.searchParams.get("kb") || 0);
      if (!ok || req.method !== "POST" || !(kb > 0 && kb < 2e6) || !env.DB) return new Response(null, { status: 204, headers: cors });
      try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS gh_trafik (datum TEXT PRIMARY KEY, kb REAL, rapporter INTEGER)").run();
        await env.DB.prepare("INSERT INTO gh_trafik (datum, kb, rapporter) VALUES (?, ?, 1) ON CONFLICT(datum) DO UPDATE SET kb = kb + excluded.kb, rapporter = rapporter + 1").bind(idag(), kb).run();
      } catch (e) {}
      return new Response(null, { status: 204, headers: cors });
    }

    // NYTT 23/11: RAKNARE FOR TID-HOJD. POST /th-oppning?k=lokal|github|live_forvald|live_annan&kor=00..21
    // En rad per dag, UTC-timme, korning och kalla (antal) - inget om vem eller vilken plats.
    if (url.pathname === "/th-oppning") {
      const k = url.searchParams.get("k") || "", kor = url.searchParams.get("kor") || "", vy = url.searchParams.get("vy") === "skew" ? "skew" : "th";
      if (!ok || req.method !== "POST" || !/^(lokal|github|live_forvald|live_annan)$/.test(k) || !/^\d\d$/.test(kor) || !env.DB) return new Response(null, { status: 204, headers: cors });
      try {
        // 23/11: tabellen th_oppningar har aven vy (th / skew = "Bara skew-T") - ersatter th_oppning (forsta timmen)
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS th_oppningar (datum TEXT, timme TEXT, kor TEXT, kalla TEXT, vy TEXT, n INTEGER, PRIMARY KEY (datum, timme, kor, kalla, vy))").run();
        await env.DB.prepare("INSERT INTO th_oppningar (datum, timme, kor, kalla, vy, n) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(datum, timme, kor, kalla, vy) DO UPDATE SET n = n + 1")
          .bind(idag(), new Date().toISOString().slice(11, 13), kor, k, vy).run();
      } catch (e) {}
      return new Response(null, { status: 204, headers: cors });
    }

    // NYTT 5/12: FLIKRAKNARE (for att se vilka flikar som anvands i mobilen). POST /flik-oppning?f=start|flikXX&e=mobil|platta|dator&a=app|webb
    // f=start = sidan oppnad; flikXX = fliken anvand (en gang per besok och flik). En rad per dag, flik, enhet och app/webb (antal) -
    // inget om vem, ingen IP, ingen plats.
    if (url.pathname === "/flik-oppning") {
      const f = url.searchParams.get("f") || "", e = url.searchParams.get("e") || "", a = url.searchParams.get("a") || "";
      if (!ok || req.method !== "POST" || !/^(start|flik[A-Za-z0-9]{1,8})$/.test(f) || !/^(mobil|platta|dator)$/.test(e) || !/^(app|webb)$/.test(a) || !env.DB) return new Response(null, { status: 204, headers: cors });
      try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS flik_oppningar (datum TEXT, flik TEXT, enhet TEXT, app TEXT, n INTEGER, PRIMARY KEY (datum, flik, enhet, app))").run();
        await env.DB.prepare("INSERT INTO flik_oppningar (datum, flik, enhet, app, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT(datum, flik, enhet, app) DO UPDATE SET n = n + 1").bind(idag(), f, e, a).run();
      } catch (x) {}
      // 28/12 (Jakob "Kör 1 och 2"): BESÖKARE per anonymt enhets-id (slumpat i webbläsaren) och dag, med ort/region/land
      // ur Cloudflares geolokalisering (req.cf). IP-adressen sparas INTE. n = antal sidöppningar, flikar = flikar som använts.
      const id = url.searchParams.get("id") || "";
      if (/^[a-z0-9]{10}$/.test(id)) try {
        const cf = req.cf || {}, kort = (x, n) => String(x || "").replace(/[^\p{L}\p{N} .,'()-]/gu, "").slice(0, n);
        const ort = kort(cf.city, 40), region = kort(cf.region, 40), land = kort(cf.country, 4), nu = new Date().toISOString().slice(0, 16);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS besok (id TEXT, datum TEXT, enhet TEXT, app TEXT, ort TEXT, region TEXT, land TEXT, n INTEGER, flikar TEXT, forst TEXT, senast TEXT, PRIMARY KEY (id, datum))").run();
        await env.DB.prepare("INSERT INTO besok (id, datum, enhet, app, ort, region, land, n, flikar, forst, senast) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT(id, datum) DO UPDATE SET n = n + excluded.n, senast = excluded.senast, enhet = excluded.enhet, app = excluded.app, " +
          "ort = CASE WHEN excluded.ort <> '' THEN excluded.ort ELSE ort END, region = CASE WHEN excluded.region <> '' THEN excluded.region ELSE region END, land = CASE WHEN excluded.land <> '' THEN excluded.land ELSE land END, " +
          "flikar = CASE WHEN excluded.flikar = '' OR instr(' ' || flikar || ' ', ' ' || excluded.flikar || ' ') > 0 THEN flikar ELSE trim(flikar || ' ' || excluded.flikar) END")
          .bind(id, idag(), e, a, ort, region, land, f === "start" ? 1 : 0, f === "start" ? "" : f, nu, nu).run();
      } catch (x) {}
      return new Response(null, { status: 204, headers: cors });
    }

    // NYTT 24/11 kvall: IDELADAN. POST /ide {text, namn?, flik?} fran sidan (bara tillatna sidor) -> sparas i D1 (tabell ideer).
    // Spam: hogst 2000 tecken, 5 per timme och avsandare (IP lagras bara som kort hash) och 100 per dygn totalt.
    // GET /ide med X-Mt-Nyckel = STAT_NYCKEL -> de senaste 300 (las pa statistiksidan). Ingen e-post nagonstans.
    // 15/12 (Jakob): BESTÄLLD TAF. Sidans knapp "Beställ TAF" lägger EN beställning i kön (först till kvarn: finns en
    // obehandlad avvisas nästa). Ett schemalagt uppdrag (Claude) läser kön direkt i D1 kl 04:45, 07:45 och 10:45Z, skriver
    // TAF:en (9 h) med motivering och sparar den i samma rad (status klar). Sidan visar kön och de senaste TAF:arna.
    //  POST /tafbestall {icao}  -> {ok, id} | 409 {fel} (en beställning väntar redan)
    //  GET  /tafbestall          -> {vantar: {id, icao, tid} | null, klara: [{id, icao, tid, klar, taf, motiv}] (senaste 5)}
    if (url.pathname === "/tafbestall") {
      const json = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
      if (!env.DB) return json({ fel: "ingen databas" }, 500);
      const DB = env.DB, nu = Date.now();
      await DB.prepare("CREATE TABLE IF NOT EXISTS tafbestall (id INTEGER PRIMARY KEY AUTOINCREMENT, tid INTEGER, icao TEXT, status TEXT, klar INTEGER, taf TEXT, motiv TEXT, iph TEXT)").run();
      if (req.method === "POST") {
        if (!ok) return json({ fel: "fel ursprung" }, 403);
        let b; try { b = JSON.parse((await req.text()).slice(0, 2000)); } catch (e) { return json({ fel: "trasig" }, 400); }
        const icao = String(b.icao || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
        const TILLATNA = ["ESIB", "ESCF", "ESCM", "ESDF", "ESMV", "ESSA", "ESGG", "ESMS", "ESSV", "ESPA", "ESPE", "ESIA"];
        if (!TILLATNA.includes(icao)) return json({ fel: "bara standardflygplatserna: " + TILLATNA.join(" ") }, 400);
        if (icao === "ESDF" && nu < Date.UTC(2026, 11, 24)) return json({ fel: "ESDF skrivs redan löpande var 3:e timme till 24/12 (Experiment → TAF-förslag) – beställ en annan flygplats." }, 400);   // 15/12 (Jakob)
        const v = await DB.prepare("SELECT id, icao FROM tafbestall WHERE status = 'ny' ORDER BY id LIMIT 1").first();
        if (v) return json({ fel: "Det finns redan en beställning i kön (" + v.icao + ") – först till kvarn, försök efter nästa omgång." }, 409);
        const ip = req.headers.get("CF-Connecting-IP") || "", h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + (env.STAT_NYCKEL || "mt")));
        const iph = [...new Uint8Array(h)].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join("");
        const egen = await DB.prepare("SELECT COUNT(*) n FROM tafbestall WHERE iph = ? AND tid > ?").bind(iph, nu - 86400e3).first();
        if (egen && egen.n >= 6) return json({ fel: "för många beställningar i dag" }, 429);
        const r = await DB.prepare("INSERT INTO tafbestall (tid, icao, status, iph) VALUES (?, ?, 'ny', ?)").bind(nu, icao, iph).run();
        return json({ ok: true, id: r.meta && r.meta.last_row_id });
      }
      const vantar = await DB.prepare("SELECT id, icao, tid FROM tafbestall WHERE status = 'ny' ORDER BY id LIMIT 1").first();
      const klara = (await DB.prepare("SELECT id, icao, tid, klar, taf, motiv, status FROM tafbestall WHERE status IN ('klar', 'fel') ORDER BY klar DESC LIMIT 5").all()).results;
      return json({ vantar: vantar || null, klara });
    }

    // 16/12 (Jakob "Kör alt. 1"): VERKLIG TERRÄNG i snitten. 17/12 (Jakob "kör 1-3"): i Sverige Lantmäteriets
    //  Markhöjdmodell grid 50+ (HDB, CC0) ur R2 dem/lm/<N100>_<E100>.bin (huvud 100 x [offset, längd] uint32 LE, sedan
    //  zlib-packade rutor 10 x 10 km = 200 x 200 int16 dm). Utanför (eller där LM saknas): Copernicus DEM GLO-90 via Open-Meteo.
    //  GET /dem?p=lat,lon;lat,lon;... (högst 100 punkter, 4 decimaler) -> {e:[m ...], k:"LLO..." (L = Lantmäteriet, O = Open-Meteo)}.
    if (url.pathname === "/dem") {
      const json = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=2592000" } });
      const P = (url.searchParams.get("p") || "").split(";").map(q => q.split(",").map(Number)).filter(q => q.length === 2 && q.every(Number.isFinite) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180).slice(0, 100);
      if (!P.length) return json({ fel: "inga punkter" }, 400);
      const nyck = P.map(q => q[0].toFixed(4) + "," + q[1].toFixed(4)).join(";"), ck = new Request("https://dem.cache/v2/" + encodeURIComponent(nyck));
      const sparad = await caches.default.match(ck); if (sparad) { const r = new Response(sparad.body, sparad); for (const [k, v] of Object.entries(cors)) r.headers.set(k, v); return r; }
      const E_ = new Array(P.length).fill(null), K = new Array(P.length).fill("O");
      if (env.R2) for (let i = 0; i < P.length; i++) { try { const v = await demLM(env, P[i][0], P[i][1]); if (v !== null) { E_[i] = v; K[i] = "L"; } } catch (e) {} }
      const rest = P.map((q, i) => i).filter(i => E_[i] === null);
      if (rest.length) {
        try {
          const r = await fetch("https://api.open-meteo.com/v1/elevation?latitude=" + rest.map(i => P[i][0].toFixed(4)).join(",") + "&longitude=" + rest.map(i => P[i][1].toFixed(4)).join(","), { signal: AbortSignal.timeout(20000) });
          if (!r.ok) return json({ fel: "open-meteo svar " + r.status }, 502);
          const j = await r.json(); if (!Array.isArray(j.elevation)) return json({ fel: "tomt svar" }, 502);
          rest.forEach((i, k) => { const v = j.elevation[k]; E_[i] = Number.isFinite(v) ? Math.round(v * 10) / 10 : null; });
        } catch (e) { return json({ fel: "open-meteo svarar inte" }, 502); }
      }
      const ut = json({ e: E_, k: K.join("") }); ctx.waitUntil(caches.default.put(ck, ut.clone())); return ut;
    }

    if (url.pathname === "/ide") {
      const json = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
      if (!env.DB) return json({ fel: "ingen databas" }, 500);
      const DB = env.DB, nu = Date.now();
      await DB.prepare("CREATE TABLE IF NOT EXISTS ideer (id INTEGER PRIMARY KEY AUTOINCREMENT, tid INTEGER, namn TEXT, text TEXT, flik TEXT, iph TEXT)").run();
      if (req.method === "POST") {
        if (!ok) return json({ fel: "fel ursprung" }, 403);
        let b; try { b = JSON.parse((await req.text()).slice(0, 10000)); } catch (e) { return json({ fel: "trasig" }, 400); }
        const ren = (t, n) => String(t || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);
        const text = ren(b.text, 2000), namn = ren(b.namn, 60), flik = ren(b.flik, 20);
        if (text.length < 3) return json({ fel: "för kort" }, 400);
        const ip = req.headers.get("CF-Connecting-IP") || "", h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + (env.STAT_NYCKEL || "mt")));
        const iph = [...new Uint8Array(h)].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join("");
        const egen = await DB.prepare("SELECT COUNT(*) n FROM ideer WHERE iph = ? AND tid > ?").bind(iph, nu - 3600e3).first();
        const alla = await DB.prepare("SELECT COUNT(*) n FROM ideer WHERE tid > ?").bind(nu - 86400e3).first();
        if ((egen && egen.n >= 5) || (alla && alla.n >= 100)) return json({ fel: "för många just nu – försök senare" }, 429);
        await DB.prepare("INSERT INTO ideer (tid, namn, text, flik, iph) VALUES (?, ?, ?, ?, ?)").bind(nu, namn, text, flik, iph).run();
        return json({ ok: true });
      }
      const rn = x => String(x || "").replace(/[^\x21-\x7e]/g, ""), ratt = rn(env.STAT_NYCKEL);
      if (!ratt || rn(req.headers.get("X-Mt-Nyckel")) !== ratt) return json({ fel: "nyckel krävs" }, 403);
      return json((await DB.prepare("SELECT id, tid, namn, text, flik FROM ideer ORDER BY id DESC LIMIT 300").all()).results);
    }

    // 11/12 (Jakob "Kör"): FELRAPPORTER från sidans knapp "Rapportera fel". Text + sidans läge, klicklogg, fel och
    // statusrader (JSON) i tabellen felrapporter; kartbilden (JPEG, data-URL, högst ca 1,5 MB) i felbilder.
    // Claude läser dem direkt i D1. Samma skydd som /ide: bara sidans ursprung, högst 6/h per avsändare och 60/dygn.
    //  POST /felrapport {text, namn?, flik, lage, klick, fel, status, ver, ua, skarm, bild?}  -> {ok, id}
    //  GET  /felrapport (X-Mt-Nyckel = STAT_NYCKEL) -> senaste 100 utan bild
    if (url.pathname === "/felrapport") {
      const json = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
      if (!env.DB) return json({ fel: "ingen databas" }, 500);
      const DB = env.DB, nu = Date.now();
      await DB.prepare("CREATE TABLE IF NOT EXISTS felrapporter (id INTEGER PRIMARY KEY AUTOINCREMENT, tid INTEGER, namn TEXT, text TEXT, flik TEXT, lage TEXT, klick TEXT, fel TEXT, status TEXT, ver TEXT, ua TEXT, skarm TEXT, harbild INTEGER, iph TEXT, klar INTEGER DEFAULT 0)").run();
      await DB.prepare("CREATE TABLE IF NOT EXISTS felbilder (id INTEGER PRIMARY KEY, bild TEXT)").run();
      if (req.method === "POST") {
        if (!ok) return json({ fel: "fel ursprung" }, 403);
        const raa = await req.text(); if (raa.length > 4400000) return json({ fel: "för stor (högst ca 1,5 MB per bild)" }, 413);   // 16/12: kartbild + skärmdump
        let b; try { b = JSON.parse(raa); } catch (e) { return json({ fel: "trasig" }, 400); }
        const ren = (t, n) => String(t || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);
        const js = (o, n) => { try { return JSON.stringify(o === undefined ? null : o).slice(0, n); } catch (e) { return "null"; } };
        const text = ren(b.text, 4000), namn = ren(b.namn, 60), flik = ren(b.flik, 20);
        if (text.length < 3) return json({ fel: "beskriv felet (minst några ord)" }, 400);
        const ip = req.headers.get("CF-Connecting-IP") || "", h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + (env.STAT_NYCKEL || "mt")));
        const iph = [...new Uint8Array(h)].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join("");
        const egen = await DB.prepare("SELECT COUNT(*) n FROM felrapporter WHERE iph = ? AND tid > ?").bind(iph, nu - 3600e3).first();
        const alla = await DB.prepare("SELECT COUNT(*) n FROM felrapporter WHERE tid > ?").bind(nu - 86400e3).first();
        if ((egen && egen.n >= 12) || (alla && alla.n >= 120)) return json({ fel: "för många rapporter just nu – försök senare" }, 429);   // 31/12 (Jakob): fördubblat, 12 per timme och enhet, 120 per dygn totalt
        const bild = typeof b.bild === "string" && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(b.bild) && b.bild.length < 2000000 ? b.bild : "";
        const skarmbild = typeof b.skarmbild === "string" && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(b.skarmbild) && b.skarmbild.length < 2000000 ? b.skarmbild : "";   // 16/12 (Jakob): riktig skärmdump
        const r = await DB.prepare("INSERT INTO felrapporter (tid, namn, text, flik, lage, klick, fel, status, ver, ua, skarm, harbild, iph) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(nu, namn, text, flik, js(b.lage, 30000), js(b.klick, 20000), js(b.fel, 20000), js(b.status, 10000), ren(b.ver, 200), ren(b.ua, 300), ren(b.skarm, 60), (bild ? 1 : 0) + (skarmbild ? 2 : 0), iph).run();   // harbild: 1 kartbild, 2 skärmdump, 3 båda
        const id = r && r.meta && r.meta.last_row_id;
        if (bild && id) await DB.prepare("INSERT INTO felbilder (id, bild) VALUES (?, ?)").bind(id, bild).run();
        if (skarmbild && id) { await DB.prepare("CREATE TABLE IF NOT EXISTS felskarm (id INTEGER PRIMARY KEY, bild TEXT)").run(); await DB.prepare("INSERT INTO felskarm (id, bild) VALUES (?, ?)").bind(id, skarmbild).run(); }
        return json({ ok: true, id });
      }
      const rn = x => String(x || "").replace(/[^\x21-\x7e]/g, ""), ratt = rn(env.STAT_NYCKEL);
      if (!ratt || rn(req.headers.get("X-Mt-Nyckel")) !== ratt) return json({ fel: "nyckel krävs" }, 403);
      return json((await DB.prepare("SELECT id, tid, namn, text, flik, lage, klick, fel, status, ver, ua, skarm, harbild, klar FROM felrapporter ORDER BY id DESC LIMIT 100").all()).results);
    }

    if (req.method !== "GET") return new Response("Bara GET", { status: 405, headers: cors });

    // SMHI-radarn: lista med tider och bilderna (se smhiSamla)
    if (url.pathname === "/radar/smhi/lista") {
      let rad = env.DB ? (await env.DB.prepare("SELECT t FROM radar_smhi ORDER BY t").all()).results : [];
      if (env.R2) {   // 23/11: R2 (48 h) + det som finns kvar i D1
        const s = new Set(rad.map(r => r.t)); let cur;
        do { const l = await env.R2.list({ prefix: "radar/smhi/", limit: 1000, cursor: cur }); for (const o of l.objects) s.add(+o.key.slice(11, 24)); cur = l.truncated ? l.cursor : null; } while (cur);
        rad = [...s].filter(t => t > 0).sort((a, b) => a - b).map(t => ({ t }));
      }
      // reserv om cron inte gatt: ar senaste bilden aldre an 7 min hamtas en ny i bakgrunden
      if (!rad.length || Date.now() - rad[rad.length - 1].t > 7 * 60e3) ctx.waitUntil(smhiSamla(env).catch(() => {}));
      return new Response(JSON.stringify(rad.map(r => r.t)), { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
    }
    // 1/12 kväll: met.no-radarn via oss - sista filerna i katalogen (katalogen är stor och thredds svarar ibland inte
    // direkt i mobilen: "failed to fetch") och WMS-bilder för radarnowcasting-filerna. Cache: lista 60 s, bild 1 dygn.
    if (url.pathname === "/radar/metno/lista") {
      const ck = new Request("https://cache.modelltittaren/radar/metno/lista"), c = await caches.default.match(ck); if (c) return new Response(c.body, { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
      const r = await fetch("https://thredds.met.no/thredds/catalog/radarnowcasting/catalog.xml", { signal: AbortSignal.timeout(25000) }).catch(e => null);
      if (!r || !r.ok) return json({ fel: "thredds svarar inte" }, 502);
      const x = await r.text(), filer = [...new Set([...x.matchAll(/urlPath="(radarnowcasting\/[^"]+\.\d{8}T\d{6}Z\.nc)"/g)].map(m => m[1]))].sort().slice(-60);
      const svar = new Response(JSON.stringify(filer), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
      ctx.waitUntil(caches.default.put(ck, svar.clone()));
      return new Response(svar.body, { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
    }
    const mw = url.pathname.match(/^\/radar\/metno\/wms\/(radarnowcasting\/[A-Za-z0-9._-]+\.\d{8}T\d{6}Z\.nc)$/);
    if (mw && /^\?service=WMS&version=1\.3\.0&request=(GetMap|GetLegendGraphic)&/.test(url.search) && url.search.length < 800) {
      const mal = "https://thredds.met.no/thredds/wms/" + mw[1] + url.search, ck = new Request(mal), c = await caches.default.match(ck);
      if (c) return new Response(c.body, { headers: { ...cors, "Content-Type": c.headers.get("Content-Type") || "image/png", "Cache-Control": "public, max-age=86400" } });
      const r = await fetch(mal, { signal: AbortSignal.timeout(25000) }).catch(e => null);
      if (!r || !r.ok || !(r.headers.get("Content-Type") || "").startsWith("image")) return new Response("thredds svarar inte", { status: 502, headers: cors });
      const b = await r.arrayBuffer(), h = { "Content-Type": r.headers.get("Content-Type"), "Cache-Control": "public, max-age=86400" };
      ctx.waitUntil(caches.default.put(ck, new Response(b, { headers: h })));
      return new Response(b, { headers: { ...cors, ...h } });
    }
    if (url.pathname === "/gh/status") {
      const rad = env.DB ? (await env.DB.prepare("SELECT nyckel, tid, status FROM gh_start ORDER BY tid DESC LIMIT 20").all().catch(() => ({ results: [] }))).results : [];
      return new Response(JSON.stringify({ nyckel: !!env.GH_NYCKEL, starter: rad }), { headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/gh/koll") {      // kor kollen nu (startar bara om nagot ar nytt - samma regler som cron)
      return new Response(String(await ghForhamta(env).catch(e => "fel: " + e)), { headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (url.pathname === "/radar/smhi/samla") return new Response(String(await smhiSamla(env).catch(e => "fel: " + e)), { headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });
    const rm = url.pathname.match(/^\/radar\/smhi\/(\d{13})\.png$/);
    if (rm) {
      if (env.R2) { const o = await env.R2.get("radar/smhi/" + rm[1] + ".png");
        if (o) return new Response(o.body, { headers: { ...cors, "Content-Type": "image/png", "Cache-Control": "public, max-age=86400, immutable" } }); }
      const rad = env.DB ? await env.DB.prepare("SELECT png FROM radar_smhi WHERE t = ?").bind(+rm[1]).first() : null;
      if (!rad) return new Response("Finns inte", { status: 404, headers: cors });
      return new Response(new Uint8Array(rad.png), { headers: { ...cors, "Content-Type": "image/png", "Cache-Control": "public, max-age=86400, immutable" } });
    }

    // 18/12 (Jakob "Kör"): TRAFIKVERKETS VAGKAMEROR (API Oppna Data, CC0, samma nyckel som VViS). Alla aktiva i ett anrop, cache 10 min.
    // GET /kameror/trv -> [{id, n, lat, lon, b (bildadress), f (stor bild om den finns), t (bildtid), r (riktning grader)}]   ?ra=1 = rasvar
    if (url.pathname === "/kameror/trv") {
      if (!env.TRV_NYCKEL) return new Response("[]", { status: 503, headers: { ...cors, "Content-Type": "application/json" } });
      const ra = url.searchParams.get("ra") === "1", ck = new Request("https://kameror.cache/trv/v1" + (ra ? "ra" : ""));
      let svar = await caches.default.match(ck);
      if (!svar) {
        const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
        let lista = null, fel = "";
        for (const [sv, ns] of [["1", "Road.Infrastructure"], ["1", ""]]) {
          const kropp = '<REQUEST><LOGIN authenticationkey="' + esc(env.TRV_NYCKEL) + '"/><QUERY objecttype="Camera"' + (ns ? ' namespace="' + ns + '"' : "") + ' schemaversion="' + sv + '">' +
            '<FILTER><EQ name="Active" value="true"/></FILTER></QUERY></REQUEST>';
          const r = await fetch("https://api.trafikinfo.trafikverket.se/v2/data.json", { method: "POST", headers: { "Content-Type": "text/xml", ...UA }, body: kropp });
          const j = await r.json().catch(() => null), res = j && j.RESPONSE && j.RESPONSE.RESULT && j.RESPONSE.RESULT[0];
          if (r.ok && res && !res.ERROR) { lista = res.Camera || []; break; }
          fel += sv + "/" + ns + ": " + r.status + " " + JSON.stringify(res && res.ERROR || j || "").slice(0, 200) + "; ";
        }
        if (!lista) return new Response(JSON.stringify({ fel }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
        const ut = ra ? lista.slice(0, 3) : lista.map(c => { const m = /POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)/.exec((c.Geometry && c.Geometry.WGS84) || "");
          return m && c.PhotoUrl ? { id: c.Id, n: c.Name || "", lat: +(+m[2]).toFixed(5), lon: +(+m[1]).toFixed(5), b: c.PhotoUrl, f: c.HasFullSizePhoto ? c.PhotoUrl + "?type=fullsize" : "",
            t: c.PhotoTime || "", r: typeof c.Direction === "number" ? c.Direction : null } : null; }).filter(Boolean);
        svar = new Response(JSON.stringify(ut), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } });
        ctx.waitUntil(caches.default.put(ck, svar.clone()));
      }
      const h = new Headers(svar.headers); for (const [k, v] of Object.entries(cors)) h.set(k, v);
      return new Response(svar.body, { headers: h });
    }

    // NYTT 23/11: WEBBKAMEROR fran Windy Webcams API (gratisnivan). Nyckeln WINDY_NYCKEL ar en Secret i Cloudflare.
    // GET /kameror?bbox=N,E,S,W (grader, avrundas till 0,5) -> [{id, n, lat, lon, b (liten bild), t (senast), u (kamerans sida)}]
    // Bildlankarna fran Windy galler 10 min -> cache 8 min. Max 50 kameror per fraga (Windys grans), mest populara forst.
    if (url.pathname === "/kameror") {
      const p = (url.searchParams.get("bbox") || "").split(",").map(Number);
      if (!ok || p.length !== 4 || p.some(x => !isFinite(x)) || !env.WINDY_NYCKEL) return new Response("[]", { status: env.WINDY_NYCKEL ? 400 : 503, headers: { ...cors, "Content-Type": "application/json" } });
      const r5 = x => Math.round(x * 2) / 2, [N, O, S, V] = [Math.min(85, r5(p[0]) + 0.5), r5(p[1]) + 0.5, Math.max(-85, r5(p[2]) - 0.5), r5(p[3]) - 0.5];
      const ck = new Request("https://kameror.cache/" + [N, O, S, V].join(","));
      let svar = await caches.default.match(ck);
      if (!svar) {
        const wu = "https://api.windy.com/webcams/api/v3/webcams?limit=50&offset=0&sortKey=popularity&sortDirection=desc&include=location,images,urls&bbox=" + [N, O, S, V].join(",");
        const r = await fetch(wu, { headers: { "x-windy-api-key": env.WINDY_NYCKEL, ...UA } });
        if (!r.ok) return new Response(JSON.stringify({ fel: r.status, text: (await r.text()).slice(0, 200) }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
        const js = await r.json();
        const ut = (js.webcams || []).map(w => ({ id: w.webcamId, n: w.title || "", lat: w.location && w.location.latitude, lon: w.location && w.location.longitude,
          b: w.images && w.images.current && (w.images.current.preview || w.images.current.thumbnail || w.images.current.icon) || "",
          t: w.lastUpdatedOn || "", u: (w.urls && w.urls.detail) || ("https://www.windy.com/webcams/" + w.webcamId) })).filter(w => isFinite(w.lat) && isFinite(w.lon));
        svar = new Response(JSON.stringify(ut), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=480" } });
        ctx.waitUntil(caches.default.put(ck, svar.clone()));
        await raknaAnrop(env.DB, "kameror");
      }
      const h = new Headers(svar.headers); for (const [k, v] of Object.entries(cors)) h.set(k, v);
      return new Response(svar.body, { headers: h });
    }

    // NYTT 24/11: BRANDRISK for en punkt - SMHI fwif1g timme (ca 48 h) + dygn (ca 7 d), ihopslaget och bantat, cache 30 min.
    // GET /brand/punkt?lat=&lon= -> {ref, refH, tim: {t:[], fwiindex:[], fwi:[], grassfire:[], t2:[], r:[], ws:[], nb:[]}, dygn: {t:[], fwiindex:[], fwi:[], grassfire:[], forestdry:[], nb:[]}}
    if (url.pathname === "/brand/punkt") {
      const la = Math.round(+url.searchParams.get("lat") * 50) / 50, lo = Math.round(+url.searchParams.get("lon") * 50) / 50;
      if (!(la > 54 && la < 70 && lo > 9 && lo < 26)) return new Response(JSON.stringify({ fel: "utanför Sverige" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
      const ck = new Request("https://brand.cache/p/" + la + "/" + lo);
      let svar = await caches.default.match(ck);
      if (!svar) {
        const B = "https://opendata-download-metfcst.smhi.se/api/category/fwif1g/version/1/";
        const hamta = per => fetch(B + per + "/geotype/point/lon/" + lo + "/lat/" + la + "/data.json", { headers: UA }).then(r => r.ok ? r.json() : null).catch(() => null);
        const [h, d] = await Promise.all([hamta("hourly"), hamta("daily")]);
        if (!h && !d) return new Response(JSON.stringify({ fel: "SMHI svarar inte (punkt utanför land?)" }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
        const plock = (j, namn) => { const ut = { t: [] }; for (const n of namn) ut[n[1]] = [];
          for (const ts of (j && j.timeSeries) || []) { ut.t.push(ts.validTime); for (const [n, k] of namn) { const p = ts.parameters.find(q => q.name === n); ut[k].push(p && p.values[0] !== -1 ? p.values[0] : null); } }
          return ut; };
        const ut = { ref: d && d.referenceTime, refH: h && h.referenceTime, lat: la, lon: lo,
          tim: plock(h, [["fwiindex", "fwiindex"], ["fwi", "fwi"], ["grassfire", "grassfire"], ["t", "t2"], ["r", "r"], ["ws", "ws"], ["prec1h", "nb"]]),
          dygn: plock(d, [["fwiindex", "fwiindex"], ["fwi", "fwi"], ["grassfire", "grassfire"], ["forestdry", "forestdry"], ["prec24h", "nb"], ["t", "t2"]]) };
        svar = new Response(JSON.stringify(ut), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + (h && d ? 1800 : 60) } });   // halvt svar: bara 1 min
        ctx.waitUntil(caches.default.put(ck, svar.clone()));
        await raknaAnrop(env.DB, "brand-punkt");
      }
      const hd = new Headers(svar.headers); for (const [k, x] of Object.entries(cors)) hd.set(k, x);
      return new Response(svar.body, { headers: hd });
    }
    // NYTT 24/11: EFFIS/GWIS-kartan (ECMWF FWI, hela Europa) - WMS via mellanservern for CORS, cache 6 h.
    // GET /effis?lager=ecmwf.fwi&tid=YYYY-MM-DD&bbox=s,w,n,e&w=&h=
    // 3/12: GFZ Potsdam (Kp-ansvariga) - Hp30 senaste 2 dygnen och ensembleprognosen (median/max). GFZ saknar CORS -> via oss, cache 10 min.
    if (url.pathname === "/gfz") {
      const typ = url.searchParams.get("typ");
      const nu = new Date(), st = new Date(nu.getTime() - 2 * 86400e3).toISOString().slice(0, 19) + "Z", sl = nu.toISOString().slice(0, 19) + "Z";
      const u = typ === "hp30" ? "https://kp.gfz.de/app/json/?start=" + st + "&end=" + sl + "&index=Hp30" : typ === "prog" ? "https://isdc-data.gfz.de/geomagnetism/HpoForecast/v0102/output/Hpo/json/hpo_forecast_mean_Hp30.json"
        : typ === "progkp" ? "https://isdc-data.gfz.de/geomagnetism/HpoForecast/v0102/output/Hpo/json/hpo_forecast_mean_Kp.json" : null;
      if (!u) return new Response("typ = hp30, prog eller progkp", { status: 400, headers: cors });
      const ck = new Request("https://gfz.cache/" + typ + "/" + Math.floor(Date.now() / 600e3));
      let svar = await caches.default.match(ck);
      if (!svar) { const r = await fetch(u, { headers: UA }); if (!r.ok) return new Response("GFZ " + r.status, { status: 502, headers: cors });
        svar = new Response(await r.text(), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } }); ctx.waitUntil(caches.default.put(ck, svar.clone())); }
      const hd = new Headers(svar.headers); for (const [k, x] of Object.entries(cors)) hd.set(k, x);
      return new Response(svar.body, { headers: hd });
    }
    if (url.pathname === "/effis") {
      const lager = url.searchParams.get("lager") || "ecmwf.fwi", tid = url.searchParams.get("tid") || "", bbox = url.searchParams.get("bbox") || "";
      if (!/^ecmwf\.(fwi|ffmc|dmc|dc|isi|bui|anomaly|ranking)$/.test(lager) || !/^\d{4}-\d{2}-\d{2}$/.test(tid) || !/^[-\d.]+(,[-\d.]+){3}$/.test(bbox))
        return new Response("fel parametrar", { status: 400, headers: cors });
      const w = Math.min(2048, Math.max(64, +url.searchParams.get("w") || 800)), hh = Math.min(2048, Math.max(64, +url.searchParams.get("h") || 800));
      const u = "https://maps.effis.emergency.copernicus.eu/gwis?service=WMS&version=1.3.0&request=GetMap&crs=EPSG:4326&format=image/png&transparent=true&styles=&layers=" + lager +
        "&bbox=" + bbox + "&width=" + w + "&height=" + hh + "&time=" + tid;
      const ck = new Request("https://effis.cache/" + encodeURIComponent(u));
      let svar = await caches.default.match(ck);
      if (!svar) { const r = await fetch(u, { headers: UA }); if (!r.ok) return new Response("EFFIS " + r.status, { status: 502, headers: cors });
        svar = new Response(await r.arrayBuffer(), { headers: { "Content-Type": r.headers.get("Content-Type") || "image/png", "Cache-Control": "public, max-age=21600" } });
        ctx.waitUntil(caches.default.put(ck, svar.clone())); await raknaAnrop(env.DB, "effis"); }
      const hd = new Headers(svar.headers); for (const [k, x] of Object.entries(cors)) hd.set(k, x);
      return new Response(svar.body, { headers: hd });
    }
    // NYTT 24/11: KONRAD3D - DWD:s konvektiva celler (opendata.dwd.de, CC BY 4.0), senaste filen (var 5:e min).
    // GET /konrad -> XML som den ar (sidan tolkar den), cache 4 min -> DWD far hogst ett par anrop per 5 min.
    // Tacker bara DWD:s radaromrade (ca 45,7-55,9 N). Svarshuvudet X-Konrad-Fil = filnamnet.
    if (url.pathname === "/konrad") {
      const ck = new Request("https://konrad.cache/senaste");
      let svar = await caches.default.match(ck);
      if (!svar) {
        const BASK = "https://opendata.dwd.de/weather/radar/konrad3d/";
        const lista = await fetch(BASK, { headers: UA }).then(r => r.ok ? r.text() : "").catch(() => "");
        const filer = [...lista.matchAll(/KONRAD3D_\d{8}T\d{6}\.xml/g)].map(m => m[0]).sort();
        const fil = filer[filer.length - 1];
        if (!fil) return new Response("<fel>ingen fil</fel>", { status: 502, headers: { ...cors, "Content-Type": "application/xml" } });
        const r = await fetch(BASK + fil, { headers: UA });
        if (!r.ok) return new Response("<fel>" + r.status + "</fel>", { status: 502, headers: { ...cors, "Content-Type": "application/xml" } });
        svar = new Response(await r.text(), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=240", "X-Konrad-Fil": fil } });
        ctx.waitUntil(caches.default.put(ck, svar.clone()));
        await raknaAnrop(env.DB, "konrad");
      }
      const h = new Headers(svar.headers); for (const [k, x] of Object.entries(cors)) h.set(k, x); h.set("Access-Control-Expose-Headers", "X-Konrad-Fil");
      return new Response(svar.body, { headers: h });
    }

    // NYTT 23/11: VVIS - Trafikverkets vagvaderstationer (API Oppna Data, CC0). Nyckeln TRV_NYCKEL ar en Secret i Cloudflare.
    // GET /vvis -> [{id, n, lat, lon, t (matttid), ty (vagtemp), tl (lufttemp), td (daggpunkt), rh, s (sikt m), v (vind m/s),
    //   vb (max 3 s-vind 30 min), vr (riktning), nb (nederbordstyp), mm (nederbord 30 min), is, sn, va (is/sno/vatten pa vagen), g (friktion),
    //   vt (23/11 kvall: senaste mattid med regn/sno inom 3 h, "" = ingen)}]
    // Alla stationer i ett anrop, cache 5 min -> Trafikverket far hogst ett par anrop per 5 min oavsett antal tittare.
    // GET /vvis/historik?id=<station>&h=6|24|72 -> {n, obs: [{t, ty, tl, td, r (regn mm), s (sno vatten mm), p (period min), nb}]}, cache 5 min per station.
    // ?ra=1 visar ratt svar fran Trafikverket (felsokning, utan nyckel).
    // NYTT 30/11: OBSERVATIONER (fliken Observationer). Kallor direkt fran instituten: SMHI oppna data (CC BY 4.0) + METAR (AWC).
    //  GET /obs                 -> senaste timmen, alla SMHI-stationer ihopslagna per station + METAR Norden (cache 10 min)
    //  GET /obs/st?id=97510     -> SMHI-station senaste dygnet (tidsserie), cache 10 min
    //  GET /obs/metar?id=ESCM   -> METAR senaste 24 h for en flygplats (AWC json), cache 10 min
    //  GET /obs/arkiv?t=YYYYMMDDHH -> sparad timme ur R2 (obs/YYYY/MM/DD/HH.json.gz), sparas av cron varje timme FOR ALLTID
    //  GET /obs/arkivlista      -> vilka timmar som finns de senaste 48 h
    // NYTT 30/11: KLIMATARKIV - /klimat/bestall?st=<SMHI-station> startar GitHub-flodet klimat.yml som hamtar stationens
    // hela historik till R2 (klimat/<st>/). Skydd: bara siffror, en bestallning per station och 30 min, hogst 30 per dygn.
    // NYTT 1/12 kväll: BRIS PÅ BESTÄLLNING (Jakob). /bris/status -> senaste Bris 6h-körningen hos met.no + beställningar
    // senaste dygnet. /bris/bestall?vad=p|nb|bada[&dtg=YYYYMMDDTHHZ] startar GitHub-flödet bris.yml (tryck först, sedan
    // nederbörd) som lägger varje tid i R2 bris/ så fort den är klar. Skydd: samma körning+vad högst en gång per 45 min,
    // högst 12 beställningar per dygn. Inget hämtas utan beställning.
    if (url.pathname === "/bris/status" || url.pathname === "/bris/bestall") {
      const J = (o, s_) => new Response(JSON.stringify(o), { status: s_ || 200, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
      const ck = new Request("https://bris.cache/v1/senaste"); let senaste = null; const c = await caches.default.match(ck);
      if (c) senaste = (await c.json()).dtg;
      else { const r = await fetch("https://thredds.met.no/thredds/catalog/brisnordiclatest/catalog.xml", { headers: UA, signal: AbortSignal.timeout(20000) }).catch(() => null);
        if (r && r.ok) { const l = [...(await r.text()).matchAll(/bris_ens_2_5km_6h_nordic_(\d{8}T\d{2}Z)\.nc/g)].map(m => m[1]).sort(); senaste = l.length ? l[l.length - 1] : null;
          ctx.waitUntil(caches.default.put(ck, new Response(JSON.stringify({ dtg: senaste }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } }))); } }
      if (!env.DB) return J({ senaste, bestallningar: [] });
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS bris_bestall (dtg TEXT, vad TEXT, tid TEXT, status INTEGER)").run();
      const nu = Date.now(), dygn = new Date(nu - 86400e3).toISOString();
      const lista = (await env.DB.prepare("SELECT dtg, vad, tid, status FROM bris_bestall WHERE tid > ? ORDER BY tid DESC LIMIT 20").bind(dygn).all()).results;
      if (url.pathname === "/bris/status") return J({ senaste, bestallningar: lista });
      const vad = ["p", "nb", "bada", "v"].includes(url.searchParams.get("vad")) ? url.searchParams.get("vad") : null;   // 2/12: + v = 10 m-vind (+ byvind för IFS)
      // 2/12: modell = bris (thredds) eller aifs/ifs (ECMWF via dynamical.org); för aifs/ifs får dtg vara tomt = senaste
      const modell = ["bris", "aifs", "ifs", "kluster"].includes(url.searchParams.get("modell")) ? url.searchParams.get("modell") : "bris";
      const dtgIn = /^\d{8}T\d{2}Z$/.test(url.searchParams.get("dtg") || "") ? url.searchParams.get("dtg") : "";
      const dtg = modell === "bris" ? (dtgIn || senaste) : modell + ":" + (dtgIn || "senaste");
      if (!vad || !dtg) return J({ fel: vad ? "ingen Bris-körning hos met.no just nu" : "vad saknas" }, 400);
      if (!env.GH_NYCKEL) return J({ fel: "inte konfigurerat" }, 503);
      const nyss = lista.find(x => x.dtg === dtg && (x.vad === vad || (x.vad === "bada" && vad !== "v")) && x.status === 204 && nu - Date.parse(x.tid) < 45 * 60e3);
      if (nyss) return J({ status: "pagar", tid: nyss.tid, dtg });
      if (lista.filter(x => x.status === 204).length >= 20) return J({ fel: "max 20 beställningar per dygn - försök senare" }, 429);
      const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/actions/workflows/bris.yml/dispatches", { method: "POST",
        headers: { "Authorization": "Bearer " + env.GH_NYCKEL, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...UA },
        body: JSON.stringify({ ref: "main", inputs: { vad, dtg: modell === "bris" ? dtg : dtgIn, modell } }) });
      const tid = new Date().toISOString(), svar = r.status === 204 ? "" : (await r.text()).slice(0, 200);
      await env.DB.prepare("INSERT INTO bris_bestall (dtg, vad, tid, status) VALUES (?, ?, ?, ?)").bind(dtg, vad, tid, r.status).run();
      await env.DB.prepare("DELETE FROM bris_bestall WHERE tid < ?").bind(new Date(nu - 7 * 86400e3).toISOString()).run();
      await loggaHamtning(env.DB, "github", (modell === "bris" ? "Bris " : "") + vad + " " + dtg + (svar ? " || " + svar : ""), r.status, 0, Date.now() - nu);
      return r.status === 204 ? J({ status: "bestalld", tid, dtg }) : J({ fel: "GitHub svarade " + r.status, svar }, 502);
    }
    if (url.pathname === "/fjall/bestall") {
      // 3/12: Fjällvind - modellnivåer (tvärsnitt) för en ruta under byvindsgränsen, på beställning från sidan
      const ruta = (url.searchParams.get("ruta") || "").toLowerCase(), J = (o, s_) => new Response(JSON.stringify(o), { status: s_ || 200, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
      if (!/^[a-z]{3,6}$/.test(ruta)) return J({ fel: "ruta saknas" }, 400);
      if (!env.R2 || !env.DB || !env.GH_NYCKEL) return J({ fel: "inte konfigurerat" }, 503);
      const io = await env.R2.get("fjall/index.json"); if (!io) return J({ fel: "ingen fjälldata än" }, 404);
      const I = await io.json(), R = (I.rutor || []).find(r => r.id === ruta); if (!R) return J({ fel: "okänd ruta" }, 400);
      if (R.h) return J({ status: "finns" });
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS fjall_bestall (ruta TEXT, dtg TEXT, tid TEXT, status INTEGER)").run();
      const nu = Date.now(), nyss = await env.DB.prepare("SELECT tid FROM fjall_bestall WHERE ruta = ? AND dtg = ? AND tid > ? AND status = 204").bind(ruta, I.dtg, new Date(nu - 30 * 60e3).toISOString()).first();
      if (nyss) return J({ status: "bestalld", tid: nyss.tid });
      const dygn = await env.DB.prepare("SELECT COUNT(*) AS n FROM fjall_bestall WHERE tid > ? AND status = 204").bind(new Date(nu - 86400e3).toISOString()).first();
      if (dygn && dygn.n >= 30) return J({ fel: "max 30 beställningar per dygn - försök senare" }, 429);
      const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/actions/workflows/fjallvind.yml/dispatches", { method: "POST",
        headers: { "Authorization": "Bearer " + env.GH_NYCKEL, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...UA },
        body: JSON.stringify({ ref: "main", inputs: { ruta } }) });
      const tid = new Date().toISOString(), svar = r.status === 204 ? "" : (await r.text()).slice(0, 200);
      await env.DB.prepare("INSERT INTO fjall_bestall (ruta, dtg, tid, status) VALUES (?, ?, ?, ?)").bind(ruta, I.dtg, tid, r.status).run();
      await env.DB.prepare("DELETE FROM fjall_bestall WHERE tid < ?").bind(new Date(nu - 7 * 86400e3).toISOString()).run();
      await loggaHamtning(env.DB, "github", "Fjällvind " + ruta + " " + I.dtg + (svar ? " || " + svar : ""), r.status, 0, Date.now() - nu);
      return r.status === 204 ? J({ status: "bestalld", tid }) : J({ fel: "GitHub svarade " + r.status, svar }, 502);
    }
    if (url.pathname === "/klimat/bestall") {
      // 30/11: flera stationer (komma) i EN beställning - SMHI-nummer eller ICAO (METAR från Iowa)
      const lista = [...new Set((url.searchParams.get("st") || "").toUpperCase().split(",").map(x => x.trim()).filter(x => /^(\d{1,7}|[A-Z]{4}|[A-Z]{2}[A-Z0-9]{9}|F\d{5,7}|D\d{5}|N\d{2,6})$/.test(x))   /* 13/12: + utland (GHCN-id, F+fmisid, D+DMI-nr) */)].slice(0, 8), J = (o, s_) => new Response(JSON.stringify(o), { status: s_ || 200, headers: { ...cors, "Content-Type": "application/json" } });
      if (!lista.length) return J({ fel: "st saknas" }, 400);
      if (!env.R2 || !env.DB || !env.GH_NYCKEL) return J({ fel: "inte konfigurerat" }, 503);
      const saknas = []; for (const x of lista) if (!(await env.R2.head("klimat/" + x + "/meta.json"))) saknas.push(x);
      if (!saknas.length) return J({ status: "finns" });
      const st = saknas.join(",");
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS klimat_bestall (st TEXT, tid TEXT, status INTEGER)").run();
      const nu = Date.now(), nyss = await env.DB.prepare("SELECT tid FROM klimat_bestall WHERE st = ? AND tid > ? AND status = 204").bind(st, new Date(nu - 30 * 60e3).toISOString()).first();
      if (nyss) return J({ status: "bestalld", tid: nyss.tid });
      const dygn = await env.DB.prepare("SELECT COUNT(*) AS n FROM klimat_bestall WHERE tid > ? AND status = 204").bind(new Date(nu - 86400e3).toISOString()).first();
      if (dygn && dygn.n >= 30) return J({ fel: "max 30 beställningar per dygn - försök i morgon" }, 429);
      const r = await fetch("https://api.github.com/repos/" + GH_REPO + "/actions/workflows/klimat.yml/dispatches", { method: "POST",
        headers: { "Authorization": "Bearer " + env.GH_NYCKEL, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...UA },
        body: JSON.stringify({ ref: "main", inputs: { stationer: st } }) });
      const tid = new Date().toISOString(), svar = r.status === 204 ? "" : (await r.text()).slice(0, 200);
      await env.DB.prepare("INSERT INTO klimat_bestall (st, tid, status) VALUES (?, ?, ?)").bind(st, tid, r.status).run();
      if (env.DB) await loggaHamtning(env.DB, "github", "klimatarkiv station " + st + (svar ? " || " + svar : ""), r.status, 0, Date.now() - nu);
      return r.status === 204 ? J({ status: "bestalld", tid }) : J({ fel: "GitHub svarade " + r.status, svar }, 502);
    }

    if (url.pathname === "/obs" || url.pathname.startsWith("/obs/")) {
      const jsonSvar = (b, extra) => new Response(b, { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=300", ...(extra || {}) } });
      try {
        if (url.pathname === "/obs") {
          const ck = new Request("https://obs.cache/v1/senaste"); let sv = await caches.default.match(ck);
          if (!sv) { const d = await obsExt(env, await obsHamta(env)); sv = new Response(JSON.stringify(d), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } }); ctx.waitUntil(caches.default.put(ck, sv.clone())); }
          return jsonSvar(await sv.text());
        }
        if (url.pathname === "/obs/st") {
          const id = (url.searchParams.get("id") || "").replace(/[^0-9]/g, "").slice(0, 8); if (!id) return jsonSvar("{}", { "Cache-Control": "no-store" });
          const ck = new Request("https://obs.cache/v1/st/" + id); let sv = await caches.default.match(ck);
          if (!sv) {
            const ut = {}; await Promise.all(OBS_SERIE.map(async p => { try { const r = await fetch(SMHI_OBS + "/parameter/" + p + "/station/" + id + "/period/latest-day/data.json", { headers: UA });
              if (r.ok) { const j = await r.json(); ut[p] = (j.value || []).map(v => [v.date, v.value === null || v.value === "" ? null : +v.value, v.quality]); } } catch (e) {} }));
            sv = new Response(JSON.stringify({ id, serie: ut }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } }); ctx.waitUntil(caches.default.put(ck, sv.clone()));
          }
          return jsonSvar(await sv.text());
        }
        if (url.pathname === "/obs/metar") {
          const id = (url.searchParams.get("id") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4); if (id.length !== 4) return jsonSvar("[]", { "Cache-Control": "no-store" });
          const ck = new Request("https://obs.cache/v1/metar/" + id); let sv = await caches.default.match(ck);
          if (!sv) { const r = await fetch(AWC + "metar?ids=" + id + "&format=json&hours=24", { headers: UA }); const j = r.ok ? await r.json().catch(() => []) : [];
            sv = new Response(JSON.stringify((Array.isArray(j) ? j : []).map(obsMetar)), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } }); ctx.waitUntil(caches.default.put(ck, sv.clone())); }
          return jsonSvar(await sv.text());
        }
        if (url.pathname === "/obs/arkiv") {
          const t = (url.searchParams.get("t") || "").replace(/[^0-9]/g, ""); if (t.length !== 10 || !env.R2) return jsonSvar("{}", { "Cache-Control": "no-store" });
          const o = await env.R2.get("obs/" + t.slice(0, 4) + "/" + t.slice(4, 6) + "/" + t.slice(6, 8) + "/" + t.slice(8, 10) + ".json.gz");
          if (!o) return new Response("{}", { status: 404, headers: { ...cors, "Content-Type": "application/json" } });
          const txt = await new Response(o.body.pipeThrough(new DecompressionStream("gzip"))).text();
          let d; try { d = await obsExt(env, JSON.parse(txt)); } catch (e) { return jsonSvar(txt, { "Cache-Control": "public, max-age=3600" }); }   // 4/12: + DWD/LHMT ur GitHub-jobbet
          return jsonSvar(JSON.stringify(d), { "Cache-Control": "public, max-age=" + (Date.now() - d.t > 30 * 3600e3 ? 86400 : 1800) });
        }
        if (url.pathname === "/obs/arkivlista") {
          if (!env.R2) return jsonSvar("[]");
          const ut = []; for (let h = 0; h < 48; h++) { const d = new Date(Date.now() - h * 3600e3); const nyck = obsNyckel(d); if (await env.R2.head(nyck)) ut.push(nyck.slice(4, 17).replace(/\//g, "").replace(".js", "")); }
          return jsonSvar(JSON.stringify(ut), { "Cache-Control": "public, max-age=300" });
        }
      } catch (e) { return new Response(JSON.stringify({ fel: String(e) }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } }); }
      return new Response("{}", { status: 404, headers: { ...cors, "Content-Type": "application/json" } });
    }

    if (url.pathname === "/vvis" || url.pathname === "/vvis/historik") {
      if (!env.TRV_NYCKEL) return new Response("[]", { status: 503, headers: { ...cors, "Content-Type": "application/json" } });
      const ra = url.searchParams.get("ra") === "1", hist = url.pathname === "/vvis/historik";
      const sid = (url.searchParams.get("id") || "").replace(/[^0-9A-Za-z_-]/g, "").slice(0, 20), hh = [6, 24, 72].includes(+url.searchParams.get("h")) ? +url.searchParams.get("h") : 24;
      if (hist && !sid) return new Response("[]", { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
      const ck = new Request("https://vvis.cache/v2" + (hist ? "/h/" + sid + "/" + hh : "") + (ra ? "ra" : ""));
      let svar = await caches.default.match(ck);
      if (!svar) {
        const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
        const trv = async (typ, inre) => {   // en QUERY; nyaste schemat forst, aldre som reserv. -> [lista, fel]
          let fel = "";
          for (const [sv, ns] of [["2.1", "Road.WeatherInfo"], ["2", ""]]) {
            const kropp = '<REQUEST><LOGIN authenticationkey="' + esc(env.TRV_NYCKEL) + '"/><QUERY objecttype="' + typ + '"' +
              (ns ? ' namespace="' + ns + '"' : "") + ' schemaversion="' + sv + '">' + inre + '</QUERY></REQUEST>';
            const r = await fetch("https://api.trafikinfo.trafikverket.se/v2/data.json", { method: "POST", headers: { "Content-Type": "text/xml", ...UA }, body: kropp });
            const j = await r.json().catch(() => null);
            const res = j && j.RESPONSE && j.RESPONSE.RESULT && j.RESPONSE.RESULT[0];
            if (r.ok && res && !res.ERROR) return [Array.isArray(res[typ]) ? res[typ] : [], ""];
            fel += sv + ": " + r.status + " " + JSON.stringify(res && res.ERROR || j || "").slice(0, 200) + "; ";
          }
          return [null, fel];
        };
        const v = o => { const x = o && typeof o === "object" ? o.Value : o; return typeof x === "number" && isFinite(x) ? x : (typeof x === "string" && x !== "" && isFinite(x) ? +x : null); };
        const sedan = h => new Date(Date.now() - h * 3600e3).toISOString();
        let ut;
        if (hist) {
          const [js, fel] = await trv("WeatherObservation", '<FILTER><AND><EQ name="Measurepoint.Id" value="' + sid + '"/><GT name="Sample" value="' + sedan(hh) + '"/></AND></FILTER>' +
            (ra ? "" : ["Sample", "Measurepoint.Name", "Surface.Temperature", "Air.Temperature", "Air.Dewpoint", "Weather.Precipitation",
              "Aggregated5minutes.Precipitation", "Aggregated10minutes.Precipitation", "Aggregated30minutes.Precipitation"].map(x => "<INCLUDE>" + x + "</INCLUDE>").join("")));
          if (!js) return new Response(JSON.stringify({ fel }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
          if (ra) ut = js.slice(0, 3);
          else {
            const obs = js.map(o => {
              const a = o.Air || {}, y = o.Surface || {}, ag = o.Aggregated5minutes || o.Aggregated10minutes || o.Aggregated30minutes || null;   // matning var 5:e min -> 5-min-summan overlappar inte
              const p = o.Aggregated5minutes ? 5 : o.Aggregated10minutes ? 10 : o.Aggregated30minutes ? 30 : 0, pr = ag && ag.Precipitation || {};
              return { t: o.Sample || "", ty: v(y.Temperature), tl: v(a.Temperature), td: v(a.Dewpoint),
                r: v(pr.RainSum), s: v(pr.SnowSum && pr.SnowSum.WaterEquivalent), p, nb: (o.Weather && typeof o.Weather.Precipitation === "string") ? o.Weather.Precipitation : "" };
            }).filter(o => o.t).sort((a, b) => a.t < b.t ? -1 : 1);
            const mp = js.find(o => o.Measurepoint) || {};
            ut = { n: mp.Measurepoint && mp.Measurepoint.Name || "", obs };
          }
        } else {
          // stationerna + (parallellt) vilka som haft regn/sno senaste 3 h. Den andra fragan far misslyckas tyst.
          const [[js, fel], [vat]] = await Promise.all([
            trv("WeatherMeasurepoint", '<FILTER><EQ name="Deleted" value="false"/></FILTER>'),
            trv("WeatherObservation", '<FILTER><AND><GT name="Sample" value="' + sedan(3) + '"/><OR><EQ name="Aggregated30minutes.Precipitation.Rain" value="true"/>' +
              '<EQ name="Aggregated30minutes.Precipitation.Snow" value="true"/></OR></AND></FILTER><INCLUDE>Measurepoint.Id</INCLUDE><INCLUDE>Sample</INCLUDE>')]);
          if (!js) return new Response(JSON.stringify({ fel }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
          const senastVat = {};
          if (vat) for (const o of vat) { const id = o.Measurepoint && o.Measurepoint.Id; if (id && (!senastVat[id] || o.Sample > senastVat[id])) senastVat[id] = o.Sample; }
          ut = ra ? { mp: js.slice(0, 2), vat: vat ? vat.slice(0, 3) : "fel", nvat: vat ? vat.length : -1 } : js.map(m => {
            const g = String(m.Geometry && m.Geometry.WGS84 || "").match(/\(\s*([-\d.]+)\s+([-\d.]+)/);
            const o = m.Observation || {}, a = o.Air || {}, y = o.Surface || {}, w = Array.isArray(o.Wind) ? o.Wind[0] || {} : o.Wind || {};
            const a30 = o.Aggregated30minutes || {}, np = (o.Weather && o.Weather.Precipitation) || "";
            return { id: m.Id || "", n: m.Name || "", lat: g ? +g[2] : null, lon: g ? +g[1] : null, t: o.Sample || "",
              ty: v(y.Temperature), tl: v(a.Temperature), td: v(a.Dewpoint), rh: v(a.RelativeHumidity), s: v(a.VisibleDistance),
              v: v(w.Speed), vr: v(w.Direction), vb: v(a30.Wind && a30.Wind.SpeedMax),
              nb: typeof np === "string" ? np : "", mm: v(a30.Precipitation && a30.Precipitation.TotalWaterEquivalent),
              is: y.Ice === true, sn: y.Snow === true, va: y.Water === true, g: v(y.Grip), vt: senastVat[m.Id] || (vat ? "" : null) };
          }).filter(s => s.lat > 50 && isFinite(s.lon));
        }
        svar = new Response(JSON.stringify(ut), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } });
        ctx.waitUntil(caches.default.put(ck, svar.clone()));
        await raknaAnrop(env.DB, hist ? "vvis-hist" : "vvis");
      }
      const h = new Headers(svar.headers); for (const [k, x] of Object.entries(cors)) h.set(k, x);
      return new Response(svar.body, { headers: h });
    }

    // 11/12 (Jakob "Kor"): thg/<DTG>/<iy>_<ix>.json = forhamtade gitterpunkter (tid-hojd). Skrivs over med T + q i varv 2
    // -> ingen Cloudflare-cache (behandlas som index).
    // 11/12 (felrapport 7): kluster/<set>[_m|_g]_<nr>[.<tagg>].bin.gz - mönster/gradient-filerna (_m/_g) nekades förut av regexen,
    // så kartan behöll tryckmetodens isobarer när man bytte metod.
    // 12/12 (Jakob "Kör"): salt/index.json och salt/<ÅÅÅÅMMDD>.bin.gz = ytsalthalt (Copernicus Marine) till fartygsnedisningen.
    // 13/12 (Jakob "Kör"): lyft/index.json och lyft/<DTG>/(ifs|meps)_<i>.bin.gz = storskaligt lyft enligt Trenberth (verktyg/lyft.py).
    // NYTT 23/11: R2 - Sverigeoversikten fran GitHub-forhamtningen. GET /r2/ens/index.json, /r2/ens/<DTG>/index.json,
    // /r2/ens/<DTG>/<v>_<t>.bin.gz. Bara las, bara ens/. Cachas i Cloudflares cache (filerna andras aldrig: korningen
    // ligger i namnet; index.json 60 s). R2 ar aldrig publik - det har ar enda vagen in. 31/12: aven m0_<v>_<t>.bin.gz (bara medlem 0).
    const r2m = url.pathname.match(/^\/r2\/(dem\/topo\/(?:meta\.json|ov\.i16\.gz|cell\.i16\.gz|d_\d{1,2}_\d{1,2}\.i16\.gz)|(?:ens|qff|brand|led|bris|aifs|ifs|lyft)\/(?:index\.json|\d{8}T\d{2}(?:\d{2})?Z\/(?:index\.json|(?:m0_)?[a-z0-9]+_\d{1,2}\.bin\.gz))|thg\/\d{8}T\d{2}Z\/\d{1,4}_\d{1,4}\.json|vvmod\/senaste\.json|pol\/tle\.json|kluster\/(?:index\.json|[a-z]+(?:_[mg])?(?:_t)?_\d{1,2}(?:\.\d{14})?\.bin\.gz)|lagvader\/(?:index\.json|\d{8}T\d{2}Z_\d{4}\.bin\.gz)|sst\/(?:index\.json|\d{8}T\d{4}Z\.bin\.gz)|salt\/(?:index\.json|\d{8}\.bin\.gz)|sat\/(?:index\.json|\d{8}T\d{4}Z\/[a-z0-9]{2,8}\.bin\.gz)|fjall\/(?:index\.json|\d{8}T\d{2}Z\/[yh]_[a-z]{3,6}(?:_\d{1,2})?\.bin\.gz)|fall\/(?:index\.json|[a-z0-9-]{3,60}\/[A-Za-z0-9_.-]{1,80}\.(?:png|json|txt))|klimat\/(?:index\.json|(?:\d{1,7}|[A-Z]{4}|[A-Z]{2}[A-Z0-9]{9}|F\d{5,7}|D\d{5}|N\d{2,6})\/(?:meta\.json|p\d{1,3}\.bin\.gz)))$/);   // 30/11: + klimat/   // 28/11: + led/   // 24/11: + brand/   // 23/11 kvall: + qff/
    if (r2m) {
      if (!env.R2) return new Response("ingen R2", { status: 503, headers: cors });
      // 30/11: klimatarkivet byts manadsvis -> 1 h cache (inte "immutable" i Cloudflares cache)
      const klim = r2m[1].startsWith("klimat/"), idx = /(index|senaste|meta|tle)\.json$/.test(r2m[1]) || klim || r2m[1].startsWith("kluster/") || r2m[1].startsWith("thg/") || r2m[1].startsWith("fall/") || r2m[1].startsWith("lagvader/") || r2m[1] === "fjall/index.json" || r2m[1] === "sat/index.json" || r2m[1] === "sst/index.json" || r2m[1] === "salt/index.json"   /* 2/12: sparade fall fylls på under dagen */   /* 2/12: klusterfilerna skrivs över */   /* 1/12: + pol/tle.json (byts var 6:e h) */, ck = new Request("https://r2.cache/" + r2m[1] + (/^[a-z]$/.test(url.searchParams.get("m0") || "") ? "?m0=" + url.searchParams.get("m0") : ""))   /* 31/12: ?m0= ingår i cachenyckeln - filen skrivs om när medlem 0 fylls i, annars serverades den gamla (tom medlem 0) */;
      let svar = idx ? null : await caches.default.match(ck);
      if (!svar) {
        const o = await env.R2.get(r2m[1]); if (!o) return new Response("Finns inte", { status: 404, headers: cors });
        svar = new Response(o.body, { headers: { "Content-Type": /\.json$/.test(r2m[1]) ? "application/json" : /\.png$/.test(r2m[1]) ? "image/png" : /\.txt$/.test(r2m[1]) ? "text/plain; charset=utf-8" : "application/octet-stream", "Cache-Control": klim ? "public, max-age=3600" : idx ? "public, max-age=60" : "public, max-age=86400, immutable" } });
        if (!idx) ctx.waitUntil(caches.default.put(ck, svar.clone()));
      }
      const h = new Headers(svar.headers); for (const [k, v] of Object.entries(cors)) h.set(k, v);
      return new Response(svar.body, { status: svar.status, headers: h });
    }

    // Statistik: senaste 31 dagarna per typ (oppet) + senaste hamtningarna fran kallorna.
    // NYTT 21/11 kvall: listan med VAD som hamtats (omraden/punkter = spar av var folk tittar) kraver nyckeln
    // STAT_NYCKEL (hemlighet i Cloudflare), skickad i huvudet X-Mt-Nyckel. Utan nyckel: bara dagssiffror.
    if (url.pathname === "/statistik") {
      const ut = { dagar: [], senaste: [], detaljer: false };
      const ren = x => String(x || "").replace(/[^\x21-\x7e]/g, ""), ratt = ren(env.STAT_NYCKEL), given = ren(req.headers.get("X-Mt-Nyckel"));   // mellanslag/radbrytning runt nyckeln raknas inte
      const giltig = !!ratt && given === ratt;
      if (!ratt) ut.ingenNyckel = true;
      if (env.DB) {
        ut.dagar = (await env.DB.prepare("SELECT * FROM dag WHERE datum >= date('now', '-31 day') ORDER BY datum DESC, typ").all()).results;
        // 23/11: granser - GitHub Pages-trafik per dag och D1-databasens storlek
        try { ut.ghTrafik = (await env.DB.prepare("SELECT datum, kb, rapporter FROM gh_trafik WHERE datum >= date('now', '-62 day') ORDER BY datum DESC").all()).results; } catch (e) { ut.ghTrafik = []; }
        try { const r = await env.DB.prepare("SELECT 1").run(); ut.d1Byte = r.meta && r.meta.size_after; } catch (e) {}
        try { ut.thOppning = (await env.DB.prepare("SELECT kor, kalla, timme, vy, SUM(n) n FROM th_oppningar WHERE datum >= date('now', '-31 day') GROUP BY kor, kalla, timme, vy").all()).results; } catch (e) { ut.thOppning = []; }
        try { ut.flikar = (await env.DB.prepare("SELECT flik, enhet, app, SUM(n) n FROM flik_oppningar WHERE datum >= date('now', '-31 day') GROUP BY flik, enhet, app").all()).results; } catch (e) { ut.flikar = []; }   // 5/12
        // 28/12: besökare per anonym enhet (bara med nyckeln - visar ort)
        if (giltig) try { ut.besok = (await env.DB.prepare("SELECT id, MAX(enhet) enhet, MAX(app) app, group_concat(DISTINCT ort) orter, MAX(land) land, COUNT(*) dagar, SUM(n) oppn, MIN(forst) forst, MAX(senast) senast, group_concat(flikar, ' ') flikar FROM besok WHERE datum >= date('now', '-31 day') GROUP BY id ORDER BY MAX(senast) DESC LIMIT 200").all()).results; } catch (e) { ut.besok = []; }
        if (giltig) { ut.detaljer = true; ut.senaste = (await env.DB.prepare("SELECT tid, typ, vad, status, byte, ms FROM senaste ORDER BY id DESC LIMIT 200").all()).results; }
      }
      if (req.headers.get("X-Mt-Nyckel") && !giltig) ut.felnyckel = true;
      return new Response(JSON.stringify(ut), { headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }

    // Registret: /register?dtg=20261119T15Z[,20261119T12Z] -> det som just nu ligger i cachen for de korningarna
    if (url.pathname === "/register") {
      const dtgs = (url.searchParams.get("dtg") || "").split(",").filter(d => /^\d{8}T\d{2}Z$/.test(d)).slice(0, 4);
      let rader = [];
      if (env.DB && dtgs.length) rader = (await env.DB.prepare("SELECT typ, dtg, fil, fraga, var, t0, t1, st, m0, m1, y0, y1, x0, x1, s, byte FROM cachereg WHERE utgar > ? AND dtg IN (" + dtgs.map(() => "?").join(",") + ") ORDER BY id DESC LIMIT 3000").bind(Date.now(), ...dtgs).all()).results;
      return new Response(JSON.stringify(rader), { headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }

    let vidare;
    if (url.pathname === "/omraden") {
      const k = url.searchParams.get("k") || "";
      if (!OMR_TYPER.includes(k)) return new Response("Fel k", { status: 400, headers: cors });
      if (!ok) return new Response("Bara från metvyer.github.io", { status: 403, headers: cors });
      vidare = url.origin + "/omraden?k=" + k;
    } else if (url.pathname === "/varningar") {
      const t = url.searchParams.get("test") || "";
      if (t && !/^[1-5]$/.test(t)) return new Response("Fel test", { status: 400, headers: cors });
      if (!ok) return new Response("Bara från metvyer.github.io", { status: 403, headers: cors });
      vidare = url.origin + "/varningar" + (t ? "?test=" + t : "");
    } else if (url.pathname === "/imgw") {
      const pr = url.searchParams.get("params") || "";
      if (!/^(taf|metar|gamet|new_sigmet)$/.test(pr)) return new Response("Fel params", { status: 400, headers: cors });
      if (!ok) return new Response("Bara från metvyer.github.io", { status: 403, headers: cors });
      vidare = url.origin + "/imgw?params=" + pr;
    } else if (url.pathname === "/taf") {
      // TAF: /taf?ids=ESSA (1-20 ICAO-koder), senaste TAF per flygplats
      const ids = (url.searchParams.get("ids") || "").toUpperCase();
      if (!/^[A-Z0-9]{4}(,[A-Z0-9]{4}){0,19}$/.test(ids)) return new Response("Fel ids", { status: 400, headers: cors });
      if (!ok) return new Response("Bara från metvyer.github.io", { status: 403, headers: cors });
      // 23/11: &date=YYYYMMDD_HHMM -> TAF:en som var utgiven vid den tiden (aviationweather time=issue) = foregaende TAF vid AMD.
      // Historiskt svar andras inte - samma cachetid racker.
      const dt = url.searchParams.get("date") || "";
      if (dt && !/^\d{8}_\d{4}$/.test(dt)) return new Response("Fel date", { status: 400, headers: cors });
      vidare = url.origin + "/taf?ids=" + ids + "&format=json" + (dt ? "&time=issue&date=" + dt : "");
    } else if (url.pathname === "/metar") {
      const ids = (url.searchParams.get("ids") || "").toUpperCase(), h = +(url.searchParams.get("hours") || 6);
      if (!/^[A-Z0-9]{4}(,[A-Z0-9]{4}){0,19}$/.test(ids) || !(h >= 1 && h <= 24))
        return new Response("Fel ids/hours", { status: 400, headers: cors });
      if (!ok) return new Response("Bara från metvyer.github.io", { status: 403, headers: cors });
      // Samma ordning på parametrarna varje gång -> samma cache-nyckel
      vidare = url.origin + "/metar?ids=" + ids + "&format=json&hours=" + Math.round(h);
    } else {
      if (!TILLATEN_FIL.test(url.pathname)) return new Response("Inte tillåten sökväg", { status: 403, headers: cors });
      if (!ok) return new Response("Bara från metvyer.github.io", { status: 403, headers: cors });
      vidare = url.origin + url.pathname + url.search;
    }
    // 10/12: parvis tid-höjd - "&mtpar=jiji" tas bort (paret cachas utan den), cachen fylls per punkt efteråt (parFyll)
    let par = null; { const mp = vidare.match(/&mtpar=(\d)(\d)(\d)(\d)/); if (mp) { vidare = vidare.replace(mp[0], ""); if (/\/mepslatest\/meps_det/.test(vidare)) par = [[+mp[1], +mp[2]], [+mp[3], +mp[4]]]; } }
    // 21/11 kvall: sidans "osynliga" lage skickar mtdold=1 sist i adressen - tas bort innan cachen (samma cachenyckel)
    let dold = false;
    if (/[?&]mtdold=1$/.test(vidare)) { dold = true; vidare = vidare.replace(/[?&]mtdold=1$/, ""); }
    // 1/12: sidan skickar mtfornya=<n> sist (fore mtdold) nar ett cachat svar var avklippt (for fa varden) -
    // ny cachenyckel, sa Kalla hamtar pa nytt fran thredds. Parametern tas bort i Kalla innan fragan gar till thredds.
    if (/[?&]mtfornya=\d{1,13}$/.test(vidare) && !/^\/mepslatest\//.test(new URL(vidare).pathname)) vidare = vidare.replace(/[?&]mtfornya=\d{1,13}$/, "");

    // Räkna anropet (oavsett om cachen eller källan svarar)
    ctx.waitUntil(raknaAnrop(env.DB, typAv(new URL(vidare))));
    // Ren förfrågan utan webbläsarens huvuden -> alla kollegor delar samma cachade svar
    let svar;
    try { svar = await ctx.exports.Kalla.fetch(new Request(vidare, dold ? { headers: { "X-Mt-Dold": "1" } } : undefined)); }
    catch (e) { return new Response("Källan svarar inte", { status: 502, headers: cors }); }
    const hm = new Headers(svar.headers);
    for (const [k, v] of Object.entries(cors)) hm.set(k, v);
    hm.set("Cache-Control", "no-store");   // webbläsaren sparar själv i sin egen databas
    let kropp = svar.body;
    if (par && !dold && svar.status === 200 && kropp) { const [a, b] = kropp.tee(); kropp = a; ctx.waitUntil(parFyll(ctx, vidare, par, new Response(b).arrayBuffer())); }
    return new Response(kropp, { status: svar.status, headers: hm });
  }
};

// NYTT 23/11 kvall: ett realtidsrum per delning. WebSocket Hibernation - rummet sover mellan meddelandena (ingen kostnad
// for tid), varje anslutning bar sin roll i "attachment". Sandare (roll s) skickar vy/mus vidare till alla andra.
export class DelaRum extends DurableObject {
  async fetch(req) {
    const url = new URL(req.url), par = new WebSocketPair(), [klient, server] = Object.values(par);
    const roll = url.searchParams.get("roll") === "s" ? "s" : "t";
    this.ctx.acceptWebSocket(server, [roll]);
    server.serializeAttachment({ roll, namn: (url.searchParams.get("namn") || "").slice(0, 30) });
    this.status(null);
    return new Response(null, { status: 101, webSocket: klient });
  }
  // 23/11 kvall: hur manga sandare (roll s) ar uppkopplade - foljarna fragar tatt via D1 om ingen sandare har direktlanken
  status(utom) {
    const alla = this.ctx.getWebSockets().filter(w => w !== utom), n = alla.filter(w => (w.deserializeAttachment() || {}).roll === "s").length;
    const t = JSON.stringify({ typ: "status", sandare: n });
    for (const w of alla) { try { w.send(t); } catch (e) {} }
  }
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment() || {};
    if (a.roll !== "s" || typeof msg !== "string" || msg.length > 20000) return;
    let m; try { m = JSON.parse(msg); } catch (e) { return; }
    if (m.typ !== "vy" && m.typ !== "mus") return;
    const ut = JSON.stringify(m.typ === "mus" ? { typ: "mus", x: +m.x, y: +m.y, ut: !!m.ut, namn: a.namn } : { typ: "vy", vy: m.vy, namn: a.namn });
    for (const w of this.ctx.getWebSockets()) if (w !== ws) { try { w.send(ut); } catch (e) {} }
  }
  async webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, "hej"); } catch (e) {} this.status(ws); }
  async webSocketError(ws) { try { ws.close(1011, "fel"); } catch (e) {} this.status(ws); }
}

// ---- 17/12: Lantmäteriets höjd (HDB 50 m) ur R2 för /dem ----
// SWEREF 99 TM framåt (Gauss-Krüger, GRS80, Lantmäteriets formler)
function demTM(lat, lon) {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), n = f / (2 - f), ar = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64), k0 = 0.9996;
  const A = e2, B = (5 * e2 ** 2 - e2 ** 3) / 6, C = (104 * e2 ** 3 - 45 * e2 ** 4) / 120, D = 1237 * e2 ** 4 / 1260;
  const b1 = n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16 + 41 * n ** 4 / 180, b2 = 13 * n * n / 48 - 3 * n ** 3 / 5 + 557 * n ** 4 / 1440, b3 = 61 * n ** 3 / 240 - 103 * n ** 4 / 140, b4 = 49561 * n ** 4 / 161280;
  const p = lat * Math.PI / 180, dl = (lon - 15) * Math.PI / 180, s = Math.sin(p);
  const ps = p - s * Math.cos(p) * (A + B * s * s + C * s ** 4 + D * s ** 6), xi = Math.atan(Math.tan(ps) / Math.cos(dl)), et = Math.atanh(Math.cos(ps) * Math.sin(dl));
  const N = k0 * ar * (xi + b1 * Math.sin(2 * xi) * Math.cosh(2 * et) + b2 * Math.sin(4 * xi) * Math.cosh(4 * et) + b3 * Math.sin(6 * xi) * Math.cosh(6 * et) + b4 * Math.sin(8 * xi) * Math.cosh(8 * et));
  const E = k0 * ar * (et + b1 * Math.cos(2 * xi) * Math.sinh(2 * et) + b2 * Math.cos(4 * xi) * Math.sinh(4 * et) + b3 * Math.cos(6 * xi) * Math.sinh(6 * et) + b4 * Math.cos(8 * xi) * Math.sinh(8 * et)) + 500000;
  return [E, N];
}
const DEM_HUV = new Map(), DEM_RUT = new Map();   // per isolat: huvuden och upp till 300 rutor i minnet
async function demRuta(env, fil, k) {
  const nyck = fil + "#" + k; if (DEM_RUT.has(nyck)) return DEM_RUT.get(nyck);
  let h = DEM_HUV.get(fil);
  if (h === undefined) { const o = await env.R2.get(fil, { range: { offset: 0, length: 800 } }); h = o ? new Uint32Array((await o.arrayBuffer()).slice(0)) : null; DEM_HUV.set(fil, h); }
  let t = null;
  if (h && h[2 * k + 1]) {
    const o = await env.R2.get(fil, { range: { offset: h[2 * k], length: h[2 * k + 1] } });
    if (o) { const b = await new Response(o.body.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer(); t = new Int16Array(b); }
  }
  if (DEM_RUT.size > 300) DEM_RUT.delete(DEM_RUT.keys().next().value);
  DEM_RUT.set(nyck, t); return t;
}
// höjd i m (en decimal) eller null; bilinjär mellan 50 m-cellernas mittpunkter inom rutan, annars närmaste
async function demLM(env, lat, lon) {
  if (lat < 55 || lat > 69.2 || lon < 10.5 || lon > 24.3) return null;
  const [E, N] = demTM(lat, lon), nn = Math.floor(N / 1e5), ee = Math.floor(E / 1e5);
  const lx = (E - ee * 1e5) / 50 - 0.5, ly = (N - nn * 1e5) / 50 - 0.5;   // i cellenheter, 0 = första cellens mitt
  const tx = Math.min(9, Math.max(0, Math.floor((E - ee * 1e5) / 1e4))), ty = Math.min(9, Math.max(0, Math.floor((N - nn * 1e5) / 1e4)));
  const t = await demRuta(env, "dem/lm/" + nn + "_" + ee + ".bin", ty * 10 + tx); if (!t) return null;
  const cx = lx - tx * 200, cy = ly - ty * 200, v = (i, j) => (i < 0 || j < 0 || i > 199 || j > 199) ? -32768 : t[j * 200 + i];
  const i0 = Math.floor(cx), j0 = Math.floor(cy), fx = cx - i0, fy = cy - j0, q = [v(i0, j0), v(i0 + 1, j0), v(i0, j0 + 1), v(i0 + 1, j0 + 1)];
  if (q.every(x => x !== -32768)) return Math.round(((q[0] * (1 - fx) + q[1] * fx) * (1 - fy) + (q[2] * (1 - fx) + q[3] * fx) * fy)) / 10;
  const n_ = v(Math.round(cx), Math.round(cy)); return n_ === -32768 ? null : n_ / 10;
}
