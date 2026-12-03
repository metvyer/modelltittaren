// ljus.js - NYTT 1/12 kväll (Jakob "Kör"): fliken LJUS - sol, måne och ljusförhållanden.
// Sol- och månläge, upp/ner, skymningar (civil -6°, nautisk -12°, astronomisk -18°) och BMNT/BMCT/EECT/EENT räknas
// i webbläsaren med Astronomy Engine (lib/astronomy.min.js, MIT) - inget hämtas för det.
// Belysning på marken (lux, vågrät yta) är en UPPSKATTNING:
//   sol:  tabell över klar himmel mot solhöjd (400 lx vid solnedgång, 3,4 lx vid -6°, ca 0,008 lx vid -12°)
//   måne: 0,30 lx för fullmåne i zenit vid normal magnitud (-12,7), skalas med månens magnitud (fas + avstånd),
//         sin(höjd) och luftmassa (extinktion 0,2 mag/luftmassa)
//   natthimmel: stjärnljus + luftsken 0,002 lx (klart), 0,0001 lx (mulet)
//   moln (valfritt, MEPS): T = 1 - 0,75·N^3,4 (Kasten-Czeplak), låga moln dämpar mer; SCT ger nästan klart men ojämnt
//   snö (valfritt, MEPS snötäcke): under moln studsar ljuset mellan snö och moln -> upp till ca x1,8 vid mulet
// Spilljus från samhällen är INTE med (Falchi-atlasen avvaktar Jakobs beslut, se planfilen).
const LJ_KLASS = [[1e-3, "#0b1026", "mycket mörkt"], [1e-2, "#1e2a5a", "mörkt (stjärnljus)"], [0.1, "#34478f", "svagt månljus"], [1, "#6d83c9", "månsken / djup skymning"],
  [10, "#a78bfa", "skymning"], [100, "#f4a261", "ljus skymning"], [1000, "#f6d365", "gryning / mörk dag"], [1e9, null, "dag"]];
const LJ_S = 12;   // kartans rutnät: var 12:e MEPS-ruta (30 km)
// 1/12 kväll (Jakob): NASA Black Marble (VIIRS, ljus från marken, 2016) som informationslager att tända - var
// ljuskällorna finns, ingen lux-beräkning. GIBS WMS (samma tjänst som polära satellitbilder), svart görs genomskinligt.
const LJ_BM = ["VIIRS_Black_Marble", "VIIRS_CityLights_2012"];
let LJ = { stral: lasa("mt:ljusStral") === "ja", stralSerie: new Map(), terr: lasa("mt:ljusTerr") !== "nej", bm: lasa("mt:ljusBM") === "ja", t: Math.round(Date.now() / 600e3) * 600e3, punkt: null, hojd: +(lasa("mt:ljusHojd") || 0) || 0, moln: lasa("mt:ljusMoln") === "ja", sno: lasa("mt:ljusSno") !== "nej",
  korning: null, falt: new Map(), serie: new Map(), ll: null, nyckel: "" };
const ljPa = () => typeof lage !== "undefined" && lage === "ljus";
const LJ_RAD = Math.PI / 180;

// ---------- astronomi ----------
function ljGeo(d) {   // geocentriska ra/dec (av datum) för sol och måne + månens magnitud
  const A = Astronomy, T = A.MakeTime(d), R = A.Rotation_EQJ_EQD(T);
  const s = A.EquatorFromVector(A.RotateVector(R, A.GeoVector(A.Body.Sun, T, true)));
  const m = A.EquatorFromVector(A.RotateVector(R, A.GeoMoon(T)));
  const il = A.Illumination(A.Body.Moon, T);
  return { gast: A.SiderealTime(T), sRa: s.ra, sDec: s.dec, mRa: m.ra, mDec: m.dec, mDist: m.dist * 149597870.7, mMag: il.mag, fas: il.phase_fraction };
}
function ljHojd(g, lat, lon, ra, dec) {   // höjd (grader) ur timvinkel
  const H = (g.gast * 15 + lon - ra * 15) * LJ_RAD, f = lat * LJ_RAD, d = dec * LJ_RAD;
  return Math.asin(Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H)) / LJ_RAD;
}
const LJ_SOL = [[-18, -5], [-15, -3.3], [-12, -2.1], [-9, -0.9], [-6, 0.53], [-4, 1.3], [-2, 2.0], [0, 2.6], [2, 3.15], [5, 3.6], [10, 4.0], [20, 4.4], [30, 4.65], [45, 4.88], [60, 5.0], [90, 5.05]];
function ljSolLux(h) {
  if (h <= -18) return 0; if (h >= 90) return 10 ** 5.05;
  for (let i = 1; i < LJ_SOL.length; i++) if (h <= LJ_SOL[i][0]) { const [a, la] = LJ_SOL[i - 1], [b, lb] = LJ_SOL[i]; return 10 ** (la + (lb - la) * (h - a) / (b - a)); }
  return 0;
}
function ljManeLux(h, mag) {
  if (h <= -0.8) return 0;
  const hh = Math.max(h, 0.5), X = 1 / (Math.sin(hh * LJ_RAD) + 0.50572 * (hh + 6.07995) ** -1.6364);   // Kasten-Young
  return 0.30 * 10 ** (-0.4 * (mag + 12.7)) * Math.sin(hh * LJ_RAD) * 10 ** (-0.4 * 0.2 * (X - 1)) * (h < 0 ? (h + 0.8) / 0.8 : 1);
}
// belysning: {klart, lux} där lux tar hänsyn till moln/snö om de finns (N, Nl 0-1; sno true/false)
function ljLux(hs, hm, mag, N, Nl, sno, kS = 1, kM = 1) {   // kS/kM < 1 = sol/måne bakom berg
  const sol = ljSolLux(hs) * kS, mane = ljManeLux(hm, mag) * kM, klart = sol + mane + 0.002;
  if (N === undefined || !isFinite(N)) return { klart, lux: klart };
  const T = (1 - 0.75 * N ** 3.4) * (1 - 0.4 * (isFinite(Nl) ? Nl : 0) ** 2);
  const golv = 0.002 * (1 - 0.95 * N * N), snoF = sno ? 1 + 0.8 * N : 1;
  return { klart, lux: ((sol + mane) * T + golv) * snoF };
}
const ljKlass = lux => LJ_KLASS.findIndex(k => lux < k[0]);
const ljLuxTxt = v => v >= 1000 ? Math.round(v / 1000) + " klx" : v >= 10 ? Math.round(v) + " lx" : v >= 1 ? v.toFixed(1).replace(".", ",") + " lx" : v >= 0.001 ? (v * 1000).toFixed(v >= 0.01 ? 0 : 1).replace(".", ",") + " mlx" : (v * 1e6).toFixed(0) + " µlx";

// ---------- MEPS moln/snö ----------
async function ljKorning() {
  if (LJ.korning && Date.now() - LJ.korning.koll < 10 * 60e3) return LJ.korning;
  const k = typeof sokKorning === "function" ? await sokKorning() : null;
  if (k) LJ.korning = { dtg: k.dtg, nt: k.nt, t0: dtgDatum(k.dtg).getTime(), koll: Date.now() };
  return LJ.korning;
}
async function ljHamtaVar(dtg, fraga, n) {
  let res = await hamta(BAS + FIL(dtg) + ".dods?" + enc(fraga), true, true), raa = null;
  if (res.st === 200 && res.buf) raa = lasDods(res.buf, n);
  if (!raa) { res = await hamta(BAS + FIL(dtg) + ".ascii?" + enc(fraga)); if (res.st !== 200) throw new Error("svar " + res.st); const d = tolka(res.txt); raa = d[fraga.split("[")[0]]; }
  if (!raa || raa.length < n) throw new Error("oväntat svar"); return raa;
}
const ljO = () => { const y1 = Math.floor((KY - 1) / LJ_S) * LJ_S, x1 = Math.floor((KX - 1) / LJ_S) * LJ_S; return { x0: 0, y0: 0, s: LJ_S, nx: x1 / LJ_S + 1, ny: y1 / LJ_S + 1, y1, x1 }; };
const ljFrac = v => v > 1.5 ? v / 100 : v;
async function ljFaltMoln(t) {   // {N, Nl, sno} på kartans rutnät för timindex t
  const K = LJ.korning, k = K.dtg + ":" + t; if (LJ.falt.has(k)) return LJ.falt.get(k);
  const o = ljO(), n = o.nx * o.ny, rum = "[" + t + ":1:" + t + "][0][0:" + o.s + ":" + o.y1 + "][0:" + o.s + ":" + o.x1 + "]";
  const [N, Nl, S] = await Promise.all(["cloud_area_fraction", "low_type_cloud_area_fraction", "liquid_water_content_of_surface_snow"].map(v => ljHamtaVar(K.dtg, v + rum, n).catch(() => null)));
  if (!N) throw new Error("moln kunde inte hämtas");
  const ut = { N: Float32Array.from(N, ljFrac), Nl: Nl ? Float32Array.from(Nl, ljFrac) : null, S: S ? Float32Array.from(S) : null };
  LJ.falt.set(k, ut); if (LJ.falt.size > 30) LJ.falt.delete(LJ.falt.keys().next().value); return ut;
}
async function ljSerieMoln(lat, lon) {   // hela körningen i punkten: N, Nl per timme + snö vid start
  const K = LJ.korning, r = typeof ruta === "function" ? ruta(lat, lon) : null; if (!r) return null;
  const k = K.dtg + ":" + r.iy + ":" + r.ix; if (LJ.serie.has(k)) return LJ.serie.get(k);
  const rum = "[0:1:" + (K.nt - 1) + "][0][" + r.iy + "][" + r.ix + "]";
  const [N, Nl, S] = await Promise.all([ljHamtaVar(K.dtg, "cloud_area_fraction" + rum, K.nt), ljHamtaVar(K.dtg, "low_type_cloud_area_fraction" + rum, K.nt).catch(() => null),
    ljHamtaVar(K.dtg, "liquid_water_content_of_surface_snow" + rum, K.nt).catch(() => null)]);
  const ut = { N: Array.from(N, ljFrac), Nl: Nl ? Array.from(Nl, ljFrac) : null, S: S ? Array.from(S) : null };
  LJ.serie.set(k, ut); if (LJ.serie.size > 20) LJ.serie.delete(LJ.serie.keys().next().value); return ut;
}
const ljTidIndex = t => { const K = LJ.korning; if (!K) return -1; const i = Math.round((t - K.t0) / 3600e3); return i >= 0 && i < K.nt ? i : -1; };

// ---------- Black Marble ----------
async function ljBlackMarble() {
  const g = $("kLjusBM"); if (!g) return;
  if (!ljPa() || !LJ.bm || typeof obsGibs !== "function") { g.textContent = ""; LJ.bmNyck = ""; return; }
  const vy = obsVy(); if (LJ.bmNyck === vy.nyckel && g.childNodes.length) return;
  LJ.bmNyck = vy.nyckel; const nyck = vy.nyckel;
  for (const lager of LJ_BM) {
    try {
      const { url, proj } = obsGibs(lager, lager.includes("2012") ? "2012-01-01" : "2016-01-01", vy), im = await obsLaddaBild(url), c = obsVrid(im, proj, vy); if (!c) continue;
      const cx = c.getContext("2d"), d = cx.getImageData(0, 0, c.width, c.height), px = d.data; let ljus = 0;
      for (let i = 0; i < px.length; i += 4) { const v = Math.max(px[i], px[i + 1], px[i + 2]); if (v < 45 || px[i + 3] === 0) { px[i + 3] = 0; continue; } ljus++; px[i + 3] = Math.min(255, (v - 45) * 2.2); }
      if (!ljus) continue; cx.putImageData(d, 0, 0);
      if (LJ.bmNyck !== nyck || !LJ.bm || !ljPa()) return;
      g.textContent = ""; g.appendChild(el("image", { href: c.toDataURL(), x: vy.x, y: vy.y, width: vy.w, height: vy.h, preserveAspectRatio: "none" }));
      $("ljBMInfo").textContent = "Black Marble: NASA (VIIRS " + (lager.includes("2012") ? "2012" : "2016") + "), ljus från marken – inte beräknad belysning.";
      return;
    } catch (e) {}
  }
  $("ljBMInfo").textContent = "Black Marble kunde inte hämtas från NASA just nu.";
}

// ---------- kartan ----------
async function ljRitaKarta() {
  const g = $("kLjus"); if (!g || !ljPa()) return;
  const o = ljO(), n = o.nx * o.ny;
  if (!LJ.ll) { LJ.ll = { lat: new Float32Array(n), lon: new Float32Array(n) }; for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const p = franRuta(x * o.s, y * o.s); LJ.ll.lat[y * o.nx + x] = p.lat; LJ.ll.lon[y * o.nx + x] = p.lon; } }
  const t = LJ.t, geo = ljGeo(new Date(t));
  let M = null, molnTxt = "";
  if (LJ.moln) {
    ljStatus("Hämtar moln ur MEPS …");
    try { const K = await ljKorning(); const ti = K ? ljTidIndex(t) : -1;
      if (ti < 0) molnTxt = " · moln: tiden ligger utanför senaste MEPS-körningen – klar himmel visas";
      else { M = await ljFaltMoln(ti); molnTxt = " · moln: MEPS " + K.dtg.slice(6, 8) + "/" + (+K.dtg.slice(4, 6)) + " " + K.dtg.slice(9, 11) + "Z +" + ti + " h" + (LJ.sno && M.S ? ", snö" : ""); } }
    catch (e) { molnTxt = " · moln kunde inte hämtas (" + e.message + ") – klar himmel visas"; }
    if (LJ.t !== t || !ljPa()) return;
  }
  const hs = new Float32Array(n), hm = new Float32Array(n), cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny;
  const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data, rgb = LJ_KLASS.map(k => k[1] ? [parseInt(k[1].slice(1, 3), 16), parseInt(k[1].slice(3, 5), 16), parseInt(k[1].slice(5, 7), 16)] : null);
  for (let j = 0; j < n; j++) {
    const la = LJ.ll.lat[j], lo = LJ.ll.lon[j]; hs[j] = ljHojd(geo, la, lo, geo.sRa, geo.sDec);
    const hg = ljHojd(geo, la, lo, geo.mRa, geo.mDec); hm[j] = hg - 57.3 * Math.asin(6378 / geo.mDist) * Math.cos(hg * LJ_RAD);   // topocentrisk (parallax)
    const L = ljLux(hs[j], hm[j], geo.mMag, M ? M.N[j] : undefined, M && M.Nl ? M.Nl[j] : 0, !!(M && LJ.sno && M.S && M.S[j] >= 1)), k = ljKlass(L.lux), c = rgb[k];
    if (!c) continue; const y = Math.floor(j / o.nx), x = j % o.nx, q = ((o.ny - 1 - y) * o.nx + x) * 4; px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; px[q + 3] = 150;
  }
  cx.putImageData(img, 0, 0);
  g.textContent = "";
  g.appendChild(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none", style: "image-rendering:auto" }));
  // linjer: solen upp/ner, civil, nautisk, astronomisk; månen upp/ner
  LJ.et = [];
  for (const [v, farg, streck, text] of [[-0.833, "#f59e0b", "", "sol ↑↓"], [-6, "#fb923c", "7 4", "−6°"], [-12, "#c084fc", "4 4", "−12°"], [-18, "#94a3b8", "2 4", "−18°"]]) {
    const dd = isoSegment(hs, o, v); if (!dd) continue;
    g.appendChild(el("path", { d: dd, fill: "none", stroke: farg, "stroke-width": 2, "stroke-dasharray": streck, "vector-effect": "non-scaling-stroke" })); LJ.et.push({ d: dd, text, farg }); }
  const dm = isoSegment(hm, o, 0); if (dm) { g.appendChild(el("path", { d: dm, fill: "none", stroke: "#e2e8f0", "stroke-width": 1.6, "stroke-dasharray": "1 3", "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" })); LJ.et.push({ d: dm, text: "måne ↑↓", farg: "#64748b" }); }
  ljEtiketter();
  LJ.hs = hs; LJ.hm = hm; LJ.M = M; LJ.geo = geo;
  ljPunktMark();
  $("kartTidLjus").textContent = "Ljus " + ljTid(t) + " · måne " + Math.round(geo.fas * 100) + " % belyst";
  ljStatus(ljTid(t) + molnTxt);
}
function ljEtiketter() {
  const g = $("kLjus"); if (!g || !LJ.et || typeof isoKantEtiketter !== "function") return;
  g.querySelectorAll(".ljEt").forEach(e => e.remove());
  for (const f of new Set(LJ.et.map(e => e.farg))) isoKantEtiketter(g, LJ.et.filter(e => e.farg === f), f, "ljEt");
}
function ljPunktMark() {
  const g = $("kLjus"); if (!g || !LJ.punkt) return; g.querySelectorAll(".ljPkt").forEach(e => e.remove());
  const f = rutaF(LJ.punkt.lat, LJ.punkt.lon), r = vb.w / 90;
  g.appendChild(el("circle", { class: "ljPkt", cx: f.fx, cy: KY - 1 - f.fy, r, fill: "none", stroke: "#fde047", "stroke-width": 2.5, "vector-effect": "non-scaling-stroke" }));
}
function ljTips(e) {
  if (!LJ.hs) return false;
  const p = kartPunkt(e), ll = franRuta(p.x, KY - 1 - p.y), o = ljO(), x = Math.round(p.x / o.s), y = Math.round((KY - 1 - p.y) / o.s);
  const g = LJ.geo, hs = ljHojd(g, ll.lat, ll.lon, g.sRa, g.sDec), hg = ljHojd(g, ll.lat, ll.lon, g.mRa, g.mDec), hm = hg - 57.3 * Math.asin(6378 / g.mDist) * Math.cos(hg * LJ_RAD);
  const j = x >= 0 && y >= 0 && x < o.nx && y < o.ny ? y * o.nx + x : -1, M = LJ.M;
  const L = ljLux(hs, hm, g.mMag, M && j >= 0 ? M.N[j] : undefined, M && M.Nl && j >= 0 ? M.Nl[j] : 0, !!(M && LJ.sno && M.S && j >= 0 && M.S[j] >= 1));
  let t = "<b>Ljus " + ljTid(LJ.t) + "</b><br>Solen " + hs.toFixed(1).replace(".", ",") + "° (" + ljFas(hs) + ") · månen " + hm.toFixed(1).replace(".", ",") + "°<br>Belysning " + ljLuxTxt(L.lux) + " (" + LJ_KLASS[ljKlass(L.lux)][2] + ")";
  if (M && j >= 0) t += "<br>Moln " + Math.round(M.N[j] * 8) + "/8" + (M.Nl ? ", låga " + Math.round(M.Nl[j] * 8) + "/8" : "") + (M.S ? " · snö " + (M.S[j] >= 1 ? "ja" : "nej") : "") + " · klart vore " + ljLuxTxt(L.klart) + (M.N[j] > 0.25 && M.N[j] < 0.75 ? "<br>Ojämnt: glugg/skugga ger mer eller mindre" : "");
  visaKTips(t, e.clientX + 14, e.clientY + 14, true); return true;
}
const ljFas = h => h > -0.833 ? "dag" : h > -6 ? "civil skymning" : h > -12 ? "nautisk skymning" : h > -18 ? "astronomisk skymning" : "natt";
const ljTid = t => { const d = new Date(t); return ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + "Z"; };
const ljKl = d => d ? p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + "Z" : "–";
const ljLok = d => d ? d.toLocaleTimeString("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit" }) : "";
function ljStatus(t) { const s = $("ljStatus"); if (s) s.textContent = t; }

// ---------- terrängskugga (1/12 kväll, Jakob): horisont ur modellterrängen (2,5 km) för punkten ----------
// För var 2:a grad i bäring går vi utåt 150 km (steg 1,25 km) och tar största höjdvinkeln till terrängen, med jordens
// krökning och normal refraktion (k = 0,13). 2,5 km-terrängen är grov: smala dalar och närliggande branter syns inte.
function ljHorisont(lat, lon, h0) {
  const f = rutaF(lat, lon), gam = Math.sin(63.3 * LJ_RAD) * (lon - 15), R = 6371000, ut = new Float32Array(180).fill(-90);
  for (let i = 0; i < 180; i++) {
    const a = (i * 2 - gam) * LJ_RAD, sx = Math.sin(a), sy = Math.cos(a); let mx = -90;
    for (let d = 1250; d <= 150000; d += 1250) {
      const h = terrH(f.fx + sx * d / 2500, f.fy + sy * d / 2500); if (!isFinite(h)) break;
      const v = Math.atan2(h - h0 - d * d / (2 * R) * (1 - 0.13), d) / LJ_RAD; if (v > mx) mx = v;
    }
    ut[i] = mx;
  }
  return ut;
}
const ljHz = (hz, az) => { if (!hz) return -90; const x = ((az % 360) + 360) % 360 / 2, i = Math.floor(x) % 180, j = (i + 1) % 180, t = x - Math.floor(x); return hz[i] * (1 - t) + hz[j] * t; };
// skymd av berg: direkt sol/måne bort, kvar blir himmelsljuset (grov andel)
const ljSkymd = (hz, alt, az) => !!hz && alt > -0.8 && alt < ljHz(hz, az) && ljHz(hz, az) > 0.3;

// ---------- punkten: tabell + kurva ----------
async function ljPunkt() {
  if (!ljPa() || !LJ.punkt) return;
  const A = Astronomy, { lat, lon } = LJ.punkt;
  if (LJ.terr && typeof terrLadda === "function") await terrLadda();
  const th = typeof terrVid === "function" ? terrVid(lat, lon).h : NaN, hMsl = (isFinite(th) ? th : 0) + LJ.hojd;
  const obs = new A.Observer(lat, lon, hMsl), d0 = new Date(Math.floor(LJ.t / 86400e3) * 86400e3);
  const s = (fn) => { try { const r = fn(); return r ? r.date : null; } catch (e) { return null; } };
  const R = {
    upp: s(() => A.SearchRiseSet(A.Body.Sun, obs, +1, d0, 1, LJ.hojd)), ner: s(() => A.SearchRiseSet(A.Body.Sun, obs, -1, d0, 1, LJ.hojd)),
    bmct: s(() => A.SearchAltitude(A.Body.Sun, obs, +1, d0, 1, -6)), bmnt: s(() => A.SearchAltitude(A.Body.Sun, obs, +1, d0, 1, -12)), bmat: s(() => A.SearchAltitude(A.Body.Sun, obs, +1, d0, 1, -18)),
    eect: s(() => A.SearchAltitude(A.Body.Sun, obs, -1, d0, 1, -6)), eent: s(() => A.SearchAltitude(A.Body.Sun, obs, -1, d0, 1, -12)), eeat: s(() => A.SearchAltitude(A.Body.Sun, obs, -1, d0, 1, -18)),
    mupp: s(() => A.SearchRiseSet(A.Body.Moon, obs, +1, d0, 1, LJ.hojd)), mner: s(() => A.SearchRiseSet(A.Body.Moon, obs, -1, d0, 1, LJ.hojd)),
    middag: s(() => A.SearchHourAngle(A.Body.Sun, obs, 0, d0, +1).time) };
  const hor = (b, d) => { const e = A.Equator(b, d, obs, true, true); return A.Horizon(d, obs, e.ra, e.dec, "normal"); };
  const nu = new Date(LJ.t), sh = hor(A.Body.Sun, nu), mh = hor(A.Body.Moon, nu), il = A.Illumination(A.Body.Moon, nu), fasv = A.MoonPhase(nu);
  const smax = R.middag ? hor(A.Body.Sun, R.middag).altitude : NaN;
  const hz = LJ.terr && isFinite(th) ? ljHorisont(lat, lon, hMsl) : null; LJ.hz = hz;
  // tider då solen/månen är över terränghorisonten (2-min-steg över UTC-dygnet)
  const over = b => { if (!hz) return null; const iv = []; let start = null;
    for (let t = +d0; t <= +d0 + 86400e3; t += 120e3) { const h = hor(b, new Date(t)), upp = h.altitude > Math.max(ljHz(hz, h.azimuth), -0.833);
      if (upp && start === null) start = t; if (!upp && start !== null) { iv.push([start, t]); start = null; } }
    if (start !== null) iv.push([start, +d0 + 86400e3]); return iv; };
  const ivS = over(A.Body.Sun), ivM = over(A.Body.Moon), hzMax = hz ? Math.max(...hz) : NaN, hzAz = hz ? hz.indexOf(Math.max(...hz)) * 2 : 0;
  const ivTxt = iv => !iv ? "" : !iv.length ? "inte alls" : iv.map(([a, b]) => ljKl(new Date(a)) + "–" + ljKl(new Date(b))).join(", ");
  // moln i punkten
  let serie = null, K = null, molnTxt = "";
  if (LJ.moln) { try { K = await ljKorning(); serie = K ? await ljSerieMoln(lat, lon) : null; } catch (e) { molnTxt = "moln kunde inte hämtas (" + e.message + ")"; } }
  const molnVid = t => { if (!serie || !K) return null; const i = Math.round((t - K.t0) / 3600e3); if (i < 0 || i >= K.nt) return null; return { N: serie.N[i], Nl: serie.Nl ? serie.Nl[i] : 0, sno: !!(LJ.sno && serie.S && serie.S[Math.min(i, serie.S.length - 1)] >= 1) }; };
  const mv = molnVid(LJ.t), skS = ljSkymd(hz, sh.altitude, sh.azimuth), skM = ljSkymd(hz, mh.altitude, mh.azimuth);
  const L = ljLux(sh.altitude, mh.altitude, il.mag, mv ? mv.N : undefined, mv ? mv.Nl : 0, mv ? mv.sno : false, skS ? 0.3 : 1, skM ? 0.15 : 1);
  const rad = (a, b, c) => "<tr><td>" + a + "</td><td><b>" + b + "</b></td><td class='dim'>" + (c || "") + "</td></tr>";
  const kl = d => d ? ljKl(d) + " <span class='dim'>(" + ljLok(d) + ")</span>" : "–";
  const dagTxt = R.upp && R.ner ? Math.floor((R.ner - R.upp) / 3600e3) + " h " + Math.round(((R.ner - R.upp) % 3600e3) / 60e3) + " min" : smax > 0 ? "midnattssol" : "solen går inte upp (polarnatt)";
  const fasNamn = fasv < 10 || fasv > 350 ? "nymåne" : fasv < 170 ? "växande" : fasv < 190 ? "fullmåne" : "avtagande";
  let h = "<div class='ljRub'>" + lat.toFixed(3) + "N " + lon.toFixed(3) + "E · " + d0.getUTCDate() + "/" + (d0.getUTCMonth() + 1) + " (UTC-dygn)" + (isFinite(th) ? " · modellterräng " + Math.round(th) + " m" : "") + (LJ.hojd ? " + " + LJ.hojd + " m över marken" : "") + "</div>";
  h += "<table class='ljTab'><tbody>" +
    rad("Astronomisk gryning (−18°)", kl(R.bmat)) + rad("BMNT – nautisk gryning (−12°)", kl(R.bmnt)) + rad("BMCT – civil gryning (−6°)", kl(R.bmct)) +
    rad("Soluppgång", kl(R.upp), LJ.hojd ? "med horisontsänkning för " + LJ.hojd + " m" : "") + rad("Solen högst", kl(R.middag), isFinite(smax) ? smax.toFixed(1).replace(".", ",") + "°" : "") +
    rad("Solnedgång", kl(R.ner)) + rad("EECT – civil skymning slut (−6°)", kl(R.eect)) + rad("EENT – nautisk skymning slut (−12°)", kl(R.eent)) + rad("Astronomisk skymning slut (−18°)", kl(R.eeat)) +
    rad("Dagslängd", dagTxt) +
    (hz ? rad("Solen över bergen", ivTxt(ivS), "terrängskugga, horisont högst " + hzMax.toFixed(1).replace(".", ",") + "° mot " + hzAz + "°") : "") +
    rad("Månen upp", kl(R.mupp)) + rad("Månen ner", kl(R.mner)) + rad("Månfas", Math.round(il.phase_fraction * 100) + " % belyst", fasNamn) +
    (hz ? rad("Månen över bergen", ivTxt(ivM), "") : "") +
    "</tbody></table>";
  h += "<div class='ljRub'>Vid " + ljTid(LJ.t) + "</div><table class='ljTab'><tbody>" +
    rad("Solen", sh.altitude.toFixed(1).replace(".", ",") + "° höjd, bäring " + Math.round(sh.azimuth) + "°", ljFas(sh.altitude) + (skS ? " – bakom berg" : "")) +
    rad("Månen", mh.altitude.toFixed(1).replace(".", ",") + "° höjd, bäring " + Math.round(mh.azimuth) + "°", (mh.altitude > 0 ? "över horisonten" : "under horisonten") + (skM ? " – bakom berg" : "")) +
    rad("Belysning klart", ljLuxTxt(L.klart), LJ_KLASS[ljKlass(L.klart)][2]) +
    (mv ? rad("Belysning med moln", ljLuxTxt(L.lux), "moln " + Math.round(mv.N * 8) + "/8, låga " + Math.round(mv.Nl * 8) + "/8" + (mv.sno ? ", snö" : "") + (mv.N > 0.25 && mv.N < 0.75 ? " – ojämnt" : "")) : (LJ.moln ? rad("Moln", molnTxt || "utanför MEPS-körningen", "") : "")) +
    "</tbody></table>";
  $("ljTabell").innerHTML = h;
  ljKurva(obs, molnVid, hz);
  ljHorisontBild(obs, hz, d0, sh, mh);
  ljStralning(lat, lon, obs);
}
function ljKurva(obs, molnVid, hz) {
  const A = Astronomy, W = 620, H = 200, m = { v: 44, h: 8, o: 10, n: 24 }, t0 = LJ.t - 12 * 3600e3, t1 = LJ.t + 12 * 3600e3, lg0 = -4, lg1 = 5;
  const X = t => m.v + (t - t0) / (t1 - t0) * (W - m.v - m.h), Y = lux => H - m.n - (Math.log10(Math.max(lux, 1e-4)) - lg0) / (lg1 - lg0) * (H - m.o - m.n);
  const p = [], q = [], fas = [];
  for (let t = t0; t <= t1; t += 600e3) {
    const d = new Date(t), es = A.Equator(A.Body.Sun, d, obs, true, true), em = A.Equator(A.Body.Moon, d, obs, true, true);
    const HS = A.Horizon(d, obs, es.ra, es.dec, "normal"), HM = A.Horizon(d, obs, em.ra, em.dec, "normal"), hs = HS.altitude, hm = HM.altitude, mag = A.Illumination(A.Body.Moon, d).mag;
    const mv = molnVid(t), L = ljLux(hs, hm, mag, mv ? mv.N : undefined, mv ? mv.Nl : 0, mv ? mv.sno : false, ljSkymd(hz, hs, HS.azimuth) ? 0.3 : 1, ljSkymd(hz, hm, HM.azimuth) ? 0.15 : 1);
    p.push([X(t), Y(L.klart)]); if (mv) q.push([X(t), Y(L.lux)]); fas.push([t, hs]);
  }
  let s = "<svg viewBox='0 0 " + W + " " + H + "' class='ljKurva' role='img' aria-label='Belysning genom dygnet'>";
  // bakgrund per skymningsfas
  const fFarg = h => h > -0.833 ? "#fef9c3" : h > -6 ? "#fde68a" : h > -12 ? "#c7d2fe" : h > -18 ? "#a5b4fc" : "#818cf8";
  for (let i = 0; i < fas.length - 1; i++) s += "<rect x='" + X(fas[i][0]).toFixed(1) + "' y='" + m.o + "' width='" + (X(fas[i + 1][0]) - X(fas[i][0]) + 0.5).toFixed(1) + "' height='" + (H - m.o - m.n) + "' fill='" + fFarg(fas[i][1]) + "' opacity='0.45'/>";
  for (let lg = lg0; lg <= lg1; lg++) { const y = Y(10 ** lg); s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + y + "' y2='" + y + "' stroke='#94a3b8' stroke-width='0.5'/><text x='" + (m.v - 4) + "' y='" + (y + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + ljLuxTxt(10 ** lg) + "</text>"; }
  for (let t = Math.ceil(t0 / 3600e3) * 3600e3; t <= t1; t += 3600e3) { const x = X(t), hh = new Date(t).getUTCHours(); if (hh % 3) continue;
    s += "<line x1='" + x + "' x2='" + x + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#94a3b8' stroke-width='0.5'/><text x='" + x + "' y='" + (H - m.n + 12) + "' font-size='9' text-anchor='middle' fill='#475569'>" + p2(hh) + "Z</text>"; }
  const linje = (pp, farg, br, str) => "<polyline points='" + pp.map(a => a[0].toFixed(1) + "," + a[1].toFixed(1)).join(" ") + "' fill='none' stroke='" + farg + "' stroke-width='" + br + "'" + (str ? " stroke-dasharray='" + str + "'" : "") + "/>";
  s += linje(p, q.length ? "#64748b" : "#1d4ed8", q.length ? 1.2 : 2, q.length ? "4 3" : "");
  if (q.length) s += linje(q, "#1d4ed8", 2);
  s += "<line x1='" + X(LJ.t) + "' x2='" + X(LJ.t) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#dc2626' stroke-width='1.5'/>";
  s += "</svg><div class='dim' style='font-size:12px'>Belysning på vågrät mark (logaritmisk skala), ±12 h runt vald tid. " + (q.length ? "Blå = med MEPS-moln" + (LJ.sno ? " och snö" : "") + ", streckad = klar himmel." : "Klar himmel" + (LJ.moln ? " (moln saknas för de här timmarna)" : "") + ".") + " Bakgrund: dag, civil, nautisk, astronomisk skymning, natt." + (hz ? " Terrängskugga inräknad (sol/måne bakom berg: bara himmelsljus kvar)." : "") + "</div>";
  $("ljKurva").innerHTML = s;
}

// horisontbild: terrängens siluett (bäring 0-360) med solens och månens bana under UTC-dygnet
function ljHorisontBild(obs, hz, d0, sh, mh) {
  const ruta = $("ljHorisont"); if (!ruta) return;
  if (!hz) { ruta.innerHTML = LJ.terr ? "<div class='dim' style='font-size:12px'>Terrängskugga: modellterrängen saknas här.</div>" : ""; return; }
  const A = Astronomy, W = 620, H = 160, m = { v: 34, h: 8, o: 8, n: 22 }, hmax = Math.max(12, Math.ceil(Math.max(...hz) + 3)), hmin = -3;
  const X = az => m.v + az / 360 * (W - m.v - m.h), Y = h => H - m.n - (Math.max(hmin, Math.min(hmax, h)) - hmin) / (hmax - hmin) * (H - m.o - m.n);
  let s = "<svg viewBox='0 0 " + W + " " + H + "' class='ljKurva' role='img' aria-label='Horisont och sol- och månbana'>";
  s += "<rect x='" + m.v + "' y='" + m.o + "' width='" + (W - m.v - m.h) + "' height='" + (Y(0) - m.o) + "' fill='#e0f2fe'/>";
  let pts = X(0) + "," + Y(hmin); for (let i = 0; i <= 180; i++) pts += " " + X(i * 2).toFixed(1) + "," + Y(hz[i % 180]).toFixed(1); pts += " " + X(360) + "," + Y(hmin);
  s += "<polygon points='" + pts + "' fill='#78716c' opacity='0.85'/>";
  s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y(0) + "' y2='" + Y(0) + "' stroke='#1e293b' stroke-width='0.8'/>";
  for (let h = 0; h <= hmax; h += hmax > 20 ? 10 : 5) s += "<text x='" + (m.v - 4) + "' y='" + (Y(h) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + h + "°</text>";
  for (const [az, n] of [[0, "N"], [90, "Ö"], [180, "S"], [270, "V"], [360, "N"]]) s += "<text x='" + X(az) + "' y='" + (H - m.n + 13) + "' font-size='10' text-anchor='middle' fill='#475569'>" + n + "</text>";
  // banan ritas för ±12 h runt vald tid (inte UTC-dygnet, som klöv passager över midnatt); en passage som pågår vid fönstrets kant
  // följs tills kroppen går under hmin (högst 6 h extra), och vid N (0/360°) delas linjen med interpolerade kantpunkter
  const tm = LJ.t || +d0 + 43200e3, f0 = tm - 12 * 3600e3, f1 = tm + 12 * 3600e3;
  const bana = (b, farg) => { const segs = [], inne = new Set(); let seg = null, fore = null, pass = 0;
    const pos = t => { const d = new Date(t), e = A.Equator(b, d, obs, true, true), h = A.Horizon(d, obs, e.ra, e.dec, "normal"); return [h.azimuth, h.altitude]; };
    for (let t = f0 - 6 * 3600e3; t <= f1 + 6 * 3600e3; t += 300e3) { const p = pos(t);
      if (p[1] < hmin) { if (seg) segs.push(seg); seg = null; fore = p; continue; }
      if (!seg) { pass++; seg = { p: [], id: pass }; }
      else if (Math.abs(p[0] - fore[0]) > 180) { const upp = fore[0] > p[0], a1 = p[0] + (upp ? 360 : -360), k = ((upp ? 360 : 0) - fore[0]) / (a1 - fore[0]), hk = fore[1] + k * (p[1] - fore[1]);
        seg.p.push([upp ? 360 : 0, hk]); segs.push(seg); seg = { p: [[upp ? 0 : 360, hk]], id: pass }; }
      seg.p.push(p); if (t >= f0 && t <= f1) inne.add(pass); fore = p; }
    if (seg) segs.push(seg);
    return segs.filter(q => inne.has(q.id) && q.p.length > 1).map(q => "<polyline points='" + q.p.map(a => X(a[0]).toFixed(1) + "," + Y(a[1]).toFixed(1)).join(" ") + "' fill='none' stroke='" + farg + "' stroke-width='2'/>").join(""); };
  s += bana(A.Body.Sun, "#f59e0b") + bana(A.Body.Moon, "#64748b");
  if (sh.altitude >= hmin) s += "<circle cx='" + X(sh.azimuth) + "' cy='" + Y(sh.altitude) + "' r='5' fill='#f59e0b' stroke='#fff'/>";
  if (mh.altitude >= hmin) s += "<circle cx='" + X(mh.azimuth) + "' cy='" + Y(mh.altitude) + "' r='5' fill='#cbd5e1' stroke='#334155'/>";
  s += "</svg><div class='dim' style='font-size:12px'>Horisont ur modellterrängen (2,5 km, 150 km ut) med solens (orange) och månens (grå) bana ±12 h runt vald tid (hela pågående passager); prickarna = vald tid. Grov: smala dalar och branter nära punkten syns inte.</div>";
  ruta.innerHTML = s;
}

// ---------- flik och kontroller ----------

// ---------- STRÅLNING (3/12 Jakob "Kör") ----------
// Solinstrålning mot vågrät yta över UTC-dygnet. Teoretisk vid klar himmel (Haurwitz: 1098·sin h·e^(−0,059/sin h) W/m²)
// för valt datum och jämförelsedatumen 21/3, 21/6, 21/9, 21/12 - ingen hänsyn till moln eller bergsskugga.
// Med knappen Strålning (MEPS, senaste körningen, punkten): global strålning (kortvåg ner), netto kortvåg + netto långvåg
// = nettostrålning, och samma netto vid klar himmel. Timmedel ur ackumulerade fält (J/m² -> W/m²), ritas mitt i timmen.
// Nollgenomgångar för nettot interpoleras mellan timmedlen (ca ±15 min).
const LJ_STRAL_V = ["integral_of_surface_downwelling_shortwave_flux_in_air_wrt_time", "integral_of_surface_net_downward_shortwave_flux_wrt_time",
  "integral_of_surface_net_downward_longwave_flux_wrt_time", "integral_of_surface_net_downward_shortwave_flux_wrt_time_assuming_clear_sky",
  "integral_of_surface_net_downward_longwave_flux_wrt_time_assuming_clear_sky"];
const ljHaurwitz = h => { const s = Math.sin(h * LJ_RAD); return s > 0.01 ? 1098 * s * Math.exp(-0.059 / s) : 0; };
async function ljStralSerie(lat, lon) {
  const K = await ljKorning(); if (!K) throw new Error("ingen MEPS-körning hittad");
  const r = typeof ruta === "function" ? ruta(lat, lon) : null; if (!r) throw new Error("punkten ligger utanför MEPS");
  const k = K.dtg + ":" + r.iy + ":" + r.ix; if (LJ.stralSerie.has(k)) return LJ.stralSerie.get(k);
  const rum = "[0:1:" + (K.nt - 1) + "][0][" + r.iy + "][" + r.ix + "]";
  const [SWd, SWn, LWn, SWnk, LWnk] = await Promise.all(LJ_STRAL_V.map((v, i) => ljHamtaVar(K.dtg, v + rum, K.nt).catch(e => { if (i < 3) throw e; return null; })));
  const tim = a => { if (!a) return null; const o = []; for (let i = 1; i < a.length; i++) o.push((a[i] - a[i - 1]) / 3600); return o; };
  const ut = { t0: K.t0, dtg: K.dtg, sw: tim(SWd), nsw: tim(SWn), nlw: tim(LWn), nswk: tim(SWnk), nlwk: tim(LWnk) };   // index i = timmen t0+i .. t0+i+1
  ut.net = ut.nsw.map((v, i) => v + ut.nlw[i]); ut.netk = ut.nswk && ut.nlwk ? ut.nswk.map((v, i) => v + ut.nlwk[i]) : null;
  LJ.stralSerie.set(k, ut); if (LJ.stralSerie.size > 10) LJ.stralSerie.delete(LJ.stralSerie.keys().next().value); return ut;
}
// nollgenomgångar i en serie [[t, v], ...] -> [{t, upp}] (upp = blir positiv)
function ljNoll(p) { const ut = []; for (let i = 1; i < p.length; i++) { const [ta, a] = p[i - 1], [tb, b] = p[i]; if (!isFinite(a) || !isFinite(b)) continue;
  if (((a < 0 && b >= 0) || (a >= 0 && b < 0)) && Math.max(Math.abs(a), Math.abs(b)) >= 5) ut.push({ t: ta + (tb - ta) * (-a) / (b - a), upp: b >= 0 }); } return ut; }   // < 5 W/m² runt noll = brus
async function ljStralning(lat, lon, obs) {
  const box = $("ljStral"); if (!box) return; const A = Astronomy, d0 = Math.floor(LJ.t / 86400e3) * 86400e3, ar = new Date(LJ.t).getUTCFullYear();
  const W = 680, H = 300, m = { v: 46, h: 12, o: 14, n: 30 };
  let S = null, fel = "";
  if (LJ.stral) { box.innerHTML = "<div class='dim'>Hämtar strålning ur MEPS …</div>"; try { S = await ljStralSerie(lat, lon); } catch (e) { fel = e.message; } }
  // teoretiska kurvor (var 10:e minut)
  const teori = dag => { const p = []; for (let t = dag; t <= dag + 86400e3; t += 600e3) { const d = new Date(t), e = A.Equator(A.Body.Sun, d, obs, true, true), h = A.Horizon(d, obs, e.ra, e.dec, "normal"); p.push([(t - dag) / 3600e3, ljHaurwitz(h.altitude)]); } return p; };
  const jmf = [[Date.UTC(ar, 2, 21), "21/3 · 21/9"], [Date.UTC(ar, 5, 21), "21/6"], [Date.UTC(ar, 8, 21), ""], [Date.UTC(ar, 11, 21), "21/12"]];
  const valdT = teori(d0), jmfT = jmf.map(([d, n]) => [teori(d), n]);
  // modellens dygn: upp till tre UTC-dygn från vald dag (eller från körningens start om vald dag ligger före)
  const FARG = ["#dc2626", "#2563eb", "#16a34a"], dagar = [];
  if (S) { const start = Math.max(d0, Math.floor(S.t0 / 86400e3) * 86400e3);
    for (let k = 0; k < 3; k++) { const dag = start + k * 86400e3, sw = [], net = [], netk = [];
      S.sw.forEach((v, i) => { const tm = S.t0 + (i + 0.5) * 3600e3; if (tm < dag || tm > dag + 86400e3) return; const x = (tm - dag) / 3600e3; sw.push([x, v]); net.push([x, S.net[i]]); if (S.netk) netk.push([x, S.netk[i]]); });
      if (sw.length >= 3) dagar.push({ dag, sw, net, netk, farg: FARG[k] }); } }
  // skala: "dag" = modellen och valt datum fyller diagrammet (jämförelsekurvorna klipps), "ar" = alla jämförelsedatum syns hela
  const helAr = LJ.stralSkala === "ar" || !dagar.length;
  let ymax = Math.max(...valdT.map(p => p[1]), ...(helAr ? jmfT.flatMap(([p]) => p.map(q => q[1])) : []), ...dagar.flatMap(d => d.sw.map(q => q[1])), 100) * (helAr ? 1 : 1.15);
  ymax = Math.ceil(ymax / 100) * 100; let ymin = Math.min(0, ...dagar.flatMap(d => d.net.map(q => q[1]))); ymin = Math.floor(ymin / 50) * 50;
  const X = x => m.v + x / 24 * (W - m.v - m.h), Y = v => H - m.n - (v - ymin) / (ymax - ymin) * (H - m.o - m.n);
  const lin = (p, f, b, dash) => p.length > 1 ? "<polyline points='" + p.map(([x, v]) => X(x).toFixed(1) + "," + Y(v).toFixed(1)).join(" ") + "' fill='none' stroke='" + f + "' stroke-width='" + b + "'" + (dash ? " stroke-dasharray='" + dash + "'" : "") + "/>" : "";
  let s = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;max-width:720px;display:block' role='img' aria-label='Solinstrålning över dygnet'><defs><clipPath id='ljStrKlipp'><rect x='" + m.v + "' y='" + m.o + "' width='" + (W - m.v - m.h) + "' height='" + (H - m.o - m.n) + "'/></clipPath></defs>";
  const steg = ymax - ymin > 600 ? 200 : 100;
  for (let v = Math.ceil(ymin / steg) * steg; v <= ymax; v += steg) s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y(v) + "' y2='" + Y(v) + "' stroke='" + (v ? "#e2e8f0" : "#475569") + "' stroke-width='" + (v ? 0.7 : 1.2) + "'/><text x='" + (m.v - 4) + "' y='" + (Y(v) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + v + "</text>";
  for (let h = 0; h <= 24; h += 3) s += "<line x1='" + X(h) + "' x2='" + X(h) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#f1f5f9' stroke-width='0.7'/><text x='" + X(h) + "' y='" + (H - m.n + 12) + "' font-size='9' text-anchor='middle' fill='#475569'>" + p2(h) + "Z</text>";
  s += "<g clip-path='url(#ljStrKlipp)'>";
  for (const [p, n] of jmfT) { s += lin(p, "#94a3b8", 1); const mx = p.reduce((b, q) => q[1] > b[1] ? q : b, [0, 0]); if (n && mx[1] > 5 && mx[1] < ymax * 0.97) s += "<text x='" + X(mx[0]) + "' y='" + (Y(mx[1]) - 3) + "' font-size='9' text-anchor='middle' fill='#64748b'>" + n + "</text>"; }
  s += "</g>" + lin(valdT, "#0f172a", 1.6, "2 3");
  for (const d of dagar) { s += lin(d.sw, d.farg, 2) + lin(d.net, d.farg, 1.6, "6 3");
    for (const z of ljNoll(d.net)) s += "<circle cx='" + X(z.t) + "' cy='" + Y(0) + "' r='4' fill='" + (z.upp ? "#fff" : d.farg) + "' stroke='" + d.farg + "' stroke-width='1.6'/>"; }
  s += "<text x='" + (m.v + 4) + "' y='" + (m.o + 8) + "' font-size='10' fill='#475569'>W/m²</text><text x='" + (W / 2) + "' y='" + (H - 4) + "' font-size='10' text-anchor='middle' fill='#475569'>UTC-dygnet</text></svg>";
  // text
  const kl = t => { const h = Math.floor(t), mi = Math.round((t - h) * 60); return p2(mi === 60 ? h + 1 : h) + ":" + p2(mi === 60 ? 0 : mi) + "Z"; };
  const nollTxt = p => { const z = ljNoll(p); if (!z.length) return p.every(q => q[1] < 0) ? "negativ hela dygnet" : "positiv hela dygnet";
    return z.map(q => (q.upp ? "blir positiv " : "blir negativ ") + kl(q.t)).join(", "); };
  const dTxt = t => { const d = new Date(t); return VECKODAG[d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1); };
  const mj = p => { let e = 0; for (let i = 1; i < p.length; i++) e += (p[i][1] + p[i - 1][1]) / 2 * (p[i][0] - p[i - 1][0]) * 3600; return (e / 1e6).toFixed(1).replace(".", ","); };
  let t = "<div class='ljRub'>Solinstrålning mot vågrät yta" + (dagar.length ? " <button class='sek liten' id='ljStrSkala' style='margin-left:8px'>" + (helAr ? "Skala: hela året" : "Skala: dygnen") + "</button>" : "") + "</div>" + s + "<div class='dim' style='font-size:12px'>";
  t += "<span style='color:#0f172a'>┄</span> teoretisk vid klar himmel för valt datum " + dTxt(d0) + " (" + mj(valdT) + " MJ/m² per dygn) · <span style='color:#94a3b8'>━</span> samma för 21/3, 21/6, 21/9 och 21/12. Ingen hänsyn till moln, dis eller bergsskugga.";
  if (dagar.length) t += "<br>MEPS " + S.dtg + ": heldragen = global strålning (solinstrålning med moln), streckad = nettostrålning (netto kortvåg + netto långvåg). Ringar = nettot blir positivt, fyllda = blir negativt.";
  t += "</div>";
  if (dagar.length) { t += "<table class='ljTab'><tbody>" + dagar.map(d => { const a = d.sw[0][0] - 0.5, b = d.sw[d.sw.length - 1][0] + 0.5, del = a > 0.6 || b < 23.4;
    return "<tr><td><span style='color:" + d.farg + "'>━</span> " + dTxt(d.dag) + (del ? " <span class='dim'>(" + p2(Math.round(a)) + "–" + p2(Math.round(b)) + "Z)</span>" : "") + "</td><td>" + (del ? "<span class='dim'>delvis dygn – ingen dygnssumma</span>" : "global <b>" + mj(d.sw) + " MJ/m²</b>, netto " + mj(d.net) + " MJ/m²") + "</td><td>nettot " + nollTxt(d.net) +
      (d.netk && d.netk.length ? "<span class='dim'> · klar himmel: " + nollTxt(d.netk) + "</span>" : "") + "</td></tr>"; }).join("") + "</tbody></table>";
    t += "<div class='dim' style='font-size:12px'>Nettostrålningen är kortvåg in minus reflekterad (snö reflekterar mycket) plus långvåg in från moln och luft minus utstrålning från marken. När den blir negativ på eftermiddagen tar avkylningen över. Timmedel – tiderna är ungefärliga (±15 min).</div>"; }
  else if (LJ.stral) t += "<div class='dim'>" + (fel ? "Strålningen kunde inte hämtas: " + fel : "Vald dag ligger utanför senaste MEPS-körningen (ca 2,5 dygn framåt) – bara teoretiska kurvor.") + "</div>";
  else t += "<div class='dim' style='font-size:12px'>Tryck <b>Strålning</b> för modellens instrålning med moln och nettostrålningen de närmaste dygnen.</div>";
  box.innerHTML = t;
  const sk = $("ljStrSkala"); if (sk) sk.addEventListener("click", () => { LJ.stralSkala = helAr ? "dag" : "ar"; ljStralning(lat, lon, obs); });
}

function ljusLage(nytt) {
  const pa = nytt === "ljus", v = $("vyLjus"); if (!v) return; v.hidden = !pa; $("flikLjus").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("ljus", pa);
  const kt = $("kartTidLjus"); if (kt) kt.hidden = !pa;
  if (!pa) { const g = $("kLjus"); if (g) g.textContent = ""; const b = $("kLjusBM"); if (b) b.textContent = ""; LJ.bmNyck = ""; LJ.hs = null; return; }
  $("underrubrik").textContent = "Ljus · sol, måne, skymning och uppskattad belysning (moln och snö ur MEPS som tillval)";
  if (!LJ.punkt) { const la = parseFloat(($("lat").value || "").replace(",", ".")), lo = parseFloat(($("lon").value || "").replace(",", ".")); LJ.punkt = isFinite(la) && isFinite(lo) ? { lat: la, lon: lo } : { lat: 59.86, lon: 17.64 }; }
  ljTidFalt(); ljRitaKarta(); ljPunkt(); ljBlackMarble();
}
function ljTidFalt() { const d = new Date(LJ.t); $("ljDatum").value = d.toISOString().slice(0, 10); $("ljKl").value = p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()); $("ljLokal").textContent = "= " + d.toLocaleString("sv-SE", { timeZone: "Europe/Stockholm", weekday: "short", hour: "2-digit", minute: "2-digit" }) + " svensk tid"; }
function ljSattTid(t) { LJ.t = Math.round(t / 600e3) * 600e3; ljTidFalt(); clearTimeout(LJ.tim); LJ.tim = setTimeout(() => { ljRitaKarta(); ljPunkt(); }, 120); }
function ljKartKlick(e) { const p = kartPunkt(e), ll = franRuta(p.x, KY - 1 - p.y); LJ.punkt = { lat: ll.lat, lon: ll.lon }; ljPunktMark(); ljPunkt(); }
(function ljusInit() {
  if (!$("flikLjus")) return;
  $("flikLjus").addEventListener("click", () => bytLage("ljus"));
  const steg = { ljM1h: -3600e3, ljP1h: 3600e3, ljM10: -600e3, ljP10: 600e3, ljM1d: -86400e3, ljP1d: 86400e3 };
  for (const [id, d] of Object.entries(steg)) $(id).addEventListener("click", () => ljSattTid(LJ.t + d));
  $("ljNu").addEventListener("click", () => ljSattTid(Date.now()));
  const las = () => { const d = $("ljDatum").value, k = $("ljKl").value || "00:00"; if (!d) return; const t = Date.parse(d + "T" + k + ":00Z"); if (isFinite(t)) ljSattTid(t); };
  $("ljDatum").addEventListener("change", las); $("ljKl").addEventListener("change", las);
  const kn = (id, falt, nyckel) => { const b = $(id); b.setAttribute("aria-pressed", String(LJ[falt]));
    b.addEventListener("click", () => { LJ[falt] = !LJ[falt]; lagra(nyckel, LJ[falt] ? "ja" : "nej"); b.setAttribute("aria-pressed", String(LJ[falt])); ljRitaKarta(); ljPunkt(); }); };
  kn("ljMoln", "moln", "mt:ljusMoln"); kn("ljStralKn", "stral", "mt:ljusStral"); kn("ljSno", "sno", "mt:ljusSno"); kn("ljTerr", "terr", "mt:ljusTerr");
  const bm = $("ljBM"); bm.setAttribute("aria-pressed", String(LJ.bm));
  bm.addEventListener("click", () => { LJ.bm = !LJ.bm; lagra("mt:ljusBM", LJ.bm ? "ja" : "nej"); bm.setAttribute("aria-pressed", String(LJ.bm)); LJ.bmNyck = ""; if (!LJ.bm) $("ljBMInfo").textContent = ""; ljBlackMarble(); });
  const hj = $("ljHojd"); hj.value = LJ.hojd || ""; hj.addEventListener("change", () => { LJ.hojd = Math.max(0, Math.min(9000, +hj.value.replace(",", ".") || 0)); lagra("mt:ljusHojd", String(LJ.hojd)); ljPunkt(); });
  $("ljSkala").innerHTML = LJ_KLASS.map((k, i) => k[1] ? "<span style='background:" + k[1] + ";color:" + (i < 4 ? "#fff" : "#111") + "'>" + (i ? "≥ " + ljLuxTxt(LJ_KLASS[i - 1][0]) : "< 1 mlx") + "</span>" : "").join("") + " <span class='dim'>ofärgat = dag (≥ 1 klx)</span>";
  const svg = $("karta"); if (svg) new MutationObserver(() => { if (!ljPa()) return; clearTimeout(LJ.etT); LJ.etT = setTimeout(() => { ljEtiketter(); ljPunktMark(); }, 80); clearTimeout(LJ.bmT); LJ.bmT = setTimeout(ljBlackMarble, 700); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
})();
