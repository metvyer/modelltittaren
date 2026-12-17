// Modelltittaren - SATELLIT, egen RGB ur rådata (4/12, prov). Tre IR-kanaler från MTG FCI (verktyg/satellit.py -> R2 sat/)
// i MEPS-rutnätet (5 km). Varje färg (röd, grön, blå) = en kanal eller en skillnad mellan två kanaler, med intervall och
// gamma på spakar. Blandas i webbläsaren - ändrar man en spak ritas bilden om direkt utan ny hämtning.
// Källa: "Innehåller modifierad EUMETSAT Meteosat-data <år>" (timbilder = Core-data, CC BY 4.0).
const SR_MS = "https://modelltittaren.metvyer.workers.dev/r2/sat/";
const SR = { idx: null, tid: null, data: new Map(), pa: false, opac: 0.85, f: null };
// kanalernas namn (FCI) - motsvarande SEVIRI-namn i receptboken: IR3.9 = ir38, IR8.7 = ir87, IR9.7 = ir97, IR10.8 = ir105,
// IR12.0 = ir123, WV6.2 = wv63, WV7.3 = wv73, VIS0.6 = vis06, VIS0.8 = vis08, NIR1.6 = nir16
const SR_KN = { vis04: "VIS 0,44", vis05: "VIS 0,51", vis06: "VIS 0,64", vis08: "VIS 0,86", vis09: "VIS 0,91", nir13: "NIR 1,38", nir16: "NIR 1,61", nir22: "NIR 2,25",
  ir38: "IR 3,8", r38: "IR 3,8 refl", wv63: "WV 6,3", wv73: "WV 7,3", ir87: "IR 8,7", ir97: "IR 9,7", ir105: "IR 10,5", ir123: "IR 12,3", ir133: "IR 13,3" };
// recept ur EUMETSAT:s receptbok (RGB_recipes.pdf): [uttryck, min, max, gamma] per färg; min > max = inverterad skala.
// Natt = bara IR. Dag = synliga kanaler (reflektans i %, korrigerad för solhöjden).
const SR_RECEPT = {
  natt: { fardig: "fog", ungef: true, namn: "Nattmikrofysik – mellersta breddgrader", f: [["ir123-ir105", -7.1, 2.4, 1], ["ir105-ir38", -2.9, 6, 1], ["ir105", 242.2, 293.1, 1]],
    txt: "Natt: <b>dimma och låga moln</b> ljust gröngula/vattenblå, tunna höga moln mörkblå, tjocka höga moln röda/bruna, klar mark rosa–grå. Receptboken: vid kalla vintersituationer på höga breddgrader är 24-timmars mikrofysik ofta bättre." },
  nattT: { namn: "Nattmikrofysik – tropikerna", f: [["ir123-ir105", -7.1, 2.4, 1], ["ir105-ir38", -2.9, 1.1, 1], ["ir105", 273, 300, 1]], txt: "Tropikversionen (varmare låga moln)." },
  mik24: { fardig: "mik24a", ungef: true, namn: "24-timmars mikrofysik", f: [["ir123-ir105", -7.1, 2.4, 1], ["ir105-ir87", 0.2, 5.2, 1.2], ["ir105", 247.8, 303.1, 1]], txt: "MTG-intervallen (EUMETSAT/RGB-gemenskapen, 8/12). Dygnet runt (bara IR). Låga moln och dimma ljust gröngrå, höga tjocka moln röda, tunn cirrus mörkblå/svart. Bra vid kyla på höga breddgrader." },
  airm: { fardig: "msg_airm", namn: "Airmass – mellersta breddgrader", f: [["wv63-wv73", -23.8, 1.4, 1], ["ir97-ir105", -39.7, 4.1, 1], ["wv63", 244.5, 209.4, 1]], txt: "Luftmassor och jetströmmar: varm, fuktig tropisk luft grön, kall polar luft lila/blå, torr nedsjunkande stratosfärisk luft (PV-anomalier) röd/orange." },
  airmT: { namn: "Airmass – tropikerna", f: [["wv63-ir105", -25, 5, 1], ["ir97-ir105", -30, 25, 1], ["wv63", 243, 190, 1]], txt: "Tropikversionen." },
  dust: { fardig: "dust", namn: "Dust (stoft)", f: [["ir123-ir105", -3.5, 1, 1], ["ir105-ir87", 1, 12, 3.3], ["ir105", 260, 295, 1]], txt: "Stoft magenta/rosa, tjocka höga moln röda/bruna, låga moln ljust lila." },
  ash: { fardig: "msg_ash", namn: "Ash (vulkanaska, SO₂)", f: [["ir123-ir105", -7.1, 2.4, 1], ["ir105-ir87", -3.2, 4.4, 1], ["ir105", 242.8, 303.1, 1]], txt: "Aska röd/rosa, SO₂ grönt." },
  storm: { fardig: "msg_conv", namn: "Severe Storms – mellersta breddgrader (dag)", f: [["wv63-wv73", -33.9, 6.4, 1], ["ir38-ir105", -5, 70, 0.5], ["nir16-vis06", -70, 20, 1]], txt: "Dag: intensiv konvektion med små iskristaller i toppen ljust gul." },
  stormT: { namn: "Severe Storms – tropikerna (dag)", f: [["wv63-wv73", -35, 5, 1], ["ir38-ir105", -5, 75, 0.33], ["nir16-vis06", -75, 25, 1]], txt: "Tropikversionen." },
  dagmik: { fardig: "msg_dmik", namn: "Day Microphysics (dag)", f: [["vis08", 0, 100, 1], ["r38", 0, 60, 2.5], ["ir105", 203, 323, 1]], txt: "Dag: molnens mikrofysik. Vattenmoln med små droppar (dimma, stratus) ljust rosa/vita, stora droppar rosa, ismoln röda; snö röd/orange, mark grön/blå. IR 3,8 refl = solljusets del av 3,8 µm (den termiska delen bortdragen)." },
  sno: { fardig: "snow", namn: "Snow (dag)", f: [["vis08", 0, 100, 1.7], ["nir16", 0, 70, 1.7], ["r38", 0, 30, 1.7]], txt: "Dag: snö och is röda/orange (snö reflekterar dåligt i 1,6 och 3,8 µm), vattenmoln vita/ljusblå, ismoln orange/röda, mark grön/brun. Bäst när solen står högt." },
  natur: { fardig: "msg_nat", namn: "Natural Colours (dag)", f: [["nir16", 0, 100, 1], ["vis08", 0, 100, 1], ["vis06", 0, 100, 1]], txt: "Dag: vattenmoln vita, ismoln och snö cyan, vegetation grön, öken/mark brun." },
  moln: { namn: "Clouds (dag)", f: [["vis06", 0, 100, 1], ["vis08", 0, 100, 1], ["ir105", 323, 203, 1]], txt: "Dag: höga moln vita/blåvita, låga moln gula." },
  fas: { fardig: "cloudphase", namn: "Cloud Phase (dag)", f: [["nir16", 5, 60, 1], ["nir22", 0, 60, 1], ["vis06", 0, 100, 1.1]], txt: "Dag: molntoppens fas – iskristaller blå/lila, vattenmoln vita/gula." },
  typ: { fardig: "cloudtype", namn: "Cloud Type (dag)", f: [["nir13", 0.4, 70, 4], ["vis06", 2.5, 100, 1], ["nir16", 0, 85, 0.85]], txt: "Dag: tunn cirrus röd/rosa (1,38 µm ser bara höga moln)." },
  brand: { fardig: "fire", namn: "Fire Temperature", f: [["ir38", 273, 333, 0.4], ["nir22", 0, 100, 1], ["nir16", 0, 75, 1]], txt: "Bränder röda–gula–vita efter hur heta de är." },
  // 17/12 (Jakob "Kör"): nya recept ur gemenskapens receptsamling (RGB Composite Recipes, internationella RGB-arbetsgruppen).
  // Beskrivningarna är egna. Day Snowmelt kräver NIR 1,24 som FCI saknar -> inte med.
  ot: { namn: "Overshooting Tops (konvektionstoppar)", f: [["wv63-ir105", -23.8, 6.4, 1], ["ir97-ir105", -29.9, 23.6, 1], ["wv63", 244.5, 191.4, 1]], txt: "Kraftiga bymoln vars toppar sticker upp genom tropopausen syns som ljusa/gula fläckar mot omgivande rött/orange (kalla toppar, torr stratosfärsluft ovanför). Bra för att hitta de mest intensiva cellerna, dag och natt." },
  so2: { namn: "SO₂ och aska (vulkanutsläpp)", f: [["wv63-wv73", -4, 2, 1], ["ir105-ir87", -4, 5, 1], ["ir105", 243, 303, 1]], txt: "SO₂-moln grönt/gulgrönt, aska rödaktig. FCI saknar exakt IR 10,3/8,4 - närmaste kanaler (10,5/8,7) används." },
  dagbrand: { namn: "Day Fire (dag, bränder och brandrök)", f: [["r38", 0, 50, 1], ["vis08", 0, 100, 2], ["vis06", 0, 100, 2]], txt: "Dag: aktiva bränder klart röda, vegetation grön, brandrök och moln vit-/blågrå. Säger inget om hur het branden är (se Fire Temperature)." },
  drev: { ungef: true, namn: "Snödrev (dag, Blowing Snow – under utveckling)", f: [["vis06", 0, 50, 0.7], ["nir16", 2, 20, 1], ["ir38-ir105", 0, 30, 0.7]], txt: "Dag: snö på marken röd, <b>uppvirvlad snö (snödrev/markdrev)</b> rosa, orange eller gul beroende på hur tjock plymen är, snöfri mark grön, moln blåaktiga. Prövat i Nordamerika (ABI/VIIRS) - för FCI används ABI-gränserna, alltså ungefärligt. Jämför med vindstyrkan." },
  fukt: { ungef: true, namn: "Fukt i låga skikt (dag, Day Moisture – preliminär)", f: [["vis09/vis08", 0.6, 1, 0.8], ["vis09/vis08", 0.6, 1, 0.8], ["wv73", 230, 270, 0.3]], txt: "Dag: fukt i de lägsta skikten (vattenångabandet 0,91 µm mot 0,86 µm) - mörkare = fuktigare luft nära marken. Preliminärt recept, inte validerat." },
  dimdyn: { namn: "Dimdynamik natt (24h Fog Dynamics – under utveckling)", forra: true, f: [["ir105-ir38", -2, 9, 1], ["ir105_f-ir38_f", -2, 9, 1], ["ir105-ir38", -2, 9, 1]], txt: "Natt: jämför dimkanalen (IR 10,5 − IR 3,8) nu och i <b>förra bilden</b>. <b>Magenta</b> = dimma/låga moln som bildats sedan förra bilden, <b>grönt</b> = som löst upp sig, <b>vitt/grått</b> = kvar. Tidsteget är avståndet till föregående scen i listan (oftast 1 h)." },
  dimdynD: { namn: "Dimdynamik dag (24h Fog Dynamics – under utveckling)", forra: true, f: [["vis06", 0, 80, 1], ["vis06_f", 0, 80, 1], ["vis06", 0, 80, 1]], txt: "Dag: samma idé med synligt ljus (VIS 0,64): <b>magenta</b> = nya moln/dimma sedan förra bilden, <b>grönt</b> = försvunna, vitt = kvar. Solhöjden ändras mellan bilderna - nära gryning/skymning kan allt se ut att ljusna eller mörkna." },
  sann: { fardig: "truecolour", ungef: true, namn: "Sanna färger (dag, utan Rayleighkorrektion)", f: [["vis06", 0, 110, 1.8], ["vis05", 0, 110, 1.8], ["vis04", 0, 110, 1.8]], txt: "Ungefärliga sanna färger. Receptboken använder Rayleighkorrektion och en styckvis linjär sträckning – här ersatt med gamma, så bilden blir lite disig och blåaktig." },
  ir: { namn: "IR 10,5 – gråskala (kallt = vitt)", f: [["ir105", 300, 200, 1], ["ir105", 300, 200, 1], ["ir105", 300, 200, 1]], txt: "Ljustemperaturen i 10,5 µm: kalla molntoppar vita, varm mark mörk." },
  dim: { namn: "IR 10,5 − IR 3,8 – dimkanalen (natt)", f: [["ir105-ir38", -2, 8, 1], ["ir105-ir38", -2, 8, 1], ["ir105-ir38", -2, 8, 1]], txt: "Natt: vattenmoln (dimma, stratus) ljusa. Fungerar inte i dagsljus." }
};
// uttryck i listorna: alla kanaler + skillnaderna som recepten använder
// 17/12: kanal med ändelsen _f = samma kanal i FÖRRA scenen i listan (dimdynamiken). Finns bara i recept/formler, inte i listorna.
const srBas = k => k.replace(/_f$/, ""), srKnNamn = k => SR_KN[k] || (SR_KN[srBas(k)] ? SR_KN[srBas(k)] + " (förra bilden)" : k);
function srForra() { const t = SR.idx && SR.idx.tider || [], i = t.indexOf(SR.tid); return i > 0 ? t[i - 1] : null; }
const srTidFor = k => k.endsWith("_f") ? srForra() : SR.tid;
const SR_UTTR = (() => { const o = {}; for (const [k, v] of Object.entries(SR_KN)) o[k] = v;
  for (const R of Object.values(SR_RECEPT)) for (const [u] of R.f) if (/^[a-z0-9_]+-[a-z0-9_]+$/.test(u)) { const [a, b] = u.split("-"); o[u] = srKnNamn(a) + " − " + srKnNamn(b); } return o; })();
const srPa = () => document.body.classList.contains("sat");
// ---------------- formler ----------------
// Liten egen räknare: tal, kanalnamn, + − * / ^, jämförelser, parenteser och några funktioner. Ingen eval - en formel
// kan bara räkna. "a-b" i recepten är också formler.
const SR_FN = { sqrt: [1, Math.sqrt], log: [1, Math.log10], ln: [1, Math.log], exp: [1, Math.exp], abs: [1, Math.abs], min: [2, Math.min], max: [2, Math.max],
  pow: [2, Math.pow], if: [3, (a, b, c) => (a ? b : c)], clamp: [3, (v, a, b) => Math.min(b, Math.max(a, v))] };
function srTolka(txt) {
  const tok = []; const re = /\s*(?:(\d+(?:[.,]\d+)?(?:e[+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|[-+*/^(),<>−×]))/y; let m, p = 0;
  txt = String(txt).trim(); while (p < txt.length) { re.lastIndex = p; m = re.exec(txt); if (!m || m[0].length === 0) throw new Error("okänt tecken vid “" + txt.slice(p, p + 6) + "”");
    p = re.lastIndex; if (m[1]) tok.push({ t: "n", v: parseFloat(m[1].replace(",", ".")) }); else if (m[2]) tok.push({ t: "id", v: m[2].toLowerCase() }); else tok.push({ t: "op", v: m[3] === "−" ? "-" : m[3] === "×" ? "*" : m[3] }); }
  let k = 0; const titt = () => tok[k], ta = v => { if (!tok[k] || tok[k].v !== v) throw new Error("väntade “" + v + "”"); k++; };
  const kan = new Set();
  function prim() { const t = tok[k++]; if (!t) throw new Error("formeln tar slut");
    if (t.t === "n") return { n: t.v };
    if (t.t === "op" && t.v === "(") { const e = jmf(); ta(")"); return e; }
    if (t.t === "op" && t.v === "-") return { op: "neg", a: pot() };
    if (t.t === "op" && t.v === "+") return pot();
    if (t.t === "id") { if (SR_FN[t.v]) { ta("("); const arg = [jmf()]; while (titt() && titt().v === ",") { k++; arg.push(jmf()); } ta(")");
        if (arg.length !== SR_FN[t.v][0]) throw new Error(t.v + " vill ha " + SR_FN[t.v][0] + " värden"); return { fn: t.v, arg }; }
      if (!SR_KN[srBas(t.v)]) throw new Error("okänd kanal “" + t.v + "”"); kan.add(t.v); return { k: t.v }; }
    throw new Error("oväntat “" + t.v + "”"); }
  function pot() { const a = prim(); if (titt() && titt().v === "^") { k++; return { op: "^", a, b: pot() }; } return a; }
  function mul() { let a = pot(); while (titt() && (titt().v === "*" || titt().v === "/")) { const o = tok[k++].v; a = { op: o, a, b: pot() }; } return a; }
  function add() { let a = mul(); while (titt() && (titt().v === "+" || titt().v === "-")) { const o = tok[k++].v; a = { op: o, a, b: mul() }; } return a; }
  function jmf() { let a = add(); while (titt() && ["<", ">", "<=", ">=", "=="].includes(titt().v)) { const o = tok[k++].v; a = { op: o, a, b: add() }; } return a; }
  const ast = jmf(); if (k < tok.length) throw new Error("oväntat “" + tok[k].v + "”");
  return { ast, kan: [...kan] };
}
// räknar formeln för hela bilden -> Float32Array (NaN = saknas)
function srRakna(F, n) {
  const K = {}; for (const k of F.kan) K[k] = srKanal(k);
  const ut = new Float32Array(n);
  const ev = (e, i) => { if (e.n !== undefined) return e.n; if (e.k) return K[e.k][i];
    if (e.fn) { const f = SR_FN[e.fn][1]; return f(...e.arg.map(a => ev(a, i))); }
    if (e.op === "neg") return -ev(e.a, i);
    const a = ev(e.a, i), b = ev(e.b, i);
    switch (e.op) { case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return a / b; case "^": return Math.pow(a, b);
      case "<": return a < b ? 1 : 0; case ">": return a > b ? 1 : 0; case "<=": return a <= b ? 1 : 0; case ">=": return a >= b ? 1 : 0; case "==": return a === b ? 1 : 0; } return NaN; };
  for (let i = 0; i < n; i++) ut[i] = ev(F.ast, i);
  return ut;
}
// kanalen avkodad till K eller % (Float32, NaN = saknas), sparas per scen
function srKanal(k) {
  const n = srTidFor(k) + ":" + srBas(k); if (SR.f32.has(n)) return SR.f32.get(n);
  const a = SR.data.get(n), sol = SR.idx.sol && SR.idx.sol.includes(srBas(k)), off = sol ? -50 : 150, f = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) f[i] = a[i] ? a[i] / 100 + off : NaN;
  SR.f32.set(n, f); return f;
}
SR.f32 = new Map(); SR.varden = [null, null, null]; SR.formel = ["", "", ""];

async function srLasIndex() {
  try { const r = await fetch(SR_MS + "index.json?x=" + Date.now()); SR.idx = r.ok ? await r.json() : null; } catch (e) { SR.idx = null; }
  const v = $("srTid"); v.textContent = "";
  const t = (SR.idx && SR.idx.tider) || [];
  for (const x of t.slice().reverse()) { const o = document.createElement("option"); o.value = x; o.textContent = x.slice(0, 4) + "-" + x.slice(4, 6) + "-" + x.slice(6, 8) + " " + x.slice(9, 11) + ":" + x.slice(11, 13) + "Z"; v.appendChild(o); }
  if (!t.length) { $("srStatus").textContent = "Ingen satellitscen hämtad än." + (SR.idx && SR.idx.logg ? " Senaste körning: " + SR.idx.logg.slice(-3).join(" · ") : ""); return; }
  SR.tid = t[t.length - 1]; v.value = SR.tid;
}
// formlerna i rutorna -> tolkade (eller fel)
function srFormler() { return [0, 1, 2].map(c => { try { const F = srTolka($("srF" + c).value); $("srF" + c).classList.remove("felruta"); $("srFel" + c).textContent = ""; return F; }
  catch (e) { $("srF" + c).classList.add("felruta"); $("srFel" + c).textContent = e.message; return null; } }); }
async function srLasScen() {
  if (!SR.idx || !SR.tid) return;
  const st = $("srStatus"), FF = srFormler(); if (FF.some(f => !f)) return;
  const beh = new Set(); FF.forEach(F => F.kan.forEach(k => beh.add(k)));
  if ([...beh].some(k => k.endsWith("_f")) && !srForra()) { st.textContent = "Receptet jämför med förra bilden - det finns ingen äldre scen än den valda."; return false; }
  const saknas = [...beh].filter(k => !SR.data.has(srTidFor(k) + ":" + srBas(k))); if (!saknas.length) return true;
  st.textContent = "Hämtar " + saknas.map(srKnNamn).join(", ") + " …"; SR.laddar = true;
  try {
    for (const k of saknas) { const b = srBas(k), tid = srTidFor(k); if (SR.data.has(tid + ":" + b)) continue;
      if (!SR.idx.kanaler.includes(b)) throw new Error(SR_KN[b] + " finns inte i scenen");
      const r = await fetch(SR_MS + tid + "/" + b + ".bin.gz"); if (!r.ok) throw new Error(b + " " + r.status);
      SR.data.set(tid + ":" + b, new Uint16Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())); }
    const fo = [...beh].some(k => k.endsWith("_f")) && srForra(), tt = x => Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6, 8), +x.slice(9, 11), +x.slice(11, 13));
    st.textContent = "Scen " + $("srTid").selectedOptions[0].textContent + (fo ? " jämförd med " + fo.slice(9, 11) + ":" + fo.slice(11, 13) + "Z (" + Math.round((tt(SR.tid) - tt(fo)) / 36e5 * 10) / 10 + " h före)" : "") + " · " + SR.idx.kalla + " " + SR.tid.slice(0, 4) + ".";   // 17/12: dimdynamikens tidssteg
  } catch (e) { st.textContent = "Kunde inte hämta: " + e.message; SR.laddar = false; return false; }
  SR.laddar = false; return true;
}
// formel ändrad / ny scen -> räkna om värdena för den färgen
async function srOmrakna(c) {
  if (!SR.pa || !SR.idx || !SR.tid) return;
  if (!(await srLasScen())) return;
  const FF = srFormler(), n = SR.idx.nx * SR.idx.ny;
  for (let k = 0; k < 3; k++) { if (c !== undefined && c !== k) continue; const F = FF[k]; if (!F) { SR.varden[k] = null; continue; }
    const nyck = SR.tid + "|" + (srForra() || "") + "|" + $("srF" + k).value; if (SR.formel[k] === nyck && SR.varden[k]) continue;
    SR.varden[k] = srRakna(F, n); SR.formel[k] = nyck; srStatistik(k); }
  srRita();
}
function srPercentil(a, p) { const v = []; for (let i = 0; i < a.length; i += 3) if (isFinite(a[i])) v.push(a[i]); if (!v.length) return NaN; v.sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.floor(p * v.length))]; }
function srStatistik(c) { const a = SR.varden[c], e = $("srStat" + c); if (!a) { e.textContent = ""; return; }
  let lo = Infinity, hi = -Infinity, s = 0, n = 0; for (let i = 0; i < a.length; i++) { const v = a[i]; if (!isFinite(v)) continue; lo = Math.min(lo, v); hi = Math.max(hi, v); s += v; n++; }
  const f = v => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(".", ",");
  e.textContent = n ? "i bilden: min " + f(lo) + " · medel " + f(s / n) + " · max " + f(hi) + " · 2–98 %: " + f(srPercentil(a, 0.02)) + " – " + f(srPercentil(a, 0.98)) + srEnhet(c) : "inga värden"; }
function srEnhet(c) { if (!SR_UTTR[$("srF" + c).value.trim()]) return "";   // egen formel: enheten okänd
  try { const k = srTolka($("srF" + c).value).kan; if (!k.length) return ""; const sol = k.map(x => /^(vis|nir|r38)/.test(x)); return sol.every(x => x) ? " %" : sol.every(x => !x) ? " K" : ""; } catch (e) { return ""; } }
function srTanj(c) { const a = SR.varden[c]; if (!a) return; const lo = srPercentil(a, 0.02), hi = srPercentil(a, 0.98); if (!isFinite(lo) || !isFinite(hi) || lo === hi) return;
  const inv = +$("srMin" + c).value > +$("srMax" + c).value, r = v => Math.round(v * 100) / 100;
  $("srMin" + c).value = r(inv ? hi : lo); $("srMax" + c).value = r(inv ? lo : hi); srRita(); }
function srRita() {
  const g = $("kSatRGB"); if (!g) return; g.textContent = "";
  if (!SR.pa || !srPa() || !SR.idx || !SR.tid) return;
  if (SR.varden.some(v => !v)) return;
  const nx = SR.idx.nx, ny = SR.idx.ny, s = SR.idx.s, P = [0, 1, 2].map(c => [+$("srMin" + c).value, +$("srMax" + c).value, Math.max(0.05, +$("srG" + c).value)]);
  const cv = document.createElement("canvas"); cv.width = nx; cv.height = ny; const cx = cv.getContext("2d"), img = cx.createImageData(nx, ny), px = img.data, al = Math.round(255 * SR.opac);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = y * nx + x, q = ((ny - 1 - y) * nx + x) * 4; let ok = true;
    for (let c = 0; c < 3; c++) { const [a, b, ga] = P[c], v = SR.varden[c][i]; if (!isFinite(v)) { ok = false; break; }
      const t = Math.max(0, Math.min(1, (v - a) / (b - a))); px[q + c] = Math.round(255 * Math.pow(t, 1 / ga)); }
    px[q + 3] = ok ? al : 0; }
  cx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL(), x: -s / 2, y: KY - 1 - s * (ny - 1) - s / 2, width: nx * s, height: ny * s, preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges" }));
}
// ---------------- recept ----------------
const srMina = () => { try { return JSON.parse(lasa("mt:srMina") || "{}"); } catch (e) { return {}; } };
function srFyllRecept(val) {
  const rv = $("srRecept"); rv.textContent = "";
  const g1 = document.createElement("optgroup"); g1.label = "EUMETSAT:s recept";
  for (const [k, R] of Object.entries(SR_RECEPT)) { const o = document.createElement("option"); o.value = k; o.textContent = R.namn + (R.fardig ? (R.ungef ? "  ◇ liknar färdig bild" : "  ◆ finns färdig") : ""); g1.appendChild(o); } rv.appendChild(g1);
  const M = srMina(); if (Object.keys(M).length) { const g2 = document.createElement("optgroup"); g2.label = "Mina recept";
    for (const k of Object.keys(M).sort()) { const o = document.createElement("option"); o.value = "mitt:" + k; o.textContent = k; g2.appendChild(o); } rv.appendChild(g2); }
  if (val) rv.value = val; $("srTaBort").hidden = !String(rv.value).startsWith("mitt:");
}
function srSattFarg(c, u, a, b, ga) { $("srF" + c).value = u; $("srU" + c).value = SR_UTTR[u] ? u : "egen"; $("srMin" + c).value = a; $("srMax" + c).value = b; $("srG" + c).value = ga; }
function srRecept(id) {
  const R = id.startsWith("mitt:") ? srMina()[id.slice(5)] : SR_RECEPT[id]; if (!R) return;
  R.f.forEach(([u, a, b, ga], c) => srSattFarg(c, u, a, b, ga));
  // 8/12 (Jakob "Kör"): visa vilken färdig bild (fliken Satellit, listan Bild) receptet motsvarar - knapp byter dit
  const FB = R.fardig && typeof OBS_SAT !== "undefined" && OBS_SAT[R.fardig];
  $("srReceptTxt").innerHTML = (R.txt || "") + ' <span class="dim">Recept: <a href="https://rgb-satellite-community.github.io/RGB-Composite-Recipes/latest/" target="_blank" rel="noopener">RGB Composite Recipes</a> (internationella RGB-arbetsgruppen), MTG FCI-gränser.</span>' + (FB ? "<br><i>" + (R.ungef ? "Liknar" : "Samma recept som") + " den färdiga bilden <b>" + FB.namn + "</b>" + (R.ungef ? " (inte exakt samma bearbetning)" : "") + ".</i> <button type='button' class='lank' data-fardig='" + R.fardig + "'>Visa den färdiga bilden</button>" : ""); $("srTaBort").hidden = !id.startsWith("mitt:"); srEtiketter(); if (SR.vaxa) SR.vaxa.forEach(f => f()); srOmrakna();
}
function srEtiketter() { for (let c = 0; c < 3; c++) { const e = srEnhet(c); $("srE1" + c).textContent = e; $("srE2" + c).textContent = e; } }
// 14/12 (Jakob "Kör"): bildlistan (#obsKalla) ska säga vad man ser. Med Egen RGB på får listan en egen rad
// "Egen RGB (rådata)" som är vald; väljer man en annan bild i listan stängs Egen RGB av sig själv och bilden visas.
// Listan fylls om av obs.js (obsFyllVal) - därför läggs raden tillbaka av en MutationObserver i srInit.
const SR_EGEN = "__egenrgb";
function srLista() {
  const sel = $("obsKalla"); if (!sel) return; const o = sel.querySelector('option[value="' + SR_EGEN + '"]'), vill = SR.pa && srPa();
  if (vill) { if (!o) sel.insertBefore(new Option("Egen RGB (rådata) – prov", SR_EGEN), sel.firstChild); if (sel.value !== SR_EGEN) sel.value = SR_EGEN; }
  else if (o) { const var_ = sel.value === SR_EGEN; o.remove(); if (var_ && srPa() && typeof OBS !== "undefined" && OBS.sat) sel.value = OBS.sat; }
}
async function srSlaPa(pa) {
  SR.pa = pa; $("srPa").setAttribute("aria-pressed", String(pa)); $("srPanel").hidden = !pa; document.body.classList.toggle("srpa", pa);   // döljer EUMETView-bilden under
  srLista();
  if (!pa) { const g = $("kSatRGB"); if (g) g.textContent = ""; return; }
  if (!SR.idx) await srLasIndex();
  SR.formel = ["", "", ""]; await srOmrakna();
}
(function srInit() {
  if (!$("srPa")) return;
  const fs = ["Röd", "Grön", "Blå"], fc = ["#dc2626", "#16a34a", "#2563eb"];
  const tal = (id, steg, titel) => "<span class='srtal'><button class='sek liten' data-tal='" + id + "' data-steg='-" + steg + "' title='Minska (Shift = ×10)' aria-label='Minska'>▼</button><input type='number' id='" + id + "' step='" + steg + "' title='" + titel + " – skriv, pilar ↑↓ eller mushjulet'><button class='sek liten' data-tal='" + id + "' data-steg='" + steg + "' title='Öka (Shift = ×10)' aria-label='Öka'>▲</button></span>";
  let h = "";
  for (let c = 0; c < 3; c++) h += "<div class='srfarg'><div class='srrad'><label style='color:" + fc[c] + ";min-width:3em'><b>" + fs[c] + "</b></label><select id='srU" + c + "'>" + Object.entries(SR_UTTR).map(([k, v]) => "<option value='" + k + "'>" + v + "</option>").join("") + "<option value='egen'>Egen formel …</option></select>" +
    "</div><textarea id='srF" + c + "' class='srformel' rows='1' spellcheck='false' placeholder='t.ex. ir105 - ir38' title='Formel: kanalnamn (vis04 … ir133, r38), tal, + − * / ^, ( ), &lt; &gt;, sqrt, log, ln, exp, abs, min, max, pow, if(villkor, då, annars), clamp(v, lo, hi)'></textarea>" +
    "<div class='srrad srex'><span class='dim'>Exempel:</span><button class='lank' data-ex='" + c + "' data-f='ir105 - ir38'>enkel: ir105 - ir38</button><span class='dim'>(dimma/låga moln, natt)</span>" +
    "<button class='lank' data-ex='" + c + "' data-f='(vis08 - vis06) / max(vis08 + vis06, 1)'>avancerad: (vis08 - vis06) / max(vis08 + vis06, 1)</button><span class='dim'>(vegetationsindex, dag)</span><span class='srfel' id='srFel" + c + "'></span></div>" +
    "<div class='srrad'><span class='dim'>från</span>" + tal("srMin" + c, 0.5, "Från (blir 0)") + "<span class='dim' id='srE1" + c + "'></span><span class='dim'>till</span>" + tal("srMax" + c, 0.5, "Till (blir 255)") + "<span class='dim' id='srE2" + c + "'></span>" +
    "<span class='dim'>gamma</span>" + tal("srG" + c, 0.1, "Gamma (över 1 = ljusare mörka toner)") + "<button class='sek liten' data-tanj='" + c + "' title='Från/till efter bildens 2- och 98-percentil'>Tänj ut</button></div>" +
    "<div class='dim srstat' id='srStat" + c + "'></div></div>";
  $("srFarger").innerHTML = h;
  srFyllRecept("natt");
  $("srRecept").addEventListener("change", e => srRecept(e.target.value));
  $("srReceptTxt").addEventListener("click", e => { const b = e.target.closest("[data-fardig]"); if (!b) return;
    srSlaPa(false); const sel = $("obsKalla"); if (sel) { sel.value = b.dataset.fardig; sel.dispatchEvent(new Event("change")); } });
  for (let c = 0; c < 3; c++) {
    $("srU" + c).addEventListener("change", e => { if (e.target.value === "egen") { $("srF" + c).focus(); return; } $("srF" + c).value = e.target.value; srEtiketter(); srOmrakna(c); });
    const ta = $("srF" + c), vaxa = () => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + 2 + "px"; };
    ta.addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); });
    ta.addEventListener("input", vaxa); ta.addEventListener("focus", vaxa); SR.vaxa = SR.vaxa || []; SR.vaxa[c] = vaxa;
    let t = 0; $("srF" + c).addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { const v = $("srF" + c).value.trim(); $("srU" + c).value = SR_UTTR[v] ? v : "egen"; srEtiketter(); srOmrakna(c); }, 500); });
    for (const id of ["srMin", "srMax", "srG"]) { const i = $(id + c); i.addEventListener("input", () => srRita());
      i.addEventListener("wheel", e => { e.preventDefault(); const st = +i.step * (e.shiftKey ? 10 : 1); i.value = Math.round((+i.value + (e.deltaY < 0 ? st : -st)) * 100) / 100; srRita(); }, { passive: false }); }
  }
  $("srFarger").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.tal) { const i = $(b.dataset.tal); i.value = Math.round((+i.value + +b.dataset.steg * (e.shiftKey ? 10 : 1)) * 100) / 100; srRita(); }
    if (b.dataset.tanj !== undefined) srTanj(+b.dataset.tanj);
    if (b.dataset.ex !== undefined) { const c = +b.dataset.ex; $("srF" + c).value = b.dataset.f; $("srU" + c).value = SR_UTTR[b.dataset.f] ? b.dataset.f : "egen"; if (SR.vaxa) SR.vaxa[c](); srEtiketter(); srOmrakna(c).then(() => srTanj(c)); } });
  $("srTanjAlla").addEventListener("click", () => { for (let c = 0; c < 3; c++) srTanj(c); });
  $("srSpara").addEventListener("click", () => { const namn = ($("srNamn").value || "").trim(); if (!namn) { $("srNamn").focus(); return; }
    const M = srMina(); M[namn] = { namn, f: [0, 1, 2].map(c => [$("srF" + c).value.trim(), +$("srMin" + c).value, +$("srMax" + c).value, +$("srG" + c).value]), txt: "Mitt recept." };
    lagra("mt:srMina", JSON.stringify(M)); srFyllRecept("mitt:" + namn); $("srReceptTxt").textContent = "Sparat som “" + namn + "” (i den här webbläsaren)."; });
  $("srTaBort").addEventListener("click", () => { const v = $("srRecept").value; if (!v.startsWith("mitt:")) return; const M = srMina(); delete M[v.slice(5)]; lagra("mt:srMina", JSON.stringify(M)); srFyllRecept("natt"); srRecept("natt"); });
  $("srOpac").addEventListener("input", e => { SR.opac = +e.target.value / 100; srRita(); });
  $("srTid").addEventListener("change", e => { SR.tid = e.target.value; srOmrakna(); });
  $("srPa").addEventListener("click", () => srSlaPa(!SR.pa));
  { const sel = $("obsKalla"); if (sel) {
    // fångstfasen på dokumentet = före obs.js egen lyssnare: annan bild vald -> Egen RGB av, sedan byter obs.js bild som vanligt
    document.addEventListener("change", e => { if (e.target !== sel || !SR.pa) return; if (sel.value === SR_EGEN) { e.stopImmediatePropagation(); return; } srSlaPa(false); }, true);
    new MutationObserver(() => { if (SR.pa && srPa() && !sel.querySelector('option[value="' + SR_EGEN + '"]')) srLista(); }).observe(sel, { childList: true }); } }
  $("srUppd").addEventListener("click", async () => { await srLasIndex(); srOmrakna(); });
  srRecept("natt");
  // rensa när man lämnar Satellit-fliken, rita om när man kommer tillbaka
  new MutationObserver(() => { srLista(); if (!srPa()) { const g = $("kSatRGB"); if (g) g.textContent = ""; } else if (SR.pa) srRita(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();
