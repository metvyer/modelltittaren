// ===================================================================
//  TAF-SNITT (5/12, Jakob "Kör steg 1") - fliken "TAF-snitt" under Labb. Projektet "PP-snitt" (plan i Drive: PP-snitt_plan).
// ===================================================================
// En TAF (inklistrad eller hämtad) ritas som ett tid-höjd-snitt i stil med PowerPoint-mallen "Blå mall Tidsnitt":
//   - höjdskalan som i mallen: lika avstånd mellan mark, 200, 500, 1000, 1600, 3300 ft, FL100, FL160, FL330
//   - TAF-objekt: moln (mängd/bas, "B/005"), VV, sikt i km (9999 -> ">10"), väder (snö, regn, dugg, skurar, åska, dimma),
//     färg per TEMPO/PROB-grupp (svart = huvudförloppet), T-markeringar på tidsraden, vind och QNH under
//   - modellobjekt (MEPS medlem 0 i punkten, samma data som Profil): moln ovanför högsta TAF-bas, molntoppar,
//     0°-nivån, isbildning (egen beräkning som Profil, Makkonen; met.no:s index som reserv), vind på höjd. TAF:en vinner nedanför högsta TAF-bas.
// Redigering: alla objekt kan dras, dubbelklick på en text skriver om den, "Lägg till" ger fria symboler, Delete tar bort.
// Export: PNG, och PowerPoint (.pptx, 660 x 404 pt) där bakgrunden är en bild, varje objekt en egen bild
// och texterna egna textrutor (flyttbara och skrivbara i PowerPoint, molnformerna går inte att forma om där).
// Steg 2 (senare): dra i TAF-objekt -> TAF-strängen ändras. Steg 3: modellförslag till TAF.
const TS = { justera: (() => { try { return localStorage.getItem("mt:tsJustera") !== "av"; } catch (e) { return true; } })(), obs: null, vindl: (() => { try { return localStorage.getItem("mt:tsVindl") === "pa"; } catch (e) { return false; } })(), mork: (() => { try { return localStorage.getItem("mt:tsMork") === "pa"; } catch (e) { return false; } })(), manljus: (() => { try { return localStorage.getItem("mt:tsManljus") === "pa"; } catch (e) { return false; } })(), underkylt: (() => { try { return localStorage.getItem("mt:tsUnderkylt") !== "av"; } catch (e) { return true; } })(), byten: (() => { try { return localStorage.getItem("mt:tsByten") === "pa"; } catch (e) { return false; } })(), raw: "", T: null, plats: null, modell: true, vald: null, ritad: false, anpassad: (() => { try { return localStorage.getItem("mt:tsTid") !== "jamn"; } catch (e) { return true; } })(), skala: null };
const TS_W = 660, TS_H = 404, TS_X0 = 84, TS_X1 = 606, TS_Y0 = 56, TS_Y1 = 328;
const TS_NIV = [0, 200, 500, 1000, 1600, 3300, 10000, 16000, 33000];            // ft, lika avstånd i bilden
const TS_VNAMN = ["", "200", "500", "1000", "1600", "3300", "FL100", "FL160", "FL330"];
const TS_KM = ["", "0.06", "0.15", "0.3", "0.5", "1", "3", "5", "10"];   // 15/12: decimalpunkt (flygväder)
// 5/12: gruppfärger - en egen färg per grupp. Nyanser per innebörd: sämre = bruna, bättre = gröna (mörka, regnet är ljusare
// grönt), isigt = röda; tar en kategori slut fortsätter det med lila/blågrå. Huvudläget svart, startsikten blå.
const TS_BLA = "#1f3b9a", TS_SVART = "#111111";
// 15/12 (Jakob, rapport 22): huvudväder, BECMG och FM svarta. TEMPO/PROB: första gruppen orange (åt båda hållen), varje
// följande grupp en egen färg. Isigt (FZ/TS) rött som förut.
const TS_PAL = { grupp: ["#e07b00", "#7b3fbf", "#0e8a8c", "#c2185b", "#1565c0", "#6d4c41", "#558b2f"], isigt: ["#d62728", "#a3151f", "#e8505b"] };
const TS_SVG = "http://www.w3.org/2000/svg";
const tsEsc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const tsP2 = n => String(n).padStart(2, "0");

// ---------- höjd och tid -> bild ----------
function tsHojd(y) { let a = 0, b = 45000; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (tsY(m) > y) a = m; else b = m; } return (a + b) / 2; }   // 15/12: höjd (ft) ur y
function tsY(ft) {
  if (!(ft > 0)) return TS_Y1; const st = (TS_Y1 - TS_Y0) / (TS_NIV.length - 1);
  for (let i = 1; i < TS_NIV.length; i++) if (ft <= TS_NIV[i]) return TS_Y1 - (i - 1 + (ft - TS_NIV[i - 1]) / (TS_NIV[i] - TS_NIV[i - 1])) * st;
  return TS_Y0;
}
// 5/12: tidsaxeln kan vara "anpassad" (förval): styckvis linjär mellan de tider som har betydelse (start, slut, gruppernas
// början och slut). Varje intervall får en minsta bredd så att text och bokstäver ryms, resten delas efter tidslängden -
// en tät följd av TEMPO/PROB tar alltså mer plats och en lång lugn period mindre. Timstrecken visar hur tiden går.
const TS_MINB = 70;
function tsSkala(T) {
  const tider = new Set([T.fran, T.till]);
  for (const g of T.grupper.slice(1)) for (const t of [g.fran, g.till]) if (t > T.fran && t < T.till) tider.add(t);
  const ts = [...tider].sort((a, b) => a - b), n = ts.length - 1, W = TS_X1 - TS_X0;
  if (!TS.anpassad || n < 2) return null;
  const minb = Math.min(TS_MINB, W / n * 0.8), rest = W - minb * n, tot = T.till - T.fran, sk = [[ts[0], TS_X0]];
  for (let i = 1; i <= n; i++) sk.push([ts[i], sk[i - 1][1] + minb + rest * (ts[i] - ts[i - 1]) / tot]);
  sk[n][1] = TS_X1; return sk;
}
const tsX = t => { const T = TS.T, sk = TS.skala;
  if (!sk) return TS_X0 + (t - T.fran) / (T.till - T.fran) * (TS_X1 - TS_X0);
  if (t <= sk[0][0]) return TS_X0 + (t - sk[0][0]) / (sk[1][0] - sk[0][0]) * (sk[1][1] - sk[0][1]);
  for (let i = 1; i < sk.length; i++) if (t <= sk[i][0]) return sk[i - 1][1] + (t - sk[i - 1][0]) / (sk[i][0] - sk[i - 1][0]) * (sk[i][1] - sk[i - 1][1]);
  const a = sk[sk.length - 2], b = sk[sk.length - 1]; return b[1] + (t - b[0]) / (b[0] - a[0]) * (b[1] - a[1]); };
function tsSlump(fro) { let a = fro >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- TAF-tolkning (detaljerad: alla moln, väder, VV) ----------
function tsDet(tok) {
  const d = { moln: [], wx: [] }; let m;
  for (const t of tok) {
    if (t === "CAVOK") { d.cavok = true; d.sikt = 9999; d.moln = []; d.nsc = true; }
    else if ((m = t.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) { const f = m[4] === "MPS" ? 1.943844 : 1; d.vind = { txt: m[1] + "/" + tsP2(Math.round(+m[2] * f)) + (m[3] ? "(" + Math.round(+m[3] * f) + ")" : "") + "kt" }; }
    else if (/^\d{4}$/.test(t)) d.sikt = +t;
    else if ((m = t.match(/^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/))) d.moln.push({ n: m[1], h: +m[2] * 100, typ: m[3] || "" });
    else if ((m = t.match(/^VV(\d{3}|\/\/\/)$/))) d.vv = m[1] === "///" ? 0 : +m[1] * 100;
    else if (t === "NSC" || t === "SKC" || t === "NCD") d.nsc = true;
    else if (t === "NSW") d.nsw = true;
    else if (/^[-+]?(VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+$/.test(t) || /^[-+]?(VC)?(TS|SH)$/.test(t)) d.wx.push(t);
  }
  return d;
}
function tsTolka(raw) {
  const s = raw.replace(/=+\s*$/, "").replace(/\s+/g, " ").trim(), tok = s.split(" ");
  let i = 0; const ut = { raw: s, amd: false, cor: false, grupper: [] };
  if (tok[i] === "TAF") i++;
  while (tok[i] === "AMD" || tok[i] === "COR") { if (tok[i] === "AMD") ut.amd = true; else ut.cor = true; i++; }
  ut.icao = tok[i++];
  let m = (tok[i] || "").match(/^(\d{2})(\d{2})(\d{2})Z$/), ref = Date.now();
  if (m) { const n = new Date(); ref = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - (+m[1] > n.getUTCDate() + 15 ? 1 : 0), +m[1], +m[2], +m[3]); ut.utg = ref; ut.utgTxt = m[0]; i++; }
  m = (tok[i] || "").match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/);
  if (!m) return null;
  ut.fran = tafTid(m[1], m[2], 0, ref); ut.till = tafTid(m[3], m[4], 0, ref); i++;
  let akt = { typ: "BAS", fran: ut.fran, till: ut.till, tok: [] }; const g = [akt];
  for (; i < tok.length; i++) {
    const t = tok[i];
    if (t === "BECMG" || t === "TEMPO" || /^PROB\d{2}$/.test(t) || /^FM\d{6}$/.test(t)) {
      if (/^PROB\d{2}$/.test(t) && tok[i + 1] === "TEMPO") { akt = { typ: "TEMPO", prob: +t.slice(4), tok: [] }; i++; }
      else if (/^PROB/.test(t)) akt = { typ: "PROB", prob: +t.slice(4), tok: [] };
      else if (t[0] === "F") { const d = t.slice(2); akt = { typ: "FM", fran: tafTid(d.slice(0, 2), d.slice(2, 4), d.slice(4, 6), ref), till: ut.till, tok: [] }; }
      else akt = { typ: t, tok: [] };
      if (akt.typ !== "FM" && (m = (tok[i + 1] || "").match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/))) { akt.fran = tafTid(m[1], m[2], 0, ref); akt.till = tafTid(m[3], m[4], 0, ref); i++; }
      g.push(akt);
    } else if (!/^(TX|TN)/.test(t)) akt.tok.push(t);
  }
  // 5/12 (Jakob): färg efter vad gruppen betyder - huvudläget blått, röd bara för isigt (underkyld dimma/nederbörd, åska),
  // brunt när det blir sämre (lägre sikt eller tak), grönt när det blir bättre. Två grupper med samma färg som överlappar
  // i tid: den senare blir lila.
  for (const x of g) { x.d = tsDet(x.tok); delete x.tok; x.bokst = x.typ === "BECMG" ? "B" : x.typ === "FM" ? "FM" : x.typ === "PROB" ? "P" : x.prob ? "TP" : "T"; }
  const tak = d => { if (d.cavok || d.nsc) return 99999; let t = d.vv !== undefined ? d.vv : 99999; for (const m of d.moln || []) if (m.n === "BKN" || m.n === "OVC") t = Math.min(t, m.h); return t; };
  let hv = null; const klara = [];
  for (const x of g) {
    if (x.typ === "BAS") { x.farg = TS_SVART; hv = { sikt: x.d.sikt, tak: tak(x.d) }; continue; }
    const sikt = x.d.sikt !== undefined ? x.d.sikt : hv ? hv.sikt : 9999, tk = (x.d.moln && x.d.moln.length) || x.d.vv !== undefined || x.d.cavok || x.d.nsc ? tak(x.d) : hv ? hv.tak : 99999;
    const isigt = (x.d.wx || []).some(w => /FZ|TS/.test(w));
    const samre = hv && (sikt < hv.sikt || tk < hv.tak), battre = hv && (sikt > hv.sikt || tk > hv.tak);
    // en grupp = en färg (blandat bättre/sämre räknas som sämre), och varje grupp får en färg ingen annan grupp har
    const anv = new Set(klara.map(k => k.farg)); void samre; void battre;
    x.farg = [...(isigt ? TS_PAL.isigt : []), ...TS_PAL.grupp, ...TS_PAL.isigt].find(c => !anv.has(c)) || TS_PAL.grupp[0];   // 15/12 10:00 (Jakob): även BECMG/FM egen färg
    klara.push(x);
    if (x.typ === "BECMG" || x.typ === "FM") hv = { sikt, tak: tk };
  }
  ut.grupper = g.filter(x => isFinite(x.fran) && isFinite(x.till));
  return ut;
}
// Huvudförloppet (BAS, BECMG, FM) som segment {fran, till, d}. BECMG byter vid mitten av perioden (markeras på tidsraden).
function tsHuvud(T) {
  const seg = [{ fran: T.fran, d: T.grupper[0].d }];
  const andr = T.grupper.slice(1).filter(g => g.typ === "BECMG" || g.typ === "FM").sort((a, b) => a.fran - b.fran);
  for (const g of andr) {
    const fore = seg[seg.length - 1].d, n = g.d;
    let d;
    if (g.typ === "FM") d = { moln: [], wx: [], sikt: 9999, ...n };
    else d = { ...fore, vind: n.vind || fore.vind, sikt: n.sikt !== undefined ? n.sikt : fore.sikt,
      moln: n.moln.length || n.nsc || n.vv !== undefined ? n.moln : fore.moln,   /* 15/12 (Jakob): VV i BECMG ersätter molnen - BKN008 före ska inte följa med */ vv: n.moln.length || n.nsc || n.vv !== undefined ? n.vv : fore.vv,
      wx: n.wx.length ? n.wx : n.nsw || n.cavok ? [] : fore.wx, cavok: n.cavok };
    seg.push({ fran: g.typ === "FM" ? g.fran : (g.fran + g.till) / 2, d, g });
  }
  for (let i = 0; i < seg.length; i++) seg[i].till = i + 1 < seg.length ? seg[i + 1].fran : T.till;
  return seg.filter(s => s.till > s.fran);
}
// 15/12 (Jakob): flygväder - engelska regler, decimalpunkt (0.5, +4.6°), inte svenskt komma
const tsSiktTxt = s => s === undefined ? "" : s >= 9999 ? ">10" : s >= 5000 ? String(Math.round(s / 1000)) : (s / 1000).toFixed(s < 1000 ? 1 : 1).replace(/\.0$/, "");

// ---------- modell (MEPS medlem 0 via Tid-höjd) ----------
// 15/12 (EKCH): punkten kan flyttas till närmaste förhämtade gitterpunkt (inom ca 10 km) - räkna den som samma plats
const tsNara = r => typeof M !== "undefined" && M && r && Math.hypot(M.iy - r.iy, M.ix - r.ix) <= 8.5;   /* GITTER_MAX = 8 rutor (20 km) */
async function tsModell(lat, lon) {
  if (typeof hamtaAllt !== "function" || !isFinite(lat)) return false;
  const r = ruta(lat, lon); if (!r) return false;
  /* 16/12 (Jakob, ESSA 151130Z sedd dagen efter: 0°-linjen och modellmolnen saknades de första 18 h): en äldre TAF ritas med
     den senaste körningen som startat senast vid TAF:ens början (Profilens lista Körning, ca ett dygn bakåt) - inte med den nyaste */
  const T_ = TS.T, ks = $("korning"), alla = ks ? [...ks.options].map(o => o.value).filter(v => /^\d{8}T\d\dZ$/.test(v)).sort() : [];
  // 28/12 (Jakob "Kör alla 3", rapport 45): en TAF som gäller nu ritas med den senaste (förhämtade, snabba) körningen - timmarna
  // före körningens start får då ingen modell. Knappen "Körning: från TAF:ens start" (TS.franStart) eller en utgången TAF ger
  // det gamla valet: senaste körning som startat senast vid TAF:ens början (hämtas från met.no, 2-5 min).
  const franStart = TS.franStart || tsUtgangen(T_);
  let vill = "senaste"; if (franStart && T_ && alla.length && dtgDatum(alla[alla.length - 1]).getTime() > T_.fran) { const f = alla.filter(v => dtgDatum(v).getTime() <= T_.fran); vill = f.length ? f[f.length - 1] : alla[0]; }
  const har = () => typeof M !== "undefined" && M && M.stat && tsNara(r) && (vill === "senaste" || M.dtg === vill);
  if (har() && Date.now() - (TS.mT || 0) < 20 * 60e3) return true;
  if (ks && ks.value !== vill) ks.value = vill;
  const sel = $("punkt"), i = PUNKTER.findIndex(p => Math.abs(p[2] - lat) < 0.01 && Math.abs(p[3] - lon) < 0.01);
  if (i >= 0) sel.value = String(i); else { sel.value = "egen"; $("lat").value = lat.toFixed(4); $("lon").value = lon.toFixed(4); }
  if (i >= 0 && typeof sattPunkt === "function") sattPunkt();
  // 16/12 (Jakob "kör 5"): för en äldre TAF används en äldre körning som inte ligger i förhämtningen - säg att det tar tid
  const gammal = vill !== "senaste" && alla.length && vill !== alla[alla.length - 1];
  const tsKorn = d => { const x = dtgDatum(d); return String(x.getUTCHours()).padStart(2, "0") + "Z"; };
  TS.gammalTxt = gammal ? "äldre körning " + tsKorn(vill) + " (TAF:en började " + new Date(T_.fran).toISOString().slice(11, 13) + "Z) – finns den inte förhämtad hämtas den direkt från met.no, ca 2–5 min" : "";
  tsStatus(gammal ? "TAF:en började " + new Date(T_.fran).toISOString().slice(11, 13) + "Z – använder körning " + tsKorn(vill) + ", som inte ligger i förhämtningen. Hämtas direkt från met.no – tar ca 2–5 min …"
    : "Hämtar modelldata (MEPS medlem 0) för punkten – samma som Profil …");
  for (let k = 0; k < 60 && typeof upptagen !== "undefined" && upptagen; k++) await new Promise(r_ => setTimeout(r_, 1000));
  try { await hamtaAllt(); } catch (e) {}
  if (ks && vill !== "senaste") ks.value = "senaste";   // Profilen fortsätter med senaste körningen nästa gång
  /* 16/12: temperatur/fukt på nivåerna (0°-linjen, fas, isbildning) finns bara i förhämtade punkter - för en annan körning
     hämtas de här för TAF:ens timmar, 6 h i taget (samma hämtning som skew-T i Profil) */
  if (har() && T_ && typeof skewDelar === "function" && typeof hamta === "function") {
    const a0 = Math.max(0, tsMi(T_.fran)), b0 = tsMi(T_.till - 1) >= 0 ? tsMi(T_.till - 1) : M.nt - 1;
    for (let a = a0; a <= b0; a += 6) { const b = Math.min(b0, a + 5); let behov = false; for (let t = a; t <= b; t++) if (!M.tqHar[t * NIV + NIV - 1]) behov = true; if (!behov) continue;
      tsStatus("Hämtar modellens temperatur på nivåerna (" + M.dtg + ", +" + a + "–" + b + " h)" + (gammal ? " – äldre körning, direkt från met.no, kan ta några minuter" : "") + " …");
      try { const bu = skewDelar(a, b, true); if (!bu) continue;
        if (typeof hamtaBu === "function") await hamtaBu(bu, a, b, false, () => skewDelar(a, b, true));   // 19/12: vc-punkt -> nivåerna ur vc, molnvattnet ur rutan
        else { const res = await hamta(bu.url); if (res.st === 200) { if (typeof sparaBit === "function") await sparaBit(a, b, bu.etikett, res.txt); laggIn(res.txt, a, b, bu.etikett); } } } catch (e) {} } }
  /* 28/12 (Jakob: "kan TAF-snitt använda samma isbildning som Profil?"): Makkonen-beräkningen (isbProfil) kräver molnvatten på
     nivåerna. Förhämtade punkter har T/q men inte molnvattnet -> då föll TAF-snittet tillbaka på met.no:s index. Nu hämtas
     molnvattnet för TAF:ens timmar (en fråga per 6 h, parallellt) när det saknas. */
  if (har() && T_ && typeof hamtaBu === "function" && typeof BAS !== "undefined" && typeof FIL === "function") {
    const a0 = Math.max(0, tsMi(T_.fran)), b0 = tsMi(T_.till - 1) >= 0 ? tsMi(T_.till - 1) : M.nt - 1, jobb = [];
    for (let a = a0; a <= b0; a += 6) { const b = Math.min(b0, a + 5); let behov = false; for (let t = a; t <= b; t++) if (M.tqHar[t * NIV + NIV - 1] && !M.lwHar[t * NIV + NIV - 1]) behov = true; if (!behov) continue;
      let k0 = NIV - 1; while (k0 > 0 && M.tqHar[a * NIV + k0 - 1]) k0--;
      const url = BAS + FIL(M.dtg) + ".ascii?" + enc("mass_fraction_of_cloud_condensed_water_in_air_ml[" + a + ":" + b + "][" + k0 + ":" + (NIV - 1) + "][" + M.iy + "][" + M.ix + "]");
      jobb.push(hamtaBu({ url, etikett: "W" + k0 + "-" + (NIV - 1), vcUrl: null }, a, b, false, null).catch(() => null)); }
    if (jobb.length) { tsStatus("Hämtar molnvattnet för isbildningen (" + jobb.length + " del" + (jobb.length > 1 ? "ar" : "") + ") …"); await Promise.all(jobb); }
  }
  TS.mT = Date.now(); return har();
}
const tsMi = t => { if (!M || !M.tid) return -1; const i = Math.round((t / 1000 - M.tid[0]) / 3600); return i >= 0 && i < M.nt ? i : -1; };
// molnmängd (%) per modellnivå med höjd (ft) för timme i
function tsMoln(i) {
  if (!M.ytaOK || !M.ytaOK[i]) return null; const z = hojder(i, 0); if (!z) return null;
  const ut = [];
  for (let k = NIV - 1; k >= 0; k--) { if (!M.clHar[i * NIV + k]) continue; const c = M.cl[i * NIV + k]; if (!isFinite(c) || !isFinite(z[k])) continue;
    const lo = k === NIV - 1 ? 0 : (z[k] + z[k + 1]) / 2, hi = k === 0 ? z[k] + 300 : (z[k] + z[k - 1]) / 2;
    ut.push({ c, ft0: lo * 3.28084, ft1: hi * 3.28084, ft: z[k] * 3.28084 }); }
  return ut;
}
// molntopp (ft) för ett skikt med bas b (ft) timme i - sammanhängande nivåer med minst 30 % från basen och uppåt
function tsTopp(i, b) {
  const L = tsMoln(i); if (!L) return NaN; let topp = NaN, start = false;
  for (const l of L) { if (l.ft1 < b - 400) continue; if (l.c >= 30) { start = true; topp = l.ft1; } else if (start) break; else if (l.ft0 > b + 1500) break; }
  return topp;
}
// 0°-nivån (ft) timme i: högsta övergången + -> - från marken och uppåt; -1 = under marken (hela profilen < 0)
function tsNoll(i) {
  if (!M.ytaOK || !M.ytaOK[i]) return NaN; let k0 = NIV - 1; while (k0 > 0 && M.tqHar[i * NIV + k0 - 1]) k0--;
  if (!M.tqHar[i * NIV + NIV - 1]) return NaN; const z = hojder(i, k0); if (!z) return NaN;
  let fT = M.yta[1][i] - 273.15, fz = 0, ut = fT < 0 ? -1 : NaN;
  for (let k = NIV - 1; k >= k0; k--) { const T = M.ta[i * NIV + k] - 273.15, h = z[k]; if (!isFinite(T)) continue;
    if (fT >= 0 && T < 0) ut = (fz + (h - fz) * fT / (fT - T)) * 3.28084; fT = T; fz = h; if (h > 6000) break; }
  return ut;
}
const tsQnh = i => { const ps = M.yta[0][i]; return ps > 0 ? ps / 100 * Math.pow(1 - 0.0065 * Math.max(0, M.terr) / 288.15, -5.25588) : NaN; };
function tsVindHojd(i, ft) {
  const z = hojder(i, 0); if (!z) return null; let b = -1, bd = 1e9;
  for (let k = 0; k < NIV; k++) if (M.wHar[i * NIV + k] && isFinite(z[k])) { const d = Math.abs(z[k] * 3.28084 - ft); if (d < bd) { bd = d; b = k; } }
  if (b < 0 || bd > 1500) return null; const u = M.wx[i * NIV + b], v = M.wy[i * NIV + b];
  return { dd: Math.round(((Math.atan2(-u, -v) * 180 / Math.PI) + 360) % 360 / 10) * 10, ff: Math.round(Math.hypot(u, v) * 1.943844) };
}

// ---------- SVG-hjälp ----------
function tsEl(tag, a, txt) { const e = document.createElementNS(TS_SVG, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt !== undefined) e.textContent = txt; return e; }
function tsObj(par, typ, titel) { const g = tsEl("g", { class: "tso", "data-typ": typ }); if (titel) g.append(tsEl("title", {}, titel)); par.append(g); return g; }
// ---------- 15/12 (Jakob "kör 1-3"): nederbördens fas per höjd och plusgradsnäsan ur modellens temperatur ----------
// Temperaturprofil (ft över marken, °C) från marken uppåt, samma nivåer som 0°-linjen.
function tsProf(i) {
  // 15/12 (Jakob: "+3,9 i Kallinge som inte finns"): cachen måste gälla platsen också - annars återanvändes förra flygplatsens profiler (samma körning)
  const D = tsObsDelta(), nyck = M.dtg + "|" + M.iy + ":" + M.ix + "|" + (M.tid ? M.tid[0] : "") + "|" + (D ? D.d.toFixed(2) + "@" + D.t : "");
  TS._pc = TS._pc && TS._pc.nyck === nyck ? TS._pc : { nyck }; if (i in TS._pc && !TS._lanar) return TS._pc[i];
  let ut = null;
  if (M.ytaOK && M.ytaOK[i] && M.tqHar[i * NIV + NIV - 1]) { let k0 = NIV - 1; while (k0 > 0 && M.tqHar[i * NIV + k0 - 1]) k0--;
    const z = hojder(i, k0); if (z) { const zf = [0], T = [M.yta[1][i] - 273.15];
      for (let k = NIV - 1; k >= k0; k--) { const t = M.ta[i * NIV + k] - 273.15; if (!isFinite(t) || !(z[k] > 0)) continue; zf.push(z[k] * 3.28084); T.push(t); if (z[k] * 3.28084 > 13000) break; }
      // 15/12 (Jakob "kör", knapp "Justera temp mot obs", på): modellens temperatur nära marken flyttas mot senaste METAR -
      // full skillnad vid marken, avtar linjärt till 0 vid 1500 ft; full verkan fram till obs-tiden, borta 3 h efter den
      if (D) { const tt = M.tid[i] * 1000, wt = tt <= D.t ? 1 : Math.max(0, 1 - (tt - D.t) / (3 * 3600e3));
        if (wt > 0) for (let k = 0; k < zf.length; k++) { const wz = Math.max(0, 1 - zf[k] / 1500); if (wz > 0) T[k] += D.d * wt * wz; } }
      if (zf.length > 3) ut = { z: zf, T }; } }
  // 15/12 (Jakob, ESDF: 0°-linjen började 15Z): förhämtningen har temperatur i höjden först från +3 h - de första
  // timmarna av körningen lånar närmaste senare timme med profil (högst 3 h), så linjerna börjar vid TAF:ens start
  if (TS._lanar) return ut;   /* bara egen profil när någon lånar - och cacha inte */
  if (!ut) for (let j = i + 1; j <= i + 3 && j < M.nt; j++) { TS._lanar = true; let P = null; try { P = j in TS._pc && TS._pc[j] && !TS._pc[j].lanad ? TS._pc[j] : tsProf(j); } finally { TS._lanar = false; } if (P) { ut = { z: P.z, T: P.T, lanad: j - i }; break; } }
  if (!ut) return null;   /* 16/12: tom profil sparas inte - temperaturen kan hämtas in efteråt (äldre körning) */
  return (TS._pc[i] = ut);
}
// skillnad METAR - modellens 2 m-temperatur vid obs-tiden (null = ingen justering)
const tsObjsTxt = () => { const D = tsObsDelta(); if (!D) return ""; const d = new Date(D.t);
  return ". Temperaturen nära marken justerad mot METAR " + tsP2(d.getUTCHours()) + tsP2(d.getUTCMinutes()) + "Z: " + (D.d > 0 ? "+" : "") + D.d.toFixed(1) + " °C (avtar till 0 vid 1500 ft och 3 h efter obs)"; };
function tsObsDelta() {
  if (!TS.justera || !TS.obs || !TS.T || TS.obs.icao !== TS.T.icao || typeof M === "undefined" || !M || !M.yta) return null;
  const i = tsMi(TS.obs.t); if (i < 0 || !M.ytaOK || !M.ytaOK[i] || !isFinite(M.yta[1][i])) return null;
  const d = TS.obs.T - (M.yta[1][i] - 273.15); return Math.abs(d) >= 0.2 ? { d, t: TS.obs.t } : null;
}
const tsTint = (P, z) => { const n = P.z.length; if (z <= 0) return P.T[0]; for (let k = 1; k < n; k++) if (z <= P.z[k]) return P.T[k - 1] + (P.T[k] - P.T[k - 1]) * (z - P.z[k - 1]) / (P.z[k] - P.z[k - 1]); return P.T[n - 1]; };
// Fasen (sn snö, mix blandat, ra regn, fz underkylt regn, pl iskorn) för nederbörd som faller från 12 000 ft, var 50:e fot.
// Bourgouins metod med grader·meter: smälter delvis efter 156 °C·m (5,6 J/kg), helt efter 367 (13,2 J/kg); fryser
// om till iskorn när kalla ytan under överstiger 1389 + 0,66 · smältytan (50 + 0,66·PA J/kg), annars underkylt.
const TS_FASTOPP = 12000;
const TS_SNOFAS = false;   // 15/12 (Jakob): uträknade snöflingor (ovanför 0° och där modellen säger snö) avstängda tills vidare - true slår på
function tsFasRad(i) {
  const P = tsProf(i); if (!P) return null; TS._fc = TS._fc && TS._fc.nyck === TS._pc.nyck ? TS._fc : { nyck: TS._pc.nyck }; if (TS._fc[i]) return TS._fc[i];
  const n = TS_FASTOPP / 50, ut = new Array(n + 1), dz = 50 / 3.28084; let st = tsTint(P, TS_FASTOPP) > 0 ? "ra" : "sn", E = st === "ra" ? 999 : 0, N = 0;
  for (let k = n; k >= 0; k--) { const T = tsTint(P, k * 50);
    if (T > 0) { E += T * dz; N = 0; if (st === "fz") st = "ra"; else if (st !== "ra") st = E >= 367 ? "ra" : E >= 156 ? "mix" : st; }
    else if (st === "ra" || st === "fz") { N -= T * dz; st = N > 1389 + 0.66 * Math.min(E, 3000) ? "pl" : "fz"; }
    else if (st === "mix") st = "pl";
    ut[k] = st; }
  return (TS._fc[i] = ut);
}
function tsFas(t, z) { const i = tsMi(t); if (i < 0) return null; const r = tsFasRad(i); return r ? r[Math.max(0, Math.min(r.length - 1, Math.round(z / 50)))] : null; }
// Varmt skikt i luften (plusgrader med minusgrader under): det största, minst 300 ft tjockt och minst +0,5 °C
function tsNasa(i) {
  const P = tsProf(i); if (!P) return null; let bast = null;
  for (let k = 1; k < P.z.length; k++) { if (!(P.T[k] > 0 && P.T[k - 1] <= 0) || P.z[k] > TS_FASTOPP) continue;
    const zl = P.z[k - 1] + (P.z[k] - P.z[k - 1]) * (0 - P.T[k - 1]) / (P.T[k] - P.T[k - 1]); let j = k, tx = 0, yta = 0;
    while (j < P.z.length && P.T[j] > 0) { tx = Math.max(tx, P.T[j]); yta += P.T[j] * (P.z[j] - P.z[j - 1]); j++; }
    const zh = j < P.z.length ? P.z[j - 1] + (P.z[j] - P.z[j - 1]) * P.T[j - 1] / (P.T[j - 1] - P.T[j]) : P.z[P.z.length - 1];
    if (zh - zl >= 300 && tx >= 0.5 && (!bast || yta > bast.yta)) bast = { zl, zh, tx, yta }; }
  return bast;
}
// ---------- 15/12 (Jakob "kör"): mörker och månen ----------
// Månens höjd (grader) och belysta andel vid tid t - lågprecisionsformel (ca 1°), räcker för symbol och månsken.
function tsMane(t, lat, lon) {
  const r = Math.PI / 180, d = t / 864e5 + 2440587.5 - 2451545, L = 218.316 + 13.176396 * d, Mm = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d;
  const ll = (L + 6.289 * Math.sin(Mm * r)) * r, bb = 5.128 * Math.sin(F * r) * r, e = 23.4397 * r;
  const ra = Math.atan2(Math.sin(ll) * Math.cos(e) - Math.tan(bb) * Math.sin(e), Math.cos(ll)), de = Math.asin(Math.sin(bb) * Math.cos(e) + Math.cos(bb) * Math.sin(e) * Math.sin(ll));
  const H = (280.16 + 360.9856235 * d + lon) * r - ra, fi = lat * r, alt = Math.asin(Math.sin(fi) * Math.sin(de) + Math.cos(fi) * Math.cos(de) * Math.cos(H)) / r;
  const Ms = (357.5291 + 0.98560028 * d) * r, ls = Ms + (1.9148 * Math.sin(Ms) + 0.02 * Math.sin(2 * Ms) + 0.0003 * Math.sin(3 * Ms)) * r + (180 + 102.9372) * r;
  const cpsi = Math.cos(bb) * Math.cos(ll - ls), k = (1 - cpsi) / 2, vax = ((((ll - ls) / r) % 360) + 360) % 360 < 180;
  return { alt, k, vax };
}
// Mörkrets styrka 0..1 ur solens höjd e (grader): 0 över horisonten, mjukt upp till 1 vid -12° (nautisk skymning slut)
const tsMork = e => { const u = Math.max(0, Math.min(1, -e / 12)); return u * u * (3 - 2 * u); };
// 15/12: konturlinjer (marching squares) på ett rutnät: kol = [{x, v:[...]}] (null = lucka), Z = höjder (ft) för v-index,
// tro = tröskel. Ger kedjade linjer [[x, y, z], ...].
function tsKontur(kol, Z, tro) {
  const seg = [], pk = (a, b, va, vb) => { const f = (tro - va) / (vb - va); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  for (let j = 0; j + 1 < kol.length; j++) { const A = kol[j], B = kol[j + 1]; if (!A || !B) continue;
    for (let k = 0; k + 1 < Z.length; k++) { const h = [[[A.x, k], A.v[k]], [[B.x, k], B.v[k]], [[B.x, k + 1], B.v[k + 1]], [[A.x, k + 1], A.v[k + 1]]];
      if (h.some(q => !isFinite(q[1]))) continue; const p = [];
      for (let q = 0; q < 4; q++) { const u = h[q], w = h[(q + 1) % 4]; if ((u[1] > tro) !== (w[1] > tro)) p.push(pk(u[0], w[0], u[1], w[1])); }
      if (p.length === 2) seg.push(p); else if (p.length === 4) { seg.push([p[0], p[1]]); seg.push([p[2], p[3]]); } } }
  const nyc = q => q[0].toFixed(2) + "," + q[1].toFixed(3), fri = new Map(); seg.forEach((sg, n) => { for (const q of sg) { const kk = nyc(q); (fri.get(kk) || fri.set(kk, []).get(kk)).push(n); } });
  const anv = new Set(), ut = [], zAv = k => { const a = Math.floor(k), b = Math.min(Z.length - 1, a + 1); return Z[a] + (Z[b] - Z[a]) * (k - a); };
  for (let n = 0; n < seg.length; n++) { if (anv.has(n)) continue; anv.add(n); const L = [seg[n][0], seg[n][1]];
    for (const fram of [true, false]) for (;;) { const end = fram ? L[L.length - 1] : L[0], m = (fri.get(nyc(end)) || []).find(x => !anv.has(x)); if (m === undefined) break; anv.add(m);
      const o = nyc(seg[m][0]) === nyc(end) ? seg[m][1] : seg[m][0]; if (fram) L.push(o); else L.unshift(o); }
    ut.push(L.map(q => { const z = zAv(q[1]); return [Math.max(TS_X0, Math.min(TS_X1, q[0])), tsY(z), z]; })); }
  return ut.filter(L => L.length > 1);
}
const tsTid = x => { const T = TS.T; let a = T.fran, b = T.till; for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (tsX(m) < x) a = m; else b = m; } return (a + b) / 2; };

function tsText(g, x, y, t, o) { o = o || {}; const e = tsEl("text", { x, y, "font-size": o.fs || 11, fill: o.f || "#111", "text-anchor": o.a || "middle", "font-weight": o.w || 600, class: "tst", "font-family": "Arial, Helvetica, sans-serif" }, t);
  // 15/12 (Jakob): alla texter inne i bilden får en vit kant (blanking)
  if (o.halo === undefined && x >= TS_X0 && x <= TS_X1 && y >= TS_Y0 && y <= TS_Y1 + 2) o.halo = 2.5;
  // 15/12 (Jakob): huvudvädrets sikt och molnbas understrukna - en egen tjock linje (text-decoration blev tunn under den vita kanten)
  if (o.halo) { e.setAttribute("stroke", "#fff"); e.setAttribute("stroke-width", o.halo); e.setAttribute("paint-order", "stroke"); e.setAttribute("stroke-linejoin", "round"); }   // 15/12 (Jakob): vit kant så texten syns mot moln och regn
  g.append(e);
  if (o.under) { let b = null; try { b = e.getBBox(); } catch (x) {} if (b && b.width) { const yy = y + Math.max(2, (o.fs || 11) * 0.22);
      g.append(tsEl("line", { x1: b.x, x2: b.x + b.width, y1: yy, y2: yy, stroke: "#fff", "stroke-width": 4, "stroke-linecap": "round" }));
      g.append(tsEl("line", { x1: b.x, x2: b.x + b.width, y1: yy, y2: yy, stroke: o.f || "#111", "stroke-width": Math.max(1.6, (o.fs || 11) * 0.14), "stroke-linecap": "round" })); } }
  return e; }
// molnform: platt bas, bucklig topp
// 5/12 (Jakob, efter exemplen): moln som i PP-bilderna - vit fyllning, svart kant, runda bubblor upptill och några
// små inre bågar. Ett moln = en sluten kontur (medsols: vänster sida upp, bubblor åt höger, höger sida ner, platt botten).
function tsPuff(xa, xb, yb, yt, r, inre = true) {
  const w = Math.max(8, xb - xa), h = Math.max(6, yb - yt), n = Math.max(2, Math.round(w / Math.max(14, Math.min(34, h * 1.1))));
  const P = []; for (let k = 0; k <= n; k++) { const kant = k === 0 || k === n; P.push([xa + w * k / n, kant ? yb - h * (0.4 + r() * 0.15) : yt + h * (0.1 + r() * 0.3)]); }
  const f = v => v.toFixed(1), s0 = Math.min(w * 0.12, h * 0.25);
  let d = "M" + f(xa + s0) + "," + f(yb) + " Q" + f(xa) + "," + f(yb) + " " + f(xa) + "," + f(Math.max(P[0][1], yb - s0)) + " L" + f(P[0][0]) + "," + f(P[0][1]);
  for (let k = 1; k <= n; k++) { const dx = P[k][0] - P[k - 1][0], dy = P[k][1] - P[k - 1][1], rx = Math.hypot(dx, dy) / 2 * (1.02 + r() * 0.25), ry = Math.min(rx * (0.7 + r() * 0.3), h * 0.6);
    d += " A" + f(rx) + "," + f(ry) + " 0 0 1 " + f(P[k][0]) + "," + f(P[k][1]); }
  d += " L" + f(xb) + "," + f(Math.max(P[n][1], yb - s0)) + " Q" + f(xb) + "," + f(yb) + " " + f(xb - s0) + "," + f(yb) + " Z";
  if (inre && h >= 12) for (let k = 1; k < n; k += 2) { const x = P[k][0] - 4 + r() * 4, y = Math.min(yb - 4, P[k][1] + h * (0.25 + r() * 0.15)), b = Math.min(7, w / n * 0.35);
    d += " M" + f(x - b) + "," + f(y) + " q" + f(b) + "," + f(-b * 0.7) + " " + f(b * 2) + ",0"; }
  return d;
}
// TAF-moln: BKN/OVC ett sammanhängande moln, FEW/SCT en rad separata moln med luckor (som i exemplen)
function tsMolnPath(x0, x1, yb, yt, fro, n, inre = true) {
  const r = tsSlump(fro), w = x1 - x0, h = Math.max(6, yb - yt);
  if (n !== "FEW" && n !== "SCT") return tsPuff(x0, x1, yb, yt, r, inre);
  const hp = Math.min(h, 30), bw = Math.max(40, Math.min(90, hp * 3.2)), tack = n === "FEW" ? 0.35 : 0.6, antal = Math.max(1, Math.round(w * tack / bw)), steg = w / antal;
  let d = ""; for (let k = 0; k < antal; k++) { const c = x0 + steg * (k + 0.5) + (r() - 0.5) * steg * 0.2, bb = Math.min(steg * 0.95, bw * (0.8 + r() * 0.35));
    d += tsPuff(c - bb / 2, c + bb / 2, yb - r() * 3, yb - hp * (0.8 + r() * 0.25), r, inre) + " "; }
  return d;
}
// 15/12 (Jakob): skiktmoln med platt undersida och lite trasig ovansida (inga runda bullar när det inte är konvektivt)
// 15/12 (Jakob): moln som tar slut inne i bilden får en trasig, skiktad kant - tungor åt sidan och lösa flak utanför.
// xk = kantens läge, ritas från y=ya till y=yb_, dir = +1 högerkant / -1 vänsterkant, ins = hur djupt tungorna går in.
const TS_KANT_MJUK = true;   // 15/12 kväll (Jakob): tungor/lösa flak såg konstiga ut - mjuka rundade ändar
function tsKant(xk, ya, yb_, dir, ins, r, losa) {
  const f = v => v.toFixed(1); if (dir > 0 ? xk >= TS_X1 - 2 : xk <= TS_X0 + 2) return " L" + f(xk) + "," + f(ya) + " L" + f(xk) + "," + f(yb_);   /* vid bildkanten: rak lodrät kant */
  if (TS_KANT_MJUK) { const x_ = xk - dir * 6, h = Math.abs(ya - yb_), ut = Math.min(16, Math.max(5, h * 0.35)), ym = (ya + yb_) / 2;   /* 15/12 kväll: mjuk rundad nos */
    return " L" + f(x_) + "," + f(ya) + " Q" + f(x_ + dir * ut * 0.9) + "," + f(ya + (yb_ - ya) * 0.05) + " " + f(x_ + dir * ut) + "," + f(ym) + " Q" + f(x_ + dir * ut * 0.9) + "," + f(yb_ - (yb_ - ya) * 0.05) + " " + f(x_) + "," + f(yb_); }
  // skikt med olika tjocklek; varje skikt en rundad tunga som sticker ut olika långt (aldrig utanför xk)
  const H = ya - yb_, hs = []; let kvar = Math.abs(H); while (kvar > 0) { const h = Math.min(kvar, 18 + r() * 16); hs.push(h); kvar -= h; }
  // tungorna: nästan vågrät undersida ut till en spetsig, lite rundad ände, sluttande ovansida tillbaka; längden varierar mycket
  let p = "", y0 = ya, nt = xk - dir * ins * (0.6 + r() * 0.4); p += " L" + f(nt) + "," + f(y0);
  for (const hh of hs) { const h = Math.sign(H) * hh, ext = r(), tip = xk - dir * ins * (1 - ext) * 0.85 + dir * 5 * ext * ext, ym = y0 - h * (0.25 + r() * 0.2);
    const nt2 = xk - dir * ins * (0.55 + r() * 0.45);
    p += " Q" + f((nt + tip) / 2) + "," + f(ym + h * 0.15) + " " + f(tip - dir * 3) + "," + f(ym + h * 0.06) + " Q" + f(tip + dir * 2) + "," + f(ym) + " " + f(tip - dir * 3) + "," + f(ym - h * 0.1) + " Q" + f((tip + nt2) / 2) + "," + f(y0 - h * 0.85) + " " + f(nt2) + "," + f(y0 - h); nt = nt2;   /* rundade tungor */
    if (losa && r() < 0.2) { const w_ = 10 + r() * 16, xl = xk + dir * (6 + r() * 18), yl = ym; if (xl > TS_X0 + 4 && xl < TS_X1 - 4) losa.push([dir > 0 ? xl : xl - w_, yl, w_]); }
    y0 -= h; }
  return p + " L" + f(xk - dir * 4) + "," + f(yb_);
}
const tsLosa = losa => losa.map(([xl, yl, w_]) => " M" + xl.toFixed(1) + "," + yl.toFixed(1) + " q" + (w_ / 2).toFixed(1) + ",-3.2 " + w_.toFixed(1) + ",0 q-" + (w_ / 2).toFixed(1) + ",2.4 -" + w_.toFixed(1) + ",0 Z").join("");   // tunna linsformade flak
function tsSkiktPath(x0, x1, yb, yt, r) {
  const f = v => v.toFixed(1), h = Math.max(5, yb - yt), st = 7, amp = Math.min(5, h * 0.3);
  if (h > 40) {   // 15/12: tjocka skikt (t.ex. TAF-moln som når modellens topp) - trasiga ändar
    const ins = Math.min(30, (x1 - x0) * 0.12), losa = []; let d = "M" + f(x0 + 3) + "," + f(yb) + " L" + f(x1 - 3) + "," + f(yb) + tsKant(x1, yb, yt + 2, 1, ins, r, losa);
    for (let x = x1 - st; x > x0 + 2; x -= st) { const hack = r() < 0.18 ? amp * 1.6 : 0; d += " L" + f(x + (r() - 0.5) * 3) + "," + f(yt + r() * amp + hack); }
    const k = tsKant(x0, yb, yt + 2, -1, ins, r, losa).trim().split(" L").filter(Boolean).reverse();
    return d + (x0 <= TS_X0 + 2 ? " L" + f(x0) + "," + f(yb) : k.map(q => " L" + q).join("") + " L" + f(x0 + 3) + "," + f(yb)) + " Z" + tsLosa(losa); }
  let d = "M" + f(x0 + 3) + "," + f(yb) + " L" + f(x1 - 3) + "," + f(yb) + " Q" + f(x1 + 1) + "," + f(yb) + " " + f(x1) + "," + f(yt + h * 0.35);
  for (let x = x1 - st; x > x0 + 2; x -= st) { const hack = r() < 0.18 ? amp * 1.6 : 0; d += " L" + f(x + (r() - 0.5) * 3) + "," + f(yt + r() * amp + hack); }
  return d + " L" + f(x0) + "," + f(yt + h * 0.35) + " Q" + f(x0 - 1) + "," + f(yb) + " " + f(x0 + 3) + "," + f(yb) + " Z";
}
// FEW/SCT som separata trasiga bitar, BKN/OVC som ett sammanhängande trasigt skikt (icke-konvektivt)
function tsSkiktBitar(x0, x1, yb, yt, fro, n) {
  const r = tsSlump(fro); if (n !== "FEW" && n !== "SCT") return tsSkiktPath(x0, x1, yb, yt, r);
  const w = x1 - x0, bw = 70, antal = Math.max(1, Math.round(w * (n === "FEW" ? 0.35 : 0.6) / bw)), steg = w / antal, yt2 = Math.max(yt, yb - 22); let d = "";
  for (let k = 0; k < antal; k++) { const c = x0 + steg * (k + 0.5) + (r() - 0.5) * steg * 0.2, bb = Math.min(steg * 0.95, bw * (0.8 + r() * 0.35)); d += tsSkiktPath(c - bb / 2, c + bb / 2, yb, yt2, r) + " "; }
  return d;
}
// 15/12 (Jakob, exemplet "Time Cross Section MAL/SAB"): medelhöga/höga skikt som tunna, platta band med småvågig kant
// 15/12 (Jakob, exempel "altocumulus"): typiskt flak - en lång tunn lins med spetsiga ändar, lite bucklig ovansida
// och ett par utdragna streck i bakkanten
function tsBandPath(x0, x1, yc, h, r, utanStreck) {
  const f = v => v.toFixed(1), w = Math.max(20, x1 - x0), st = 10, top = x => yc - h * 0.55 * Math.pow(Math.sin(Math.PI * (x - x0) / w), 0.6), bot = x => yc + h * 0.3 * Math.pow(Math.sin(Math.PI * (x - x0) / w), 0.8);
  let d = "M" + f(x0) + "," + f(yc);
  for (let x = x0 + st; x < x1; x += st) d += " Q" + f(x - st / 2) + "," + f(bot(x - st / 2) + r() * 1.2) + " " + f(x) + "," + f(bot(x));
  d += " L" + f(x1) + "," + f(yc);
  for (let x = x1 - st; x > x0; x -= st) d += " Q" + f(x + st / 2) + "," + f(top(x + st / 2) - 1 - r() * 2.2) + " " + f(x) + "," + f(top(x));
  d += " Z";
  // 28/12 (Jakob: strecken i bakkanten "ser lite konstiga ut") - avstängda, flaket ritas rent som de korta flaken
  if (false && !utanStreck && w >= 80) for (let k = 0; k < 2; k++) { const y = yc - 1 + k * 3; d += " M" + f(x1 - 4) + "," + f(y) + " q" + f(9 + r() * 6) + "," + f(0.5 + r()) + " " + f(16 + r() * 10) + "," + f(k ? 2 : -1); }   // streck i bakkanten
  return d;
}
function tsBandPathGammal(x0, x1, yc, h, r) {
  const f = v => v.toFixed(1), yt = yc - h / 2, yb = yc + h / 2, st = 13;
  let d = "M" + f(x0 + h / 2) + "," + f(yb);
  for (let x = x0 + h / 2 + st; x < x1 - h / 2; x += st) d += " Q" + f(x - st / 2) + "," + f(yb + 1.5 + r() * 2) + " " + f(x) + "," + f(yb);
  d += " Q" + f(x1 + 2) + "," + f(yc) + " " + f(x1 - h / 2) + "," + f(yt);
  for (let x = x1 - h / 2 - st; x > x0 + h / 2; x -= st) d += " Q" + f(x + st / 2) + "," + f(yt - 1.5 - r() * 2.5) + " " + f(x) + "," + f(yt);
  return d + " Q" + f(x0 - 2) + "," + f(yc) + " " + f(x0 + h / 2) + "," + f(yb) + " Z";
}
// snö som stjärnor (sexuddiga, som i exemplen)
function tsStjarna(g, x, y, s = 4.5, farg = "#111") {
  let d = ""; for (const v of [0, 60, 120]) { const a = (v + 90) * Math.PI / 180, dx = Math.cos(a) * s, dy = Math.sin(a) * s; d += "M" + (x - dx).toFixed(1) + "," + (y - dy).toFixed(1) + " L" + (x + dx).toFixed(1) + "," + (y + dy).toFixed(1) + " "; }
  g.append(tsEl("path", { d, stroke: farg, "stroke-width": 1.1, fill: "none", "stroke-linecap": "round" }));
}
// skiktmoln (medelhöga/höga, tjocka): långsträckt flak med lite ojämna kanter och grå undersida
function tsFlakPath(pts, fro) {
  const r = tsSlump(fro), ip = (x, k) => { if (x <= pts[0].x) return pts[0][k]; for (let i = 1; i < pts.length; i++) if (x <= pts[i].x) { const a = pts[i - 1], b = pts[i]; return a[k] + (b[k] - a[k]) * (x - a.x) / Math.max(1e-6, b.x - a.x); } return pts[pts.length - 1][k]; };
  const x0 = pts[0].x, x1 = pts[pts.length - 1].x, f = v => v.toFixed(1), st = 12;
  const vk = x0 <= TS_X0 + 2;   /* 15/12 (Jakob): vid bildkanten lodrätt längs y-axeln */
  let d = "M" + f(vk ? x0 : x0 + 4) + "," + f(ip(x0, "yb"));
  // 15/12 (Jakob: "ser AI-gjort ut, jämnare"): under- och ovansida UTJÄMNADE (medel över ±16 px, så timvisa hopp i modellens
  // topp blir mjuka sluttningar) och ritade som mjuka kurvor (kvadratiska genom mittpunkter) med lugna vågor i stället för taggar
  const sm = (x, k) => { let a = 0; for (const dx of [-16, -8, 0, 8, 16]) a += ip(Math.max(x0, Math.min(x1, x + dx)), k); return a / 5; };
  const mjuk = P => { let q = " L" + f(P[0][0]) + "," + f(P[0][1]); for (let i = 1; i < P.length - 1; i++) q += " Q" + f(P[i][0]) + "," + f(P[i][1]) + " " + f((P[i][0] + P[i + 1][0]) / 2) + "," + f((P[i][1] + P[i + 1][1]) / 2); return q + " L" + f(P[P.length - 1][0]) + "," + f(P[P.length - 1][1]); };
  const ph = r() * 6, ph2 = r() * 6, Pb = [];
  for (let x = x0 + 4; x < x1 - 4; x += 9) { const yb = sm(x, "yb"), hh = yb - sm(x, "yt"); Pb.push([x, yb - (hh > 20 ? 1.6 * (1 + Math.sin(x / 8 + ph)) : 0)]); }
  if (Pb.length > 1) d += mjuk(Pb);
  // 15/12 (Jakob): kant inne i bilden trasig och skiktad (tungor åt sidan + lösa flak), vid bildkanten rak
  const ins = Math.min(22, (x1 - x0) * 0.1), losa = [], kant = (xk, ya, yb_, dir) => tsKant(xk, ya, yb_, dir, ins, r, losa);
  // 15/12 kväll (Jakob: "fortsatt konstiga molnkanter kl 8z"): ände inne i bilden = mjuk rundad nos (under- och översidan
  // möts i en båge) i stället för tungor och lösa flak; vid bildkanten rak
  const nos = (xk, ya, yb_, dir) => { if (dir > 0 ? xk >= TS_X1 - 2 : xk <= TS_X0 + 2) return " L" + f(xk) + "," + f(ya) + " L" + f(xk) + "," + f(yb_);
    const h = Math.abs(ya - yb_), ut = Math.min(16, Math.max(5, h * 0.35)), ym = (ya + yb_) / 2;
    return " Q" + f(xk + dir * ut * 0.9) + "," + f(ya + (yb_ - ya) * 0.05) + " " + f(xk + dir * ut) + "," + f(ym) + " Q" + f(xk + dir * ut * 0.9) + "," + f(yb_ - (yb_ - ya) * 0.05) + " " + f(xk) + "," + f(yb_); };
  d += nos(x1 - 6, ip(x1, "yb"), ip(x1, "yt"), 1);
  // 15/12 (Jakob): ovansidan lite trasig (taggig) i stället för runda bullar
  { const Pt = []; for (let x = x1 - 6; x > x0 + 4; x -= 9) { const yt = sm(x, "yt"), hh = sm(x, "yb") - yt; Pt.push([x, yt + Math.min(3, hh * 0.12) * (1 + Math.sin(x / 11 + ph2)) + r() * 0.8]); }
    if (Pt.length > 1) d += mjuk(Pt); }
  { const ya = ip(x0, "yt"), yb_ = ip(x0, "yb"); if (vk) d += " L" + f(x0) + "," + f(ya) + " L" + f(x0) + "," + f(yb_);
    else d += " L" + f(x0 + 6) + "," + f(ya) + nos(x0 + 6, ya, yb_, -1); }
  d += " L" + f(x0 + 4) + "," + f(ip(x0, "yb")) + " Z";
  d += tsLosa(losa);   // lösa flak utanför kanten
  // några långa streck inne i flaket
  for (let k = 0; k < Math.round((x1 - x0) / 55); k++) { const xa = x0 + 10 + r() * (x1 - x0 - 60), y = (ip(xa, "yb") + ip(xa, "yt")) / 2 + (r() - 0.5) * 3; const L_ = 25 + r() * 35, b_ = (r() < 0.5 ? -1 : 1) * (2 + r() * 3); d += " M" + f(xa) + "," + f(y) + " q" + f(L_ / 2) + "," + f(b_) + " " + f(L_) + "," + f(r() * 2 - 1); }   // 15/12 (Jakob): lätt böjda streck, åt olika håll
  return d;
}
// cirrus: krokar (lång båge som svänger upp i en krok i högra änden)
function tsCirrus(g, x0, x1, y, fro) {
  const r = tsSlump(fro), n = Math.max(1, Math.round((x1 - x0) / 70));
  for (let k = 0; k < n; k++) { const xa = x0 + (x1 - x0) * k / n + r() * 10, L = Math.min(60, (x1 - x0) / n * 0.9), yy = y + (r() - 0.5) * 8;
    g.append(tsEl("path", { d: "M" + xa.toFixed(1) + "," + yy.toFixed(1) + " C" + (xa + L * 0.6).toFixed(1) + "," + yy.toFixed(1) + " " + (xa + L * 1.05).toFixed(1) + "," + (yy - 4).toFixed(1) + " " + (xa + L * 0.95).toFixed(1) + "," + (yy - 11).toFixed(1), fill: "none", stroke: "#222", "stroke-width": 1.1, "stroke-linecap": "round" })); }
}
// 5/12: schematiskt modellmoln med bas och topp som följer modellen timme för timme (pts = [{x, yb, yt}] i x-ordning)
function tsMolnPathVar(pts, fro) {
  const r = tsSlump(fro), ip = (x, k) => { if (x <= pts[0].x) return pts[0][k]; for (let i = 1; i < pts.length; i++) if (x <= pts[i].x) { const a = pts[i - 1], b = pts[i]; return a[k] + (b[k] - a[k]) * (x - a.x) / Math.max(1e-6, b.x - a.x); } return pts[pts.length - 1][k]; };
  const x0 = pts[0].x, x1 = pts[pts.length - 1].x, w = x1 - x0, hm = Math.max(6, pts.reduce((m, p) => m + p.yb - p.yt, 0) / pts.length);
  const n = Math.max(1, Math.round(w / Math.max(12, Math.min(26, hm * 1.4))));
  let d = "M" + x0.toFixed(1) + "," + pts[0].yb.toFixed(1);
  for (const p of pts) d += " L" + p.x.toFixed(1) + "," + p.yb.toFixed(1);
  const hT = x => Math.max(6, ip(x, "yb") - ip(x, "yt"));
  d += " L" + x1.toFixed(1) + "," + (ip(x1, "yt") + hT(x1) * 0.3).toFixed(1);
  for (let k = n; k > 0; k--) { const xa = x0 + w * k / n, xb = x0 + w * (k - 1) / n, xm = (xa + xb) / 2, h = hT(xm), top = ip(xm, "yt") - Math.min(6, h * 0.25) * (0.4 + r() * 0.8);
    const ye = ip(xb, "yt") + Math.min(h * 0.45, 4 + h * (0.15 + r() * 0.15)), rx = (xa - xb) / 2 * (1.02 + r() * 0.2), ry = Math.min(rx * (0.7 + r() * 0.3), h * 0.6);
    void top; d += " A" + rx.toFixed(1) + "," + ry.toFixed(1) + " 0 0 0 " + xb.toFixed(1) + "," + ye.toFixed(1); }
  return d + " Z";
}
// 15/12 (Jakob, exempel "CB"): torn av bubblor (cumulusstapel) som smalnar av uppåt och ett platt, utdraget städ
// med trasiga ändar, längre åt höger (nedströms). Städet hålls inom diagrammet.
function tsCbPath(x0, x1, yb, yt) {
  const r = tsSlump(Math.round(x0 * 7 + yb)), f = v => v.toFixed(1), w = Math.max(24, Math.min(64, x1 - x0)), m = (x0 + x1) / 2, h = Math.max(40, yb - yt);   /* tornet högst 64 px brett */
  const ya = yt + Math.min(16, h * 0.14), aT = yt, vL = Math.max(TS_X0 + 3, m - w * 0.9), hR = Math.min(TS_X1 - 3, m + w * 1.5), tw = w * 0.5;
  const nb = Math.max(3, Math.round((yb - ya) / 22)), sid = (k, dir) => { const t = k / nb; return m + dir * (tw * (1 - 0.35 * t)); };
  let d = "M" + f(m - tw) + "," + f(yb) + " L" + f(m + tw) + "," + f(yb);
  for (let k = 0; k < nb; k++) { const ya_ = yb - (yb - ya) * k / nb, yb_ = yb - (yb - ya) * (k + 1) / nb, xa = sid(k, 1), xb = sid(k + 1, 1);   // högra sidan: bubblor
    d += " A" + f((ya_ - yb_) * 0.6) + "," + f((ya_ - yb_) * 0.55) + " 0 0 0 " + f(xb + (r() - 0.3) * 4) + "," + f(yb_); void xa; }
  // städets undersida ut åt höger med trasig ände, platt topp tillbaka, undersida åt vänster
  d += " Q" + f(m + w * 0.6) + "," + f(ya + 1) + " " + f(hR - 14) + "," + f(ya - 1) + " L" + f(hR - 4) + "," + f(ya + 2) + " L" + f(hR - 10) + "," + f(ya - 3) + " L" + f(hR) + "," + f(ya - 5) + " L" + f(hR - 8) + "," + f(aT + 3);
  for (let x = hR - 18; x > vL + 10; x -= 16) d += " L" + f(x) + "," + f(aT + r() * 2);
  d += " L" + f(vL + 4) + "," + f(aT + 3) + " L" + f(vL) + "," + f(ya - 3) + " L" + f(vL + 8) + "," + f(ya) + " Q" + f(m - w * 0.5) + "," + f(ya + 1) + " " + f(sid(nb, -1)) + "," + f(ya + 4);
  for (let k = nb; k > 0; k--) { const ya_ = yb - (yb - ya) * k / nb, yb_ = yb - (yb - ya) * (k - 1) / nb;   // vänstra sidan neråt: bubblor
    d += " A" + f((yb_ - ya_) * 0.6) + "," + f((yb_ - ya_) * 0.55) + " 0 0 0 " + f(sid(k - 1, -1) - (r() - 0.3) * 4) + "," + f(yb_); }
  return d + " Z";
}
// 31/12 (Jakob, felrapport 46: "alla moln ska vara egna objekt"): ett molnobjekt vars path består av flera fristående
// moln (slutna delbanor, t.ex. SCT-bubblor eller modellmolnets delar) delas upp - ett objekt per slutet moln. Öppna
// delbanor (inre streck) följer med det moln vars ruta de börjar i. Delarna skalas vid storleksändring (inget data-ma).
function tsDelaMoln(obj) {
  for (const g of [...obj.querySelectorAll('g.tso[data-typ="moln"], g.tso[data-typ="modellmoln"]')]) {
    const paths = [...g.children].filter(c => c.tagName === "path"); if (paths.length !== 1 || [...g.children].some(c => c.tagName === "text")) continue;
    const P0 = paths[0], d = P0.getAttribute("d") || "", subs = d.match(/M[^M]*/gi) || []; if (subs.length < 2) continue;
    const slutna = subs.filter(x => /z\s*$/i.test(x)); if (slutna.length < 2) continue;
    const ruta = x => { const t = tsEl("path", { d: x }); obj.append(t); let b = null; try { b = t.getBBox(); } catch (e) {} t.remove(); return b; };
    const grp = slutna.map(x => ({ d: x, b: ruta(x) })).filter(q => q.b);
    if (grp.length < 2) continue;
    for (const x of subs.filter(y => !/z\s*$/i.test(y))) { const m = x.match(/M\s*(-?[\d.]+)[ ,](-?[\d.]+)/i); if (!m) continue; const px = +m[1], py = +m[2];
      const h = grp.find(q => px >= q.b.x - 2 && px <= q.b.x + q.b.width + 2 && py >= q.b.y - 2 && py <= q.b.y + q.b.height + 2) || grp[0]; h.d += " " + x; }
    const titel = (g.querySelector("title") || {}).textContent || "moln";
    for (const q of grp) { const ng = tsObj(obj, g.dataset.typ, titel); const np = P0.cloneNode(false); np.removeAttribute("data-ma"); np.setAttribute("d", q.d); ng.append(np); g.parentNode.insertBefore(ng, g); }
    g.remove();
  }
}
// 31/12 (Jakob, felrapport 46): TCU som ett litet CB - högt cumulustorn med bubbliga sidor och blomkålstopp, inget städ
function tsTcuPath(x0, x1, yb, yt) {
  const r = tsSlump(Math.round(x0 * 5 + yb)), f = v => v.toFixed(1), w = Math.max(22, Math.min(56, x1 - x0)), m = (x0 + x1) / 2, h = Math.max(30, yb - yt), tw = w / 2, ytop = yb - h;
  const yS = ytop + Math.min(h * 0.35, tw * 1.1), nb = Math.max(2, Math.round((yb - yS) / 20)), sid = (k, dir) => m + dir * tw * (1 - 0.18 * k / nb);
  let d = "M" + f(m - tw) + "," + f(yb) + " L" + f(m + tw) + "," + f(yb);
  for (let k = 0; k < nb; k++) { const ya_ = yb - (yb - yS) * k / nb, yb_ = yb - (yb - yS) * (k + 1) / nb;   // högra sidan uppåt: bubblor
    d += " A" + f((ya_ - yb_) * 0.6) + "," + f((ya_ - yb_) * 0.55) + " 0 0 0 " + f(sid(k + 1, 1) + (r() - 0.3) * 3) + "," + f(yb_); }
  // blomkålstoppen: tre kupoler, den mittersta högst
  const xr = sid(nb, 1), xl = sid(nb, -1), p = [[m + tw * 0.38, ytop + (yS - ytop) * (0.25 + r() * 0.15)], [m - tw * 0.12, ytop], [m - tw * 0.55, ytop + (yS - ytop) * (0.3 + r() * 0.15)], [xl, yS]];
  let q = [xr, yS]; for (const [x, y] of p) { const rr = Math.hypot(x - q[0], y - q[1]) * 0.62; d += " A" + f(rr) + "," + f(rr * 0.95) + " 0 0 0 " + f(x) + "," + f(y); q = [x, y]; }
  for (let k = nb; k > 0; k--) { const ya_ = yb - (yb - yS) * k / nb, yb_ = yb - (yb - yS) * (k - 1) / nb;   // vänstra sidan neråt
    d += " A" + f((yb_ - ya_) * 0.6) + "," + f((yb_ - ya_) * 0.55) + " 0 0 0 " + f(sid(k - 1, -1) - (r() - 0.3) * 3) + "," + f(yb_); }
  return d + " Z";
}
function tsCbPathGammal(x0, x1, yb, yt) {   // CB: torn med städ (städet hålls inom diagrammet)
  const w = x1 - x0, m = (x0 + x1) / 2, sw = Math.min(Math.max(w, 40), (Math.min(m - TS_X0, TS_X1 - m) - 2) / 0.75 * 1, Math.max(w, 40));
  return "M" + x0 + "," + yb + " L" + x1 + "," + yb + " Q" + (x1 + 4) + "," + (yb + yt) / 2 + " " + (m + w * 0.3) + "," + (yt + 14) + " L" + (m + sw * 0.75) + "," + (yt + 4) + " L" + (m + sw * 0.6) + "," + yt +
    " L" + (m - sw * 0.6) + "," + yt + " L" + (m - sw * 0.75) + "," + (yt + 4) + " L" + (m - w * 0.3) + "," + (yt + 14) + " Q" + (x0 - 4) + "," + (yb + yt) / 2 + " " + x0 + "," + yb + " Z";
}
// 15/12 (Jakob): standardsymbolen - en skål, antal lodräta streck = styrka (1 lätt, 2 måttlig, 3 svår); gr 0 = spår (inom parentes)
function tsIsSym(g, x, y, gr, farg) {
  const n = gr >= 4 ? 3 : gr === 3 ? 2 : 1, b = n === 3 ? 9 : 8, xs = n === 1 ? [x] : n === 2 ? [x - 2.5, x + 2.5] : [x - 4, x, x + 4];
  g.append(tsEl("path", { d: "M" + (x - b) + "," + (y - 6) + " Q" + (x - b) + "," + (y + 3) + " " + x + "," + (y + 3) + " Q" + (x + b) + "," + (y + 3) + " " + (x + b) + "," + (y - 6) +
      xs.map(xx => " M" + xx + "," + (y - 8) + " L" + xx + "," + (y + 9)).join(""), fill: "none", stroke: farg, "stroke-width": 1.8, "stroke-linecap": "round" }));
  if (gr === 0) { tsText(g, x - 11, y + 4, "(", { f: farg, fs: 13, w: 400 }); tsText(g, x + 11, y + 4, ")", { f: farg, fs: 13, w: 400 }); }
}
function tsBlixt(g, x, y, farg) { g.append(tsEl("path", { d: "M" + (x + 2) + "," + (y - 8) + " L" + (x - 3) + "," + y + " L" + (x + 1) + "," + y + " L" + (x - 2) + "," + (y + 8) + " L" + (x + 4) + "," + (y - 2) + " L" + x + "," + (y - 2) + " Z", fill: farg })); }
// väder som spridda symboler mellan marken och ytop
const TS_GRON = "#5cb85c";   // nederbörd i grönt som i exemplen (gruppens färg sitter på text, sikt och moln)
function tsVader(par, wx, x0, x1, ytop, farg, fro, siktTxt = null) {
  const r = tsSlump(fro);
  for (const w of wx) {
    const ints = w[0] === "-" ? 0.55 : w[0] === "+" ? 1.6 : 1, k = w.replace(/^[-+]/, "");
    const g = tsObj(par, "vader", w);
    if (/FG|BR/.test(k)) { const w = x1 - x0, xs = siktTxt ? [x0 + Math.min(30, w * 0.2)] : w < 140 ? [x0 + w * 0.8] : [x0 + w * 0.2, x0 + w * 0.8];
      // 15/12 (Jakob): dimtecknet på samma höjd som siktraden; flyttas i sidled om det krockar med en sikttext (slutet av tsRita)
      const nl = k.includes("FG") ? 3 : 2;
      for (const x of xs) { const gs = tsEl("g", { class: "dimsym", "data-x0": x0, "data-x1": x1 }); g.append(gs);
        for (let j = 0; j < nl; j++) { const yy = TS_Y1 - 13 + (j - (nl - 1) / 2) * 5; gs.append(tsEl("line", { x1: x - 9, x2: x + 9, y1: yy, y2: yy, stroke: farg, "stroke-width": 2.2 })); } }
      if (siktTxt) { tsText(g, xs[0] + 13, TS_Y1 - 10, siktTxt, { f: farg, fs: 15, w: 700, a: "start" }); siktTxt = null; }
      if (k.startsWith("FZ")) tsText(g, (x0 + x1) / 2, TS_Y1 - 30, "FZFG", { f: "#c0392b", fs: 11, w: 700, halo: 3 }); continue; }
    if (/TS/.test(k)) { const n = Math.max(1, Math.round((x1 - x0) / 60)); for (let i = 0; i < n; i++) tsBlixt(g, x0 + (i + 0.5) * (x1 - x0) / n, Math.min(TS_Y1 - 30, ytop + 18), farg); }
    const typer = []; if (/SN|SG/.test(k)) typer.push("sn"); if (/RA/.test(k)) typer.push("ra"); if (/DZ/.test(k)) typer.push("dz"); if (/GR|GS|PL/.test(k)) typer.push("gr");
    if (!typer.length) continue;
    const fz = /FZ/.test(k), sh = /SH/.test(k), yt = Math.min(TS_Y1 - 12, ytop + 4), n = Math.round((x1 - x0) * (TS_Y1 - yt) / (typer.length === 1 && typer[0] === "sn" ? 1600 : 700) * ints);
    const mod = TS.modell && TS.mOK;
    for (let i = 0; i < Math.max(2, Math.min(80, n)); i++) {
      const x = x0 + 4 + r() * (x1 - x0 - 8), y = yt + 6 + r() * Math.max(4, TS_Y1 - 26 - yt - 6);
      let ty = typer[i % typer.length], fz_ = fz ? "#c0392b" : TS_GRON;
      // 15/12 (Jakob): ovanför 300 ft avgör modellens temperatur fasen - snö ovanför 0°, regn i varma skikt, underkylt
      // (rött) i minusskikt under ett varmt skikt. Närmast marken gäller TAF:ens väder.
      if (mod && ty !== "gr") { const z = tsHojd(y), f = z > 300 ? tsFas(tsTid(x), z) : null;
        if (f) { const fl = ty === "dz" ? "dz" : "ra"; ty = !TS_SNOFAS ? (ty === "sn" ? "sn" : fl) : f === "sn" ? "sn" : f === "mix" ? (i % 2 ? "sn" : fl) : fl; fz_ = f === "fz" || f === "pl" ? "#c0392b" : TS_GRON; } }   /* 15/12 (Jakob): inga iskorn - omfrusen (pl) visas som underkylt */
      if (ty === "sn") tsStjarna(g, x, y, 4.5);
      else if (ty === "ra") g.append(tsEl("line", { x1: x + 2.5, y1: y - 5, x2: x - 2.5, y2: y + 5, stroke: fz_, "stroke-width": 1.4, "stroke-linecap": "round" }));
      else if (ty === "dz") g.append(tsEl("path", { d: "M" + (x + 2.2) + "," + y + " a2.2,2.2 0 1 1 0,-0.01 Z M" + (x + 2) + "," + (y + 0.6) + " q0.4,3.2 -2.6,4.6", fill: fz_, stroke: fz_, "stroke-width": 1.3, "stroke-linecap": "round" }));   // 15/12 (Jakob): duggkomma, tydligare
      else g.append(tsEl("path", { d: "M" + x + "," + (y - 3) + " L" + (x + 3) + "," + (y + 2) + " L" + (x - 3) + "," + (y + 2) + " Z", fill: "#111" }));
    }
    if (TS_SNOFAS && TS.modell && TS.mOK && /RA|DZ|SN/.test(k) && !par.querySelector('g[data-snoover="' + x0.toFixed(0) + '"]')) {   // 15/12: övergången till snö ovanför 0°
      const gs = tsObj(par, "vader", "Modellen: nederbörden är snö ovanför 0°-nivån"); gs.dataset.snoover = x0.toFixed(0); const m = Math.max(3, Math.min(14, Math.round(n * 0.25)));
      for (let j = 0; j < m; j++) { const x = x0 + 4 + r() * (x1 - x0 - 8), i_ = tsMi(tsTid(x)), z0 = tsNoll(i_); if (!isFinite(z0) || tsY(z0) > ytop) continue;
        // 15/12 (Jakob): lite längre ner - snön smälter inte direkt under 0°; fasen ur modellen avgör hur långt (snö/blandat)
        const z = z0 - 1300 + r() * 2000, L = tsMoln(i_) || [], f_ = tsFas(tsTid(x), z); if (!L.some(l => l.c >= 40 && l.ft0 <= z && z <= l.ft1) || (f_ !== "sn" && f_ !== "mix") || tsY(z) > ytop - 4) continue;   // bara inne i modellens moln
        tsStjarna(gs, x, tsY(z), 4); } }
    const etk = (fz ? "FZ" : "") + (sh ? "SH" : "");
    // 15/12 (Jakob): FZ-texten större och nära marken - FZRA/FZDZ betyder underkylt vid marken
    if (fz) { const e = tsText(g, (x0 + x1) / 2, TS_Y1 - 50, (sh ? "▽ " : "") + w, { f: "#c0392b", fs: 13, w: 700, halo: 3.5 }); e.classList.add("fzt"); e.dataset.x0 = x0; e.dataset.x1 = x1; }   /* flyttas om den krockar (slutet av tsRita) */
    else if (etk) tsText(g, (x0 + x1) / 2, yt + 2, (sh ? "▽ " : "") + w, { f: farg, fs: 9 });
  }
}

// ---------- rita hela bilden ----------
function tsRita() {
  const svg = $("tsSvg"), T = TS.T; if (!svg || !T) return;
  svg.textContent = ""; TS.vald = null; tsMarkera(); TS.skala = tsSkala(T);
  svg.setAttribute("viewBox", "0 0 " + TS_W + " " + TS_H);
  const lat = TS.plats ? TS.plats.lat : NaN, lon = TS.plats ? TS.plats.lon : NaN, mOK = TS.modell && TS.mOK;
  const bas = tsEl("g", { id: "tsBas" }); svg.append(bas);
  // bakgrund: en enda ljusblå ton (5/12: Jakob - ingen skillnad dager/mörker längre, dagsljuset står på egen rad)
  bas.append(tsEl("rect", { x: 0, y: 0, width: TS_W, height: TS_H, fill: "#ffffff" }));
  bas.append(tsEl("rect", { x: TS_X0, y: TS_Y0, width: TS_X1 - TS_X0, height: TS_Y1 - TS_Y0, fill: "#cfe2f6" }));
  // 15/12 (Jakob "kör", knapp "Mörker"): mörkare bakgrund när solen står lågt - solens höjd räknas för varje tid OCH höjd
  // (högre upp ser man förbi horisonten: + horisontens dipp acos(R/(R+h)), ca 3° på 10 km) - därför lutar gränsen som i
  // Ogimets GRAMET. Mjukt: 0 över horisonten -> fullt vid -12°. Knapp "Månsken": månen över horisonten gör mörkret ljusare.
  if (TS.mork && isFinite(lat) && typeof polSol === "function") { const W = Math.round(TS_X1 - TS_X0), Hh = Math.round(TS_Y1 - TS_Y0), st = 3, cv = document.createElement("canvas");
    cv.width = Math.ceil(W / st); cv.height = Math.ceil(Hh / st); const cx = cv.getContext("2d"), im = cx.createImageData(cv.width, cv.height);
    const dip = []; for (let yy = 0; yy < cv.height; yy++) { const z = tsHojd(TS_Y0 + (yy + 0.5) * st) / 3.28084; dip.push(Math.acos(6371000 / (6371000 + Math.max(0, z))) * 180 / Math.PI); }
    for (let xx = 0; xx < cv.width; xx++) { const t = tsTid(TS_X0 + (xx + 0.5) * st), e0 = polSol(t, lat, lon);
      let mk = 0; if (TS.manljus) { const m = tsMane(t, lat, lon); if (m.alt > 0) mk = 0.45 * m.k * Math.min(1, Math.sin(m.alt * Math.PI / 180) * 2); }
      for (let yy = 0; yy < cv.height; yy++) { const dd = tsMork(e0 + dip[yy]) * (1 - mk), o = (yy * cv.width + xx) * 4;
        im.data[o] = 12; im.data[o + 1] = 26; im.data[o + 2] = 64; im.data[o + 3] = Math.round(dd * 0.55 * 255); } }
    cx.putImageData(im, 0, 0);
    bas.append(tsEl("image", { href: cv.toDataURL("image/png"), x: TS_X0, y: TS_Y0, width: TS_X1 - TS_X0, height: TS_Y1 - TS_Y0, preserveAspectRatio: "none", "pointer-events": "none" })); }
  // höjdlinjer och axlar
  for (let i = 0; i < TS_NIV.length; i++) { const y = tsY(TS_NIV[i]);
    if (i) bas.append(tsEl("line", { x1: TS_X0, x2: TS_X1, y1: y, y2: y, stroke: "#ffffff", "stroke-width": 0.7, opacity: 0.8 }));
    if (TS_VNAMN[i]) { tsText(bas, TS_X0 - 6, y + 4, TS_VNAMN[i], { a: "end", fs: 10.5 }); tsText(bas, TS_X1 + 6, y + 4, TS_KM[i], { a: "start", fs: 10.5 }); } }
  bas.append(tsEl("rect", { x: TS_X0, y: TS_Y0, width: TS_X1 - TS_X0, height: TS_Y1 - TS_Y0, fill: "none", stroke: "#1f3b63", "stroke-width": 1.2 }));
  tsText(bas, TS_X0 - 6, TS_Y0 - 8, "ft AGL · FL", { a: "end", fs: 9, w: 400, f: "#334" }); tsText(bas, TS_X1 + 6, TS_Y0 - 8, "km AGL", { a: "start", fs: 9, w: 400, f: "#334" });
  // rubrik
  const namn = TS.plats ? TS.plats.namn : T.icao, d0 = new Date(T.fran);
  tsText(bas, 14, 22, "Time Cross Section " + namn, { a: "start", fs: 16, w: 700, f: "#1f3b63" });
  tsText(bas, 14, 38, (T.amd ? "TAF AMD " : "TAF ") + T.icao + (T.utgTxt ? " " + T.utgTxt : "") + " · " + tsP2(d0.getUTCDate()) + tsP2(d0.getUTCHours()) + "/" + tsP2(new Date(T.till).getUTCDate()) + tsP2(new Date(T.till).getUTCHours()) + (mOK ? " · modell MEPS " + M.dtg.slice(9) : ""), { a: "start", fs: 10, w: 400, f: "#334" });
  tsText(bas, TS_W - 14, 22, d0.getUTCFullYear() + "-" + tsP2(d0.getUTCMonth() + 1) + "-" + tsP2(d0.getUTCDate()), { a: "end", fs: 13, w: 700, f: "#1f3b63" });
  // 28/12 (Jakob "Kör alla 3"): utgången TAF får en stämpel i bilden (följer med i PNG och PowerPoint)
  if (tsUtgangen(T)) { bas.append(tsEl("rect", { x: TS_X1 - 226, y: 27, width: 222, height: 16, rx: 3, fill: "#fde68a", stroke: "#b45309", "stroke-width": 1 }));
    tsText(bas, TS_X1 - 115, 39, "UTGÅNGEN – gällde till " + tsTidTxt(T.till), { a: "middle", fs: 10.5, w: 700, f: "#92400e", halo: 0 }); }
  // rader under
  const RY = { tid: TS_Y1 + 15, vind: TS_Y1 + 32, qnh: TS_Y1 + 49, dag: TS_Y1 + 66 };
  for (const [k, t] of [["vind", "Wind"], ["qnh", "QNH"], ["dag", "Daylight"]]) tsText(bas, TS_X0 - 6, RY[k], t, { a: "end", fs: 9.5, w: 400, f: "#334" });
  for (const k of ["vind", "qnh", "dag"]) bas.append(tsEl("line", { x1: 8, x2: TS_W - 8, y1: RY[k] + 5, y2: RY[k] + 5, stroke: "#d5dce4", "stroke-width": 0.6 }));
  // tidsraden: streck varje timme, men siffror bara vid start, slut och tider där en grupp börjar eller slutar (5/12)
  for (let t = Math.ceil(T.fran / 3600e3) * 3600e3; t <= T.till; t += 3600e3) { const x = tsX(t);
    bas.append(tsEl("line", { x1: x, x2: x, y1: TS_Y1, y2: TS_Y1 + 4, stroke: "#1f3b63" })); }
  const tider = new Set([T.fran, T.till]);
  for (const g of T.grupper.slice(1)) for (const t of [g.fran, g.till]) if (t > T.fran && t < T.till) tider.add(t);
  const tidTxt = t => { const d = new Date(t); return tsP2(d.getUTCHours()) + (d.getUTCMinutes() ? tsP2(d.getUTCMinutes()) : "") + (t === T.till ? "z" : ""); };
  for (const t of tider) { const x = tsX(t); bas.append(tsEl("line", { x1: x, x2: x, y1: TS_Y1, y2: TS_Y1 + 6, stroke: "#1f3b63", "stroke-width": 1.4 }));
    tsText(bas, x, RY.tid, tidTxt(t), { fs: 10 }); }

  const obj = tsEl("g", { id: "tsObj" }); svg.append(obj);
  { const d0 = tsEl("defs"), cp = tsEl("clipPath", { id: "tsYtaKlipp" }); cp.append(tsEl("rect", { x: TS_X0, y: TS_Y0, width: TS_X1 - TS_X0, height: TS_Y1 - TS_Y0 })); d0.append(cp); svg.append(d0); }
  // 15/12 (Jakob "kör"): månsymbol med fas och belyst andel där månen är uppe när det är mörkt (med knappen Mörker)
  if (TS.mork && isFinite(lat) && typeof polSol === "function") { const upp = [[]];
    for (let t = T.fran; t <= T.till; t += 900e3) { const m = tsMane(t, lat, lon), mork = polSol(t, lat, lon) < -6; if (m.alt > 0 && mork) upp[upp.length - 1].push({ t, m }); else if (upp[upp.length - 1].length) upp.push([]); }
    for (const u of upp.filter(u => u.length >= 2)) { const b = u.reduce((a, q) => q.m.alt > a.m.alt ? q : a, u[0]), x = Math.max(TS_X0 + 60, Math.min(TS_X1 - 140, tsX(b.t))), y = TS_Y0 - 8.5, R_ = 6, k = b.m.k;   /* 15/12 (Jakob): ovanför bilden */
      const g = tsObj(obj, "mane", "Månen: " + Math.round(k * 100) + " % belyst, " + (b.m.vax ? "tilltagande" : "avtagande") + ", högst " + Math.round(b.m.alt) + "° över horisonten");
      g.append(tsEl("circle", { cx: x, cy: y, r: R_, fill: "#1e293b", stroke: "#e5e7eb", "stroke-width": 1 }));
      const sid = b.m.vax ? 1 : -1, rx = Math.abs(1 - 2 * k) * R_;   /* belyst del: halvcirkel på den belysta sidan + terminatorellips */
      g.append(tsEl("path", { d: "M" + x + "," + (y - R_) + " A" + R_ + "," + R_ + " 0 0 " + (sid > 0 ? 1 : 0) + " " + x + "," + (y + R_) + " A" + rx.toFixed(2) + "," + R_ + " 0 0 " + ((k > 0.5) === (sid > 0) ? 1 : 0) + " " + x + "," + (y - R_) + " Z", fill: "#fef9c3" }));
      // 15/12 (Jakob): upp- och nedgång bakom procenten (UTC), sökt i 5-minuterssteg högst 18 h bakåt/framåt
      const hm = t => { const d = new Date(t); return tsP2(d.getUTCHours()) + tsP2(d.getUTCMinutes()) + "Z"; }; let upp = null, ned = null;
      for (let t = b.t; t > b.t - 18 * 3600e3; t -= 300e3) if (tsMane(t - 300e3, lat, lon).alt <= 0) { upp = t; break; }
      for (let t = b.t; t < b.t + 18 * 3600e3; t += 300e3) if (tsMane(t + 300e3, lat, lon).alt <= 0) { ned = t; break; }
      tsText(g, x + R_ + 4, y + 3.5, Math.round(k * 100) + " %" + (upp ? "  ↑" + hm(upp) : "") + (ned ? "  ↓" + hm(ned) : ""), { a: "start", fs: 10, f: "#111", halo: 0 }); } }
  const seg = tsHuvud(T), extra = T.grupper.filter(g => g.typ === "TEMPO" || g.typ === "PROB");
  // högsta TAF-bas per timme (under den vinner TAF:en)
  // ritad topp för ett TAF-skikt (median av modellens topp under gruppens timmar, annars schablon)
  // 15/12: konvektivt = TAF:en har skurar, åska, CB eller TCU någonstans (då bubbelmoln, annars trasiga skikt)
  const konv = T.grupper.some(g => (g.d.wx || []).some(w => /SH|TS/.test(w)) || (g.d.moln || []).some(m => m.typ));
  const lagerTopp = (s, m) => { let topp = NaN; if (mOK) { const tt = []; for (let t = Math.ceil(s.fran / 3600e3) * 3600e3; t < s.till; t += 3600e3) { const i = tsMi(t); if (i >= 0) { const v = tsTopp(i, m.h); if (isFinite(v)) tt.push(v); } } if (tt.length) topp = tt.sort((a, b) => a - b)[Math.floor(tt.length / 2)]; }
    if (!isFinite(topp) || topp <= m.h) topp = m.typ === "CB" ? 30000 : m.typ === "TCU" ? 12000 : m.h + (m.h < 1000 ? 700 : m.h < 3000 ? 1500 : 2500);
    if (m.typ === "CB") topp = Math.max(topp, 25000); return topp; };
  // 15/12: samma tak som molnRita (gruppmoln ~18 px, skiktmoln ~40 px) - annars försvann modellmolnen under ett "osynligt" högt TAF-moln
  const ritTopp = (s, m, tempo) => { const t0 = lagerTopp(s, m); if (m.typ) return t0; const yb = tsY(m.h), px = tempo ? 18 : konv ? Infinity : 40; return isFinite(px) ? Math.min(t0, tsHojd(yb - px)) : t0; };
  const tafRitTopp = t => { let mx = 0; for (const s of seg) if (s.fran <= t && s.till > t) for (const m of s.d.moln || []) mx = Math.max(mx, ritTopp(s, m, false));
    for (const s of extra) if (s.fran <= t && s.till > t) for (const m of s.d.moln || []) mx = Math.max(mx, ritTopp(s, m, true)); return mx; };
  const tafBasHog = t => { let mx = -Infinity; for (const s of seg) if (s.fran <= t && s.till > t) for (const m of s.d.moln || []) if (m.n === "BKN" || m.n === "OVC") mx = Math.max(mx, m.h); return mx > -Infinity ? mx : NaN; };
  const tafBas = t => { let mn = Infinity; for (const s of seg) if (s.fran <= t && s.till > t) for (const m of s.d.moln || []) if (m.n === "BKN" || m.n === "OVC") mn = Math.min(mn, m.h); return mn; };
  const ihop = [], djupt = [];   // tidsintervall där modellmolnet sitter ihop med TAF-molnet / där molnen är djupa (front)
  const tafTopp = t => { let mx = 0; for (const s of seg) if (s.fran <= t && s.till > t) for (const m of s.d.moln) mx = Math.max(mx, m.h); for (const g of extra) if (g.fran <= t && g.till > t) for (const m of g.d.moln) mx = Math.max(mx, m.h); return mx; };

  // --- modellobjekt ---
  if (mOK) {
    // 5/12 (Jakob): schematiska moln i stället för suddiga fält. Per timme: skikt = sammanhängande nivåer med minst 40 %
    // molnmängd ovanför högsta TAF-bas (+800 ft). Skikt som överlappar timmen före kopplas ihop till ett moln vars bas
    // och topp följer modellen. Ljusare och tunnare kant än TAF:ens moln.
    const gm = tsObj(obj, "modellmoln", "Moln ur modellen (MEPS medlem 0) ovanför högsta TAF-bas - schematiskt"); gm.setAttribute("clip-path", "url(#tsYtaKlipp)");   /* rundade ändar går inte utanför bilden */
    const defs = tsEl("defs"); defs.innerHTML = '<linearGradient id="tsFlakGr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#f4f4f4"/><stop offset="1" stop-color="#b9b9b9"/></linearGradient>'; svg.prepend(defs);
    const oppna = [], klara = [];
    for (let t = Math.floor(T.fran / 3600e3) * 3600e3; t <= T.till; t += 3600e3) { const i = tsMi(t), tr_ = tafRitTopp(Math.min(t, T.till - 1)), tbh = tafBasHog(Math.min(t, T.till - 1)), gr = tr_ > 0 ? (isFinite(tbh) ? Math.min(tr_ - 50, tbh + 100) : tr_ - 50) : 0;   /* 15/12 (Jakob, ESSA): modellens djupa moln tas med från strax över TAF:ens BKN/OVC-bas (det ritade TAF-molnet kan nå högt i en logaritmisk skala) */   /* 5/12: modellmolnen tar vid direkt där TAF-molnet slutar (ett tjockt lager, inget mellanrum) */ let sk = [];
      const L = i >= 0 ? tsMoln(i) : null;
      if (L) { let cur = null; for (const l of L) { if (l.c >= 40) { if (!cur) cur = { b: l.ft0, t: l.ft1, c: l.c }; else { cur.t = l.ft1; cur.c = Math.max(cur.c, l.c); } } else if (cur) { sk.push(cur); cur = null; } } if (cur) sk.push(cur); }
      // 15/12 (Jakob, ESSA): tunna glipor (< 1500 ft) i ett djupt molnsystem fylls - schematiskt ett sammanhängande moln
      sk = sk.reduce((a, k) => { const f = a[a.length - 1]; if (f && k.b - f.t < 1500 && f.t - f.b + k.t - k.b > 2500) { f.t = k.t; f.c = Math.max(f.c, k.c); } else a.push({ ...k }); return a; }, []);
      sk = sk.map(k => ({ b: Math.max(k.b, gr), t: Math.min(k.t, 31000), c: k.c })).filter(k => k.t - k.b >= 200 && tsY(k.b) - tsY(k.t) >= 4);
      // 15/12 (Jakob): molnen sitter ihop - skiktet som tar vid direkt ovanför TAF-molnet förlängs ner till TAF:ens lägsta BKN/OVC-bas
      const tb_ = tafBas(Math.min(t, T.till - 1)); if (gr > 0 && isFinite(tb_) && sk.length && sk[0].b <= gr + 300) { sk[0].b = tb_; sk[0].ihop = true; }
      const fortsatt = new Set();
      for (const k of sk) { const o = oppna.find(o => !fortsatt.has(o) && o.sist === t - 3600e3 && k.b < o.p[o.p.length - 1].t && k.t > o.p[o.p.length - 1].b);
        const kopplas = o => true;   // 15/12: ihopsatta och fristående timmar får höra till samma moln (annars glipor timme för timme)
        if (o && kopplas(o)) { o.p.push({ tid: t, ...k }); o.sist = t; fortsatt.add(o); } else { const n = { p: [{ tid: t, ...k }], sist: t }; oppna.push(n); fortsatt.add(n); } }
      for (let j = oppna.length - 1; j >= 0; j--) if (!fortsatt.has(oppna[j])) klara.push(...oppna.splice(j, 1)); }
    klara.push(...oppna);
    klara.forEach((o, nr_) => { const P = o.p, pts = P.map(p => ({ x: Math.max(TS_X0, Math.min(TS_X1, tsX(p.tid))), yb: tsY(p.b), yt: tsY(p.t) }));
      const xa = Math.max(TS_X0, tsX(P[0].tid - 1800e3)), xb = Math.min(TS_X1, tsX(P[P.length - 1].tid + 1800e3));
      pts.unshift({ x: xa, yb: pts[0].yb, yt: pts[0].yt }); pts.push({ x: xb, yb: pts[pts.length - 1].yb, yt: pts[pts.length - 1].yt });
      const ren = pts.filter((p, k) => k === 0 || p.x > pts[k - 1].x + 0.5); if (ren.length < 2 || ren[ren.length - 1].x - ren[0].x < 6) return;
      // typ: höga (bas >= 18000 ft) = cirrus, medelhöga eller mycket tjocka = flak, låga = bubbelmoln (separata vid S, ihop vid B/O)
      const med = a => { const v = [...a].sort((p, q) => p - q); return v[Math.floor(v.length / 2)]; };
      const bM = med(P.map(p => p.b)), tM = med(P.map(p => p.t)), tjock = tM - bM, cov = P.reduce((m, p) => m + p.c, 0) / P.length / 100, fro = 104729 * (nr_ + 1);
      const omf = [P[0].tid - 1800e3, P[P.length - 1].tid + 1800e3]; /* 16/12 (Jakob, ESSA BECMG 1606/1608 BKN005 saknades): bara de timmar där modellmolnet verkligen når ner till TAF-basen räknas som ihopsatta - förut hela modellmolnet, och då ritades inte TAF-molnet där modellens bas låg högt */
      for (const p of P) if (p.ihop) { const a_ = p.tid - 1800e3, b_ = p.tid + 1800e3, f_ = ihop.find(q => a_ <= q[1] && b_ >= q[0]); if (f_) { f_[0] = Math.min(f_[0], a_); f_[1] = Math.max(f_[1], b_); } else ihop.push([a_, b_]); } if (tjock > 6000) djupt.push(omf);
      // 15/12 (Jakob): schematiskt som i exemplet - höga = bara cirruskrokar, medelhöga = tunt platt band vid basen,
      // låga = trasiga skikt (bubbelmoln bara när TAF:en har skurar/åska/CB/TCU)
      // 15/12 (Jakob, ESGG "O/000"): modellmoln som står på marken är dimma - när TAF:en har FG under tiden ritar dimmolnet det, inte modellen
      const tafFG = [...seg, ...extra].some(q => q.fran < omf[1] && q.till > omf[0] && (q.d.wx || []).some(w => /FG/.test(w) && !/BCFG|MIFG|PRFG|VCFG/.test(w)));
      if (bM < 100 && tafFG) return;
      if (bM >= 18000) tsCirrus(gm, ren[0].x + 6, ren[ren.length - 1].x - 30, Math.max(TS_Y0 + 16, tsY(bM) - 4), fro);
      else if (tjock > 6000 || P.some(p => p.ihop)) gm.append(tsEl("path", { d: tsFlakPath(ren, fro), fill: "url(#tsFlakGr)", stroke: "#222", "stroke-width": 0.9 }));   // djupt (front): hela djupet
      else if (bM >= 16000 && ren[ren.length - 1].x - ren[0].x < 56) tsCirrus(gm, ren[0].x - 10, ren[ren.length - 1].x + 30, Math.max(TS_Y0 + 16, tsY(bM) - 4), fro);   /* 15/12 (Jakob): kort och högt -> cirruskrok */
      else if (bM >= 6500 && ren[ren.length - 1].x - ren[0].x < 56) { const xm = (ren[0].x + ren[ren.length - 1].x) / 2, yc = Math.max(TS_Y0 + 10, tsY(bM) - 9);   /* kort flak: minst 56 px brett */
        gm.append(tsEl("path", { d: tsBandPath(Math.max(TS_X0 + 2, xm - 28), Math.min(TS_X1 - 2, xm + 28), yc, 13, tsSlump(fro), true), fill: "#ffffff", "fill-opacity": 0.95, stroke: "#222", "stroke-width": 0.9 })); }
      else if (bM >= 6500) { const yc = Math.max(TS_Y0 + 10, tsY(bM) - 9); gm.append(tsEl("path", { d: tsBandPath(ren[0].x + 2, ren[ren.length - 1].x - 2, yc, 13, tsSlump(fro)), fill: "#ffffff", "fill-opacity": 0.95, stroke: "#222", "stroke-width": 0.9 })); }
      else if (!konv) { const r = tsSlump(fro), x0 = ren[0].x, x1 = ren[ren.length - 1].x, yb = tsY(bM), yt = Math.max(tsY(tM), yb - 30);
        if (cov < 0.75) { const bw = 70, antal = Math.max(1, Math.round((x1 - x0) * cov / bw)), steg = (x1 - x0) / antal; let d = "";
          for (let k = 0; k < antal; k++) { const c = x0 + steg * (k + 0.5) + (r() - 0.5) * steg * 0.25, bb = Math.min(steg * 0.9, bw * (0.8 + r() * 0.4)); d += tsSkiktPath(c - bb / 2, c + bb / 2, yb, yt, r) + " "; }
          gm.append(tsEl("path", { d, fill: "#ffffff", "fill-opacity": 0.95, stroke: "#222", "stroke-width": 1 })); }
        else gm.append(tsEl("path", { d: tsSkiktPath(x0, x1, yb, yt, r), fill: "#ffffff", "fill-opacity": 0.95, stroke: "#222", "stroke-width": 1 })); }
      else if (cov < 0.75) { const r = tsSlump(fro), x0 = ren[0].x, x1 = ren[ren.length - 1].x, ip = (x, k) => { for (let i = 1; i < ren.length; i++) if (x <= ren[i].x) { const a = ren[i - 1], b = ren[i]; return a[k] + (b[k] - a[k]) * (x - a.x) / Math.max(1e-6, b.x - a.x); } return ren[ren.length - 1][k]; };
        const bw = 60, antal = Math.max(1, Math.round((x1 - x0) * cov / bw)), steg = (x1 - x0) / antal; let d = "";
        for (let k = 0; k < antal; k++) { const c = x0 + steg * (k + 0.5) + (r() - 0.5) * steg * 0.25, bb = Math.min(steg * 0.92, bw * (0.8 + r() * 0.4)), yb = ip(c, "yb"), yt = Math.max(ip(c, "yt"), yb - 34); d += tsPuff(c - bb / 2, c + bb / 2, yb, yt, r) + " "; }
        gm.append(tsEl("path", { d, fill: "#ffffff", "fill-opacity": 0.95, stroke: "#222", "stroke-width": 1 })); }
      else gm.append(tsEl("path", { d: tsPuff(ren[0].x, ren[ren.length - 1].x, tsY(bM), tsY(tM), tsSlump(fro)), fill: "#ffffff", "fill-opacity": 0.95, stroke: "#222", "stroke-width": 1 }));   // schematiskt: medianbas/-topp
      // etikett mängd/bas-topp när molnen ligger i skikt (inte för tjocka moln)
      if (tjock < 4000 && bM < 3000 && bM >= 100 && !P.some(p => p.ihop) && ren[ren.length - 1].x - ren[0].x > 50) {   // 15/12: inte för molnet som sitter ihop med TAF-molnet - dess bas är TAF:ens   // 15/12 (Jakob): bara låga baser är intressanta att skriva ut
        const kat = c => c >= 95 ? "O" : c >= 70 ? "B" : "S", ks = [...new Set(P.map(p => kat(p.c)))].sort((p, q) => "SBO".indexOf(p) - "SBO".indexOf(q));
        // 15/12 (Jakob): bara basen ("B/031"), inte bas-topp
        const txt = ks[ks.length - 1] + "/" + tsP2(Math.round(bM / 100)).padStart(3, "0");
        const ge = tsObj(obj, "modelltext", "Modellmoln: mängd/bas (hundratals fot)"); tsText(ge, ren[0].x + 6, Math.min(TS_Y1 - 4, tsY(bM) + 11), txt, { fs: 10, w: 400, f: "#222", a: "start" }); }
    });
    // 0°-isotermen som konturlinjer i tid-höjd (15/12, Jakob: "varför blir inte linjen hela vägen?") - samma bild som
    // tid-höjd: alla 0°-gränser (även undersidan av varma skikt och där ett varmt skikt uppstår eller tar slut i luften),
    // inte bara den högsta övergången. Rutnät: varje timme x var 50:e ft upp till 12 000 ft, marching squares, kedjade linjer.
    { const tt = [], DZ = 50, NZ = TS_FASTOPP / DZ;
      for (let t = Math.floor(T.fran / 3600e3) * 3600e3; t <= Math.ceil(T.till / 3600e3) * 3600e3; t += 3600e3) { const i = tsMi(t), P = i >= 0 ? tsProf(i) : null;
        tt.push(P ? { x: tsX(t), v: Array.from({ length: NZ + 1 }, (_, k) => tsTint(P, Math.max(60, k * DZ))) } : null); }   /* lägsta raden 60 ft: ingen linje längs marken */
      const kseg = [], pk = (a, b, va, vb) => { const f = va / (va - vb); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
      for (let j = 0; j + 1 < tt.length; j++) { const A = tt[j], B = tt[j + 1]; if (!A || !B) continue;
        for (let k = 0; k < NZ; k++) { const c = [[A.x, k], A.v[k]], d = [[B.x, k], B.v[k]], e = [[B.x, k + 1], B.v[k + 1]], f_ = [[A.x, k + 1], A.v[k + 1]];
          const hor = [c, d, e, f_], p = []; for (let q = 0; q < 4; q++) { const u = hor[q], w = hor[(q + 1) % 4]; if ((u[1] > 0) !== (w[1] > 0)) p.push(pk(u[0], w[0], u[1], w[1])); }
          if (p.length === 2) kseg.push(p); else if (p.length === 4) { kseg.push([p[0], p[1]]); kseg.push([p[2], p[3]]); } } }
      // kedja ihop segmenten till linjer
      const nyc = q => q[0].toFixed(2) + "," + q[1].toFixed(3), fri = new Map(); kseg.forEach((sg, n) => { for (const q of sg) { const kk = nyc(q); (fri.get(kk) || fri.set(kk, []).get(kk)).push(n); } });
      const anv = new Set(), linjer = [];
      for (let n = 0; n < kseg.length; n++) { if (anv.has(n)) continue; anv.add(n); const L = [kseg[n][0], kseg[n][1]];
        for (const fram of [true, false]) { for (;;) { const end = fram ? L[L.length - 1] : L[0], m = (fri.get(nyc(end)) || []).find(x => !anv.has(x)); if (m === undefined) break; anv.add(m);
            const o = nyc(kseg[m][0]) === nyc(end) ? kseg[m][1] : kseg[m][0]; if (fram) L.push(o); else L.unshift(o); } }
        linjer.push(L.map(q => [Math.max(TS_X0, Math.min(TS_X1, q[0])), tsY(q[1] * DZ), q[1] * DZ])); }
      const hela = linjer.filter(L => L.length > 1);
      const Dj = tsObjsTxt();
      if (hela.length) { const g0 = tsObj(obj, "noll", "0°-isotermen (modellen) - alla 0°-gränser som i tid-höjd" + Dj);
        for (const b of hela) g0.append(tsEl("polyline", { points: b.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" "), fill: "none", stroke: "#111", "stroke-width": 1.6, "stroke-dasharray": "6 4" }));
        // etiketten vid vänstra änden av den längsta linjen
        const lang = L => L.reduce((m, p, n) => n ? m + Math.abs(p[0] - L[n - 1][0]) : 0, 0), lmax = Math.max(...hela.map(lang)), medz = L => L.reduce((m, p) => m + p[2], 0) / L.length,
          Lm = hela.filter(L => lang(L) >= 0.4 * lmax).sort((a, b) => medz(b) - medz(a))[0];   /* etiketten på den översta av de långa linjerna (övre 0°) */
        const v = Lm.reduce((a, p) => p[0] < a[0] - 0.5 || (Math.abs(p[0] - a[0]) <= 0.5 && p[2] > a[2]) ? p : a, Lm[0]);
        const z0 = v[2] > 3000 ? Math.round(v[2] / 500) * 500 : v[2], et = "0°/" + String(Math.round(z0 / 100)).padStart(3, "0");   // 15/12: hela 500 ft över 3000 ft
        g0.append(tsEl("rect", { x: v[0] + 4, y: v[1] - 17, width: 44, height: 14, fill: "#fff", stroke: "#111", "stroke-width": 0.9 })); tsText(g0, v[0] + 26, v[1] - 6, et, { fs: 10.5 }); } }
    // 15/12 (Jakob "kör"): UNDERKYLT SKIKT - det kalla skiktet under en plusgradsnäsa färgas genomskinligt blått, bara när
    // nederbörd faller igenom (gällande TAF-grupp har RA/DZ/SN/PL/GR/GS/UP eller modellen ≥ 0,1 mm/h). Där blir nederbörd som
    // smält i näsan underkyld (FZRA/FZDZ, isbildning). Näsans högsta temperatur står kvar som text. Knappen "Underkylt skikt".
    { const runs = [[]]; let mx = null;
      const nbTim = i => { const a = M.yta[7]; return a && i > 0 && isFinite(a[i]) && isFinite(a[i - 1]) ? a[i] - a[i - 1] : 0; };
      const tafNb = t => [...seg.filter(q => q.fran <= t && t < q.till).map(q => q.d), ...extra.filter(g => g.fran <= t && t < g.till).map(g => g.d)].some(d => (d.wx || []).some(w => /RA|DZ|SN|PL|GR|GS|UP/.test(w)));
      for (let t = Math.floor(T.fran / 3600e3) * 3600e3; t <= T.till; t += 3600e3) { const i = tsMi(t), N_ = i >= 0 ? tsNasa(i) : null, P = N_ ? tsProf(i) : null;
        if (N_ && P) { let zb = 0; for (let k = P.z.length - 1; k > 0; k--) { if (P.z[k] >= N_.zl) continue; if (P.T[k] > 0) { zb = P.z[k]; break; } }   /* kalla skiktets undersida: närmaste plusnivå under näsan */
          if (!mx || N_.tx > mx.N.tx) mx = { x: Math.max(TS_X0, Math.min(TS_X1, tsX(t))), N: N_ };
          if (TS.underkylt && (tafNb(Math.min(t, T.till - 1)) || nbTim(i) >= 0.1)) { runs[runs.length - 1].push({ x: Math.max(TS_X0, Math.min(TS_X1, tsX(t))), zb, zt: N_.zl }); continue; } }
        if (runs[runs.length - 1].length) runs.push([]); }
      const gn = tsObj(obj, "nasa", "Underkylt skikt: minusskiktet under ett varmt skikt i luften, när nederbörd faller igenom (modellen" + (mx ? ", näsan högst +" + mx.N.tx.toFixed(1) + " °C" : "") + ")");
      for (const r of runs.filter(r => r.length)) {   /* ändarna spetsas till en halvtimme utåt (skiktet tunnar ut, som konturen) */
        const sp = (p, dx) => { const x = Math.max(TS_X0, Math.min(TS_X1, p.x + dx)), m = (p.zb + p.zt) / 2; return x !== p.x ? { x, zb: m, zt: m } : null; };
        const hx = (tsX(T.fran + 1800e3) - tsX(T.fran)) || 10, a0 = sp(r[0], -hx), a1 = sp(r[r.length - 1], hx); if (a0) r.unshift(a0); if (a1) r.push(a1);
        if (r.length === 1) { const p = r[0]; r.splice(0, 1, { ...p, x: Math.max(TS_X0, p.x - 12) }, { ...p, x: Math.min(TS_X1, p.x + 12) }); }
        const d = "M" + r.map(p => p.x.toFixed(1) + "," + tsY(p.zt).toFixed(1)).join(" L") + " L" + r.slice().reverse().map(p => p.x.toFixed(1) + "," + (p.zb > 0 ? tsY(p.zb) : TS_Y1).toFixed(1)).join(" L") + " Z";
        gn.append(tsEl("path", { d, fill: "#2563eb", "fill-opacity": 0.16, stroke: "none", "pointer-events": "none" })); }
      if (mx) tsText(gn, Math.min(TS_X1 - 26, mx.x + (mx.x < TS_X0 + 30 ? 22 : 0)), (tsY(mx.N.zl) + tsY(mx.N.zh)) / 2 + 4, "+" + mx.N.tx.toFixed(1) + "°", { f: "#c62828", fs: 11.5, w: 700, halo: 3 }); }
    // 15/12 (Jakob "kör", knapp "Vindlinjer", av): isotacher 25, 50, 75 ... kt som i Ogimets GRAMET. Vinden finns var 3:e
    // timme på ungefär varannan modellnivå (marken - ca 54 000 ft); linjärt mellan tretimmarna. Inte under 500 ft (vindraden).
    if (TS.vindl && M.wHar) { const Z = []; for (let z = 500; z <= 10000; z += 250) Z.push(z); for (let z = 10500; z <= 45000; z += 500) Z.push(z);
      const kol = [];
      for (let t = Math.floor(T.fran / 3600e3) * 3600e3 - 2 * 3600e3; t <= T.till + 3 * 3600e3; t += 3600e3) { const i = tsMi(t); if (i < 0) continue;
        const zz = hojder(i, 0); if (!zz) continue; const pr = [];
        for (let k = NIV - 1; k >= 0; k--) if (M.wHar[i * NIV + k] && isFinite(zz[k])) pr.push([zz[k] * 3.28084, Math.hypot(M.wx[i * NIV + k], M.wy[i * NIV + k]) * 1.943844]);
        if (pr.length < 5) continue; pr.sort((a, b) => a[0] - b[0]);
        kol.push({ x: tsX(t), v: Z.map(z => { if (z < pr[0][0] || z > pr[pr.length - 1][0]) return NaN; let k = 1; while (k < pr.length - 1 && pr[k][0] < z) k++; const a = pr[k - 1], b = pr[k]; return a[1] + (b[1] - a[1]) * (z - a[0]) / Math.max(1, b[0] - a[0]); }) }); }
      const gv = tsObj(obj, "vindl", "Vindlinjer (isotacher) ur modellen, kt"); let n = 0;
      for (let ff = 25; ff <= 250; ff += 25) for (const L of tsKontur(kol, Z, ff)) {
        const inne = L.filter(p => p[0] > TS_X0 + 1 && p[0] < TS_X1 - 1); if (inne.length < 2) continue;
        gv.append(tsEl("polyline", { points: L.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" "), fill: "none", stroke: "#8a7a12", "stroke-width": 1.4, "stroke-dasharray": "2 3", "stroke-linecap": "round", "clip-path": "url(#tsYtaKlipp)" }));
        const lang = inne[inne.length - 1][0] - inne[0][0]; if (Math.abs(lang) < 40 && inne.length < 8) continue;
        const m = inne[Math.floor(inne.length * (0.3 + 0.4 * ((n++ * 0.37) % 1)))];
        const tt = tsText(gv, m[0], m[1] + 3.5, ff + " kt", { fs: 9.5, f: "#6b5d0a", w: 700, halo: 3 }); void tt; } }
    // isbildning: var 3:e timme
    // 15/12 (Jakob "kör"): egen beräkning (Makkonen, samma som MBR0-kartan) ur T + molnvatten när de finns, annars met.no:s index.
    // 15/12 (Jakob "kör"): nivåerna delas i SKIKT (glapp > 1000 ft = nytt skikt), varje skikt får egen symbol mitt i skiktet med
    // skiktets egen klass; skikt tjockare än 3000 ft får en tunn röd stapel från under- till översidan. Skikt vars symboler
    // skulle krocka (< 24 px) slås ihop.
    const isKl = (v, K) => v >= K[3] ? 4 : v >= K[2] ? 3 : v >= K[1] ? 2 : 0, isNamn = gr => gr === 4 ? "svår" : gr === 3 ? "måttlig" : gr === 2 ? "lätt" : "spår";
    const isLista = [];   /* 15/12 (Jakob): finns lätt eller kraftigare isbildning någonstans i bilden ritas inga spår */
    for (let t = Math.ceil(T.fran / 10800e3) * 10800e3 + 5400e3; t < T.till; t += 10800e3) { const i = tsMi(t); if (i < 0) continue;
      const ip = typeof isbProfil === "function" ? isbProfil(i) : null; let niv = [], K = null, kalla = "";
      if (ip) { niv = ip.niv.filter(n => n.r >= ISB_K[0]).map(n => ({ z: n.z * 3.28084, v: n.r })); K = ISB_K; kalla = "egen beräkning"; }
      else if (M.iceHar) { for (let j = 0; j < NIS; j++) { if (!M.iceHar[i * NIS + j]) continue; const v = M.ice[i * NIS + j]; if (v >= IS[0]) niv.push({ z: M.h5[j] * 3.28084, v }); } K = IS; kalla = "met.no:s index"; }
      if (!niv.length) continue; niv.sort((a, b) => a.z - b.z); const glapp = K === IS ? 3000 : 1000;   /* met.no:s index finns bara på glesa höjder (ca 2500 ft) - grannhöjder hör ihop */
      const skikt = []; for (const n of niv) { const f = skikt[skikt.length - 1]; if (f && n.z - f.zt <= glapp) { f.zt = n.z; f.mx = Math.max(f.mx, n.v); } else skikt.push({ zb: n.z, zt: n.z, mx: n.v }); }
      for (let k = skikt.length - 1; k > 0; k--) { const a = skikt[k - 1], b = skikt[k]; if (tsY((a.zb + a.zt) / 2) - tsY((b.zb + b.zt) / 2) < 24) { a.zt = b.zt; a.mx = Math.max(a.mx, b.mx); skikt.splice(k, 1); } }
      for (const sk of skikt) isLista.push({ t, sk, K, kalla }); }
    const baraSpar = !isLista.some(o => isKl(o.sk.mx, o.K) >= 2);
    for (const { t, sk, K, kalla } of isLista) { const x = tsX(t);
      { const gr = isKl(sk.mx, K); if (gr === 0 && !baraSpar) continue; const ym = (tsY(sk.zb) + tsY(sk.zt)) / 2, tjockt = sk.zt - sk.zb > 3000;
        const gi = tsObj(obj, "is", "Isbildning ur modellen (" + kalla + ", " + isNamn(gr) + ", " + Math.round(sk.zb / 100) * 100 + "–" + Math.round(sk.zt / 100) * 100 + " ft, högst " + sk.mx.toFixed(1) + (kalla === "egen beräkning" ? " cm/h" : "") + ")");
        if (tjockt) { const xs = x + 16, y0 = tsY(sk.zb), y1 = tsY(sk.zt);
          gi.append(tsEl("path", { d: "M" + (xs - 3) + "," + y0 + " L" + xs + "," + y0 + " L" + xs + "," + y1 + " L" + (xs - 3) + "," + y1, fill: "none", stroke: "#d62728", "stroke-width": 1.6 })); }
        tsIsSym(gi, x, ym, gr, "#d62728"); } }
    // QNH (lägsta under perioden) med trend
    let qmin = Infinity, q0 = NaN, q1 = NaN;
    for (let t = T.fran; t <= T.till; t += 3600e3) { const i = tsMi(t); if (i < 0) continue; const q = tsQnh(i); if (!isFinite(q)) continue; if (!isFinite(q0)) q0 = q; q1 = q; qmin = Math.min(qmin, q); }
    if (isFinite(qmin)) { const gq = tsObj(obj, "qnh", "QNH ur modellen: lägsta under perioden och ändring"); const d = q1 - q0;
      tsText(gq, TS_X0 + 4, RY.qnh, "QNH: " + Math.floor(qmin) + (Math.abs(d) >= 1 ? " " + (d < 0 ? "↘" : "↗") + Math.round(Math.abs(d)) : ""), { a: "start", fs: 10 }); }
  }
  // --- TAF-objekt: huvudförloppet ---
  let nr = 1;
  // 9999 (och CAVOK): sikten ur modellen i punkten - intervall 10-90 % av timmarna, aldrig under 10 km (>10 utan modell)
  const sikt9999 = (fr, ti) => { if (!mOK) return ">10"; const v = [];
    for (let t = Math.ceil(fr / 3600e3) * 3600e3; t < ti; t += 3600e3) { const i = tsMi(t); if (i >= 0 && M.ytaOK[i]) { const x = M.yta[6][i]; if (isFinite(x)) v.push(x / 1000); } }
    // 5/12: intervall min-max under perioden, avrundat utåt till 5 km (under 20) eller 10 km, minst ett steg brett ("10-20", "30-50")
    if (!v.length) return ">10"; const mn = Math.min(...v), mx = Math.max(...v), st = x => x < 20 ? 5 : 10;
    let lo = Math.max(10, Math.floor(mn / st(mn)) * st(mn)), hi = Math.ceil(mx / st(mx)) * st(mx); if (hi <= lo) hi = lo + st(lo); return lo + "-" + hi; };
  const siktT = (d, fr, ti) => d.sikt >= 9999 ? sikt9999(fr, ti) : tsSiktTxt(d.sikt);
  // 15/12 (Jakob, rapport 22): TEMPO/PROB som litet moln i gruppens färg (inte ett helt streckat moln), TEMPO-värden inom
  // parentes, PROB utan parentes med procenten under basen. Bas för lägsta BKN/OVC samt FEW/SCT som ligger under den.
  const inom = (L, a, b) => L.some(([c, e]) => c <= a + 1 && e >= b - 1), overl = (L, a, b) => L.some(([c, e]) => c < b && e > a);
  /* 17/12 (Jakob, felrapport 34: S/006 i huvudvädret bakom (B/005) från TEMPO): molnbasetiketterna från alla grupper
     registreras - en etikett som krockar med en redan ritad flyttas ett radsteg ned (eller upp vid x-axeln) */
  const basRutor = [], basY = (x, y, t, a, fs) => { const w = t.length * fs * 0.62, xa = a === "middle" ? x - w / 2 : a === "end" ? x - w : x;
    const krock = yy => basRutor.some(b => xa < b[2] && xa + w > b[0] && yy - fs < b[3] && yy + 3 > b[1]);
    let yy = y; for (let k = 0; k < 4 && krock(yy); k++) yy += 13; if (krock(yy) || yy > TS_Y1 - 3) { yy = y; for (let k = 0; k < 4 && krock(yy); k++) yy -= 13; }
    basRutor.push([xa, yy - fs, xa + w, yy + 3]); return yy; };
  const molnRita = (s, d, farg, x0, x1, tempo, titel, egna = null) => {   // egna = gruppens egna element (BECMG/FM: bara det som ändras får text)
    const molnText = !egna || (egna.moln && egna.moln.length) || egna.vv !== undefined || egna.cavok || egna.nsc;
    const tackt = !tempo && inom(ihop, s.fran, s.till), gra = overl(djupt, s.fran, s.till);
    // 15/12: delvis ihopsatt - BKN/OVC ritas bara där modellmolnet inte redan börjar vid TAF-basen
    const fria = () => { let L = [[s.fran, s.till]]; if (tempo) return L; for (const [c, e] of ihop) L = L.flatMap(([a, b]) => c >= b || e <= a ? [[a, b]] : [[a, Math.max(a, c)], [Math.min(b, e), b]].filter(([p, q]) => q - p > 20 * 60e3)); return L; };
    const par = tempo && !s.prob, pt = t => par ? "(" + t + ")" : t, lagst = [];
    for (const m of d.moln) {
      const topp = lagerTopp(s, m), kv = m.typ || konv;
      if (tackt && !m.typ && (m.n === "BKN" || m.n === "OVC")) { lagst.push(m); continue; }   // ritas av modellmolnet som sitter ihop med det
      const g = tsObj(obj, "moln", titel + ": " + m.n + tsP2(m.h / 100).padStart(3, "0") + m.typ), yb = tsY(m.h);
      let yt = Math.min(yb - 5, tsY(topp)); if (tempo && !m.typ) yt = Math.max(yt, yb - 18); else if (!kv) yt = Math.max(yt, yb - 40);   // skiktmoln hålls tunna - modellmolnen fyller ovanför
      { const ov = d.moln.filter(o => o !== m && o.h > m.h).map(o => o.h); if (ov.length && !m.typ) yt = Math.max(yt, Math.min(yb - 5, tsY(Math.min(...ov)) + 2)); }   /* 15/12 (Jakob, ESDF SCT002 BKN004): ett lägre skikt slutar under nästa skikts bas */
      let bitar = !tempo && !m.typ && (m.n === "BKN" || m.n === "OVC") ? fria().map(([a, b]) => [tsX(a), tsX(b)]) : [[x0, x1]];
      // 15/12 (Jakob): TEMPO-moln är tillfälliga - 2-4 bitar med luckor; PROB behöver inte heller täcka hela perioden (1-2 bitar)
      if (tempo && !m.typ && x1 - x0 > 50) { const rr = tsSlump(nr * 13 + 5), w = x1 - x0, n = s.typ === "TEMPO" ? Math.max(2, Math.min(4, Math.round(w / 90))) : w > 160 ? 2 : 1, st = w / n;
        bitar = []; for (let k = 0; k < n; k++) { const bw = Math.max(24, st * (s.typ === "TEMPO" ? 0.55 + rr() * 0.2 : 0.7 + rr() * 0.15)), c = x0 + st * (k + 0.5) + (rr() - 0.5) * (st - bw) * 0.8;
          bitar.push([Math.max(x0, c - bw / 2), Math.min(x1, c + bw / 2)]); } }
      // 31/12 (Jakob, felrapport 46/47): VARJE molnbit är ett eget objekt (förut flyttades/ändrades alla bitar i lagret
      // samtidigt). TCU/CB-texten sitter i sin bits objekt och följer med (ligger kvar mitt i molnet vid storleksändring).
      // TCU ritas som ett "mini-CB": ett högt cumulustorn med blomkålstopp men utan städ.
      m._bitar = bitar; g.remove(); const gNamn = titel + ": " + m.n + tsP2(m.h / 100).padStart(3, "0") + m.typ;
      for (const [xa, xb] of bitar) {
        const ma_ = m.typ === "CB" ? { f: "cb", x0: xa + 4, x1: xb - 4, yb, yt } : m.typ === "TCU" ? { f: "tcu", x0: xa + 4, x1: xb - 4, yb, yt }
          : kv ? { f: "kv", x0: xa + 2, x1: xb - 2, yb, yt, fro: nr++ * 7919, n: m.n, inre: !tempo } : { f: "skikt", x0: xa + 2, x1: xb - 2, yb, yt, fro: nr++ * 7919, n: m.n };
        const gb = tsObj(obj, "moln", gNamn + (bitar.length > 1 ? " (del)" : ""));
        gb.append(tsEl("path", { d: tsMaD(ma_), "data-ma": JSON.stringify(ma_), fill: m.typ === "CB" ? "#c9cfd8" : m.typ === "TCU" ? "#eef1f5" : gra ? "url(#tsFlakGr)" : "#ffffff", "fill-opacity": m.typ === "CB" && tempo ? 0.55 : 0.95, stroke: tempo ? farg : "#222", "stroke-width": tempo ? 1.4 : 1.1 }));
        if (m.typ) { const tt = tsText(gb, (xa + xb) / 2, m.typ === "TCU" ? yb - Math.min(18, (yb - yt) * 0.3) : (yb + yt) / 2 + 4, m.typ, { f: farg, fs: 11, w: 700 }); if (tt && tt.setAttribute) tt.setAttribute("data-mitt", m.typ === "TCU" ? "botten" : "mitt"); }
      }
      if (m.n === "BKN" || m.n === "OVC" || m.typ) lagst.push(m);
    }
    const b = lagst.sort((a, c) => a.h - c.h)[0], bas3 = h => String(h / 100).padStart(3, "0");
    let probY = null;
    const lx = tempo ? x1 - 8 : x0 + (x0 <= TS_X0 + 2 ? Math.max(8, Math.min(30, (x1 - x0) * 0.06)) : 8), la = tempo ? "end" : "start";   /* 15/12 (Jakob): huvudvädret från start en bit in från y-axeln */   // gruppernas etiketter i högra änden - krockar inte med huvudvädrets
    /* 15/12 (Jakob, ESDF SCT002 BKN004): baserna staplas i höjdordning - lägre bas står alltid under högre */
    const yLag = h => tsY(h) + 11 > TS_Y1 - 26 ? tsY(h) - 24 : tsY(h) + 11;
    const lagre = (molnText ? d.moln : []).filter(m => (m.n === "FEW" || m.n === "SCT") && !m.typ && (!b || m.h < b.h)).sort((p, q) => p.h - q.h), yLagre = lagre.map(m => yLag(m.h));
    for (let k = 1; k < yLagre.length; k++) yLagre[k] = Math.min(yLagre[k], yLagre[k - 1] - 12);
    if (b && molnText) { const y0_ = tsY(b.h) + 11, y = Math.min(y0_ > TS_Y1 - 26 ? tsY(b.h) - 24 : y0_, yLagre.length ? yLagre[yLagre.length - 1] - 12 : 1e9), txt = pt((b.n === "OVC" ? "O" : "B") + "/" + bas3(b.h));
      // 15/12 (Jakob): TEMPO/PROB-molnbasen under molnen den hör till - under första biten, och under sista om perioden är lång
      const bi = tempo && b._bitar && b._bitar.length ? b._bitar : null;
      if (bi) { const pl = [bi[0]]; if (bi.length > 1 && bi[bi.length - 1][0] - bi[0][1] > 120) pl.push(bi[bi.length - 1]);
        for (const [xa, xb] of pl) { const g = tsObj(obj, "bas", titel + ": molnbas"); tsText(g, (xa + xb) / 2, basY((xa + xb) / 2, y, txt, "middle", 10.5), txt, { f: farg, fs: 10.5, a: "middle" }); }
        probY = [(bi[0][0] + bi[0][1]) / 2, y + 13]; }
      else { const g = tsObj(obj, "bas", titel + ": molnbas"), yy = basY(lx, y, txt, la, 10.5); tsText(g, lx, yy, txt, { f: farg, fs: 10.5, a: la, under: !tempo }); probY = [lx, yy + 13]; } }
    // FEW/SCT under lägsta BKN/OVC får egen bas ("F/005", "S/008")
    lagre.forEach((m, k) => { const g = tsObj(obj, "bas", titel + ": " + m.n + " bas"), y = yLagre[k];   /* 15/12: låg bas - ovanför molnet, inte i siktraden */
      const tx = pt(m.n[0] + "/" + bas3(m.h)), yy = basY(lx, y, tx, la, 10); tsText(g, lx, yy, tx, { f: farg, fs: 10, a: la, under: !tempo }); if (!probY) probY = [lx, yy + 13]; });
    // 15/12 (Jakob, exempel): dimma = moln som står på marken med bubblig topp där modellen har dimmans översida
    // (lägsta molnskiktet som börjar vid marken), annars vid VV-höjden. Ersätter den grå VV-ytan.
    const dimMoln = (d.wx || []).some(w => /FG/.test(w) && !/BCFG|MIFG|PRFG|VCFG/.test(w));
    if (dimMoln) { let topp = NaN;
      if (TS.modell && TS.mOK) { const tt = []; for (let t = Math.ceil(s.fran / 3600e3) * 3600e3; t < s.till; t += 3600e3) { const i = tsMi(t), L = i >= 0 ? tsMoln(i) : null; if (!L) continue;
          let tp = NaN; for (const l of L) { if (l.ft0 > 150 && !isFinite(tp)) break; if (l.c >= 40) tp = l.ft1; else if (isFinite(tp)) break; } if (isFinite(tp) && tp < 3000) tt.push(tp); }
        if (tt.length) topp = tt.sort((a, b) => a - b)[Math.floor(tt.length / 2)]; }
      if (!isFinite(topp)) topp = d.vv !== undefined ? Math.max(d.vv * 1.5, 150) : 250;
      // 15/12 (Jakob: dimman sticker upp över stratusen): toppen under lägsta BKN/OVC-basen som gäller under perioden
      { let tak = Infinity; for (const q of [...seg, ...extra]) if (q.fran < s.till && q.till > s.fran) for (const m of q.d.moln || []) if ((m.n === "BKN" || m.n === "OVC") && m.h > 0) tak = Math.min(tak, m.h);
        for (const m of d.moln || []) if (m.h > 0) tak = Math.min(tak, m.h); if (isFinite(tak)) topp = Math.max(80, tak * 1.4); }   /* 15/12 (Jakob): dimman går in i stratusen och försvinner bakom den (ritas bakom) - toppen strax ovanför basen, inte modellens topp högt upp */
      const gd = tsObj(obj, "dimmoln", titel + ": dimma från marken (topp " + Math.round(topp / 10) * 10 + " ft" + (TS.modell && TS.mOK ? ", ur modellen när den har dimskikt" : "") + ")");
      gd.append(tsEl("path", { d: tsPuff(x0 + 2, x1 - 2, TS_Y1, Math.min(TS_Y1 - 14, tsY(topp)), tsSlump(nr++ * 31 + 7), false), fill: "#eef1f4", "clip-path": "url(#tsYtaKlipp)", "fill-opacity": tempo ? 0.7 : 0.9, stroke: tempo ? farg : "#555", "stroke-width": tempo ? 1.3 : 1 })); }
    if (d.vv !== undefined) { const g = tsObj(obj, "vv", titel + ": vertikal sikt"), y = tsY(Math.max(d.vv, 60));
      if (!dimMoln) g.append(tsEl("rect", { x: x0 + 1, y, width: x1 - x0 - 2, height: TS_Y1 - y, fill: "#b8c2cc", opacity: tempo ? 0.35 : 0.5, "pointer-events": "none" }));   // 15/12 (Jakob): ingen streckad kant, ytan går inte att ta tag i - dra i VV-texten
      if (molnText) tsText(g, tempo ? (x0 + x1) / 2 : lx, y - 4, pt("VV/" + bas3(d.vv)), { f: farg, fs: 10.5, halo: 3, a: tempo ? "middle" : "start", under: !tempo });   /* 15/12 (Jakob): huvudvädrets VV i början som molnbasen, understruken */ if (!probY) probY = [lx, y + 12]; }
    if (s.prob) { const g = tsObj(obj, "prob", titel + ": sannolikhet");
      g.dataset.x0 = x0; g.dataset.x1 = x1;   // 15/12 (Jakob): procenten mitt i perioden, flyttas åt sidan om den krockar (se slutet av tsRita)
      if (probY) tsText(g, (x0 + x1) / 2, probY[1], s.prob + "%", { a: "middle", fs: 12.5, f: farg, w: 700, halo: 3.5 });
      else tsText(g, x1 - 6, tsY(1600) - 8, s.prob + "%", { a: "end", fs: 12.5, f: farg, w: 700, halo: 3.5 }); }
    if (molnText && !d.moln.length && d.vv === undefined && (d.cavok || d.nsc)) { const g = tsObj(obj, "cavok", titel + ": inga moln");
      tsText(g, (x0 + x1) / 2, tsY(1600) + 4, d.cavok ? "CAVOK" : "NSC", { f: farg, fs: 11.5, w: 700 }); }
    // 15/12 (Jakob): nederbörden faller från molnen - en grupp med bara VV (dimma) får regnet från molnbasen ovanför
    const tb0 = tafBas((s.fran + s.till) / 2), hvv = (seg.find(q => q.fran <= (s.fran + s.till) / 2 && (s.fran + s.till) / 2 < q.till) || {}).d, lb = d.moln.length ? Math.min(...d.moln.map(m => m.h)) : isFinite(tb0) ? Math.max(tb0, d.vv || 0) : d.vv !== undefined ? d.vv : hvv && hvv.vv !== undefined ? Math.max(hvv.vv, 600) : 5000;   /* 15/12 (ESGG): grupp utan moln i dimma - nederbörden från strax ovanför huvudvädrets VV, inte från 5000 ft */   // 15/12: grupp utan moln - nederbörden under huvudmolnets bas
    // 15/12 (Jakob): sikten skrivs bredvid dimma-/distecknet
    const dimma = (d.wx || []).some(w => /FG|BR/.test(w)) && d.sikt !== undefined;
    /* 17/12 (felrapport 36, Jakob "Kör"): duggregn hänger ihop med de låga (ofta tillfälliga) molnen, men regn/snö/hagel får
       falla från det högsta BKN/OVC-skiktet som gäller då - gruppens egna och (för TEMPO/PROB) huvudvädrets. RADZ delas:
       DZ från lägsta basen, RA från den högre. */
    if (d.wx.length) {
      const tak = [...d.moln, ...(tempo && hvv && hvv.moln ? hvv.moln : [])].filter(m => (m.n === "BKN" || m.n === "OVC") && !m.typ).map(m => m.h);
      const hog = tak.length ? Math.max(lb, Math.min(Math.max(...tak), 10000)) : lb;
      const lag_ = [], hoga = [];
      for (const w of d.wx) { const pf = (w.match(/^[-+]?/) || [""])[0], k_ = w.slice(pf.length);
        if (!/DZ/.test(k_) || /FG|BR/.test(k_)) { (/RA|SN|SG|GR|GS|PL|TS/.test(k_) && !/FG|BR/.test(k_) ? hoga : lag_).push(w); continue; }
        const rest = k_.replace("DZ", ""); lag_.push(pf + (/^(SH|FZ)/.test(rest) && /FZ/.test(rest) ? "FZDZ" : "DZ"));
        if (/RA|SN|SG|GR|GS|PL/.test(rest)) hoga.push(pf + rest); }
      if (lag_.length) tsVader(obj, lag_, x0, x1, tsY(lb), farg, nr++ * 104729, null);
      if (hoga.length) tsVader(obj, hoga, x0, x1, tsY(hog), farg, nr++ * 104729, null);
    } void dimma;
    return false;
  };
  seg.forEach((s, k) => { const x0 = tsX(s.fran), x1 = tsX(s.till); s.dimma = molnRita(s, s.d, k ? s.g.farg : T.grupper[0].farg, x0, x1, false, k ? (s.g.typ === "FM" ? "FM" : "BECMG") : "Huvudläge", k && s.g.typ === "BECMG" ? s.g.d : null); });
  extra.forEach(g => { const x0 = tsX(g.fran), x1 = tsX(g.till), titel = (g.typ === "PROB" ? "PROB" + g.prob : (g.prob ? "PROB" + g.prob + " " : "") + "TEMPO");
    g.dimma = molnRita(g, g.d, g.farg, x0, x1, true, titel);
    // ram runt gruppens period i dess färg
    /* 5/12: ingen streckad ram/lodrät linje per grupp längre (Jakob) */ });
  // sikt (km): huvudläget nere i bilden, TEMPO/PROB inom parentes en rad upp
  // 15/12 (Jakob): all sikt på nedersta raden - huvudsikten (blå) först längst till vänster i sin period, gruppernas efter.
  // Texterna skjuts åt höger så att de inte krockar med varandra (bredden uppskattas ur antal tecken).
  { const rad = [], fs = 15, br = t => t.length * fs * 0.58 + 8;
    seg.forEach((s, k) => { if (s.d.sikt === undefined || (k && s.g.typ === "BECMG" && s.g.d.sikt === undefined)) return; rad.push({ x: tsX(s.fran) + (k ? 5 : Math.max(5, Math.min(30, (tsX(s.till) - tsX(s.fran)) * 0.06))), t: siktT(s.d, s.fran, s.till), f: k ? s.g.farg : TS_BLA, titel: "Sikt (km)" + (s.d.sikt >= 9999 && mOK ? " - 9999: intervall ur modellen" : ""), hv: 0, t0: +s.fran }); });
    extra.forEach(x => { if (x.d.sikt === undefined) return; const v = siktT(x.d, x.fran, x.till); const w_ = tsX(x.till) - tsX(x.fran); rad.push({ x: tsX(x.fran) + Math.max(5, Math.min(60, w_ * 0.18)), t: x.prob ? v : "(" + v + ")", f: x.farg, titel: "Sikt (km) i gruppen", hv: 1, t0: +x.fran }); });   /* 15/12 (Jakob): gruppens sikt en bit in i perioden */
    // 16/12 (Jakob): ordning efter starttid, och vid samma start alltid huvudsikten före TEMPO/PROB (förut efter x - en kort TEMPO kunde hamna först)
    rad.sort((a, b) => a.t0 - b.t0 || a.hv - b.hv || a.x - b.x); let fri = TS_X0 + 4;
    for (const r of rad) { const x = Math.min(Math.max(r.x, fri), TS_X1 - br(r.t)); const g = tsObj(obj, "sikt", r.titel); tsText(g, x, TS_Y1 - 8, r.t, { fs, w: 700, f: r.f, a: "start", under: !r.hv }); fri = x + br(r.t); }
    // dimtecknen i siktraden: närmaste lediga läge i sidled inom gruppens period
    const krock = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const upptagna = [...obj.querySelectorAll('g.tso[data-typ="sikt"] text')].map(e => { try { return e.getBBox(); } catch (x) { return null; } }).filter(Boolean);
    for (const gs of obj.querySelectorAll("g.dimsym")) { let b; try { b = gs.getBBox(); } catch (x) { continue; } const x0 = +gs.dataset.x0, x1 = +gs.dataset.x1;
      let dxOk = null; for (const dx of [0, 15, -15, 30, -30, 50, -50, 75, -75, 110, -110, 150, -150, 200, -200]) { const bb = { x: b.x + dx - 5, y: b.y, width: b.width + 10, height: b.height };   /* 5 px luft till sikttexten */
        if (bb.x < x0 + 2 || bb.x + bb.width > x1 - 2) continue; if (!upptagna.some(u => krock(bb, u))) { dxOk = dx; break; } }
      if (dxOk === null) { gs.remove(); continue; }   // ingen plats - sikttexten säger ändå FG/BR-läget
      if (dxOk) gs.setAttribute("transform", "translate(" + dxOk + ",0)"); upptagna.push({ x: b.x + dxOk, y: b.y, width: b.width, height: b.height }); } }
  // 15/12 (Jakob "kör", knapp "Byteslinjer"): tunn grå lodrät linje där ett nytt huvudväder börjar gälla (BECMG-periodens mitt, FM)
  if (TS.byten) for (const s of seg.slice(1)) { const x = tsX(s.fran); if (x <= TS_X0 + 2 || x >= TS_X1 - 2) continue;
    const g = tsObj(obj, "byte", "Nytt huvudväder från " + tsP2(new Date(s.fran).getUTCHours()) + ":" + tsP2(new Date(s.fran).getUTCMinutes()) + "Z (" + s.g.typ + ")");
    g.append(tsEl("line", { x1: x, x2: x, y1: TS_Y0 + 14, y2: TS_Y1, stroke: "#fff", "stroke-width": 4, opacity: 0.8, "pointer-events": "none" }));   /* 15/12 (Jakob): tydligare - vit kant under */
    g.append(tsEl("line", { x1: x, x2: x, y1: TS_Y0 + 14, y2: TS_Y1, stroke: "#374151", "stroke-width": 1.8, "stroke-dasharray": "6 4", "pointer-events": "none" }));
    tsText(g, x, TS_Y0 + 11, s.g.typ, { fs: 9.5, f: "#4b5563", w: 700 }); }
  // T-markeringar på tidsraden (start/slut för TEMPO/PROB i färg, BECMG svart)
  const gT = tsObj(obj, "tmark", "Gruppernas start och slut");
  // B = BECMG, T = TEMPO, P = PROB, TP = PROB TEMPO, FM - i gruppens färg på tidsraden som i exemplen ("15B … B17P … P18Z"):
  // gruppens start till höger om timmen, slutet till vänster
  const hog = {}, vanst = {};
  for (const g of T.grupper.slice(1)) { if (g.fran >= T.fran && g.fran < T.till) (hog[g.fran] = hog[g.fran] || []).push(g); if (g.typ !== "FM" && g.till > T.fran && g.till <= T.till) (vanst[g.till] = vanst[g.till] || []).push(g); }
  const etk = t => tidTxt(+t).length * 2.9 + 0.8;   // halva tidssiffrans bredd - bokstäverna direkt intill ("T21BP")
  for (const t in hog) { let x = tsX(+t) + etk(t); for (const g of hog[t]) { tsText(gT, x + 1, RY.tid + 1, g.bokst, { f: g.farg, fs: 14, w: 800, a: "start" }); x += g.bokst.length * 9.8; } }   /* 15/12 (Jakob): bokstäverna större, tiderna oförändrade */
  for (const t in vanst) { let x = tsX(+t) - etk(t); for (const g of vanst[t]) { tsText(gT, x - 1, RY.tid + 1, g.bokst, { f: g.farg, fs: 14, w: 800, a: "end" }); x -= g.bokst.length * 9.8; } }
  // vind: huvudläget vid start och varje ändring, TEMPO/PROB inom parentes
  seg.forEach((s, k) => { if (!s.d.vind || (k && seg[k - 1].d.vind && seg[k - 1].d.vind.txt === s.d.vind.txt)) return; const g = tsObj(obj, "vind", "Vind (TAF)"); tsText(g, Math.max(TS_X0 + 28, tsX(s.fran) + 30), RY.vind, s.d.vind.txt, { fs: 10, f: k ? s.g.farg : "#111" }); });
  extra.forEach(x => { if (!x.d.vind) return; const g = tsObj(obj, "vind", "Vind i gruppen"); tsText(g, (tsX(x.fran) + tsX(x.till)) / 2, RY.vind, x.prob ? x.d.vind.txt : "(" + x.d.vind.txt + ")", { fs: 10, f: x.farg }); });
  // dagsljus
  /* 5/12: Engine ice borttagen tills vidare (Jakob) */
  if (isFinite(lat)) { const dagar = [], st = 5 * 60e3; let upp = null;
    const d0_ = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate());
    for (let dd = d0_; dd < T.till; dd += 864e5) { let a = null, b = null, f = polSol(dd, lat, lon) > -6;
      for (let t = dd + st; t <= dd + 864e5; t += st) { const n = polSol(t, lat, lon) > -6; if (n && !f) a = t; if (!n && f) b = t; f = n; }
      const fmt = t => t ? tsP2(new Date(t).getUTCHours()) + ":" + tsP2(new Date(t).getUTCMinutes()) : "–";
      dagar.push(a || b ? fmt(a) + "–" + fmt(b) + "Z" : (polSol(dd + 432e5, lat, lon) > 0 ? "ljust hela dygnet" : "mörkt hela dygnet")); }
    const g = tsObj(obj, "dag", "Dagsljus: solen över -6° (civil skymning), UTC"); tsText(g, TS_X0 + 4, RY.dag, "(-6°): " + [...new Set(dagar)].join("  /  "), { a: "start", fs: 10 }); }
  // 15/12 (Jakob "kör"): modellen ser underkylt regn (varmt skikt över minusgrader vid marken) men TAF:en har nederbörd utan FZ
  if (mOK) { const runs = [[]];
    for (let t = Math.floor(T.fran / 3600e3) * 3600e3 + 1800e3; t < T.till; t += 3600e3) {
      const akt = [...seg.filter(s => s.fran <= t && t < s.till).map(s => s.d), ...extra.filter(g => g.fran <= t && t < g.till).map(g => g.d)], wx = akt.flatMap(d => d.wx || []);
      const i = tsMi(t), nas = i >= 0 ? tsNasa(i) : null, P = i >= 0 ? tsProf(i) : null;
      const ok = nas && nas.tx >= 1 && P && P.T[0] <= 0 && tsFas(t, 50) === "fz" && wx.some(w => /RA|DZ|SN/.test(w)) && !wx.some(w => /FZ/.test(w));
      if (ok) runs[runs.length - 1].push(tsX(t)); else if (runs[runs.length - 1].length) runs.push([]); }
    for (const r of runs.filter(r => r.length)) { const g = tsObj(obj, "fzvarn", "Modellen: varmt skikt över minusgrader vid marken - underkylt regn möjligt, TAF:en har inget FZ");
      tsText(g, (r[0] + r[r.length - 1]) / 2, TS_Y1 - 68, "FZRA?", { f: "#6b7280", fs: 12, w: 700, halo: 3 }); } }
  for (const g of [...obj.querySelectorAll('g.tso[data-typ="nasa"], g.tso[data-typ="is"], g.tso[data-typ="byte"], g.tso[data-typ="mane"]')]) obj.append(g);
  tsDelaMoln(obj);   // 31/12 (Jakob, felrapport 46): varje fristående moln blir ett eget objekt
  for (const g of [...obj.querySelectorAll('g.tso[data-typ="dimmoln"]')].reverse()) obj.insertBefore(g, obj.firstChild);   /* 15/12 (Jakob): dimmolnet bakom alla andra moln */   // 15/12: isbildningen alltid framför molnen   // bandet tonar molnen, texterna hamnar ovanpå
  // 15/12 (Jakob): texterna (baser, sannolikhet, VV, sikt, modelletiketter) ligger alltid över molnen
  for (const g of [...obj.querySelectorAll('g.tso[data-typ="bas"], g.tso[data-typ="prob"], g.tso[data-typ="vv"], g.tso[data-typ="modelltext"], g.tso[data-typ="sikt"], g.tso[data-typ="cavok"], g.tso[data-typ="noll"]')]) obj.append(g);
  // 15/12: PROB-procenten mitt i perioden om det är fritt, annars närmaste lediga läge åt sidan (inom perioden)
  { const krock = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const hinder = () => [...obj.querySelectorAll('g.tso:not([data-typ="prob"]) text:not(.fzt), g.tso[data-typ="vader"] line, g.tso[data-typ="vader"] path')].map(e => { try { return e.getBBox(); } catch (x) { return null; } }).filter(Boolean);
    const H_ = hinder(), klara = [];
    for (const g of obj.querySelectorAll('g.tso[data-typ="prob"]')) { const t = g.querySelector("text"); if (!t) continue; const x0 = +g.dataset.x0 || 0, x1 = +g.dataset.x1 || TS_W, xm = (x0 + x1) / 2;
      let bast = null; for (const dx of [0, 25, -25, 50, -50, 80, -80, 120, -120, 170, -170, 230, -230]) { const x = xm + dx; if (x < x0 + 12 || x > x1 - 12) continue;
        t.setAttribute("x", x); const b = t.getBBox(); if (![...H_, ...klara].some(h => krock(b, h))) { bast = x; break; } }
      t.setAttribute("x", bast !== null ? bast : xm); klara.push(t.getBBox()); }
    // 15/12 (Jakob: "FZRA bakom O/004"): FZ-texten flyttas i sid- och höjdled tills den inte ligger omlott med andra texter
    const texter = [...obj.querySelectorAll('g.tso text:not(.fzt)')].filter(e => !e.closest('g.tso[data-typ="vader"]') || e.classList.contains("fzt")).map(e => { try { return e.getBBox(); } catch (x) { return null; } }).filter(Boolean);
    for (const t of obj.querySelectorAll("text.fzt")) { const x0 = +t.dataset.x0, x1 = +t.dataset.x1, xm = (x0 + x1) / 2, y0 = +t.getAttribute("y"); let ok = false;
      for (const dy of [0, -18, 18, -36, -54, -72]) { for (const dx of [0, 20, -20, 40, -40, 70, -70, 100, -100, 150, -150]) { const x = xm + dx; if (x < x0 + 8 || x > x1 - 8) continue;
          t.setAttribute("x", x); t.setAttribute("y", y0 + dy); const b = t.getBBox(); if (![...texter, ...klara].some(h => krock(b, h))) { ok = true; break; } } if (ok) break; }
      if (!ok) { t.setAttribute("x", xm); t.setAttribute("y", y0); } klara.push(t.getBBox()); } }
  TS.ritad = true; tsKopplaRedigering();
}

// ---------- redigering: välj, dra, skriv om, ta bort, lägg till ----------
function tsPunkt(e) { const svg = $("tsSvg"), p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
function tsFlytta(g, dx, dy) { const x = (+g.dataset.dx || 0) + dx, y = (+g.dataset.dy || 0) + dy; g.dataset.dx = x; g.dataset.dy = y; g.setAttribute("transform", "translate(" + x.toFixed(1) + "," + y.toFixed(1) + ")"); if (g === TS.vald) tsHandtag(); }
// ===================================================================
//  28/12 (Jakob "Kör möjlighet att ändra molnstorlekar"): STORLEK. Valt objekt får en ram med 8 handtag (4 hörn + 4 sidor).
//  Sidhandtag ändrar åt det hållet, hörn både bredd och höjd. Moln/CB med sparade mått (data-ma: tillagda och TAF:ens moln)
//  ritas OM i den nya storleken (bucklorna blir inte utdragna); övrig grafik skalas (strecken behåller sin tjocklek).
//  Texter flyttas med men behåller sin storlek. Ramen ligger utanför #tsObj och följer inte med i PNG/PowerPoint.
// ===================================================================
function tsMaD(m) {
  if (m.f === "moln") return tsMolnPath(m.x0, m.x1, m.yb, m.yt, m.fro);
  if (m.f === "cb") return tsCbPath(m.x0, m.x1, m.yb, m.yt);
  if (m.f === "tcu") return tsTcuPath(m.x0, m.x1, m.yb, m.yt);
  if (m.f === "kv") return tsMolnPath(m.x0, m.x1, m.yb, m.yt, m.fro, m.n, m.inre);
  if (m.f === "skikt") return tsSkiktBitar(m.x0, m.x1, m.yb, m.yt, m.fro, m.n);
  if (m.f === "multi") { let nr = m.nr0, d = ""; for (const [xa, xb] of m.bitar) d += (m.cb ? tsCbPath(xa + 4, xb - 4, m.yb, m.yt) : m.kv ? tsMolnPath(xa + 2, xb - 2, m.yb, m.yt, nr++ * 7919, m.n, m.inre)
    : tsSkiktBitar(xa + 2, xb - 2, m.yb, m.yt, nr++ * 7919, m.n)) + " "; return d; }
  return "";
}
const TS_HT = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]], TS_HT_MARKOR = { "-1-1": "nwse", "11": "nwse", "1-1": "nesw", "-11": "nesw", "0-1": "ns", "01": "ns", "-10": "ew", "10": "ew" };
function tsLokalRuta(g) { let b = null; try { b = g.getBBox(); } catch (e) {} return b && b.width > 0 && b.height > 0 ? { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height } : null; }
function tsHandtag() {
  const svg = $("tsSvg"); if (!svg) return; let h = svg.querySelector("#tsHandtag"); if (h) h.remove();
  const g = TS.vald; if (!g || !g.isConnected) return; const b = tsLokalRuta(g); if (!b) return;
  const dx = +g.dataset.dx || 0, dy = +g.dataset.dy || 0, x0 = b.x0 + dx - 3, y0 = b.y0 + dy - 3, x1 = b.x1 + dx + 3, y1 = b.y1 + dy + 3;
  h = tsEl("g", { id: "tsHandtag" }); svg.append(h);
  h.append(tsEl("rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: "none", stroke: "#1f6fd6", "stroke-width": 0.8, "stroke-dasharray": "3 2", "pointer-events": "none" }));
  for (const [hx, hy] of TS_HT) { const cx = hx < 0 ? x0 : hx > 0 ? x1 : (x0 + x1) / 2, cy = hy < 0 ? y0 : hy > 0 ? y1 : (y0 + y1) / 2;
    const r = tsEl("rect", { x: cx - 4, y: cy - 4, width: 8, height: 8, fill: "#ffffff", stroke: "#1f6fd6", "stroke-width": 1.3, class: "tsHt", "data-hx": hx, "data-hy": hy });
    r.style.cursor = TS_HT_MARKOR[String(hx) + String(hy)] + "-resize"; h.append(r); }
}
function tsStorlekStart(g, hx, hy, p) {
  const b = tsLokalRuta(g); if (!b) return null;
  // övrig grafik (inte text, inte data-ma) läggs i en inre grupp som skalas
  let ig = g.querySelector(":scope > g.tsSk");
  const losa = [...g.children].filter(c => c !== ig && c.tagName !== "title" && c.tagName !== "text" && !c.hasAttribute("data-ma") && !(c.classList && c.classList.contains("tsSk")));
  if (losa.length) { if (!ig) { ig = tsEl("g", { class: "tsSk" }); g.append(ig); } for (const c of losa) ig.append(c);
    for (const e of ig.querySelectorAll("path, line, polyline, polygon, circle, ellipse, rect")) e.setAttribute("vector-effect", "non-scaling-stroke"); }
  const st = { g, hx, hy, b, px: p.x, py: p.y, ma: [], tx: [], ig: null };
  for (const e of g.querySelectorAll(":scope > path[data-ma]")) { try { st.ma.push({ e, m: JSON.parse(e.getAttribute("data-ma")) }); } catch (x) {} }
  for (const t of g.querySelectorAll(":scope > text")) st.tx.push({ t, x: +t.getAttribute("x"), y: +t.getAttribute("y") });
  if (ig) { let b0 = null; try { b0 = ig.getBBox(); } catch (x) {}
    const m = (ig.getAttribute("transform") || "").match(/matrix\(([^)]+)\)/), v = m ? m[1].split(/[ ,]+/).map(Number) : [1, 0, 0, 1, 0, 0];
    if (b0 && b0.width > 0) st.ig = { ig, b0, sx: v[0], sy: v[3], tx: v[4], ty: v[5] }; }
  return st;
}
function tsStorlekDra(st, p) {
  const { b, hx, hy } = st, MIN = 8; let x0 = b.x0, x1 = b.x1, y0 = b.y0, y1 = b.y1; const dx = p.x - st.px, dy = p.y - st.py;
  if (hx < 0) x0 = Math.min(b.x0 + dx, x1 - MIN); if (hx > 0) x1 = Math.max(b.x1 + dx, x0 + MIN);
  if (hy < 0) y0 = Math.min(b.y0 + dy, y1 - MIN); if (hy > 0) y1 = Math.max(b.y1 + dy, y0 + MIN);
  const sx = (x1 - x0) / (b.x1 - b.x0), sy = (y1 - y0) / (b.y1 - b.y0), X = x => x0 + (x - b.x0) * sx, Y = y => y0 + (y - b.y0) * sy;
  for (const { e, m } of st.ma) { const n = JSON.parse(JSON.stringify(m));
    if (n.f === "multi") { n.bitar = m.bitar.map(([a, c]) => [X(a), X(c)]); } else { n.x0 = X(m.x0); n.x1 = X(m.x1); }
    n.yb = Y(m.yb); n.yt = Y(m.yt); e.setAttribute("d", tsMaD(n)); e.setAttribute("data-ma", JSON.stringify(n)); e._ny = n; }
  for (const q of st.tx) { const mt = q.t.getAttribute("data-mitt");   // 31/12: TCU/CB-texten ligger kvar i molnet
    if (mt) { q.t.setAttribute("x", ((x0 + x1) / 2).toFixed(1)); q.t.setAttribute("y", (mt === "botten" ? y1 - Math.min(18, (y1 - y0) * 0.3) : (y0 + y1) / 2 + 4).toFixed(1)); continue; }
    q.t.setAttribute("x", X(q.x).toFixed(1)); q.t.setAttribute("y", Y(q.y).toFixed(1)); }
  if (st.ig) { const i = st.ig, nsx = i.sx * sx, nsy = i.sy * sy, a = X(i.tx), c = Y(i.ty);
    // ny avbildning: punkt u i inre grupp -> X(i.sx*u + i.tx) = x0 + (i.sx*u + i.tx - b.x0)*sx
    i.ig.setAttribute("transform", "matrix(" + nsx.toFixed(4) + " 0 0 " + nsy.toFixed(4) + " " + a.toFixed(2) + " " + c.toFixed(2) + ")"); }
  tsHandtag();
}
function tsMarkera() {
  const svg = $("tsSvg"); if (!svg) return; for (const e of svg.querySelectorAll(".tso.vald")) e.classList.remove("vald");
  if (TS.vald) TS.vald.classList.add("vald"); $("tsTaBort").disabled = !TS.vald; tsHandtag();
  const t = TS.vald && TS.vald.querySelector("title"); $("tsValdInfo").textContent = TS.vald ? (t ? t.textContent : TS.vald.dataset.typ) + " – dra för att flytta, dra i de blå handtagen för att ändra storlek, dubbelklicka på text för att skriva om, Delete tar bort" : "";
}
function tsKopplaRedigering() {
  const svg = $("tsSvg"); if (svg.dataset.kopplad) return; svg.dataset.kopplad = "1";
  let drag = null;
  svg.addEventListener("pointerdown", e => {
    const ht = e.target.closest && e.target.closest(".tsHt");   // 28/12: handtag -> ändra storlek
    if (ht && TS.vald) { const p = tsPunkt(e), dxv = +TS.vald.dataset.dx || 0, dyv = +TS.vald.dataset.dy || 0;
      const st = tsStorlekStart(TS.vald, +ht.dataset.hx, +ht.dataset.hy, { x: p.x - dxv, y: p.y - dyv }); if (st) { drag = { storlek: st, dxv, dyv }; try { svg.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); return; } }
    const g = e.target.closest(".tso"); TS.vald = g || null; tsMarkera(); if (!g) return;
    const p = tsPunkt(e); drag = { g, x: p.x, y: p.y, id: e.pointerId }; try { svg.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
  svg.addEventListener("pointermove", e => { if (!drag) return; const p = tsPunkt(e);
    if (drag.storlek) { tsStorlekDra(drag.storlek, { x: p.x - drag.dxv, y: p.y - drag.dyv }); return; }
    tsFlytta(drag.g, p.x - drag.x, p.y - drag.y); drag.x = p.x; drag.y = p.y; });
  const slapp = () => { drag = null; }; svg.addEventListener("pointerup", slapp); svg.addEventListener("pointercancel", slapp);
  svg.addEventListener("dblclick", e => { const u = document.elementFromPoint(e.clientX, e.clientY) || e.target, t = u.closest && u.closest("text.tst");   /* pekarfångsten gör svg till mål - ta elementet under pekaren */ if (!t || !t.closest(".tso")) return; tsSkrivOm(t); });
  document.addEventListener("keydown", e => { if (lage !== "tsn" || !TS.vald || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); tsTaBort(); }
    const st = e.shiftKey ? 10 : 1, k = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key]; if (k) { e.preventDefault(); tsFlytta(TS.vald, k[0], k[1]); } });
}
function tsSkrivOm(t) {
  const r = t.getBoundingClientRect(), rr = $("tsRam").getBoundingClientRect(), in_ = document.createElement("input");
  in_.className = "tsInmat"; in_.value = t.textContent; in_.style.left = (r.left - rr.left - 4) + "px"; in_.style.top = (r.top - rr.top - 4) + "px"; in_.style.minWidth = Math.max(60, r.width + 30) + "px";
  $("tsRam").append(in_); in_.focus(); in_.select();
  const klar = ok => { if (ok) t.textContent = in_.value; in_.remove(); };
  in_.addEventListener("keydown", e => { if (e.key === "Enter") klar(true); if (e.key === "Escape") klar(false); e.stopPropagation(); });
  in_.addEventListener("blur", () => { if (in_.isConnected) klar(true); });
}
function tsTaBort() { if (!TS.vald) return; TS.vald.remove(); TS.vald = null; tsMarkera(); }
function tsLaggTill(typ) {
  if (!TS.ritad) return; const obj = $("tsObj"), x = (TS_X0 + TS_X1) / 2, y = (TS_Y0 + TS_Y1) / 2;
  const g = tsObj(obj, "fri", "Fri symbol (" + typ + ") – påverkar inte TAF:en");
  if (typ === "moln") { const ma = { f: "moln", x0: x - 40, x1: x + 40, yb: y + 14, yt: y - 10, fro: Date.now() & 0xffff }; g.append(tsEl("path", { d: tsMaD(ma), "data-ma": JSON.stringify(ma), fill: "#ffffff", "fill-opacity": 0.95, stroke: "#222", "stroke-width": 1.1 })); }
  else if (typ === "cb") { const ma = { f: "cb", x0: x - 18, x1: x + 18, yb: y + 60, yt: y - 60 }; g.append(tsEl("path", { d: tsMaD(ma), "data-ma": JSON.stringify(ma), fill: "#c9cfd8", "fill-opacity": 0.9, stroke: "#7b8794" })); }
  else if (typ === "sno") for (let i = 0; i < 9; i++) tsStjarna(g, x - 24 + (i % 3) * 24 + (i % 2) * 6, y - 14 + Math.floor(i / 3) * 16);
  else if (typ === "regn") for (let i = 0; i < 12; i++) g.append(tsEl("circle", { cx: x - 24 + (i % 4) * 16 + (i % 3) * 3, cy: y - 14 + Math.floor(i / 4) * 14, r: 2, fill: "#111" }));
  else if (typ === "is") tsIsSym(g, x, y, 2, "#d62728");
  else if (typ === "ts") tsBlixt(g, x, y, "#111");
  else if (typ === "dimma") for (let j = 0; j < 3; j++) g.append(tsEl("line", { x1: x - 14, x2: x + 14, y1: y - 4 + j * 4, y2: y - 4 + j * 4, stroke: "#111", "stroke-width": 1.5 }));
  else if (typ === "turb") g.append(tsEl("path", { d: "M" + (x - 10) + "," + (y + 5) + " L" + x + "," + (y - 6) + " L" + (x + 10) + "," + (y + 5) + " M" + (x - 10) + "," + y + " L" + x + "," + (y - 11) + " L" + (x + 10) + "," + y, fill: "none", stroke: "#111", "stroke-width": 1.6 }));
  else tsText(g, x, y, "Text", { fs: 12 });
  TS.vald = g; tsMarkera(); if (typ === "text") tsSkrivOm(g.querySelector("text"));
}

// ---------- export ----------
function tsSvgText(rot, bara) {   // bara = ett objekt (g) -> svg med bara det, annars hela bilden
  const kl = rot.cloneNode(true); kl.setAttribute("xmlns", TS_SVG); kl.setAttribute("width", TS_W); kl.setAttribute("height", TS_H);
  for (const e of kl.querySelectorAll(".vald")) e.classList.remove("vald");
  for (const e of kl.querySelectorAll("title")) e.remove();
  { const h = kl.querySelector("#tsHandtag"); if (h) h.remove(); }   // 28/12: storleksramen följer inte med
  if (bara !== undefined) { const ob = kl.querySelector("#tsObj"), bs = kl.querySelector("#tsBas"); if (bara === null) { if (ob) ob.remove(); } else { if (bs) bs.remove(); if (ob) for (const [i, c] of [...ob.children].entries()) if (i !== bara) c.remove(); } }
  return new XMLSerializer().serializeToString(kl);
}
function tsTillBild(svgTxt, skala) {
  return new Promise((ok, fel) => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = TS_W * skala; c.height = TS_H * skala;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, c.width, c.height); ok(c); }; img.onerror = fel; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgTxt); });
}
const tsFilnamn = ext => "TAF-snitt_" + (TS.T ? TS.T.icao : "") + "_" + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "") + "." + ext;
async function tsPng() {
  if (!TS.ritad) return; const c = await tsTillBild(tsSvgText($("tsSvg")), 3);
  c.toBlob(b => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = tsFilnamn("png"); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png");
}
function tsLaddaPptx() { return new Promise((ok, fel) => { if (window.PptxGenJS) return ok(); const s = document.createElement("script"); s.src = "lib/pptxgen.bundle.js"; s.onload = ok; s.onerror = () => fel(new Error("kunde inte ladda PowerPoint-biblioteket")); document.head.append(s); }); }
async function tsPptx() {
  if (!TS.ritad) return; tsStatus("Skapar PowerPoint …");
  try {
    await tsLaddaPptx();
    const svg = $("tsSvg"), pp = new PptxGenJS(); pp.defineLayout({ name: "TS", width: TS_W / 72, height: TS_H / 72 }); pp.layout = "TS";
    const s = pp.addSlide(), in_ = v => v / 72;
    const bg = await tsTillBild(tsSvgText(svg, null), 3); s.addImage({ data: bg.toDataURL("image/png"), x: 0, y: 0, w: in_(TS_W), h: in_(TS_H) });
    const barn = [...$("tsObj").children];
    for (let i = 0; i < barn.length; i++) {
      const g = barn[i]; if (g.tagName !== "g") continue;
      const dx = +g.dataset.dx || 0, dy = +g.dataset.dy || 0, texter = [...g.querySelectorAll("text.tst")];
      const grafik = [...g.children].some(c => c.tagName !== "text" && c.tagName !== "title");
      if (grafik) {   // objektet utan texter som bild, beskuret till sin ruta
        const kl = g.cloneNode(true); for (const t of kl.querySelectorAll("text.tst")) t.remove();
        const tmp = svg.querySelector("#tsObj"), plats = tsEl("g"); tmp.append(plats); plats.append(kl); const bb = kl.getBBox(); plats.remove();
        if (bb.width > 0 && bb.height > 0) {
          const x0 = bb.x + dx - 2, y0 = bb.y + dy - 2, w = bb.width + 4, h = bb.height + 4;
          const ett = tsSvgText(svg, i).replace(/<g id="tsObj">/, '<g id="tsObj">'); const c = await tsTillBild(ett.replace(/<text[^>]*class="tst"[^>]*>[^<]*<\/text>/g, ""), 3);
          const u = document.createElement("canvas"); u.width = Math.ceil(w * 3); u.height = Math.ceil(h * 3); u.getContext("2d").drawImage(c, -x0 * 3, -y0 * 3);
          s.addImage({ data: u.toDataURL("image/png"), x: in_(x0), y: in_(y0), w: in_(w), h: in_(h) });
        }
      }
      for (const t of texter) { const bb = t.getBBox(), fs = +t.getAttribute("font-size"), col = (t.getAttribute("fill") || "#111").replace("#", "");
        const w = Math.max(bb.width + 8, 14), x = bb.x + dx - 4, y = bb.y + dy - 1;
        s.addText(t.textContent, { x: in_(x), y: in_(y), w: in_(w), h: in_(bb.height + 2), fontSize: fs, color: col.length === 3 ? col.split("").map(c => c + c).join("") : col, bold: +t.getAttribute("font-weight") >= 600,
          fontFace: "Arial", margin: 0, align: t.getAttribute("text-anchor") === "end" ? "right" : t.getAttribute("text-anchor") === "start" ? "left" : "center", valign: "middle" }); }
    }
    await pp.writeFile({ fileName: tsFilnamn("pptx") }); tsStatus("PowerPoint sparad (" + tsFilnamn("pptx") + "). Objekten är egna bilder och texterna textrutor.");
  } catch (e) { tsStatus("Kunde inte skapa PowerPoint: " + e.message); }
}

// ---------- flödet ----------
const tsStatus = t => { const e = $("tsStatus"); if (e) e.textContent = t; };
// ---------- 15/12 (Jakob "vi kör 2"): TAF-UTKAST SOM SIDAN RÄKNAR (regler, inte AI) ----------
// Knappen "Skriv TAF-utkast": 9 h från nästa hela timme för flygplatsen i rutan. Första timmen(arna) från senaste METAR
// (persistens), sedan MEPS medlem 0 i punkten. Ändringskriterier som i taf_poang: sikt 800/1500/3000/5000, lägsta BKN/OVC
// 200/500/1000/1500 ft, -väder -> väder (inte inget -> -väder), FZ, dimma, vind 60° vid >= 10 kt eller 10 kt i styrka.
// Ihållande ändring (>= 3 h eller till slutet) -> BECMG över 2 h; kortare försämring -> TEMPO; korta förbättringar
// tas inte med (taktiskt uppåt). Högst 4 grupper. Utkastet hamnar i TAF-rutan och ritas - kontrollera och redigera.
const UTK = { sikt: [800, 1500, 3000, 5000, 9999], bas: [200, 500, 1000, 1500, 5000] };
const utkKat = (v, gr) => { let k = 0; while (k < gr.length && v >= gr[k]) k++; return k; };
function utkTillstandModell(i) {
  const y = M.yta, T = y[1][i] - 273.15, ff = y[3][i] * 1.943844, dd = y[4][i], gg = y[5][i] * 1.943844, vis = y[6][i], rh = y[2][i];
  const rr = i > 0 && isFinite(y[7][i]) && isFinite(y[7][i - 1]) ? Math.max(0, y[7][i] - y[7][i - 1]) : 0;
  const moln = []; const L = tsMoln(i) || []; let cur = null;
  for (const l of L) { if (l.c >= 12 && l.ft0 < 20000) { if (!cur) cur = { b: l.ft0, c: l.c }; else cur.c = Math.max(cur.c, l.c); } else if (cur) { moln.push(cur); cur = null; } }
  if (cur) moln.push(cur);
  const lag = moln.slice(0, 3).map(m => ({ n: m.c >= 87 ? "OVC" : m.c >= 62 ? "BKN" : m.c >= 37 ? "SCT" : "FEW", h: Math.max(100, m.b < 10000 ? Math.round(m.b / 100) * 100 : Math.round(m.b / 1000) * 1000) }));
  let wx = [];
  if (rr >= 0.1) { const typ = T <= 0 ? "SN" : T < 1.5 ? "RASN" : rr < 0.3 && lag.some(m => m.h <= 1000 && m.n !== "FEW") ? "DZ" : "RA";
    const fz = typ !== "SN" && typ !== "RASN" && T < 0; wx.push((rr < 0.7 ? "-" : rr > 4 ? "+" : "") + (fz ? "FZ" : "") + typ); }
  if (isFinite(vis) && vis < 1000) wx.push(T < 0 ? "FZFG" : "FG"); else if (isFinite(vis) && vis < 5000 && !wx.length) wx.push("BR");
  return { dd, ff, gg, vis: isFinite(vis) ? vis : 9999, moln: lag, wx, T };
}
function utkTillstandMetar(o) {
  const wx = (o.raw.match(/(?:^|\s)([-+]?(?:VC)?(?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|HZ)+)(?=\s)/g) || []).map(s => s.trim()).filter(s => !/^RE/.test(s));
  return { dd: o.dd, ff: o.ff, gg: o.gg, vis: isFinite(o.sikt) ? o.sikt : 9999, moln: o.inga ? [] : o.lager.map(l => ({ n: ["", "FEW", "SCT", "BKN", "OVC"][l.kat], h: l.ft, typ: l.typ })).filter(l => l.n), wx, vv: o.vv, T: o.tc };
}
const utkBas = s => { if (s.vv !== undefined && s.vv !== null) return s.vv; const b = s.moln.filter(m => m.n === "BKN" || m.n === "OVC").map(m => m.h); return b.length ? Math.min(...b) : 99999; };
const utkWxSig = s => { const w = s.wx.join(" "); if (/FZ/.test(w)) return "FZ"; if (/TS/.test(w)) return "TS"; if (/FG/.test(w)) return "FG"; const m = s.wx.find(x => !/^-/.test(x) && /(RA|SN|DZ|PL|GR|GS)/.test(x)); return m ? m.replace(/^\+/, "") : ""; };
const utkVindSig = (a, b) => { if (![a.ff, b.ff].every(isFinite)) return false; const da = Math.abs(((a.dd - b.dd) % 360 + 540) % 360 - 180); return Math.abs(a.ff - b.ff) >= 10 || ((a.ff >= 10 || b.ff >= 10) && da >= 60); };
const utkSig = (a, b) => utkKat(a.vis, UTK.sikt) !== utkKat(b.vis, UTK.sikt) || utkKat(utkBas(a), UTK.bas) !== utkKat(utkBas(b), UTK.bas) || utkWxSig(a) !== utkWxSig(b) || utkVindSig(a, b);
const utkSamre = (a, b) => utkKat(a.vis, UTK.sikt) < utkKat(b.vis, UTK.sikt) || utkKat(utkBas(a), UTK.bas) < utkKat(utkBas(b), UTK.bas) || (utkWxSig(a) && !utkWxSig(b));
const utkSamst = L => L.reduce((a, s) => utkKat(s.vis, UTK.sikt) * 10 + utkKat(utkBas(s), UTK.bas) < utkKat(a.vis, UTK.sikt) * 10 + utkKat(utkBas(a), UTK.bas) || (utkWxSig(s) && !utkWxSig(a)) ? s : a, L[0]);
function utkText(s, mot) {   // mot = huvudläget (null = allt): bara det som ändras skrivs
  const p = [], vind = () => { if (!isFinite(s.ff)) return null; const ff = Math.round(s.ff), dd = ff < 3 ? "VRB" : String(Math.round(s.dd / 10) * 10 % 360 || 360).padStart(3, "0");
    return dd + String(Math.max(ff, 1)).padStart(2, "0") + (isFinite(s.gg) && s.gg >= ff + 10 && s.gg >= 25 ? "G" + Math.round(s.gg) : "") + "KT"; };
  const sikt = v => v >= 9999 ? "9999" : v >= 5000 ? String(Math.floor(v / 1000) * 1000).padStart(4, "0") : v >= 800 ? String(Math.floor(v / 100) * 100).padStart(4, "0") : String(Math.floor(v / 50) * 50).padStart(4, "0");
  const moln = () => { if (s.vv !== undefined && s.vv !== null && s.vis < 1000) return ["VV" + String(Math.max(1, Math.round(s.vv / 100))).padStart(3, "0")];
    const m = s.moln.filter(x => x.h < 5000 || x.typ); return m.length ? m.map(x => x.n + String(Math.round(x.h / 100)).padStart(3, "0") + (x.typ || "")) : ["NSC"]; };
  const cavok = s.vis >= 9999 && !s.wx.length && !s.moln.some(x => x.h < 5000 || x.typ);
  if (!mot) { const v = vind(); if (v) p.push(v); if (cavok) p.push("CAVOK"); else { p.push(sikt(s.vis)); p.push(...s.wx); p.push(...moln()); } return p.join(" "); }
  if (utkVindSig(s, mot)) { const v = vind(); if (v) p.push(v); }
  const sv = utkKat(s.vis, UTK.sikt) !== utkKat(mot.vis, UTK.sikt) || utkWxSig(s) !== utkWxSig(mot), sb = utkKat(utkBas(s), UTK.bas) !== utkKat(utkBas(mot), UTK.bas);
  if (cavok && (sv || sb)) p.push("CAVOK");
  else { if (sv) { p.push(sikt(s.vis)); p.push(...(s.wx.length ? s.wx : utkWxSig(mot) ? ["NSW"] : [])); } if (sb || (sv && /FG/.test(s.wx.join(" ")))) p.push(...moln()); }
  return p.join(" ");
}
async function tsSkrivUtkast() {
  const icao = ($("tsIcao").value || "").trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(icao)) { tsStatus("Skriv en ICAO-kod först."); return; }
  let pl = tsPlats(icao); if (!isFinite(pl.lat) && typeof tafLaddaEuropa === "function") { try { await tafLaddaEuropa(); } catch (e) {} pl = tsPlats(icao); }
  if (!isFinite(pl.lat)) { tsStatus("Okänd position för " + icao + " – kan inte skriva utkast."); return; }
  const b = $("tsUtkast"); if (b) { b.classList.add("tsHamtar"); b.disabled = true; }
  try {
    tsStatus("Utkast: hämtar METAR och modell för " + icao + " …");
    const [obs, ok] = await Promise.all([typeof hamtaMetar === "function" ? hamtaMetar(icao, 3).catch(() => null) : null, tsModell(pl.lat, pl.lon)]);
    if (!ok) { tsStatus("Utkast: modelldatan kunde inte hämtas."); return; }
    const nu = Date.now(), t0 = Math.ceil(nu / 3600e3) * 3600e3, st = [];
    const o = obs && obs.length ? obs[obs.length - 1] : null, oOk = o && nu - o.t < 2 * 3600e3;
    for (let h = 0; h < 9; h++) { const i = tsMi(t0 + h * 3600e3 + 1800e3); if (i < 0) { tsStatus("Utkast: modellen räcker inte 9 h framåt."); return; }
      st.push(oOk && h < 2 ? utkTillstandMetar(o) : utkTillstandModell(i)); }
    // grupper
    const grupper = []; let hv = st[0], h = 1;
    while (h < 9) { if (!utkSig(hv, st[h])) { h++; continue; }
      let j = h; while (j + 1 < 9 && utkSig(hv, st[j + 1])) j++; const n = j - h + 1;
      if (n >= 3 || (j === 8 && n >= 2)) { const ny = st[Math.min(h + 1, j)]; grupper.push({ typ: "BECMG", a: h, b: Math.min(h + 2, 9), s: ny, mot: hv }); hv = ny; h += 2; }
      else { const v = utkSamst(st.slice(h, j + 1)); if (utkSamre(v, hv)) grupper.push({ typ: "TEMPO", a: h, b: j + 1, s: v, mot: hv }); h = j + 1; } }
    // BECMG direkt efter varandra blir en; TEMPO tätt efter varandra slås ihop; högst 4 grupper
    for (let k = grupper.length - 1; k > 0; k--) { const a = grupper[k - 1], b2 = grupper[k]; if (a.typ === "BECMG" && b2.typ === "BECMG" && b2.a <= a.b) { a.b = Math.min(9, a.a + 2); a.s = b2.s; grupper.splice(k, 1); } }
    for (let k = grupper.length - 1; k > 0; k--) { const a = grupper[k - 1], b2 = grupper[k]; if (a.typ === "TEMPO" && b2.typ === "TEMPO" && b2.a - a.b <= 1) { a.b = b2.b; a.s = utkSamst([a.s, b2.s]); grupper.splice(k, 1); } }
    while (grupper.length > 4) { const k = grupper.findIndex(g => g.typ === "TEMPO"); grupper.splice(k >= 0 ? k : grupper.length - 1, 1); }
    const dt = t => { const d = new Date(t), hh = d.getUTCHours(); return hh === 0 && t > t0 ? tsP2(new Date(t - 864e5).getUTCDate()) + "24" : tsP2(d.getUTCDate()) + tsP2(hh); };
    const u = new Date(nu), utf = tsP2(u.getUTCDate()) + tsP2(u.getUTCHours()) + tsP2(u.getUTCMinutes()) + "Z";
    const rader = ["TAF " + icao + " " + utf + " " + dt(t0) + "/" + dt(t0 + 9 * 3600e3) + " " + utkText(st[0], null)];
    for (const g of grupper) { const txt = utkText(g.s, g.mot); if (txt) rader.push(g.typ + " " + dt(t0 + g.a * 3600e3) + "/" + dt(t0 + g.b * 3600e3) + " " + txt); }
    $("tsTaf").value = rader.join("\n");
    await tsKor();
    tsStatus("UTKAST skrivet av sidan (regler, inte en meteorolog): " + (oOk ? "första 2 h från METAR " + tsP2(new Date(o.t).getUTCHours()) + tsP2(new Date(o.t).getUTCMinutes()) + "Z, sedan " : "") + "MEPS " + M.dtg + ". Kontrollera och redigera i rutan, tryck sedan Rita.");
  } finally { if (b) { b.classList.remove("tsHamtar"); b.disabled = false; } }
}
// ---------- 15/12 (Jakob): BESTÄLLD TAF (skrivs av Claude i schemalagda omgångar 04:45, 07:45, 10:45Z) ----------
// En beställning åt gången (först till kvarn) för en av standardflygplatserna, 9 h. Resultatet kommer i rutan nedanför
// knapparna med "Rita PP". Mellanservern /tafbestall (D1-tabellen tafbestall).
const TB_OMG = [4.75, 7.75, 10.75];   // UTC-timmar för omgångarna
function tbNasta() { const n = new Date(), h = n.getUTCHours() + n.getUTCMinutes() / 60; const o = TB_OMG.find(x => x > h); const d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + (o === undefined ? 1 : 0)));
  const hh = o === undefined ? TB_OMG[0] : o; return tsP2(Math.floor(hh)) + ":" + tsP2(Math.round((hh % 1) * 60)) + "Z" + (o === undefined ? " i morgon" : ""); }
async function tbVisa() {
  const r_ = $("tsBest"); if (!r_) return;
  let j = null; try { j = await (await fetch(MELLAN_ROT + "tafbestall", { cache: "no-store" })).json(); } catch (e) { r_.textContent = "Beställda TAF: kunde inte läsas just nu."; return; }
  r_.textContent = "";
  const rad = (html) => { const d = document.createElement("div"); d.className = "tbRad"; d.innerHTML = html; r_.append(d); return d; };
  rad(j.vantar ? "<b>I kön:</b> " + tsEsc(j.vantar.icao) + " (beställd " + new Date(j.vantar.tid).toISOString().slice(11, 16) + "Z) – skrivs i nästa omgång " + tbNasta() + "." : "<b>Beställd TAF:</b> kön är tom – nästa omgång " + tbNasta() + ". En beställning per omgång (04:45, 07:45, 10:45Z), först till kvarn.");
  for (const k of (j.klara || []).slice(0, 3)) {
    const d = rad("<span class=\"dim\">" + tsEsc(k.icao) + ", skriven " + (k.klar ? new Date(k.klar).toISOString().slice(5, 16).replace("T", " ") + "Z" : "–") + (k.status === "fel" ? " (gick inte)" : "") + ":</span> <code>" + tsEsc(k.taf || "") + "</code> " +
      (k.taf ? "<button class=\"sek liten tbRita\">Rita PP</button> " : "") + (k.motiv ? "<details><summary>Motivering</summary>" + tsEsc(k.motiv) + "</details>" : ""));
    const b = d.querySelector(".tbRita"); if (b) b.addEventListener("click", () => { $("tsTaf").value = k.taf.replace(/\s+(BECMG|TEMPO|PROB\d{2}|FM\d{6})/g, "\n$1"); tsKor(); });
  }
}
async function tbBestall() {
  const icao = ($("tsIcao").value || "").trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(icao)) { tsStatus("Skriv ICAO-koden för flygplatsen först."); return; }
  if (!confirm("Vill du beställa en TAF för " + icao + "?\n\nDen skrivs i nästa omgång (" + tbNasta() + ") och gäller 9 timmar. En beställning per omgång – först till kvarn.")) return;   // 15/12 (Jakob): frågeruta JA/NEJ
  try { const r = await fetch(MELLAN_ROT + "tafbestall", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ icao }) }); const j = await r.json();
    tsStatus(j.ok ? "Beställt: TAF för " + icao + " skrivs i nästa omgång " + tbNasta() + "." : "Beställningen gick inte: " + (j.fel || r.status)); } catch (e) { tsStatus("Beställningen gick inte: " + e.message); }
  tbVisa();
}
function tsPlats(icao) {
  const p = PUNKTER.find(x => x[1] === icao); if (p) return { namn: p[0], icao, lat: p[2], lon: p[3] };
  if (typeof tafPlats === "function") { const f = tafPlats(icao); if (f && isFinite(f[1])) return { namn: f[0], icao, lat: f[1], lon: f[2] }; }
  return { namn: icao, icao, lat: NaN, lon: NaN };
}
// 15/12 (Jakob): knappen lyser gult med snurra medan TAF:en (och modellen) hämtas - lätt att missa statustexten annars
async function tsHamtaTaf() { const b = $("tsHamta"); if (b && b.classList.contains("tsHamtar")) return;
  if (b) { b.classList.add("tsHamtar"); b.dataset.txt = b.textContent; b.textContent = "Hämtar …"; }
  try { await tsHamtaTaf0(); } finally { if (b) { b.classList.remove("tsHamtar"); b.textContent = b.dataset.txt || "Hämta TAF"; } }
}
async function tsHamtaTaf0() {
  const icao = ($("tsIcao").value || "").trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(icao)) { tsStatus("Skriv en ICAO-kod, t.ex. ESCF."); return; }
  tsStatus("Hämtar TAF för " + icao + " …");
  const j = typeof tafHamtaJson === "function" ? await tafHamtaJson("taf", [icao]) : null;
  const t = (j || []).filter(d => d.icaoId === icao && d.rawTAF).sort((a, b) => (b.issueTime || "").localeCompare(a.issueTime || ""))[0];
  if (!t) { tsStatus("Hittade ingen gällande TAF för " + icao + " – klistra in en själv."); return; }
  $("tsTaf").value = t.rawTAF.replace(/\s+(BECMG|TEMPO|PROB\d{2}|FM\d{6})/g, "\n$1"); await tsKor();
}
async function tsKor() {
  { const g = $("tsGammal"); if (g) g.remove(); }
  const raw = $("tsTaf").value.trim(); if (!raw) { tsStatus("Klistra in en TAF eller hämta en."); return; }
  const T = tsTolka(raw.replace(/\s+/g, " ")); if (!T || !T.grupper.length) { tsStatus("Kunde inte tolka TAF:en – kontrollera giltighetstiden (ddhh/ddhh)."); return; }
  TS.T = T; TS.raw = raw; TS.plats = tsPlats(T.icao); $("tsIcao").value = T.icao; lagra("mt:tsTaf", raw); tsKartaRita();
  // 15/12 (Jakob: "bara svenska flygplatser?"): okänd position -> läs Europa-listan (ca 1000 flygplatser) och försök igen
  if (!isFinite(TS.plats.lat) && typeof tafLaddaEuropa === "function") { try { await tafLaddaEuropa(); } catch (e) {} TS.plats = tsPlats(T.icao); }
  TS.modell = $("tsModell").checked; TS.mOK = false;
  tsRita();   // först bara TAF:en - modellen fylls på när den kommit
  if (TS.modell && isFinite(TS.plats.lat)) {
    // 15/12 (Jakob): snurra + Profilens status medan modelldatan hämtas, och rita med det som redan kommit (förhämtat/sparat)
    TS.gammalTxt = "";
    const r0 = ruta(TS.plats.lat, TS.plats.lon), snurr = "◐◓◑◒"; let n_ = 0, klar = false, ritT = 0;
    const tick = setInterval(() => { if (klar || TS.T !== T) return; const st = ($("iStatus") || {}).textContent || "";
      tsStatus(snurr[n_++ % 4] + " Hämtar modelldata för punkten (MEPS medlem 0) – " + (TS.gammalTxt ? TS.gammalTxt + " · " : "") + (st || "letar senaste körningen …"));
      const har = typeof M !== "undefined" && M && M.tid && r0 && tsNara(r0) && M.ytaOK && M.ytaOK.some(Boolean);
      if (har && Date.now() - ritT > 4000) { ritT = Date.now(); TS.mOK = true; tsRita(); } }, 700);
    let ok = false; try { ok = await tsModell(TS.plats.lat, TS.plats.lon); } finally { klar = true; clearInterval(tick); }
    // 15/12: senaste METAR (temperaturen) för justeringen nära marken
    try { const j = typeof tafHamtaJson === "function" ? await tafHamtaJson("metar", [T.icao], "&hours=3") : null;
      const m = (j || []).filter(q => q.icaoId === T.icao && q.obsTime).sort((a, b) => b.obsTime - a.obsTime).find(q => isFinite(q.temp) || /\s(M?\d\d)\/(M?\d\d)?\s/.test(q.rawOb || ""));
      if (m) { let tc = m.temp; if (!isFinite(tc)) { const mm = /\s(M?\d\d)\/(M?\d\d)?\s/.exec(m.rawOb); tc = (mm[1][0] === "M" ? -1 : 1) * +mm[1].replace("M", ""); }
        TS.obs = { icao: T.icao, t: m.obsTime * 1000, T: tc, raw: m.rawOb }; } } catch (e) { /* ingen METAR - ingen justering */ }
    if (ok && TS.T === T) { TS.mOK = true; const tack = [...Array(Math.round((T.till - T.fran) / 3600e3))].map((_, h) => tsMi(T.fran + h * 3600e3)).filter(i => i >= 0).length;
      tsRita(); tsStatus("Klart: TAF " + T.icao + " med modell (MEPS " + M.dtg + (TS.franStart || tsUtgangen(T) ? "" : ", senaste körningen – byt med knappen Körning") + ", " + tack + " av " + Math.round((T.till - T.fran) / 3600e3) + " timmar)" + tsObjsTxt() + ". Dra i objekten, dubbelklicka på texter för att skriva om."); }
    else tsStatus("Ritat efter TAF:en. " + (isFinite(TS.plats.lat) && !ruta(TS.plats.lat, TS.plats.lon) ? T.icao + " ligger utanför MEPS-området – ingen modell, bara TAF:en." : "Modelldata kunde inte hämtas – " + (isFinite(TS.plats.lat) ? "försök igen eller se Profil." : "okänd position för " + T.icao + ".")));
  } else tsStatus("Ritat efter TAF:en" + (TS.modell ? " (okänd position för " + T.icao + " – ingen modell)" : "") + ". Dra i objekten, dubbelklicka på texter för att skriva om.");
}
// ===================================================================
//  28/12 (Jakob "Kör dina förslag"): KARTA I TAF-SNITT. Knappen 🗺 Karta visar sidans karta bredvid snittet (body.tsKarta,
//  sparas i mt:tsKarta). Flygplatserna är kartans vanliga prickar (svenska/nordiska; utzoomat även Europa-listan).
//  Klick på en flygplats (eller nära) -> ICAO fylls i, gällande TAF hämtas och ritas. Vald flygplats får en ring (g#kTsn).
// ===================================================================
function tsKartaSatt() {
  const pa = !!TS.karta && typeof lage !== "undefined" && lage === "tsn", b = $("tsKartKnapp"); if (b) b.setAttribute("aria-pressed", String(!!TS.karta));
  const var_ = document.body.classList.contains("tsKarta"); document.body.classList.toggle("tsKarta", pa);
  if (pa && typeof tafLaddaEuropa === "function") tafLaddaEuropa().then(() => { try { ritaMarkorer(); } catch (e) {} });
  if (pa !== var_) setTimeout(() => { dispatchEvent(new Event("resize")); try { ritaMarkorer(); } catch (e) {} tsKartaRita(); }, 50);
}
function tsKartaRita() {
  const g = $("kTsn"); if (!g) return; g.textContent = ""; if (!TS.karta || lage !== "tsn") return;
  const ic = ($("tsIcao").value || "").trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(ic) || typeof tafPlats !== "function") return;
  const [, la, lo] = tafPlats(ic); if (!isFinite(la)) return;
  const svg = $("karta"), ppu = (svg.clientWidth || 600) / vb.w, px = v => v / ppu, k = tillKarta(la, lo);
  g.appendChild(el("circle", { cx: k.x, cy: k.y, r: px(11), fill: "none", stroke: "#dc2626", "stroke-width": px(3) }));
  g.appendChild(el("text", { x: k.x, y: k.y + px(25), "font-size": px(12), "font-weight": 700, "text-anchor": "middle", fill: "#dc2626", stroke: "#fff", "stroke-width": px(3), "paint-order": "stroke" }, ic));
}
function tsValjFlygplats(icao) { $("tsIcao").value = icao; tsKartaRita(); tsHamtaTaf(); }
function tsLage(nytt) {
  const pa = nytt === "tsn", v = $("vyTS"); if (!v) return; v.hidden = !pa; $("flikTS").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("tsn", pa); tsKartaSatt();
  if (pa) { $("underrubrik").textContent = "TAF-snitt · TAF som tid-höjd-bild (Labb)"; if (!TS.ritad && $("tsTaf").value.trim()) { if (!tsGammalRad()) tsKor(); } }
}
// 28/12 (Jakob "Kör alla 3"): en sparad TAF som slutat gälla ritas inte automatiskt när fliken öppnas - gul rad med val i stället
const tsUtgangen = T => !!T && isFinite(T.till) && T.till < Date.now();
const tsTidTxt = ms => { const d = new Date(ms); return d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + tsP2(d.getUTCHours()) + "Z"; };
function tsGammalRad() {
  const g = $("tsGammal"); if (g) g.remove();
  let T = null; try { T = tsTolka($("tsTaf").value.trim().replace(/\s+/g, " ")); } catch (e) {}
  if (!tsUtgangen(T)) return false;
  const r = document.createElement("div"); r.id = "tsGammal"; r.className = "tsGammal";
  r.innerHTML = "⚠ Sparad TAF " + tsEsc(T.icao + (T.utgTxt ? " " + T.utgTxt : "")) + " gällde till <b>" + tsTidTxt(T.till) + "</b> – den är gammal och ritas inte automatiskt. " +
    '<button class="liten" id="tsGamHamta">Hämta aktuell TAF för ' + tsEsc(T.icao) + '</button> <button class="sek liten" id="tsGamRita">Rita den ändå</button>';
  $("tsStatus").before(r);
  $("tsGamHamta").addEventListener("click", () => { r.remove(); $("tsIcao").value = T.icao; tsHamtaTaf(); });
  $("tsGamRita").addEventListener("click", () => { r.remove(); tsKor(); });
  tsStatus("Gammal TAF sparad – välj ovan, eller klistra in en ny.");
  return true;
}
(function tsInit() {
  const b = $("flikTS"); if (!b) return;
  b.addEventListener("click", () => bytLage("tsn"));
  $("tsRita").addEventListener("click", tsKor); if ($("tsUtkast")) $("tsUtkast").addEventListener("click", tsSkrivUtkast); if ($("tsBestKnapp")) $("tsBestKnapp").addEventListener("click", tbBestall); tbVisa(); $("tsHamta").addEventListener("click", tsHamtaTaf);
  $("tsIcao").addEventListener("keydown", e => { if (e.key === "Enter") tsHamtaTaf(); });
  $("tsTaBort").addEventListener("click", tsTaBort); $("tsPng").addEventListener("click", tsPng); $("tsPptx").addEventListener("click", tsPptx);
  { const b = $("tsKartKnapp"); if (b) { TS.karta = lasa("mt:tsKarta") === "pa";
    b.addEventListener("click", () => { TS.karta = !TS.karta; lagra("mt:tsKarta", TS.karta ? "pa" : "av"); tsKartaSatt(); }); }
    if (typeof ritaMarkorer === "function" && !ritaMarkorer._ts) { const o = ritaMarkorer; ritaMarkorer = function () { const r = o.apply(this, arguments); try { tsKartaRita(); } catch (e) {} return r; }; ritaMarkorer._ts = true; } }
  { const b = $("tsKornKnapp"); if (b) { const satt = () => { b.textContent = TS.franStart ? "Körning: från TAF:ens start" : "Körning: senaste"; b.setAttribute("aria-pressed", String(!!TS.franStart)); };
    TS.franStart = lasa("mt:tsKorn") === "start"; satt();
    b.addEventListener("click", () => { TS.franStart = !TS.franStart; lagra("mt:tsKorn", TS.franStart ? "start" : "senaste"); satt(); TS.mT = 0; if (TS.T) tsKor(); }); } }
  { const b = $("tsTidKnapp"); if (b) { const satt = () => { b.textContent = TS.anpassad ? "Tid: anpassad" : "Tid: jämn"; b.setAttribute("aria-pressed", String(TS.anpassad)); };
    satt(); b.addEventListener("click", () => { TS.anpassad = !TS.anpassad; lagra("mt:tsTid", TS.anpassad ? "anpassad" : "jamn"); satt(); if (TS.T) tsRita(); }); } }
  for (const [id, nyck, kl] of [["tsMorkKnapp", "mork", "mt:tsMork"], ["tsManKnapp", "manljus", "mt:tsManljus"], ["tsVindKnapp", "vindl", "mt:tsVindl"], ["tsJustKnapp", "justera", "mt:tsJustera"]]) { const b = $(id); if (!b) continue;
    const satt = () => b.setAttribute("aria-pressed", String(TS[nyck])); satt();
    b.addEventListener("click", () => { TS[nyck] = !TS[nyck]; try { localStorage.setItem(kl, TS[nyck] ? "pa" : "av"); } catch (e) {} satt(); if (TS.T) tsRita(); }); }
  { const b = $("tsUkKnapp"); if (b) { const satt = () => b.setAttribute("aria-pressed", String(TS.underkylt));
    satt(); b.addEventListener("click", () => { TS.underkylt = !TS.underkylt; try { localStorage.setItem("mt:tsUnderkylt", TS.underkylt ? "pa" : "av"); } catch (e) {} satt(); if (TS.T) tsRita(); }); } }
  { const b = $("tsBytKnapp"); if (b) { const satt = () => b.setAttribute("aria-pressed", String(TS.byten));
    satt(); b.addEventListener("click", () => { TS.byten = !TS.byten; try { localStorage.setItem("mt:tsByten", TS.byten ? "pa" : "av"); } catch (e) {} satt(); if (TS.T) tsRita(); }); } }
  for (const k of $("tsLagg").querySelectorAll("button")) k.addEventListener("click", () => tsLaggTill(k.dataset.t));
  const dl = $("tsIcaoLista"); if (dl) for (const p of PUNKTER) dl.append(new Option(p[0], p[1]));
  const sp = lasa("mt:tsTaf"); if (sp) $("tsTaf").value = sp;
  if (typeof lage !== "undefined" && lage === "tsn") tsLage("tsn");
})();
