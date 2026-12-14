// Modelltittaren - KOMBINERAD SANNOLIKHET (NYTT 21/11)
// Två (eller tre) fält räknas ihop PER MEDLEM och TIMME: en medlem räknas om villkoren är uppfyllda samtidigt
// någon gång i perioden. Det blir en riktig sannolikhet för kombinationen (inte två kartor ovanpå varandra).
//  * Ishalka:        FLYTANDE nederbörd (nederbörd − snöfall) ≥ A mm/h och yttemperatur < B °C (23/11: förut all nederbörd,
//                    då gav snöfall vid -10 grader "ishalka"). Fångar både underkylt regn och regn på frusen mark.
//  * Rimfrost/frost: yttemperatur < B °C och yttemperatur under daggpunkten 2 m (daggpunkt ur temperatur + fukt 2 m)
//  * Snödrev:         snöfall ≥ A mm/h och byvind ≥ B kt
// Fukt 2 m, snöfall och nederbörd finns för alla 30 medlemmar (mätprov S 21/11).
// Hämtning: "Hämta fält" hämtar varje ingående fält i tur och ordning med sidans vanliga hämtning (cache, GitHub,
// mellanservern) - P.vOverride / P.listaOverride styr vilket fält och vilka timmar. Nederbörd/snöfall per timme =
// skillnaden mellan två ackumulerade värden, så timmen före perioden hämtas också.

const KOMBO = {
  ishalka: { namn: "Ishalka", delar: ["nb", "sno", "t0"], A: { namn: "Flytande nb ≥", enhet: "mm/h", std: 0.1 }, B: { namn: "Yttemp <", enhet: "°C", std: 0 },
    text: (A, B) => "flytande nederbörd (nederbörd − snöfall) ≥ " + tal(A) + " mm/h och yttemperatur < " + tal(B) + " °C samtidigt",
    villkor: (h, A, B) => Math.max(0, h.nb - h.sno) >= A && h.t0 < B },
  // 22/11: A = marginal - ytan ska vara minst A grader under daggpunkten (0 = bara under)
  rimfrost: { namn: "Rimfrost/frost", delar: ["t0", "t2", "rh"], A: { namn: "Marginal under daggpunkt ≥", enhet: "°C", std: 0 }, B: { namn: "Yttemp <", enhet: "°C", std: 0 },
    text: (A, B) => "yttemperatur < " + tal(B) + " °C och minst " + tal(A) + " °C under daggpunkten (2 m)",
    villkor: (h, A, B) => h.t0 < B && h.t0 <= daggpunkt(h.t2, h.rh) - Math.max(0, A) && (A > 0 || h.t0 < daggpunkt(h.t2, h.rh)) },
  snofok: { namn: "Snödrev", delar: ["sno", "by"], A: { namn: "Snöfall ≥", enhet: "mm/h", std: 0.3 }, B: { namn: "Byvind ≥", enhet: "kt", std: 25 },
    text: (A, B) => "snöfall ≥ " + tal(A) + " mm/h och byvind ≥ " + tal(B) + " kt samtidigt",
    villkor: (h, A, B) => h.sno >= A && h.by >= B },
  // 8/12 (Jakob "Kör"): SMHI:s varningströsklar - tröskel och tidsfönster efter rutans län (smhitrosk.js). B = nivå 1-3.
  smhiSno: { namn: "SMHI: snöfall", smhi: "sno", delar: ["sno"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("sno", B) },
  smhiSnv: { namn: "SMHI: snöfall + vind", smhi: "snv", delar: ["sno", "u10", "v10"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("snv", B) },
  smhiBy: { namn: "SMHI: byvind", smhi: "by", delar: ["by"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("by", B) },
  // 10/12 (Jakob "Kör"): regn och skyfallsliknande regn - samma trösklar i hela landet
  smhiRegn: { namn: "SMHI: regn", smhi: "regn", delar: ["nb"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("regn", B) },
  smhiSkyf: { namn: "SMHI: skyfallsliknande regn", smhi: "skyf", delar: ["nb"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("skyf", B) },
  // 10/12 (Jakob "Kör"): fartygsnedisning av sjöstänk enligt Overland (1990). B = lägsta klass 1-4. sst läses EN gång
  // (MEPS håller havstemperaturen fast under prognosen). Fryspunkten Tf ur ytsalthalten: Copernicus Marines havsmodell
  // (NEDIS_SALT, 12/12) där den finns, annars ungefärlig salthalt per havsområde (NEDIS_OMR).
  // 10/12 kväll (Jakob): "mycket lätt" (PPR 0-10) som egen klass; ingen nedisning om vattnet är minst 6 °C eller vinden under 5 m/s
  nedis: { namn: "Fartygsnedisning (Overland)", delar: ["t2", "u10", "v10", "sst"], B: { namn: "Klass", enhet: "", std: 3 },
    klasser: [{ namn: "mycket lätt", farg: "#dcfce7", ppr: 0, cm: "ca 0–0,3" }, { namn: "lätt", farg: "#86efac", ppr: 10, cm: "ca 0,3–0,7" },
      { namn: "måttlig", farg: "#facc15", ppr: 22.4, cm: "0,7–2" }, { namn: "kraftig", farg: "#f97316", ppr: 53.3, cm: "2–4" }, { namn: "extrem", farg: "#b91c1c", ppr: 83, cm: "> 4" }],
    text: (A, B) => { const k = KOMBO.nedis.klasser[Math.min(5, Math.max(1, B | 0)) - 1]; return "nedisning av sjöstänk minst " + k.namn + " (PPR > " + tal(k.ppr) + ", " + k.cm + " cm/h)"; },
    forbered: async o => { await nedisSaltLadda(); return nedisTfRaster(o); }, get info() { return NEDIS_INFO; } }
};
// ---------- Fartygsnedisning (Overland 1990) ----------
// PPR = Va (Tf − Ta) / (1 + 0,3 (Tw − Tf)). Va vind 10 m (m/s), Ta temp 2 m, Tw havsytans temp, Tf havsvattnets fryspunkt (°C).
// Salthalt (psu) per havsområde - grov indelning med lådor, kontrolleras i tur och ordning. Tf = −0,054 × salthalt.
// Insjöar (Vänern, Vättern och allt inåt land som inte ligger i en havslåda) räknas som sötvatten (Tf = 0).
const NEDIS_OMR = [
  ["Vänern (sötvatten)", 0, 58.35, 59.45, 12.3, 14.3], ["Vättern (sötvatten)", 0, 57.7, 58.95, 14.0, 15.0],
  ["Bottenviken", 3.5, 63.5, 66.5, 19, 26], ["Bottenhavet och Ålands hav", 5.5, 60.2, 63.5, 16.8, 23.3],
  ["Finska viken", 5, 59.2, 60.8, 22.5, 30.5], ["Rigabukten", 6, 56.9, 58.9, 21.9, 24.6],
  ["Egentliga Östersjön", 7, 53.8, 60.2, 12.9, 23], ["Bälthavet och Öresund", 15, 53.8, 56.0, 9.6, 12.9],
  ["Kattegatt", 22, 56.0, 57.75, 10.2, 12.9], ["Skagerrak", 30, 57.5, 59.6, 7, 12],
  ["Nordsjön/Atlanten", 34.5, 40, 75, -40, 9.6], ["Norska kusten", 33, 59.6, 65.8, -40, 12.5],
  ["Norska havet/Barents hav", 34, 65.8, 80, -40, 15.5], ["Barents hav", 34, 69.6, 80, 15.5, 50]
];
// 12/12 (Jakob "Kör"): RIKTIG YTSALTHALT från Copernicus Marines havsmodell för Östersjön (dygnsmedel, översta nivån),
// lagd om till MEPS-rutnätet 5 km av verktyg/salthalt.py -> R2 salt/<ÅÅÅÅMMDD>.bin.gz (en byte per ruta, salthalt / steg,
// 255 = saknas, rad 0 = söder) + salt/index.json. Täcker 53-65,9N 9-30,2E (Skagerrak-Bottenviken). Där filen saknar värde
// (väster om 9E, norska kusten, insjöar) eller inte går att hämta gäller lådorna i NEDIS_OMR som förut.
const NEDIS_SALT_URL = "https://modelltittaren.metvyer.workers.dev/r2/salt/";
const NEDIS_SALT_OM = 3 * 3600e3;   // ms - så ofta sidan frågar efter ett nyare dygn (filen byts en gång per dygn)
const NEDIS_SALT = { a: null, dag: null, nx: 0, ny: 0, s: 2, steg: 0.2, saknas: 255, t: 0, lofte: null };
function nedisSaltLadda() {
  const S = NEDIS_SALT;
  if (S.lofte) return S.lofte;
  if (Date.now() - S.t < NEDIS_SALT_OM) return Promise.resolve(!!S.a);
  S.lofte = (async () => {
    try {
      const r = await fetch(NEDIS_SALT_URL + "index.json?x=" + Date.now(), { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error("index " + r.status);
      const I = await r.json(), dag = I.dagar && I.dagar[I.dagar.length - 1]; if (!dag) throw new Error("inget dygn");
      if (dag !== S.dag) {
        const f = await fetch(NEDIS_SALT_URL + dag + ".bin.gz", { signal: AbortSignal.timeout(30000) }); if (!f.ok) throw new Error("fil " + f.status);
        let buf = await f.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
        const a = new Uint8Array(buf); if (a.length !== I.nx * I.ny) throw new Error("fel storlek");
        S.a = a; S.dag = dag; S.nx = I.nx; S.ny = I.ny; S.s = I.s || 2; S.steg = I.steg || 0.2; S.saknas = I.saknas ?? 255; NEDIS_TF.clear();
      }
    } catch (e) { console.warn("Salthalten kunde inte hämtas - fasta värden per havsområde används:", e.message); }
    finally { S.t = Date.now(); S.lofte = null; }
    return !!S.a;
  })();
  return S.lofte;
}
// salthalten i MEPS-rutan (fx, fy) ur Copernicus-fältet, NaN om fältet saknas eller inte har värde där
function nedisSaltRuta(fx, fy) {
  const S = NEDIS_SALT; if (!S.a) return NaN;
  const x = Math.round(fx / S.s), y = Math.round(fy / S.s); if (x < 0 || y < 0 || x >= S.nx || y >= S.ny) return NaN;
  const v = S.a[y * S.nx + x]; return v === S.saknas ? NaN : v * S.steg;
}
// fx, fy (MEPS-rutan) är valfria: med dem tas salthalten ur Copernicus-fältet när det har värde där (cm: true)
function nedisOmrade(lat, lon, fx, fy) {
  let om = { namn: "insjö/inland (sötvatten)", salt: 0, tf: 0, cm: false, inland: true };
  for (const [n, s, la0, la1, lo0, lo1] of NEDIS_OMR) if (lat >= la0 && lat < la1 && lon >= lo0 && lon < lo1) { om = { namn: n, salt: s, tf: -0.054 * s, cm: false }; break; }
  const v = fx === undefined || om.salt === 0 && !om.inland ? NaN : nedisSaltRuta(fx, fy);   // Vänern/Vättern förblir sötvatten
  if (isFinite(v)) om = { namn: om.inland ? "kustvatten" : om.namn, salt: v, tf: -0.054 * v, cm: true };
  return om;
}
const NEDIS_TF = new Map();
function nedisTfRaster(o) {
  const k = [o.s, o.y0, o.x0, o.ny, o.nx, NEDIS_SALT.dag || "fast"].join(":"); if (NEDIS_TF.has(k)) return NEDIS_TF.get(k);
  const tf = new Float32Array(o.ny * o.nx);
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const fx = o.x0 + x * o.s, fy = o.y0 + y * o.s, ll = franRuta(fx, fy); tf[y * o.nx + x] = nedisOmrade(ll.lat, ll.lon, fx, fy).tf; }
  if (NEDIS_TF.size > 20) NEDIS_TF.clear(); NEDIS_TF.set(k, tf); return tf;
}
// PPR och klass (0 ingen, 1 lätt, 2 måttlig, 3 kraftig, 4 extrem). Havet kallare än fryspunkten räknas som fryspunkten.
function nedisPpr(va, ta, tw, tf) { return va * (tf - ta) / (1 + 0.3 * Math.max(0, tw - tf)); }
const NEDIS_MAX_HAV = 6, NEDIS_MIN_VIND = 5;   // °C och m/s - vattnet minst så varmt eller vinden svagare: ingen nedisning
// 0 = räknas, 1 = vattnet för varmt, 2 = för svag vind
const nedisSparr = (va, tw) => tw >= NEDIS_MAX_HAV ? 1 : va < NEDIS_MIN_VIND ? 2 : 0;
function nedisKlass(p) { const K = KOMBO.nedis.klasser; let k = 0; if (p > 0) k = 1; for (let i = 1; i < K.length; i++) if (p > K[i].ppr) k = i + 1; return k; }
// Favoriter MBR0-läge (medlem 0:s högsta klass/nivå): SMHI-varningarna och nedisningen
function komboM0Lage() { const K = komboAktiv(); return fav && P.smhiM0 && K && (K.smhi || K.klasser) ? K : null; }
function komboKlassLista(K) {   // [{namn, farg}] för MBR0-färgerna
  if (K.klasser) return K.klasser;
  const T = VT_TYP[K.smhi]; return VT_NIVA.map((n, i) => T.niv[1][i] ? { namn: n + " nivå", farg: VT_NIVAFARG[i] } : null);
}
const NEDIS_INFO = '<b>Fartygsnedisning av sjöstänk – Overland (1990)</b><br>' +
  '<span class="nedisFormel">PPR = V<sub>a</sub> · (T<sub>f</sub> − T<sub>a</sub>) / (1 + 0,3 · (T<sub>w</sub> − T<sub>f</sub>))</span><br>' +
  'V<sub>a</sub> = vind 10 m (m/s), T<sub>a</sub> = temperatur 2 m, T<sub>w</sub> = havsytans temperatur, T<sub>f</sub> = havsvattnets fryspunkt (°C). ' +
  'Täljaren: blåsigt och luften kallare än fryspunkten. Nämnaren: varmare hav dämpar.<br>' +
  '<table class="nedisTab"><tr><th>PPR</th><th>Klass</th><th>Isbildning</th></tr><tr><td>≤ 0</td><td>ingen</td><td>0</td></tr>' +
  '<tr><td>0–10</td><td>mycket lätt *</td><td>ca 0–0,3 cm/h</td></tr><tr><td>10–22,4</td><td>lätt *</td><td>ca 0,3–0,7 cm/h</td></tr><tr><td>22,4–53,3</td><td>måttlig</td><td>0,7–2 cm/h</td></tr>' +
  '<tr><td>53,3–83</td><td>kraftig</td><td>2–4 cm/h</td></tr><tr><td>&gt; 83</td><td>extrem</td><td>&gt; 4 cm/h</td></tr></table>' +
  '* Overland har en klass "lätt" för 0–22,4. Delningen vid 10 och cm/h-värdena under 0,7 är våra egna (cm/h ungefär i proportion till PPR).<br>' +
  '<b>Ingen nedisning</b> räknas när <b>vattnet är minst 6 °C</b> eller <b>vinden är under 5 m/s</b> (för lite stänk) – egna gränser, inte Overlands.<br>' +
  '<b>Fryspunkten</b> T<sub>f</sub> = −0,054 × salthalt. Östersjön är bräckt och fryser nära 0 °C – det ger betydligt högre PPR än i världshavet (−1,8 °C). ' +
  '<b>Salthalten</b> tas ur Copernicus Marines havsmodell för Östersjön (ytan, senaste dygnsmedel, ca 2 km, lagd på 5 km-rutnät; hämtas en gång per dygn) ' +
  'från Skagerrak till Bottenviken (öster om 9°E). Hovra över kartan för värdet och dygnet. ' +
  'Utanför det området, och om fältet inte går att hämta, används en grov, fast indelning per havsområde: Bottenviken 3,5 · Bottenhavet 5,5 · Finska viken 5 · Rigabukten 6 · Egentliga Östersjön 7 · ' +
  'Bälthavet/Öresund 15 · Kattegatt 22 · Skagerrak 30 · norska kusten 33 · Nordsjön/Atlanten 34,5 psu. Vänern, Vättern och övriga insjöar: sötvatten (T<sub>f</sub> = 0).<br>' +
  '<b>Antaganden och begränsningar</b><ul>' +
  '<li>Modellens vind 10 m – inte fartygets relativa vind (fart och kurs mot vinden ökar stänket).</li>' +
  '<li>Havsytans temperatur (SFX_SST) sätts när MEPS startar och ligger fast hela prognosen – läses en gång per körning.</li>' +
  '<li>Bara sjöstänk – inte underkylt regn, dimma eller snö. Havsis räknas inte (is dämpar vågorna).</li>' +
  '<li>Formeln är anpassad till observationer från mindre fartyg (fiskebåtar) – verklig isbildning beror på fartygets storlek, fribord, fart och kurs.</li>' +
  '<li>Varmt vatten dämpar kraftigt: vid 7 °C delas PPR med ca 3,2, vid 1 °C med ca 1,4. De flesta nedisningstillfällen har skett vid vatten ca 1 °C eller kallare. Nära fryspunkten (havet under 2–3 °C) kan stänket underkylas och isbildningen bli extrem.</li>' +
  '<li>Formeln ger nedisning så fort luften är kallare än fryspunkten – i Östersjön alltså redan strax under 0 °C. Därför spärrarna för varmt vatten och svag vind, och klassen mycket lätt.</li>' +
  '<li>Klassen räknas varje timme. Sannolikhet = andelen medlemmar som når vald klass någon gång i perioden. MBR0 = medlem 0:s värsta timme.</li>' +
  '<li>Salthalten är havsmodellens, inte uppmätt. Nära älvmynningar och i fronterna i Kattegatt och Bälten ändras den snabbt – där är fryspunkten osäkrast (0,1 °C per ca 2 psu).</li></ul>' +
  '<span class="dim">Källa: Overland, J. E. (1990): Prediction of vessel icing for near-freezing sea temperatures. Weather and Forecasting 5, 62–77. ' +
  'Används bl.a. i NOAA:s Freezing Spray Guidance och av norska prognosmeteorologer.<br>' +
  'Salthalt: E.U. Copernicus Marine Service Information, Baltic Sea Physics Analysis and Forecast, <a href="https://doi.org/10.48670/moi-00010" target="_blank" rel="noopener">doi:10.48670/moi-00010</a>.</span>';
const tal = v => String(v).replace(".", ",");
// Daggpunkt (°C) ur temperatur (°C) och relativ fukt (%) - Magnus-formeln (a = 17,62, b = 243,12 °C)
function daggpunkt(t, rh) { if (!isFinite(t) || !(rh > 0)) return NaN; const g = Math.log(Math.min(100, rh) / 100) + 17.62 * t / (243.12 + t); return 243.12 * g / (17.62 - g); }

const komboAktiv = () => { const s = $("pKombo"); return s && KOMBO[s.value] ? KOMBO[s.value] : null; };
const komboA = () => parseFloat(($("pKomboA").value || "").replace(",", "."));
const komboB = () => parseFloat(($("pKomboB").value || "").replace(",", "."));

// Timmarna perioden behöver för fältet p (summa-fält: även steget före varje timme)
// 25/11: perioden lases EN gang nar hamtningen startar (P.komboPer) - forut lastes den om for varje del, och flyttades
// tidslinjen under tiden (Favoriter satter "nu") hamtades delarna for olika timmar -> "... saknas for ..." som stod kvar
const komboPeriod = () => { let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a]; return [a, b, +$("pDt").value || 1]; };
const komboNyckel = K => [P.dtg, K.namn, ...komboPeriod(), $("pUppl").value, P.detalj ? "d" : ""].join(":");
const KONST_T = 0;
function komboTimmar(p) {
  { const K = komboAktiv(); if (K && K.smhi) return smhiTimmar(K, p); }
  const [a, b, dt] = P.komboPer || komboPeriod(), L = []; for (let t = a; t <= b; t++) if (t % dt === 0 || t === a) L.push(t);
  // 10/12: fältet ändras inte under prognosen (havsytans temperatur). 14/12 (Jakob "Kör 4"): alltid timme KONST_T (+0) i stället
  // för periodens första timme - då hämtas det EN gång per körning och inte på nytt för varje vald tid (kontrollerat mot
  // thredds 14/12: SFX_SST är exakt lika +0 … +60 i alla medlemmar).
  if (PPARAM[p].konst) return [KONST_T];
  if (PPARAM[p].agg !== "summa") return L;
  return [...new Set(L.flatMap(t => t - dt >= 0 ? [t - dt, t] : [t]))].sort((x, y) => x - y);
}

// Hämta alla ingående fält i tur och ordning
async function komboHamta(auto) {
  const K = komboAktiv(); if (!K || P.upptagen) return;
  // 22/11 kvall: "Snödrev – del 1 av 2 (snöfall)" star forst i varje status medan delarna hamtas (status() i index.html),
  // och stapeln under visar anropen for den del som hamtas
  // 23/11: misslyckas en del STOPPAR kombinationen och felet star kvar i rott med delens namn (forut nollstallde
  // nasta del felflaggan och felet skrevs over av "behover ... hamtas ..." som stod kvar for alltid). Blir
  // kombinationen tom fast alla delar ar hamtade sags vad som saknas (falt, timme, rutnat).
  const t0 = Date.now(); let fel = null;
  P.komboPer = komboPeriod(); P.komboSenast = komboNyckel(K); clearTimeout(P.komboTimer);
  try {
    for (let di = 0; di < K.delar.length; di++) { const p = K.delar[di];
      if (stoppad && P.komboStopp) break;
      P.vOverride = p; P.listaOverride = komboTimmar(p); P.komboStopp = true;
      P.komboDel = K.namn + " – del " + (di + 1) + " av " + K.delar.length + " (" + PPARAM[p].namn.split(",")[0].toLowerCase() + ")";
      status("Hämtar …");
      await probHamta(auto === true);
      if (P.fragar) { fel = P.komboDel + " avbröts: " + $("pStatus").textContent.replace(/^.*?\): /, ""); break; }
    }
  } finally { const delNamn = P.komboDel; P.vOverride = null; P.listaOverride = null; P.komboStopp = false; P.komboDel = null; P.komboPer = null;
    P.komboSakn = null; await probVisa();
    if (fel) { status(fel, "fel"); P.fragar = true; }
    else if (stoppad) { /* Stoppad-texten fran probHamta far sta kvar */ }
    else if (P.komboTom === false && !/fel/.test($("pStatus").className)) status("Klart: " + K.namn + " – alla delar hämtade (" + Math.round((Date.now() - t0) / 1000) + " s).");
    else if (P.komboTom) { const s = P.komboSakn;
      status(K.namn + " kunde inte räknas" + (s ? ": " + PPARAM[s.p].namn.split(",")[0].toLowerCase() + " saknas för " + tidText(s.t) + " i det valda området (rutnät " +
        (s.s * 2.5).toLocaleString("sv-SE") + " km)" : "") + ". Tryck " + (fav ? K.namn : "Hämta fält") + " igen – kvarstår det, byt till 3-timmarssteg eller kortare period.", "fel");
      P.fragar = true; } }
}

// Sannolikheten för ett sparat område e (det första fältets rutnät). null om något saknas.
async function komboOmrade(e, K, A, B) {
  // 22/11: rakna pa det valda omradet (inte hela det sparade, som ar avrundat storre) - de andra falten kan vara sparade
  // for just det omradet (t.ex. byvind ur den forhamtade Sverigeoversikten) och tacker da inte de extra kanterna
  const bv = berakna(), inom = bv && bv.s === e.s && innehaller(e, { ...bv, v: e.v, dtg: e.dtg });
  const g = inom ? { y0: bv.y0, y1: bv.y1, x0: bv.x0, x1: bv.x1 } : {};
  const o = { ...e, ...g, ny: ((g.y1 ?? e.y1) - (g.y0 ?? e.y0)) / e.s + 1, nx: ((g.x1 ?? e.x1) - (g.x0 ?? e.x0)) / e.s + 1 }, n = o.ny * o.nx, N = ENS_MEDL * n;
  if (K.smhi) return smhiOmrade(o, K, B);
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  const dt = +$("pDt").value || 1, L = []; for (let t = a; t <= b; t++) if (t % dt === 0 || t === a) L.push(t);
  const traff = new Uint16Array(N), harData = new Uint8Array(ENS_MEDL);
  // 10/12: klasskombination (nedisning) - högsta klass per medlem och ruta, medlem 0:s värsta timme sparas för hovringen
  const pre = K.forbered ? await K.forbered(o) : null, maxKl = K.klasser ? new Uint8Array(N) : null, konst = {};
  const m0 = K.klasser ? { ppr: new Float32Array(n).fill(-Infinity), raa: new Float32Array(n), sp: new Uint8Array(n), va: new Float32Array(n), ta: new Float32Array(n), tw: new Float32Array(n), t: new Int16Array(n) } : null;
  for (const t of L) {
    const h = {}, sakn = {};
    for (const p of K.delar) {
      const pa = PPARAM[p], ms = SAKN[pa.bitar], T = pa.tabell;
      if (pa.konst && konst[p]) { h[p] = konst[p]; continue; }   // 10/12: samma fält hela perioden
      const tl = pa.konst ? KONST_T : t;
      const d = await timData({ ...o, v: p }, tl); if (!d) { P.komboSakn = { p, t: tl, s: o.s }; return null; }
      const v = new Float32Array(N);
      if (pa.agg === "summa") {   // mangd per timme = (ack(t) - ack(t - dt)) / dt
        let f = t - dt >= 0 ? await timData({ ...o, v: p }, t - dt) : null; if (t - dt >= 0 && !f) { P.komboSakn = { p, t: t - dt, s: o.s }; return null; }
        f = svLikna(o, t, t - dt, f, P.dtg);   // 10/12: samma punkter över gränsen 5/10 km
        for (let i = 0; i < N; i++) v[i] = d[i] === ms || (f && f[i] === ms) ? NaN : Math.max(0, d[i] - (f ? f[i] : 0)) * pa.steg / (f ? dt : 1);
      } else for (let i = 0; i < N; i++) v[i] = d[i] === ms ? NaN : T ? T[d[i]] : d[i] * pa.steg - (pa.off || 0);   // 10/12: off (vind)
      h[p] = v; if (pa.konst) konst[p] = v;
    }
    const rad = {};
    for (let i = 0; i < N; i++) {
      let ok = true; for (const p of K.delar) { const w = h[p][i]; if (!isFinite(w)) { ok = false; break; } rad[p] = w; }
      if (!ok) continue;
      harData[Math.floor(i / n)] = 1;
      if (K.klasser) {
        const q = i % n, va = Math.hypot(rad.u10, rad.v10), r = nedisPpr(va, rad.t2, rad.sst, pre[q]), sp = nedisSparr(va, rad.sst), kl = sp ? 0 : nedisKlass(r);
        if (kl > maxKl[i]) maxKl[i] = kl; if (kl >= B) traff[i]++;
        const eff = sp ? Math.min(r, 0) : r;   // värsta timmen väljs på den PPR som räknas (spärrade timmar högst 0)
        if (i < n && eff > m0.ppr[i]) { m0.ppr[i] = eff; m0.raa[i] = r; m0.sp[i] = sp; m0.va[i] = va; m0.ta[i] = rad.t2; m0.tw[i] = rad.sst; m0.t[i] = t; }
      } else if (K.villkor(rad, A, B)) traff[i]++;
    }
  }
  const ute = new Set(); for (let m = 0; m < ENS_MEDL; m++) if (!iUrval(m) || !harData[m]) ute.add(m);
  const nAnv = Math.max(1, ENS_MEDL - ute.size), prob = new Float32Array(n), agg = new Float32Array(N);
  for (let i = 0; i < N; i++) agg[i] = ute.has(Math.floor(i / n)) ? NaN : traff[i];
  for (let p = 0; p < n; p++) { let c = 0; for (let m = 0; m < ENS_MEDL; m++) if (!ute.has(m) && traff[m * n + p] > 0) c++; prob[p] = c / nAnv; }
  const ut = { o, agg, prob, utan: [...ute].filter(m => iUrval(m)), nAnv, timmar: L.length };
  if (K.klasser) {   // sannolikhet för varje klass (hovringen) och medlem 0:s högsta klass (MBR0 i Favoriter)
    ut.pk = K.klasser.map((_, l) => { const pr = new Float32Array(n);
      for (let p = 0; p < n; p++) { let c = 0; for (let m = 0; m < ENS_MEDL; m++) if (!ute.has(m) && maxKl[m * n + p] > l) c++; pr[p] = c / nAnv; } return pr; });
    ut.m0niv = harData[0] ? maxKl.slice(0, n) : null; ut.m0 = m0; ut.tf = pre;
  }
  return ut;
}

// 25/11 (Jakob: "byter man tid eller tidssteg hander ingenting, felet star kvar"): nar perioden, tidssteget eller
// upplosningen andras och kombinationen saknar data hamtas den automatiskt i Favoriter (en gang per period, sa
// det inte blir en slinga om datat verkligen saknas hos met.no). I Sannolikhet: tydlig uppmaning i stallet for gammalt fel.
function komboNyPeriod(K) {
  if (P.upptagen || P.autoVantar || P.komboVantar || P.komboPer) return;
  const k = komboNyckel(K); if (P.komboSenast === k) return;
  P.komboSenast = k; P.fragar = false; clearTimeout(P.komboTimer);
  if (!fav) { status("Perioden eller tidssteget har ändrats – tryck Hämta fält för att räkna " + K.namn + "."); return; }
  if (P.detalj && typeof favDetaljPeriod === "function") { favDetaljPeriod(); return; }   // 1/12: Detalj - oversikt + detaljruta
  status(K.namn + ": ny period – hämtar strax …");
  P.komboTimer = setTimeout(() => { if (komboAktiv() !== K || P.upptagen || komboNyckel(K) !== k) return; P.komboSenast = ""; komboHamta(false); }, 1200);
}
// Ritar kombinationen (anropas från probVisa när en kombination är vald)
async function komboVisa(g, rensa) {
  const K = komboAktiv(), A = komboA(), B = komboB();
  if ((K.A && !isFinite(A)) || !isFinite(B)) { rensa(); return; }
  const kand = P.index.filter(e => e.dtg === P.dtg && e.v === K.delar[0]).sort((x, y) => y.s - x.s);
  const vis = []; let pmax = 0, komboRitade = 0;   // 22/11: komboRitade = antal fargade rutor (skylt om 0)
  for (const e of kand) { const r = await komboOmrade(e, K, A, B); if (r) vis.push(r); }
  P.komboTom = !vis.length;   // 22/11: Favoriternas vinterknapp hamtar nar detta ar sant (P.varden kunde ligga kvar fran forra faltet)
  if (!vis.length) komboNyPeriod(K);   // 25/11: ny period/tidssteg som inte ar hamtad
  if (!vis.length && (P.upptagen || P.autoVantar)) return;
  rensa();
  const rgb = PKLASS.map(([gr, c]) => [gr, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  for (const r of vis) {
    const { o, prob } = r;
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny;
    const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    const fin = isoFinare(vis, r);   // 1/12: grova rutor ritas inte under ett finare omrade (Detalj)
    const m0L = komboM0Lage(), m0 = m0L ? r.m0niv : null, KL = m0L ? komboKlassLista(K) : null;   // 10/12: Favoriter MBR0 - medlem 0:s högsta nivå/klass
    if (m0L && !m0) continue;
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
      if (m0) { const l = m0[y * o.nx + x]; if (!l || (fin.length && tacktAvFinare(o, x, y, fin))) continue; komboRitade++; const c = KL[l - 1].farg, i = ((o.ny - 1 - y) * o.nx + x) * 4;
        px[i] = parseInt(c.slice(1, 3), 16); px[i + 1] = parseInt(c.slice(3, 5), 16); px[i + 2] = parseInt(c.slice(5, 7), 16); px[i + 3] = 255; continue; }
      const p = prob[y * o.nx + x]; if (p > pmax) pmax = p; if (fin.length && tacktAvFinare(o, x, y, fin)) continue;
      const pr = p * 100; if (pr < rgb[0][0]) continue; komboRitade++;
      let f = rgb[0]; for (const k of rgb) if (pr >= k[0]) f = k;
      const i = ((o.ny - 1 - y) * o.nx + x) * 4; px[i] = f[1]; px[i + 1] = f[2]; px[i + 2] = f[3]; px[i + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    g.appendChild(el("image", { href: typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s,
      preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges" }));
  }
  const m0lage = !!komboM0Lage();
  P.siffKalla = m0lage ? [] : vis.map(r => ({ o: r.o, fin: isoFinare(vis, r), d: r.prob, proc: true, lagre: false, enh: "%" }));
  setTimeout(ritaSiffror, 0);
  if (visaIso && !m0lage) for (const r of vis) for (const nv of isoProbNivaer()) {
    const d = isoSegment(r.prob, r.o, nv.v, undefined, isoFinare(vis, r)); if (!d) continue;
    g.appendChild(el("path", { d, fill: "none", stroke: c_isoKant(), "stroke-width": nv.bredd + 2.6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.85 }));
    g.appendChild(el("path", { d, fill: "none", stroke: c_iso(), "stroke-width": nv.bredd + 0.4, "stroke-dasharray": nv.streck, "vector-effect": "non-scaling-stroke", "stroke-linecap": nv.streck ? "butt" : "round" }));
    isoEtiketter(g, d, nv.namn ? nv.namn.replace(" %", "") : String(nv.v));
  }
  P.varden = vis.length ? { vis: vis.slice().reverse(), pa: PPARAM[K.delar[0]], visa: "sannolikhet", kombo: K } : null;
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  if (!vis.length) {
    // 23/11: aldrig "hamtas ..." har (det lat som om nagot pagick) - i Favoriter skriver favVinter/komboHamta statusen
    if (!P.upptagen && !P.fragar && !P.vOverride && !P.komboVantar) status("Kombinationen " + K.namn + " behöver " + K.delar.map(p => PPARAM[p].namn.split(",")[0].toLowerCase()).join(", ") +
      " för perioden – tryck " + (fav ? K.namn : "Hämta fält") + ".", "");
    $("pSam").textContent = ""; return;
  }
  if (m0lage && K.klasser) {   // 10/12: Favoriter MBR0 för nedisningen
    const harM0 = vis.some(r => r.m0niv);
    if (!komboRitade && typeof kartTomSkylt === "function") kartTomSkylt(harM0 ? "MBR0 (medlem 0) ger ingen nedisning av sjöstänk " + tidText(a) + " – " + tidText(b) + " (Overland)." : "Medlem 0 saknas i den här körningen – välj Ensemble.");
    $("pSam").textContent = "MBR0 (medlem 0): högsta nedisningsklass enligt Overland någon gång " + tidText(a) + " – " + tidText(b) + ". Hovra för värdena och ensemblens sannolikhet. ⓘ under kartan förklarar formeln.";
    return; }
  if (m0lage) {   // 10/12: Favoriter MBR0 för SMHI-varning
    const T = VT_TYP[K.smhi], harM0 = vis.some(r => r.m0niv);
    if (!komboRitade && typeof kartTomSkylt === "function") kartTomSkylt(harM0 ? "MBR0 (medlem 0) når ingen SMHI-nivå för " + T.kort + " " + tidText(a) + " – " + tidText(b) + "." : "Medlem 0 saknas i den här körningen – välj Ensemble.");
    const fT = smhiFonsterText(K, a, b, [0, 1, 2]);
    $("pSam").textContent = "MBR0 (medlem 0): högsta SMHI-nivå för " + T.kort + (fT ? "" : " någon gång " + tidText(a) + " – " + tidText(b)) + (T.riks ? " (" + vtNivaText(K.smhi, 1) + ")" : " (tröskel efter rutans län)") + (fT ? ". " + fT : "") + ". Hovra för ensemblens sannolikhet.";
    return; }
  if (!komboRitade && typeof kartTomSkylt === "function") kartTomSkylt("Fältet är inläst – ingen ruta når " + PKLASS[0][0] + " % för " + K.namn.toLowerCase() + " (" + K.text(A, B) + "). Högsta sannolikhet " + Math.round(pmax * 100) + " %. Prova andra trösklar A/B.");
  const fT = K.smhi ? smhiFonsterText(K, a, b, [Math.min(2, Math.max(0, Math.round(B) - 1))]) : null;
  $("pSam").textContent = K.namn + ": " + K.text(A, B) + (fT ? ". " + fT : " någon gång " + tidText(a) + " – " + tidText(b)) + ". Högsta sannolikhet: " + Math.round(pmax * 100) + " %." + (K.smhi ? " Räknat per medlem med glidande fönster. Hovra för alla tre nivåerna. Länsgränserna: Områden ▾ → SMHI varningströsklar." : K.klasser ? " Räknat per medlem och timme. Hovra för alla klasser och MBR0:s värden. ⓘ Om beräkningen förklarar formeln." : " Räknat per medlem och timme.");
}

// 11/12 (Jakob "Kör"): vilka summeringsfönster en SMHI-nederbördsvarning räknar över - perioden a..b är de timmar
// fönstren får SLUTA på, så den täckta tiden är a - H .. b. null för byvind (ingen summa).
function smhiFonsterText(K, a, b, nivaer) {
  const T = typeof VT_TYP !== "undefined" ? VT_TYP[K.smhi] : null; if (!T || T.niv == null) return null;
  const n1 = T.niv[1]; if (!n1 || !n1.some(x => Array.isArray(x))) return null;
  const rad = [];
  for (const l of nivaer) { const x = n1[l]; if (!Array.isArray(x)) continue; const H = x[1], st = Math.max(0, a - H);
    rad.push(VT_NIVA[l][0].toUpperCase() + VT_NIVA[l].slice(1) + ": " + H + " h-fönster" +
      (a === b ? " " + tidText(st) + " – " + tidText(b) : " som slutar " + tidText(a) + " – " + tidText(b) + ", täcker " + tidText(st) + " – " + tidText(b)) +
      (a - H < 0 ? " (från körningens start)" : "")); }
  return rad.length ? rad.join(" · ") : null;
}

function komboTips(e) {
  const V = P.varden, K = V.kombo, p = kartPunkt(e), fy = KY - 1 - p.y;
  for (const r of V.vis) {
    const o = r.o, y = Math.round((fy - o.y0) / o.s), x = Math.round((p.x - o.x0) / o.s);
    if (y < 0 || y >= o.ny || x < 0 || x >= o.nx) continue;
    const i = y * o.nx + x, n = o.ny * o.nx; let c = 0, tim = 0;
    if (r.smhi) { smhiTips(e, r, i); return; }
    if (K.klasser) { nedisTips(e, r, i); return; }
    for (let m = 0; m < ENS_MEDL; m++) { const w = r.agg[m * n + i]; if (isFinite(w) && w > 0) { c++; tim += w; } }
    const ll = franRuta(o.x0 + x * o.s, o.y0 + y * o.s);
    visaKTips(K.namn + ": " + Math.round(r.prob[i] * 100) + " % (" + c + " av " + r.nAnv + " medlemmar)\n" + K.text(komboA(), komboB()) +
      (c ? "\nI snitt " + (tim / c).toFixed(1).replace(".", ",") + " av " + r.timmar + " timmar för de medlemmar som når det" : "") +
      "\n" + ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E (rutnät " + (o.s * 2.5).toLocaleString("sv-SE") + " km)", e.clientX + 14, e.clientY + 14);
    return;
  }
  $("kTips").hidden = true;
}

// 10/12: hovring för nedisningen - område, fryspunkt, sannolikhet per klass och medlem 0:s värsta timme
function nedisTips(e, r, i) {
  const K = KOMBO.nedis, o = r.o, x = i % o.nx, y = (i / o.nx) | 0, ll = franRuta(o.x0 + x * o.s, o.y0 + y * o.s), om = nedisOmrade(ll.lat, ll.lon, o.x0 + x * o.s, o.y0 + y * o.s), d = v => v.toFixed(1).replace(".", ",").replace("-", "−");
  // 12/12: salthalten ur Copernicus Marine (med dygn) eller, där den saknas, det fasta värdet för havsområdet
  const sd = NEDIS_SALT.dag, st = om.cm ? "Salthalt " + d(om.salt) + " (Copernicus Marine" + (sd ? " " + +sd.slice(6, 8) + "/" + +sd.slice(4, 6) : "") + ")" : "Salthalt ≈ " + tal(om.salt) + " (fast värde för området)";
  let t = K.namn + " – " + om.namn + "\n" + st + " → fryspunkt " + d(om.tf) + " °C\n";
  if (r.m0niv && !isFinite(r.m0.ppr[i])) { visaKTips(t + "Land – ingen havstemperatur här.\n" + ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E", e.clientX + 14, e.clientY + 14); return; }
  K.klasser.forEach((k, l) => { t += "\n" + k.namn + ": " + Math.round(r.pk[l][i] * 100) + " %"; });
  t += " (av " + r.nAnv + " medlemmar, någon gång i perioden)\n";
  if (r.m0 && isFinite(r.m0.ppr[i])) { const p = r.m0.raa[i], sp = r.m0.sp[i], kl = sp ? 0 : nedisKlass(p);
    const vf = sp === 1 ? ", vattnet ≥ " + NEDIS_MAX_HAV + " °C" : sp === 2 ? ", vind < " + NEDIS_MIN_VIND + " m/s" : "";
    t += "\nMBR0 värsta timme " + tidText(r.m0.t[i]) + ": PPR " + Math.round(p) + " (" + (kl ? K.klasser[kl - 1].namn : "ingen" + vf) + ")\nvind " + d(r.m0.va[i]) + " m/s · luft " + d(r.m0.ta[i]) + " °C · hav " + d(r.m0.tw[i]) + " °C\n"; }
  t += ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E (rutnät " + (o.s * 2.5).toLocaleString("sv-SE") + " km)";
  visaKTips(t, e.clientX + 14, e.clientY + 14);
}

// Valet och tröskelrutorna
function komboSynka() {
  const K = komboAktiv(), fA = $("pKomboAFalt"), fB = $("pKomboBFalt");
  document.body.classList.toggle("kombo", !!K);
  fA.hidden = !K || !K.A; fB.hidden = !K || !!komboM0Lage();   // 10/12: MBR0-läget har inget klass-/nivåval
  { const sv = $("pSmhiNiva"), sm = !!(K && (K.smhi || K.klasser)); $("pKomboB").hidden = sm;
    if (sv) { sv.hidden = !sm;
      if (sm) { const typ = K.klasser ? "klass" : "smhi", nam = K.klasser ? K.klasser.map(k => k.namn) : (typeof VT_NIVA !== "undefined" ? VT_NIVA : []);   // 10/12: klasser för nedisningen
        if (sv.dataset.typ !== typ) { sv.textContent = ""; nam.forEach((n, i) => sv.add(new Option(n[0].toUpperCase() + n.slice(1) + (K.klasser ? " eller värre" : ""), String(i + 1)))); sv.dataset.typ = typ;
          sv.title = K.klasser ? "Lägsta nedisningsklass (Overland) som sannolikheten gäller" : "Vilken av SMHI:s nivåer sannolikheten gäller. Tröskeln och tidsfönstret tas från länet (eller delområdet) där rutan ligger."; }
        sv.value = String(Math.min(nam.length, Math.max(1, Math.round(komboB()) || 1))); } } }
  { const inf = $("pKomboInfo"); if (inf) { inf.hidden = !(K && K.info); if (K && K.info && inf.dataset.k !== K.namn) { inf.querySelector(".komboInfoText").innerHTML = K.info; inf.dataset.k = K.namn; } } }
  if (K) { if (K.A) $("pKomboAEt").textContent = K.A.namn + " (" + K.A.enhet + ")"; $("pKomboBEt").textContent = K.B.namn + (K.B.enhet ? " (" + K.B.enhet + ")" : "");
    if ($("pVisa").value !== "sannolikhet") { $("pVisa").value = "sannolikhet"; } }
  $("pVisa").disabled = !!K; $("pParam").disabled = !!K;
  // 23/11: tala om VARFOR Visa (medlem, max, min, medel) ar last - forut syntes bara en gra ruta
  const lv = document.querySelector('label[for="pVisa"]');
  if (lv) { lv.textContent = K ? "Visa (låst – kombination vald)" : "Visa"; lv.title = K ? "Kombinationen " + K.namn + " är vald under Kombinera. Välj ”– ingen –” där för att kunna välja enskild medlem, max, min eller medel." : ""; }
  const pv = $("pVisa"); if (pv.dataset.titel === undefined) pv.dataset.titel = pv.title || ""; pv.title = K ? lv.title : pv.dataset.titel;
}
function komboVal(nyckel, A, B) {   // anvands av vinterknapparna i Favoriter och av Dela
  $("pKombo").value = nyckel || ""; const K = komboAktiv();
  if (!K || !(K.smhi || K.klasser)) P.smhiM0 = false;   // 10/12: MBR0-läget gäller bara SMHI-varningen i Favoriter
  if (K) { $("pKomboA").value = A !== undefined ? A : K.A ? K.A.std : ""; $("pKomboB").value = B !== undefined ? B : K.B.std; }
  if (!fav) lagra("mt:pKombo", $("pKombo").value);   // 23/11: Favoriternas vinterknappar ska inte folja med till Sannolikhet
  komboSynka();
}
(function komboInit() {
  const s = $("pKombo"); s.add(new Option("– ingen –", ""));
  for (const k in KOMBO) s.add(new Option(KOMBO[k].namn, k));
  // 23/11: en gang - nollstall en kombination som Favoriterna lamnat kvar (den lasta Visa i Sannolikhet)
  if (!lasa("mt:komboRensad")) { lagra("mt:pKombo", ""); lagra("mt:komboRensad", "1"); }
  const sp = lasa("mt:pKombo") || ""; s.value = KOMBO[sp] ? sp : "";
  const K = komboAktiv(); if (K) { $("pKomboA").value = lasa("mt:pKomboA:" + s.value) || (K.A ? K.A.std : ""); $("pKomboB").value = lasa("mt:pKomboB:" + s.value) || K.B.std; }
  komboSynka();
  s.addEventListener("change", () => { const K = komboAktiv(); lagra("mt:pKombo", s.value);
    if (K) { $("pKomboA").value = lasa("mt:pKomboA:" + s.value) || (K.A ? K.A.std : ""); $("pKomboB").value = lasa("mt:pKomboB:" + s.value) || K.B.std; }
    komboSynka(); P.fragar = false; ritaOmrade(); if (typeof ritaKartTid === "function") ritaKartTid(); probVisa().then(() => { if (komboAktiv() && !P.varden) autoHamta(); }); });
  for (const id of ["pKomboA", "pKomboB"]) $(id).addEventListener("input", () => { lagra("mt:" + id + ":" + s.value, $(id).value); probVisa(); if (typeof ritaKartTid === "function") ritaKartTid(); });
})();
