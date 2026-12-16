// ===================================================================
//  BÄSTA MEDLEM (NYTT 16/12, Jakob "Kör") - Favoriter, raderna Byvind, Sikt och Molnbas
// ===================================================================
// Knappen "Bästa medlem": du ritar ett område (som med Rita, klicka på första punkten eller Enter = klart). Sidan jämför
// varje medlem i den förhämtade ensemblen med observationerna i området de timmar där körningen redan har hunnit
// observeras (högst de 3 senaste), och visar den medlem som legat närmast.
//  - Observationer: SMHI:s stationer och METAR (mellanservern /obs och /obs/arkiv), för sikt även VViS (vägväder,
//    halv vikt - mäter vid vägen och kan vara lokal). Byvind: bara stationer som rapporterat by (METAR utan G räknas inte).
//  - Avstånd: för varje station används den rutan inom ca 10 km som stämmer bäst med observationen (en medlem som har
//    dimfältet några km fel ska inte straffas dubbelt).
//  - Fel UTAN tröskel (standard): sikt och molnbas som förhållande (ln obs/modell, tak 10 km resp. 5000 ft, golv 50),
//    byvind i kt. Snittet över stationer och timmar. MED tröskel: andel fall där medlemmen och observationen hamnar på
//    olika sidor om vald tröskel.
//  - Visningen: medlemmen visas som vanlig enskild medlem (Visa = Medlem N). Raden ovanför kartan visar poäng, tvåan
//    och snittet för alla medlemmar; stationerna markeras gröna (medlemmen nära) eller röda.
// Allt räknas i webbläsaren - inget nytt hämtas från met.no.
const BM_OBS = "https://modelltittaren.metvyer.workers.dev/obs";
const BM = (() => { let o = {}; try { o = JSON.parse(lasa("mt:bast") || "{}"); } catch (e) {}
  return { pa: false, v: null, omr: Array.isArray(o.omr) && o.omr.length >= 3 ? o.omr : null, trosk: o.trosk === true, ritar: false, res: null, kor: 0, info: false }; })();
const bmSpara = () => lagra("mt:bast", JSON.stringify({ omr: BM.omr, trosk: BM.trosk }));
const BM_NAMN = { by: "byvind", sikt: "sikt", bas: "molnbas" };

// ---------- knappar i Favoriter ----------
function bmKnappar() {
  for (const [v, id] of [["by", "favBy"], ["sikt", "favSikt"], ["bas", "favBas"]]) {
    const box = $(id); if (!box || box.querySelector("[data-bast]")) continue;
    const b = document.createElement("button"); b.className = "sek liten"; b.dataset.bast = v; b.textContent = "Bästa medlem";
    b.title = "Rita ett område – sidan visar den medlem vars " + BM_NAMN[v] + " stämt bäst med observationerna där de senaste timmarna";
    const ens = box.querySelector("button[data-ens]"); if (ens) ens.after(b); else box.appendChild(b);
    b.addEventListener("click", () => bmStart(v));
  }
  bmMarkera();
}
function bmMarkera() { document.querySelectorAll("#favPanel button[data-bast]").forEach(b => b.setAttribute("aria-pressed", String(BM.pa && b.dataset.bast === BM.v))); }

// ---------- raden ovanför kartan ----------
function bmRad(text, klass) {
  const r = $("bastRad"); if (!r) return;
  r.hidden = !BM.pa; if (!BM.pa) return;
  r.textContent = "";
  if (klass === "snurr") { const sp = document.createElement("span"); sp.className = "bmSnurr"; r.appendChild(sp); }
  const t = document.createElement("span"); t.className = "bmText" + (klass ? " " + klass : ""); t.textContent = text || ""; r.appendChild(t);
  const knapp = (txt, tit, fn, pressed) => { const b = document.createElement("button"); b.type = "button"; b.className = "sek liten"; b.textContent = txt; b.title = tit;
    if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed)); b.addEventListener("click", fn); r.appendChild(b); return b; };
  if (!BM.ritar) {
    knapp(BM.omr ? "Rita nytt område" : "Rita område", "Klicka punkt för punkt på kartan, klicka på första punkten igen (eller Enter) när du är klar", bmRita);
    if (BM.omr) knapp("Kartan som syns", "Släpp det ritade området och räkna på det som syns i kartan (zooma först)", () => { BM.omr = null; bmSpara(); bmKor(); });
    const slutna = typeof RIT !== "undefined" ? RIT.linjer.map((L, i) => ({ L, i })).filter(o => o.L.sluten && o.L.p.length >= 3) : [];
    if (slutna.length) { const s = document.createElement("select"); s.className = "liten"; s.title = "Använd ett område du ritat med ✏ Rita";
      s.appendChild(new Option("Ritade områden …", "")); for (const o of slutna) s.appendChild(new Option(o.L.text || "Område " + (o.i + 1), String(o.i)));
      s.addEventListener("change", () => { const L = RIT.linjer[+s.value]; if (L) { BM.omr = L.p.map(q => [q[0], q[1]]); bmSpara(); bmKor(); } }); r.appendChild(s); }
    knapp("Mot tröskel: " + (BM.trosk ? "på" : "av"), "Av: snittfel mot observationerna (sikt och molnbas som förhållande, byvind i kt). På: hur ofta medlemmen hamnar på rätt sida om vald tröskel.", () => { BM.trosk = !BM.trosk; bmSpara(); bmKor(); }, BM.trosk);
    if (BM.trosk && BM.v) {   /* 16/12 (Jakob): rutan för tröskeln bredvid - samma tröskel som Ensemble-raden */
      const pa = PPARAM[BM.v], i = document.createElement("input"); i.className = "koord"; i.inputMode = "decimal"; i.style.width = "5em";
      i.value = favEnsTrosk(BM.v).toLocaleString("sv-SE"); i.title = "Tröskel för " + BM_NAMN[BM.v] + " (" + pa.enhet + ") – skriv ett värde och tryck Enter";
      const gor = () => { const g = parseFloat(i.value.replace(/\s/g, "").replace(",", ".")); if (!isFinite(g) || (pa.villkor === "<" && g <= 0) || g === favEnsTrosk(BM.v)) return; lagra("mt:favEns:" + BM.v, String(g)); bmKor(); };
      i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); gor(); } }); i.addEventListener("change", gor);
      const e = document.createElement("span"); e.className = "enhet"; e.textContent = pa.villkor + " … " + pa.enhet; r.append(i, e); }
  } else {   /* 16/12 (felrapport 28): Ritas egen ruta (färg, text) döljs - bara våra knappar */
    knapp("Ångra punkt", "Ta bort senast klickade punkt", () => { if (RIT.ritar && RIT.ritar.p.length) { RIT.ritar.p.pop(); ritRita(); } });
    knapp("Klar", "Området är klart (samma som att klicka på första punkten)", () => { if (typeof ritKlar === "function") ritKlar(); });
    knapp("Avbryt", "Avbryt ritningen", () => { if (typeof ritAvbryt === "function") ritAvbryt(); }); }
  knapp("ⓘ", "Hur valet görs och vilka data som används", () => { BM.info = !BM.info; bmInfo(); }, BM.info);
  knapp("✕", "Stäng Bästa medlem (tillbaka till MBR0)", () => { const v = BM.v; bmAv(); if (v && typeof favM0 === "function") favM0(v); });
  bmInfo();
}
function bmInfo() {
  const e = $("bastInfo"); if (!e) return; e.hidden = !(BM.pa && BM.info); if (e.hidden) return;
  e.innerHTML = "<b>Bästa medlem – så görs valet</b>" +
    "<p>Sidan jämför var och en av ensemblens 30 medlemmar med observationerna i området du ritat, de timmar där körningen redan har observerats (högst de 3 senaste timmarna, från körningens starttid fram till nu). Den medlem som legat närmast visas. Allt räknas i webbläsaren med den förhämtade ensemblen.</p>" +
    "<p><b>Observationer:</b> SMHI:s stationer och METAR (timvärden ur mellanserverns arkiv). För sikt även VViS (vägväderstationer) med halv vikt – de mäter vid vägen och dimma där kan vara lokal. Byvind räknas bara där stationen rapporterat by (METAR utan G räknas inte).</p>" +
    "<p><b>Avstånd:</b> för varje station används den modellruta inom ca 10 km som stämmer bäst. En medlem som har ett dimfält några km fel ska inte straffas både för missen och för falsklarmet bredvid.</p>" +
    "<p><b>Fel utan tröskel (standard):</b> sikt och molnbas räknas som förhållande – 200 i stället för 400 m är lika fel som 2 i stället för 4 km. Allt över 10 km sikt räknas som 10 km och molnbas över 5000 ft (eller inga låga moln) som 5000 ft, så att klart väder inte avgör. Byvind räknas i kt. <b>Mot tröskel:</b> andelen fall där medlemmen och observationen hamnar på olika sidor om vald tröskel (samma tröskel som i Ensemble).</p>" +
    "<p><b>Raden ovanför kartan:</b> vinnarens snittfel, tvåan och snittet för alla medlemmar. Är skillnaden liten står det att ingen medlem sticker ut. Ringarna i kartan: grön = medlemmen nära observationen senaste timmen, röd = långt ifrån.</p>" +
    "<p><b>Tänk på:</b> den medlem som stämt bäst nu har oftast ett försprång de närmaste 3–6 timmarna, sedan är medlemmarna ungefär lika bra igen. Få stationer gör valet slumpmässigt. Medlem 15–29 är förra körningens medlemmar (en timme äldre).</p>";
}

// ---------- start, rita, stäng ----------
function bmStart(v) {
  if (typeof favOvrAv === "function") favOvrAv();
  if (typeof komboVal === "function" && $("pKombo").value) komboVal("");
  BM.pa = true; BM.v = v; BM.res = null;
  /* 16/12 (felrapport 27): byt parameter direkt (MBR0 under tiden) så att rätt rad markeras medan man ritar och räknar */
  const sel = $("pParam"); if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event("change")); }
  if (P.detalj && typeof favDetaljAv === "function") favDetaljAv();
  $("pVisa").value = "m0"; sattParam(true); favMarkera(); ritaOmrade(); probVisa(); bmMarkera();
  bmKor();   /* 16/12 (Jakob): utan ritat område räknas det som syns i kartan direkt - ritat område ligger kvar och används */
}
function bmRita() {
  if (typeof ritBorja !== "function") { bmRad("Ritverktyget saknas.", "fel"); return; }
  BM.ritar = true; bmRad(); ritBorja(); bmRad("Rita området: klicka punkt för punkt på kartan, klicka på första punkten igen (eller Enter) när du är klar.");
}
function bmAv() {
  if (!BM.pa) return;
  BM.pa = false; BM.ritar = false; BM.res = null; BM.kor++;
  const g = $("kBast"); if (g) g.textContent = ""; bmRad(); bmInfo(); bmMarkera();
}
// ritKlar/ritAvbryt i rita.js - när vi ritar blir den slutna linjen vårt område (och tas bort ur Ritas linjer)
(function bmKrok() {
  if (typeof ritKlar !== "function") { setTimeout(bmKrok, 200); return; }
  const k0 = ritKlar, a0 = ritAvbryt;
  ritKlar = function () {
    const n = RIT.linjer.length; k0.apply(this, arguments);
    if (!BM.ritar) return; BM.ritar = false;
    const L = RIT.linjer.length > n ? RIT.linjer[RIT.linjer.length - 1] : null;
    if (L && L.p.length >= 3) { BM.omr = L.p.map(q => [q[0], q[1]]); RIT.linjer.pop(); RIT.vald = -1; ritSpara(); ritRita(); ritRad(); bmSpara(); bmKor(); }
    else { if (L) { RIT.linjer.pop(); RIT.vald = -1; ritSpara(); ritRita(); ritRad(); } bmKor(); }
  };
  const r0 = ritRad; ritRad = function () { r0.apply(this, arguments); if (BM.ritar && $("ritRad")) $("ritRad").hidden = true; };
  ritAvbryt = function () { a0.apply(this, arguments); if (BM.ritar) { BM.ritar = false; bmKor(); } };
})();

// ---------- hjälp ----------
function bmInne(lat, lon, P_) {   // punkt i polygon (lat/lon räcker för små områden)
  let inne = false;
  for (let i = 0, j = P_.length - 1; i < P_.length; j = i++) { const [yi, xi] = P_[i], [yj, xj] = P_[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inne = !inne; }
  return inne;
}
function bmISyn(lat, lon) { const k = tillKarta(lat, lon); return k.x >= BM.syn.x && k.x <= BM.syn.x + BM.syn.w && k.y >= BM.syn.y && k.y <= BM.syn.y + BM.syn.h; }
const bmTimme = t => Math.round(new Date(t).getTime() / 3600e3) * 3600e3;
async function bmJson(u) { try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch (e) { return null; } }
function bmFel(v, o, m, troskel) {
  const pa = PPARAM[v];
  if (troskel !== null) { const ja = x => pa.villkor === "<" ? x < troskel : x >= troskel; return ja(o) === ja(m) ? 0 : 1; }
  if (v === "by") return Math.abs(o - m);
  const tak = v === "sikt" ? 10000 : 5000; return Math.abs(Math.log(Math.max(50, Math.min(tak, o)) / Math.max(50, Math.min(tak, m))));
}
const bmVisaFel = (v, s, troskel) => troskel !== null ? Math.round((1 - s) * 100) + " % rätt" : v === "by" ? s.toFixed(1) + " kt" : "×" + Math.exp(s).toFixed(2);

// ---------- räkningen ----------
async function bmKor() {
  if (!BM.pa) return; const nr = ++BM.kor, v = BM.v, pa = PPARAM[v], KV = pa.kalla || v;
  BM.syn = { x: vb.x, y: vb.y, w: vb.w, h: vb.h };   // utan ritat område: kartan som syns när man trycker
  bmRad("Bästa medlem – " + BM_NAMN[v] + " räknas ut (" + (BM.omr ? "ritat område" : "kartan som syns") + ") – hämtar observationer och jämför 30 medlemmar, tar ca 5–20 s …", "snurr"); bmRitaOmr(null);
  const idx = await svIndex();
  if (nr !== BM.kor) return;
  if (!idx || !svHarV(idx, v)) { bmRad("Den förhämtade ensemblen svarar inte just nu – försök igen om en stund.", "fel"); return; }
  const t0 = dtgDatum(idx.dtg).getTime(), nu = Date.now(), troskel = BM.trosk ? favEnsTrosk(v) : null;
  // observationer: senaste timmen + arkivet, timmar från körningens start fram till nu (högst 3)
  const sen = await bmJson(BM_OBS), lista = (await bmJson(BM_OBS + "/arkivlista")) || [];
  if (nr !== BM.kor) return;
  const sats = []; if (sen && sen.st) sats.push(sen);
  for (const k of lista.slice().sort().reverse().slice(0, 4)) { const d = await bmJson(BM_OBS + "/arkiv?t=" + k); if (d && d.st) sats.push(d); }
  if (nr !== BM.kor) return;
  const perT = new Map();   // ledtid (h) -> stationer
  for (const d of sats) { const T = bmTimme(d.t), t = Math.round((T - t0) / 3600e3); if (T > nu || t < 0 || !idx.tider.includes(t) || perT.has(t)) continue;
    perT.set(t, obvStationer(d, true, true).map(s => ({ ...s, vikt: 1 }))); }
  // VViS (bara sikt, halv vikt) - bara senaste
  if (v === "sikt") { const vv = await bmJson(typeof VVIS_URL !== "undefined" ? VVIS_URL : "https://modelltittaren.metvyer.workers.dev/vvis");
    if (nr !== BM.kor) return;
    /* 16/12 (felrapport 29: bara 3 stationer): VViS mäter var 10-30:e min - mätningen kopplas till närmaste timme som redan varit
       (högst 60 min ifrån - stationerna rapporterar ofta :35 och :50). Förut föll de flesta bort: 11:35 avrundades till 12Z (framtiden) och 11:25 låg mer än 20 min från 11Z. */
    for (const x of Array.isArray(vv) ? vv : []) { if (!fin(x.lat) || !fin(x.lon) || !fin(x.s) || !x.t) continue;
      const tx = new Date(x.t).getTime(); if (!isFinite(tx) || nu - tx > 90 * 60e3) continue;
      let T = bmTimme(tx); if (T > nu) T -= 3600e3; const t = Math.round((T - t0) / 3600e3);
      if (Math.abs(tx - T) > 60 * 60e3 || !idx.tider.includes(t)) continue;
      if (!perT.has(t)) perT.set(t, []); perT.get(t).push({ typ: "v", id: "vv" + x.id, n: x.n || "", lat: x.lat, lon: x.lon, vis: x.s, vikt: 0.5 }); } }
  const tider = [...perT.keys()].sort((a, b) => b - a).slice(0, 3).sort((a, b) => a - b);
  if (!tider.length) { bmRad("Körning " + idx.dtg.slice(9, 12) + " har inga timmar med observationer ännu – den gäller från " + idx.dtg.slice(9, 12) + " och observationerna kommer ca 40 min efter hel timme.", "fel"); return; }
  // modellen
  const S = svS(idx, KV), NY = Math.floor((idx.y1 - idx.y0) / S) + 1, NX = Math.floor((idx.x1 - idx.x0) / S) + 1, n = NY * NX, ms = SAKN[pa.bitar], T = pa.tabell;
  const rad = 10 / (S * 2.5), R = Math.ceil(rad), poang = Array.from({ length: ENS_MEDL }, () => ({ s: 0, w: 0 })), punkter = [];
  for (const t of tider) {
    const d = await svFil(idx.dtg, KV, t, idx.bas); if (nr !== BM.kor) return;
    if (!d || d.length < ENS_MEDL * n) continue;
    const varde = k => k === ms ? NaN : T ? T[k] : k * pa.steg;
    for (const s of perT.get(t)) {
      if (BM.omr ? !bmInne(s.lat, s.lon, BM.omr) : !bmISyn(s.lat, s.lon)) continue;
      let o = v === "sikt" ? s.vis : v === "bas" ? (s.bas === Infinity ? 5000 : s.bas) : s.fx;
      if (!fin(o) || (v !== "by" && o <= 0)) continue;
      const f = rutaF(s.lat, s.lon), gx = Math.round((f.fx - idx.x0) / S), gy = Math.round((f.fy - idx.y0) / S);
      if (gx < 0 || gy < 0 || gx >= NX || gy >= NY) continue;
      const cells = []; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { if (dx * dx + dy * dy > rad * rad) continue;
        const x = gx + dx, y = gy + dy; if (x >= 0 && y >= 0 && x < NX && y < NY) cells.push(y * NX + x); }
      const fel = [];
      for (let m = 0; m < ENS_MEDL; m++) { let b = Infinity; for (const p of cells) { const w = varde(d[m * n + p]); if (!fin(w)) continue; const e = bmFel(v, o, w, troskel); if (e < b) b = e; }
        fel.push(b); if (b < Infinity) { poang[m].s += b * s.vikt; poang[m].w += s.vikt; } }
      punkter.push({ s, t, fel, o });
    }
  }
  if (nr !== BM.kor) return;
  const stn = new Set(punkter.map(q => q.s.typ + q.s.id)).size, stnV = new Set(punkter.filter(q => q.s.typ === "v").map(q => q.s.id)).size;
  const rank = poang.map((p, m) => ({ m, s: p.w ? p.s / p.w : Infinity, w: p.w })).filter(x => x.w > 0 && fin(x.s)).sort((a, b) => a.s - b.s);
  if (!rank.length || !stn) { bmRad("Inga observationer av " + BM_NAMN[v] + " i " + (BM.omr ? "området" : "kartan som syns") + " de senaste timmarna – rita ett större område, zooma ut eller välj en annan parameter.", "fel"); bmRitaOmr(null); return; }
  const b = rank[0], tv = rank[1], alla = rank.reduce((a, x) => a + x.s, 0) / rank.length;
  BM.res = { v, m: b.m, punkter, troskel, tider, dtg: idx.dtg };
  // visa medlemmen
  const sel = $("pParam"); if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event("change")); }
  if (P.detalj && typeof favDetaljAv === "function") favDetaljAv();
  $("pVisa").value = "m" + b.m; sattParam(true); favMarkera(); ritaOmrade(); probVisa(); bmMarkera();
  const hh = t => String(new Date(t0 + t * 3600e3).getUTCHours()).padStart(2, "0");
  const tydlig = tv ? (troskel !== null ? tv.s - b.s >= 0.05 : v === "by" ? tv.s - b.s >= 0.5 : tv.s - b.s >= 0.03) : true;
  bmRad("Bästa medlem – " + BM_NAMN[v] + ": medlem " + b.m + (b.m >= ENS_NYA ? " (förra körningens " + (b.m - ENS_NYA) + ")" : "") + " · " + (troskel !== null ? "" : "snittfel ") + bmVisaFel(v, b.s, troskel) +
    (tv ? " (tvåan m" + tv.m + " " + bmVisaFel(v, tv.s, troskel) + ", alla " + bmVisaFel(v, alla, troskel) + ")" : "") + (tydlig ? "" : " – ingen medlem sticker ut") +
    " · " + (BM.omr ? "ritat område" : "kartan som syns") + ", " + stn + " stationer" + (stnV ? " (varav " + stnV + " VViS)" : "") + ", " + (tider.length === 1 ? hh(tider[0]) + "Z" : hh(tider[0]) + "–" + hh(tider[tider.length - 1]) + "Z") + (troskel !== null ? " · tröskel " + troskel.toLocaleString("sv-SE") + " " + pa.enhet : ""));
  bmRitaOmr(BM.res);
}

// ---------- område och stationer i kartan ----------
function bmRitaOmr(res) {
  let g = $("kBast"); const svg = $("karta"); if (!svg) return;
  if (!g) { g = el("g", { id: "kBast", style: "pointer-events:none" }); svg.appendChild(g); }
  g.textContent = ""; if (!BM.pa || !BM.omr) return;
  const px = vb.w / Math.max(1, svg.clientWidth), pt = BM.omr.map(q => tillKarta(q[0], q[1]));
  g.appendChild(el("polygon", { points: pt.map(q => q.x.toFixed(2) + "," + q.y.toFixed(2)).join(" "), fill: "none", stroke: "#1e3a8a", "stroke-width": 2 * px, "stroke-dasharray": (8 * px) + " " + (5 * px) }));
  if (!res) return;
  const sist = Math.max(...res.tider), gr = res.troskel !== null ? 0.5 : res.v === "by" ? 5 : 0.35;
  for (const q of res.punkter) { if (q.t !== sist) continue; const e = q.fel[res.m]; if (!fin(e)) continue; const k = tillKarta(q.s.lat, q.s.lon);
    g.appendChild(el("circle", { cx: k.x, cy: k.y, r: (q.s.typ === "v" ? 2.5 : 3.5) * px, fill: "none", stroke: e <= gr ? "#16a34a" : "#dc2626", "stroke-width": 1.6 * px, opacity: 0.85 })); }
}

// ---------- in- och urkoppling ----------
(function bmInit() {
  if (typeof favKnappar !== "function" || !$("favBy")) { setTimeout(bmInit, 200); return; }
  const fk = favKnappar; favKnappar = function () { fk.apply(this, arguments); bmKnappar(); };
  bmKnappar();
  // annat val i Favoriter, annan flik eller annan visning -> Bästa medlem av
  const f0 = favM0, v0 = favVal;
  favM0 = function () { bmAv(); return f0.apply(this, arguments); };
  favVal = function () { bmAv(); return v0.apply(this, arguments); };
  setInterval(() => { if (BM.pa && !BM.ritar && (!fav || lage !== "p" || (BM.res && $("pVisa").value !== "m" + BM.res.m))) bmAv(); }, 1000);
  new MutationObserver(() => { if (BM.pa) bmRitaOmr(BM.res); }).observe($("karta"), { attributes: true, attributeFilter: ["viewBox"] });
})();
