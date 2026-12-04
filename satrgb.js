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
  natt: { namn: "Nattmikrofysik – mellersta breddgrader", f: [["ir123-ir105", -4, 2, 1], ["ir105-ir38", 0, 10, 1], ["ir105", 243, 293, 1]],
    txt: "Natt: <b>dimma och låga moln</b> ljust gröngula/vattenblå, tunna höga moln mörkblå, tjocka höga moln röda/bruna, klar mark rosa–grå. Receptboken: vid kalla vintersituationer på höga breddgrader är 24-timmars mikrofysik ofta bättre." },
  nattT: { namn: "Nattmikrofysik – tropikerna", f: [["ir123-ir105", -4, 2, 1], ["ir105-ir38", 0, 5, 1], ["ir105", 273, 300, 1]], txt: "Tropikversionen (varmare låga moln)." },
  mik24: { namn: "24-timmars mikrofysik", f: [["ir123-ir105", -4, 2, 1], ["ir105-ir87", 0, 6, 1.2], ["ir105", 248, 303, 1]], txt: "Dygnet runt (bara IR). Låga moln och dimma ljust gröngrå, höga tjocka moln röda, tunn cirrus mörkblå/svart. Bra vid kyla på höga breddgrader." },
  airm: { namn: "Airmass – mellersta breddgrader", f: [["wv63-wv73", -25, 0, 1], ["ir97-ir105", -40, 5, 1], ["wv63", 243, 208, 1]], txt: "Luftmassor och jetströmmar: varm, fuktig tropisk luft grön, kall polar luft lila/blå, torr nedsjunkande stratosfärisk luft (PV-anomalier) röd/orange." },
  airmT: { namn: "Airmass – tropikerna", f: [["wv63-ir105", -25, 5, 1], ["ir97-ir105", -30, 25, 1], ["wv63", 243, 190, 1]], txt: "Tropikversionen." },
  dust: { namn: "Dust (stoft)", f: [["ir123-ir105", -4, 2, 1], ["ir105-ir87", 0, 15, 2.5], ["ir105", 261, 289, 1]], txt: "Stoft magenta/rosa, tjocka höga moln röda/bruna, låga moln ljust lila." },
  ash: { namn: "Ash (vulkanaska, SO₂)", f: [["ir123-ir105", -4, 2, 1], ["ir105-ir87", -4, 5, 1], ["ir105", 243, 303, 1]], txt: "Aska röd/rosa, SO₂ grönt." },
  storm: { namn: "Severe Storms – mellersta breddgrader (dag)", f: [["wv63-wv73", -35, 5, 1], ["ir38-ir105", -5, 60, 0.5], ["nir16-vis06", -75, 25, 1]], txt: "Dag: intensiv konvektion med små iskristaller i toppen ljust gul." },
  stormT: { namn: "Severe Storms – tropikerna (dag)", f: [["wv63-wv73", -35, 5, 1], ["ir38-ir105", -5, 75, 0.33], ["nir16-vis06", -75, 25, 1]], txt: "Tropikversionen." },
  dagmik: { namn: "Day Microphysics (dag)", f: [["vis08", 0, 100, 1], ["r38", 0, 60, 2.5], ["ir105", 203, 323, 1]], txt: "Dag: molnens mikrofysik. Vattenmoln med små droppar (dimma, stratus) ljust rosa/vita, stora droppar rosa, ismoln röda; snö röd/orange, mark grön/blå. IR 3,8 refl = solljusets del av 3,8 µm (den termiska delen bortdragen)." },
  sno: { namn: "Snow (dag)", f: [["vis08", 0, 100, 1.7], ["nir16", 0, 70, 1.7], ["r38", 0, 30, 1.7]], txt: "Dag: snö och is röda/orange (snö reflekterar dåligt i 1,6 och 3,8 µm), vattenmoln vita/ljusblå, ismoln orange/röda, mark grön/brun. Bäst när solen står högt." },
  natur: { namn: "Natural Colours (dag)", f: [["nir16", 0, 100, 1], ["vis08", 0, 100, 1], ["vis06", 0, 100, 1]], txt: "Dag: vattenmoln vita, ismoln och snö cyan, vegetation grön, öken/mark brun." },
  moln: { namn: "Clouds (dag)", f: [["vis06", 0, 100, 1], ["vis08", 0, 100, 1], ["ir105", 323, 203, 1]], txt: "Dag: höga moln vita/blåvita, låga moln gula." },
  fas: { namn: "Cloud Phase (dag)", f: [["nir16", 0, 50, 1], ["nir22", 0, 50, 1], ["vis06", 0, 100, 1]], txt: "Dag: molntoppens fas – iskristaller blå/lila, vattenmoln vita/gula." },
  typ: { namn: "Cloud Type (dag)", f: [["nir13", 0, 10, 1.5], ["vis06", 0, 80, 0.75], ["nir16", 0, 80, 1]], txt: "Dag: tunn cirrus röd/rosa (1,38 µm ser bara höga moln)." },
  brand: { namn: "Fire Temperature", f: [["ir38", 273, 333, 0.4], ["nir22", 0, 100, 1], ["nir16", 0, 75, 1]], txt: "Bränder röda–gula–vita efter hur heta de är." },
  sann: { namn: "Sanna färger (dag, utan Rayleighkorrektion)", f: [["vis06", 0, 110, 1.8], ["vis05", 0, 110, 1.8], ["vis04", 0, 110, 1.8]], txt: "Ungefärliga sanna färger. Receptboken använder Rayleighkorrektion och en styckvis linjär sträckning – här ersatt med gamma, så bilden blir lite disig och blåaktig." },
  ir: { namn: "IR 10,5 – gråskala (kallt = vitt)", f: [["ir105", 300, 200, 1], ["ir105", 300, 200, 1], ["ir105", 300, 200, 1]], txt: "Ljustemperaturen i 10,5 µm: kalla molntoppar vita, varm mark mörk." },
  dim: { namn: "IR 10,5 − IR 3,8 – dimkanalen (natt)", f: [["ir105-ir38", -2, 8, 1], ["ir105-ir38", -2, 8, 1], ["ir105-ir38", -2, 8, 1]], txt: "Natt: vattenmoln (dimma, stratus) ljusa. Fungerar inte i dagsljus." }
};
// uttryck i listorna: alla kanaler + skillnaderna som recepten använder
const SR_UTTR = (() => { const o = {}; for (const [k, v] of Object.entries(SR_KN)) o[k] = v;
  for (const R of Object.values(SR_RECEPT)) for (const [u] of R.f) if (u.includes("-")) { const [a, b] = u.split("-"); o[u] = SR_KN[a] + " − " + SR_KN[b]; } return o; })();
const srPa = () => document.body.classList.contains("sat");
const srT = (k, i) => { const a = SR.data.get(SR.tid + ":" + k); if (!a) return NaN; const v = a[i]; return v ? v / 100 + (SR.idx.sol && SR.idx.sol.includes(k) ? -50 : 150) : NaN; };
function srVarde(u, i) { const m = u.split("-"); return m.length === 2 ? srT(m[0], i) - srT(m[1], i) : srT(u, i); }

async function srLasIndex() {
  try { const r = await fetch(SR_MS + "index.json?x=" + Date.now()); SR.idx = r.ok ? await r.json() : null; } catch (e) { SR.idx = null; }
  const v = $("srTid"); v.textContent = "";
  const t = (SR.idx && SR.idx.tider) || [];
  for (const x of t.slice().reverse()) { const o = document.createElement("option"); o.value = x; o.textContent = x.slice(0, 4) + "-" + x.slice(4, 6) + "-" + x.slice(6, 8) + " " + x.slice(9, 11) + ":" + x.slice(11, 13) + "Z"; v.appendChild(o); }
  if (!t.length) { $("srStatus").textContent = "Ingen satellitscen hämtad än." + (SR.idx && SR.idx.logg ? " Senaste körning: " + SR.idx.logg.slice(-3).join(" · ") : ""); return; }
  SR.tid = t[t.length - 1]; v.value = SR.tid;
}
async function srLasScen() {
  if (!SR.idx || !SR.tid) return;
  const st = $("srStatus"); st.textContent = "Hämtar kanalerna …"; SR.laddar = true;
  try {
    const beh = new Set(); for (let c = 0; c < 3; c++) for (const k of $("srU" + c).value.split("-")) beh.add(k);
    for (const k of beh) { if (!SR.idx.kanaler.includes(k)) throw new Error(SR_KN[k] + " finns inte i scenen"); const n = SR.tid + ":" + k; if (SR.data.has(n)) continue;
      const r = await fetch(SR_MS + "" + SR.tid + "/" + k + ".bin.gz"); if (!r.ok) throw new Error(k + " " + r.status);
      const b = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); SR.data.set(n, new Uint16Array(b)); }
    st.textContent = "Scen " + $("srTid").selectedOptions[0].textContent + " · " + SR.idx.kalla + " " + SR.tid.slice(0, 4) + ".";
  } catch (e) { st.textContent = "Kunde inte hämta: " + e.message; SR.laddar = false; SR.fel = SR.tid + srFarger().map(f => f[0]).join(); return; }
  SR.laddar = false; srRita();
}
function srFarger() { return [0, 1, 2].map(c => [$("srU" + c).value, +$("srMin" + c).value, +$("srMax" + c).value, +$("srG" + c).value]); }
function srRita() {
  const g = $("kSatRGB"); if (!g) return; g.textContent = "";
  if (!SR.pa || !srPa() || !SR.idx || !SR.tid) return;
  for (let c = 0; c < 3; c++) for (const k of $("srU" + c).value.split("-")) if (!SR.data.has(SR.tid + ":" + k)) { if (!SR.laddar && SR.fel !== SR.tid + srFarger().map(f => f[0]).join()) srLasScen(); return; }
  const nx = SR.idx.nx, ny = SR.idx.ny, s = SR.idx.s, F = srFarger();
  const cv = document.createElement("canvas"); cv.width = nx; cv.height = ny; const cx = cv.getContext("2d"), img = cx.createImageData(nx, ny), px = img.data;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = y * nx + x, q = ((ny - 1 - y) * nx + x) * 4; let ok = true;
    for (let c = 0; c < 3; c++) { const [u, a, b, ga] = F[c], v = srVarde(u, i); if (!isFinite(v)) { ok = false; break; }
      const t = Math.max(0, Math.min(1, (v - a) / (b - a))); px[q + c] = Math.round(255 * Math.pow(t, 1 / ga)); }
    px[q + 3] = ok ? Math.round(255 * SR.opac) : 0; }
  cx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL(), x: -s / 2, y: KY - 1 - s * (ny - 1) - s / 2, width: nx * s, height: ny * s, preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges" }));
}
function srRecept(id) {
  const R = SR_RECEPT[id]; if (!R) return;
  R.f.forEach(([u, a, b, ga], c) => { $("srU" + c).value = u; $("srMin" + c).value = a; $("srMax" + c).value = b; $("srG" + c).value = ga; });
  $("srReceptTxt").innerHTML = R.txt; srEtiketter(); srRita();
}
function srEtiketter() { for (let c = 0; c < 3; c++) { const e = /^(vis|nir|r38)/.test($("srU" + c).value) ? " %" : " K"; $("srMinV" + c).textContent = $("srMin" + c).value + e; $("srMaxV" + c).textContent = $("srMax" + c).value + e; $("srGV" + c).textContent = (+$("srG" + c).value).toFixed(1).replace(".", ","); } }
async function srSlaPa(pa) {
  SR.pa = pa; $("srPa").setAttribute("aria-pressed", String(pa)); $("srPanel").hidden = !pa; document.body.classList.toggle("srpa", pa);   // döljer EUMETView-bilden under
  if (!pa) { const g = $("kSatRGB"); if (g) g.textContent = ""; return; }
  if (!SR.idx) await srLasIndex();
  await srLasScen();
}
(function srInit() {
  if (!$("srPa")) return;
  const fs = ["Röd", "Grön", "Blå"], fc = ["#dc2626", "#16a34a", "#2563eb"];
  let h = "";
  for (let c = 0; c < 3; c++) h += "<div class='falt srfarg'><label style='color:" + fc[c] + "'><b>" + fs[c] + "</b></label><select id='srU" + c + "'>" + Object.entries(SR_UTTR).map(([k, v]) => "<option value='" + k + "'>" + v + "</option>").join("") + "</select>" +
    "<span class='dim'>från <b id='srMinV" + c + "'></b></span><input type='range' id='srMin" + c + "' min='-100' max='340' step='0.5' style='width:110px'>" +
    "<span class='dim'>till <b id='srMaxV" + c + "'></b></span><input type='range' id='srMax" + c + "' min='-100' max='340' step='0.5' style='width:110px'>" +
    "<span class='dim'>gamma <b id='srGV" + c + "'></b></span><input type='range' id='srG" + c + "' min='0.3' max='3' step='0.1' style='width:70px'></div>";
  $("srFarger").innerHTML = h;
  const rv = $("srRecept"); for (const [k, R] of Object.entries(SR_RECEPT)) { const o = document.createElement("option"); o.value = k; o.textContent = R.namn; rv.appendChild(o); }
  rv.addEventListener("change", () => srRecept(rv.value));
  for (let c = 0; c < 3; c++) for (const id of ["srU", "srMin", "srMax", "srG"]) $(id + c).addEventListener("input", () => { srEtiketter(); srRita(); });
  $("srOpac").addEventListener("input", e => { SR.opac = +e.target.value / 100; srRita(); });
  $("srTid").addEventListener("change", e => { SR.tid = e.target.value; srLasScen(); });
  $("srPa").addEventListener("click", () => srSlaPa(!SR.pa));
  $("srUppd").addEventListener("click", async () => { await srLasIndex(); srLasScen(); });
  srRecept("natt");
  // rensa när man lämnar Satellit-fliken, rita om när man kommer tillbaka / zoomar
  new MutationObserver(() => { if (!srPa()) { const g = $("kSatRGB"); if (g) g.textContent = ""; } else if (SR.pa) srRita(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();
