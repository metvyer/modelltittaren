// ===================================================================
//  TERRÄNG (1/12, Jakob "alla 1-6"): modellens terränghöjd och land/hav ur MEPS (2,5 km, hela området).
//  Hämtat EN gång (GitHub-flödet terrang.yml -> terrang/hojd.i16.gz, terrang/land.u8.gz) - läses härifrån,
//  aldrig från met.no. surface_geopotential / 9,80665 = meter; land_area_fraction i procent.
//  1) skuggad relief ovanpå fälten (svag)   2) höjdkurvor   3) höjd i färg (under fälten)
//  4) modellhöjd i kartans koordinatruta     5) modell mot verklig höjd (stationer, flygplatser, punktprognos)
//  6) molnbas över havet (MSL) som val i värdelägena (Sannolikhet/Favoriter) och Karta MBR0
// ===================================================================
const TERR = { h: null, l: null, nx: 949, ny: 1069, lofte: null, relief: null, farg: null, kurvor: null };
const TERR_LAGEN = [["av", "⛰ Modellterräng: av"], ["relief", "⛰ Modellterräng: relief"], ["kurvor", "⛰ Modellterräng: höjdkurvor"], ["relkur", "⛰ Modellterräng: relief + kurvor"], ["farg", "⛰ Modellterräng: höjd i färg"]];
const TERR_KURVOR = [100, 200, 300, 500, 750, 1000, 1500, 2000];   // m - tunnare under 500 m
// höjdfärger (övre gräns i m) - hav/sjöar ofärgade
const TERR_FARG = [[50, "#cfe8c4"], [100, "#b5dca3"], [200, "#9fcf88"], [300, "#c9d98a"], [500, "#e5d58c"], [750, "#dcb878"], [1000, "#c99a64"], [1500, "#ad7f55"], [2000, "#96755f"], [1e9, "#e8e2dc"]];
let terrLage = TERR_LAGEN.some(x => x[0] === lasa("mt:terrang")) ? lasa("mt:terrang") : "av";
let basMsl = lasa("mt:basMsl") === "ja";   // 6) molnbas över havet i stället för över marken

async function terrLadda() {
  if (TERR.h) return true;
  if (!TERR.lofte) TERR.lofte = (async () => {
    const las = async f => { const r = await fetch("terrang/" + f); if (!r.ok) throw new Error(f + " " + r.status);
      return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); };
    const [h, l] = await Promise.all([las("hojd.i16.gz"), las("land.u8.gz")]);
    TERR.h = new Int16Array(h); TERR.l = new Uint8Array(l);
    return TERR.h.length === TERR.nx * TERR.ny;
  })().catch(() => { TERR.lofte = null; return false; });
  return TERR.lofte;
}
// höjd i m (NaN = okänt) och landandel i % i rutan (ix, iy), iy = 0 längst i söder
const terrH = (ix, iy) => { if (!TERR.h) return NaN; ix = Math.round(ix); iy = Math.round(iy); if (ix < 0 || iy < 0 || ix >= TERR.nx || iy >= TERR.ny) return NaN; const v = TERR.h[iy * TERR.nx + ix]; return v === -32768 ? NaN : v; };
const terrL = (ix, iy) => { if (!TERR.l) return NaN; ix = Math.round(ix); iy = Math.round(iy); if (ix < 0 || iy < 0 || ix >= TERR.nx || iy >= TERR.ny) return NaN; const v = TERR.l[iy * TERR.nx + ix]; return v === 255 ? NaN : v; };
const terrVid = (lat, lon) => { const f = rutaF(lat, lon); return { h: terrH(f.fx, f.fy), l: terrL(f.fx, f.fy) }; };
// 5) "Höjd 45 m · modellen 112 m (+67 m)" - verklig höjd h (m) eller okänd
function terrJamfor(lat, lon, h) {
  const t = terrVid(lat, lon); if (!isFinite(t.h)) return "";
  const hav = isFinite(t.l) && t.l < 50 ? " (havsruta)" : "";
  if (!isFinite(h)) return "Modellens markhöjd " + t.h + " m" + hav;
  const d = Math.round(t.h - h);
  return "Höjd " + Math.round(h) + " m · modellen " + t.h + " m" + hav + " (" + (d > 0 ? "+" : "") + d + " m" + (Math.abs(d) >= 50 ? ", " + (d > 0 ? "modellen för hög" : "modellen för låg") : "") + ")";
}

// ---------- 1) relief och 3) färg som bilder (en pixel per ruta), räknas en gång ----------
function terrBild(typ) {
  const { nx, ny, h, l } = TERR, cv = document.createElement("canvas"); cv.width = nx; cv.height = ny;
  const cx = cv.getContext("2d"), img = cx.createImageData(nx, ny), px = img.data;
  const az = 315 * Math.PI / 180, alt = 45 * Math.PI / 180, z = 4, dx = 2500;   // ljus från nordväst, överdriven 4 ggr
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const v = h[y * nx + x], i = ((ny - 1 - y) * nx + x) * 4; if (v === -32768) continue;
    const hav = l[y * nx + x] < 50 && v < 5;
    if (typ === "farg") { if (hav) continue; const f = TERR_FARG.find(k => v < k[0])[1];
      px[i] = parseInt(f.slice(1, 3), 16); px[i + 1] = parseInt(f.slice(3, 5), 16); px[i + 2] = parseInt(f.slice(5, 7), 16); px[i + 3] = 200; continue; }
    const H = (a, b) => { const k = Math.min(ny - 1, Math.max(0, b)) * nx + Math.min(nx - 1, Math.max(0, a)), w = h[k]; return w === -32768 ? v : w; };
    const gx = (H(x + 1, y) - H(x - 1, y)) * z / (2 * dx), gy = (H(x, y + 1) - H(x, y - 1)) * z / (2 * dx);   // y uppåt = norr
    const lut = Math.atan(Math.hypot(gx, gy)), asp = Math.atan2(gy, -gx);
    const s = Math.max(0, Math.cos(alt) * Math.cos(lut) + Math.sin(alt) * Math.sin(lut) * Math.cos(az - asp));   // 0 skugga - 1 ljus
    const plan = Math.cos(alt), d = s - plan;   // jämfört med plan mark: mörkare i skuggsidor, ljusare i soliga
    if (d < 0) { px[i + 3] = Math.min(150, Math.round(-d * 420)); }
    else { px[i] = px[i + 1] = px[i + 2] = 255; px[i + 3] = Math.min(90, Math.round(d * 260)); }
  }
  cx.putImageData(img, 0, 0); return typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL();   // 1/12: skarpa 2,5 km-rutor vid zoom
}
function terrKurvor() {   // 2) höjdkurvor på var annan ruta (5 km) - räcker för översikt, snabbt
  const s = 2, o = { x0: 0, y0: 0, s, nx: Math.floor((TERR.nx - 1) / s) + 1, ny: Math.floor((TERR.ny - 1) / s) + 1 }, f = new Float32Array(o.nx * o.ny);
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const v = TERR.h[(y * s) * TERR.nx + x * s]; f[y * o.nx + x] = v === -32768 ? NaN : v; }
  return TERR_KURVOR.map(n => ({ n, d: isoSegment(f, o, n) }));
}
async function terrRita() {
  const gU = $("kTerrU"), gO = $("kTerrO"); if (!gU || !gO) return;
  gU.textContent = ""; gO.textContent = "";
  if (terrLage === "av") return;
  if (!(await terrLadda())) { $("kartPos").textContent = "Terrängen kunde inte laddas."; return; }
  // 1/12 (Jakob): modellens rutor ska synas som 2,5 km-fyrkanter när man zoomar - inte utsmetat
  const bild = (g, href, op) => g.appendChild(el("image", { href, x: -0.5, y: -0.5, width: TERR.nx, height: TERR.ny, preserveAspectRatio: "none", opacity: op,
    style: "image-rendering:pixelated;image-rendering:crisp-edges" }));
  if (terrLage === "farg") { if (!TERR.farg) TERR.farg = terrBild("farg"); bild(gU, TERR.farg, 1); }
  if (terrLage === "relief" || terrLage === "relkur") { if (!TERR.relief) TERR.relief = terrBild("relief"); bild(gO, TERR.relief, 1); }
  if (terrLage === "kurvor" || terrLage === "relkur") {
    if (!TERR.kurvor) TERR.kurvor = terrKurvor();
    for (const { n, d } of TERR.kurvor) if (d) gO.appendChild(el("path", { d, fill: "none", stroke: "#7c5a3a", "stroke-width": n >= 500 ? 1.1 : 0.6, opacity: n >= 500 ? 0.75 : 0.55, "vector-effect": "non-scaling-stroke" }));
  }
}
(function terrInit() {
  const svg = $("karta"); if (!svg) return;
  // lager: färg under fälten (efter kGeo), relief/kurvor ovanpå fälten men under siffror, markeringar och linjer
  const gU = el("g", { id: "kTerrU", style: "pointer-events:none" }), gO = el("g", { id: "kTerrO", style: "pointer-events:none" });
  $("kGeo").after(gU); $("kBrand").after(gO);
  const sel = $("terrLage"); if (!sel) return;
  for (const [k, t] of TERR_LAGEN) sel.add(new Option(t, k)); sel.value = terrLage;
  sel.addEventListener("change", () => { terrLage = sel.value; lagra("mt:terrang", terrLage); terrRita(); });
  if (terrLage !== "av") terrRita();
  terrLadda();   // 4) modellhöjden i koordinatrutan behöver datat även när lagret är av (ca 1 MB, en gång)
})();
