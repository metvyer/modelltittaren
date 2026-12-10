"use strict";
// ===================================================================
//  TAF-BEVAKNING (NYTT 21/11 natt) - fliken "TAF"
//  Forebild: Jakobs NinJo NfL-lager Bevaka_TAF_METAR (Drive). Per flygplats en tidslinjal over TAF:ens
//  giltighet, gron/gul/rod per timme efter lagsta sikt och molnbas (BKN, OVC eller VV). Samma farg oavsett
//  om det kommer fran grundprognos, BECMG, TEMPO, PROB eller FM - det samsta som kan galla den timmen.
//  METAR-prick i aktuell kategori, AMD (rod) och COR (gul) markerade, TAF-text vid hovring.
//  Tillval: sidvind i byar per bana (basta banan) som egen rad.
//  Larm: ljud, systemavisering och markering nar METAR ar samre an TAF:en eller en ny AMD kommer.
//  Data: aviationweather.gov direkt, annars via mellanservern (/taf, /metar), max 20 flygplatser per anrop.
//  21/11: polska flygplatser (EP..) i forsta hand fran IMGW:s flyg-API (imgwHamta).
//  TAF-tolkningen (tafTolka) ar skriven for att aven kunna anvandas av PP-snitt.
// ===================================================================

// 23/11 (Jakob): 12 forvalda - Karlsborg (ESIA) tillagd efter Satenas. En sparad lista som ar exakt de gamla 11 byts automatiskt.
const TAF_STD = ["ESIB", "ESIA", "ESCF", "ESCM", "ESDF", "ESMV", "ESSA", "ESGG", "ESMS", "ESSV", "ESPA", "ESPE"];
const TAF_STD_GAMMAL = ["ESIB", "ESCF", "ESCM", "ESDF", "ESMV", "ESSA", "ESGG", "ESMS", "ESSV", "ESPA", "ESPE"];
const TAF_FARG = { gron: "#16a34a", gul: "#eab308", rod: "#dc2626", ingen: "#cbd5e1" };
// 21/11 (Jakob): standard gul 500 ft / 3 km, rod 200 ft / 1 km. Sparade granser som ar exakt de gamla standardvardena
// (5 km/1500 ft, 1,5 km/500 ft) byts till de nya (se TAFS.gr nedan).
const TAF_GRANS_STD = { gulSikt: 3000, gulBas: 500, rodSikt: 1000, rodBas: 200, gulSv: 15, rodSv: 25 };
const TAF_GRANS_GAMMAL = { gulSikt: 5000, gulBas: 1500, rodSikt: 1500, rodBas: 500 };
const TAF_METAR_GAMMAL_MIN = 40, TAF_UTE_MIN = 10;   // 21/11: utgangen TAF visas som "TAF ute" i 10 min, sedan bort
// Giltig TAF just nu (null om ingen eller om den gick ut for mer an 10 min sedan); .ute = gick nyss ut
const tafBaraMed = () => lasa("mt:tafBaraMed") === "ja";
function tafNu(icao) { const T = TAFS.data[icao]; if (!T) return null; const nu = Date.now(); if (nu >= T.till + TAF_UTE_MIN * 60e3) return null; T.ute = nu >= T.till; return T; }   // 21/11: aldre METAR -> svart prick
const kmText = m => !isFinite(m) ? "–" : m >= 9999 ? "≥10 km" : (m / 1000).toLocaleString("sv-SE", { maximumFractionDigits: 1 }) + " km";
// 21/11: tid pa kartan - bara HH om den ar i dag eller i morgon (UTC), annars DDHH
function tafKort(ms) { const d = new Date(ms), i = new Date(); i.setUTCHours(0, 0, 0, 0); const dag = Math.floor((ms - i.getTime()) / 864e5);
  return (dag === 0 || dag === 1 ? "" : p2(d.getUTCDate())) + p2(d.getUTCHours()); }
const TAF_INTERVALL_MIN = 5, TAF_FRAM_H = 30, TAF_BAK_H = 2;   // nyhamtning; tidsaxel fran nu-2 h till nu+30 h
const TAF_AWC = "https://aviationweather.gov/api/data/", TAF_MS = "https://modelltittaren.metvyer.workers.dev/";

let TAFS = {
  lista: (() => { try { const a = JSON.parse(lasa("mt:tafLista") || "null"); if (Array.isArray(a) && a.length) return a.join() === TAF_STD_GAMMAL.join() ? TAF_STD.slice() : a; } catch (e) {} return TAF_STD.slice(); })(),
  gr: (() => { try { const g = JSON.parse(lasa("mt:tafGrans") || "{}");
    if (Object.keys(TAF_GRANS_GAMMAL).every(k => g[k] === TAF_GRANS_GAMMAL[k])) for (const k in TAF_GRANS_GAMMAL) delete g[k];
    return { ...TAF_GRANS_STD, ...g }; } catch (e) { return { ...TAF_GRANS_STD }; } })(),
  vind: lasa("mt:tafVind") === "ja", icao: lasa("mt:tafIcao") === "ja", ljud: lasa("mt:tafLjud") === "ja", avis: lasa("mt:tafAvis") === "ja", ruta: lasa("mt:tafRuta") !== "nej",   /* 7/12: larmruta, på som standard */
  data: {}, metar: {}, sett: (() => { try { return JSON.parse(lasa("mt:tafSett") || "{}"); } catch (e) { return {}; } })(),
  larm: {}, hamtad: 0, pagar: false,
  // 7/12 (Jakob "Kör"): egna gränser per flygplats - bara de värden som avviker från standardgränserna sparas
  egen: (() => { try { return JSON.parse(lasa("mt:tafEgen") || "{}"); } catch (e) { return {}; } })()
};
const sparaTafs = () => { lagra("mt:tafLista", JSON.stringify(TAFS.lista)); lagra("mt:tafGrans", JSON.stringify(TAFS.gr)); lagra("mt:tafEgen", JSON.stringify(TAFS.egen)); };
const tafGr = icao => ({ ...TAFS.gr, ...((icao && TAFS.egen[icao]) || {}) });
const tafHarEgen = icao => !!(icao && TAFS.egen[icao] && Object.keys(TAFS.egen[icao]).length);
const TAF_GR_FALT = [["gulSikt", "Gul sikt <", "km"], ["rodSikt", "Röd sikt <", "km"], ["gulBas", "Gul molnbas <", "ft"], ["rodBas", "Röd molnbas <", "ft"], ["gulSv", "Gul sidvind ≥", "kt"], ["rodSv", "Röd sidvind ≥", "kt"]];

// ---------- TAF-tolkning ----------
// Tid "ddhh" eller "ddhhmm" relativt utgivningsmanaden -> ms (UTC). ref = utgivningstid (ms).
function tafTid(dd, hh, mm, ref) {
  const r = new Date(ref); let y = r.getUTCFullYear(), mo = r.getUTCMonth();
  if (+dd < r.getUTCDate() - 15) mo++;            // over manadsskiftet
  return Date.UTC(y, mo, +dd, +hh, +(mm || 0));   // hh 24 -> nasta dag (Date.UTC hanterar det)
}
// Vader i en grupp: sikt (m), molnbas BKN+/VV (ft), vind {dd, ff, gg, vrb}
function tafVader(tok) {
  const v = {};
  for (const t of tok) {
    let m;
    if (t === "CAVOK") { v.sikt = 9999; v.bas = Infinity; }
    else if ((m = t.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) { const f = m[4] === "MPS" ? 1.943844 : 1; v.vind = { dd: m[1] === "VRB" ? NaN : +m[1], vrb: m[1] === "VRB", ff: Math.round(+m[2] * f), gg: m[3] ? Math.round(+m[3] * f) : NaN }; }
    else if (/^\d{4}$/.test(t)) v.sikt = +t;
    else if ((m = t.match(/^(\d+)SM$/))) v.sikt = Math.round(+m[1] * 1609);
    else if ((m = t.match(/^(BKN|OVC)(\d{3})/))) v.bas = Math.min(v.bas === undefined || v.bas === Infinity ? Infinity : v.bas, +m[2] * 100);
    else if ((m = t.match(/^VV(\d{3}|\/\/\/)/))) v.bas = Math.min(v.bas === undefined || v.bas === Infinity ? Infinity : v.bas, m[1] === "///" ? 0 : +m[1] * 100);
    else if (/^(FEW|SCT)\d{3}/.test(t)) { if (v.bas === undefined) v.bas = Infinity; }
    else if (t === "NSC" || t === "SKC" || t === "NCD") v.bas = Infinity;
  }
  return v;
}
// Hela TAF:en -> { icao, utg, fran, till, amd, cor, grupper: [{typ, fran, till, prob, v}] }
function tafTolka(raw) {
  const s = raw.replace(/=+\s*$/, "").replace(/\s+/g, " ").trim(), tok = s.split(" ");
  let i = 0; const ut = { raw: s, amd: false, cor: false, grupper: [] };
  if (tok[i] === "TAF") i++;
  while (tok[i] === "AMD" || tok[i] === "COR") { if (tok[i] === "AMD") ut.amd = true; else ut.cor = true; i++; }
  ut.icao = tok[i++];
  let m = (tok[i] || "").match(/^(\d{2})(\d{2})(\d{2})Z$/), ref = Date.now();
  if (m) { const n = new Date(); ref = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - (+m[1] > n.getUTCDate() + 15 ? 1 : 0), +m[1], +m[2], +m[3]); ut.utg = ref; i++; }
  m = (tok[i] || "").match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/);
  if (!m) return null;
  if (tok.includes("CNL") || tok.includes("NIL")) return null;   // 1/12: inställd (AMD ... CNL) eller NIL = ingen TAF (förut helt grön)
  ut.fran = tafTid(m[1], m[2], 0, ref); ut.till = tafTid(m[3], m[4], 0, ref); i++;
  // dela i grupper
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
    } else akt.tok.push(t);
  }
  for (const x of g) { x.v = tafVader(x.tok); delete x.tok; }
  ut.grupper = g.filter(x => isFinite(x.fran) && isFinite(x.till));
  return ut;
}
// Samsta tillstandet per timme [t, t+1h): { sikt, bas, vind: [lista med mojliga vindar] }.
// Grundforloppet (BAS -> BECMG/FM) foljs; under en BECMG-period galler det samsta av fore och efter
// (vindriktningen kan svanga genom hela intervallet). TEMPO/PROB laggs ovanpa som "kan intraffa".
function tafTimmar(T) {
  const n = Math.max(0, Math.round((T.till - T.fran) / 3600e3)), ut = [];
  // grundtillstand som funktion av tid: lista av [fran, v] i ordning (BAS, FM, BECMG-slut)
  const steg = [{ fran: T.fran, v: { ...T.grupper[0].v } }], becmg = [];
  for (const g of T.grupper.slice(1)) {
    if (g.typ === "FM") steg.push({ fran: g.fran, v: { sikt: 9999, bas: Infinity, ...g.v }, ny: true });
    else if (g.typ === "BECMG") { becmg.push(g); steg.push({ fran: g.till, v: g.v }); }
  }
  steg.sort((a, b) => a.fran - b.fran);
  const grundVid = t => { let v = {}; for (const s of steg) { if (s.fran > t) break; v = s.ny ? { ...s.v } : { ...v, ...s.v }; } return v; };
  for (let h = 0; h < n; h++) {
    const t0 = T.fran + h * 3600e3, t1 = t0 + 3600e3, kand = [grundVid(t0), grundVid(t1 - 1)];
    // 1/12: läget FÖRE en BECMG = vid periodens start (grundVid(b.fran)), så att en tidigare BECMG som slutar just då är
    // med (förut b.fran - 1 ms -> ESDF BECMG 0112/0113 + BECMG 0113/0115 gav grundlägets 0500 FG kvar till 15Z)
    for (const b of becmg) if (b.fran < t1 && b.till > t0) { kand.push({ ...grundVid(b.fran), ...b.v }); kand.push(grundVid(b.fran)); kand.push({ ...kand[0], ...b.v, svang: true }); }
    for (const g of T.grupper) if ((g.typ === "TEMPO" || g.typ === "PROB") && g.fran < t1 && g.till > t0) kand.push({ ...grundVid(t0), ...g.v });
    let sikt = Infinity, bas = Infinity; const vind = [];
    for (const k of kand) { if (isFinite(k.sikt)) sikt = Math.min(sikt, k.sikt); if (k.bas !== undefined) bas = Math.min(bas, k.bas); if (k.vind) vind.push({ ...k.vind, svang: !!k.svang }); }
    // svang: under BECMG kan riktningen ga mellan fore och efter -> markera intervallet
    ut.push({ t: t0, sikt, bas, vind });
  }
  return ut;
}
// Kategori 0 gron, 1 gul, 2 rod
function tafKat(sikt, bas, icao) {
  const G = tafGr(icao); if (sikt < G.rodSikt || bas < G.rodBas) return 2; if (sikt < G.gulSikt || bas < G.gulBas) return 1; return 0;
}
// Sidvind (kt) for en vind mot basta banan. VRB = hela styrkan. BECMG-svang: alla riktningar mellan fore och efter.
function tafSidvind(vindar, banor, icao) {
  if (!vindar.length || !banor.length) return NaN;
  let samst = 0; const dirs = vindar.filter(v => !v.vrb && isFinite(v.dd)).map(v => v.dd);
  for (const v of vindar) {
    const f = isFinite(v.gg) ? v.gg : v.ff; if (!isFinite(f)) continue;
    let rikt = [];
    if (v.vrb) { samst = Math.max(samst, f); continue; }
    if (v.svang && dirs.length > 1) { const a = Math.min(...dirs), b = Math.max(...dirs); for (let d = a; d <= b; d += 10) rikt.push(d); } else rikt = [v.dd];
    for (const d of rikt) samst = Math.max(samst, Math.min(...banor.map(bn => f * Math.abs(Math.sin((d - bn) * Math.PI / 180)))));
  }
  return samst;
}
function metarKat(o, icao) {
  if (!o) return -1;
  if (Date.now() - o.t > TAF_METAR_GAMMAL_MIN * 60e3) return 3;   // for gammal -> svart
  const l = o.lager.filter(x => x.kat >= 3).map(x => x.ft); if (o.vv !== null) l.push(o.vv);
  const bas = l.length ? Math.min(...l) : Infinity, sikt = isFinite(o.sikt) ? o.sikt : 9999;
  return tafKat(sikt, bas, icao);
}

// ---------- Hamtning ----------
// NYTT 21/11: POLSKA FLYGPLATSER (EP..) fran IMGW:s flyg-API (hittat i awiacja.imgw.pl, CORS *, odokumenterat).
// En fraga ger senaste TAF resp. METAR for ca 32 polska flygplatser, aven militara (EPMM, EPMI, EPKS ...).
// Direkt forst, sedan via mellanservern (/imgw, delad cache 4 min). Saknas en flygplats dar -> aviationweather som forut.
const IMGW_API = "https://aviation-api.imgw.pl/data/last?format=json&count=1&params=", IMGW = { taf: null, metar: null, tid: 0, plats: {} };
async function imgwHamta() {
  if (Date.now() - IMGW.tid < 4 * 60e3 && IMGW.taf) return;
  const en = async typ => {
    for (const url of [IMGW_API + typ, TAF_MS + "imgw?params=" + typ]) {
      try { const ctl = new AbortController(), tid = setTimeout(() => ctl.abort(), 15000);
        const r = await fetch(url, { signal: ctl.signal }); clearTimeout(tid); if (r.ok) return await r.json(); } catch (e) {}
    }
    return null;
  };
  const [taf, metar] = await Promise.all([en("taf"), en("metar")]);
  // plocka ut meddelandena: varje flygplats -> alla objekt med "message" som borjar med TAF/METAR/SPECI, senaste forst
  const plocka = (j, typ) => { const ut = {}; if (!j || typeof j !== "object") return null;
    for (const icao in j) { const L = [];
      const ga = o => { if (!o || typeof o !== "object") return; if (Array.isArray(o)) { o.forEach(ga); return; }
        if (typeof o.message === "string" && (typ === "taf" ? /^TAF/.test(o.message.trim()) : /^(METAR|SPECI)/.test(o.message.trim())))
          L.push({ raw: o.message.replace(/\s+/g, " ").replace(/\s*=\s*$/, "").trim(), t: o.timestamp ? o.timestamp * 1000 : Date.parse(o.date || "") || 0, ogiltig: !!o.isCanceled });
        for (const k in o) if (k !== "airport") ga(o[k]); };
      ga(j[icao]); const a = j[icao] && j[icao].airport;
      if (a && isFinite(a.latitude)) IMGW.plats[icao] = [(a.name || icao) + (a.isMILITARY ? " (mil)" : ""), a.latitude, a.longitude];
      L.sort((x, y) => y.t - x.t); if (L.length) ut[icao] = L.find(x => !x.ogiltig) || L[0]; }
    return ut; };
  if (taf) IMGW.taf = plocka(taf, "taf"); if (metar) IMGW.metar = plocka(metar, "metar");
  if (taf || metar) IMGW.tid = Date.now();
}
async function tafHamtaJson(typ, ids, extra) {
  for (const bas of [TAF_AWC, TAF_MS]) {
    try {
      const ctl = new AbortController(), tid = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(bas + typ + "?ids=" + ids.join(",") + "&format=json" + (extra || ""), { signal: ctl.signal }); clearTimeout(tid);
      if (r.ok) return await r.json();
    } catch (e) {}
  }
  return null;
}
async function tafUppdatera(tyst) {
  if (TAFS.pagar) { TAFS.igen = true; return; } TAFS.pagar = true;   // 7/12: en flygplats som läggs till under en hämtning hämtas direkt efteråt
  const st = $("tafStatus"); if (st && !tyst) st.textContent = "Hämtar TAF och METAR …";
  try {
    if (TAFS.lista.some(ic => ic.startsWith("EP"))) await imgwHamta();   // 21/11: polska fran IMGW
    for (let i = 0; i < TAFS.lista.length; i += 20) {
      const ids = TAFS.lista.slice(i, i + 20);
      const [tafs, mets] = await Promise.all([tafHamtaJson("taf", ids), tafHamtaJson("metar", ids, "&hours=2")]);
      for (const icao of ids) {
        let t = (tafs || []).filter(d => d.icaoId === icao && d.rawTAF).sort((a, b) => (b.issueTime || "").localeCompare(a.issueTime || ""))[0];
        const it = IMGW.taf && IMGW.taf[icao];   // IMGW har foretrade for polska (fler flygplatser, aven militara)
        if (it && (!t || it.t >= Date.parse(t.issueTime || "") - 60e3)) t = { rawTAF: it.raw, kalla: "IMGW" };
        // 21/11: en TAF vars giltighet har gatt ut (t.ex. flygplatsen stangd over helgen) raknas som ingen TAF -
        // da visas bara METAR, ingen linjal
        const T = t ? tafTolka(t.rawTAF) : null;
        if (T && T.till + TAF_UTE_MIN * 60e3 > Date.now()) { T.timmar = tafTimmar(T); TAFS.data[icao] = T; }
        else if (tafs) { TAFS.data[icao] = null; TAFS.gammal = TAFS.gammal || {}; TAFS.gammal[icao] = T ? T.raw : (t && /\b(CNL|NIL)\b/.test(t.rawTAF) ? t.rawTAF : ""); }   // 1/12: inställd TAF visas som text
        let m = (mets || []).filter(d => d.icaoId === icao && d.rawOb).sort((a, b) => (b.obsTime || 0) - (a.obsTime || 0))[0];
        const im = IMGW.metar && IMGW.metar[icao];
        if (im && (!m || im.t >= m.obsTime * 1000)) m = { rawOb: im.raw, obsTime: Math.round(im.t / 1000) };
        if (m) TAFS.metar[icao] = { t: m.obsTime * 1000, raw: m.rawOb, ...tolkaMetar(m.rawOb) }; else if (mets) TAFS.metar[icao] = null;
      }
    }
    TAFS.hamtad = Date.now();
    await tafForraHamta();
    if (st) st.textContent = "Uppdaterat " + p2(new Date().getUTCHours()) + ":" + p2(new Date().getUTCMinutes()) + "Z – nästa om " + TAF_INTERVALL_MIN + " min.";
    tafKollaLarm();
  } catch (e) { if (st) st.textContent = "Kunde inte hämta: " + e.message; }
  finally { TAFS.pagar = false; if (TAFS.igen) { TAFS.igen = false; setTimeout(() => tafUppdatera(true), 0); }; }
  tafRita();
}

// ---------- 23/11: FOREGAENDE TAF vid AMD ----------
// aviationweather ger TAF:en som var utgiven vid en viss tid (time=issue&date=). Vi fragar en minut fore AMD:ns
// utgivningstid -> den TAF som AMD:n ersatte. En fraga per flygplats och AMD (sparas i TAFS.forra).
TAFS.forra = {};
const tafDatum = ms => { const d = new Date(ms); return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + "_" + p2(d.getUTCHours()) + p2(d.getUTCMinutes()); };
async function tafForraHamta() {
  for (const icao of TAFS.lista) {
    const T = TAFS.data[icao]; if (!T || !T.amd || !T.utg || icao.startsWith("EP")) continue;
    const f = TAFS.forra[icao]; if (f && f.utg === T.utg) continue;
    TAFS.forra[icao] = { utg: T.utg, raw: null };
    const js = await tafHamtaJson("taf", [icao], "&time=issue&date=" + tafDatum(T.utg - 60e3));
    const gl = (js || []).filter(d => d.icaoId === icao && d.rawTAF && Date.parse(d.issueTime || "") < T.utg).sort((a, b) => (b.issueTime || "").localeCompare(a.issueTime || ""))[0];
    TAFS.forra[icao] = { utg: T.utg, raw: gl ? gl.rawTAF : "" };
  }
}
// Hovringstext (HTML) for en flygplats: TAF med AMD i rott / COR i gult, foregaende TAF nedtonad och markerad, METAR.
// Ra text fran aviationweather escapas alltid.
const tafEsc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// 7/12 (Jakob): i hovringen färgas sikt/molnbas som ger gul eller röd (flygplatsens gränser) och gruppens tid (t.ex.
// 0709/0711) i gruppens sämsta färg. Huvudgruppens giltighetstid färgas inte (den gäller hela TAF:en).
const TAF_HOV = ["", "background:#fde68a;color:#713f12", "background:#fecaca;color:#7f1d1d;font-weight:700"];
function tafFargaKat(txt, icao) {
  const del = String(txt).split(/(\s+)/), kat = new Array(del.length).fill(0), grupp = []; let g = null, forsta = true;
  for (let i = 0; i < del.length; i++) { const t = del[i]; if (!t.trim()) continue;
    if (/^(BECMG|TEMPO|PROB\d{2}|FM\d{6})$/.test(t)) { if (!(g && /^PROB/.test(del[g.start]) && t === "TEMPO")) { g = { start: i, tid: /^FM/.test(t) ? i : -1, max: 0 }; grupp.push(g); } forsta = false; continue; }
    if (g && g.tid < 0 && /^\d{4}\/\d{4}$/.test(t)) { g.tid = i; continue; }
    let k = 0;
    if (/^\d{4}$/.test(t) && (g || !forsta || i > 4)) k = tafKat(+t, Infinity, icao);
    else { const m = t.match(/^(BKN|OVC)(\d{3})/), v = t.match(/^VV(\d{3})/); if (m) k = tafKat(99999, +m[2] * 100, icao); else if (v) k = tafKat(99999, +v[1] * 100, icao); }
    if (k) { kat[i] = k; if (g) g.max = Math.max(g.max, k); }
  }
  for (const gg of grupp) if (gg.tid >= 0 && gg.max) kat[gg.tid] = gg.max;
  return del.map((t, i) => { let e = tafEsc(t).replace(/\bAMD\b/g, '<b style="color:#dc2626">AMD</b>').replace(/\bCOR\b/g, '<b style="color:#a16207">COR</b>');
    return kat[i] ? '<span style="' + TAF_HOV[kat[i]] + ';border-radius:2px;padding:0 1px">' + e + "</span>" : e; }).join("");
}
const tafFarga = s => tafEsc(s).replace(/\bAMD\b/g, '<b style="color:#dc2626">AMD</b>').replace(/\bCOR\b/g, '<b style="color:#a16207">COR</b>');
function tafHovring(icao) {
  const [namn] = tafPlats(icao), T0 = tafNu(icao), T = T0 && !T0.ute ? T0 : null, Mo = TAFS.metar[icao], f = TAFS.forra[icao];
  let h = '<div style="min-width:320px;max-width:520px"><b>' + tafEsc(icao) + "</b> " + tafEsc(namn || "") + "\n";
  if (T) h += '<span style="font-family:monospace;font-size:12px">' + tafFargaKat(tafRader(T.raw), icao) + "</span>";
  else h += "ingen giltig TAF just nu" + (TAFS.gammal && TAFS.gammal[icao] ? (/\bCNL\b/.test(TAFS.gammal && TAFS.gammal[icao] || "") ? " (TAF:en är inställd, CNL:\n" : " (senaste har gått ut:\n") + '<span style="font-family:monospace;font-size:12px">' + tafFarga(tafRader(TAFS.gammal[icao])) + "</span>)" : "");
  if (T && T.amd && f && f.utg === T.utg) {
    h += '\n\n<span style="color:#6b7280"><b>Äldre TAF – ersatt av AMD ' + p2(new Date(T.utg).getUTCHours()) + p2(new Date(T.utg).getUTCMinutes()) + "Z, gäller inte längre:</b>\n";
    h += f.raw === null ? "hämtar …" : f.raw ? '<span style="font-family:monospace;font-size:12px;text-decoration:line-through;text-decoration-color:#9ca3af">' + tafFarga(tafRader(f.raw)) + "</span>" : "hittades inte";
    h += "</span>";
  }
  if (Mo) h += '\n\n<span style="font-family:monospace;font-size:12px">' + tafEsc(Mo.raw) + "</span>";
  return h + "</div>";
}
// 1/12: till urklipp - clipboard-API, annars gammal metod (markerad textruta), sa det fungerar aven utan https-behorighet
async function tafKopiera(txt) {
  txt = String(txt).replace(/\s+/g, " ").trim().replace(/=*$/, "="); if (!/^TAF\b/.test(txt)) txt = "TAF " + txt;
  try { await navigator.clipboard.writeText(txt); return true; } catch (e) {}
  try { const t = document.createElement("textarea"); t.value = txt; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok; } catch (e) { return false; }
}
function tafHovringPa(elm, icao) {
  // TAF-raderna ar langa: rutan far vara bredare an vanliga tips (max-width aterstalls nar musen lamnar)
  elm.addEventListener("mousemove", e => { $("kTips").style.maxWidth = "560px"; visaKTips(tafHovring(icao), e.clientX + 14, e.clientY + 14, true); });
  elm.addEventListener("mouseleave", () => { $("kTips").hidden = true; $("kTips").style.maxWidth = ""; });
}

// ---------- Larm ----------
let tafAudio = null;
function tafPip() {
  try { tafAudio = tafAudio || new (window.AudioContext || window.webkitAudioContext)();
    for (const [f, t] of [[880, 0], [660, 0.22], [880, 0.44]]) { const o = tafAudio.createOscillator(), g = tafAudio.createGain(); o.frequency.value = f; o.connect(g); g.connect(tafAudio.destination);
      g.gain.setValueAtTime(0.0001, tafAudio.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, tafAudio.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, tafAudio.currentTime + t + 0.18);
      o.start(tafAudio.currentTime + t); o.stop(tafAudio.currentTime + t + 0.2); } } catch (e) {}
}
function tafKollaLarm() {
  const nya = [];
  for (const icao of TAFS.lista) {
    const T0 = tafNu(icao), T = T0 && !T0.ute ? T0 : null, M_ = TAFS.metar[icao]; TAFS.larm[icao] = "";
    if (T && T.amd && T.utg && (!TAFS.sett[icao] || TAFS.sett[icao] < T.utg)) { TAFS.larm[icao] = "Ny AMD"; const u = new Date(T.utg); nya.push(icao + ": ny TAF AMD " + p2(u.getUTCHours()) + p2(u.getUTCMinutes()) + "Z"); }
    if (T && M_ && T.timmar) {
      const h = T.timmar.find(x => M_.t >= x.t && M_.t < x.t + 3600e3) || T.timmar.find(x => Date.now() >= x.t && Date.now() < x.t + 3600e3);
      if (h) { const km = metarKat(M_, icao), kt = tafKat(h.sikt, h.bas, icao); if (km <= 2 && km > kt) { TAFS.larm[icao] = "METAR sämre än TAF"; if (TAFS.sett[icao + ":m"] !== M_.t) nya.push(icao + ": METAR sämre än TAF"); } }
    }
  }
  if (nya.length) {
    const forsta = !Object.keys(TAFS.sett).length;   /* allra första besöket: inget "sett" än - ingen ruta för gamla AMD */
    for (const icao of TAFS.lista) { const T = TAFS.data[icao], M_ = TAFS.metar[icao]; if (T && T.amd && T.utg) TAFS.sett[icao] = Math.max(TAFS.sett[icao] || 0, T.utg); if (M_ && TAFS.larm[icao] === "METAR sämre än TAF") TAFS.sett[icao + ":m"] = M_.t; }
    lagra("mt:tafSett", JSON.stringify(TAFS.sett));
    if (TAFS.ljud) tafPip();
    if (TAFS.ruta && !forsta) tafVisaRuta(nya);
    if (TAFS.avis && "Notification" in window && Notification.permission === "granted") { try { new Notification("TAF-bevakning", { body: nya.join("\n"), tag: "taf" }); } catch (e) {} }
  }
}

// 7/12 (Jakob): larmruta mitt i bild, fast oavsett flik och skrollning. Mörklägger inget - resten av sidan går
// att använda. Nya larm innan man kvitterat läggs till i samma ruta. Visa = byt till TAF-fliken.
function tafVisaRuta(rader) {
  let r = $("tafLarmRuta");
  if (!r) { r = document.createElement("div"); r.id = "tafLarmRuta"; r.setAttribute("role", "alertdialog");
    r.innerHTML = '<div class="tr-rub">⚠ TAF-bevakning</div><div class="tr-lista"></div><div class="tr-knappar"><button type="button" class="tr-visa">Visa</button> <button type="button" class="sek tr-ok">OK</button></div>';
    document.body.appendChild(r);
    r.querySelector(".tr-ok").addEventListener("click", () => { r.hidden = true; r.querySelector(".tr-lista").textContent = ""; });
    r.querySelector(".tr-visa").addEventListener("click", () => { r.hidden = true; r.querySelector(".tr-lista").textContent = ""; if (lage !== "taf" && typeof bytLage === "function") bytLage("taf"); }); }
  const li = r.querySelector(".tr-lista"), finns = new Set([...li.children].map(d => d.textContent));
  for (const t of rader) if (!finns.has(t)) { const d = document.createElement("div"); d.textContent = t; li.appendChild(d); }
  r.hidden = false;
}

// ---------- Ritning: tabell ----------
const tafAxel = () => { const nu = Date.now(), t0 = Math.floor(nu / 3600e3) * 3600e3 - TAF_BAK_H * 3600e3; return { t0, n: TAF_BAK_H + TAF_FRAM_H, nu }; };
const tafBanor = icao => { const p = PUNKTER.find(x => x[1] === icao) || FLYG.find(x => x[0] === icao); return p ? banorFor(icao, p[2] !== undefined ? p[2] : p[2], p[3]).map(b => b.sann) : []; };
function tafPlats(icao) { const p = PUNKTER.find(x => x[1] === icao); if (p) return [p[0], p[2], p[3]]; const f = FLYG.find(x => x[0] === icao) || FLYG_EU.find(x => x[0] === icao);
  return f ? [f[1] || icao, f[2], f[3]] : IMGW.plats[icao] ? IMGW.plats[icao] : [icao, NaN, NaN]; }
// NYTT 21/11: HELA EUROPA i TAF-fliken. Laddas forsta gangen fliken oppnas: flygplatser_europa.json (ca 1000 st med
// ICAO-kod, OurAirports), banor_europa.json (sidvind) och karta_europa.json (grovt kartunderlag utanfor MEPS-rutan).
// Listorna uppdateras var 6:e manad av GitHub (flygplatser.yml).
let FLYG_EU = [], euLaddad = null;
function tafLaddaEuropa() {
  if (euLaddad) return euLaddad;
  euLaddad = Promise.all([
    fetch("flygplatser_europa.json").then(r => r.json()).then(f => { FLYG_EU = f; }).catch(() => {}),
    fetch("banor_europa.json").then(r => r.json()).then(b => { for (const k in b) if (!BANOR[k]) BANOR[k] = b[k]; }).catch(() => {}),
    fetch("karta_europa.json").then(r => r.json()).then(k => {
      const g = $("kGeoEU"); g.textContent = "";
      for (const [n, w, d] of [["land", 0.7], ["sjo", 0.5], ["grans", 1, "5 2"], ["grad", 0.6, "4 4"]]) {
        const a = { d: k[n], class: n, "vector-effect": "non-scaling-stroke", "stroke-width": w }; if (d) a["stroke-dasharray"] = d; g.appendChild(el("path", a)); }
      if (typeof kustOverst === "function") kustOverst($("kKustEU"), k);   // 21/11 kvall: kust/granser overst
      KARTA_EU = { x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 };
      { const v = $("klipEUv"); if (v) v.setAttribute("d", "M" + (k.x0 + 1) + " " + (k.y0 + 1) + "H" + (k.x1 - 1) + "V" + (k.y1 - 1) + "H" + (k.x0 + 1) + "Z M0 0H949V1069H0Z"); }   /* Europakusten bara utanfor MEPS-rutan och utan ytterram */ if (lage === "taf") satVb(vb.x, vb.y, vb.w);
    }).catch(() => {})]).then(() => { if (lage === "taf") { tafRita(); ritaMarkorer(); } });
  return euLaddad;
}
// NYTT 25/11 kvall: Afrika och Mellanostern (karta_afrika.json, Natural Earth 50m) - bara satellitfliken
let afLaddad = null;
function laddaAfrika() {
  if (afLaddad) return afLaddad;
  afLaddad = fetch("karta_afrika.json").then(r => r.json()).then(k => {
    const g = $("kGeoAF"), h = $("kHavAF"); g.textContent = "";
    h.setAttribute("x", k.x0); h.setAttribute("y", k.y0); h.setAttribute("width", k.x1 - k.x0); h.setAttribute("height", k.y1 - k.y0);
    for (const [n, w, d] of [["land", 0.7], ["sjo", 0.5], ["grad", 0.6, "4 4"]]) { const a = { d: k[n], class: n, "vector-effect": "non-scaling-stroke", "stroke-width": w }; if (d) a["stroke-dasharray"] = d; g.appendChild(el("path", a)); }
    const ku = $("kKustAF"); ku.textContent = "";
    ku.appendChild(el("path", { d: k.kust, class: "akust", "vector-effect": "non-scaling-stroke", "stroke-width": 0.9 }));
    ku.appendChild(el("path", { d: k.grans, class: "agrans", "vector-effect": "non-scaling-stroke", "stroke-width": 0.8, "stroke-dasharray": "5 2" }));
    KARTA_AF = { x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 };
  }).catch(() => { afLaddad = null; });
  return afLaddad;
}
// "Hela" i TAF-fliken: zooma till alla bevakade flygplatser
function tafHela() {
  const P_ = TAFS.lista.map(tafPlats).filter(p => isFinite(p[1])).map(p => tillKarta(p[1], p[2])); if (!P_.length) return false;
  const x0 = Math.min(...P_.map(q => q.x)), x1 = Math.max(...P_.map(q => q.x)), y0 = Math.min(...P_.map(q => q.y)), y1 = Math.max(...P_.map(q => q.y));
  const a = kartAspekt(), w = Math.max(x1 - x0 + 160, (y1 - y0 + 120) / a, 120);
  satVb((x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - w * a / 2, w); return true;
}
function tafRita() { tafRitaTabell(); tafRitaKarta(); tafGrKarta(); }
// 7/12: gränserna uppe till höger i kartan - standard och flygplatser med egna (◆)
function tafGrKarta() {
  const e = $("tafGrKarta"); if (!e) return; e.hidden = lage !== "taf"; if (e.hidden) return;
  // 9/12 (Jakob): molnbas först, sedan sikt, "<500/3" - gula värden först, sedan röda; färgen säger gul/röd
  const km = m => String(Math.round(m / 100) / 10).replace(".", ",");
  const G = TAFS.gr, rad = g => '&lt; <span class="g">' + g.gulBas + "/" + km(g.gulSikt) + '</span> <span class="r">' + g.rodBas + "/" + km(g.rodSikt) + "</span> [ft/km]" +
    (TAFS.vind ? ' · sidvind <span class="g">' + g.gulSv + '</span>/<span class="r">' + g.rodSv + "</span> kt" : "");
  let h = "<b>Gränser</b> molnbas/sikt<br>" + rad(G);
  for (const ic of TAFS.lista.filter(tafHarEgen).sort()) h += "<br>◆ <b>" + ic + "</b>: " + rad(tafGr(ic));
  e.innerHTML = h;
}
// 21/11: ordning i tabellen (mt:tafOrdning)
const TAF_ORDNING = [["alfa", "Bokstavsordning (ICAO)"], ["tillagd", "Ordning de lades till"], ["ns", "Norr → söder"], ["sn", "Söder → norr"], ["vo", "Väst → öst"], ["ov", "Öst → väst"], ["samst", "Sämst först (tidigast röd, sedan gul)"]];
function tafSamstNyckel(icao) {
  const T = tafNu(icao); if (!T || T.ute || !T.timmar) return [3, 0];
  const nu = Math.floor(Date.now() / 3600e3) * 3600e3, fram = T.timmar.filter(x => x.t >= nu), kat = fram.map(x => tafKat(x.sikt, x.bas, icao));
  const r = kat.indexOf(2); if (r >= 0) return [0, fram[r].t]; const g = kat.indexOf(1); if (g >= 0) return [1, fram[g].t]; return [2, 0];
}
function tafSorterad() {
  const o = lasa("mt:tafOrdning") || "tillagd", l = TAFS.lista.slice(), pos = i => tafPlats(i);
  if (o === "alfa") l.sort();
  else if (o === "ns" || o === "sn") l.sort((a, b) => ((pos(b)[1] || 0) - (pos(a)[1] || 0)) * (o === "ns" ? 1 : -1));
  else if (o === "vo" || o === "ov") l.sort((a, b) => ((pos(a)[2] || 0) - (pos(b)[2] || 0)) * (o === "vo" ? 1 : -1));
  else if (o === "samst") l.sort((a, b) => { const x = tafSamstNyckel(a), y = tafSamstNyckel(b); return x[0] - y[0] || x[1] - y[1] || a.localeCompare(b); });
  return l;
}
function tafRitaTabell() {
  const box = $("tafTabell"); if (!box) return; box.textContent = "";
  const A = tafAxel(), tab = document.createElement("table"); tab.className = "taftab";
  const hr = document.createElement("tr"); hr.innerHTML = "<th>Flygplats</th><th>METAR</th>";
  for (let h = 0; h < A.n; h++) { const d = new Date(A.t0 + h * 3600e3), th = document.createElement("th"); th.className = "tim" + (d.getUTCHours() === 0 ? " dygn" : "") + (A.nu >= d.getTime() && A.nu < d.getTime() + 3600e3 ? " nu" : "");
    if (d.getUTCHours() % 3 === 0) { const sp = document.createElement("span"); sp.textContent = p2(d.getUTCHours()); th.appendChild(sp); }   /* 21/11 kvall: etiketten flyter, kolumnen blir inte bredare */ th.title = VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + "Z"; hr.appendChild(th); }
  const thead = document.createElement("thead"); thead.appendChild(hr); tab.appendChild(thead);
  const tb = document.createElement("tbody");
  for (const icao of tafSorterad()) {
    const T0 = tafNu(icao), T = T0 && !T0.ute ? T0 : null, Mo = TAFS.metar[icao], [namn] = tafPlats(icao), banor = tafBanor(icao);
    for (const rad of TAFS.vind && T ? ["sv", "vind"] : ["sv"]) {
      const tr = document.createElement("tr"); if (rad === "vind") tr.className = "vindrad"; if (TAFS.larm[icao] && rad === "sv") tr.classList.add("larm");
      const c1 = document.createElement("td"); c1.className = "namn";
      if (rad === "sv") {
        c1.innerHTML = "<b>" + icao + "</b>" + (tafHarEgen(icao) ? '<span class="egenmk" title="Egna gränser: ' + tafGrText(icao) + '">◆</span>' : "") + " <span class=\"dim\">" + namn + "</span>" + (T && T.amd ? ' <span class="amd">AMD</span>' : "") + (T && T.cor ? ' <span class="cor">COR</span>' : "") +
          (TAFS.larm[icao] ? ' <span class="larmtxt">⚠ ' + TAFS.larm[icao] + "</span>" : "");
        // 1/12 (Jakob): kopiera TAF:en (en rad, som den kom) - eller den senaste utgångna om ingen gäller
        const kt = T ? T.raw : TAFS.gammal && TAFS.gammal[icao];
        if (kt) { const k = document.createElement("button"); k.className = "tafx tafkop"; k.textContent = "⧉"; k.title = "Kopiera " + (T ? "TAF:en" : "den senaste (utgångna) TAF:en") + " för " + icao;
          k.addEventListener("click", async e => { e.stopPropagation(); const ok = await tafKopiera(kt); k.textContent = ok ? "✓" : "!"; k.title = ok ? "Kopierad" : "Kunde inte kopiera"; setTimeout(() => { k.textContent = "⧉"; }, 1500); });
          c1.appendChild(k); }
        // 7/12: egna gränser för just den här flygplatsen (⚙), markerade med ● när de avviker från standard
        { const g_ = document.createElement("button"); g_.className = "tafx tafgr" + (tafHarEgen(icao) ? " egen" : ""); g_.textContent = "⚙";
          g_.title = tafHarEgen(icao) ? "Egna gränser för " + icao + ": " + tafGrText(icao) + " – klicka för att ändra" : "Egna gränser för " + icao + " (annars standardgränserna)";
          g_.addEventListener("click", e => { e.stopPropagation(); tafGrRuta(icao, g_); }); c1.appendChild(g_); }
        const x = document.createElement("button"); x.className = "tafx"; x.textContent = "×"; x.title = "Ta bort " + icao; x.addEventListener("click", () => tafVaxla(icao)); c1.appendChild(x);
        tafHovringPa(c1.querySelector("b"), icao);   // 23/11: hovra pa koden = TAF (+ aldre vid AMD) och METAR
      } else c1.innerHTML = '<span class="dim">sidvind' + (banor.length ? "" : " (inga banor)") + "</span>";
      if (rad === "sv" && !T && TAFS.data[icao] === undefined) c1.insertAdjacentHTML("beforeend", ' <span class="dim">– söker TAF …</span>');   // 7/12: inte hämtad än
      else if (rad === "sv" && !T) c1.insertAdjacentHTML("beforeend", T0 && T0.ute ? ' <span class="ute">TAF gick ut ' + p2(new Date(T0.till).getUTCHours()) + p2(new Date(T0.till).getUTCMinutes()) + "Z</span>" : ' <span class="dim">– ingen giltig TAF</span>');
      tr.appendChild(c1);
      const c2 = document.createElement("td"); c2.className = "met";
      if (rad === "sv") { const k = metarKat(Mo, icao); c2.innerHTML = Mo ? '<span class="prick" style="background:' + [TAF_FARG.gron, TAF_FARG.gul, TAF_FARG.rod, "#111"][k] + '"></span>' + p2(new Date(Mo.t).getUTCHours()) + p2(new Date(Mo.t).getUTCMinutes()) + "Z" + (Mo.okand ? '<span title="Sikt eller molnbas inte mätt (////) - färgen bygger bara på det som mättes"> ?</span>' : "") : '<span class="dim">–</span>';
        if (Mo) c2.title = Mo.raw + (k === 3 ? "\n(äldre än " + TAF_METAR_GAMMAL_MIN + " min – svart)" : "\nFärg efter samma gränser som TAF:en"); }
      tr.appendChild(c2);
      let kForra = null, bytForra = false;   // 7/12: förra timmens kategori - tiden skrivs i rutan där färgen byter
      for (let h = 0; h < A.n; h++) {
        const t = A.t0 + h * 3600e3, td = document.createElement("td"); td.className = "cell";
        const x = T && T.timmar ? T.timmar.find(q => q.t === t) : null;
        if (x) {
          let k, txt;
          if (rad === "sv") { k = tafKat(x.sikt, x.bas, icao); txt = "sikt " + kmText(x.sikt) + ", molnbas " + (isFinite(x.bas) ? x.bas + " ft" : "ingen BKN/OVC"); }
          else { const sv = tafSidvind(x.vind, banor, icao); k = !isFinite(sv) ? -1 : sv >= tafGr(icao).rodSv ? 2 : sv >= tafGr(icao).gulSv ? 1 : 0; txt = isFinite(sv) ? "sidvind i byar högst " + Math.round(sv) + " kt (bästa banan)" : "ingen vind/bana"; }
          td.style.background = k < 0 ? TAF_FARG.ingen : [TAF_FARG.gron, TAF_FARG.gul, TAF_FARG.rod][k];
          // 7/12 (Jakob): egen hovringsruta (snabb, färgad) i stället för webbläsarens title
          td.dataset.icao = icao; td.dataset.t = t; td.dataset.k = k; td.dataset.txt = txt; td.dataset.rad = rad;
          // 7/12 (Jakob "Kör"): timmen skrivs i rutan där färgen byter (och i första rutan om TAF:en börjar inne i tabellen)
          bytForra = kForra !== null && k !== kForra;
          if (bytForra) {   /* 8/12 (Jakob): ingen starttid i raderna */ const sp = document.createElement("span"); sp.className = "byt" + (k === 1 ? " mork" : ""); sp.textContent = p2(new Date(t).getUTCHours()); td.appendChild(sp); }
          kForra = k;
        } else {   /* 8/12 (Jakob): sluttiden skrivs på linjen där TAF:en slutar (bara på siktraden) */
          if (kForra !== null && rad === "sv" && !bytForra) {   /* byte sista timmen: sluttiden syns ändå */ const sp = document.createElement("span"); sp.className = "byt"; sp.textContent = p2(new Date(t).getUTCHours()); td.appendChild(sp); }
          kForra = null; bytForra = false; }
        if (A.nu >= t && A.nu < t + 3600e3) { td.classList.add("nu"); td.style.setProperty("--nu", ((A.nu - t) / 3600e3).toFixed(3)); }   // 10/12 (Jakob): nu-strecket vandrar över timmen
        if (new Date(t).getUTCHours() === 0) td.classList.add("dygn");
        tr.appendChild(td);
      }
      if (rad === "sv" && !T) { tr.title = icao + ": ingen giltig TAF just nu" + (TAFS.gammal && TAFS.gammal[icao] ? (/\bCNL\b/.test(TAFS.gammal[icao]) ? " – TAF:en är inställd (CNL):\n" : " – senaste har gått ut:\n") + tafRader(TAFS.gammal[icao]) : ""); tr.classList.add("ingentaf"); }
      tb.appendChild(tr);
    }
  }
  tab.appendChild(tb); box.appendChild(tab);
  tafTabellTips(tab);
}
// 7/12 (Jakob "Kör"): hovring över en timruta i tabellen -> egen ruta efter 0,4 s: tid, färg, sikt/molnbas
// (eller sidvind) och TAF:en med gul/röd markering. Ersätter webbläsarens långsamma title-tips.
const TAF_KAT_NAMN = ["grön", "gul", "röd"];
function tafTabellTips(tab) {
  tab.dataset.egentips = "1"; let tim = null, akt = null;
  const dolj = () => { clearTimeout(tim); tim = null; akt = null; $("kTips").hidden = true; $("kTips").style.maxWidth = ""; };
  tab.addEventListener("mousemove", e => {
    const td = e.target.closest ? e.target.closest("td.cell[data-icao]") : null;
    if (!td) { dolj(); return; }
    const x = e.clientX + 14, y = e.clientY + 14;
    if (td === akt) { if (!$("kTips").hidden) visaKTips($("kTips").innerHTML, x, y, true); return; }
    dolj(); akt = td;
    tim = setTimeout(() => {
      if (akt !== td) return;
      const icao = td.dataset.icao, t = +td.dataset.t, k = +td.dataset.k, d = new Date(t), T = TAFS.data[icao];
      const farg = k < 0 ? "#6b7280" : ["#15803d", "#a16207", "#dc2626"][k];
      let h = '<div style="min-width:300px;max-width:520px"><b>' + tafEsc(icao) + " " + VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + "–" + p2((d.getUTCHours() + 1) % 24) + "Z</b>" +
        (k >= 0 ? ' <b style="color:' + farg + '">' + TAF_KAT_NAMN[k] + "</b>" : "") + "\n" + tafEsc(td.dataset.txt);
      if (T && T.raw) h += '\n\n<span style="font-family:monospace;font-size:12px">' + tafFargaKat(tafRader(T.raw), icao) + "</span>";
      $("kTips").style.maxWidth = "560px"; visaKTips(h + "</div>", x, y, true);
    }, 400);
  });
  tab.addEventListener("mouseleave", dolj);
}

// ---------- Ritning: karta (linjaler) ----------
function tafRitaKarta() {
  const g = $("kTaf"); if (!g) return; g.textContent = ""; if (lage !== "taf") return;
  const rekt = $("karta").getBoundingClientRect(); if (!rekt.width) return;
  // 10/12 (Jakob "Kör"): Storlek (skjutreglaget, TAFS.skala) gäller linjalerna, tiderna och METAR-cirklarna; px0 = oskalat
  const sk = Math.min(2, Math.max(0.6, +TAFS.skala || 1)), ppu = rekt.width / vb.w, px0 = v => v / ppu, px = v => v * sk / ppu, A = tafAxel(), L = 110, H = 9, tim = L / A.n;
  // 21/11: sokt flygplats - rod ring och kod i 15 s
  if (TAFS.markerad && Date.now() - TAFS.markerad.t < 15000) { const [, la, lo] = tafPlats(TAFS.markerad.icao); if (isFinite(la)) { const k = tillKarta(la, lo);
    g.appendChild(el("circle", { cx: k.x, cy: k.y, r: px0(14), fill: "none", stroke: "#dc2626", "stroke-width": px0(3) }));
    g.appendChild(el("text", { x: k.x, y: k.y + px0(28), "font-size": px0(12), "font-weight": 700, "text-anchor": "middle", fill: "#dc2626", stroke: "#fff", "stroke-width": px0(3), "paint-order": "stroke" }, TAFS.markerad.icao)); } }
  // 21/11: "Visa ICAO" - koden bredvid varje flygplats i bilden (inte de bevakade, de har egen etikett)
  if (TAFS.icao) {
    const gi = el("g", { "pointer-events": "none" }); g.appendChild(gi);
    const alla = PUNKTER.map(p => [p[1], p[2], p[3]]).concat(FLYG.map(f => [f[0], f[2], f[3]]), FLYG_EU.filter(f => f[4] > 0 || vb.w < SMA_FALT_BREDD).map(f => [f[0], f[2], f[3]]));
    const sett = new Set();
    for (const [ic, la, lo] of alla) {
      if (sett.has(ic)) continue; sett.add(ic);
      if (TAFS.lista.includes(ic) || !isFinite(la)) continue; const k = tillKarta(la, lo);
      if (k.x < vb.x || k.x > vb.x + vb.w || k.y < vb.y || k.y > vb.y + vb.h) continue;
      gi.appendChild(el("text", { x: k.x + px0(5), y: k.y - px0(4), "font-size": px0(8.5), fill: "#374151", stroke: "#fff", "stroke-width": px0(2), "paint-order": "stroke" }, ic));
    }
  }
  // NYTT 21/11: linjalerna glider isar. Varje flygplats ritas i tabellens ordning; krockar dess linjal (eller etikett/tider)
  // med en redan placerad - eller med en annan flygplats prick - flyttas den upp/ned till narmaste lediga plats och
  // en tunn gra linje visar vilken prick den hor till. Hogst 3 steg bort (annars star den kvar - zooma in). Gors om vid varje omritning.
  // 22/11: knappen "Bara med TAF" doljer flygplatser utan giltig TAF (utgangen/stangd) pa kartan
  const ordning = (typeof tafSorterad === "function" ? tafSorterad() : TAFS.lista).filter(ic => !tafBaraMed() || (tafNu(ic) && !tafNu(ic).ute));
  const gLinjer = el("g", { "pointer-events": "none" }), gd = el("g", {}); g.appendChild(gLinjer);
  const lagda = [];
  for (const ic of ordning) { const [, la, lo] = tafPlats(ic); if (!isFinite(la)) continue; const q = tillKarta(la, lo);
    lagda.push({ x: q.x - px(4), y: q.y - px(4), w: px(8), h: px(8), prick: true, ic }); }   // skalas med Storlek
  // 21/11 kvall: mindre forsiktig - en krock raknas bara om lapparna verkligen tacker varandra
  // (minst 40 % av den lagsta hojden och minst 6 px pa bredden); prickar raknas bara om de ligger inne i rutan
  const krock = (a, b) => { const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox <= 0 || oy <= 0) return false; if (b.prick) return ox >= b.w * 0.6 && oy >= b.h * 0.6;
    return ox >= px(6) && oy >= Math.min(a.h, b.h) * 0.4; };
  // 7/12 (Jakob: "två/tre kan flytta lite i stället för att en flyttar mycket"): alla linjaler ritas först på sin
  // plats, sedan skjuts de isär tillsammans. Två linjaler som krockar flyttas lika mycket var åt var sitt håll
  // (upprepas tills inga krockar finns kvar), och en linjal som täcker en annan flygplats prick skjuts av pricken.
  // Utzoomat över Europa flyttas inget.
  const nya = [];
  const placera = (gp, k, x0, y0, ic, prick) => {
    let bb; try { bb = gp.getBBox(); } catch (e) { return; } if (!bb || !bb.width) return;
    const m = px(0.5); nya.push({ gp, k, x0, y0, ic, prick, x: bb.x - m, y: bb.y - m, w: bb.width + 2 * m, h: bb.height + 2 * m, dy: 0 });
  };
  const knuffa = () => {
    if (!(vb.w <= KX * 1.1) || !nya.length) return;
    const tol = px(1), prickar = lagda.filter(o => o.prick);
    for (let it = 0; it < 200; it++) {
      const medPrick = it < 60;   /* prickar knuffar bara i början; sist får linjalerna bara skjuta på varandra */
      let mest = 0;
      for (let i = 0; i < nya.length; i++) for (let j = i + 1; j < nya.length; j++) {
        const a = nya[i], b = nya[j], ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); if (ox < px(6)) continue;
        const ya = a.y + a.dy, yb = b.y + b.dy, ov = Math.min(ya + a.h, yb + b.h) - Math.max(ya, yb) - tol; if (ov <= 0) continue;
        const aOver = ya + a.h / 2 < yb + b.h / 2 || (ya + a.h / 2 === yb + b.h / 2 && i < j);
        a.dy += aOver ? -ov / 2 : ov / 2; b.dy += aOver ? ov / 2 : -ov / 2; mest = Math.max(mest, ov);
      }
      if (medPrick) for (const a of nya) for (const d of prickar) { if (d.ic === a.ic) continue;
        const bx = { x: a.x, y: a.y + a.dy, w: a.w, h: a.h }; if (!krock(bx, d)) continue;
        const upp = bx.y + bx.h - d.y, ner = d.y + d.h - bx.y, steg = Math.min(upp, ner) * 0.5;   /* prickar knuffar mjukare */
        a.dy += upp < ner ? -steg : steg; mest = Math.max(mest, steg); }
      if (mest < px(0.3) && !medPrick) break;
    }
  };
  // 10/12 (Jakob "Kör"): METAR-cirkeln följer en flyttad linjal och sitter framför den; flygplatsen får en liten
  // svart prick och ett streckat streck upp/ned till cirkeln
  const ritaFlytt = () => { for (const a of nya) { const dy = a.dy; if (Math.abs(dy) < px(0.5)) continue;
    a.gp.setAttribute("transform", "translate(0," + dy + ")");
    if (a.prick) { a.prick.setAttribute("cy", a.k.y + dy);
      gLinjer.appendChild(el("line", { x1: a.k.x, y1: a.k.y, x2: a.k.x, y2: a.k.y + dy - Math.sign(dy) * px(5.5), stroke: "#6b7280", "stroke-width": px(0.9), "stroke-dasharray": px(2) + " " + px(1.5) }));
      gLinjer.appendChild(el("circle", { cx: a.k.x, cy: a.k.y, r: px(2), fill: "#111" })); }
    else gLinjer.appendChild(el("line", { x1: a.k.x + px(4), y1: a.k.y, x2: a.x0 - px(1), y2: a.y0 + dy + px(H / 2), stroke: "#6b7280", "stroke-width": px(0.9), "stroke-dasharray": px(2) + " " + px(1.5) })); } };
  for (const icao of ordning) {
    const [namn, lat, lon] = tafPlats(icao); if (!isFinite(lat)) continue;
    const T0 = tafNu(icao), T = T0 && !T0.ute ? T0 : null, k = tillKarta(lat, lon), Mo = TAFS.metar[icao], x0 = k.x + px(10), y0 = k.y - px(H / 2);
    const gp = el("g", {}); g.appendChild(gp); let prick = null;
    do {   // do/while(false): "continue" nedan hoppar hit ut, sedan placeras gruppen
    // 23/11: egen hovringsruta (AMD rott, COR gult, foregaende TAF vid AMD) i stallet for <title>
    tafHovringPa(gp, icao);
    // METAR-prick pa flygplatsen: samma granser som TAF:en, svart om aldre an 40 min, vit om ingen METAR
    const km = metarKat(Mo, icao);   // pricken ligger i en egen grupp overst (flyttas aldrig)
    prick = el("circle", { cx: k.x, cy: k.y, r: px(5.5), fill: km < 0 ? "#fff" : [TAF_FARG.gron, TAF_FARG.gul, TAF_FARG.rod, "#111"][km], stroke: "#111", "stroke-width": px(1.2), ...(Mo && Mo.okand ? { "stroke-dasharray": px(2) + " " + px(1.5) } : {}) });   // 1/12: streckad = något ej mätt
    tafHovringPa(prick, icao); gd.appendChild(prick);
    // 21/11: AMD i rott, COR i gult/brunt pa kartan
    const lab = el("text", { x: x0, y: y0 - px(3), "font-size": px(10), "font-weight": 700, fill: "#111", stroke: "#fff", "stroke-width": px(2.5), "paint-order": "stroke" }, icao);
    if (tafHarEgen(icao)) lab.appendChild(el("tspan", { fill: "#111" }, "◆"));   // 7/12: egna gränser
    if (T && T.amd) lab.appendChild(el("tspan", { fill: "#dc2626" }, " AMD"));
    if (T && T.cor) lab.appendChild(el("tspan", { fill: "#a16207" }, " COR"));
    if (TAFS.larm[icao]) lab.appendChild(el("tspan", { fill: "#dc2626" }, " ⚠"));
    gp.appendChild(lab);
    if (T0 && T0.ute) {   // nyss utgangen: kort gra streckad ruta "TAF ute HH" i 10 min
      gp.appendChild(el("rect", { x: x0, y: y0, width: px(22), height: px(H), fill: "#e5e7eb", stroke: "#6b7280", "stroke-width": px(0.8), "stroke-dasharray": px(2) + " " + px(1.5), rx: px(2) }));
      gp.appendChild(el("text", { x: x0 + px(25), y: y0 + px(H - 1.5), "font-size": px(8.5), "font-weight": 700, fill: "#6b7280", stroke: "#fff", "stroke-width": px(2), "paint-order": "stroke" }, "TAF ute " + tafKort(T0.till)));
      continue;
    }
    if (!T || !T.timmar) continue;
    const kat = T.timmar.map(x => tafKat(x.sikt, x.bas, icao)), helgron = kat.every(x => x === 0);
    const banor = TAFS.vind ? tafBanor(icao) : [], svKat = TAFS.vind ? T.timmar.map(x => { const sv = tafSidvind(x.vind, banor, icao); return !isFinite(sv) ? -1 : sv >= tafGr(icao).rodSv ? 2 : sv >= tafGr(icao).gulSv ? 1 : 0; }) : [];
    const svHelgron = !svKat.length || svKat.every(x => x <= 0);
    // 7/12 (Jakob): ALLA färgbyten får en tid. Tider som ligger för tätt läggs i rad 2, 3 ... under (med ett litet
    // streck upp till linjalen) i stället för att hoppas över.
    const yUnder = y0 + px(H + (TAFS.vind ? H / 2 + 1 : 0)), radH = 8.5;
    const tidText = (x, txt, anchor, fet, rad) => {
      if (rad) gp.appendChild(el("line", { x1: x, x2: x, y1: yUnder, y2: yUnder + px(2 + rad * radH), stroke: "#6b7280", "stroke-width": px(0.6) }));
      gp.appendChild(el("text", { x, y: yUnder + px(9 + rad * radH), "font-size": px(8.5), "font-weight": fet ? 700 : 400, "text-anchor": anchor, fill: "#111", stroke: "#fff", "stroke-width": px(2), "paint-order": "stroke" }, txt)); };
    if (helgron && svHelgron) {   // kort gron stump, start- och sluttid efter
      gp.appendChild(el("rect", { x: x0, y: y0, width: px(22), height: px(H), fill: TAF_FARG.gron, stroke: "#111", "stroke-width": px(0.8), rx: px(2) }));
      gp.appendChild(el("text", { x: x0 + px(25), y: y0 + px(H - 1.5), "font-size": px(8.5), fill: "#111", stroke: "#fff", "stroke-width": px(2), "paint-order": "stroke" }, tafKort(T.fran) + "–" + tafKort(T.till)));
      continue;
    }
    // 7/12 (Jakob "Kör A"): styckvis linjär tidsskala per TAF. Linjalen delas i perioder vid varje färgbyte (sidvind
    // inräknad). Perioder med tid i båda ändar får minst den bredd tiderna behöver; övriga krymps lika mycket så att
    // start och slut står kvar på den gemensamma axeln. Räcker det inte blir linjalen längre. Nu-linjen är linjär
    // inom sin period.
    const hAv = t => Math.max(0, Math.min(A.n, (t - A.t0) / 3600e3));
    const bpT = [T.fran];
    for (let i = 1; i < T.timmar.length; i++) if (kat[i] !== kat[i - 1] || (svKat.length && svKat[i] !== svKat[i - 1])) bpT.push(T.timmar[i].t);
    bpT.push(T.till);
    const bp = [];   // {h, txt|null}
    bpT.forEach((t, i) => { const h = hAv(t); const sist = i === bpT.length - 1, synlig = i === 0 ? t >= A.t0 : (!sist && t > A.t0 && t < A.t0 + A.n * 3600e3);
      if (bp.length && h <= bp[bp.length - 1].h) { if (synlig) { bp[bp.length - 1].txt = tafKort(t); bp[bp.length - 1].t = t; } return; }
      bp.push({ h, t, txt: synlig ? tafKort(t) : null, fet: i === 0 }); });
    // 7/12 (Jakob): tidernas verkliga bredd (mätt i webbläsaren) i stället för en grov uppskattning, så att en kort
    // period bara blir så bred att talen precis inte krockar
    const tBredd = (txt, fet) => txt ? px(tafTextBredd(txt, fet) + 1) : 0;
    const seg = [];
    for (let j = 0; j + 1 < bp.length; j++) { const L = px((bp[j + 1].h - bp[j].h) * tim);
      const m = Math.max(px(2), bp[j].txt && bp[j + 1].txt ? (tBredd(bp[j].txt, bp[j].fet) + tBredd(bp[j + 1].txt, false)) / 2 : 0);
      seg.push({ h0: bp[j].h, h1: bp[j + 1].h, L, m, w: L }); }
    // 7/12 (Jakob): längre period ska alltid synas längre. Varje period får först sin minsta bredd (plats för
    // tiderna), sedan delas resten av linjalens längd ut i proportion till periodens längd i timmar.
    // Räcker inte längden får varje period ändå minst en fjärdedel av sin linjära bredd ovanpå (linjalen blir längre).
    // Samma grundbredd för alla perioder (den största som behövs), så att ordningen kort/lång alltid stämmer.
    { const S = seg.reduce((a, q) => a + q.L, 0), m0 = seg.reduce((a, q) => Math.max(a, q.m), 0), M = m0 * seg.length;
      const r = S > 0 ? Math.max(0.25, (S - M) / S) : 0;
      seg.forEach(q => { q.w = m0 + r * q.L; }); }
    { let x = x0 + px((bp.length ? bp[0].h : 0) * tim); for (const q of seg) { q.x = x; x += q.w; } }
    const xAv = t => { const h = hAv(t); if (!seg.length) return x0 + px(h * tim);
      const f = seg[0], s1 = seg[seg.length - 1];
      if (h < f.h0) return f.x - px((f.h0 - h) * tim);   /* utanför TAF:en (t.ex. nu före start): vanlig skala */
      if (h > s1.h1) return s1.x + s1.w + px((h - s1.h1) * tim);
      const q = seg.find(q => h < q.h1) || s1;
      return q.x + (q.h1 > q.h0 ? Math.min(1, (h - q.h0) / (q.h1 - q.h0)) : 0) * q.w; };
    // 21/11: linjalen ritas bara over TAF:ens giltighet (inget vitt fore start eller efter slut)
    const xa = xAv(T.fran), xb = xAv(T.till), bl = xb - xa;
    gp.appendChild(el("rect", { x: xa, y: y0, width: bl, height: px(H), fill: "#ffffff", stroke: "#111", "stroke-width": px(0.8) }));
    const ritaRad = (kk, yy, hh) => T.timmar.forEach((x, i) => { const h = (x.t - A.t0) / 3600e3; if (h < 0 || h >= A.n || kk[i] < 0) return;
      const xs = xAv(x.t), xe = xAv(x.t + 3600e3);
      gp.appendChild(el("rect", { x: xs, y: yy, width: Math.max(0, xe - xs) + px(0.3), height: px(hh), fill: [TAF_FARG.gron, TAF_FARG.gul, TAF_FARG.rod][kk[i]] })); });
    ritaRad(kat, y0, H);
    if (TAFS.vind) {   // 21/11: sidvind som halvtjock linjal under
      gp.appendChild(el("rect", { x: xa, y: y0 + px(H + 1), width: bl, height: px(H / 2), fill: "#ffffff", stroke: "#111", "stroke-width": px(0.6) }));
      ritaRad(svKat, y0 + px(H + 1), H / 2);
      gp.appendChild(el("rect", { x: xa, y: y0 + px(H + 1), width: bl, height: px(H / 2), fill: "none", stroke: "#111", "stroke-width": px(0.6) }));
    }
    const xn = xAv(A.nu); gp.appendChild(el("line", { x1: xn, x2: xn, y1: y0 - px(2), y2: y0 + px(H + (TAFS.vind ? H / 2 + 1 : 0) + 2), stroke: "#111", "stroke-width": px(1.4) }));
    gp.appendChild(el("rect", { x: xa, y: y0, width: bl, height: px(H), fill: "none", stroke: "#111", "stroke-width": px(0.8) }));
    // 21/11: sluttid alltid efter linjalen; starttid och tider for fargbyten under linjalen (hoppar over om de krockar)
    gp.appendChild(el("text", { x: xb + px(3), y: y0 + px(H - 1.5), "font-size": px(9), "font-weight": 700, fill: "#111", stroke: "#fff", "stroke-width": px(2), "paint-order": "stroke" }, tafKort(T.till)));
    const satta = [];   // [x, rad]
    const lagg = (t, fet) => { const x = xAv(t), txt = tafKort(t), bredd = tBredd(txt, fet);   /* 7/12: samma bredd som skalan */
      let rad = 0; while (rad < 8 && satta.some(q => q[1] === rad && Math.abs(q[0] - x) < (q[2] + bredd) / 2 - px(0.2))) rad++;
      satta.push([x, rad, bredd]); tidText(x, txt, "middle", fet, rad); };
    for (const b of bp) if (b.txt) lagg(b.t, b.fet);   /* 7/12: samma brytpunkter som skalan - normalt en rad */
    } while (false);
    placera(gp, k, x0, y0, icao, prick);
  }
  knuffa(); ritaFlytt();
  g.appendChild(gd);
}
// 7/12: bredd i skärmpixlar för en tid i 8,5 px (fet = starttiden), mätt med canvas i sidans typsnitt
let tafMatCtx = null;
function tafTextBredd(txt, fet) {
  try { if (!tafMatCtx) tafMatCtx = document.createElement("canvas").getContext("2d");
    tafMatCtx.font = (fet ? "700 " : "400 ") + "8.5px " + getComputedStyle(document.body).fontFamily;
    const w = tafMatCtx.measureText(txt).width; if (w > 0) return w; } catch (e) {}
  return txt.length * 5.2;   /* reserv om mätningen inte går */
}
function tafVaxla(icao) {
  const i = TAFS.lista.indexOf(icao); if (i >= 0) TAFS.lista.splice(i, 1); else TAFS.lista.push(icao);
  sparaTafs(); tafRita(); if (i < 0) tafUppdatera(true);
}

// 7/12: text och redigeringsruta för en flygplats egna gränser
function tafGrText(icao) { const G = tafGr(icao); return "gul " + kmText(G.gulSikt) + "/" + G.gulBas + " ft, röd " + kmText(G.rodSikt) + "/" + G.rodBas + " ft, sidvind " + G.gulSv + "/" + G.rodSv + " kt"; }
function tafGrRuta(icao, ank) {
  document.querySelectorAll(".tafGrRuta").forEach(r => r.remove());
  const r = document.createElement("div"); r.className = "tafGrRuta"; const G = tafGr(icao);
  const rub = document.createElement("b"); rub.textContent = "Gränser för " + icao; r.append(rub);
  const tab = document.createElement("div"); tab.className = "tafGrNat";
  for (const [k, txt, enh] of TAF_GR_FALT) { const l = document.createElement("label"), in_ = document.createElement("input"); in_.className = "koord"; in_.inputMode = "decimal"; in_.style.width = "4.5em";
    const km = enh === "km"; in_.value = km ? (G[k] / 1000).toLocaleString("sv-SE") : G[k]; in_.dataset.k = k;
    if (TAFS.egen[icao] && TAFS.egen[icao][k] !== undefined) in_.classList.add("egen");
    in_.title = "Standard: " + (km ? kmText(TAFS.gr[k]) : TAFS.gr[k] + " " + enh);
    in_.addEventListener("change", () => { let v = parseFloat(String(in_.value).replace(",", ".")); if (!isFinite(v)) return; if (km) v = Math.round(v * 1000);
      const e_ = TAFS.egen[icao] = TAFS.egen[icao] || {}; if (v === TAFS.gr[k]) delete e_[k]; else e_[k] = v; if (!Object.keys(e_).length) delete TAFS.egen[icao];
      in_.classList.toggle("egen", !!(TAFS.egen[icao] && TAFS.egen[icao][k] !== undefined)); sparaTafs(); tafKollaLarm(); tafRita(); });
    l.append(txt + " ", in_, " " + enh); tab.append(l); }
  r.append(tab);
  const std = document.createElement("button"); std.className = "sek liten"; std.textContent = "Återgå till standard"; std.addEventListener("click", () => { delete TAFS.egen[icao]; sparaTafs(); tafKollaLarm(); r.remove(); tafRita(); });
  const st = document.createElement("button"); st.className = "sek liten"; st.textContent = "Klar"; st.addEventListener("click", () => r.remove());
  const knr = document.createElement("div"); knr.style.marginTop = "6px"; knr.append(std, " ", st); r.append(knr);
  document.body.append(r); const b = ank.getBoundingClientRect();
  r.style.left = Math.max(8, Math.min(innerWidth - r.offsetWidth - 8, b.left)) + "px"; r.style.top = (b.bottom + scrollY + 4) + "px";
  const stang = e => { if (!r.contains(e.target) && e.target !== ank) { r.remove(); document.removeEventListener("pointerdown", stang, true); } }; setTimeout(() => document.addEventListener("pointerdown", stang, true), 0);
}
// ---------- Installningar ----------
function tafInit() {
  const g = TAFS.gr;
  { const r = $("tafSkala"), t = $("tafSkalaTxt"); if (r) { TAFS.skala = Math.min(2, Math.max(0.6, +(lasa("mt:tafSkala") || 1) || 1)); r.value = TAFS.skala;   // 10/12
    const txt = () => { t.textContent = Math.round(TAFS.skala * 100) + " %"; }; txt();
    r.addEventListener("input", () => { TAFS.skala = +r.value; lagra("mt:tafSkala", String(TAFS.skala)); txt(); tafRitaKarta(); }); } }
  // 21/11: sikt anges i km (0,1 = 100 m), sparas i meter
  for (const [id, k] of [["tafGulSikt", "gulSikt"], ["tafGulBas", "gulBas"], ["tafRodSikt", "rodSikt"], ["tafRodBas", "rodBas"], ["tafGulSv", "gulSv"], ["tafRodSv", "rodSv"]]) {
    const e = $(id), km = /Sikt$/.test(k); e.value = km ? g[k] / 1000 : g[k];
    e.addEventListener("change", () => { let v = parseFloat(String(e.value).replace(",", ".")); if (isFinite(v)) { if (km) v = Math.round(v * 1000); TAFS.gr[k] = v; sparaTafs(); for (const ic in TAFS.data) if (TAFS.data[ic]) {} tafKollaLarm(); tafRita(); } });
  }
  const kn = (id, nyck, flagga, efter) => { const b = $(id); b.setAttribute("aria-pressed", String(TAFS[flagga]));
    b.addEventListener("click", () => { TAFS[flagga] = !TAFS[flagga]; lagra(nyck, TAFS[flagga] ? "ja" : "nej"); b.setAttribute("aria-pressed", String(TAFS[flagga])); if (efter) efter(); tafRita(); }); };
  kn("tafVind", "mt:tafVind", "vind");
  kn("tafIcao", "mt:tafIcao", "icao");
  TAFS.baraMed = tafBaraMed(); kn("tafBaraMed", "mt:tafBaraMed", "baraMed");   // 22/11
  // 21/11: sok pa ICAO eller namn (lista med alla kanda flygplatser); valj -> laggs till och kartan zoomar dit
  // flygplatslistan laddas efter start -> bygg sokningen nar den behovs
  let kandaN = -1, kandaL = [];
  const kandaF = () => { const nN = FLYG.length + Object.keys(IMGW.plats).length + FLYG_EU.length; if (kandaN !== nN) { kandaN = nN; kandaL = PUNKTER.map(p => [p[1], p[0]]).concat(FLYG.filter(f => !PUNKTER.some(p => p[1] === f[0])).map(f => [f[0], f[1] || ""]));
    for (const ic in IMGW.plats) if (!kandaL.some(([k]) => k === ic)) kandaL.push([ic, IMGW.plats[ic][0]]);   // 21/11: polska fran IMGW
    const har = new Set(kandaL.map(([k]) => k)); for (const f of FLYG_EU) if (!har.has(f[0])) kandaL.push([f[0], f[1]]);   // 21/11: hela Europa
    const dl = $("tafSokLista"); dl.textContent = ""; for (const [ic, n] of kandaL) dl.appendChild(new Option(ic + " – " + n, ic + " – " + n)); } return kandaL; };
  $("tafNy").addEventListener("focus", () => { kandaF(); tafLaddaEuropa().then(kandaF); if (!IMGW.tid) imgwHamta().then(kandaF).catch(() => {}); });
  kn("tafLjud", "mt:tafLjud", "ljud", () => { if (TAFS.ljud) tafPip(); });
  kn("tafRuta", "mt:tafRuta", "ruta");
  kn("tafAvis", "mt:tafAvis", "avis", () => { if (TAFS.avis && "Notification" in window && Notification.permission !== "granted") Notification.requestPermission().then(p => { if (p !== "granted") { TAFS.avis = false; lagra("mt:tafAvis", "nej"); $("tafAvis").setAttribute("aria-pressed", "false"); $("tafStatus").textContent = "Webbläsaren tillät inte aviseringar."; } }); });
  // Kand ICAO-kod (eller vald rad "ESSA – Arlanda") -> den; annars namnsok (borjan, sedan var som helst);
  // okand kod med fyra VERSALER godtas ocksa (utlandsk flygplats)
  const sokIcao = () => { const kanda = kandaF(), t = $("tafNy").value.trim(), lt = t.toLowerCase(), v = t.slice(0, 4).toUpperCase();
    if (/^[A-Za-z]{4}( – |$)/.test(t) && kanda.some(([ic]) => ic === v)) return v;
    const tr = kanda.find(([, n]) => n.toLowerCase().startsWith(lt)) || kanda.find(([, n]) => n.toLowerCase().includes(lt)); if (tr && lt.length >= 3) return tr[0];
    return /^[A-Z]{4}$/.test(t) ? t : null; };
  // 21/11: sokning visar platsen (ring pa kartan, zoom dit) utan att lagga till; "Lägg till" lagger till
  const visaPlats = v => { const [, la, lo] = tafPlats(v); if (!isFinite(la)) return; TAFS.markerad = { icao: v, t: Date.now() };
    const k = tillKarta(la, lo), w = Math.min(vb.w, 160); satVb(k.x - w / 2, k.y - w * kartAspekt() / 2, w); tafRitaKarta(); setTimeout(tafRitaKarta, 15000); };
  $("tafLagg").addEventListener("click", () => { const v = sokIcao(); if (!v) { $("tafStatus").textContent = "Hittar ingen flygplats – skriv ICAO-kod eller början på namnet."; return; }
    if (!TAFS.lista.includes(v)) tafVaxla(v); $("tafNy").value = ""; visaPlats(v); });
  $("tafVisa").addEventListener("click", () => { const v = sokIcao(); if (!v) { $("tafStatus").textContent = "Hittar ingen flygplats – skriv ICAO-kod eller början på namnet."; return; } visaPlats(v); });
  $("tafNy").addEventListener("keydown", e => { if (e.key === "Enter") $("tafVisa").click(); });
  $("tafNy").addEventListener("input", () => { const t = $("tafNy").value.trim(); if (/^[A-Za-z]{4}$/.test(t) || / – /.test(t)) { const v = sokIcao(); if (v && kandaF().some(([ic]) => ic === v)) visaPlats(v); } });
  /* 7/12: knappen "Förvalda 12" borttagen (Jakob) - TAF_STD är bara startlistan första gången */
  $("tafNu").addEventListener("click", () => tafUppdatera());
  const ord = $("tafOrdning"); for (const [v, n] of TAF_ORDNING) ord.add(new Option(n, v)); ord.value = lasa("mt:tafOrdning") || "tillagd";
  ord.addEventListener("change", () => { lagra("mt:tafOrdning", ord.value); tafRitaTabell(); });
  // nyhamtning var 5:e minut (aven i bakgrunden, sa att larmen fungerar) - bara om listan anvants
  setInterval(() => { if (lage === "taf") tafRita(); }, 60e3);   // nu-strecket och "TAF ute" foljer klockan
  setInterval(() => { if (Date.now() - TAFS.hamtad >= TAF_INTERVALL_MIN * 60e3 && (lage === "taf" || TAFS.ljud || TAFS.avis || (TAFS.ruta && TAFS.hamtad > 0))) tafUppdatera(true); }, 30e3);   /* ruta: bara om TAF-fliken öppnats denna gång */
}
function tafIn() { tafLaddaEuropa(); if (Date.now() - TAFS.hamtad > 60e3) tafUppdatera(); else tafRita(); }
tafInit();
