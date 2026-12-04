// Modelltittaren - SATELLIT, egen RGB ur rådata (4/12, prov). Tre IR-kanaler från MTG FCI (verktyg/satellit.py -> R2 sat/)
// i MEPS-rutnätet (5 km). Varje färg (röd, grön, blå) = en kanal eller en skillnad mellan två kanaler, med intervall och
// gamma på spakar. Blandas i webbläsaren - ändrar man en spak ritas bilden om direkt utan ny hämtning.
// Källa: "Innehåller modifierad EUMETSAT Meteosat-data <år>" (timbilder = Core-data, CC BY 4.0).
const SR_MS = "https://modelltittaren.metvyer.workers.dev/r2/sat/";
const SR = { idx: null, tid: null, data: new Map(), pa: false, opac: 0.85, f: null };
const SR_UTTR = { ir105: "IR 10,5", ir123: "IR 12,3", ir38: "IR 3,8", "ir123-ir105": "IR 12,3 − IR 10,5", "ir105-ir38": "IR 10,5 − IR 3,8", "ir38-ir105": "IR 3,8 − IR 10,5" };
// recept: [uttryck, min, max, gamma] per färg. min > max = inverterad skala.
const SR_RECEPT = {
  natt: { namn: "Nattmikrofysik – dimma och låga moln (EUMETSAT)", f: [["ir123-ir105", -4, 2, 1], ["ir105-ir38", 0, 10, 1], ["ir105", 243, 293, 1]],
    txt: "Natt: <b>dimma och låga moln</b> blir ljust gröngula/vattenblå, tunna höga moln mörkblå, tjocka höga moln röda/bruna, klar mark rosa–grå. Kalla moln och snö kan likna dimma – jämför med IR 10,5." },
  ir: { namn: "IR 10,5 – gråskala (kallt = vitt)", f: [["ir105", 300, 200, 1], ["ir105", 300, 200, 1], ["ir105", 300, 200, 1]], txt: "Ljustemperaturen i 10,5 µm: kalla molntoppar vita, varm mark mörk." },
  dim: { namn: "IR 10,5 − IR 3,8 – dimkanalen (natt)", f: [["ir105-ir38", -2, 8, 1], ["ir105-ir38", -2, 8, 1], ["ir105-ir38", -2, 8, 1]], txt: "Natt: vattenmoln (dimma, stratus) syns ljusa eftersom de strålar sämre i 3,8 µm. Fungerar inte i dagsljus (solljus i 3,8 µm)." }
};
const srPa = () => document.body.classList.contains("sat");
const srT = (k, i) => { const a = SR.data.get(SR.tid + ":" + k); if (!a) return NaN; const v = a[i]; return v ? v / 100 + 150 : NaN; };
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
  const st = $("srStatus"); st.textContent = "Hämtar kanalerna …";
  try {
    for (const k of SR.idx.kanaler) { const n = SR.tid + ":" + k; if (SR.data.has(n)) continue;
      const r = await fetch(SR_MS + "" + SR.tid + "/" + k + ".bin.gz"); if (!r.ok) throw new Error(k + " " + r.status);
      const b = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); SR.data.set(n, new Uint16Array(b)); }
    st.textContent = "Scen " + $("srTid").selectedOptions[0].textContent + " · " + SR.idx.kalla + " " + SR.tid.slice(0, 4) + ".";
  } catch (e) { st.textContent = "Kunde inte hämta: " + e.message; }
  srRita();
}
function srFarger() { return [0, 1, 2].map(c => [$("srU" + c).value, +$("srMin" + c).value, +$("srMax" + c).value, +$("srG" + c).value]); }
function srRita() {
  const g = $("kSatRGB"); if (!g) return; g.textContent = "";
  if (!SR.pa || !srPa() || !SR.idx || !SR.tid || !SR.data.has(SR.tid + ":" + SR.idx.kanaler[0])) return;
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
function srEtiketter() { for (let c = 0; c < 3; c++) { $("srMinV" + c).textContent = $("srMin" + c).value; $("srMaxV" + c).textContent = $("srMax" + c).value; $("srGV" + c).textContent = (+$("srG" + c).value).toFixed(1).replace(".", ","); } }
async function srSlaPa(pa) {
  SR.pa = pa; $("srPa").setAttribute("aria-pressed", String(pa)); $("srPanel").hidden = !pa;
  if (!pa) { const g = $("kSatRGB"); if (g) g.textContent = ""; return; }
  if (!SR.idx) await srLasIndex();
  await srLasScen();
}
(function srInit() {
  if (!$("srPa")) return;
  const fs = ["Röd", "Grön", "Blå"], fc = ["#dc2626", "#16a34a", "#2563eb"];
  let h = "";
  for (let c = 0; c < 3; c++) h += "<div class='falt srfarg'><label style='color:" + fc[c] + "'><b>" + fs[c] + "</b></label><select id='srU" + c + "'>" + Object.entries(SR_UTTR).map(([k, v]) => "<option value='" + k + "'>" + v + "</option>").join("") + "</select>" +
    "<span class='dim'>från <b id='srMinV" + c + "'></b> K</span><input type='range' id='srMin" + c + "' min='-20' max='320' step='0.5' style='width:110px'>" +
    "<span class='dim'>till <b id='srMaxV" + c + "'></b> K</span><input type='range' id='srMax" + c + "' min='-20' max='320' step='0.5' style='width:110px'>" +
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
