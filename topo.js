// ===================================================================
//  TOPOGRAFIKARTA: VERKLIG HÖJD MINUS MODELLENS (17/12, Jakob "kör 1-3")
// ===================================================================
// Lantmäteriets Markhöjdmodell grid 50+ (HDB, 50 m, CC0) mot MEPS terräng (2,5 km). Tre nya val i "⛰ Modellterräng":
//  lmdiff  - skillnad per punkt: LM-höjden minus modellrutans höjd (trappsteg = samma ruta som Profil/Skew-T läser).
//            Knappen "Utjämnad" byter till modellhöjd interpolerad mellan rutorna. Rött = verkligheten högre, blått = lägre,
//            vitt = inom ±25 m. Översikt 500 m; inzoomat (vy < ca 300 km) laddas detalj 100 m för det som syns.
//  lmcell  - per modellruta: medelhöjden av alla 50 m-punkter i rutan minus modellens höjd.
//  lmstd   - terrängvariation inom modellrutan (standardavvikelse) = var en 2,5 km-ruta rymmer mycket olika höjder.
// Data (byggt en gång ur Lantmäteriets filer, verktyg/lm/dem_topo.py) i R2 dem/topo/ via mellanservern. Bara Sverige.
const TOPO_URL = "https://modelltittaren.metvyer.workers.dev/r2/dem/topo/";
const TOPO = { meta: null, ov: null, cell: null, det: new Map(), utj: lasa("mt:topoUtj") === "ja", bildOv: null, nyck: "" };
const TOPO_LAGEN = [["lmhojd", "⛰ Verklig höjd (Lantmäteriet)"], ["lmdiff", "⛰ Verklig − modellterräng (per punkt)"], ["lmcell", "⛰ Verklig − modellterräng (per modellruta)"], ["lmstd", "⛰ Terrängvariation inom modellrutan"]];
const TOPO_PUNKT = ["lmdiff", "lmhojd"];   // lägen med 500 m-översikt och 100 m-detalj
const TOPO_KALLA = "Verklig höjd: Lantmäteriet, Markhöjdmodell grid 50+ (CC0). Modellterräng: MEPS 2,5 km (MET Norway, CC BY 4.0).";

async function topoHamta(f) {
  const r = await fetch(TOPO_URL + f); if (!r.ok) throw new Error(f + " " + r.status);
  return /\.gz$/.test(f) ? new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : r.json();
}
async function topoLadda() {
  if (TOPO.ov) return true;
  if (!TOPO.lofte) TOPO.lofte = (async () => {
    TOPO.meta = await topoHamta("meta.json");
    const [o, c] = await Promise.all([topoHamta("ov.i16.gz"), topoHamta("cell.i16.gz")]);
    TOPO.ov = new Int16Array(o); TOPO.cell = new Int16Array(c); return true;
  })().catch(() => { TOPO.lofte = null; return false; });
  return TOPO.lofte;
}
// modellens höjd i (fx, fy): trappsteg (närmaste ruta) eller utjämnad (bilinjär); NaN = okänd
function topoModell(fx, fy, utj) {
  if (!utj) return terrH(fx, fy);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), a = fx - x0, b = fy - y0, h = (x, y) => terrH(x, y);
  const q = [h(x0, y0), h(x0 + 1, y0), h(x0, y0 + 1), h(x0 + 1, y0 + 1)]; if (q.some(v => !isFinite(v))) return terrH(fx, fy);
  return (q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[2] * (1 - a) + q[3] * a) * b;
}
// färg: skillnad d (m) -> [r,g,b,a]; vitt inom ±25 m, rött/blått mättat vid ±400 m
function topoFarg(d) {
  if (!isFinite(d)) return null; const ad = Math.abs(d); if (ad < 25) return [255, 255, 255, 60];
  const t = Math.min(1, Math.sqrt((ad - 25) / 375)), a = Math.round(110 + 120 * t);
  return d > 0 ? [Math.round(255 - 75 * t), Math.round(220 - 200 * t), Math.round(210 - 190 * t), a] : [Math.round(205 - 185 * t), Math.round(220 - 170 * t), Math.round(255 - 40 * t), a];
}
function topoStdFarg(s) {   // standardavvikelse (m): genomskinligt under 10 m, lila upp mot 200 m
  if (!isFinite(s) || s < 10) return null; const t = Math.min(1, Math.sqrt((s - 10) / 190));
  return [Math.round(237 - 150 * t), Math.round(233 - 200 * t), Math.round(254 - 60 * t), Math.round(80 + 150 * t)];
}
// raster (Int16 höjd LM) i kartkoordinater -> dataURL med skillnadsfärger. fx0/fy1 = vänster/övre ruta, sub = punkter per ruta
function topoBild(H, w, h, fx0, fy1, sub) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const cx = cv.getContext("2d"), img = cx.createImageData(w, h), px = img.data;
  for (let j = 0; j < h; j++) { const fy = fy1 - 0.5 - (j + 0.5) / sub;
    for (let i = 0; i < w; i++) { const v = H[j * w + i]; if (v === -32768) continue; const fx = fx0 - 0.5 + (i + 0.5) / sub;
      let f;
      if (terrLage === "lmhojd") { if (v <= 0) continue; const c = TERR_FARG.find(q => v < q[0])[1]; f = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 210]; }   // samma färger som modellens höjd
      else { const m = topoModell(fx, fy, TOPO.utj); if (!isFinite(m)) continue;
        if (v <= 0 && terrL(fx, fy) < 50) continue;   // hav: LM 0 m och modellens havsruta
        f = topoFarg(v - m); } if (!f) continue; const k = (j * w + i) * 4; px[k] = f[0]; px[k + 1] = f[1]; px[k + 2] = f[2]; px[k + 3] = f[3]; } }
  cx.putImageData(img, 0, 0); return cv.toDataURL();
}
function topoCellBild(lag) {   // lag 0 = medel minus modell, 1 = std; hela modellrutnätet, en pixel per ruta
  const { nx, ny } = TERR, cv = document.createElement("canvas"); cv.width = nx; cv.height = ny; const cx = cv.getContext("2d"), img = cx.createImageData(nx, ny), px = img.data, N = nx * ny;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const v = TOPO.cell[lag * N + y * nx + x]; if (v === -32768) continue;
    let f = null;
    if (lag === 0) { const m = terrH(x, y); if (!isFinite(m) || (terrL(x, y) < 50 && v <= 1)) continue; f = topoFarg(v - m); } else f = topoStdFarg(v);
    if (!f) continue; const k = ((ny - 1 - y) * nx + x) * 4; px[k] = f[0]; px[k + 1] = f[1]; px[k + 2] = f[2]; px[k + 3] = f[3]; }
  cx.putImageData(img, 0, 0); return typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL();
}
// ritas i samma grupp som "höjd i färg" (under fälten)
async function topoRita() {
  const gU = $("kTerrU"); if (!gU) return; gU.querySelectorAll(".topo").forEach(x => x.remove());
  const lage = typeof terrLage === "string" ? terrLage : "av"; topoKnapp(); topoLegend();
  if (!TOPO_LAGEN.some(q => q[0] === lage)) return;
  if (!(await terrLadda()) || !(await topoLadda())) { $("kartPos").textContent = "Topografikartan kunde inte laddas."; return; }
  if (terrLage !== lage) return;
  const M = TOPO.meta, bild = (href, x, y, w, h, pix) => gU.appendChild(el("image", { class: "topo", href, x, y, width: w, height: h, preserveAspectRatio: "none", style: pix ? "image-rendering:pixelated;image-rendering:crisp-edges" : "" }));
  if (lage === "lmcell" || lage === "lmstd") { const k = lage + (TOPO.utj ? "" : ""); if (!TOPO[k]) TOPO[k] = topoCellBild(lage === "lmcell" ? 0 : 1); bild(TOPO[k], -0.5, -0.5, TERR.nx, TERR.ny, true); return; }
  const o = M.ov, ky = TERR.ny - 1, nyck = terrLage + TOPO.utj;
  if (TOPO.nyck !== nyck) { TOPO.bildOv = topoBild(TOPO.ov, o.w, o.h, o.fx0, o.fy1, o.sub); TOPO.nyck = nyck; TOPO.det.forEach(d => d.bild = null); }
  bild(TOPO.bildOv, o.fx0 - 0.5, ky - (o.fy1 - 0.5), o.fx1 - o.fx0, o.fy1 - o.fy0);
  topoDetalj();
}
// detalj (100 m) för block som syns när man zoomat in (vyn smalare än 120 rutor = 300 km)
async function topoDetalj() {
  const gU = $("kTerrU"); if (!gU || !TOPO_PUNKT.includes(terrLage) || !TOPO.meta) return;
  const D = TOPO.meta.det, B = D.blk, ky = TERR.ny - 1; gU.querySelectorAll(".topoD").forEach(x => x.remove());
  if (vb.w > 120) return;
  const x0 = vb.x, x1 = vb.x + vb.w, fyH = ky - vb.y, fyL = ky - (vb.y + vb.h);
  for (const [bx, by] of D.block) {
    if ((bx + 1) * B < x0 || bx * B > x1 || (by + 1) * B < fyL || by * B > fyH) continue;
    const k = bx + "_" + by; let d = TOPO.det.get(k);
    if (!d) { d = { H: null, bild: null }; TOPO.det.set(k, d); try { d.H = new Int16Array(await topoHamta("d_" + k + ".i16.gz")); } catch (e) { TOPO.det.delete(k); continue; } }
    if (!d.H || !TOPO_PUNKT.includes(terrLage)) continue;
    if (!d.bild) d.bild = topoBild(d.H, B * D.sub, B * D.sub, bx * B, by * B + B, D.sub);
    if (!gU.querySelector('.topoD[data-k="' + k + '"]')) gU.appendChild(el("image", { class: "topo topoD", "data-k": k, href: d.bild, x: bx * B - 0.5, y: ky - (by * B + B - 0.5), width: B, height: B, preserveAspectRatio: "none" }));
  }
  if (TOPO.det.size > 40) for (const k of [...TOPO.det.keys()].slice(0, TOPO.det.size - 40)) TOPO.det.delete(k);
}
// Lantmäteriets höjd (m) i kartpunkten: 100 m-detalj om blocket är laddat och vyn inzoomad, annars 500 m-översikten; -32768 = saknas
function topoLM(fx, fy) {
  const o = TOPO.meta.ov, D = TOPO.meta.det; let v = -32768;
  const bx = Math.floor((fx + 0.5) / D.blk), by = Math.floor((fy + 0.5) / D.blk), d = TOPO.det.get(bx + "_" + by);
  if (d && d.H && vb.w <= 120) { const w = D.blk * D.sub, i = Math.floor((fx + 0.5 - bx * D.blk) * D.sub), j = Math.floor((by * D.blk + D.blk - 0.5 - fy) * D.sub); if (i >= 0 && j >= 0 && i < w && j < w) v = d.H[j * w + i]; }
  if (v === -32768) { const i = Math.floor((fx - o.fx0 + 0.5) * o.sub), j = Math.floor((o.fy1 - 0.5 - fy) * o.sub); if (i >= 0 && j >= 0 && i < o.w && j < o.h) v = TOPO.ov[j * o.w + i]; }
  return v;
}
// pekartext: "LM 1 234 m · modell 1 100 m (+134 m)" eller per ruta
function topoHover(x, y) {
  // 17/12 (Jakob): verklig höjd och modellhöjd alltid på koordinatraden - topografidatat (ca 3 MB) laddas vid första pekningen
  if (!TOPO.meta || !TOPO.ov || !TOPO.cell) { if (typeof terrLadda === "function") topoLadda(); return ""; }   // felrapport 34/35: meta kommer före ov/cell
  if (!TOPO_LAGEN.some(q => q[0] === terrLage)) { const v = topoLM(x, TERR.ny - 1 - y), m = terrH(x, TERR.ny - 1 - y); if (v === -32768 || !isFinite(m)) return "";
    const hav = terrL(x, TERR.ny - 1 - y) < 50 && m < 5; if (v <= 0 && hav) return " · hav";
    return " · verklig höjd " + Math.max(0, v) + " m · modellen " + (hav ? "hav" : m + " m"); }
  const fx = x, fy = TERR.ny - 1 - y, ix = Math.round(fx), iy = Math.round(fy), N = TERR.nx * TERR.ny, m = terrH(ix, iy);
  if (!TOPO_PUNKT.includes(terrLage)) { const c = i => TOPO.cell[i * N + iy * TERR.nx + ix]; if (ix < 0 || iy < 0 || ix >= TERR.nx || iy >= TERR.ny || c(0) === -32768) return "";
    return " · rutan (LM): medel " + c(0) + " m, " + c(2) + "–" + c(3) + " m, std " + c(1) + " m · modellen " + m + " m (" + (c(0) - m >= 0 ? "+" : "") + (c(0) - m) + " m)"; }
  const o = TOPO.meta.ov, D = TOPO.meta.det; let v = -32768;
  const bx = Math.floor((fx + 0.5) / D.blk), by = Math.floor((fy + 0.5) / D.blk), d = TOPO.det.get(bx + "_" + by);
  if (d && d.H && vb.w <= 120) { const w = D.blk * D.sub, i = Math.floor((fx + 0.5 - bx * D.blk) * D.sub), j = Math.floor((by * D.blk + D.blk - 0.5 - fy) * D.sub); if (i >= 0 && j >= 0 && i < w && j < w) v = d.H[j * w + i]; }
  if (v === -32768) { const i = Math.floor((fx - o.fx0 + 0.5) * o.sub), j = Math.floor((o.fy1 - 0.5 - fy) * o.sub); if (i >= 0 && j >= 0 && i < o.w && j < o.h) v = TOPO.ov[j * o.w + i]; }
  if (v === -32768) return "";
  if (terrLage === "lmhojd") return " · verklig höjd " + v + " m (LM) · modellen " + m + " m";
  const mm = topoModell(fx, fy, TOPO.utj), dd = Math.round(v - mm);
  return " · verklig höjd " + v + " m (LM) · modellen " + Math.round(mm) + " m" + (TOPO.utj ? " utjämnad" : "") + " (" + (dd >= 0 ? "+" : "") + dd + " m)";
}
// 17/12 (Jakob): skala i kartans nedre vänstra hörn när lagret är tänt (samma utseende som sannolikhetens legend)
function topoLegend() {
  let L = $("topoLegend"); const k = $("kartLegend"); if (!k) return;
  if (!L) { L = document.createElement("div"); L.id = "topoLegend"; L.className = "kartlegend"; L.style.top = "auto"; L.style.bottom = "8px"; k.after(L); }
  const lage = terrLage; L.hidden = !TOPO_INFO[lage] || ["alla", "prognos", "modell"].includes(lage); if (L.hidden) return;
  const ruta = (f, t) => '<div><i style="background:' + (f ? "rgba(" + f[0] + "," + f[1] + "," + f[2] + "," + Math.max(0.35, f[3] / 255) + ")" : "transparent") + '"></i>' + t + "</div>";
  let h;
  if (lage === "farg" || lage === "lmhojd") h = "<b>" + (lage === "farg" ? "Modellens höjd" : "Verklig höjd (LM)") + "</b>" + TERR_FARG.slice().reverse().map((k, i, a) => ruta([parseInt(k[1].slice(1, 3), 16), parseInt(k[1].slice(3, 5), 16), parseInt(k[1].slice(5, 7), 16), 230],
    i === 0 ? "≥ " + a[1][0] + " m" : (i === a.length - 1 ? "< " + k[0] : (a[i + 1][0]) + "–" + k[0]) + " m")).join("");
  else if (!TOPO_LAGEN.some(q => q[0] === lage)) h = "<b>Modellterräng: " + { relief: "relief", kurvor: "höjdkurvor", relkur: "relief + kurvor" }[lage] + "</b>" +
    (lage === "relief" ? "" : '<div class="legRub">kurvor ' + TERR_KURVOR.join(", ") + " m</div>");
  else if (lage === "lmstd") h = "<b>Variation inom rutan (std)</b>" + [200, 100, 50, 25, 10].map(v => ruta(topoStdFarg(v + 0.1), (v === 200 ? "≥ " : "") + v + " m")).join("");
  else h = "<b>Verklig − modell" + (lage === "lmcell" ? " (rutmedel)" : TOPO.utj ? " (utjämnad)" : "") + "</b>" +
    [[400, "≥ +400 m"], [200, "+200 m"], [100, "+100 m"], [50, "+50 m"], [0, "±25 m"], [-50, "−50 m"], [-100, "−100 m"], [-200, "−200 m"], [-400, "≤ −400 m"]].map(([v, t]) => ruta(topoFarg(v), t)).join("") +
    '<div class="legRub">rött = verkligheten högre</div>';
  const oppen = lasa("mt:topoInfo") === "ja";
  L.innerHTML = h + '<button type="button" class="legSkala" id="topoInfoKn" aria-expanded="' + oppen + '">' + (oppen ? "✕ Stäng förklaring" : "ⓘ Vad visar kartan?") + "</button>" +
    (oppen ? '<div class="topoInfo">' + TOPO_INFO[lage] + (lage === "lmhojd" ? '<p class="topoKalla">' + TOPO_KALLA + "</p>" : TOPO_INFO.alla + (TOPO_LAGEN.some(q => q[0] === lage) ? TOPO_INFO.prognos + '<p class="topoKalla">' + TOPO_KALLA + "</p>"
      : TOPO_INFO.modell + '<p>Jämför med verkligheten: välj "Verklig höjd" eller "Verklig − modellterräng" i samma lista.</p><p class="topoKalla">Modellterräng: MEPS 2,5 km (MET Norway, CC BY 4.0).</p>')) + "</div>" : "");
  L.style.maxWidth = oppen ? "min(300px, 75vw)" : "";
  $("topoInfoKn").onclick = () => { lagra("mt:topoInfo", oppen ? "nej" : "ja"); topoLegend(); };
}
// 17/12 (Jakob): förklaring som tänds med knappen i legenden - en del per läge + gemensam bakgrund
const TOPO_INFO = {
  lmdiff: "<p><b>Per punkt.</b> Lantmäteriets höjd (100 m-pixlar inzoomat) minus modellrutans höjd. Toppar och kammar blir röda, dalar blå – även där modellen i snitt har rätt höjd. De raka kanterna är modellens 2,5 km-rutor (trappsteg); \"utjämnad\" jämför mot en mjuk modellyta i stället.</p>",
  lmcell: "<p><b>Per modellruta.</b> Medelhöjden av alla ca 2500 punkter (50 m) i rutan minus modellens höjd. Kammar och dalar inom rutan tar ut varandra – kvar blir modellens systematiska fel för rutan. Över hela Sverige är medianen ca −1 m: felet är omfördelat, inte åt ena hållet.</p>",
  lmstd: "<p><b>Variation inom rutan.</b> Standardavvikelsen av höjderna inom 2,5 km-rutan. Stort värde = rutan rymmer både dal och fjäll, och en enda modellhöjd beskriver den dåligt. Under 10 m (plan mark, sjöar) visas inget.</p>",
  lmhojd: "<p><b>Verklig höjd</b> ur Lantmäteriets Markhöjdmodell grid 50+ – 500 m-pixlar i översikt, 100 m inzoomat (vyn smalare än ca 300 km). Samma färgskala som \"Modellterräng: höjd i färg\", så växla mellan dem för att se vad modellen jämnat ut. Bara Sverige. Pekartexten visar verklig höjd och modellens.</p>",
  relief: "<p><b>Skuggad relief.</b> MEPS egen terräng (2,5 km) belyst från nordväst, höjdskillnaderna överdrivna 4 gånger. Det är modellens berg – inte de verkliga.</p>",
  kurvor: "<p><b>Höjdkurvor</b> i modellens terräng, ritade på var annan ruta (5 km). Tjockare från 500 m.</p>",
  relkur: "<p><b>Relief och höjdkurvor</b> i modellens terräng (2,5 km). Tjockare kurvor från 500 m.</p>",
  farg: "<p><b>Höjd i färg</b> – modellens markhöjd per 2,5 km-ruta. Hav och sjöar ofärgade. Peka i kartan för exakt modellhöjd.</p>",
  alla: "<p><b>Varför skiljer det?</b> Modellens terräng är inte rutans medelhöjd. Den bygger på ett grövre globalt höjddata och är utjämnad över flera rutor: en 2,5 km-modell löser i praktiken bara former på 4–7 rutor (10–15 km), och branta skillnader mellan grannrutor ger räknefel och falska vindar. Toppar trycks ner, dalar fylls upp.</p>" +
    "",
  prognos: "<p><b>För prognosen.</b> Röd ruta = modellens mark för låg: 2 m-temperaturen gäller en lägre höjd (för varm) och vinden blir för svag mot en verklig kam. Blå dalruta = modellens mark för hög: kalluftssjöar missas. Det som saknas i terrängen ersätts delvis med parametriserad friktion och bromsning, beräknad ur just variationen inom rutan.</p>",
  modell: "<p><b>För prognosen.</b> Modellens 2 m-temperatur och 10 m-vind gäller den här höjden – inte den verkliga. Ligger en plats mycket högre eller lägre än modellrutan behöver värdena justeras (pekartexten och punktprognosen visar skillnaden).</p>"
};
// 17/12 (Jakob): rutan vid pekaren när lagret är tänt - går före fältets värden i Favoriter/MBR0 (koordinatraden visar samma)
function topoTips(e) {
  if (!TOPO.meta || !TOPO_LAGEN.some(q => q[0] === terrLage)) return false;
  const p = kartPunkt(e), t = topoHover(p.x, p.y); if (!t) return false;
  visaKTips(t.replace(/^ · /, "").split(" · ").join("<br>"), e.clientX + 14, e.clientY + 14, true); return true;   // egen text (siffror), inget observerat
}
// knappen "Utjämnad" bredvid valet (bara i läget per punkt) + källrad
function topoKnapp() {
  const sel = $("terrLage"); if (!sel) return; let b = $("topoUtj");
  if (!b) { b = document.createElement("button"); b.id = "topoUtj"; b.type = "button"; b.className = "sek liten";
    b.title = "Modellhöjden som trappsteg (en höjd per 2,5 km-ruta, som modellen själv har) eller utjämnad mellan rutorna. " + TOPO_KALLA;
    b.addEventListener("click", () => { TOPO.utj = !TOPO.utj; lagra("mt:topoUtj", TOPO.utj ? "ja" : "nej"); topoRita(); }); sel.after(b); }
  b.hidden = terrLage !== "lmdiff"; b.textContent = TOPO.utj ? "Modell: utjämnad" : "Modell: trappsteg"; b.setAttribute("aria-pressed", String(TOPO.utj));
}
(function topoInit() {
  const sel = $("terrLage"), svg = $("karta"); if (!sel || !svg) return;
  for (const [k, t] of TOPO_LAGEN) sel.add(new Option(t, k));
  if (TOPO_LAGEN.some(q => q[0] === lasa("mt:terrang"))) { sel.value = lasa("mt:terrang"); terrLage = sel.value; }   // sparat val gäller även våra lägen
  sel.addEventListener("change", () => { terrLage = sel.value; topoRita(); });   // laddas efter terrang.js: dess lyssnare har redan tömt lagret
  let t = 0; new MutationObserver(() => { clearTimeout(t); t = setTimeout(topoDetalj, 250); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  topoRita();
})();
