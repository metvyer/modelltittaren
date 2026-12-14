// bris.js - 1/12 kvall: BRIS (MET Norways AI-ensemble) i fliken Ensemble, valet "Modell". Global BRI (BR = Brandrisk).
// 50 medlemmar, 6 h-steg till ca +258 h. Marktryck: medel som isobarer (i klustervyn: klustrets representant), spridning (std mellan medlemmarna) som färg.
// Nederbörd 6 h: sannolikhet över en gräns eller medel, som färg.
// PÅ BESTÄLLNING (Jakob 1/12 21:19): inget hämtas förrän någon trycker Hämta tryck / nederbörd / båda. Mellanservern
// (/bris/bestall) startar GitHub (bris.yml, verktyg/bris.py), som lägger varje tid i R2 bris/ så fort den är klar.
// Sidan frågar efter index var 20:e s medan det pågår och visar det som hunnit komma. Sparade körningar (högst 4) kan väljas.
// Data: MET Norway, CC BY 4.0. Bris är märkt "staging" hos met.no - namn och fält kan ändras utan förvarning.
// 2/12 (Jakob): samma panel även för ECMWF AIFS ENS och IFS ENS (00Z) via dynamical.org - BRI.ens väljer, R2 <ens>/
const BRIS_MS = "https://modelltittaren.metvyer.workers.dev/", brisR2 = () => BRIS_MS + "r2/" + BRI.ens + "/";
const BRIS_ENS = { bris: { namn: "Bris", lang: "Bris (MET Norway, AI, 50 medlemmar)", kalla: "Data: MET Norway (Bris, märkt \"staging\"), CC BY 4.0.",
    om: "MET Norways AI-modell (checkpoint <i>calm-coriolis</i>, körs med bris-inference), 2,5 km över Norden inbäddad i en grövre global modell, 6 h steg till 10 dygn. " +
      "<b>Alla 50 medlemmar startar från exakt samma analys</b> – inga störda begynnelsevärden. Spridningen kommer bara från slumpen inne i modellen och växer långsamt: över Skandinavien ca 0,4 hPa vid +24 h och 1 hPa vid +72 h, mot flera hPa i AIFS/IFS. " +
      "Bris är alltså <b>för säker de första 2–3 dygnen</b> – smal spridning där betyder inte att prognosen är säker. Från ca dag 5 växer spridningen snabbt (ca 8 hPa vid +192 h). Kluster med Bris dag 2–3 säger därför lite, och i \"alla modeller\" bidrar Bris då med 50 nästan likadana medlemmar." },
  aifs: { namn: "AIFS ENS", lang: "AIFS ENS (ECMWF, AI, 51 medlemmar, 00/06/12/18Z)", kalla: "Data: ECMWF AIFS ENS forecast data processed by dynamical.org from ECMWF Open Data, CC BY 4.0.",
    om: "ECMWF:s AI-ensemble: 50 störda medlemmar + kontroll, 4 körningar per dygn, 6 h steg till 15 dygn. Startar från samma störda begynnelsevärden som IFS ENS (dataassimilationsensemble + singulärvektorer), så spridningen finns redan från början. " +
      "Öppna data i 0,25° (ca 20 km) omräknat till kartan – grövre än Bris, så lokala detaljer jämnas ut. Hämtas från dynamical.org (ideell förening som paketerar ECMWF:s öppna data)." },
  ifs: { namn: "IFS ENS", lang: "IFS ENS (ECMWF, fysikmodell, 51 medlemmar, bara 00Z)", kalla: "Data: ECMWF IFS ENS forecast data processed by dynamical.org from ECMWF Open Data, CC BY 4.0.",
    om: "ECMWF:s fysikbaserade ensemble: 50 störda medlemmar + kontroll med störda begynnelsevärden och stokastisk fysik – referensen som AI-modellerna jämförs mot. " +
      "Via dynamical.org finns bara 00Z-körningen, och den kommer ca ett dygn efter (så IFS är oftast äldre än AIFS). 0,25° omräknat till kartan." } };
const BRIS_SPRID = [[1, "#fef9c3"], [2, "#fde68a"], [3, "#fbbf24"], [4, "#f97316"], [6, "#dc2626"], [8, "#9d174d"], [12, "#581c87"]];   // hPa
const BRIS_NBP = [[5, "#dbeafe"], [10, "#bfdbfe"], [20, "#93c5fd"], [30, "#60a5fa"], [50, "#2563eb"], [70, "#1d4ed8"], [90, "#312e81"]];   // %
const BRIS_NBM = [[0.2, "#ecfccb"], [0.5, "#bef264"], [1, "#4ade80"], [2, "#16a34a"], [5, "#0ea5e9"], [10, "#2563eb"], [20, "#7c3aed"]];   // mm/6 h
const BRIS_FARG = { sprid: "Spridning tryck", nbp: "Nederbörd – sannolikhet", nbm: "Nederbörd – medel", vp: "Medelvind – sannolikhet", vm: "Medelvind – medel", bp: "Byvind – sannolikhet (IFS)", bm: "Byvind – medel (IFS)", av: "Ingen färg" };
const BRIS_VM = [[5, "#e0f2fe"], [8, "#bae6fd"], [11, "#7dd3fc"], [14, "#fde047"], [17, "#f97316"], [21, "#dc2626"], [25, "#7e22ce"]];   // m/s
const BRIS_VP = [[5, "#fef3c7"], [10, "#fde68a"], [20, "#fbbf24"], [30, "#f97316"], [50, "#dc2626"], [70, "#9d174d"], [90, "#581c87"]];   // %
let BRI = { ens: BRIS_ENS[lasa("mt:brisEns")] ? lasa("mt:brisEns") : "bris", modell: lasa("mt:pModell") === "bris" ? "bris" : "meps", idx: null, dtg: null, i: null, falt: new Map(), status: null,
  medel: lasa("mt:brisMedel") !== "nej", farg: BRIS_FARG[lasa("mt:brisFarg")] ? lasa("mt:brisFarg") : "sprid", gr: +(lasa("mt:brisGr") || 1) || 1,
  steg: [2, 4, 5].includes(+lasa("mt:brisSteg")) ? +lasa("mt:brisSteg") : 4, et: [], nyckel: "", poll: null,
  grV: +(lasa("mt:brisGrV") || 15) || 15, grB: +(lasa("mt:brisGrB") || 20) || 20 };
const brisPa = () => typeof lage !== "undefined" && lage === "p" && !(typeof fav !== "undefined" && fav) && BRI.modell === "bris";
const brisK = () => BRI.idx && BRI.dtg ? BRI.idx.korningar[BRI.dtg] : null;
const brisDtgTxt = d => !d ? "senaste" : (+d.slice(6, 8)) + "/" + (+d.slice(4, 6)) + " " + d.slice(9, 11) + "Z";

async function brisLasIndex() {
  BRI.idx = null;
  try { const r = await fetch(brisR2() + "index.json?t=" + Math.floor(Date.now() / 15e3), { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (r.ok) { const g = await r.json(); BRI.idx = g.korningar ? g : { korningar: {} }; } else if (r.status === 404) BRI.idx = { korningar: {} }; } catch (e) {}
  if (!BRI.idx) BRI.idx = { korningar: {} };
  try { const r = await fetch(BRIS_MS + "bris/status", { cache: "no-store", signal: AbortSignal.timeout(25000) }); if (r.ok) BRI.status = await r.json(); } catch (e) {}
}
async function brisFil(K, dtg, typ, i) {
  const k = BRI.ens + ":" + dtg + ":" + typ + ":" + i; if (BRI.falt.has(k)) return BRI.falt.get(k);
  const r = await fetch(brisR2() + dtg + "/" + typ + "_" + i + ".bin.gz", { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(typ + "-fil saknas (" + r.status + ")");
  let buf = await r.arrayBuffer();
  if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = K.ny * K.nx; let ut;
  if (typ === "p") { const u = new Uint16Array(buf, 0, 2 * n), m = new Float32Array(n), s = new Float32Array(n);
    for (let j = 0; j < n; j++) { m[j] = u[j] === 65535 ? NaN : u[j] * K.medelSteg; s[j] = u[n + j] === 65535 ? NaN : u[n + j] * K.spridSteg; } ut = { m, s }; }
  else if (typ === "v") {   // 2/12: medelvind (+ byvind för IFS): uint16 medel 0,1 m/s, uint8 antal per gräns
    const del_ = (o, gr) => { const u = new Uint16Array(buf.slice(o, o + 2 * n)), m = new Float32Array(n); for (let j = 0; j < n; j++) m[j] = u[j] === 65535 ? NaN : u[j] * 0.1;
      return { m, antal: gr.map((g, q) => new Uint8Array(buf.slice(o + 2 * n + q * n, o + 3 * n + q * n))) }; };
    const vGr = K.vGr || [10, 15, 20, 25], bGr = K.bGr || [15, 20, 25, 30], ett = 2 * n + vGr.length * n;
    ut = { v: del_(0, vGr), b: K.by && buf.byteLength >= ett + 2 * n ? del_(ett, bGr) : null }; }
  else { const u = new Uint16Array(buf, 0, n), m = new Float32Array(n); for (let j = 0; j < n; j++) m[j] = u[j] === 65535 ? NaN : u[j] * (K.nbSteg || 0.01);
    ut = { m, antal: K.nbGr.map((g, q) => new Uint8Array(buf, 2 * n + q * n, n)) }; }
  BRI.falt.set(k, ut); if (BRI.falt.size > 40) BRI.falt.delete(BRI.falt.keys().next().value); return ut;
}
const brisO = K => ({ x0: K.x0, y0: K.y0, s: K.s, nx: K.nx, ny: K.ny, y1: K.y0 + (K.ny - 1) * K.s });
function brisTidTxt(K, t) {
  const d = new Date(t), h = Math.round((t - K.ref) / 3600e3);
  return ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z (+" + h + " h)";
}
const brisHar = (K, typ, i) => !!(K && K[typ] && K[typ].klara && K[typ].klara.includes(i));
// pågående beställning för vald körning (senaste 45 min) som inte är klar
function brisPagar() {
  const K = brisK(), b = BRI.status && BRI.status.bestallningar || [], nu = Date.now(), e = BRI.ens;
  const nyast = Object.keys(BRI.idx && BRI.idx.korningar || {}).sort().pop() || "";
  const passar = x => e === "bris" ? x.dtg === BRI.dtg : (x.dtg === e + ":" + (BRI.dtg || "senaste") || (x.dtg === e + ":senaste" && (!BRI.dtg || BRI.dtg === nyast)));
  return b.filter(x => x.status === 204 && passar(x) && nu - Date.parse(x.tid) < 180 * 60e3).some(x => {   // 8/12: 45 -> 180 min (61 tider kan ta längre)
    const nt = K ? K.tider.length : 44, pK = K ? (K.p.klara || []).length : 0, nK = K ? (K.nb.klara || []).length : 0, vK = K && K.v ? (K.v.klara || []).length : 0;
    if (x.vad === "v") return vK < nt;
    return (x.vad !== "nb" && pK < nt) || (x.vad !== "p" && nK < nt - 1); });
}

// ---------- panelen ----------
function brisLage() {
  const pa = brisPa(); document.body.classList.toggle("bris", pa);
  // 9/12 (Jakob): förhämtade platser döljs i klustervyn - rita om markörerna när Bris-läget slås på/av (t.ex. byte av Modell)
  if (typeof ritaMarkorer === "function" && BRI.mkPa !== (pa && KLU.pa)) { BRI.mkPa = pa && KLU.pa; setTimeout(ritaMarkorer, 0); }
  const bp = $("brisPanel"); if (bp) bp.hidden = !pa; const kt = $("kartTidBris"); if (kt) kt.hidden = !pa;
  document.body.classList.toggle("rosKarta", pa && ROSK.pa); setTimeout(rosKartaRita, 0);   // 14/12: rosorna i kartan hör till Bris/AIFS/IFS-läget
  if (!pa) { const g = $("kBris"); if (g) g.textContent = ""; const gl = $("kBrisL"); if (gl) gl.textContent = ""; LT.nyck = ""; BRI.nyckel = ""; clearTimeout(BRI.poll); BRI.poll = null; return; }
  const u = $("underrubrik"); if (u) u.textContent = "Sannolikhet · " + BRIS_ENS[BRI.ens].lang + " – marktryck och nederbörd på beställning";
  brisUppdatera(true);
}
async function brisUppdatera(forsta) {
  if (forsta) $("brisHamtInfo").textContent = "Läser vad som finns sparat …";
  await brisLasIndex(); if (!brisPa()) return;
  const kor = Object.keys(BRI.idx.korningar).sort().reverse(), sen = BRI.ens === "bris" ? BRI.status && BRI.status.senaste : null;
  const val = [...kor]; if (sen && !val.includes(sen)) val.unshift(sen); if (BRI.ens !== "bris") val.unshift("");
  // 8/12 (Jakob): AIFS/IFS - är nyaste sparade körningen äldre än 30 h väljs "Senaste hos ECMWF", annars hämtar man om en gammal
  const gammal = d => !d || Date.now() - dtgDatum(d).getTime() > 30 * 3600e3;
  if (BRI.dtg === null || !val.includes(BRI.dtg)) BRI.dtg = BRI.ens !== "bris" && gammal(kor[0]) ? "" : kor[0] || sen || (BRI.ens !== "bris" ? "" : null);
  if (BRI.dtg === "" && BRI.vantar === BRI.ens && kor.length) { BRI.dtg = kor[0]; BRI.vantar = null; BRI.i = null; }   // beställd "senaste" har kommit
  const sk = $("brisKor"); sk.textContent = "";
  for (const d of val) { if (d === "") { sk.add(new Option("Senaste hos ECMWF/dynamical.org – beställ med knapparna", "")); continue; }
    const K = BRI.idx.korningar[d], nt = K ? K.tider.length : 44, pk = K ? K.p.klara.length : 0, nk = K ? K.nb.klara.length : 0;
    const txt = brisDtgTxt(d) + (d === sen ? " (senaste)" : "") + " – " + (!K || (!pk && !nk) ? "inget hämtat" : "tryck " + (pk >= nt ? "✓" : pk + "/" + nt) + ", nederbörd " + (nk >= nt - 1 ? "✓" : nk + "/" + (nt - 1)));
    sk.add(new Option(txt, d)); }
  if (!val.length) sk.add(new Option("ingen körning (met.no svarar inte?)", ""));
  sk.value = BRI.dtg || "";
  $("brisKalla").textContent = BRIS_ENS[BRI.ens].kalla; $("brisOmText").innerHTML = BRIS_ENS[BRI.ens].om; $("brisOmRub").textContent = "Om " + BRIS_ENS[BRI.ens].namn;
  if (KLU.pa) await klLasIndex();
  brisFyllTider(); brisHamtRad(); klPanel(); brisRita();
  clearTimeout(BRI.poll); BRI.poll = brisPagar() ? setTimeout(() => { if (brisPa()) brisUppdatera(false); }, 20000) : null;
}
function brisFyllTider() {
  const K = brisK(), sel = $("brisTid"); sel.textContent = "";
  if (!K) { sel.add(new Option("– inget hämtat –", "")); BRI.i = null; return; }
  const nu = Date.now(), finns = i => brisHar(K, "p", i) || brisHar(K, "nb", i);
  for (const [i, t] of K.tider.entries()) { const o = new Option(brisTidTxt(K, t) + (finns(i) ? "" : " – ej hämtad"), String(i)); o.disabled = !finns(i); sel.add(o); }
  if (BRI.i === null || BRI.i >= K.tider.length || !finns(BRI.i)) { let i = BRI.T ? brisNarmast(K.tider, BRI.T, finns) : -1;   // 14/12: samma tid som kartan visade
    if (i < 0) i = K.tider.findIndex((t, j) => t >= nu - 3 * 3600e3 && finns(j)); if (i < 0) i = K.tider.findIndex((t, j) => finns(j)); BRI.i = i < 0 ? null : i; }
  sel.value = BRI.i === null ? "" : String(BRI.i);
}
function brisHamtRad() {
  const K = brisK(), info = $("brisHamtInfo"), sen = BRI.ens === "bris" && BRI.status ? BRI.status.senaste : null;
  const nt = K ? K.tider.length : 44, pk = K ? K.p.klara.length : 0, nk = K ? K.nb.klara.length : 0;
  const ingen = BRI.ens === "bris" && !BRI.dtg;
  const vk = K && K.v ? K.v.klara.length : 0;
  $("brisHamtP").disabled = ingen || pk >= nt; $("brisHamtNb").disabled = ingen || nk >= nt - 1; $("brisHamtB").disabled = ingen || (pk >= nt && nk >= nt - 1); $("brisHamtV").disabled = ingen || vk >= nt;
  // 2/12: knapparna visar själva vad som redan är hämtat (✓ = klart, x/y = delvis)
  const lbl = (id, txt, k, n) => { $(id).textContent = txt + (K && k >= n ? " ✓" : K && k ? " " + k + "/" + n : ""); };
  lbl("brisHamtP", "Hämta tryck", pk, nt); lbl("brisHamtNb", "Hämta nederbörd", nk, nt - 1); lbl("brisHamtV", "Hämta vind" + (BRI.ens === "ifs" ? " + byvind" : ""), vk, nt);
  let t = "";
  if (!BRI.dtg && BRI.ens !== "bris") t = brisPagar() ? "⏳ Beställt – senaste körningen hämtas (tar några minuter). Den dyker upp i listan Körning när de första tiderna är klara." : "Tryck Hämta tryck, Hämta nederbörd eller Hämta båda – den senaste kompletta " + BRIS_ENS[BRI.ens].namn + "-körningen hämtas (" + (BRI.ens === "ifs" ? "bara 00Z, kommer ofta först dagen efter" : "var 6:e timme") + "). Går fort: oftast några minuter.";
  else if (!BRI.dtg) t = "Ingen Bris-körning hittades.";
  else if (brisPagar()) t = "⏳ Hämtar " + BRIS_ENS[BRI.ens].namn + " " + brisDtgTxt(BRI.dtg) + " – det tar en stund (" + (BRI.ens === "bris" ? "ca 15 min för trycket, lika länge för nederbörden" : "oftast några minuter") + "). Klart hittills: tryck " + pk + "/" + nt + ", nederbörd " + nk + "/" + (nt - 1) + ", vind " + vk + "/" + nt + ". Du kan titta på de tider som är klara.";
  else if (!pk && !nk) t = "Inget hämtat för den här körningen. Tryck Hämta tryck, Hämta nederbörd eller Hämta båda (tryck först).";
  else t = "Sparat: tryck " + pk + "/" + nt + ", nederbörd " + nk + "/" + (nt - 1) + ", vind " + vk + "/" + nt + (BRI.ens === "ifs" ? " (med byvind)" : "") + "." + (sen && sen !== BRI.dtg ? " Nyare körning finns: " + brisDtgTxt(sen) + " (välj den i Körning)." : "");
  info.textContent = t; info.classList.toggle("pagar", brisPagar());
  // 14/12 (felrapport 17, Jakob "Kör 2"): vinden är hämtad - säg var den syns och ge en knapp dit
  if (vk > 0 && !brisPagar()) { const sp = document.createElement("span"), b = document.createElement("button");
    sp.textContent = " Vinden syns på kartan (Färg: medelvind eller byvind – i scenariovyn under \"Färg i scenariot\") och i Meteogram + vindros. ";
    b.type = "button"; b.className = "sek liten"; b.textContent = "Visa vinden på kartan"; b.addEventListener("click", brisVisaVind); info.append(sp, b); }
  // 12/12: hämtknapparna ligger hopfällda; raden säger vad som finns och öppnas själv när trycket saknas eller en hämtning pågår
  const det = $("brisHamtDet"), bit = (namn, k, n) => namn + " " + (k >= n ? "✓" : k ? k + "/" + n : "–");
  if (det) { $("brisHamtKort").textContent = "– " + BRIS_ENS[BRI.ens].namn + " " + brisDtgTxt(BRI.dtg) + ": " + (brisPagar() ? "⏳ hämtning pågår" : K ? bit("tryck", pk, nt) + " · " + bit("nederbörd", nk, nt - 1) + " · " + bit("vind", vk, nt) : "inget hämtat");
    const oppna = brisPagar() || (!pk && !KLU.pa), lage = BRI.ens + ":" + BRI.dtg + ":" + oppna; if (det.dataset.lage !== lage) { det.dataset.lage = lage; if (oppna) det.open = true; } }   // i scenariovyn sköter den gula raden hämtningen
  $("brisInfo").textContent = K ? "Körning " + brisDtgTxt(BRI.dtg) + " · " + K.medl + " medlemmar · " + (K.s * 2.5) + " km · " + K.tider.length + " tider (6 h)" + (BRI.idx.skapad ? " · senast uppdaterad " + BRI.idx.skapad.slice(11, 16) + "Z" : "") : (BRI.dtg ? "Körning " + brisDtgTxt(BRI.dtg) + " · inget hämtat" : "–");
}
async function brisBestall(vad) {
  if (!BRI.dtg && BRI.ens === "bris") return; const info = $("brisHamtInfo"); if (!BRI.dtg) BRI.vantar = BRI.ens;
  info.textContent = "Beställer …";
  try { const r = await fetch(BRIS_MS + "bris/bestall?vad=" + vad + "&modell=" + BRI.ens + (BRI.dtg ? "&dtg=" + BRI.dtg : ""), { cache: "no-store", signal: AbortSignal.timeout(30000) }), j = await r.json();
    if (j.fel) { info.textContent = "Kunde inte beställa: " + j.fel; return; }
    info.textContent = j.status === "pagar" ? "Hämtningen pågår redan – " + brisDtgTxt(String(j.dtg).replace(/^[a-z]+:/, "").replace("senaste", "")) + "." : "Beställt – GitHub startar om 1–2 minuter. Tiderna dyker upp här efter hand.";
  } catch (e) { info.textContent = "Kunde inte beställa: " + e.message; return; }
  // 14/12 (felrapport 15, Jakob "Kör 1"): tryck beställt -> stegraden följer hela kedjan (hämtning -> klustren räknas om -> klart).
  // Förut slutade sidan läsa klusterlistan när trycket var hämtat, fast omräkningen kommer EFTER i samma GitHub-jobb.
  if ((vad === "p" || vad === "bada") && !klPagar()) klStatusSatt({ t: Date.now(), skapad: KLU.raw && KLU.raw.skapad || (KLU.idx && KLU.idx.skapad) || "", steg: "hamtar", typ: "hamt", modell: BRI.ens, dtg: BRI.dtg || "", forr: Object.keys(BRI.idx && BRI.idx.korningar || {}).sort().pop() || "" });   // forr = nyaste körningen före beställningen ("senaste" kan ge en nyare)
  setTimeout(() => brisUppdatera(false), 4000);
}
// ---------- KLUSTER (2/12, Jakob "Kör"): 2-5 troliga utvecklingar för Skandinavien, verktyg/kluster.py ----------
const KLU_SET = { alla: "Alla modeller tillsammans", bris: "Bara Bris", aifs: "Bara AIFS ENS", ifs: "Bara IFS ENS", allaz: "AIFS + IFS tillsammans, 500 hPa", aifsz: "Bara AIFS ENS, 500 hPa", ifsz: "Bara IFS ENS, 500 hPa" };
const klVar = s => /z$/.test(s) ? "z" : "p", klBas = s => s.replace(/z$/, "");   // 2/12: set som slutar på z = 500 hPa (K5-rutnätet)
const klO = s => { const st = KLU.idx && KLU.idx.set[s], G = (st && st.rutnat) || KLU.idx.rutnat; return { x0: G.x0, y0: G.y0, s: G.s, nx: G.nx, ny: G.ny, y1: G.y0 + (G.ny - 1) * G.s }; };
const KLU_F = { 1: "dag 2–3", 2: "dag 4–5", 3: "dag 6–8", 4: "dag 9–12" };
let KLU = { pa: lasa("mt:klPa") !== "nej", idx: null, set: KLU_SET[lasa("mt:klSet")] ? lasa("mt:klSet") : "alla", f: +(lasa("mt:klF") || 2) || 2, t: -1, val: 0, bin: new Map(), perTid: lasa("mt:klPerTid") === "ja", tk: new Map(), var: lasa("mt:klVar") === "z" ? "z" : "p" };
const kluNamn = m => ({ bris: "Bris", aifs: "AIFS", ifs: "IFS" })[m] || m;
// 10/12 (Jakob "Kör"): vad klustringen jämför - värden (som förut), mönster (utan nivå) eller gradient (vind).
// Indexet har <set>, <set>_m och <set>_g; KLU.idx är en vy där set-namnen är de vanliga för vald metod.
const KLU_METOD = { tryck: ["", "värden"], monster: ["_m", "mönster"], gradient: ["_g", "gradient"] };
KLU.metod = KLU_METOD[lasa("mt:klMetod")] ? lasa("mt:klMetod") : "monster";
// 12/12 (Jakob "Kör A-E"): norm = varje tid i fönstret väger lika (set med _t sist); farg = vad färgytan visar i klustervyn
KLU.norm = lasa("mt:klNorm") === "ja"; KLU.farg = ["sprid", "vp", "bp"].includes(lasa("mt:klFarg")) ? lasa("mt:klFarg") : "nb";   // 14/12: + vp/bp = andel av klustret med medelvind/byvind över gränsen
function klVy() {
  const R = KLU.raw; if (!R) { KLU.idx = null; return; }
  const suf = KLU_METOD[KLU.metod][0], set = {}; KLU.metodSaknas = false; KLU.normSaknas = false;
  for (const k in R.set) { if (/_[mgt]$/.test(k)) continue;
    const nyck = (KLU.norm ? [k + suf + "_t", k + suf, k] : [k + suf, k]).find(x => R.set[x]);
    set[k] = { ...R.set[nyck], nyck }; if (suf && !nyck.includes(suf)) KLU.metodSaknas = true; if (KLU.norm && !/_t$/.test(nyck)) KLU.normSaknas = true; }
  KLU.idx = { ...R, set };
}
// medlemmens fält vid en tid -> det som jämförs (samma som kluster.py drag) för "klustra på vald tid"
function klDrag(r, G) {
  if (KLU.metod === "monster") { let m = 0; for (const w of r) m += w; m /= r.length; return r.map(w => w - m); }
  if (KLU.metod === "gradient") { const nx = G.nx, ny = G.ny, u = new Float64Array(2 * nx * ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = y * nx + x;
      u[i] = x === 0 ? r[i + 1] - r[i] : x === nx - 1 ? r[i] - r[i - 1] : (r[i + 1] - r[i - 1]) / 2;
      u[nx * ny + i] = y === 0 ? r[i + nx] - r[i] : y === ny - 1 ? r[i] - r[i - nx] : (r[i + nx] - r[i - nx]) / 2; }
    return u; }
  return r;
}
async function klLasIndex() {
  try { const r = await fetch(BRIS_MS + "r2/kluster/index.json?t=" + Math.floor(Date.now() / 15e3), { cache: "no-store", signal: AbortSignal.timeout(20000) }); KLU.raw = r.ok ? await r.json() : null; } catch (e) { KLU.raw = null; }
  klVy();
  klOmKoll();
}
// 3/12 (Jakob): Räkna om visas bara när klustren saknas eller är äldre än senast hämtade körning för någon modell
// (omräkningen görs annars automatiskt efter varje tryckhämtning - knappen behövs bara om den automatiska har missat)
async function klOmKoll() {
  const b = $("brisKlOm"); if (!b) return; let visa = !KLU.idx;
  if (!visa) for (const m of ["bris", "aifs", "ifs"]) { try {
    const r = await fetch(BRIS_MS + "r2/" + m + "/index.json?t=" + Math.floor(Date.now() / 60e3), { cache: "no-store", signal: AbortSignal.timeout(15000) }); if (!r.ok) continue;
    const k = Object.keys((await r.json()).korningar || {}).sort(), senast = k[k.length - 1], kl = (KLU.idx.korningar || {})[m];
    if (senast && (!kl || senast > kl)) { visa = true; break; } } catch (e) {} }
  // 8/12 (Jakob): knappen syns alltid; röd ram när klustren är äldre än senast hämtade körning
  b.style.display = ""; b.classList.toggle("varna", visa);
  b.title = visa ? "Klustren är äldre än senast hämtade körning (eller saknas) – den automatiska omräkningen har troligen missat. Tryck för att räkna om." : "Räkna om klustren på senast hämtade körningar (brukar ta 3–5 min, sker på GitHub – du kan byta flik under tiden).";
}
// 8/12 (Jakob "Kör"): tydlig status för omräkningen - beställd -> räknas (tid som gått) -> klar. Sparas i webbläsaren
// så att den lever kvar om man byter flik eller laddar om. Klar = kluster/index.json har fått ny "skapad".
KLU.om = (() => { try { return JSON.parse(lasa("mt:klOm") || "null"); } catch (e) { return null; } })();
// 14/12: pågår en hämtning/omräkning som stegraden följer? (då låses "Hämta senaste …" så att inga dubbla jobb startas)
const klPagar = () => !!(KLU.om && ["bestall", "raknar", "hamtar"].includes(KLU.om.steg));
// 14/12: typ "hamt" (tryck beställt) har ett steg till före omräkningen: "hamtar" -> "raknar" när trycket för modellens
// nyaste körning är komplett. Klart = klusterlistan har ny "skapad" OCH bygger på den körningen (annars kan en annan
// modells omräkning se ut som vår). Körningens tryck läses ur modellens egen lista (BRI.idx) när den modellen är vald.
function klHamtLage(om) {   // { pk, nt, dtg } för modellens nyaste körning, null om en annan modell är vald just nu
  if (!om || om.modell !== BRI.ens || !BRI.idx || !BRI.idx.korningar) return null;
  const d = om.dtg && BRI.idx.korningar[om.dtg] ? om.dtg : Object.keys(BRI.idx.korningar).sort().pop(), K = d && BRI.idx.korningar[d]; if (!K) return null;
  return { dtg: d, pk: (K.p && K.p.klara || []).length, nt: K.tider.length };
}
function klStatusSatt(om) {
  const lasPanel = klPagar() !== !!(om && ["bestall", "raknar", "hamtar"].includes(om.steg));
  KLU.om = om; lagra("mt:klOm", om ? JSON.stringify(om) : ""); clearInterval(KLU.omT); KLU.omT = null; klStatusRita();
  if (lasPanel && typeof klPanel === "function" && $("brisKlKort")) { try { klPanel(); } catch (e) {} }   // knappen "Hämta senaste" låses/släpps
  if (om && klPagar()) { let n = 0;
    KLU.omT = setInterval(async () => { klStatusRita(); if (++n % 15) return;   // index var 15:e sekund
      const o = KLU.om; if (!o) return;
      if (o.typ === "hamt" && o.steg === "hamtar") {
        if (o.modell === BRI.ens && typeof brisPa === "function" && brisPa() && !BRI.poll) await brisLasIndex();   // modellens lista (pollas annars av brisUppdatera)
        const L = klHamtLage(o); if (L && L.nt && L.pk >= L.nt && (o.dtg ? o.dtg === L.dtg : (L.dtg !== o.forr || Date.now() - o.t > 120e3))) { klStatusSatt({ ...o, steg: "raknar", tr: Date.now(), dtg: L.dtg }); return; } }
      await klLasIndex(); const o2 = KLU.om; if (!o2) return;
      const ny = KLU.raw && KLU.raw.skapad && KLU.raw.skapad !== o2.skapad, kd = KLU.raw && KLU.raw.korningar && KLU.raw.korningar[o2.modell], L2 = o2.typ === "hamt" ? klHamtLage(o2) : null;
      if (ny && (o2.typ !== "hamt" || !L2 || (kd && kd >= L2.dtg && L2.pk >= L2.nt))) { klStatusSatt({ ...o2, steg: "klar", klar: Date.now(), dtg: (L2 && L2.dtg) || kd || o2.dtg }); klPanel(); BRI.nyckel = ""; brisRita(); }
      else if (Date.now() - o2.t > (o2.typ === "hamt" ? 45 : 20) * 60e3) klStatusSatt({ ...o2, steg: "fel", fel: "inte klar efter " + (o2.typ === "hamt" ? 45 : 20) + " min – GitHub kan vara upptaget, försök igen om en stund" }); }, 1000); }
}
function klStatusRita() {
  const e = $("brisKlStatus"); if (!e) return; const om = KLU.om, hm = t => { const d = new Date(t); return p2(d.getHours()) + ":" + p2(d.getMinutes()); };
  const pag = typeof brisPagar === "function" && brisPagar();
  if (!om || (om.steg === "klar" && Date.now() - om.klar > 30 * 60e3)) {
    e.textContent = pag ? "⏳ Tryck hämtas för " + BRIS_ENS[BRI.ens].namn + " – klustren räknas om automatiskt när hämtningen är klar." : KLU.idx && KLU.idx.skapad ? "Klustren räknades " + KLU.idx.skapad.slice(8, 10).replace(/^0/, "") + "/" + +KLU.idx.skapad.slice(5, 7) + " " + KLU.idx.skapad.slice(11, 16) + "Z." : "";
    e.className = "karttips" + (pag ? " pagar" : ""); return; }
  const g = Math.round((Date.now() - om.t) / 1000), mm = Math.floor(g / 60) + ":" + p2(g % 60);
  const hamt = om.typ === "hamt", L = hamt ? klHamtLage(om) : null, nm = hamt && BRIS_ENS[om.modell] ? BRIS_ENS[om.modell].namn : "";
  const steg = hamt ? [["bestall", "Beställt"], ["hamtar", om.steg === "hamtar" ? "Trycket hämtas" + (L ? " (" + L.pk + "/" + L.nt + ")" : "") : "Trycket hämtat"], ["raknar", om.steg === "klar" ? "Klustren omräknade" : "Klustren räknas om"], ["klar", "Klart"]]
    : [["bestall", "Beställt"], ["raknar", "Räknas på GitHub"], ["klar", "Klart"]], i = steg.findIndex(s => s[0] === om.steg);
  e.className = "karttips klsteg" + (om.steg === "fel" ? " fel" : om.steg === "klar" ? " ok" : " pagar");
  e.textContent = om.steg === "fel" ? "⚠ Omräkningen: " + om.fel :
    steg.map((s, k) => (k < i ? "✓ " : k === i ? (om.steg === "klar" ? "✓ " : "⏳ ") : "○ ") + s[1]).join("  →  ") +
    (om.steg === "klar" ? " kl " + hm(om.klar) + " – nya kluster visas" + (hamt && om.dtg ? " (" + nm + " " + brisDtgTxt(om.dtg) + ")" : "") + "."
      : " · " + (hamt ? nm + ", " : "") + "beställd " + hm(om.t) + ", gått " + mm + (hamt ? " (hämtningen tar oftast några minuter, omräkningen 2–5 min till)" : " (brukar ta 3–5 min)") + ". Du kan byta flik under tiden.");
}
// 9/12 (Jakob "Kör"): KLU.t = -1 -> fönstrets tydligaste tid (högst silhuett per tid, silh_t). KLU.perTid = klustra bara
// på vald tid (räknas i webbläsaren, klPerTidRakna) - klFonster() ger då ett fönster med de klustren i stället.
// 14/12 (felrapport 18, Jakob "Kör 1"): BRI.T = giltighetstiden som kartan visar just nu (ms). När man byter vy (scenarier <->
// medel), ensemble, uppsättning eller fält letar den nya vyn upp närmaste tid till BRI.T i stället för att börja om
// (scenariovyn: "tydligast", medelvyn: "nu"). KLU.sokT = byt även Period till den som innehåller tiden (sätts vid sådana
// byten, inte när man själv väljer Period).
const brisNarmast = (tider, T, ok) => { let b = -1, bd = Infinity; tider.forEach((t, i) => { if (ok && !ok(i)) return; const d = Math.abs(t - T); if (d < bd) { bd = d; b = i; } }); return b; };
const klTidI = (F, T) => T && T >= F.tider[0] - 3 * 3600e3 && T <= F.tider[F.tider.length - 1] + 3 * 3600e3;
const klBast = F => { const s = F.silh_t; if (!s || !s.length) return 0; let b = 0; s.forEach((v, i) => { if (v > s[b]) b = i; }); return b; };
const klFonsterBas = () => { const st = KLU.idx && KLU.idx.set[KLU.set], F = st ? st.fonster.find(f => f.nr === KLU.f) || null : null;
  if (F && (KLU.t < 0 || KLU.t >= F.tider.length)) KLU.t = klTidI(F, BRI.T) ? brisNarmast(F.tider, BRI.T) : klBast(F); return F; };
const klTkNyck = (s = KLU.set, f = KLU.f, t = KLU.t) => [s, f, t, KLU.idx && KLU.idx.skapad, KLU.metod].join(":");
const klFonster = () => { const F = klFonsterBas(); if (!F || !KLU.perTid) return F; const e = KLU.tk.get(klTkNyck()); return e && e.F ? { ...F, ...e.F } : F; };
// 9/12 (Jakob): kluster där en modell är > 80 % - indelningen speglar då delvis modellskillnad, inte bara väder
function klEnModell(c, F) {
  const mods = (F.modeller || []).filter(m => F.kluster.some(x => (x.per_modell || {})[m])); if (mods.length < 2) return "";
  const [m, k] = Object.entries(c.per_modell || {}).sort((a, b) => b[1] - a[1])[0] || []; if (!m || k / c.n <= 0.8) return "";
  return "<br><span class='klEnMod' title='" + Math.round(k / c.n * 100) + " % av klustrets medlemmar är " + kluNamn(m) + ". Då speglar klustret delvis skillnaden mellan modellerna (t.ex. att " + kluNamn(m) + " har ett utfall de andra saknar, eller mindre spridning) snarare än bara olika väder. Silhuetten blir ofta hög av det.'>⚠ nästan bara " + kluNamn(m) + "</span>";
}
const silTx = x => x.toFixed(2).replace(".", ",");
const KL_SILH_TIPS = "Silhuett: hur väl medlemmarna passar i sitt eget kluster jämfört med det närmaste andra (för varje medlem (b − a) / max(a, b), a = medelavstånd till det egna klustret, b = till närmaste andra; medel över medlemmarna). Siffran går inte att tolka ensam: en ensemble helt utan grupper ger 0,15–0,40 beroende på antal medlemmar och hur spridningen ser ut. Därför jämförs den med slumpade ensembler (slumptestet).";
// 12/12 (A): omdöme i ord. verklig saknas i index räknade före 12/12 -> inget omdöme
function klDom(F) {
  const tips = "Silhuett " + silTx(F.silhuett || 0) + (F.noll && F.noll[F.k] ? "; slumpade ensembler utan grupper ger i medel " + silTx(F.noll[F.k][1]) : "") + (F.p !== undefined ? "; " + Math.round(F.p * 100) + " % av dem delar sig minst lika tydligt" : "") + ". " + KL_SILH_TIPS;
  return { tips, kort: F.k === 1 ? "en huvudutveckling" : F.verklig === undefined ? "" : F.verklig ? "tydliga grupper" : "inga säkra grupper" };
}
async function klBin(F) {
  const st = KLU.idx.set[KLU.set] || {}, fil = (st.nyck || KLU.set) + "_" + F.nr;   // 10/12: <set>[_m|_g]_<fönster>
  // 11/12 (felrapport 7): taggat filnamn (<fil>.<tagg>.bin.gz) hör ihop med just detta index - kan inte skrivas över mitt i en klusterkörning
  const tagg = st.bin || "";   // klVy kopierar metodsetets egen post, så st.bin är rätt tagg
  const k = fil + ":" + (tagg || KLU.idx.skapad || ""); if (KLU.bin.has(k)) return KLU.bin.get(k);
  const r = await fetch(BRIS_MS + "r2/kluster/" + fil + (tagg ? "." + tagg + ".bin.gz" : ".bin.gz?t=" + encodeURIComponent(KLU.idx.skapad || "")), { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error("klusterfil saknas (" + r.status + ")");
  let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const G = klO(KLU.set), n = G.nx * G.ny, nt = F.tider.length, medS = !!F.std && buf.byteLength >= F.kluster.length * nt * n * 4, per = nt * n * (medS ? 4 : 3), ut = [];   // 12/12 (E): fjärde byten = spridning inom klustret
  for (let c = 0; c < F.kluster.length; c++) { const o = c * per; ut.push({ P: new Uint16Array(buf.slice(o, o + nt * n * 2)), F: new Uint8Array(buf, o + nt * n * 2, nt * n), S: medS ? new Uint8Array(buf, o + nt * n * 3, nt * n) : null }); }
  KLU.bin.set(k, ut); if (KLU.bin.size > 12) KLU.bin.delete(KLU.bin.keys().next().value); return ut;
}
// 2/12: kortrader för alla set samtidigt. Klick i en annan rad byter set och väljer fönster/tid närmast samma giltiga tid.
function klNara(st, T) {   // fönster + tidsindex i setet st närmast giltig tid T (inom 9 h)
  let bast = null;
  for (const F of st.fonster) for (const [i, t] of F.tider.entries()) { const d = Math.abs(t - T); if (d <= 9 * 3600e3 && (!bast || d < bast.d)) bast = { F, i, d }; }
  return bast;
}
// 12/12 (Jakob "Kör A-E"): panelen i tre steg. Steg 2 = omdöme i ord (#brisKlDom) + korten; tekniska detaljer under Finjustera (#brisKlInfo).
function klPanel() {
  const ruta = $("brisKlKort"), info = $("brisKlInfo"), dm = $("brisKlDom"), gm = $("brisKlGammal"); if (!ruta) return;
  klStatusRita();
  $("brisPanel").classList.toggle("klLage", KLU.pa); $("brisKlPa").setAttribute("aria-pressed", String(KLU.pa)); $("brisVyMedel").setAttribute("aria-pressed", String(!KLU.pa));
  $("brisSteg2Rub").textContent = KLU.pa ? "Scenarierna" : "Kartan";
  $("brisKlNorm").value = KLU.norm ? "ja" : "nej"; $("brisKlNorm").disabled = KLU.perTid; $("brisKlFarg").value = KLU.farg; $("brisKlVar").value = KLU.var;
  if ($("brisKlOver")) $("brisKlOver").value = KLU.perTid ? "tid" : "fonster";
  // 14/12 (Jakob "Kör 2"): medan en hämtning/omräkning pågår finns ingen knapp - stegraden under kartan visar läget
  const hamtaKn = klPagar() ? "<b>⏳ Hämtning och omräkning pågår – se raden under korten.</b>" : "<button class='sek liten' id='brisKlHamta'>Hämta senaste " + BRIS_ENS[BRI.ens].namn + "-körningen</button>";
  const tom = (txt, knapp) => { ruta.innerHTML = ""; info.textContent = ""; dm.className = "klDom baraKl"; dm.textContent = txt; gm.hidden = !knapp; if (knapp) { gm.innerHTML = knapp + " <span>Klustren räknas om automatiskt när trycket är hämtat (byt Ensemble för att hämta en annan modell).</span>"; if ($("brisKlHamta")) $("brisKlHamta").addEventListener("click", klHamtaSenaste); } };
  if (!KLU.pa) return tom("");
  const I = KLU.idx; if (!I) return tom("Inga kluster räknade än.", hamtaKn);
  // 8/12 (Jakob): bara färska kluster (körning högst 36 h gammal) och fönster som inte passerat
  const farsk = k => I.set[k] && Date.now() - (I.set[k].ref || 0) < 36 * 3600e3 && I.set[k].fonster.some(F => F.tider[F.tider.length - 1] >= Date.now());
  const sv = $("brisKlSet"); sv.textContent = ""; for (const k in KLU_SET) if (farsk(k) && klVar(k) === KLU.var) sv.add(new Option(KLU_SET[k], k));
  if (!farsk(KLU.set) || klVar(KLU.set) !== KLU.var) KLU.set = Object.keys(KLU_SET).find(k => farsk(k) && klVar(k) === KLU.var) || "";
  if (!KLU.set && Object.keys(I.set).some(k => klVar(k) === KLU.var))
    return tom("Inga färska kluster – de senast räknade bygger på " + Object.entries(I.korningar || {}).map(([m, d]) => kluNamn(m) + " " + brisDtgTxt(d)).join(", ") + ", och det är för gammalt.", hamtaKn);
  if (!KLU.set) return tom(KLU.var === "z" ? "Inga 500 hPa-kluster än – 500 hPa hämtas tillsammans med trycket för AIFS och IFS." : "Inga kluster på marktryck än.", hamtaKn);
  sv.value = KLU.set;
  const st = I.set[KLU.set], fv = $("brisKlF"); fv.textContent = "";
  // 8/12 (Jakob): datum i listan, så det syns vilka dagar fönstret gäller (och om körningen är gammal)
  const dag = t => { const d = new Date(t); return ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1); };
  const fonst = st.fonster.filter(F => F.tider[F.tider.length - 1] >= Date.now());
  for (const F of fonst) fv.add(new Option(KLU_F[F.nr] + ": " + dag(F.tider[0]) + "–" + dag(F.tider[F.tider.length - 1]), String(F.nr)));
  if (KLU.sokT && BRI.T) { const hit = fonst.find(F => klTidI(F, BRI.T)); if (hit && hit.nr !== KLU.f) { KLU.f = hit.nr; KLU.t = -1; lagra("mt:klF", String(KLU.f)); } } KLU.sokT = false;   // 14/12: perioden som innehåller kartans tid
  if (!fonst.some(F => F.nr === KLU.f)) KLU.f = fonst.length ? fonst[0].nr : 1; fv.value = String(KLU.f);
  const F = klFonster(); if (!F) return tom("Inget fönster att visa.");
  if (KLU.val >= F.kluster.length) KLU.val = 0;
  // 9/12 (Jakob): ★ = tiden där fönstrets kluster skiljer sig tydligast (där öppnar vyn)
  const tv = $("brisKlT"); tv.textContent = ""; const K0 = { ref: st.ref }, bi = klBast(F);
  for (const [i, t] of F.tider.entries()) tv.add(new Option(brisTidTxt(K0, t) + (F.silh_t && i === bi ? " ★ tydligast" : ""), String(i))); tv.value = String(KLU.t);
  let tkE = KLU.perTid ? KLU.tk.get(klTkNyck()) : null; if (KLU.perTid && !tkE) { klPerTidRakna(); tkE = KLU.tk.get(klTkNyck()); }
  const bok = "ABCDE", T = F.tider[KLU.t];
  const radNamn = s => klBas(s) === "alla" ? (s === "allaz" ? "AIFS+IFS" : "Alla modeller") : kluNamn(klBas(s));
  let h = "";
  for (const s in KLU_SET) {
    const S = I.set[s]; if (!S || klVar(s) !== KLU.var || !farsk(s)) continue;   // 9/12 (Jakob): gamla kluster (> 36 h eller passerade fönster) visas inte
    const egen = s === KLU.set, n = egen ? { F, i: KLU.t, d: 0 } : klNara(S, T);   // egen rad: F kan vara "vald tid"-klustren
    // 9/12 (Jakob): klustra på vald tid gäller alla rader - varje set klustras vid sin tid närmast vald tid
    if (n && !egen && KLU.perTid) { const e = KLU.tk.get(klTkNyck(s, n.F.nr, n.i)); if (e && e.F) n.F = { ...n.F, ...e.F }; else if (!e) klPerTidRakna(s, n.F.nr, n.i); }
    h += "<div class='klRad" + (egen ? " vald" : "") + "'><div class='klRadNamn'><b>" + radNamn(s) + "</b>";
    if (!n) { h += "<br><span class='dim'>ingen tid nära</span></div></div>"; continue; }
    { const rd = new Date(S.ref || 0); h += "<br><span class='dim'>körning " + ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][rd.getUTCDay()] + " " + String(rd.getUTCHours()).padStart(2, "0") + "Z</span>"; }   // 9/12: vilken körning klustret bygger på
    const d = klDom(n.F);
    h += "<br><span class='dim'>" + (n.F.perTid ? "bara vald tid" : KLU_F[n.F.nr]) + (n.d ? " · " + (n.F.tider[n.i] > T ? "+" : "−") + Math.round(n.d / 3600e3) + " h" : "") + "</span>" +
      (d.kort && n.F.k > 1 ? "<br><span class='klOmd " + (n.F.verklig ? "ja" : "nej") + "' title='" + d.tips + "'>" + (n.F.verklig ? "✓ " : "≈ ") + d.kort + "</span>" : "") + "</div>";
    h += n.F.k === 1 ? "<button class='klKort" + (egen ? " vald" : "") + "' data-s='" + s + "' data-f='" + n.F.nr + "' data-i='" + n.i + "' data-j='0'><b>En huvudutveckling</b><br><span class='dim'>går inte att dela i grupper</span></button>" :
      n.F.kluster.map((c, j) => "<button class='klKort" + (egen && j === KLU.val ? " vald" : "") + "' data-s='" + s + "' data-f='" + n.F.nr + "' data-i='" + n.i + "' data-j='" + j + "' style='border-left:6px solid " + KLF[j] + "'><b><span style='color:" + KLF[j] + "'>●</span> " + bok[j] + " · " + Math.round(c.andel * 100) + " %</b> <span class='dim'" + (c.silh !== undefined ? " title='" + c.n + " medlemmar, silhuett " + silTx(c.silh) + " för just de medlemmarna'" : "") + ">(" + c.n + ")</span><br><span class='dim' title='Representanten = medlemmen närmast klustrets mitt; det är den som ritas som isobarer'>★ " + kluNamn(c.rep[0]) + " medlem " + c.rep[1] + "</span>" +
        // 9/12 (Jakob): flera modeller - hur många av varje modells medlemmar som hamnat i klustret (antal av modellens totalt)
        (klBas(s) === "alla" ? "<br><span class='klPerModell'>" + Object.entries(c.per_modell).map(([m, k]) => { const tot = n.F.kluster.reduce((a, x) => a + ((x.per_modell || {})[m] || 0), 0);
          return "<b>" + kluNamn(m) + "</b> " + k + "/" + tot + " (" + Math.round(k / Math.max(1, tot) * 100) + " %)"; }).join(" · ") + "</span>" + klEnModell(c, n.F) : "") + "</button>").join("");
    h += "</div>";
  }
  ruta.innerHTML = h;
  ruta.querySelectorAll(".klKort[data-s]").forEach(b => b.addEventListener("click", () => {
    KLU.set = b.dataset.s; KLU.f = +b.dataset.f; KLU.t = +b.dataset.i; KLU.val = +b.dataset.j; lagra("mt:klSet", KLU.set); lagra("mt:klF", String(KLU.f)); klPanel(); brisRita(); if (FRI.oppen) friVisa(); }));
  const kor = Object.entries(I.korningar).filter(([m]) => F.modeller.includes(m)).map(([m, d]) => kluNamn(m) + " " + brisDtgTxt(d)).join(", ");
  const kk = F.kluster[KLU.val] || F.kluster[0];
  // omdömet i ord (A): verkliga grupper eller en huvudutveckling med spridning
  const fore = radNamn(KLU.set) + ", " + (F.perTid ? "bara " + brisTidTxt(K0, T) : KLU_F[F.nr]) + ": ";
  const vantar = KLU.perTid && !F.perTid;
  dm.className = "klDom baraKl" + (vantar || F.k === 1 || F.verklig === undefined ? "" : F.verklig ? " ja" : " nej");
  dm.textContent = fore + (vantar ? (tkE && tkE.fel ? "klustringen på vald tid gick inte (" + tkE.fel + ") – visar fönstrets kluster." : "klustrar på vald tid …") :
    F.k === 1 ? "en huvudutveckling – medlemmarna går inte att dela i tillräckligt stora grupper." :
    F.verklig === undefined ? F.k + " kluster. Omdömet (verkliga grupper eller inte) kommer med nästa klusterräkning." :
    F.verklig ? F.k + " skilda scenarier (" + F.kluster.map((c, j) => bok[j] + " " + Math.round(c.andel * 100) + " %").join(", ") + "). Delningen är tydligare än i " + Math.min(99, Math.round((1 - F.p) * 100)) + " % av slumpade ensembler utan grupper, så grupperna är troligen verkliga." :
    "en huvudutveckling med spridning – inga säkra grupper. En ensemble helt utan grupper delar sig lika tydligt i ungefär " + Math.round(F.p * 100) + " % av fallen. Korten visar ytterligheterna i spridningen, inte skilda scenarier.");
  // 8/12 (Jakob): klustren räknas på senast HÄMTADE körningar - säg till när de är gamla
  const aldst = Math.max(...Object.entries(I.korningar).filter(([m]) => F.modeller.includes(m)).map(([m, d]) => d ? dtgDatum(d).getTime() : 0));
  gm.hidden = !(aldst && Date.now() - aldst > 30 * 3600e3);
  if (!gm.hidden) { gm.innerHTML = "⚠ Klustren bygger på gamla körningar (" + kor + "). " + hamtaKn + " <span>Klustren räknas om automatiskt efteråt.</span>"; if ($("brisKlHamta")) $("brisKlHamta").addEventListener("click", klHamtaSenaste); }
  const nyck = (st.nyck || KLU.set);
  info.textContent = KLU_SET[KLU.set] + ", jämför " + KLU_METOD[KLU.metod][1] + (KLU.metodSaknas && KLU.metod !== "tryck" && !nyck.includes(KLU_METOD[KLU.metod][0]) ? " (inte räknat än för det här valet – visar värden; tryck Räkna om)" : "") +
    (KLU.perTid ? "" : KLU.norm ? (/_t$/.test(nyck) ? ", alla tider väger lika" : ", alla tider lika är inte räknat än (kommer med nästa klusterräkning)") : "") + ". " +
    KLU_F[F.nr] + " (+" + F.fran + "–" + F.till + " h" + (klBas(KLU.set) === "alla" ? " från nyaste körningen" : "") + "), " + F.tider.length + " tider, " + F.medl + " medlemmar, " + F.eof + " EOF. " + klDom(F).tips +
    (F.noll ? " Per antal kluster (silhuett / slumpens medel): " + Object.entries(F.noll).map(([k, v]) => k + ": " + silTx(v[0]) + " / " + silTx(v[1])).join(", ") + "." : "") +
    (F.perTid ? " Klustrat bara på fälten vid vald tid (räknat i webbläsaren), inte på utvecklingen i fönstret." : " Klustren bygger på hela fönstrets utveckling, så medlemmarna i ett kluster kan se olika ut vid en enskild tid.") +
    " Kartan: " + (F.k === 1 ? "medlemmen närmast mitten" : "kluster " + bok[KLU.val] + ", " + kluNamn(kk.rep[0]) + " medlem " + kk.rep[1] + " (närmast klustrets mitt)") + ". Körningar: " + kor + ". Räknat " + (I.skapad || "").slice(11, 16) + "Z." + (KLU.var === "z" ? " 500 hPa över ett större område (ca 15°V–40°O, 50–75°N), isohypser var 4 dam." : "") +
    (F.modeller.includes("bris") && F.nr === 1 ? " Obs: Bris har nästan ingen spridning dag 2–3 (alla medlemmar startar lika), så Bris-kluster i det fönstret säger lite." : "");
}
// 12/12: gul rad "gamla körningar" -> beställ tryck för vald ensembles senaste körning (klustren räknas om efter hämtningen)
async function klHamtaSenaste() {
  if (klPagar()) return;
  if (BRI.ens === "bris") { const sen = BRI.status && BRI.status.senaste; if (!sen) { $("brisHamtInfo").textContent = "Hittar ingen ny Bris-körning hos met.no just nu."; $("brisHamtDet").open = true; return; } BRI.dtg = sen; } else BRI.dtg = "";
  const sk = $("brisKor"); sk.value = BRI.dtg; if (sk.value !== BRI.dtg) { sk.add(new Option(brisDtgTxt(BRI.dtg), BRI.dtg)); sk.value = BRI.dtg; }
  BRI.i = null; BRI.nyckel = ""; brisFyllTider(); brisHamtRad(); $("brisHamtDet").open = true;
  await brisBestall("p"); brisHamtRad(); klStatusRita();
}

// 2/12: frimärkskartor – alla medlemmar små bredvid varandra (marktryck, 4 hPa). Filerna <modell>/<dtg>/s_<i>.bin.gz skrivs av kluster.py.
let FRI = { oppen: false, bin: new Map() };
async function friFil(m, dtg, i, pre = "s") {
  const k = pre + m + dtg + ":" + i; if (FRI.bin.has(k)) return FRI.bin.get(k);
  const r = await fetch(BRIS_MS + "r2/" + m + "/" + dtg + "/" + pre + "_" + i + ".bin.gz", { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(kluNamn(m) + ": frimärken saknas (" + r.status + ")");
  let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const u = new Uint16Array(buf); FRI.bin.set(k, u); if (FRI.bin.size > 40) FRI.bin.delete(FRI.bin.keys().next().value); return u;
}
function friStang() { FRI.oppen = false; const d = $("brisFrim"); if (d) d.hidden = true; }
// Vilka medlemmar och vilken tid: i klusterläge setets modeller vid klustertiden, annars vald ensemble vid vald tid.
// var = "p" (marktryck, KL) eller "z" (500 hPa, K5). Används av frimärkena och lågtrycken.
async function friUrval(v) {
  if (!KLU.idx) await klLasIndex(); const I = KLU.idx, fk = v === "z" ? "frimarkenz" : "frimarken";
  if (!I || !I[fk]) return { fel: v === "z" ? "Inga 500 hPa-fält än – hämta tryck för AIFS/IFS." : "Inga medlemsfält än – de skapas när klustren räknas (tryck Räkna om eller hämta tryck)." };
  let mods, T, grupp = null, F = null;
  // 14/12 (felrapport 16, Jakob "Kör 1"): klustertillhörigheten gäller MEDLEMMEN, inte variabeln - förut tappades den när
  // klustren var räknade på 500 hPa och prickarna/frimärkena visar marktryck (eller tvärtom). Nu följer den alltid med.
  if (KLU.pa && klFonster()) { F = klFonster(); T = F.tider[KLU.t]; mods = F.modeller.filter(m => I[fk][m]); if (!mods.length) mods = Object.keys(I[fk]);
    grupp = {}; F.kluster.forEach((c, j) => { for (const [m, l] of Object.entries(c.vilka || {})) for (const q of l) grupp[m + q] = j; }); if (!Object.keys(grupp).length) grupp = null; }
  else { const K = brisK(); if (!K || BRI.i === null) return { fel: "Välj en hämtad tid först." }; T = K.tider[BRI.i]; mods = [BRI.ens];
    const fm = I[fk][BRI.ens]; if (!fm || fm.dtg !== BRI.dtg) return { fel: (v === "z" && BRI.ens === "bris" ? "Bris har inget 500 hPa." : "Medlemsfält finns bara för den körning som senast klustrades" + (fm ? " (" + BRIS_ENS[BRI.ens].namn + " " + brisDtgTxt(fm.dtg) + ")" : "") + ".") }; }
  mods = mods.filter(m => I[fk][m]);
  const G = v === "z" ? I.rutnat5 : I.rutnat, o = { x0: G.x0, y0: G.y0, s: G.s, nx: G.nx, ny: G.ny, y1: G.y0 + (G.ny - 1) * G.s };
  return { I, fk, pre: v === "z" ? "z" : "s", mods, T, grupp, F, o, n: G.nx * G.ny };
}
async function friMedl(U, T) {   // alla medlemmars fält vid giltig tid T -> [{m, q, u}] + fel
  const ut = [], fel = [];
  for (const m of U.mods) {
    const fm = U.I[U.fk][m], i = fm.tider.indexOf(T);
    if (i < 0 || !fm.i.includes(i)) { fel.push(kluNamn(m) + ": ingen hämtad tid " + brisTidTxt({ ref: fm.ref }, T)); continue; }
    let u; try { u = await friFil(m, fm.dtg, i, U.pre); } catch (e) { fel.push(e.message); continue; }
    const nm = Math.floor(u.length / U.n); for (let q = 0; q < nm; q++) ut.push({ m, q, ref: fm.ref, u: u.subarray(q * U.n, (q + 1) * U.n) });
  }
  return { ut, fel };
}
const KLF = ["#7c3aed", "#0891b2", "#d97706", "#16a34a", "#db2777"];
async function friVisa() {
  const d = $("brisFrim"), rut = $("brisFrimRut"), rub = $("brisFrimRub"); FRI.oppen = true; d.hidden = false; rut.innerHTML = ""; rut.classList.remove("frim5"); if ($("frimKontroll")) $("frimKontroll").hidden = true; rub.textContent = "Hämtar …";
  const v = KLU.pa ? KLU.var : "p", U = await friUrval(v); if (U.fel) { rub.textContent = U.fel; return; }
  const { o, n, F, grupp, T } = U, bok = "ABCDE";
  const vbx = (o.x0 - o.s / 2) + " " + (KY - 1 - o.y1 - o.s / 2) + " " + (o.nx * o.s) + " " + (o.ny * o.s);
  if (!$("frimKustDef")) { const d = ["kKust", "kKustEU"].flatMap(id => [...($(id) ? $(id).querySelectorAll("path") : [])]).filter(q => q.getAttribute("d"));   // egen kopia med inline-stil (CSS #karta … når inte <use>-klonerna)
    const ns = "http://www.w3.org/2000/svg", sv = document.createElementNS(ns, "svg"); sv.setAttribute("width", 0); sv.setAttribute("height", 0); sv.style.position = "absolute";
    const g = document.createElementNS(ns, "g"); g.id = "frimKustDef";
    for (const q of d) { const p = document.createElementNS(ns, "path"); p.setAttribute("d", q.getAttribute("d")); p.setAttribute("style", "fill:none;stroke:" + (/grans/.test(q.getAttribute("class") || "") ? "#cbd5e1" : "#94a3b8") + ";stroke-width:1px"); p.setAttribute("vector-effect", "non-scaling-stroke"); g.appendChild(p); }
    const df = document.createElementNS(ns, "defs"); df.appendChild(g); sv.appendChild(df); document.body.appendChild(sv); }
  const { ut, fel } = await friMedl(U, T); if (!FRI.oppen) return;
  const lista = ut.map(x => ({ ...x, j: grupp ? grupp[x.m + x.q] : null }));
  // 9/12 (Jakob "Kör"): inom varje kluster mest typisk först (närmast klustrets mitt över fönstret = "ordning";
  // saknas den: avstånd till klustrets medel vid den visade tiden)
  const rang = new Map();
  if (F && grupp) F.kluster.forEach((c, j) => { if (c.ordning) c.ordning.forEach(([m, q], r) => rang.set(m + q, r)); else {
    const med = lista.filter(x => x.j === j); if (!med.length) return; const mv = new Float32Array(n);
    for (const x of med) for (let k = 0; k < n; k++) mv[k] += (x.u[k] === 65535 ? 0 : x.u[k]) / med.length;
    for (const x of med) { let d = 0; for (let k = 0; k < n; k++) if (x.u[k] !== 65535) d += (x.u[k] - mv[k]) ** 2; rang.set(x.m + x.q, d); } } });
  // 10/12 (Jakob "Kör"): frimärkena för de andra jämförelserna (värden/mönster/gradient) under, samma fönster.
  // Isolinjerna räknas en gång per medlem.
  const steg = 4, bitar = new Map(), bok2 = "ABCDE";
  const fig = (x, j, repS) => {
    let b = bitar.get(x.m + x.q);
    if (!b) { const f0 = new Float32Array(n); for (let k = 0; k < n; k++) f0[k] = x.u[k] === 65535 ? NaN : x.u[k] * 0.1;
      const f = typeof qffJamna === "function" ? qffJamna(f0, o) : f0; let mn = Infinity, mx = -Infinity; for (const w of f) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
      let p = ""; for (let w = Math.ceil(mn / steg) * steg; w <= mx; w += steg) { const dd = isoSegment(f, o, w); if (!dd) continue;
        const fa = v === "z" ? (w < 528 ? "#1d4ed8" : w > 552 ? "#b91c1c" : "#1e293b") : (w < 1000 ? "#b91c1c" : "#1e293b"), tj = v === "z" ? w === 528 || w === 552 : w % 20 === 0;
        p += "<path d='" + dd + "' fill='none' stroke='" + fa + "' stroke-width='" + (tj ? 1.6 : 0.9) + "' vector-effect='non-scaling-stroke'/>"; }
      b = { p, mn }; bitar.set(x.m + x.q, b); }
    const fa = j !== null && j !== undefined ? KLF[j] : "#cbd5e1";
    return "<figure class='frim' style='border-color:" + fa + "'><svg viewBox='" + vbx + "' preserveAspectRatio='xMidYMid meet'><use href='#frimKustDef'/>" + b.p + "</svg><figcaption>" +
      (j !== null && j !== undefined ? "<b style='color:" + fa + "'>" + bok2[j] + "</b> " : "") + kluNamn(x.m) + " " + x.q + (repS.has(x.m + x.q) ? " ★" : "") + " <span class='dim'>" + (v === "z" ? "" : "min " + Math.round(b.mn)) + "</span></figcaption></figure>";
  };
  const sektion = (F_, gr_, rang_) => {
    const L = ut.map(x => ({ ...x, j: gr_ ? gr_[x.m + x.q] : null }));
    L.sort((a, b) => (a.j ?? 9) - (b.j ?? 9) || (rang_.get(a.m + a.q) ?? 1e12) - (rang_.get(b.m + b.q) ?? 1e12) || a.m.localeCompare(b.m) || a.q - b.q);
    const repS = new Set(F_ && gr_ ? F_.kluster.map(c => c.rep[0] + c.rep[1]) : []);
    return L.map(x => fig(x, x.j, repS)).join("");
  };
  const sekRub = (namn, F_) => "<div class='frimSek'><b>Jämför " + namn + "</b> · " + (F_.k === 1 ? "en huvudutveckling" : F_.kluster.map((c, j) => "<span style='color:" + KLF[j] + "'>●</span> " + bok2[j] + " " + c.n).join(" · ")) + " · silh. " + F_.silhuett.toFixed(2).replace(".", ",") + "</div>";
  const andra = [];
  if (F && grupp && !F.perTid && KLU.raw) for (const met in KLU_METOD) { if (met === KLU.metod) continue;
    const S2 = KLU.raw.set[KLU.set + KLU_METOD[met][0]], F2 = S2 && S2.fonster.find(f => f.nr === F.nr); if (!F2) continue;
    const g2 = {}, r2 = new Map(); F2.kluster.forEach((c, j) => { for (const [m, l] of Object.entries(c.vilka || {})) for (const q of l) g2[m + q] = j; (c.ordning || []).forEach(([m, q], r) => r2.set(m + q, r)); });
    andra.push([met, F2, g2, r2]); }
  let html = fel.map(f => "<div class='frimFel'>" + f + "</div>").join("");
  if (andra.length) html += sekRub(KLU_METOD[KLU.metod][1] + " (vald)", F);
  html += sektion(F, grupp, rang);
  for (const [met, F2, g2, r2] of andra) html += sekRub(KLU_METOD[met][1], F2) + sektion(F2, g2, r2);
  rut.innerHTML = html;
  rub.textContent = lista.length + " medlemmar · " + U.mods.map(kluNamn).join(" + ") + " · " + brisTidTxt({ ref: (lista[0] || {}).ref || T }, T) +
    (v === "z" ? " · 500 hPa, isohypser var 4 dam (blå under 528, röda över 552)" : " · isobarer var 4 hPa (röda under 1000)") + (grupp ? " · ram = kluster, ★ = klustrets representant, mest typiska medlemmarna först i varje kluster" + (F.perTid ? " · klustrat på vald tid" : "") + (andra.length ? " · under: samma medlemmar klustrade efter " + andra.map(a => KLU_METOD[a[0]][1]).join(" och ") : "") : "");
}

// ---------- 2/12: LÅGTRYCK (A: centra från alla medlemmar, B: spår + sannolikhet inom 300 km under 24 h) ----------
// Räknas i webbläsaren från frimärksfilerna (marktryck, 40 km-rutnätet). Likt ECMWF:s cyklonprodukter men enklare:
// lågtryck = lokalt minimum som är lägst inom ca 240 km och minst 1,5 hPa under sin omgivning; spår = närmaste
// lågtryck 6 h senare inom 700 km (högst ~115 km/h).
const LT = { nyck: "", lage: ["av", "centra", "spar"].includes(lasa("mt:ltLage")) ? lasa("mt:ltLage") : "av", gr: +(lasa("mt:ltGr") || 0) || 0, tok: 0 };
const LT_F = [[970, "#581c87"], [980, "#b91c1c"], [990, "#f97316"], [1000, "#eab308"], [9999, "#64748b"]];
const ltFarg = v => (LT_F.find(([g]) => v < g) || LT_F[4])[1];
const LT_SP = [[5, "#fef3c7"], [10, "#fde68a"], [20, "#fbbf24"], [40, "#f97316"], [60, "#dc2626"], [80, "#7f1d1d"]];   // % medlemmar
function ltHitta(u, o) {
  const n = o.nx * o.ny, f0 = new Float32Array(n); for (let j = 0; j < n; j++) f0[j] = u[j] === 65535 ? NaN : u[j] * 0.1;
  const f = typeof qffJamna === "function" ? qffJamna(f0, o) : f0, R = 6, ut = [];
  for (let y = 2; y < o.ny - 2; y++) for (let x = 2; x < o.nx - 2; x++) {
    const v = f[y * o.nx + x]; if (!isFinite(v)) continue; let ok = true, sum = 0, ant = 0;
    for (let dy = -R; dy <= R && ok; dy++) { const yy = y + dy; if (yy < 0 || yy >= o.ny) continue;
      for (let dx = -R; dx <= R; dx++) { const xx = x + dx, r2 = dx * dx + dy * dy; if (xx < 0 || xx >= o.nx || r2 > R * R || !r2) continue; const w = f[yy * o.nx + xx]; if (!isFinite(w)) continue;
        if (w < v || (w === v && (dy < 0 || (dy === 0 && dx < 0)))) { ok = false; break; } if (r2 >= (R - 1) * (R - 1)) { sum += w; ant++; } } }
    if (!ok || !ant || sum / ant - v < 1.5) continue;
    // finjustera läget med en parabel i x och y
    const fv = (a, b) => f[b * o.nx + a], px = fv(x - 1, y) - 2 * v + fv(x + 1, y), py = fv(x, y - 1) - 2 * v + fv(x, y + 1);
    const ddx = px > 0 ? Math.max(-0.5, Math.min(0.5, (fv(x - 1, y) - fv(x + 1, y)) / (2 * px))) : 0, ddy = py > 0 ? Math.max(-0.5, Math.min(0.5, (fv(x, y - 1) - fv(x, y + 1)) / (2 * py))) : 0;
    ut.push({ X: o.x0 + (x + ddx) * o.s, Y: o.y0 + (y + ddy) * o.s, v: f0[y * o.nx + x] < v ? f0[y * o.nx + x] : v });
  }
  return ut;
}
function ltSpar(lag) {   // lag[k] = lågtryck vid tid k (en medlem) -> spår [[{X,Y,v,k}...]]
  const spar = [], MAX = 700 / 2.5;
  let aktiva = [];
  for (let k = 0; k < lag.length; k++) {
    const kvar = (lag[k] || []).map(p => ({ ...p, k })), nya = [];
    for (const s of aktiva.sort((a, b) => a[a.length - 1].v - b[b.length - 1].v)) {
      const sist = s[s.length - 1]; let bi = -1, bd = Infinity;
      kvar.forEach((p, j) => { const d = Math.hypot(p.X - sist.X, p.Y - sist.Y) + Math.abs(p.v - sist.v) * 8; if (Math.hypot(p.X - sist.X, p.Y - sist.Y) <= MAX && d < bd) { bd = d; bi = j; } });
      if (bi >= 0) { s.push(kvar[bi]); kvar.splice(bi, 1); nya.push(s); } else spar.push(s);
    }
    for (const p of kvar) nya.push([p]);
    aktiva = nya;
  }
  return spar.concat(aktiva);
}
// 9/12 (Jakob): prickens storlek efter trycket - djupare lågtryck större (1005 hPa 0,6 ... 960 hPa 1,7 gånger)
const ltStorlek = v => Math.max(0.6, Math.min(1.7, 0.6 + (1005 - v) / 41));
// 9/12 (Jakob "Kör"): hovra på en lågtryckspricka = modell, medlem, tryck, kluster; tryck = isobarerna från den medlemmens fält (Esc / ★ Representanten = tillbaka)
function klMedlNyck() { const v = KLU.visaMedlem; return v ? v.m + v.q : ""; }
function klMedlAktuell() {   // nollställs när kluster, fönster, tid eller set byts
  const v = KLU.visaMedlem; if (!v) return null;
  if (!KLU.pa || v.set !== KLU.set || v.f !== KLU.f || v.t !== KLU.t || v.val !== KLU.val) { KLU.visaMedlem = null; return null; } return v;
}
function ltPrickData(c, m, q, v, j, fs) {
  c.setAttribute("class", "ltPkt"); c.dataset.m = m; c.dataset.q = q; c.dataset.v = v.toFixed(1); if (j !== null && j !== undefined) c.dataset.j = j;
  c.style.pointerEvents = "visiblePainted"; c.style.cursor = KLU.pa ? "pointer" : "help";
  const vm = KLU.pa && klMedlAktuell(); if (vm && vm.m === m && vm.q === q) { c.setAttribute("stroke", "#000"); c.setAttribute("stroke-width", fs * 0.4); }
  return c;
}
function ltTipsText(d) {
  const F = KLU.pa && klFonster(), j = d.j !== undefined ? +d.j : null, kk = F && j !== null ? F.kluster[j] : null, q = +d.q;
  const rep = kk && kk.rep[0] === d.m && kk.rep[1] === q;
  return "<b>" + kluNamn(d.m) + " medlem " + q + "</b> · " + Math.round(+d.v) + " hPa" + (kk ? "<br>kluster <span style='color:" + KLF[j] + "'>●</span> " + "ABCDE"[j] + (rep ? " (★ representant)" : "") : "") +
    (KLU.pa && F ? "<br><span style='opacity:.8'>" + (KLU.visaMedlem && KLU.visaMedlem.m === d.m && KLU.visaMedlem.q === q ? "isobarerna visar den här medlemmen" : "tryck = visa den här medlemmens " + (klVar(KLU.set) === "z" ? "500 hPa" : "tryck")) + "</span>" : "");
}
function ltTips(e) {
  const c = e.target && e.target.closest ? e.target.closest(".ltPkt") : null; if (!c) return false;
  visaKTips(ltTipsText(c.dataset), e.clientX + 14, e.clientY + 14, true); return true;
}
function ltKlick(e, mal) {
  const c = mal && mal.closest ? mal.closest(".ltPkt") : null; if (!c || !KLU.pa || !klFonster()) return false;
  const m = c.dataset.m, q = +c.dataset.q, F = klFonster(), kk = F.kluster[KLU.val] || F.kluster[0];
  if (kk.rep[0] === m && kk.rep[1] === q) KLU.visaMedlem = null;   // representanten = vanliga vyn
  else KLU.visaMedlem = { m, q, set: KLU.set, f: KLU.f, t: KLU.t, val: KLU.val };
  visaKTips(ltTipsText(c.dataset), e.clientX + 14, e.clientY + 14, true);   // uppdaterad text (även mobil)
  brisRita(); return true;
}
function klRepTillbaka() { if (!KLU.visaMedlem) return false; KLU.visaMedlem = null; brisRita(); $("kTips").hidden = true; return true; }
// Medlemmens eget fält (marktryck eller 500 hPa) vid klustertiden -> { f (hPa/dam), o } eller fel
async function klMedlFalt(v) {
  const I = KLU.idx, F = klFonster(), T = F.tider[KLU.t], z = klVar(KLU.set) === "z";
  let fm, pre, G;
  if (z) { fm = I.frimarkenz && I.frimarkenz[v.m]; pre = "z"; G = I.rutnat5; }
  else if (I.frimarkenq && I.frimarkenq[v.m] && I.rutnat5) { fm = I.frimarkenq[v.m]; pre = "q"; G = I.rutnat5; }
  else { fm = I.frimarken && I.frimarken[v.m]; pre = "s"; G = I.rutnat; }
  if (!fm || !G) throw new Error(z && v.m === "bris" ? "Bris har inget 500 hPa" : kluNamn(v.m) + ": medlemsfält saknas");
  const i = fm.tider.indexOf(T); if (i < 0 || !fm.i.includes(i)) throw new Error(kluNamn(v.m) + ": ingen hämtad tid " + brisTidTxt({ ref: fm.ref }, T));
  const o = { x0: G.x0, y0: G.y0, s: G.s, nx: G.nx, ny: G.ny, y1: G.y0 + (G.ny - 1) * G.s }, n = o.nx * o.ny;
  const u = await friFil(v.m, fm.dtg, i, pre); if ((v.q + 1) * n > u.length) throw new Error(kluNamn(v.m) + " medlem " + v.q + " finns inte i filen");
  const f = new Float32Array(n); for (let j = 0; j < n; j++) { const w = u[v.q * n + j]; f[j] = w === 65535 ? NaN : w * 0.1; }
  return { f, o };
}
async function ltRita() {
  const g = $("kBrisL"); if (!g) return; const tok = ++LT.tok;
  const info = $("brisLtInfo");
  if (LT.lage === "av" || !brisPa()) { g.textContent = ""; if (info) info.textContent = ""; return; }
  const U = await friUrval("p"); if (tok !== LT.tok) return;
  if (U.fel) { g.textContent = ""; info.textContent = "Lågtryck: " + U.fel; return; }
  const { T, grupp } = U, fs = vb.w / 160, gr = LT.gr || 9999, I = U.I;
  // AIFS/IFS: marktryck på det stora K5-rutnätet (lågtrycken kommer från Atlanten); Bris: Skandinavien-rutnätet
  const G5 = I.rutnat5, o5 = G5 && { x0: G5.x0, y0: G5.y0, s: G5.s, nx: G5.nx, ny: G5.ny, y1: G5.y0 + (G5.ny - 1) * G5.s };
  const kalla = U.mods.map(m => I.frimarkenq && I.frimarkenq[m] && o5 ? { m, fm: I.frimarkenq[m], pre: "q", o: o5 } : { m, fm: I[U.fk][m], pre: "s", o: U.o });
  const o = kalla.some(k => k.pre === "q") ? o5 : U.o;
  const nyck = [LT.lage, LT.gr, T, U.mods.join(), grupp ? KLU.set + KLU.f + "k" + KLU.val : "", Math.round(vb.w), klMedlNyck(), (klFonster() || {}).perTid ? "pt" + KLU.t : ""].join(":"); if (nyck === LT.nyck && g.childNodes.length) return; LT.nyck = nyck;
  const tider = LT.lage === "centra" ? [T] : [-12, -6, 0, 6, 12].map(h => T + h * 3600e3);
  info.textContent = "Lågtryck: hämtar " + tider.length + " tider …";
  const per = new Map(), fel = [];   // nyckel m+q -> [lag per tid]
  for (const [k, t] of tider.entries()) for (const K of kalla) {
    const i = K.fm.tider.indexOf(t); if (i < 0 || !K.fm.i.includes(i)) { fel.push(kluNamn(K.m) + ": ingen tid " + brisTidTxt({ ref: K.fm.ref }, t)); continue; }
    let u; try { u = await friFil(K.m, K.fm.dtg, i, K.pre); } catch (e) { fel.push(e.message); continue; } if (tok !== LT.tok) return;
    const nn = K.o.nx * K.o.ny, nm = Math.floor(u.length / nn);
    for (let q = 0; q < nm; q++) { const key = K.m + "|" + q; if (!per.has(key)) per.set(key, { m: K.m, q, lag: [] }); per.get(key).lag[k] = ltHitta(u.subarray(q * nn, (q + 1) * nn), K.o); } }
  g.textContent = ""; const antMedl = per.size; let antLag = 0;
  if (!antMedl) { info.textContent = "Lågtryck: " + ([...new Set(fel)].join("; ") || "inga medlemmar"); return; }
  const Y = yy => KY - 1 - yy;
  // 9/12 (Jakob): med kluster - storleken säger om pricken hör till det visade klustret (stor) eller inte (liten);
  // ringens färg visar djupet. Det visade klustrets prickar ritas överst.
  const ltR = (j, v, k) => j !== null && j !== undefined ? fs * k * (j === KLU.val ? 1.25 : 0.65) : fs * k * ltStorlek(v), overst = [];
  if (LT.lage === "centra") {
    for (const { m, q, lag } of per.values()) for (const p of lag[0] || []) { if (p.v >= gr) continue; antLag++;
      const j = grupp ? grupp[m + q] : null;
      const kl = j !== null && j !== undefined;   // 9/12 (Jakob): med kluster = fyllning i klustrets färg, ring = trycket
      const c = ltPrickData(el("circle", { cx: p.X, cy: Y(p.Y), r: ltR(j, p.v, 1), fill: kl ? KLF[j] : ltFarg(p.v), "fill-opacity": kl && j !== KLU.val ? 0.6 : 0.85, stroke: kl ? ltFarg(p.v) : "#fff", "stroke-width": kl ? fs * (j === KLU.val ? 0.3 : 0.2) : fs * 0.15 }), m, q, p.v, j, fs);
      if (kl && j === KLU.val) overst.push(c); else g.appendChild(c); }
    for (const c of overst) g.appendChild(c);
    info.innerHTML = "Lågtryckscentra: " + antLag + " st från " + antMedl + " medlemmar" + (kalla.some(k => k.pre === "q") ? " (AIFS/IFS över ett större område än Bris)" : "") + (LT.gr ? " (bara under " + LT.gr + " hPa)" : "") + ". Färg = centrumtryck: " +
      LT_F.map(([v, c], k) => "<span class='ltPrick' style='background:" + c + "'></span>" + (k === 0 ? "&lt;970" : k === 4 ? "≥1000" : LT_F[k - 1][0] + "–" + v)).join(" ") + (grupp ? ". Med kluster: fyllning = kluster, ring = trycket (färgerna ovan), stor prick = med i det visade klustret, liten = övriga." : ".");
  } else {
    // spår per medlem, sannolikhet = andel medlemmar med ett lågtryck (under gränsen) inom 300 km någon gång under de 24 h
    const n = o.nx * o.ny, traff = new Uint16Array(n), R = 300 / 2.5;
    for (const { m, q, lag } of per.values()) {
      const mark = new Uint8Array(n);
      for (const s of ltSpar(lag)) {
        const minv = Math.min(...s.map(p => p.v)); if (minv >= gr) continue; antLag++;
        const j = grupp ? grupp[m + q] : null;
        if (s.length > 1) g.appendChild(el("path", { d: "M" + s.map(p => p.X.toFixed(0) + " " + Y(p.Y).toFixed(0)).join("L"), fill: "none", stroke: j !== null && j !== undefined ? KLF[j] : ltFarg(minv), "stroke-width": 1.2, "stroke-opacity": 0.75, "vector-effect": "non-scaling-stroke" }));
        // 9/12 (Jakob "Kör"): riktning - tunn ring där spåret börjar, pilspets där det slutar
        if (s.length > 1) { const fg = j !== null && j !== undefined ? KLF[j] : ltFarg(minv), A = s[0], B = s[s.length - 2], C = s[s.length - 1];
          g.appendChild(el("circle", { cx: A.X, cy: Y(A.Y), r: fs * 0.45, fill: "none", stroke: fg, "stroke-width": fs * 0.18, opacity: 0.9 }));
          const dx = C.X - B.X, dy = Y(C.Y) - Y(B.Y), L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, l = fs * 1.3, w = fs * 0.6, x = C.X, y = Y(C.Y);
          g.appendChild(el("polygon", { points: [x + ux * l * 0.3, y + uy * l * 0.3, x - ux * l * 0.7 - uy * w, y - uy * l * 0.7 + ux * w, x - ux * l * 0.7 + uy * w, y - uy * l * 0.7 - ux * w].map(q => q.toFixed(1)).join(" "), fill: fg, opacity: 0.9 })); }
        for (const p of s) if (p.k === 2) { const kl = j !== null && j !== undefined;
          const c = ltPrickData(el("circle", { cx: p.X, cy: Y(p.Y), r: ltR(j, p.v, 0.8), fill: kl ? KLF[j] : ltFarg(p.v), stroke: kl ? ltFarg(p.v) : "#fff", "stroke-width": kl ? fs * (j === KLU.val ? 0.24 : 0.16) : fs * 0.12 }), m, q, p.v, j, fs);
          if (kl && j === KLU.val) overst.push(c); else g.appendChild(c); }
        // punkter längs spåret var ~50 km
        const pkt = []; for (let a = 0; a < s.length; a++) { pkt.push(s[a]); if (a + 1 < s.length) { const b = s[a + 1], st = Math.ceil(Math.hypot(b.X - s[a].X, b.Y - s[a].Y) / 20); for (let k = 1; k < st; k++) pkt.push({ X: s[a].X + (b.X - s[a].X) * k / st, Y: s[a].Y + (b.Y - s[a].Y) * k / st }); } }
        for (const p of pkt) { const cx = (p.X - o.x0) / o.s, cy = (p.Y - o.y0) / o.s, rr = R / o.s;
          for (let y = Math.max(0, Math.floor(cy - rr)); y <= Math.min(o.ny - 1, Math.ceil(cy + rr)); y++) for (let x = Math.max(0, Math.floor(cx - rr)); x <= Math.min(o.nx - 1, Math.ceil(cx + rr)); x++)
            if ((x - cx) ** 2 + (y - cy) ** 2 <= rr * rr) mark[y * o.nx + x] = 1; }
      }
      for (let j = 0; j < n; j++) traff[j] += mark[j];
    }
    for (const c of overst) g.appendChild(c);   // visade klustrets prickar överst
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny; const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    const rgb = LT_SP.map(([v, c]) => [v, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const w = traff[y * o.nx + x] / antMedl * 100; if (w < rgb[0][0]) continue; let f = rgb[0]; for (const k of rgb) if (w >= k[0]) f = k;
      const qq = ((o.ny - 1 - y) * o.nx + x) * 4; px[qq] = f[1]; px[qq + 1] = f[2]; px[qq + 2] = f[3]; px[qq + 3] = 140; }
    cx.putImageData(img, 0, 0);
    g.insertBefore(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none", style: "image-rendering:auto" }), g.firstChild);
    info.innerHTML = "Spår " + brisTidTxt({ ref: kalla[0].fm.ref }, tider[0]).replace(/ \(.*/, "") + " – " + brisTidTxt({ ref: kalla[0].fm.ref }, tider[4]).replace(/ \(.*/, "") + ": " + antLag + " lågtrycksspår från " + antMedl + " medlemmar" + (LT.gr ? " (som når under " + LT.gr + " hPa)" : "") +
      ". Prick = läget vid vald tid, ring = där spåret börjar, pil = där det slutar (åt vilket håll lågtrycket går). Linje utan prick = lågtrycket finns inte (eller är för svagt) just vid vald tid – bildas senare eller har fyllts upp. Färg på kartan = andel medlemmar med ett lågtrycks centrum inom 300 km under de 24 timmarna: " +
      LT_SP.map(([v, c], k) => "<span class='ltPrick' style='background:" + c + "'></span>" + v + (k === LT_SP.length - 1 ? "+" : "–" + LT_SP[k + 1][0]) + " %").join(" ") + (fel.length ? " · saknas: " + [...new Set(fel)].join("; ") : "");
  }
}

// 9/12 (Jakob "Kör"): färgytan i klustervyn. vals(j) = värde i ruta j (NaN = ingen färg), skala = [[gräns, färg]]
function klSkugga(g, o, vals, skala) {
  const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny; const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
  const rgb = skala.map(([v, f]) => [v, parseInt(f.slice(1, 3), 16), parseInt(f.slice(3, 5), 16), parseInt(f.slice(5, 7), 16)]); let nagot = false;
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const w = vals(y * o.nx + x); if (!(w >= rgb[0][0])) continue; let f = rgb[0]; for (const k of rgb) if (w >= k[0]) f = k;
    const q = ((o.ny - 1 - y) * o.nx + x) * 4; px[q] = f[1]; px[q + 1] = f[2]; px[q + 2] = f[3]; px[q + 3] = 150; nagot = true; }
  if (!nagot) return false;
  cx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none" })); return true;
}
// Medlemmarnas nederbörd (n_<i>, 0,1 mm/6 h, KL-rutnätet) vid tid T -> Uint16Array (medlemmar x punkter) eller null
async function klNbFil(m, T) {
  const I = KLU.idx, fm = I.frimarkenn && I.frimarkenn[m]; if (!fm) return null; const i = fm.tider.indexOf(T); if (i < 0 || !fm.i.includes(i)) return null;
  try { return await friFil(m, fm.dtg, i, "n"); } catch (e) { return null; }
}
const klOKL = () => { const G = KLU.idx.rutnat; return { x0: G.x0, y0: G.y0, s: G.s, nx: G.nx, ny: G.ny, y1: G.y0 + (G.ny - 1) * G.s }; };
async function klRita(g) {
  const F = klFonster(); if (!F) { g.textContent = ""; return; }
  brisTidSatt(F.tider[KLU.t]);
  const o = klO(KLU.set), n = o.nx * o.ny, t = KLU.t, T = F.tider[t], z5 = klVar(KLU.set) === "z", steg = z5 ? 4 : BRI.steg, kk = F.kluster[KLU.val] || F.kluster[0], oKL = klOKL(), nKL = oKL.nx * oKL.ny;
  // isobarer: vald medlem > (klustrat på vald tid: representantens eget fält) > representanten ur klusterfilen
  const vm = klMedlAktuell(); let iso = null, isoO = o, mfel = "", c = null;
  if (vm) { try { const r = await klMedlFalt(vm); iso = r.f; isoO = r.o; } catch (e) { mfel = e.message; KLU.visaMedlem = null; } }
  const nyckNu = () => [KLU.set, KLU.f, KLU.t, KLU.val, klMedlNyck(), (klFonster() || {}).perTid ? 1 : 0, KLU.metod, KLU.norm, KLU.farg, BRI.grV, BRI.grB].join(":"), nyck = nyckNu(), andrad = () => nyck !== nyckNu();
  const felRensa = (e) => { if (andrad()) return; g.textContent = ""; BRI.et = []; $("brisStatus").textContent = "Kluster: " + e.message + " – isobarerna borttagna (de gamla hörde till förra valet). Klusterfilerna kan räknas om just nu – försök igen om en minut."; };   // 11/12 felrapport 7
  if (!iso && F.perTid) { try { const r = await klMedlFalt({ m: kk.rep[0], q: kk.rep[1] }); iso = r.f; isoO = r.o; } catch (e) { felRensa(e); return; } }
  if (!F.perTid) { let d; try { d = await klBin(klFonsterBas()); } catch (e) { felRensa(e); return; } c = d[KLU.val] || d[0];
    if (!iso) { iso = new Float32Array(n); for (let j = 0; j < n; j++) { const v = c.P[t * n + j]; iso[j] = v === 65535 ? NaN : v * 0.1; } } }
  // färgytan: vald medlems nederbörd (mm/6 h) > klustrets andel med >= 1 mm/6 h
  let sk = null;
  // 14/12 (felrapport 17, Jakob "Kör 3"): vind i scenariot. Varje medlems vind ligger i <modell>/<dtg>/w_<i>.bin.gz (medelvind)
  // och g_<i>.bin.gz (byvind, bara IFS), uint16 0,1 m/s på KL-rutnätet - skrivs av kluster.py (frimarkenw/frimarkeng).
  // Scenariot: andel av klustrets medlemmar med minst gränsen. Vald medlem (prick): medlemmens egen vind i m/s.
  if (KLU.farg === "vp" || KLU.farg === "bp") {
    const by = KLU.farg === "bp", fk = by ? "frimarkeng" : "frimarkenw", pre = by ? "g" : "w", gr = (by ? BRI.grB : BRI.grV) * 10;
    const fil = async m => { const fm = KLU.idx[fk] && KLU.idx[fk][m], i = fm ? fm.tider.indexOf(T) : -1; if (i < 0 || !fm.i.includes(i)) return null; try { return await friFil(m, fm.dtg, i, pre); } catch (e) { return null; } };
    if (KLU.visaMedlem) { const u = await fil(vm.m); sk = u && (vm.q + 1) * nKL <= u.length ? { o: oKL, skala: BRIS_VM, typ: "ms", by, v: j => { const w = u[vm.q * nKL + j]; return w === 65535 ? NaN : w * 0.1; } } : { typ: "ejVind", by }; }
    else { const ant = new Uint16Array(nKL), har = new Uint16Array(nKL);
      for (const [m, l] of Object.entries(kk.vilka || {})) { const u = await fil(m); if (!u) continue; for (const q of l) { if ((q + 1) * nKL > u.length) continue; for (let j = 0; j < nKL; j++) { const w = u[q * nKL + j]; if (w === 65535) continue; har[j]++; if (w >= gr) ant[j]++; } } }
      sk = har.some(x => x) ? { o: oKL, skala: BRIS_VP, typ: "%v", by, v: j => har[j] ? ant[j] / har[j] * 100 : NaN } : { typ: "ejVind", by }; } }
  else if (!KLU.visaMedlem && KLU.farg === "sprid") {   // 12/12 (E): spridningen inom klustret (std mellan klustrets medlemmar)
    if (!F.perTid) { if (c.S) { const ss = c.S.subarray(t * n, (t + 1) * n), enh = F.std / (z5 ? 10 : 1); sk = { o, skala: BRIS_SPRID, typ: "sprid", v: j => ss[j] === 255 ? NaN : ss[j] * enh }; } else sk = { typ: "ejSprid" }; }
    else { const fk = z5 ? "frimarkenz" : "frimarken", s1 = new Float64Array(n), s2 = new Float64Array(n), ant = new Uint16Array(n);
      for (const [m, l] of Object.entries(kk.vilka || {})) { const fm = KLU.idx[fk] && KLU.idx[fk][m], i = fm ? fm.tider.indexOf(T) : -1; if (i < 0 || !fm.i.includes(i)) continue;
        let u; try { u = await friFil(m, fm.dtg, i, z5 ? "z" : "s"); } catch (e) { continue; }
        for (const q of l) { if ((q + 1) * n > u.length) continue; for (let j = 0; j < n; j++) { const w = u[q * n + j]; if (w === 65535) continue; s1[j] += w; s2[j] += w * w; ant[j]++; } } }
      sk = ant.some(x => x > 1) ? { o, skala: BRIS_SPRID, typ: "sprid", v: j => ant[j] > 1 ? Math.sqrt(Math.max(0, s2[j] / ant[j] - (s1[j] / ant[j]) ** 2)) * 0.1 : NaN } : { typ: "ejSprid" }; } }
  else if (KLU.visaMedlem) { const u = await klNbFil(vm.m, T); if (u && (vm.q + 1) * nKL <= u.length) sk = { o: oKL, skala: BRIS_NBM, typ: "mm", v: j => { const w = u[vm.q * nKL + j]; return w === 65535 ? NaN : w * 0.1; } }; else sk = { typ: "saknas" }; }
  else if (F.perTid) { if (!z5) { const ant = new Uint16Array(nKL), har = new Uint16Array(nKL);
      for (const [m, l] of Object.entries(kk.vilka || {})) { const u = await klNbFil(m, T); if (!u) continue; for (const q of l) { if ((q + 1) * nKL > u.length) continue; for (let j = 0; j < nKL; j++) { const w = u[q * nKL + j]; if (w === 65535) continue; har[j]++; if (w >= 10) ant[j]++; } } }
      if (har.some(x => x)) sk = { o: oKL, skala: BRIS_NBP, typ: "%", v: j => har[j] ? ant[j] / har[j] * 100 : NaN }; } }
  else { const fr = c.F.subarray(t * n, (t + 1) * n); if (fr.some(w => w !== 255)) sk = { o, skala: BRIS_NBP, typ: "%", v: j => fr[j] === 255 ? NaN : fr[j] }; }
  if (andrad()) return;
  g.textContent = ""; BRI.et = []; BRI.nyckel = "";
  const harSk = sk && sk.o ? klSkugga(g, sk.o, sk.v, sk.skala) : false;
  g.appendChild(el("rect", { x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, fill: "none", stroke: "#7c3aed", "stroke-width": 1.5, "stroke-dasharray": "6 4", "vector-effect": "non-scaling-stroke" }));
  const f = typeof qffJamna === "function" ? qffJamna(iso, isoO) : iso; let mn = Infinity, mx = -Infinity; for (const w of f) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
  for (let v = Math.ceil(mn / steg) * steg; v <= mx; v += steg) { const dd = isoSegment(f, isoO, v); if (!dd) continue;
    const tjock = z5 ? v === 528 || v === 552 : v % 20 === 0;
    g.appendChild(el("path", { d: dd, fill: "none", stroke: z5 && v < 528 ? "#1d4ed8" : z5 && v > 552 ? "#b91c1c" : "#1e293b", "stroke-width": tjock ? 1.8 : 1.1, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" })); BRI.et.push({ d: dd, text: String(v) }); }
  brisEtiketter();
  const fs = vb.w / 30;
  for (const h of (!z5 && typeof qffCentra === "function" ? qffCentra(f, isoO) : [])) { const X = isoO.x0 + h.x * isoO.s, Y = KY - 1 - (isoO.y0 + h.y * isoO.s), fa = h.typ === "H" ? "#1d4ed8" : "#b91c1c";
    g.appendChild(el("text", { x: X, y: Y, class: "brisHL", "font-size": fs, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 7, "paint-order": "stroke" }, h.typ));
    g.appendChild(el("text", { x: X, y: Y + fs * 0.78, class: "brisHLv", "font-size": fs * 0.4, "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 14, "paint-order": "stroke" }, String(Math.round(h.v)))); }
  const st = KLU.idx.set[KLU.set], bok = "ABCDE";
  const kt = $("kartTidBris"), huvud = (F.k === 1 ? "Huvudutveckling" : "Kluster " + bok[KLU.val] + " " + Math.round(kk.andel * 100) + " %") + (F.perTid ? " (vald tid)" : ""), slut = " · " + KLU_SET[KLU.set].replace("Bara ", "").toLowerCase() + (z5 ? " · isohypser dam" : "") + " · " + brisTidTxt({ ref: st.ref }, T);
  const legend = sk && sk.typ === "mm" ? " Färg = medlemmens nederbörd mm/6 h: " + BRIS_NBM.map(([v, c]) => "<span class='ltPrick' style='background:" + c + "'></span>" + String(v).replace(".", ",")).join(" ") + "+."
    : sk && sk.typ === "saknas" ? " Ingen nederbörd hämtad för " + kluNamn(vm.m) + " vid den tiden (eller inte sparad per medlem än – sker vid nästa klusterräkning)."
    : sk && sk.typ === "sprid" ? " Färg = spridningen inom klustret (standardavvikelse mellan klustrets medlemmar, " + (z5 ? "dam" : "hPa") + "). Där färgen är stark säger representanten lite om läget."
    : sk && sk.typ === "ejSprid" ? " Spridningen inom klustret finns inte för det här valet än (kommer med nästa klusterräkning)."
    : sk && sk.typ === "%v" ? " Färg = andel av klustrets medlemmar med " + (sk.by ? "byvind (högsta under 6 h)" : "medelvind (10 m)") + " minst " + (sk.by ? BRI.grB : BRI.grV) + " m/s."
    : sk && sk.typ === "ms" ? " Färg = medlemmens " + (sk.by ? "byvind" : "medelvind") + " i m/s: " + BRIS_VM.map(([v, c]) => "<span class='ltPrick' style='background:" + c + "'></span>" + v).join(" ") + "+."
    : sk && sk.typ === "ejVind" ? " Ingen " + (sk.by ? "byvind" : "vind") + " per medlem för det här scenariot vid den tiden" + (sk.by ? " (byvind finns bara för IFS ENS och från +6 h)" : "") + ". Är vinden inte hämtad: tryck Hämta vind under Hämta data. Är den hämtad: tryck Räkna om – vinden per medlem skapas när klustren räknas."
    : harSk ? " Färg = andel av klustrets medlemmar med minst 1 mm/6 h." : "";
  if (KLU.visaMedlem) { const j = F.kluster.findIndex(x => (x.vilka || {})[vm.m] && x.vilka[vm.m].includes(vm.q));
    kt.textContent = huvud + " · visar " + kluNamn(vm.m) + " medlem " + vm.q + (j >= 0 ? " (kluster " + bok[j] + ")" : "") + slut + " ";
    const b = document.createElement("button"); b.type = "button"; b.className = "klRepKnapp"; b.textContent = "★ Representanten"; b.title = "Tillbaka till " + kluNamn(kk.rep[0]) + " medlem " + kk.rep[1] + " (Esc)"; b.addEventListener("click", klRepTillbaka); kt.appendChild(b);
    $("brisStatus").innerHTML = "Kluster " + KLU_F[F.nr] + ": isobarerna" + (sk && sk.typ === "mm" ? " och nederbörden" : "") + " = " + kluNamn(vm.m) + " medlem " + vm.q + " (vald prick – inte representanten). ★ Representanten eller Esc = tillbaka till " + kluNamn(kk.rep[0]) + " medlem " + kk.rep[1] + "." + legend; }
  else { kt.textContent = huvud + " · ★ " + kluNamn(kk.rep[0]) + " medlem " + kk.rep[1] + slut;
    $("brisStatus").innerHTML = (mfel ? "Kunde inte visa medlemmen: " + mfel + ". " : "") + "Kluster " + (F.perTid ? "på vald tid" : KLU_F[F.nr]) + ": isobarerna = " + kluNamn(kk.rep[0]) + " medlem " + kk.rep[1] + " (representanten, närmast klustrets mitt – inte ett medel)." + legend + " Tryck på en lågtryckspricka för att se den medlemmen."; }
}

// ---------- 9/12 (Jakob "Kör"): KLUSTRA PÅ VALD TID - samma metod som kluster.py men bara fälten vid en tid ----------
// avvikelse från medel -> EOF (egenvektorer till Gram-matrisen, Jacobi) till 85 % varians (3-8) -> k-means k = 2..5
// (k-means++, 30 omstarter, fast frö) -> det k (minst max(4, 8 %) per kluster) vars silhuett ligger högst över slumpen (klNoll).
function klRng(fro) { let a = fro >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function klJacobi(A, N) {   // symmetrisk N x N (Float64Array, radvis) -> { l: egenvärden, V: egenvektorer i kolumner }
  const V = new Float64Array(N * N); for (let i = 0; i < N; i++) V[i * N + i] = 1;
  for (let sv = 0; sv < 60; sv++) { let off = 0; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) off += A[i * N + j] ** 2; if (off < 1e-18) break;
    for (let p = 0; p < N - 1; p++) for (let q = p + 1; q < N; q++) { const apq = A[p * N + q]; if (Math.abs(apq) < 1e-300) continue;
      const th = (A[q * N + q] - A[p * N + p]) / (2 * apq), tt = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), co = 1 / Math.sqrt(tt * tt + 1), si = tt * co;
      for (let k = 0; k < N; k++) { const akp = A[k * N + p], akq = A[k * N + q]; A[k * N + p] = co * akp - si * akq; A[k * N + q] = si * akp + co * akq; }
      for (let k = 0; k < N; k++) { const apk = A[p * N + k], aqk = A[q * N + k]; A[p * N + k] = co * apk - si * aqk; A[q * N + k] = si * apk + co * aqk; }
      for (let k = 0; k < N; k++) { const vkp = V[k * N + p], vkq = V[k * N + q]; V[k * N + p] = co * vkp - si * vkq; V[k * N + q] = si * vkp + co * vkq; } } }
  return { l: Array.from({ length: N }, (_, i) => A[i * N + i]), V };
}
function klKmeans(Y, k, fro) {
  const N = Y.length, d2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s; }, rng = klRng(fro); let bast = null;
  for (let om = 0; om < 30; om++) {
    let c = [Y[Math.floor(rng() * N)].slice()];
    while (c.length < k) { const d = Y.map(y => Math.min(...c.map(cc => d2(y, cc)))), sum = d.reduce((a, b) => a + b, 0); let r = rng() * sum, i = 0; while (i < N - 1 && (r -= d[i]) > 0) i++; c.push(Y[i].slice()); }
    let lab = new Int32Array(N);
    for (let v = 0; v < 100; v++) {
      for (let i = 0; i < N; i++) { let b = 0, bd = Infinity; for (let j = 0; j < k; j++) { const dd = d2(Y[i], c[j]); if (dd < bd) { bd = dd; b = j; } } lab[i] = b; }
      const ny = c.map((cc, j) => { const m = Y.filter((_, i) => lab[i] === j); return m.length ? cc.map((_, e) => m.reduce((a, y) => a + y[e], 0) / m.length) : cc; });
      const lika = ny.every((cc, j) => cc.every((x, e) => Math.abs(x - c[j][e]) < 1e-8 * (1 + Math.abs(x)))); c = ny; if (lika) break; }
    let sse = 0; for (let i = 0; i < N; i++) sse += d2(Y[i], c[lab[i]]);
    if (!bast || sse < bast.sse) bast = { sse, lab: Array.from(lab), c };
  }
  return bast;
}
function klSilhPer(Y, lab) {
  const N = Y.length, D = Y.map(a => Y.map(b => Math.sqrt(a.reduce((s, x, e) => s + (x - b[e]) ** 2, 0)))), grp = [...new Set(lab)];
  return Y.map((_, i) => { const eg = lab.map((l, j) => l === lab[i] && j !== i ? j : -1).filter(j => j >= 0); if (!eg.length) return 0;
    const a = eg.reduce((s, j) => s + D[i][j], 0) / eg.length;
    const b = Math.min(...grp.filter(g => g !== lab[i]).map(g => { const m = lab.map((l, j) => l === g ? j : -1).filter(j => j >= 0); return m.reduce((s, j) => s + D[i][j], 0) / m.length; }));
    return (b - a) / Math.max(a, b); });
}
// 12/12 (Jakob "Kör A-E"): SLUMPTEST - samma idé som kluster.py nolltest. Silhuetten för k = 2..5 i slumpade ensembler
// (N medlemmar, oberoende normalfördelade EOF-koordinater med varianserna vars) -> medel och std per k + bästa z per dragning.
function klGauss(rng) { let u = 0; while (!u) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); }
function klKmSnabb(Y, N, D, k, rng, omst, varv) {
  const c = new Float64Array(k * D), ny = new Float64Array(k * D), ant = new Int32Array(k), d = new Float64Array(N); let lab = new Int32Array(N), bl = null, bsse = Infinity;
  for (let om = 0; om < omst; om++) {
    let i0 = Math.floor(rng() * N); for (let e = 0; e < D; e++) c[e] = Y[i0 * D + e]; d.fill(Infinity);
    for (let j = 1; j < k; j++) { let sum = 0;
      for (let i = 0; i < N; i++) { let s = 0; for (let e = 0; e < D; e++) { const w = Y[i * D + e] - c[(j - 1) * D + e]; s += w * w; } if (s < d[i]) d[i] = s; sum += d[i]; }
      let r = rng() * sum, i = 0; while (i < N - 1 && (r -= d[i]) > 0) i++; for (let e = 0; e < D; e++) c[j * D + e] = Y[i * D + e]; }
    let sse = 0;
    for (let v = 0; v < varv; v++) { let bytt = false; sse = 0; ny.fill(0); ant.fill(0);
      for (let i = 0; i < N; i++) { let b = 0, bd = Infinity; for (let j = 0; j < k; j++) { let s = 0; for (let e = 0; e < D; e++) { const w = Y[i * D + e] - c[j * D + e]; s += w * w; } if (s < bd) { bd = s; b = j; } }
        if (lab[i] !== b) { lab[i] = b; bytt = true; } sse += bd; ant[b]++; for (let e = 0; e < D; e++) ny[b * D + e] += Y[i * D + e]; }
      for (let j = 0; j < k; j++) if (ant[j]) for (let e = 0; e < D; e++) c[j * D + e] = ny[j * D + e] / ant[j];
      if (!bytt && v) break; }
    if (sse < bsse) { bsse = sse; bl = lab.slice(); }
  }
  return bl;
}
function klSilhSnabb(Y, N, D, lab, k) {
  const ant = new Int32Array(k); for (let i = 0; i < N; i++) ant[lab[i]]++;
  const S = new Float64Array(N * k);
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) { let s = 0; for (let e = 0; e < D; e++) { const w = Y[a * D + e] - Y[b * D + e]; s += w * w; } s = Math.sqrt(s); S[a * k + lab[b]] += s; S[b * k + lab[a]] += s; }
  let tot = 0;
  for (let i = 0; i < N; i++) { const l = lab[i]; if (ant[l] < 2) continue; const a = S[i * k + l] / (ant[l] - 1); let b = Infinity; for (let j = 0; j < k; j++) if (j !== l && ant[j]) { const m = S[i * k + j] / ant[j]; if (m < b) b = m; }
    tot += (b - a) / Math.max(a, b, 1e-12); }
  return tot / N;
}
function klNoll(N, vars, minst, antal = 59) {
  const D = vars.length, sd0 = vars.map(Math.sqrt), rng = klRng(4711), R = [];
  for (let r = 0; r < antal; r++) { const Y = new Float64Array(N * D), mv = new Float64Array(D);
    for (let i = 0; i < N; i++) for (let e = 0; e < D; e++) { const w = klGauss(rng) * sd0[e]; Y[i * D + e] = w; mv[e] += w / N; }
    for (let i = 0; i < N; i++) for (let e = 0; e < D; e++) Y[i * D + e] -= mv[e];
    const rad = [];
    for (let k = 2; k <= 5; k++) { const lab = klKmSnabb(Y, N, D, k, rng, 6, 40), ant = new Int32Array(k); for (const l of lab) ant[l]++;
      rad.push(Math.min(...ant) >= minst ? klSilhSnabb(Y, N, D, lab, k) : NaN); }
    R.push(rad); }
  const mu = [], sd = [];
  for (let q = 0; q < 4; q++) { const v = R.map(r => r[q]).filter(isFinite), m = v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; mu.push(m); sd.push(Math.max(0.01, v.length ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) : 0)); }
  const z0 = R.map(r => Math.max(...r.map((s, q) => isFinite(s) ? (s - mu[q]) / sd[q] : -Infinity)));
  return { mu, sd, z0 };
}
async function klPerTidRakna(set = KLU.set, f = KLU.f, t = KLU.t) {
  const st = KLU.idx && KLU.idx.set[set], Fb = st && st.fonster.find(x => x.nr === f); if (!Fb) return; const key = klTkNyck(set, f, t); if (KLU.tk.has(key)) return; KLU.tk.set(key, { pagar: true });
  try {
    const I = KLU.idx, z = klVar(set) === "z", fk = z ? "frimarkenz" : "frimarken", G = z ? I.rutnat5 : I.rutnat, n = G.nx * G.ny, T = Fb.tider[t];
    // 9/12 (Jakob): setets alla modeller (från alla fönster), inte bara fönstrets - Bris saknas i dag 9-12 (slutar +258 h)
    // men finns vid de tider den har
    const allaMod = [...new Set(st.fonster.flatMap(x => x.modeller))];
    const rader = [], vem = [];
    for (const m of allaMod) { const fm = I[fk] && I[fk][m]; if (!fm) continue; const i = fm.tider.indexOf(T); if (i < 0 || !fm.i.includes(i)) continue;
      const u = await friFil(m, fm.dtg, i, z ? "z" : "s"), nm = Math.floor(u.length / n);
      for (let q = 0; q < nm; q++) { const r = new Float64Array(n); let ok = true; for (let j = 0; j < n; j++) { const w = u[q * n + j]; if (w === 65535) { ok = false; break; } r[j] = w * 0.1; } if (ok) { rader.push(klDrag(r, G)); vem.push([m, q]); } } }
    const N = rader.length; if (N < 10) throw new Error("för få medlemmar vid den tiden (" + N + ")");
    const L = rader[0].length;   // 10/12: gradient ger dubbelt så långa rader
    const mv = new Float64Array(L); for (const r of rader) for (let j = 0; j < L; j++) mv[j] += r[j] / N; for (const r of rader) for (let j = 0; j < L; j++) r[j] -= mv[j];
    const A = new Float64Array(N * N); for (let a = 0; a < N; a++) for (let b = a; b < N; b++) { let s = 0; const ra = rader[a], rb = rader[b]; for (let j = 0; j < L; j++) s += ra[j] * rb[j]; A[a * N + b] = A[b * N + a] = s; }
    const { l, V } = klJacobi(A, N), ord = l.map((x, i) => i).sort((a, b) => l[b] - l[a]), tot = l.reduce((s, x) => s + Math.max(0, x), 0);
    let cum = 0, nk = 0; for (const i of ord) { cum += Math.max(0, l[i]) / tot; nk++; if (cum >= 0.85) break; } nk = Math.max(3, Math.min(8, nk));
    const Y = rader.map((_, a) => ord.slice(0, nk).map(i => V[a * N + i] * Math.sqrt(Math.max(0, l[i]))));
    const minst = Math.max(4, Math.ceil(0.08 * N)); let bast = null; const perk = {};
    // 12/12 (A, B): k väljs som det k vars silhuett ligger högst över slumpen; p = andel slumpensembler som delar sig minst lika tydligt
    const noll = klNoll(N, ord.slice(0, nk).map(i => Math.max(0, l[i]) / N), minst), muAlla = noll.mu.filter(isFinite), mu0 = muAlla.length ? muAlla.reduce((a, b) => a + b, 0) / muAlla.length : 0, nollUt = {};
    for (let k = 2; k <= 5; k++) { const r = klKmeans(Y, k, 1000 + k), cnt = Array(k).fill(0); r.lab.forEach(x => cnt[x]++); if (Math.min(...cnt) < minst) continue;
      const sp = klSilhPer(Y, r.lab), s = sp.reduce((a, b) => a + b, 0) / N, m0 = isFinite(noll.mu[k - 2]) ? noll.mu[k - 2] : mu0, z = (s - m0) / noll.sd[k - 2];
      perk[k] = { s, k, lab: r.lab, c: r.c, sp, z }; nollUt[k] = [s, m0, z]; if (!bast || z > bast.z) bast = perk[k]; }
    let pv = 1, verklig = false;
    if (bast) { pv = (1 + noll.z0.filter(x => x >= bast.z).length) / (noll.z0.length + 1); verklig = pv <= 0.05; if (!verklig) bast = perk[Math.min(...Object.keys(perk).map(Number))]; }   // inga verkliga grupper: enklaste delningen
    else bast = { s: 0, k: 1, lab: Array(N).fill(0), c: [Y[0].map((_, e) => Y.reduce((a, y) => a + y[e], 0) / N)], sp: Array(N).fill(0) };
    const cnt = Array(bast.k).fill(0); bast.lab.forEach(x => cnt[x]++); const ordK = cnt.map((x, i) => i).sort((a, b) => cnt[b] - cnt[a]);
    const kluster = ordK.map(j => { const med = bast.lab.map((x, i) => x === j ? i : -1).filter(i => i >= 0);
      const avst = med.map(i => Y[i].reduce((s, x, e) => s + (x - bast.c[j][e]) ** 2, 0)), srt = med.map((i, k) => [i, avst[k]]).sort((a, b) => a[1] - b[1]);
      const per = {}, vilka = {}; for (const i of med) { const [m, q] = vem[i]; per[m] = (per[m] || 0) + 1; (vilka[m] = vilka[m] || []).push(q); }
      return { n: med.length, andel: Math.round(med.length / N * 1000) / 1000, rep: vem[srt[0][0]], per_modell: per, vilka, silh: Math.round(med.reduce((s, i) => s + bast.sp[i], 0) / med.length * 1000) / 1000, ordning: srt.map(([i]) => vem[i]) }; });
    KLU.tk.set(key, { F: { kluster, k: bast.k, silhuett: Math.round(bast.s * 1000) / 1000, eof: nk, medl: N, perTid: true, p: Math.round(pv * 1000) / 1000, verklig, noll: nollUt, modeller: [...new Set(vem.map(v => v[0]))].sort() } });
  } catch (e) { KLU.tk.set(key, { fel: e.message }); }
  if (KLU.tk.size > 30) KLU.tk.delete(KLU.tk.keys().next().value);
  if (!KLU.perTid) return;
  if (klTkNyck() === key) { klPanel(); brisRita(); if (FRI.oppen) friVisa(); } else klPanel();   // annan rad: bara korten
}

async function brisRita() {
  const g = $("kBris"); if (!g || !brisPa()) return;
  ltRita();
  if (KLU.pa) { brisSkala(); return klRita(g); }
  const K = brisK(), dtg = BRI.dtg, i = BRI.i;
  brisSkala();
  if (!K || i === null) { g.textContent = ""; BRI.nyckel = ""; $("kartTidBris").textContent = "Bris – inget hämtat"; $("brisStatus").textContent = "–"; return; }
  brisTidSatt(K.tider[i]);
  const vilP = BRI.medel || BRI.farg === "sprid", vilN = BRI.farg === "nbp" || BRI.farg === "nbm", vilV = /^[vb][pm]$/.test(BRI.farg);
  const harP = brisHar(K, "p", i), harN = brisHar(K, "nb", i), harV = brisHar(K, "v", i);
  const nyck = dtg + ":" + i + ":" + BRI.medel + BRI.farg + BRI.gr + BRI.grV + BRI.grB + BRI.steg + ":" + harP + harN + harV;
  if (BRI.nyckel === nyck && g.childNodes.length) return;
  $("brisStatus").textContent = "Hämtar " + brisTidTxt(K, K.tider[i]) + " …";
  let dp = null, dn = null, dv = null;
  try { [dp, dn, dv] = await Promise.all([vilP && harP ? brisFil(K, dtg, "p", i) : null, vilN && harN ? brisFil(K, dtg, "n", i) : null, vilV && harV ? brisFil(K, dtg, "v", i) : null]); }
  catch (e) { $("brisStatus").textContent = "Kunde inte hämta: " + e.message; return; }
  if (!brisPa() || BRI.i !== i || BRI.dtg !== dtg) return;
  BRI.nyckel = nyck; g.textContent = ""; BRI.et = [];
  const o = brisO(K), saknas = [];
  let lista = null, varde = null;
  if (BRI.farg === "sprid") { if (dp) { lista = BRIS_SPRID; varde = j => dp.s[j]; } else saknas.push("tryck"); }
  else if (BRI.farg === "nbp") { if (dn) { const q = Math.max(0, K.nbGr.indexOf(BRI.gr)), a = dn.antal[q]; lista = BRIS_NBP; varde = j => a[j] === 255 ? NaN : a[j] / K.medl * 100; } else saknas.push(i === 0 ? "nederbörd (finns från +6 h)" : "nederbörd"); }
  else if (BRI.farg === "nbm") { if (dn) { lista = BRIS_NBM; varde = j => dn.m[j]; } else saknas.push(i === 0 ? "nederbörd (finns från +6 h)" : "nederbörd"); }
  else if (vilV) {
    const by = BRI.farg[0] === "b", d = dv && (by ? dv.b : dv.v);
    if (by && !K.by) saknas.push("byvind (finns bara för IFS)");
    else if (!d) saknas.push(by && i === 0 ? "byvind (finns från +6 h)" : by ? "byvind" : "vind");
    else if (BRI.farg[1] === "m") { lista = BRIS_VM; varde = j => d.m[j]; }
    else { const gr = by ? (K.bGr || [15, 20, 25, 30]) : (K.vGr || [10, 15, 20, 25]), q = Math.max(0, gr.indexOf(by ? BRI.grB : BRI.grV)), a = d.antal[q]; lista = BRIS_VP; varde = j => a[j] === 255 ? NaN : a[j] / K.medl * 100; } }
  if (lista) {
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny; const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    const rgb = lista.map(([v, c]) => [v, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
      const w = varde(y * o.nx + x); if (!(w >= rgb[0][0])) continue; let f = rgb[0]; for (const k of rgb) if (w >= k[0]) f = k;
      const q = ((o.ny - 1 - y) * o.nx + x) * 4; px[q] = f[1]; px[q + 1] = f[2]; px[q + 2] = f[3]; px[q + 3] = 160;
    }
    cx.putImageData(img, 0, 0);
    g.appendChild(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none" }));
  }
  if (BRI.medel && dp) {
    if (!dp.j && typeof qffJamna === "function") { dp.j = qffJamna(dp.m, o); dp.c = typeof qffCentra === "function" ? qffCentra(dp.j, o) : []; }
    const f = dp.j || dp.m; let mn = Infinity, mx = -Infinity; for (const w of f) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
    for (let v = Math.ceil(mn / BRI.steg) * BRI.steg; v <= mx; v += BRI.steg) {
      const dd = isoSegment(f, o, v); if (!dd) continue; const tjock = v % 20 === 0;
      g.appendChild(el("path", { d: dd, fill: "none", stroke: "#1e293b", "stroke-width": tjock ? 1.8 : 1.1, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.9 }));
      if (tjock || BRI.steg >= 4) BRI.et.push({ d: dd, text: String(v) });
    }
    brisEtiketter();
    const fs = vb.w / 30;
    for (const c of dp.c || []) { const X = o.x0 + c.x * o.s, Y = KY - 1 - (o.y0 + c.y * o.s), fa = c.typ === "H" ? "#1d4ed8" : "#b91c1c";
      g.appendChild(el("text", { x: X, y: Y, class: "brisHL", "font-size": fs, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 7, "paint-order": "stroke" }, c.typ));
      g.appendChild(el("text", { x: X, y: Y + fs * 0.78, class: "brisHLv", "font-size": fs * 0.4, "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 14, "paint-order": "stroke" }, String(Math.round(c.v)))); }
  } else if (BRI.medel && !dp) saknas.push("tryck");
  const vad = [BRI.medel && dp ? "isobarer" : "", lista ? BRIS_FARG[BRI.farg].replace(" (IFS)", "").toLowerCase() + (BRI.farg === "nbp" ? " ≥ " + String(BRI.gr).replace(".", ",") + " mm/6 h" : BRI.farg === "vp" ? " ≥ " + BRI.grV + " m/s" : BRI.farg === "bp" ? " ≥ " + BRI.grB + " m/s" : "") : ""].filter(Boolean).join(" + ");
  $("kartTidBris").textContent = BRIS_ENS[BRI.ens].namn + " " + brisTidTxt(K, K.tider[i]) + (vad ? " · " + vad : "");
  let x = ""; if (dp) { let smx = 0; for (const w of dp.s) if (w > smx) smx = w; x = " · största spridning " + smx.toFixed(1).replace(".", ",") + " hPa"; }
  $("brisStatus").textContent = brisTidTxt(K, K.tider[i]) + x + (saknas.length ? " · ej hämtat för den här tiden: " + [...new Set(saknas)].join(", ") : "");
}
function brisSkala() {
  if (KLU.pa) {   // 12/12: klustervyn har egen färg (andel med nederbörd eller spridning inom klustret)
    const vf = KLU.farg === "vp" || KLU.farg === "bp";
    if (vf) {   // 14/12: vind i scenariot - samma gränsväljare som i Medel + spridning
      const typ = KLU.farg[0], gr = $("brisGr"), vals = typ === "v" ? [10, 15, 20, 25] : [15, 20, 25, 30]; $("brisGrFalt").hidden = false;
      if (gr.dataset.typ !== typ) { gr.textContent = ""; for (const x of vals) gr.add(new Option("≥ " + x + " m/s", String(x))); gr.dataset.typ = typ; }
      gr.value = String(typ === "v" ? BRI.grV : BRI.grB);
      $("brisSkala").innerHTML = BRIS_VP.map(([v, c], k) => '<span' + (k >= 4 ? ' class="mork"' : "") + ' style="background:' + c + '">' + v + (k === BRIS_VP.length - 1 ? "+" : "–" + BRIS_VP[k + 1][0]) + "</span>").join("") +
        " % av klustrets medlemmar har " + (typ === "v" ? "medelvind (10 m) minst " + BRI.grV : "byvind minst " + BRI.grB) + " m/s" + (typ === "b" ? " (högsta under 6 h, bara IFS ENS)" : "");
      return; }
    $("brisGrFalt").hidden = true; const z = KLU.var === "z", sp = KLU.farg === "sprid", l = sp ? BRIS_SPRID : z ? null : BRIS_NBP;
    $("brisSkala").innerHTML = l ? l.map(([v, c], k) => '<span' + (k >= 4 ? ' class="mork"' : "") + ' style="background:' + c + '">' + String(v).replace(".", ",") + (k === l.length - 1 ? "+" : "–" + String(l[k + 1][0]).replace(".", ",")) + "</span>").join("") +
      (sp ? " " + (z ? "dam" : "hPa") + " – spridning inom klustret (standardavvikelse mellan klustrets medlemmar)" : " % av klustrets medlemmar har minst 1 mm på 6 h") : "";
    return; }
  const f = BRI.farg, l = f === "sprid" ? BRIS_SPRID : f === "nbp" ? BRIS_NBP : f === "nbm" ? BRIS_NBM : f === "vm" || f === "bm" ? BRIS_VM : f === "vp" || f === "bp" ? BRIS_VP : null;
  const e = f === "sprid" ? "hPa" : f === "nbp" || f === "vp" || f === "bp" ? "%" : f === "nbm" ? "mm/6 h" : "m/s";
  const grf = f === "nbp" || f === "vp" || f === "bp"; $("brisGrFalt").hidden = !grf;
  if (grf) { const gr = $("brisGr"), typ = f[0], vals = typ === "n" ? [0.5, 1, 2, 5, 10, 20] : typ === "v" ? [10, 15, 20, 25] : [15, 20, 25, 30], enh = typ === "n" ? " mm/6 h" : " m/s";
    const v = typ === "n" ? BRI.gr : typ === "v" ? BRI.grV : BRI.grB;
    if (gr.dataset.typ !== typ) { gr.textContent = ""; for (const x of vals) gr.add(new Option("≥ " + String(x).replace(".", ",") + enh, String(x))); gr.dataset.typ = typ; }
    gr.value = String(v); }
  const txt = f === "sprid" ? " – spridning (standardavvikelse mellan medlemmarna), under 1 hPa ofärgat" : f === "nbp" ? " av medlemmarna har minst " + String(BRI.gr).replace(".", ",") + " mm på 6 h" : f === "nbm" ? " – medlemmarnas medel, 6 h fram till tiden" :
    f === "vp" ? " av medlemmarna har medelvind (10 m) minst " + BRI.grV + " m/s" : f === "bp" ? " av medlemmarna har byvind minst " + BRI.grB + " m/s (högsta under 6 h, bara IFS)" : f === "vm" ? " – medlemmarnas medel av 10 m-vinden" : " – medlemmarnas medel av byvinden (högsta under 6 h, bara IFS)";
  $("brisSkala").innerHTML = l ? l.map(([v, c], k) => '<span' + (k >= 4 ? ' class="mork"' : "") + ' style="background:' + c + '">' + String(v).replace(".", ",") + (k === l.length - 1 ? "+" : "–" + String(l[k + 1][0]).replace(".", ",")) + "</span>").join("") + " " + e + txt : "";
}
function brisEtiketter() {
  const g = $("kBris"); if (!g || !BRI.et.length || typeof isoKantEtiketter !== "function") return;
  g.querySelectorAll(".brisEt").forEach(t => t.remove()); isoKantEtiketter(g, BRI.et, "#1e293b", "brisEt");
}
function brisTips(e) {
  if (ltTips(e)) return true;   // 9/12: lågtrycksprickarna
  const K = brisK(), i = BRI.i; if (!K || i === null) return false;
  const p = kartPunkt(e), fy = KY - 1 - p.y, x = Math.round((p.x - K.x0) / K.s), y = Math.round((fy - K.y0) / K.s);
  if (x < 0 || y < 0 || x >= K.nx || y >= K.ny) { $("kTips").hidden = true; return true; }
  const j = y * K.nx + x, dp = BRI.falt.get(BRI.ens + ":" + BRI.dtg + ":p:" + i), dn = BRI.falt.get(BRI.ens + ":" + BRI.dtg + ":n:" + i), r = [];
  const t = v => v.toFixed(1).replace(".", ",");
  if (dp && isFinite(dp.m[j])) r.push("Marktryck medel " + t(dp.m[j]) + " hPa, spridning ±" + t(dp.s[j]) + " hPa (" + K.medl + " medlemmar)");
  if (dn && isFinite(dn.m[j])) r.push("Nederbörd 6 h: medel " + t(dn.m[j]) + " mm · " + K.nbGr.map((g, q) => "≥" + String(g).replace(".", ",") + ": " + Math.round(dn.antal[q][j] / K.medl * 100) + " %").join(", "));
  if (!r.length) { $("kTips").hidden = true; return true; }
  visaKTips("<b>" + BRIS_ENS[BRI.ens].namn + "</b> " + brisTidTxt(K, K.tider[i]) + "<br>" + r.join("<br>"), e.clientX + 14, e.clientY + 14, true);
  return true;
}
// 14/12: knappen "Visa vinden på kartan" - väljer medelvind i den vy man står i (scenarier eller medel + spridning)
function brisVisaVind() {
  if (KLU.pa) { const e = $("brisKlFarg"); e.value = "vp"; e.dispatchEvent(new Event("change")); }
  else { const e = $("brisFarg"); e.value = "vp"; e.dispatchEvent(new Event("change")); }
  const k = $("karta"); if (k && k.scrollIntoView) k.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
function brisStega(d) {
  const K = brisK(); if (!K || BRI.i === null) return;
  let i = BRI.i; do { i += d; } while (i >= 0 && i < K.tider.length && !(brisHar(K, "p", i) || brisHar(K, "nb", i)));
  if (i < 0 || i >= K.tider.length) return; BRI.i = i; $("brisTid").value = String(i); brisRita(); if (FRI.oppen && !KLU.pa) friVisa();
}

(function brisStart() {
  const m = $("pModell"); if (!m) return;
  m.value = BRI.modell;
  m.addEventListener("change", () => { BRI.modell = m.value; lagra("mt:pModell", BRI.modell); brisLage(); if (!brisPa() && typeof probVisa === "function") probVisa(); });
  const ev = $("brisEns"); for (const k in BRIS_ENS) ev.add(new Option(BRIS_ENS[k].lang, k)); ev.value = BRI.ens;
  ev.addEventListener("change", () => { BRI.ens = ev.value; const u = $("underrubrik"); if (u) u.textContent = "Sannolikhet · " + BRIS_ENS[BRI.ens].lang + " – marktryck och nederbörd på beställning"; lagra("mt:brisEns", BRI.ens); KLU.set = BRI.ens + (KLU.var === "z" && BRI.ens !== "bris" ? "z" : ""); KLU.sokT = true; KLU.val = 0; KLU.t = -1; BRI.dtg = null; BRI.i = null; BRI.nyckel = ""; BRI.idx = null; brisUppdatera(true); });
  $("brisKor").addEventListener("change", () => { BRI.dtg = $("brisKor").value || (BRI.ens === "bris" ? null : ""); BRI.i = null; BRI.nyckel = ""; brisFyllTider(); brisHamtRad(); brisRita();
    clearTimeout(BRI.poll); BRI.poll = brisPagar() ? setTimeout(() => brisUppdatera(false), 20000) : null; });
  $("brisTid").addEventListener("change", () => { BRI.i = $("brisTid").value === "" ? null : +$("brisTid").value; brisRita(); if (FRI.oppen && !KLU.pa) friVisa(); });
  $("brisBak").addEventListener("click", () => brisStega(-1));
  $("brisFram").addEventListener("click", () => brisStega(1));
  $("brisHamtP").addEventListener("click", () => brisBestall("p"));
  $("brisHamtNb").addEventListener("click", () => brisBestall("nb"));
  $("brisHamtB").addEventListener("click", () => brisBestall("bada"));
  $("brisHamtV").addEventListener("click", () => brisBestall("v"));
  $("brisMetKnapp").addEventListener("click", () => metVisa());
  $("brisMetStang").addEventListener("click", metStang);
  const b = $("brisMedel"); b.setAttribute("aria-pressed", String(BRI.medel));
  b.addEventListener("click", () => { BRI.medel = !BRI.medel; lagra("mt:brisMedel", BRI.medel ? "ja" : "nej"); b.setAttribute("aria-pressed", String(BRI.medel)); brisRita(); });
  const fa = $("brisFarg"); for (const k in BRIS_FARG) fa.add(new Option(BRIS_FARG[k], k)); fa.value = BRI.farg;
  fa.addEventListener("change", () => { BRI.farg = fa.value; lagra("mt:brisFarg", BRI.farg); brisRita(); });
  const gr = $("brisGr"); for (const v of [0.5, 1, 2, 5, 10, 20]) gr.add(new Option("≥ " + String(v).replace(".", ",") + " mm/6 h", String(v))); gr.value = String(BRI.gr); if (!gr.value) { gr.value = "1"; BRI.gr = 1; }
  gr.addEventListener("change", () => { const t = gr.dataset.typ || "n";
    if (t === "v") { BRI.grV = +gr.value; lagra("mt:brisGrV", gr.value); } else if (t === "b") { BRI.grB = +gr.value; lagra("mt:brisGrB", gr.value); } else { BRI.gr = +gr.value; lagra("mt:brisGr", gr.value); }
    brisSkala(); brisRita(); });
  // 12/12 (Jakob): scenarierna visas direkt; "Medel och sannolikhet" är den andra vyn (i stället för knappen Visa kluster)
  const klLage = async pa => { if (KLU.pa === pa) return; KLU.pa = pa; lagra("mt:klPa", pa ? "ja" : "nej"); if (pa) await klLasIndex();
    if (pa) { KLU.t = -1; KLU.sokT = true; } else { BRI.i = null; brisFyllTider(); }   // 14/12: samma tid i den andra vyn
    klPanel(); brisHamtRad(); BRI.nyckel = ""; brisRita(); ritaMarkorer(); if (FRI.oppen) friVisa(); };
  $("brisKlPa").addEventListener("click", () => klLage(true)); $("brisVyMedel").addEventListener("click", () => klLage(false));
  $("brisKlNorm").addEventListener("change", e => { KLU.norm = e.target.value === "ja"; lagra("mt:klNorm", KLU.norm ? "ja" : "nej"); klVy(); KLU.val = 0; KLU.t = -1; KLU.visaMedlem = null; klPanel(); BRI.nyckel = ""; brisRita(); if (FRI.oppen) friVisa(); });
  $("brisKlFarg").addEventListener("change", e => { KLU.farg = e.target.value; lagra("mt:klFarg", KLU.farg); brisSkala(); brisRita(); });
  $("brisKlSet").addEventListener("change", () => { KLU.set = $("brisKlSet").value; lagra("mt:klSet", KLU.set); KLU.sokT = true; KLU.val = 0; KLU.t = -1; klPanel(); brisRita(); if (FRI.oppen) friVisa(); });
  $("brisKlF").addEventListener("change", () => { KLU.f = +$("brisKlF").value; lagra("mt:klF", String(KLU.f)); KLU.val = 0; KLU.t = -1; klPanel(); brisRita(); if (FRI.oppen) friVisa(); });
  if ($("brisKlMetod")) { $("brisKlMetod").value = KLU.metod; $("brisKlMetod").addEventListener("change", e => { KLU.metod = e.target.value; lagra("mt:klMetod", KLU.metod); klVy();
    KLU.val = 0; KLU.t = -1; KLU.visaMedlem = null; klPanel(); BRI.nyckel = ""; brisRita(); if (FRI.oppen) friVisa(); }); }
  if ($("brisKlOver")) $("brisKlOver").addEventListener("change", e => { KLU.perTid = e.target.value === "tid"; lagra("mt:klPerTid", KLU.perTid ? "ja" : "nej"); KLU.val = 0; KLU.visaMedlem = null; klPanel(); brisRita(); if (FRI.oppen) friVisa(); });
  $("brisKlT").addEventListener("change", () => { KLU.t = +$("brisKlT").value; if (KLU.perTid) KLU.val = 0; klPanel(); brisRita(); if (FRI.oppen) friVisa(); });
  const klSteg = d => { const F = klFonster(); if (!F) return; KLU.t = Math.max(0, Math.min(F.tider.length - 1, KLU.t + d)); if (KLU.perTid) KLU.val = 0; klPanel(); brisRita(); if (FRI.oppen) friVisa(); };
  $("brisKlBak").addEventListener("click", () => klSteg(-1)); $("brisKlFram").addEventListener("click", () => klSteg(1));
  $("brisKlOm").addEventListener("click", klOmFraga);
  klStatusSatt(KLU.om);
  $("brisFrimKnapp").addEventListener("click", () => friVisa());
  // 14/12: vindrosor i serie (val i meteogramrutan) och vindros i kartan
  $("brisMetRut").addEventListener("click", e => { const b = e.target.closest("[data-rossteg]"); if (!b) return; MET.steg = +b.dataset.rossteg; lagra("mt:rosSteg", String(MET.steg)); metVisa(); });
  if ($("brisRosKnapp")) { $("brisRosKnapp").addEventListener("click", () => rosKartaLage(!ROSK.pa));
    $("brisRosRensa").addEventListener("click", () => { ROSK.pkt = []; $("brisRosRensa").hidden = true; rosKartaRita(); }); }
  $("brisKlVar").addEventListener("change", () => { KLU.var = $("brisKlVar").value; lagra("mt:klVar", KLU.var); KLU.sokT = true; KLU.val = 0; KLU.t = -1; KLU.set = ""; klPanel(); brisRita(); if (FRI.oppen) friVisa(); });
  const lv = $("brisLt"); lv.value = LT.lage; lv.addEventListener("change", () => { LT.lage = lv.value; lagra("mt:ltLage", LT.lage); ltRita(); });
  const lg = $("brisLtGr"); lg.value = String(LT.gr); lg.addEventListener("change", () => { LT.gr = +lg.value; lagra("mt:ltGr", lg.value); ltRita(); });
  $("brisFrimStang").addEventListener("click", friStang);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && klRepTillbaka()) return; if (e.key === "Escape" && FRI.oppen) friStang(); if (e.key === "Escape" && MET.oppen) metStang(); });
  const st = $("brisSteg"); st.value = String(BRI.steg); st.addEventListener("change", () => { BRI.steg = +st.value; lagra("mt:brisSteg", String(BRI.steg)); brisRita(); });
  let senast = ""; new MutationObserver(() => { const k = String(brisPa()); if (k !== senast) { senast = k; brisLage(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  const svg = $("karta"); if (svg) new MutationObserver(() => { if (!brisPa()) return; clearTimeout(BRI.etT); BRI.etT = setTimeout(() => {
    brisEtiketter(); const fs = vb.w / 30; document.querySelectorAll(".brisHL").forEach(t => { t.setAttribute("font-size", fs); t.setAttribute("stroke-width", fs / 7); });
    document.querySelectorAll(".brisHLv").forEach(t => { const h = t.previousSibling; if (h) t.setAttribute("y", +h.getAttribute("y") + fs * 0.78); t.setAttribute("font-size", fs * 0.4); t.setAttribute("stroke-width", fs / 14); }); }, 80); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  setTimeout(brisLage, 0);
})();

// ---------- 2/12: METEOGRAM och VINDROS per kluster för en fri punkt (Jakob "Kör") ----------
// Punktserierna skrivs av kluster.py: <modell>/<dtg>/<namn>_<blk>.bin.gz, 6 x 6 punkter av 40 km-rutnätet per fil,
// alla medlemmar och alla tider. Punkten = Lat/Lon-fälten överst (närmaste rutnätspunkt).
let MET = { oppen: false, bin: new Map() };
const ROS_KL = [[0, "#dbeafe"], [5, "#93c5fd"], [10, "#facc15"], [15, "#f97316"], [20, "#dc2626"]];   // m/s
function metStang() { MET.oppen = false; const d = $("brisMet"); if (d) d.hidden = true; }
async function metBlock(m, S, nr) {
  const k = m + S.dtg + S.namn + ":" + nr; if (MET.bin.has(k)) return MET.bin.get(k);
  const r = await fetch(BRIS_MS + "r2/" + m + "/" + S.dtg + "/" + S.namn + "_" + nr + ".bin.gz", { signal: AbortSignal.timeout(40000) }); if (!r.ok) throw new Error(kluNamn(m) + ": punktserie saknas (" + r.status + ")");
  let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const u = new Uint16Array(buf); MET.bin.set(k, u); if (MET.bin.size > 12) MET.bin.delete(MET.bin.keys().next().value); return u;
}
const kvant = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i); };
// 14/12 (felrapport 18): punktens serier för alla medlemmar - används av meteogrammet, vindrosorna och rosen i kartan
async function metData(lat, lon) {
  await klLasIndex(); const I = KLU.idx; if (!I || !I.serier) return { fel: "Inga punktserier än – de skapas efter nästa hämtning (eller tryck Räkna om)." };
  const G = I.rutnat, rf = rutaF(lat, lon), ix = Math.round((rf.fx - G.x0) / G.s), iy = Math.round((rf.fy - G.y0) / G.s);
  if (ix < 0 || iy < 0 || ix >= G.nx || iy >= G.ny) return { fel: "Punkten ligger utanför området (Skandinavien med omnejd)." };
  const gp = franRuta(G.x0 + ix * G.s, G.y0 + iy * G.s);
  // vilka medlemmar: i klusterläge klustrets modeller och grupper, annars vald ensemble
  let mods, grupp = null, F = null, Tval = null;
  if (KLU.pa && klFonster()) { F = klFonster(); mods = F.modeller.filter(m => I.serier[m]); grupp = {}; F.kluster.forEach((c, j) => { for (const [m, l] of Object.entries(c.vilka || {})) for (const q of l) grupp[m + q] = j; }); Tval = F.tider[KLU.t]; }
  else { mods = I.serier[BRI.ens] ? [BRI.ens] : []; const K = brisK(); if (K && BRI.i !== null) Tval = K.tider[BRI.i]; }
  if (!mods.length) return { fel: "Ingen punktserie för " + BRIS_ENS[BRI.ens].namn + " än." };
  const BL = I.serier[mods[0]].bl, nbx = I.serier[mods[0]].nbx, nr = Math.floor(iy / BL) * nbx + Math.floor(ix / BL), inne = (iy % BL) * BL + (ix % BL);
  const medl = [], fel = [];   // {m, q, j, tider[], p[], n[], f[], dir[], g[]}
  for (const m of mods) {
    const S = I.serier[m]; let u; try { u = await metBlock(m, S, nr); } catch (e) { fel.push(e.message); continue; }
    const nt = S.tider.length, M = S.medl, per = nt * M * BL * BL, vi = t => S.vars.indexOf(t);
    const val = (t, ti, q) => { const k = vi(t); if (k < 0) return NaN; const w = u[k * per + (ti * M + q) * BL * BL + inne]; return w === 65535 ? NaN : w; };
    for (let q = 0; q < M; q++) {
      const x = { m, q, j: grupp ? grupp[m + q] : 0, rep: false, tider: S.tider, p: [], n: [], f: [], dir: [], g: [] };
      if (grupp && x.j === undefined) continue;
      for (let ti = 0; ti < nt; ti++) {
        x.p.push(val("p", ti, q) * 0.1); x.n.push(val("n", ti, q) * 0.1);
        const uu = val("u", ti, q) * 0.1 - 100, vv = val("v", ti, q) * 0.1 - 100;
        x.f.push(Math.hypot(uu, vv)); x.dir.push((Math.atan2(-uu, -vv) * 180 / Math.PI + 360) % 360); x.g.push(val("g", ti, q) * 0.1);
      }
      if (F) x.rep = F.kluster.some((c, j) => j === x.j && c.rep[0] === m && c.rep[1] === q);
      medl.push(x);
    }
  }
  return { I, G, gp, mods, grupp, F, Tval, medl, fel };
}
const metKor = (D, lista) => (lista || D.mods).map(m => kluNamn(m) + " " + brisDtgTxt(D.I.serier[m].dtg)).join(", ");
// En vindros som SVG-text. urval = medlemmar, tider = giltighetstider som räknas in. storlek: C = halva bredden.
function rosSvg(urval, tider, under, C, extra) {
  const R = C - 14, sek = Array.from({ length: 8 }, () => ROS_KL.map(() => 0)); let ant = 0;
  for (const x of urval) for (const t of tider) { const i = x.tider.indexOf(t); if (i < 0 || !isFinite(x.f[i])) continue;
    const s8 = Math.round(x.dir[i] / 45) % 8; let kl = 0; for (const [k, [g]] of ROS_KL.entries()) if (x.f[i] >= g) kl = k; sek[s8][kl]++; ant++; }
  if (!ant) return { svg: "", ant: 0 };
  const max = Math.max(...sek.map(a => a.reduce((s, w) => s + w, 0))) / ant, fs = extra && extra.fs || Math.max(8, C / 9.2);
  let g = "<circle cx='" + C + "' cy='" + C + "' r='" + R + "' fill='" + (extra && extra.fyll || "none") + "' stroke='#e2e8f0'/><circle cx='" + C + "' cy='" + C + "' r='" + R / 2 + "' fill='none' stroke='#f1f5f9'/>";
  ["N", "NO", "O", "SO", "S", "SV", "V", "NV"].forEach((nm, s8) => { const a = s8 * Math.PI / 4; if (!(extra && extra.baraNS) || s8 % 2 === 0) g += "<text x='" + (C + (R + fs * 0.9) * Math.sin(a)) + "' y='" + (C - (R + fs * 0.9) * Math.cos(a) + fs * 0.38) + "' font-size='" + fs + "' text-anchor='middle' fill='#64748b'>" + nm + "</text>";
    let r0 = 0; sek[s8].forEach((w, kl) => { if (!w) return; const r1 = r0 + w / ant / max * R, a0 = a - Math.PI / 8 * 0.85, a1 = a + Math.PI / 8 * 0.85, pt = (r, b) => (C + r * Math.sin(b)).toFixed(1) + " " + (C - r * Math.cos(b)).toFixed(1);
      g += "<path d='M" + pt(r0, a0) + "L" + pt(r1, a0) + "A" + r1.toFixed(1) + " " + r1.toFixed(1) + " 0 0 1 " + pt(r1, a1) + "L" + pt(r0, a1) + (r0 > 0 ? "A" + r0.toFixed(1) + " " + r0.toFixed(1) + " 0 0 0 " + pt(r0, a0) : "") + "Z' fill='" + ROS_KL[kl][1] + "' stroke='#fff' stroke-width='.5'/>"; r0 = r1; }); });
  const rader = under ? under(ant, max) : [];
  rader.forEach((r, k) => { g += "<text x='" + C + "' y='" + (2 * C + fs * 1.25 * (k + 1)) + "' font-size='" + fs + "' text-anchor='middle' fill='#111'>" + r + "</text>"; });
  return { inre: g, ant, max, h: 2 * C + fs * 1.25 * rader.length + 4, svg: "<svg viewBox='0 0 " + 2 * C + " " + (2 * C + fs * 1.25 * rader.length + 4) + "' class='rosSvg'>" + g + "</svg>" };
}
// 14/12 (Jakob "Kör 3"): vindrosor efter varandra genom hela prognosen - per dygn (förval) eller per 12 h. mt:rosSteg = 24 | 12 | 0
// (0 = som förut: en ros för klusterfönstret resp. vald tid ±6 h).
MET.steg = ["24", "12", "0"].includes(lasa("mt:rosSteg")) ? +lasa("mt:rosSteg") : 24;
function rosLador(allaT, steg) {   // [{ t0, t1, tider, namn }] - UTC-dygn eller halvdygn, bara lådor som inte passerat
  const L = new Map(), ms = steg * 3600e3, dn = ["sön", "mån", "tis", "ons", "tor", "fre", "lör"];
  for (const t of allaT) { const k = Math.floor(t / ms) * ms; if (!L.has(k)) L.set(k, []); L.get(k).push(t); }
  return [...L.entries()].sort((a, b) => a[0] - b[0]).filter(([k]) => k + ms > Date.now() - 6 * 3600e3).map(([k, tider]) => { const d = new Date(k);
    return { t0: k, t1: k + ms, tider, namn: dn[d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + (steg === 12 ? " " + p2(d.getUTCHours()) + "–" + p2((d.getUTCHours() + 12) % 24 || 24) + "Z" : "") }; });
}
async function metVisa() {
  const d = $("brisMet"), rut = $("brisMetRut"), rub = $("brisMetRub"); MET.oppen = true; d.hidden = false; rut.innerHTML = ""; rub.textContent = "Hämtar …";
  const lat = parseFloat(String($("lat").value).replace(",", ".")), lon = parseFloat(String($("lon").value).replace(",", "."));
  if (!isFinite(lat) || !isFinite(lon)) { rub.textContent = "Välj en punkt först (Lat/Lon överst eller Fri punkt på kartan)."; return; }
  const D = await metData(lat, lon); if (D.fel && !D.medl) { rub.textContent = D.fel; return; }
  const { I, gp, mods, grupp, F, Tval, medl, fel } = D;
  if (!MET.oppen) return;
  if (!medl.length) { rub.textContent = fel.join("; ") || "Inga medlemmar."; return; }
  const nGr = grupp ? F.kluster.length : 1, bok = "ABCDE", farg = j => grupp ? KLF[j] : "#475569";
  const allaT = [...new Set(medl.flatMap(x => x.tider))].sort((a, b) => a - b);
  const harV = medl.some(x => x.f.some(isFinite)), harG = medl.some(x => x.g.some(isFinite)), harN = medl.some(x => x.n.some(isFinite));
  // ---- meteogram ----
  const W = 940, Lm = 52, Rm = 14, ph = 120, gap = 26, paneler = [["p", "Marktryck (hPa)"]].concat(harN ? [["n", "Nederbörd 6 h (mm)"]] : [], harV ? [["f", "Medelvind 10 m (m/s)"]] : [], harG ? [["g", "Byvind (m/s, IFS)"]] : []);
  const H = paneler.length * (ph + gap) + 30, t0 = allaT[0], t1 = allaT[allaT.length - 1], X = t => Lm + (t - t0) / (t1 - t0) * (W - Lm - Rm);
  let svg = "<svg viewBox='0 0 " + W + " " + H + "' class='metSvg'>";
  for (let t = Math.ceil(t0 / 86400e3) * 86400e3; t <= t1; t += 86400e3) { const d = new Date(t);
    svg += "<line x1='" + X(t) + "' x2='" + X(t) + "' y1='4' y2='" + (H - 22) + "' stroke='#e2e8f0'/><text x='" + (X(t) + 3) + "' y='" + (H - 8) + "' font-size='11' fill='#475569'>" + ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + "</text>"; }
  if (F) svg += "<rect x='" + X(F.tider[0]) + "' y='4' width='" + Math.max(2, X(F.tider[F.tider.length - 1]) - X(F.tider[0])) + "' height='" + (H - 26) + "' fill='#ede9fe' opacity='.55'/>";
  if (Tval) svg += "<line x1='" + X(Tval) + "' x2='" + X(Tval) + "' y1='4' y2='" + (H - 22) + "' stroke='#7c3aed' stroke-dasharray='3 3'/>";
  paneler.forEach(([v, namn], k) => {
    const y0 = 6 + k * (ph + gap), stat = [];
    for (let j = 0; j < nGr; j++) { const rad = [];
      for (const t of allaT) { const a = medl.filter(x => x.j === j).map(x => { const i = x.tider.indexOf(t); return i < 0 ? NaN : x[v][i]; }).filter(isFinite);
        rad.push(a.length >= 3 ? { t, q10: kvant(a, .1), q25: kvant(a, .25), q50: kvant(a, .5), q75: kvant(a, .75), q90: kvant(a, .9) } : null); }
      stat.push(rad); }
    let mn = Infinity, mx = -Infinity; for (const rad of stat) for (const z of rad) if (z) { mn = Math.min(mn, z.q10); mx = Math.max(mx, z.q90); }
    if (!isFinite(mn)) return; if (v !== "p") mn = 0; if (mx - mn < (v === "p" ? 8 : 2)) mx = mn + (v === "p" ? 8 : 2);
    const Y = w => y0 + ph - (w - mn) / (mx - mn) * ph, steg = v === "p" ? (mx - mn > 40 ? 10 : 5) : (mx - mn > 20 ? 5 : mx - mn > 8 ? 2 : 1);
    // 14/12 (Jakob "Kör 2"): körningen står i varje diagram (bara modeller som har den variabeln)
    const medV = [...new Set(medl.filter(x => x[v].some(isFinite)).map(x => x.m))];
    svg += "<text x='" + Lm + "' y='" + (y0 + 10) + "' font-size='12' font-weight='600' fill='#111' stroke='#fff' stroke-width='3' paint-order='stroke'>" + namn + "<tspan font-weight='400' fill='#475569'> · " + metKor(D, medV) + "</tspan></text>";
    for (let w = Math.ceil(mn / steg) * steg; w <= mx; w += steg) svg += "<line x1='" + Lm + "' x2='" + (W - Rm) + "' y1='" + Y(w) + "' y2='" + Y(w) + "' stroke='#f1f5f9'/><text x='" + (Lm - 4) + "' y='" + (Y(w) + 4) + "' font-size='10' text-anchor='end' fill='#64748b'>" + w + "</text>";
    stat.forEach((rad, j) => { const z = rad.filter(Boolean); if (z.length < 2) return; const fa = farg(j);
      const band = (a, b) => "M" + z.map(p => X(p.t).toFixed(1) + " " + Y(p[a]).toFixed(1)).join("L") + "L" + z.slice().reverse().map(p => X(p.t).toFixed(1) + " " + Y(p[b]).toFixed(1)).join("L") + "Z";
      if (!grupp) svg += "<path d='" + band("q10", "q90") + "' fill='" + fa + "' opacity='.12'/>";
      svg += "<path d='" + band("q25", "q75") + "' fill='" + fa + "' opacity='" + (grupp ? .22 : .25) + "'/>";
      svg += "<path d='M" + z.map(p => X(p.t).toFixed(1) + " " + Y(p.q50).toFixed(1)).join("L") + "' fill='none' stroke='" + fa + "' stroke-width='2'/>"; });
    for (const x of medl.filter(x => x.rep)) { const pts = x.tider.map((t, i) => [t, x[v][i]]).filter(([, w]) => isFinite(w));
      if (pts.length > 1) svg += "<path d='M" + pts.map(([t, w]) => X(t).toFixed(1) + " " + Y(w).toFixed(1)).join("L") + "' fill='none' stroke='" + farg(x.j) + "' stroke-width='1' stroke-dasharray='4 3'/>"; }
    svg += "<rect x='" + Lm + "' y='" + y0 + "' width='" + (W - Lm - Rm) + "' height='" + ph + "' fill='none' stroke='#cbd5e1'/>";
  });
  svg += "</svg>";
  // ---- vindrosor ----
  let ros = "";
  const stegVal = "<span class='rosVal'>Vindrosor: " + [[24, "per dygn"], [12, "per 12 h"], [0, F ? "hela klusterfönstret" : "vald tid ±6 h"]].map(([v, t]) => "<button type='button' class='sek liten' data-rossteg='" + v + "' aria-pressed='" + (MET.steg === v) + "'>" + t + "</button>").join("") + "</span>";
  const skala = "riktning vinden kommer ifrån, färg = medelvind: " + ROS_KL.map(([v, c], k) => "<span class='ltPrick' style='background:" + c + "'></span>" + v + (k === ROS_KL.length - 1 ? "+" : "–" + ROS_KL[k + 1][0])).join(" ") + " m/s";
  if (harV) {
    const medV = [...new Set(medl.filter(x => x.f.some(isFinite)).map(x => x.m))], kor = metKor(D, medV);
    if (MET.steg === 0) {
      const fonster = F ? F.tider : Tval ? [Tval - 6 * 3600e3, Tval, Tval + 6 * 3600e3] : [];
      for (let j = 0; j < nGr; j++) { const r = rosSvg(medl.filter(x => x.j === j), fonster, (ant, max) => [(grupp ? "<tspan font-weight='700' fill='" + KLF[j] + "'>" + bok[j] + "</tspan> · " : "") + ant + " värden, yttre ring " + Math.round(max * 100) + " %", kor], 92); ros += r.svg; }
      ros = "<div class='rosRad'>" + stegVal + " <b>Vindros " + (F ? "i klusterfönstret (" + KLU_F[F.nr] + ")" : "kring vald tid (±6 h)") + "</b> – " + skala + "</div><div class='rosRut'>" + ros + "</div>";
    } else {
      // en kolumn per dygn/halvdygn, en rad per kluster - rullas i sidled, tiden står över varje kolumn
      const lador = rosLador(allaT.filter(t => medl.some(x => { const i = x.tider.indexOf(t); return i >= 0 && isFinite(x.f[i]); })), MET.steg);
      let tab = "<table class='rosTab'><thead><tr>" + (grupp ? "<th></th>" : "") + lador.map(L => "<th" + (Tval >= L.t0 && Tval < L.t1 ? " class='nu'" : "") + ">" + L.namn + "</th>").join("") + "</tr></thead><tbody>";
      for (let j = 0; j < nGr; j++) { const urval = medl.filter(x => x.j === j); if (!urval.some(x => x.f.some(isFinite))) continue;
        tab += "<tr>" + (grupp ? "<th style='color:" + KLF[j] + "'>" + bok[j] + "</th>" : "") + lador.map(L => { const r = rosSvg(urval, L.tider, (ant, max) => [ant + " v · ring " + Math.round(max * 100) + " %"], 62, { baraNS: true }); return "<td" + (Tval >= L.t0 && Tval < L.t1 ? " class='nu'" : "") + ">" + (r.svg || "–") + "</td>"; }).join("") + "</tr>"; }
      tab += "</tbody></table>";
      ros = "<div class='rosRad'>" + stegVal + " <b>Vindrosor " + (MET.steg === 24 ? "per dygn (00–24Z)" : "per 12 h") + "</b> · " + kor + " – " + skala + ". Varje ros = alla medlemmar" + (grupp ? " i klustret" : "") + " vid tiderna i rutan (var 6:e timme); \"v\" = antal värden, ring = andelen i den vanligaste riktningen. Markerad kolumn = kartans tid.</div><div class='rosRull'>" + tab + "</div>";
    }
  } else ros = "<p class='karttips'>Ingen vind hämtad för " + mods.map(kluNamn).join("/") + " – tryck Hämta vind för att få vindros och vind i meteogrammet.</p>";
  rut.innerHTML = svg + ros + (fel.length ? "<div class='frimFel'>" + fel.join("; ") + "</div>" : "");
  rub.textContent = "Meteogram " + lat.toFixed(2).replace(".", ",") + "° N " + lon.toFixed(2).replace(".", ",") + "° O (närmaste punkt i 40 km-rutnätet: " + gp.lat.toFixed(2).replace(".", ",") + ", " + gp.lon.toFixed(2).replace(".", ",") + ") · " +
    "körning " + metKor(D) + " · " + medl.length + " medlemmar · " +
    (grupp ? "band = 25–75 % per kluster, linje = median, streckad = klustrets representant, lila fält = klusterfönstret" : "mörkt band 25–75 %, ljust 10–90 %, linje = median");
}
// 14/12 (felrapport 18, Jakob "Kör 4"): VINDROS I KARTAN. Knappen "Vindros i kartan" (#brisRosKnapp) slår på läget: ett klick
// på kartan ritar en liten ros där för kartans tid ±6 h (i scenariovyn det visade klustrets medlemmar, annars alla). Upp
// till 8 rosor ligger kvar och följer med när tiden byts. Klick på en ros = hela meteogrammet för den punkten.
const ROSK = { pa: false, pkt: [], tok: 0 };
function brisTidSatt(T) { if (T && T !== BRI.T) { BRI.T = T; clearTimeout(ROSK.zt); ROSK.zt = setTimeout(rosKartaRita, 200); } }
function rosKartaLage(pa) {
  ROSK.pa = pa; const b = $("brisRosKnapp"); if (b) b.setAttribute("aria-pressed", String(pa)); const r = $("brisRosRensa"); if (r) r.hidden = !ROSK.pkt.length;
  document.body.classList.toggle("rosKarta", pa && brisPa());
  if (pa) $("brisStatus").textContent = "Vindros i kartan: klicka på kartan där du vill ha en ros (kartans tid ±6 h, närmaste punkt i 40 km-rutnätet). Klick på en ros öppnar meteogrammet där.";
}
function brisRosKlick(e, mal) {
  if (!brisPa()) return false;
  const tr = mal && mal.closest ? mal.closest(".rosK") : null;
  if (tr) { $("lat").value = (+tr.dataset.lat).toFixed(4); $("lon").value = (+tr.dataset.lon).toFixed(4); metVisa(); return true; }
  if (!ROSK.pa) return false;
  const p = kartPunkt(e), ll = franRuta(p.x, KY - 1 - p.y); if (!ll || !isFinite(ll.lat)) return true;
  ROSK.pkt.push({ lat: ll.lat, lon: ll.lon }); if (ROSK.pkt.length > 8) ROSK.pkt.shift();
  const r = $("brisRosRensa"); if (r) r.hidden = false; rosKartaRita(); return true;
}
async function rosKartaRita() {
  const g = $("kBrisRos"); if (!g) return; const tok = ++ROSK.tok;
  if (!brisPa() || !ROSK.pkt.length) { g.textContent = ""; return; }
  const T = BRI.T, tider = T ? [T - 6 * 3600e3, T, T + 6 * 3600e3] : [], C = 62, sk = vb.w * 0.085 / C, delar = [], fel = [];
  for (const P of ROSK.pkt) {
    let D; try { D = await metData(P.lat, P.lon); } catch (e) { fel.push(e.message); continue; } if (tok !== ROSK.tok) return;
    if (!D.medl) { fel.push(D.fel); continue; }
    const urval = D.grupp ? D.medl.filter(x => x.j === KLU.val) : D.medl, medV = [...new Set(urval.filter(x => x.f.some(isFinite)).map(x => x.m))];
    const r = rosSvg(urval, tider, (ant, max) => [(D.grupp ? "kluster " + "ABCDE"[KLU.val] + " · " : "") + "ring " + Math.round(max * 100) + " %", metKor(D, medV)], C, { baraNS: true, fyll: "rgba(255,255,255,.88)", fs: 11.5 });
    const m = tillKarta(D.gp.lat, D.gp.lon);
    if (!r.ant) { fel.push("ingen vind vid " + D.gp.lat.toFixed(1) + ", " + D.gp.lon.toFixed(1) + (medV.length ? " för den tiden" : " (vind inte hämtad för " + D.mods.map(kluNamn).join("/") + ")")); continue; }
    delar.push("<g class='rosK' data-lat='" + D.gp.lat + "' data-lon='" + D.gp.lon + "' transform='translate(" + (m.x - C * sk) + " " + (m.y - C * sk) + ") scale(" + sk + ")' style='cursor:pointer'><title>Vindros " + D.gp.lat.toFixed(2) + "° N " + D.gp.lon.toFixed(2) + "° O – klicka för meteogram</title><rect x='-4' y='-4' width='" + (2 * C + 8) + "' height='" + (r.h + 6) + "' rx='8' fill='rgba(255,255,255,.8)' stroke='#94a3b8' stroke-width='1'/>" + r.inre + "</g>");
  }
  if (tok !== ROSK.tok) return;
  g.innerHTML = delar.join("");
  if (fel.length) $("brisStatus").textContent = "Vindros i kartan: " + [...new Set(fel)].join("; ") + ".";
}
// 9/12 (Jakob): lågtryckens prickar/ringar ska behålla sin storlek på skärmen när man zoomar - rita om efter zoom
// (radien räknas från vb.w i ltRita; förut ritades de bara om när tid/läge ändrades och blev då förstorade)
{ const _rm = ritaMarkorer; ritaMarkorer = function () { _rm.apply(this, arguments);
    try { if (typeof LT !== "undefined" && LT.lage !== "av") { clearTimeout(LT.zt); LT.zt = setTimeout(ltRita, 150); } } catch (e) {}
    try { if (ROSK.pkt.length || $("kBrisRos") && $("kBrisRos").childNodes.length) { clearTimeout(ROSK.zt); ROSK.zt = setTimeout(rosKartaRita, 180); } } catch (e) {} }; }

// 9/12 (Jakob): "Räkna om" frågar VAD som ska räknas om. Bara modeller vars senast hämtade körning är nyare än
// klustren går att välja (utan ny data blir resultatet detsamma). Mellanservern släpper bara igenom vad = p/nb/bada/v,
// så valet skickas som p = Bris, nb = AIFS, v = IFS, bada = alla med ny data (kluster.py, vilka_modeller).
const KL_OM_KOD = { bris: "p", aifs: "nb", ifs: "v" };
async function klOmFraga() {
  let ruta = $("brisKlOmVal");
  if (!ruta) { ruta = document.createElement("div"); ruta.id = "brisKlOmVal"; ruta.className = "klOmVal"; $("brisKlOm").closest(".falt").appendChild(ruta); }
  if (!ruta.hidden && ruta.dataset.oppen) { ruta.hidden = true; delete ruta.dataset.oppen; return; }
  ruta.hidden = false; ruta.dataset.oppen = "1"; ruta.textContent = "Kollar vilka körningar som är hämtade …";
  const kl = (KLU.idx && KLU.idx.korningar) || {}, rad = [];
  for (const m of ["bris", "aifs", "ifs"]) { let senast = null;
    try { const r = await fetch(BRIS_MS + "r2/" + m + "/index.json?t=" + Math.floor(Date.now() / 60e3), { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (r.ok) { const k = Object.keys((await r.json()).korningar || {}).sort(); senast = k[k.length - 1] || null; } } catch (e) {}
    rad.push({ m, senast, kl: kl[m] || null, ny: !!senast && (!kl[m] || senast > kl[m]) }); }
  const txt = d => d ? brisDtgTxt(d) : "–", nya = rad.filter(x => x.ny);
  let h = "<b>Vad vill du räkna om?</b>";
  for (const x of rad) h += "<label class='" + (x.ny ? "" : "dim") + "'><input type='radio' name='klOm' value='" + x.m + "'" + (x.ny ? "" : " disabled") + "> " + kluNamn(x.m) + ": " +
    (x.ny ? "ny data – hämtad " + txt(x.senast) + ", klustren bygger på " + txt(x.kl) : !x.senast ? "inget hämtat" : "redan räknad (" + txt(x.kl) + ")") + "</label>";
  if (nya.length > 1) h += "<label><input type='radio' name='klOm' value='alla' checked> Alla med ny data (" + nya.map(x => kluNamn(x.m)).join(", ") + ")</label>";
  h += nya.length ? "<div class='rad'><button class='sek liten' id='klOmKor'>Räkna</button> <button class='sek liten' id='klOmAvbryt'>Avbryt</button></div>"
    : "<div class='dim'>Inget nytt att räkna – klustren bygger redan på de senast hämtade körningarna. Hämta tryck för en modell först.</div><div class='rad'><button class='sek liten' id='klOmAvbryt'>Stäng</button></div>";
  ruta.innerHTML = h;
  if (nya.length === 1) ruta.querySelector("input[value='" + nya[0].m + "']").checked = true;
  $("klOmAvbryt").addEventListener("click", () => { ruta.hidden = true; delete ruta.dataset.oppen; });
  if (!nya.length) return;
  $("klOmKor").addEventListener("click", async () => {
    const val = (ruta.querySelector("input[name='klOm']:checked") || {}).value; if (!val) return;
    ruta.hidden = true; delete ruta.dataset.oppen;
    klStatusSatt({ t: Date.now(), skapad: KLU.idx && KLU.idx.skapad || "", steg: "bestall" });
    try { const r = await fetch(BRIS_MS + "bris/bestall?vad=" + (val === "alla" ? "bada" : KL_OM_KOD[val]) + "&modell=kluster", { cache: "no-store", signal: AbortSignal.timeout(30000) }), j = await r.json();
      klStatusSatt(j.fel ? { ...KLU.om, steg: "fel", fel: j.fel } : { ...KLU.om, steg: "raknar" }); } catch (e) { klStatusSatt({ ...KLU.om, steg: "fel", fel: e.message }); } });
}
