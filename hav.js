// Modelltittaren - HAV OCH BRAND (4/12): tre lager i fliken Observationer, var för sig av/på.
//  • Havsis: SMHI:s dagliga iskarta (isanalytiker SMHI/FMI, Skagerrak–Bottenviken + Vänern, Mälaren) via SMHI:s WFS
//    (GeoJSON, CORS öppet) - polygoner färgade efter koncentration (WMO-färger), fastis grå. Hovra = detaljer.
//  • Havstemp: OSI SAF NHL SST (Metop/AVHRR, 5 km, två per dygn) - verktyg/havstemp.py -> R2 sst/.
//  • Bränder: LSA SAF MTG FRP (Fire Radiative Power, 1 km, var 10:e min, demonstration) - WMS, läggs om till kartan.
const HAV = { is: false, sst: false, brand: false, isData: null, isInfo: null, sstIdx: null, sstTid: null, sstData: new Map(), brandBild: null, brandTimer: 0 };
const HAV_WFS = "https://opendata-view.smhi.se/seaice/SR.SeaSurfaceArea/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=seaice:SR.SeaSurfaceArea&outputFormat=application/json";
const HAV_R2 = "https://modelltittaren.metvyer.workers.dev/r2/sst/";
const HAV_FRP = "https://adaguc.lsasvcs.ipma.pt/adaguc-server?DATASET=MTG-FRP&";
const havPa = () => document.body.classList.contains("obsv");
// iskoncentration (tiondelar) -> WMO-färg för iskartor
const HAV_ISF = c => c >= 91 ? "#ff0000" : c >= 70 ? "#ff7c00" : c >= 40 ? "#ffff00" : c >= 10 ? "#8cff9f" : "#96c8ff";
const HAV_TYP = ["isfritt", "öppet vatten", "mycket gles drivis", "gles drivis", "tät drivis", "mycket tät drivis", "sammanfrusen is", "plan is", "fastis", "nyis", "rutten is"];
const HAV_DEF = ["", "överskjuten is", "lite vallar", "måttligt med vallar", "mycket vallar", "issörja/barriär"];

// ---------------- havsis ----------------
async function havHamtaIs() {
  const st = $("havStatus"); st.textContent = "Hämtar SMHI:s iskarta …";
  try {
    const r1 = await fetch(HAV_WFS + "&count=1&sortBy=" + encodeURIComponent("publicatio D")); const j1 = await r1.json();
    const p = j1.features && j1.features[0] && j1.features[0].properties; if (!p) throw new Error("ingen karta");
    const r2 = await fetch(HAV_WFS + "&CQL_FILTER=" + encodeURIComponent("seaice_file_id=" + p.seaice_file_id + " AND type>0 AND iceact<98"));
    const j2 = await r2.json(); HAV.isData = j2.features || []; HAV.isInfo = p;
    st.textContent = "";
  } catch (e) { st.textContent = "Iskartan kunde inte hämtas: " + e.message; HAV.isData = []; }
}
function havRitaIs(g) {
  if (!HAV.isData) return;
  const ki = KY - 1, P = (lon, lat) => { const f = rutaF(lat, lon); return [f.fx, ki - f.fy]; };
  for (const f of HAV.isData) { const pr = f.properties, geo = f.geometry; if (!geo) continue;
    const polys = geo.type === "Polygon" ? [geo.coordinates] : geo.type === "MultiPolygon" ? geo.coordinates : [];
    let d = "";
    for (const poly of polys) for (const ring of poly) { let lx = 1e9, ly = 1e9, n = 0;
      for (let k = 0; k < ring.length; k++) { const [x, y] = P(ring[k][0], ring[k][1]); if (k && k < ring.length - 1 && Math.abs(x - lx) + Math.abs(y - ly) < 0.35) continue;
        d += (n ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2); lx = x; ly = y; n++; }
      if (n) d += "Z"; }
    if (!d) continue;
    const fast = pr.type === 8, fy = fast ? "#9ca3af" : HAV_ISF(pr.iceact);
    const kon = pr.iceact === 1 ? "<1/10" : pr.iceact >= 92 ? "10/10" : pr.iceact === 91 ? "9+/10" : Math.round(pr.iceact / 10) + "/10";
    const tj = pr.icetck ? " · tjocklek " + (pr.icemin && pr.icemax ? pr.icemin + "–" + pr.icemax + " cm (medel " + pr.icetck + ")" : pr.icetck + " cm") : "";
    const p = el("path", { d, fill: fy, "fill-rule": "evenodd", "fill-opacity": 0.55, stroke: "#334155", "stroke-width": 0.6, "vector-effect": "non-scaling-stroke" });
    const t = el("title", {}, (HAV_TYP[pr.type] || "is") + " · koncentration " + kon + tj + (pr.deformatio ? " · " + HAV_DEF[pr.deformatio] : "")); p.appendChild(t); g.appendChild(p); }
}

// ---------------- havsytetemperatur ----------------
async function havHamtaSst() {
  const st = $("havStatus");
  try { const r = await fetch(HAV_R2 + "index.json?x=" + Date.now()); HAV.sstIdx = r.ok ? await r.json() : null; } catch (e) { HAV.sstIdx = null; }
  const t = (HAV.sstIdx && HAV.sstIdx.tider) || []; if (!t.length) { st.textContent = "Ingen havstemperatur hämtad än."; return; }
  HAV.sstTid = t[t.length - 1];
  if (!HAV.sstData.has(HAV.sstTid)) { const r = await fetch(HAV_R2 + HAV.sstTid + ".bin.gz"); if (!r.ok) { st.textContent = "Havstemperaturen kunde inte hämtas (" + r.status + ")."; return; }
    HAV.sstData.set(HAV.sstTid, new Uint16Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())); }
}
// färgskala 0–20 °C (under 0 = mörkblå, över 20 = röd)
const HAV_SSTF = [[-2, [49, 54, 149]], [2, [69, 117, 180]], [5, [116, 173, 209]], [8, [171, 217, 233]], [11, [254, 224, 144]], [14, [253, 174, 97]], [17, [244, 109, 67]], [20, [215, 48, 39]], [24, [165, 0, 38]]];
function havSstFarg(c) { let k = 0; while (k < HAV_SSTF.length - 2 && c > HAV_SSTF[k + 1][0]) k++; const [a, ca] = HAV_SSTF[k], [b, cb] = HAV_SSTF[k + 1], t = Math.max(0, Math.min(1, (c - a) / (b - a))); return ca.map((v, j) => Math.round(v + (cb[j] - v) * t)); }
function havRitaSst(g) {
  const I = HAV.sstIdx, a = I && HAV.sstData.get(HAV.sstTid); if (!a) return;
  const nx = I.nx, ny = I.ny, s = I.s, cv = document.createElement("canvas"); cv.width = nx; cv.height = ny;
  const cx = cv.getContext("2d"), img = cx.createImageData(nx, ny), px = img.data;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const v = a[y * nx + x]; if (!v) continue; const c = havSstFarg(v / 100 + 250 - 273.15), q = ((ny - 1 - y) * nx + x) * 4;
    px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; px[q + 3] = 215; }
  cx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL(), x: -s / 2, y: KY - 1 - s * (ny - 1) - s / 2, width: nx * s, height: ny * s, preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges;pointer-events:none" }));
}

// ---------------- bränder (MTG FRP) ----------------
function havHamtaBrand() {
  if (typeof obsVy !== "function" || typeof obsLatLonRuta !== "function" || typeof obsVrid !== "function") return;
  const vy = obsVy(), b = obsLatLonRuta(vy), W = Math.min(2048, Math.round(vy.W)), H = Math.min(2048, Math.max(64, Math.round(W * (b.n - b.s) / ((b.e - b.w) * Math.cos((b.n + b.s) / 2 * Math.PI / 180)))));
  // senaste 24 h på en gång (tjänsten tar ett tidsintervall)
  const slut = new Date(Math.floor(Date.now() / 600e3) * 600e3 - 1200e3), start = new Date(slut - 86400e3), iso = d => d.toISOString().slice(0, 19) + "Z";
  const u = HAV_FRP + "SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=FRP&STYLES=&CRS=EPSG:4326&BBOX=" + [b.s, b.w, b.n, b.e].map(v => v.toFixed(3)).join(",") +
    "&WIDTH=" + W + "&HEIGHT=" + H + "&FORMAT=image/png&TRANSPARENT=true&TIME=" + iso(start) + "/" + iso(slut);
  const im = new Image(); im.crossOrigin = "anonymous"; const st = $("havStatus"); if (!HAV.brandBild) st.textContent = "Hämtar brandpunkter (tar ofta 10–30 s) …";
  im.onload = () => { const c = obsVrid(im, { typ: "ll", ...b }, vy); if (st.textContent.startsWith("Hämtar brand")) st.textContent = ""; if (c) { HAV.brandBild = { href: c.toDataURL(), vy }; havRita(); } };
  im.onerror = () => { $("havStatus").textContent = "Brandlagret kunde inte hämtas."; };
  im.src = u;
}

// ---------------- gemensamt ----------------
function havRita() {
  const g = $("kHavLager"); if (!g) return; g.textContent = "";
  if (!havPa()) return;
  if (HAV.sst) havRitaSst(g);
  if (HAV.is) havRitaIs(g);
  if (HAV.brand && HAV.brandBild) { const v = HAV.brandBild.vy; g.appendChild(el("image", { href: HAV.brandBild.href, x: v.x, y: v.y, width: v.w, height: v.h, preserveAspectRatio: "none", style: "pointer-events:none" })); }
  havForkl();
}
function havForkl() {
  const f = $("havForkl"); if (!f) return; let h = "";
  if (HAV.is && HAV.isInfo) { h += "<div><b>Havsis</b> SMHI/FMI " + String(HAV.isInfo.chartdate || "").replace("Z", "") + ": ";
    for (const [c, t] of [[1, "&lt;1/10"], [10, "1–3/10"], [40, "4–6/10"], [70, "7–8/10"], [91, "9–10/10"]]) h += "<span style='display:inline-block;width:12px;height:10px;background:" + HAV_ISF(c) + ";border:1px solid #334155;margin:0 3px 0 8px'></span>" + t;
    h += "<span style='display:inline-block;width:12px;height:10px;background:#9ca3af;border:1px solid #334155;margin:0 3px 0 8px'></span>fastis <span class='dim'>· hovra för typ och tjocklek · källa SMHI</span></div>"; }
  if (HAV.sst && HAV.sstTid) { const t = HAV.sstTid; h += "<div><b>Havsytetemperatur</b> " + t.slice(6, 8) + "/" + t.slice(4, 6) + " " + t.slice(9, 11) + ":" + t.slice(11, 13) + "Z: ";
    for (const c of [0, 4, 8, 12, 16, 20]) { const k = havSstFarg(c); h += "<span style='display:inline-block;width:12px;height:10px;background:rgb(" + k.join(",") + ");margin:0 3px 0 8px'></span>" + c + "°"; }
    h += " <span class='dim'>· moln och is = tomt · EUMETSAT OSI SAF (Metop/AVHRR)</span></div>"; }
  if (HAV.brand) h += "<div><b>Bränder</b> senaste 24 h <span class='dim'>· MTG FCI Fire Radiative Power i MW (LSA SAF, demonstration). Täcker hela jordskivan – zooma ut mot Europa/Afrika; i Norden är det sällan något vintertid.</span></div>";
  f.innerHTML = h;
}
async function havKnapp(vad) {
  HAV[vad] = !HAV[vad]; const b = $(vad === "is" ? "havIs" : vad === "sst" ? "havSst" : "havBrand"); b.setAttribute("aria-pressed", String(HAV[vad]));
  try { lagra("mt:hav", JSON.stringify({ is: HAV.is, sst: HAV.sst, brand: HAV.brand })); } catch (e) {}
  if (HAV[vad]) { if (vad === "is" && !HAV.isData) await havHamtaIs(); if (vad === "sst") await havHamtaSst(); if (vad === "brand") havHamtaBrand(); }
  havRita();
}
(function havInit() {
  if (!$("havIs")) return;
  let s = {}; try { s = JSON.parse(lasa("mt:hav") || "{}"); } catch (e) {}
  $("havIs").addEventListener("click", () => havKnapp("is")); $("havSst").addEventListener("click", () => havKnapp("sst")); $("havBrand").addEventListener("click", () => havKnapp("brand"));
  // in i Observationer: hämta det som är påslaget; ut: töm lagret. Brandlagret följer kartans utsnitt.
  let var_ = false;
  new MutationObserver(async () => { const pa = havPa(); if (pa === var_) return; var_ = pa;
    if (!pa) { const g = $("kHavLager"); if (g) g.textContent = ""; return; }
    for (const k of ["is", "sst", "brand"]) if (s[k] && !HAV[k]) { HAV[k] = true; $(k === "is" ? "havIs" : k === "sst" ? "havSst" : "havBrand").setAttribute("aria-pressed", "true"); }
    s = {};
    if (HAV.is && !HAV.isData) await havHamtaIs(); if (HAV.sst) await havHamtaSst(); if (HAV.brand) havHamtaBrand();
    havRita(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  const k = $("karta"); if (k) { let t = 0; const om = () => { if (!HAV.brand || !havPa()) return; clearTimeout(t); t = setTimeout(havHamtaBrand, 700); };
    k.addEventListener("wheel", om, { passive: true }); k.addEventListener("mouseup", om); k.addEventListener("touchend", om, { passive: true }); }
  setInterval(() => { if (HAV.brand && havPa() && !document.hidden) havHamtaBrand(); }, 10 * 60e3);
})();
