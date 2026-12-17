// fjallvind.js - NYTT 2/12 natt (Jakob "Kör"): fliken FJÄLLVIND.
// Data: verktyg/fjallvind.py hämtar efter varje MEPS-körning (00/06/12/18Z) nio rutor över fjällkedjan i 2,5 km till R2
// fjall/: ytfält varje timme +3..+48 (byvind, vind 10 m, T2m, tryck, moln) och modellnivåer var 3:e timme (vind, T, w).
// Kartan visar ett ytfält för vald ruta. Klick = punkt + tvärsnitt vinkelrätt mot fjällkedjan (eller egen linje).
// Snittet: vind i färg, isentroper (potentiell temperatur), upp-/nedvind, terräng och byvind längs linjen.
// Lägesanalysen räknar uppströms: vind tvärs kedjan U, stabilitet N, fjällhöjd h, Froudetal Fr = U/(N h), stabilt skikt
// nära krönhöjd och kritisk nivå - och säger vilken typ av läge det är och var det borde blåsa mest.
const FJ_MS = "https://modelltittaren.metvyer.workers.dev/r2/fjall/";
const FJ_KT = 1.94384, FJ_G = 9.80665, FJ_RD = 287.05;
// färgskalor: [gräns, färg] - värdet får färgen för den högsta gräns det når
const FJ_SKALA = {
  by: { namn: "Byvind", enhet: "kt", k: [[20, "#e0f2fe"], [30, "#93c5fd"], [40, "#60a5fa"], [50, "#fde047"], [60, "#fb923c"], [70, "#ef4444"], [80, "#b91c1c"], [90, "#7e22ce"], [100, "#3b0764"]] },
  ff: { namn: "Medelvind 10 m", enhet: "kt", k: [[10, "#e0f2fe"], [15, "#93c5fd"], [20, "#60a5fa"], [25, "#fde047"], [30, "#fb923c"], [40, "#ef4444"], [50, "#b91c1c"], [60, "#7e22ce"]] },
  t: { namn: "Temperatur 2 m", enhet: "°C", k: [[-40, "#3b0764"], [-30, "#6d28d9"], [-25, "#4338ca"], [-20, "#2563eb"], [-15, "#0ea5e9"], [-10, "#67e8f9"], [-5, "#a7f3d0"], [0, "#fef08a"], [5, "#fdba74"], [10, "#f87171"]] },
  nb: { namn: "Nederbörd senaste timmen", enhet: "mm", k: [[0.1, "#dbeafe"], [0.5, "#93c5fd"], [1, "#3b82f6"], [2, "#1d4ed8"], [4, "#a21caf"], [8, "#e11d48"], [16, "#7f1d1d"]] },
  nb3: { namn: "Nederbörd senaste 3 h", enhet: "mm", k: [[0.3, "#dbeafe"], [1, "#93c5fd"], [3, "#3b82f6"], [6, "#1d4ed8"], [12, "#a21caf"], [24, "#e11d48"], [48, "#7f1d1d"]] },
  snofall: { namn: "Snöfall senaste timmen (mm vatten ≈ cm snö)", enhet: "mm", k: [[0.1, "#e0e7ff"], [0.5, "#a5b4fc"], [1, "#818cf8"], [2, "#6366f1"], [4, "#4338ca"], [8, "#312e81"]] },
  snomark: { namn: "Snö på marken (vatteninnehåll)", enhet: "mm", k: [[1, "#f1f5f9"], [10, "#e0f2fe"], [30, "#bae6fd"], [60, "#7dd3fc"], [100, "#38bdf8"], [200, "#0284c7"], [400, "#075985"], [800, "#0c4a6e"]] },
  moln: { namn: "Total molnmängd", enhet: "/8", k: [[1, "#f1f5f9"], [3, "#cbd5e1"], [5, "#94a3b8"], [7, "#64748b"], [8, "#334155"]] }
};
const FJ_SNITT_FARG = [[10, "#f8fafc"], [20, "#e0f2fe"], [30, "#bae6fd"], [40, "#fde68a"], [50, "#fdba74"], [60, "#fb923c"], [70, "#f87171"], [80, "#dc2626"], [90, "#991b1b"], [100, "#7e22ce"]];
let FJ = { idx: null, ruta: lasa("mt:fjRuta") || "kebne", yt: new Map(), h: new Map(), ti: -1, lager: lasa("mt:fjLager") || "by", pilar: lasa("mt:fjPilar") !== "nej",
  isobar: lasa("mt:fjIsobar") !== "nej", punkt: null, linje: null, egen: false, rita: 0, komp: lasa("mt:fjKomp") || "fart", linjeTyp: lasa("mt:fjLinje") || "vind", linjeTxt: "", laddar: false, nyck: "" };
const fjPa = () => typeof lage !== "undefined" && lage === "fjall";
const fjRuta = id => FJ.idx && FJ.idx.rutor.find(r => r.id === id);
const fjTidTxt = t => { const d = new Date(t); return VECKODAG[d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z"; };
const fjRef = () => Date.UTC(+FJ.idx.dtg.slice(0, 4), +FJ.idx.dtg.slice(4, 6) - 1, +FJ.idx.dtg.slice(6, 8), +FJ.idx.dtg.slice(9, 11));
const fjFarg = (sk, v) => { if (!isFinite(v)) return null; let f = null; for (const [g, c] of sk) if (v >= g) f = c; return f; };
const fjHex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

async function fjGz(url) {
  const r = await fetch(url); if (!r.ok) throw new Error("saknas (" + r.status + ")");
  let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return new Int16Array(buf);
}
async function fjIndex() {
  const r = await fetch(FJ_MS + "index.json?t=" + Math.floor(Date.now() / 60e3), { cache: "no-store" }); if (!r.ok) throw new Error("ingen data än (" + r.status + ")");
  const I = await r.json(); if (!FJ.idx || FJ.idx.dtg !== I.dtg) { FJ.yt.clear(); FJ.h.clear(); } FJ.idx = I; return I;
}
// ytfält för en ruta: { zs, by, u, v, t, msl, ps, moln } (Float32Array, by/u/v i m/s, t i °C, msl/ps i hPa, moln i /8)
async function fjYt(id) {
  if (FJ.yt.has(id)) return FJ.yt.get(id);
  const I = FJ.idx, R = fjRuta(id), n = R.nx * R.ny, nt = I.ytTider.length, a = await fjGz(FJ_MS + I.dtg + "/y_" + id + ".bin.gz");
  const av = (off, len, s, f) => { const o = new Float32Array(len); for (let i = 0; i < len; i++) { const q = a[off + i]; o[i] = q === -32768 ? NaN : q / s + f; } return o; };
  const NAMN = { wind_speed_of_gust: "by", x_wind_10m: "u", y_wind_10m: "v", air_temperature_2m: "t", air_pressure_at_sea_level: "msl", surface_air_pressure: "ps", cloud_area_fraction: "moln",
    liquid_water_content_of_surface_snow: "snomark", precipitation_amount_acc: "nb", snowfall_amount_acc: "snofall" };
  const ut = { zs: av(0, n, 1, 0) };
  I.yt.forEach(([v, s, f], k) => { ut[NAMN[v] || v] = av(n + k * nt * n, nt * n, s, f); });
  for (let i = 0; i < ut.t.length; i++) { ut.t[i] -= 273.15; ut.msl[i] /= 100; ut.ps[i] /= 100; ut.moln[i] *= 8; }
  if (ut.nb) { ut.nb3 = new Float32Array(nt * n); for (let k = 0; k < nt; k++) for (let i = 0; i < n; i++) { let q = 0; for (let j = Math.max(0, k - 2); j <= k; j++) q += ut.nb[j * n + i]; ut.nb3[k * n + i] = q; } }
  FJ.yt.set(id, ut); return ut;
}
// modellnivåer för en ruta och tid: { u, v, T, w } (Float32Array nk*n), nivå 0 = högst upp
async function fjH(id, tt) {
  const key = id + "_" + tt; if (FJ.h.has(key)) return FJ.h.get(key);
  const I = FJ.idx, R = fjRuta(id), n = R.nx * R.ny, nk = I.niv.length, a = await fjGz(FJ_MS + I.dtg + "/h_" + id + "_" + tt + ".bin.gz");
  const ut = {}; ["u", "v", "T", "w"].forEach((nm, k) => { const [, s, f] = I.hv[k], o = new Float32Array(nk * n);
    for (let i = 0; i < nk * n; i++) { const q = a[k * nk * n + i]; o[i] = q === -32768 ? NaN : q / s + f; } ut[nm] = o; });
  if (FJ.h.size > 12) FJ.h.delete(FJ.h.keys().next().value);
  FJ.h.set(key, ut); return ut;
}

// ---------- karta ----------
function fjRitaKarta() {
  const g = $("kFjall"); if (!g) return; g.textContent = "";
  if (!fjPa() || !FJ.idx) return;
  const I = FJ.idx;
  for (const R of I.rutor) {   // alla rutors kanter, vald ruta tjockare
    const vald = R.id === FJ.ruta;
    g.appendChild(el("rect", { x: R.x0 - 0.5, y: KY - 1 - (R.y0 + R.ny - 1) - 0.5, width: R.nx, height: R.ny, fill: "none", stroke: vald ? "#0f172a" : "#475569", "stroke-width": vald ? 2 : 1,
      "stroke-dasharray": vald ? "" : "4 3", "vector-effect": "non-scaling-stroke", opacity: vald ? 0.9 : 0.6 }));
    g.appendChild(el("text", { x: R.x0 + 1, y: KY - 1 - (R.y0 + R.ny - 1) + 1, "font-size": vb.w / 70, "dominant-baseline": "hanging", fill: "#0f172a", stroke: "#fff", "stroke-width": vb.w / 400, "paint-order": "stroke", opacity: vald ? 1 : 0.7 }, R.namn));
  }
  const Y = FJ.yt.get(FJ.ruta), R = fjRuta(FJ.ruta); if (!Y || !R || FJ.ti < 0) { fjRitaLinje(); return; }
  const n = R.nx * R.ny, off = FJ.ti * n, sk = FJ_SKALA[FJ.lager].k;
  const cv = document.createElement("canvas"); cv.width = R.nx; cv.height = R.ny; const cx = cv.getContext("2d"), img = cx.createImageData(R.nx, R.ny), px = img.data;
  for (let y = 0; y < R.ny; y++) for (let x = 0; x < R.nx; x++) { const i = y * R.nx + x, v = fjVarde(Y, off + i), f = fjFarg(sk, v); if (!f) continue;
    const c = fjHex(f), q = ((R.ny - 1 - y) * R.nx + x) * 4; px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; px[q + 3] = 200; }
  cx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL(),   /* 3/12: förstorad utan utjämning - skarpa 2,5 km-rutor även i inzoomad karta */ x: R.x0 - 0.5, y: KY - 1 - (R.y0 + R.ny - 1) - 0.5, width: R.nx, height: R.ny, preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges" }));
  const o = { x0: R.x0, y0: R.y0, s: 1, nx: R.nx, ny: R.ny };
  if (FJ.isobar && typeof isoSegment === "function") {
    const f = fjSlata(Y.msl.subarray(off, off + n), R.nx, R.ny, 4); let lo = Infinity, hi = -Infinity; for (const v of f) if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const steg = hi - lo > 16 ? 2 : 1;
    for (let p = Math.ceil(lo / steg) * steg; p <= hi; p += steg) { const d = isoSegment(f, o, p); if (!d) continue;
      g.appendChild(el("path", { d, fill: "none", stroke: "#1e293b", "stroke-width": 1.1, "vector-effect": "non-scaling-stroke", opacity: 0.8 }));
      if (typeof isoEtiketter === "function") isoEtiketter(g, d, String(p)); }
  }
  if (FJ.pilar) {   // vindpilar (vind 10 m) var 4:e ruta, längd efter styrkan - rutnätets x/y = kartans x/y
    const st = Math.max(2, Math.round(vb.w / 18)), L = st * 0.7; let d = "";
    for (let y = Math.floor(st / 2); y < R.ny; y += st) for (let x = Math.floor(st / 2); x < R.nx; x += st) { const i = off + y * R.nx + x, u = Y.u[i], v = Y.v[i]; if (!isFinite(u)) continue;
      const fs = Math.hypot(u, v); if (fs < 1) continue; const k = Math.min(1, fs / 25) * L / fs, X0 = R.x0 + x, Y0 = KY - 1 - (R.y0 + y), ex = u * k, ey = -v * k;
      const X1 = X0 + ex, Y1 = Y0 + ey, hx = -ex * 0.35, hy = -ey * 0.35;
      d += "M" + (X0 - ex).toFixed(2) + " " + (Y0 - ey).toFixed(2) + "L" + X1.toFixed(2) + " " + Y1.toFixed(2) + "M" + (X1 + hx - hy * 0.6).toFixed(2) + " " + (Y1 + hy + hx * 0.6).toFixed(2) + "L" + X1.toFixed(2) + " " + Y1.toFixed(2) + "L" + (X1 + hx + hy * 0.6).toFixed(2) + " " + (Y1 + hy - hx * 0.6).toFixed(2); }
    g.appendChild(el("path", { d, fill: "none", stroke: "#fff", "stroke-width": 3, "vector-effect": "non-scaling-stroke", opacity: 0.7 }));
    g.appendChild(el("path", { d, fill: "none", stroke: "#111827", "stroke-width": 1.3, "vector-effect": "non-scaling-stroke" }));
  }
  fjRitaLinje();
}
// utjämning (lådfilter, två varv) - trycket vid havsytan är brusigt över fjällen (reduktionen)
function fjSlata(f, nx, ny, r) {
  let a = Float32Array.from(f);
  for (let varv = 0; varv < 2; varv++) { const b = new Float32Array(a.length);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0, n = 0;
      for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= ny) continue; for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= nx) continue; const v = a[yy * nx + xx]; if (isFinite(v)) { s += v; n++; } } }
      b[y * nx + x] = n ? s / n : NaN; }
    a = b; }
  return a;
}
function fjVarde(Y, i) {
  switch (FJ.lager) { case "by": return Y.by[i] * FJ_KT; case "ff": return Math.hypot(Y.u[i], Y.v[i]) * FJ_KT; case "t": return Y.t[i]; case "moln": return Y.moln[i]; case "nb": return Y.nb ? Y.nb[i] : NaN; case "nb3": return Y.nb3 ? Y.nb3[i] : NaN;
    case "snofall": return Y.snofall ? Y.snofall[i] : NaN; case "snomark": return Y.snomark ? Y.snomark[i] : NaN; }
  return NaN;
}
function fjRitaLinje() {
  const g = $("kFjall"); if (!g) return; let s = g.querySelector(".fjLinje"); if (s) s.remove();
  const gg = el("g", { class: "fjLinje" }); g.appendChild(gg);
  if (FJ.linje) { const [a, b] = FJ.linje;
    gg.appendChild(el("line", { x1: a[0], y1: KY - 1 - a[1], x2: b[0], y2: KY - 1 - b[1], stroke: "#fff", "stroke-width": 5, "vector-effect": "non-scaling-stroke" }));
    gg.appendChild(el("line", { x1: a[0], y1: KY - 1 - a[1], x2: b[0], y2: KY - 1 - b[1], stroke: "#7c3aed", "stroke-width": 2.5, "vector-effect": "non-scaling-stroke" }));
    gg.appendChild(el("text", { x: a[0], y: KY - 1 - a[1], "font-size": vb.w / 60, "font-weight": 700, fill: "#7c3aed", stroke: "#fff", "stroke-width": vb.w / 350, "paint-order": "stroke", "text-anchor": "middle", "dominant-baseline": "central" }, "A"));
    gg.appendChild(el("text", { x: b[0], y: KY - 1 - b[1], "font-size": vb.w / 60, "font-weight": 700, fill: "#7c3aed", stroke: "#fff", "stroke-width": vb.w / 350, "paint-order": "stroke", "text-anchor": "middle", "dominant-baseline": "central" }, "B")); }
  const spx = vb.w / Math.max(1, $("karta").clientWidth);   // rutor per skärmpixel -> fast storlek på skärmen
  if (FJ.punkt) { const px = FJ.punkt[0], py = KY - 1 - FJ.punkt[1], r = 7 * spx;   // 3/12: tydligare punkt (ring + "P")
    gg.appendChild(el("circle", { cx: px, cy: py, r, fill: "#fff", stroke: "#7c3aed", "stroke-width": r * 0.35 }));
    gg.appendChild(el("circle", { cx: px, cy: py, r: r * 0.35, fill: "#7c3aed" }));
    gg.appendChild(el("text", { x: px + r * 1.3, y: py - r * 1.1, "font-size": 15 * spx, "font-weight": 700, fill: "#7c3aed", stroke: "#fff", "stroke-width": 3 * spx, "paint-order": "stroke" }, "P")); }
  const hv = FJ.hover; if (hv) { const r = 6 * spx;   // 3/12: var musen är i tvärsnittet
    gg.appendChild(el("circle", { class: "fjHover", cx: hv[0], cy: KY - 1 - hv[1], r, fill: "#f97316", stroke: "#fff", "stroke-width": r * 0.4 })); }
}

// ---------- panel ----------
function fjLegend() {
  const sk = FJ_SKALA[FJ.lager]; let h = sk.namn + " (" + sk.enhet + "): ";
  sk.k.forEach(([g, c], i) => { const n = sk.k[i + 1]; h += "<span style='display:inline-block;padding:0 5px;margin:0 2px 2px 0;border-radius:3px;font-size:12px;background:" + c + ";color:" + (i > sk.k.length * 0.6 && FJ.lager !== "t" ? "#fff" : "#111") + "'>" + (n ? g + "–" + n[0] : "≥ " + g) + "</span>"; });
  $("fjLegend").innerHTML = h + (FJ.isobar ? " · linjer = tryck vid havsytan (hPa)" : "") + (FJ.pilar ? " · pilar = vind 10 m" : "");
}
function fjTider() {
  const s = $("fjTid"), I = FJ.idx; s.textContent = ""; if (!I) return;
  const ref = fjRef(); I.ytTider.forEach((h, k) => s.add(new Option(fjTidTxt(ref + h * 3600e3) + " (+" + h + ")" + (I.hTider.includes(h) ? " · snitt" : ""), k)));
  if (FJ.ti < 0 || FJ.ti >= I.ytTider.length) { const nu = Date.now(); FJ.ti = Math.max(0, I.ytTider.findIndex(h => ref + h * 3600e3 >= nu - 1800e3)); }
  s.value = FJ.ti;
}
function fjStatus(t) { $("fjStatus").textContent = t; }
async function fjLas(hamta) {
  if (FJ.laddar) return; FJ.laddar = true;
  try {
    fjStatus("Hämtar register …"); await fjIndex();
    const sel = $("fjRutaVal"); if (!sel.options.length) for (const R of FJ.idx.rutor) sel.add(new Option(R.namn, R.id));
    if (!fjRuta(FJ.ruta)) FJ.ruta = FJ.idx.rutor[0].id; sel.value = FJ.ruta; fjTider();
    if (hamta || FJ.yt.has(FJ.ruta)) { fjStatus("Hämtar " + fjRuta(FJ.ruta).namn + " …"); await fjYt(FJ.ruta); if (hamta) fjZooma(fjRuta(FJ.ruta)); }
    fjStatus("MEPS " + FJ.idx.dtg + " (hämtad " + FJ.idx.skapad.slice(11) + "). " + (FJ.yt.has(FJ.ruta) ? fjRuta(FJ.ruta).namn + " laddad (byvind högst " + fjRuta(FJ.ruta).maxBy + " kt" + (fjRuta(FJ.ruta).h === false ? ", under gränsen – tvärsnitt på beställning" : "") + "). Klicka i rutan för punkt och tvärsnitt." : "Välj område och tryck Hämta (ca 1 MB)."));
  } catch (e) { fjStatus("Fjällvind: " + e.message + " – datan görs efter varje MEPS-körning 00/06/12/18Z (klar ca 4 h efter)."); }
  FJ.laddar = false; fjLegend(); fjRitaKarta(); if (FJ.punkt) fjPunkt();
}
async function fjVaxlaRuta(id) {
  if (id === FJ.ruta && FJ.yt.has(id)) return; FJ.ruta = id; lagra("mt:fjRuta", id); $("fjRutaVal").value = id; FJ.linje = null; FJ.punkt = null;
  $("fjSnitt").innerHTML = ""; $("fjAnalys").innerHTML = ""; $("fjPunktInfo").innerHTML = "";
  await fjLas(true);
}
function fjSattTid(k) { const I = FJ.idx; if (!I) return; FJ.ti = Math.max(0, Math.min(I.ytTider.length - 1, k)); $("fjTid").value = FJ.ti; fjRitaKarta(); if (FJ.punkt) fjPunkt(); }

function fjZooma(R) {   // kartan till rutan (med lite marginal)
  if (typeof satVb !== "function") return; const asp = vb.h / vb.w, w = Math.max(R.nx, R.ny / asp) * 1.15, cx = R.x0 + R.nx / 2, cy = KY - 1 - (R.y0 + R.ny / 2);
  satVb(cx - w / 2, cy - w * asp / 2, w);
}
// rutans lokala index ur kartans rutnätskoordinater
const fjInne = (R, gx, gy) => gx >= R.x0 - 0.5 && gx <= R.x0 + R.nx - 0.5 && gy >= R.y0 - 0.5 && gy <= R.y0 + R.ny - 0.5;
// bilinjär interpolation i ett fält (n = nx*ny, offset off) vid rutans lokala koordinater (lx, ly)
function fjBil(f, off, R, lx, ly) {
  const x = Math.max(0, Math.min(R.nx - 1.001, lx)), y = Math.max(0, Math.min(R.ny - 1.001, ly)), x0 = Math.floor(x), y0 = Math.floor(y), a = x - x0, b = y - y0, i = off + y0 * R.nx + x0;
  return (1 - a) * (1 - b) * f[i] + a * (1 - b) * f[i + 1] + (1 - a) * b * f[i + R.nx] + a * b * f[i + R.nx + 1];
}
// fjällkedjans riktning vid rutan (enhetsvektor i rutnätet) ur grannrutornas mittpunkter
function fjKedja(R) {
  const L = FJ.idx.rutor, i = L.indexOf(R), a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)];
  const dx = (b.x0 + b.nx / 2) - (a.x0 + a.nx / 2), dy = (b.y0 + b.ny / 2) - (a.y0 + a.ny / 2), l = Math.hypot(dx, dy); return l > 1 ? [dx / l, dy / l] : [0.55, 0.835];   // en ensam ruta: kedjans ungefärliga riktning i rutnätet
}
function fjKartKlick(e) {
  if (!FJ.idx) return;
  const p = kartPunkt(e), gx = p.x, gy = KY - 1 - p.y;
  if (FJ.rita) {   // egen linje: två klick
    const R = fjRuta(FJ.ruta); if (!R || !fjInne(R, gx, gy)) { fjStatus("Klicka inom den valda rutan."); return; }
    if (FJ.rita === 1) { FJ.linje = [[gx, gy], [gx, gy]]; FJ.rita = 2; fjStatus("Klicka där linjen ska sluta (B)."); fjRitaLinje(); return; }
    FJ.linje[1] = [gx, gy]; FJ.rita = 0; FJ.egen = true; $("fjEgen").setAttribute("aria-pressed", "false"); FJ.punkt = [(FJ.linje[0][0] + gx) / 2, (FJ.linje[0][1] + gy) / 2];
    fjPunkt(); return;
  }
  const R = FJ.idx.rutor.find(r => fjInne(r, gx, gy) && r.id === FJ.ruta) || FJ.idx.rutor.find(r => fjInne(r, gx, gy));
  if (!R) { fjStatus("Klicka inom en av fjällrutorna."); return; }
  FJ.punkt = [gx, gy]; FJ.egen = false;
  if (R.id !== FJ.ruta || !FJ.yt.has(R.id)) { const pk = FJ.punkt; fjVaxlaRuta(R.id).then(() => { FJ.punkt = pk; fjStandardLinje(); fjPunkt(); }); return; }
  fjStandardLinje(); fjPunkt();
}
function fjStandardLinje(M) {   // genom punkten, 200 km, kapad vid rutans kant. 3/12: längs allmänna vinden (ca 850–600 hPa, rutans medel) eller tvärs kedjan
  const R = fjRuta(FJ.ruta), I = FJ.idx, n = R.nx * R.ny; let ex, ey;
  FJ.linjeTxt = "";
  if (FJ.linjeTyp === "vind" && M) { let su = 0, sv = 0;
    I.niv.forEach((_, k) => { const p = I.ap[k] + I.b[k] * 90000; if (p < 60000 || p > 85000) return; for (let i = 0; i < n; i += 3) { const u = M.u[k * n + i], v = M.v[k * n + i]; if (isFinite(u)) { su += u; sv += v; } } });
    const l = Math.hypot(su, sv); if (l > 0) { ex = su / l; ey = sv / l;   // vinden blåser från A mot B
      const ll = franRuta(R.x0 + R.nx / 2, R.y0 + R.ny / 2); FJ.linjeTxt = "längs allmänna vinden, från " + String(Math.round(fjRiktning(su, sv, ll.lon) / 10) * 10 % 360 || 360).padStart(3, "0") + "° (rutans medel 850–600 hPa)"; } }
  if (ex === undefined) { const [kx, ky] = fjKedja(R); ex = ky; ey = -kx; if (ex < 0) { ex = -ex; ey = -ey; } FJ.linjeTxt = "vinkelrätt mot fjällkedjan"; }
  const halv = 40; let [px, py] = FJ.punkt, ta = halv, tb = halv;
  const klipp = t => fjInne(R, px + ex * t, py + ey * t);
  while (ta > 2 && !klipp(-ta)) ta -= 1; while (tb > 2 && !klipp(tb)) tb -= 1;
  FJ.linje = [[px - ex * ta, py - ey * ta], [px + ex * tb, py + ey * tb]];
}
async function fjPunkt() {
  const R = fjRuta(FJ.ruta), Y = FJ.yt.get(FJ.ruta); if (!R || !Y || !FJ.punkt) return;
  fjRitaLinje();
  const I = FJ.idx, n = R.nx * R.ny, lx = FJ.punkt[0] - R.x0, ly = FJ.punkt[1] - R.y0, off = FJ.ti * n, ref = fjRef();
  const ll = franRuta(FJ.punkt[0], FJ.punkt[1]), u = fjBil(Y.u, off, R, lx, ly), v = fjBil(Y.v, off, R, lx, ly), zs = fjBil(Y.zs, 0, R, lx, ly);
  const dd = fjRiktning(u, v, ll.lon);
  let h = "<div style='padding:6px 8px;border-left:4px solid #7c3aed;background:var(--panel)'><b>Punkt P " + ll.lat.toFixed(2).replace(".", ",") + "° N, " + ll.lon.toFixed(2).replace(".", ",") + "° E</b> · modellterräng " + Math.round(zs) + " m<br>" + fjTidTxt(ref + I.ytTider[FJ.ti] * 3600e3) +
    ": byvind <b>" + Math.round(fjBil(Y.by, off, R, lx, ly) * FJ_KT) + " kt</b>, medelvind " + p2(Math.round(dd / 10) * 10 % 360 || 360).padStart(3, "0") + "° " + Math.round(Math.hypot(u, v) * FJ_KT) + " kt, " +
    fjBil(Y.t, off, R, lx, ly).toFixed(1).replace(".", ",") + " °C, " + Math.round(fjBil(Y.msl, off, R, lx, ly)) + " hPa, moln " + Math.round(fjBil(Y.moln, off, R, lx, ly)) + "/8" +
    (Y.nb ? "<br>Nederbörd senaste timmen " + fjBil(Y.nb, off, R, lx, ly).toFixed(1).replace(".", ",") + " mm (varav snö " + fjBil(Y.snofall, off, R, lx, ly).toFixed(1).replace(".", ",") + "), senaste 3 h " + fjBil(Y.nb3, off, R, lx, ly).toFixed(1).replace(".", ",") + " mm · snö på marken " + Math.round(fjBil(Y.snomark, off, R, lx, ly)) + " mm vatten" : "") + "</div>";
  $("fjPunktInfo").innerHTML = h + fjSerie(Y, R, lx, ly);
  const sv = $("fjSerieSvg"); if (sv) sv.addEventListener("click", ev => { const r = sv.getBoundingClientRect(), k = Math.round((ev.clientX - r.left) / r.width * 640 - 40) / ((640 - 50) / (I.ytTider.length - 1)); if (isFinite(k)) fjSattTid(Math.round(k)); });
  await fjSnitt();
}
// meteorologisk vindriktning (varifrån, grader) ur rutnätets u/v - rutnätet är vridet n*(lon-15) mot norr
function fjRiktning(u, v, lon) { const th = Math.sin(63.3 * Math.PI / 180) * (lon - 15) * Math.PI / 180, ue = u * Math.cos(th) + v * Math.sin(th), vn = -u * Math.sin(th) + v * Math.cos(th);
  return (Math.atan2(-ue, -vn) * 180 / Math.PI + 360) % 360; }
function fjSerie(Y, R, lx, ly) {   // byvind och medelvind i punkten hela perioden
  const I = FJ.idx, n = R.nx * R.ny, nt = I.ytTider.length, W = 640, H = 130, m = { v: 40, h: 10, o: 8, n: 22 }, by = [], ff = [];
  for (let k = 0; k < nt; k++) { by.push(fjBil(Y.by, k * n, R, lx, ly) * FJ_KT); ff.push(Math.hypot(fjBil(Y.u, k * n, R, lx, ly), fjBil(Y.v, k * n, R, lx, ly)) * FJ_KT); }
  const top = Math.max(40, Math.ceil(Math.max(...by.filter(isFinite)) / 10) * 10), X = k => m.v + k * (W - m.v - m.h) / (nt - 1), Yy = v => H - m.n - v / top * (H - m.o - m.n), ref = fjRef();
  let s = "<div style='font-weight:700;margin:8px 0 2px'>Vind och nederbörd i punkten P <span style='display:inline-block;width:11px;height:11px;border-radius:50%;border:3px solid #7c3aed;background:#fff;vertical-align:-2px'></span> hela prognosen</div><div id='fjSerieSvg' style='max-width:640px;cursor:pointer'><svg viewBox='0 0 " + W + " " + H + "' style='width:100%;display:block' role='img' aria-label='Byvind och medelvind i punkten'>";
  for (let v = 0; v <= top; v += top > 60 ? 20 : 10) s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Yy(v) + "' y2='" + Yy(v) + "' stroke='#cbd5e1' stroke-width='0.6'/><text x='" + (m.v - 4) + "' y='" + (Yy(v) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + v + "</text>";
  I.ytTider.forEach((h, k) => { const d = new Date(ref + h * 3600e3); if (d.getUTCHours() % 6) return; s += "<line x1='" + X(k) + "' x2='" + X(k) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='" + (d.getUTCHours() ? "#e2e8f0" : "#94a3b8") + "' stroke-width='0.6'/><text x='" + X(k) + "' y='" + (H - m.n + 12) + "' font-size='9' text-anchor='middle' fill='#475569'>" + (d.getUTCHours() ? p2(d.getUTCHours()) + "Z" : VECKODAG[d.getUTCDay()] + " " + d.getUTCDate()) + "</text>"; });
  const lin = (a, f, b) => "<polyline points='" + a.map((v, k) => X(k).toFixed(1) + "," + Yy(isFinite(v) ? v : 0).toFixed(1)).join(" ") + "' fill='none' stroke='" + f + "' stroke-width='" + b + "'/>";
  s += lin(ff, "#2563eb", 1.6) + lin(by, "#dc2626", 2) + "<line x1='" + X(FJ.ti) + "' x2='" + X(FJ.ti) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#7c3aed' stroke-width='1.5'/>";
  s += "<text x='" + (m.v + 4) + "' y='" + (m.o + 9) + "' font-size='10' fill='#dc2626'>byvind</text><text x='" + (m.v + 50) + "' y='" + (m.o + 9) + "' font-size='10' fill='#2563eb'>medelvind 10 m (kt)</text></svg>";
  if (Y.nb) {   // 3/12: nederbörd per timme (staplar), varav snö
    const nb = [], sn = []; for (let k = 0; k < nt; k++) { nb.push(fjBil(Y.nb, k * n, R, lx, ly)); sn.push(fjBil(Y.snofall, k * n, R, lx, ly)); }
    const H2 = 78, t2 = Math.max(2, Math.ceil(Math.max(...nb.filter(isFinite)))), Y2 = v => H2 - 16 - Math.min(t2, v) / t2 * (H2 - 24), bw = (W - m.v - m.h) / (nt - 1) * 0.8;
    s += "<svg viewBox='0 0 " + W + " " + H2 + "' style='width:100%;display:block'><line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y2(0) + "' y2='" + Y2(0) + "' stroke='#94a3b8' stroke-width='0.6'/>" +
      "<text x='" + (m.v - 4) + "' y='" + (Y2(t2) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + t2 + "</text><text x='" + (m.v - 4) + "' y='" + (Y2(0) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>0</text>";
    nb.forEach((v, k) => { if (!(v >= 0.05)) return; const x = X(k) - bw / 2; s += "<rect x='" + x.toFixed(1) + "' y='" + Y2(v).toFixed(1) + "' width='" + bw.toFixed(1) + "' height='" + (Y2(0) - Y2(v)).toFixed(1) + "' fill='#3b82f6'/>";
      if (sn[k] >= 0.05) s += "<rect x='" + x.toFixed(1) + "' y='" + Y2(Math.min(v, sn[k])).toFixed(1) + "' width='" + bw.toFixed(1) + "' height='" + (Y2(0) - Y2(Math.min(v, sn[k]))).toFixed(1) + "' fill='#a5b4fc' stroke='#6366f1' stroke-width='0.5'/>"; });
    s += "<line x1='" + X(FJ.ti) + "' x2='" + X(FJ.ti) + "' y1='4' y2='" + Y2(0) + "' stroke='#7c3aed' stroke-width='1.5'/><text x='" + (m.v + 4) + "' y='" + (H2 - 4) + "' font-size='10' fill='#1d4ed8'>nederbörd mm/h</text><text x='" + (m.v + 100) + "' y='" + (H2 - 4) + "' font-size='10' fill='#6366f1'>varav snö</text></svg>";
  }
  return s + "</div><div class='dim' style='font-size:12px'>Klicka i diagrammen för att byta tid.</div>";
}

// ---------- tvärsnitt ----------
// enkel marching squares i indexrummet (i = kolumn, k = nivå); punkterna läggs ut i (x, z) med xs[i] och z[k][i]
function fjKontur(f, nk, ni, niva, xs, z) {
  let d = ""; const P = (i, k) => { const i0 = Math.min(ni - 2, Math.floor(i)), k0 = Math.min(nk - 2, Math.floor(k)), a = i - i0, b = k - k0;
    const zz = (1 - a) * (1 - b) * z[k0][i0] + a * (1 - b) * z[k0][i0 + 1] + (1 - a) * b * z[k0 + 1][i0] + a * b * z[k0 + 1][i0 + 1]; return [xs[i0] + a * (xs[i0 + 1] - xs[i0]), zz]; };
  const seg = [];
  for (let k = 0; k < nk - 1; k++) for (let i = 0; i < ni - 1; i++) {
    const A = f[k][i], B = f[k][i + 1], C = f[k + 1][i + 1], D = f[k + 1][i]; if (![A, B, C, D].every(isFinite)) continue;
    const c = (A >= niva ? 1 : 0) | (B >= niva ? 2 : 0) | (C >= niva ? 4 : 0) | (D >= niva ? 8 : 0); if (c === 0 || c === 15) continue;
    const ip = (p, q) => (niva - p) / (q - p);
    const E = { s: () => P(i + ip(A, B), k), o: () => P(i + 1, k + ip(B, C)), n: () => P(i + ip(D, C), k + 1), v: () => P(i, k + ip(A, D)) };
    const par = { 1: "sv", 2: "so", 3: "vo", 4: "on", 5: "sonv", 6: "sn", 7: "vn", 8: "vn", 9: "sn", 10: "svon", 11: "on", 12: "vo", 13: "so", 14: "sv" }[c];
    for (let j = 0; j < par.length; j += 2) seg.push([E[par[j]](), E[par[j + 1]]()]);
  }
  return seg;
}
async function fjSnitt() {
  const ruta = $("fjSnitt"), ana = $("fjAnalys"); if (!FJ.linje) { ruta.innerHTML = ""; ana.innerHTML = ""; return; }
  const I = FJ.idx, R = fjRuta(FJ.ruta), Y = FJ.yt.get(FJ.ruta), n = R.nx * R.ny, ref = fjRef();
  const h0 = I.ytTider[FJ.ti], tt = I.hTider.reduce((b, h) => Math.abs(h - h0) < Math.abs(b - h0) ? h : b, I.hTider[0]), tk = I.ytTider.indexOf(tt);
  if (R.h === false) {   // 3/12: under byvindsgränsen - modellnivåer hämtas bara på beställning
    ana.innerHTML = ""; ruta.innerHTML = "<div style='margin-top:8px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--panel)'><b>Svag vind i hela perioden</b> – byvinden når högst " + R.maxBy + " kt i " + R.namn +
      " (gräns " + (I.grans || 40) + " kt). Inga fallvinds- eller bergvågsfenomen att vänta, så modellnivåerna för tvärsnitt har inte hämtats.<br><button class='sek liten' id='fjBestall' style='margin-top:6px'>Hämta tvärsnittsdata ändå (ca 5–7 min)</button> <span id='fjBestallInfo' class='dim'></span></div>";
    $("fjBestall").addEventListener("click", fjBestall); if (FJ.bestallt === FJ.ruta + I.dtg) $("fjBestallInfo").textContent = "Beställt – väntar …"; return; }
  ruta.innerHTML = "<div class='dim'>Hämtar modellnivåer för " + fjTidTxt(ref + tt * 3600e3) + " …</div>";
  let M; try { M = await fjH(FJ.ruta, tt); } catch (e) { ruta.innerHTML = "<div class='dim'>Kunde inte hämta modellnivåerna (" + e.message + ").</div>"; return; }
  if (!FJ.egen && FJ.punkt) { fjStandardLinje(M); fjRitaLinje(); } else FJ.linjeTxt = "egen linje";
  const [a, b] = FJ.linje, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 3) { ruta.innerHTML = "<div class='dim'>Linjen är för kort.</div>"; return; }
  const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, ni = Math.max(2, Math.round(L) + 1), nk = I.niv.length;
  const xs = [], zs = [], ps = [], by = [], pts = [];
  for (let i = 0; i < ni; i++) { const t = i * L / (ni - 1), gx = a[0] + ex * t, gy = a[1] + ey * t, lx = gx - R.x0, ly = gy - R.y0; pts.push([lx, ly]); xs.push(t * 2.5);
    zs.push(fjBil(Y.zs, 0, R, lx, ly)); ps.push(fjBil(Y.ps, tk * n, R, lx, ly) * 100); by.push(fjBil(Y.by, FJ.ti * n, R, lx, ly) * FJ_KT); }
  // nivåernas tryck och höjd (hypsometriskt nerifrån, bara temperaturen), potentiell temperatur, vind
  const z = [], th = [], fart = [], komp = [], w = [];
  for (let k = 0; k < nk; k++) { z.push(new Array(ni)); th.push(new Array(ni)); fart.push(new Array(ni)); komp.push(new Array(ni)); w.push(new Array(ni)); }
  for (let i = 0; i < ni; i++) {
    const [lx, ly] = pts[i]; let pu = ps[i], zu = zs[i], Tu = null;
    for (let k = nk - 1; k >= 0; k--) {
      const p = I.ap[k] + I.b[k] * ps[i], T = fjBil(M.T, k * n, R, lx, ly), u = fjBil(M.u, k * n, R, lx, ly), v = fjBil(M.v, k * n, R, lx, ly);
      const Tm = Tu === null ? T : (T + Tu) / 2; z[k][i] = zu + FJ_RD * Tm / FJ_G * Math.log(pu / p); zu = z[k][i]; pu = p; Tu = T;
      th[k][i] = T * Math.pow(1e5 / p, 0.2857); fart[k][i] = Math.hypot(u, v) * FJ_KT; komp[k][i] = (u * ex + v * ey) * FJ_KT; w[k][i] = fjBil(M.w, k * n, R, lx, ly);
    }
  }
  const visa = FJ.komp === "komp" ? komp : fart;
  // rita
  const W = 680, H = 360, m = { v: 46, h: 46, o: 10, n: 30 }, zmax = 6000, X = x => m.v + x / xs[ni - 1] * (W - m.v - m.h), Z = h => H - m.n - Math.min(zmax, Math.max(0, h)) / zmax * (H - m.o - m.n);
  let s = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;max-width:720px;display:block' role='img' aria-label='Tvärsnitt'><defs><clipPath id='fjKlipp'><rect x='" + m.v + "' y='" + m.o + "' width='" + (W - m.v - m.h) + "' height='" + (H - m.o - m.n) + "'/></clipPath></defs><g clip-path='url(#fjKlipp)'>";
  const fargV = v => { if (FJ.komp === "komp") { const a_ = Math.abs(v); if (a_ < 10) return "#f8fafc"; const f = fjFarg(FJ_SNITT_FARG, a_); return v < 0 ? ({ "#e0f2fe": "#dbeafe", "#bae6fd": "#bfdbfe", "#fde68a": "#93c5fd", "#fdba74": "#60a5fa", "#fb923c": "#3b82f6", "#f87171": "#2563eb", "#dc2626": "#1d4ed8", "#991b1b": "#1e3a8a", "#7e22ce": "#172554" }[f] || f) : f; } return fjFarg(FJ_SNITT_FARG, v) || "#ffffff"; };
  for (let k = 0; k < nk - 1; k++) for (let i = 0; i < ni - 1; i++) {
    const v = (visa[k][i] + visa[k][i + 1] + visa[k + 1][i] + visa[k + 1][i + 1]) / 4; if (!isFinite(v)) continue;
    s += "<polygon points='" + [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]].map(([ii, kk]) => X(xs[ii]).toFixed(1) + "," + Z(z[kk][ii]).toFixed(1)).join(" ") + "' fill='" + fargV(v) + "' stroke='" + fargV(v) + "' stroke-width='0.4'/>";
  }
  const linjer = (seg, farg, br, str) => seg.length ? "<path d='" + seg.map(([p, q]) => "M" + X(p[0]).toFixed(1) + " " + Z(p[1]).toFixed(1) + "L" + X(q[0]).toFixed(1) + " " + Z(q[1]).toFixed(1)).join("") + "' fill='none' stroke='" + farg + "' stroke-width='" + br + "'" + (str ? " stroke-dasharray='" + str + "'" : "") + "/>" : "";
  let tlo = Infinity, thi = -Infinity; for (let k = 0; k < nk; k++) for (let i = 0; i < ni; i++) if (z[k][i] < zmax + 500) { tlo = Math.min(tlo, th[k][i]); thi = Math.max(thi, th[k][i]); }
  const etik = [];
  for (let q = Math.ceil(tlo / 2) * 2; q <= thi; q += 2) { const sg = fjKontur(th, nk, ni, q, xs, z); s += linjer(sg, "#111827", q % 10 ? 0.7 : 1.3);
    if (q % 4 === 0 && sg.length) { const p = sg.reduce((best, sgm) => sgm[0][0] < best[0] ? sgm[0] : best, [1e9, 0]); if (p[0] < 1e8) etik.push([p[0], p[1], q]); } }
  for (const lv of [-4, -2]) s += linjer(fjKontur(w, nk, ni, lv, xs, z).filter(() => true), "#1d4ed8", lv === -4 ? 1.8 : 1.2, "4 3");
  for (const lv of [2, 4]) s += linjer(fjKontur(w, nk, ni, lv, xs, z), "#15803d", lv === 4 ? 1.8 : 1.2);
  s += "<polygon points='" + X(0) + "," + (H - m.n) + " " + xs.map((x, i) => X(x).toFixed(1) + "," + Z(zs[i]).toFixed(1)).join(" ") + " " + X(xs[ni - 1]) + "," + (H - m.n) + "' fill='#57534e'/></g>";
  for (const [x, zz, q] of etik) if (zz < zmax) s += "<text x='" + (X(x) + 2).toFixed(1) + "' y='" + (Z(zz) - 2).toFixed(1) + "' font-size='8' fill='#111827'>" + q + " K</text>";
  // byvind längs linjen (höger axel 0-100 kt)
  const B = v => H - m.n - Math.min(100, Math.max(0, v)) / 100 * (H - m.o - m.n);
  s += "<polyline points='" + by.map((v, i) => X(xs[i]).toFixed(1) + "," + B(v).toFixed(1)).join(" ") + "' fill='none' stroke='#c026d3' stroke-width='2.2'/>";
  for (let h = 0; h <= zmax; h += 1000) s += "<text x='" + (m.v - 4) + "' y='" + (Z(h) + 3) + "' font-size='9' text-anchor='end' fill='#475569'>" + (h ? h / 1000 + " km" : "0") + "</text>";
  for (let v = 0; v <= 100; v += 20) s += "<text x='" + (W - m.h + 4) + "' y='" + (B(v) + 3) + "' font-size='9' fill='#c026d3'>" + v + "</text>";
  for (let x = 0; x <= xs[ni - 1]; x += 25) s += "<text x='" + X(x) + "' y='" + (H - m.n + 12) + "' font-size='9' text-anchor='middle' fill='#475569'>" + x + "</text>";
  s += "<text x='" + X(0) + "' y='" + (H - 4) + "' font-size='11' font-weight='700' fill='#7c3aed'>A</text><text x='" + X(xs[ni - 1]) + "' y='" + (H - 4) + "' font-size='11' font-weight='700' text-anchor='end' fill='#7c3aed'>B</text>";
  s += "<text x='" + (W / 2) + "' y='" + (H - 4) + "' font-size='10' text-anchor='middle' fill='#475569'>km från A</text><text x='" + (W - 6) + "' y='" + (m.o + 2) + "' font-size='9' text-anchor='end' fill='#c026d3' dominant-baseline='hanging'>byvind kt</text></svg>";
  const fl = FJ_SNITT_FARG.map(([g, c], i) => "<span style='display:inline-block;padding:0 4px;margin:0 1px 2px 0;border-radius:3px;font-size:11px;background:" + c + ";color:" + (i > 6 ? "#fff" : "#111") + "'>" + g + "</span>").join("");
  ruta.innerHTML = "<div style='font-weight:700;margin:6px 0 2px'>Tvärsnitt A–B " + fjTidTxt(ref + tt * 3600e3) + " <span style='font-weight:400'>– " + FJ.linjeTxt + "</span>" + (tt !== h0 ? " <span class='dim' style='font-weight:400'>(närmaste tid med modellnivåer – kartan visar " + fjTidTxt(ref + h0 * 3600e3) + ")</span>" : "") + "</div>" + s +
    "<div class='dim' style='font-size:12px'>" + (FJ.komp === "komp" ? "Vind längs snittet A→B (kt; blått = mot A): " : "Vindstyrka (kt): ") + fl + " · svarta linjer = isentroper (potentiell temperatur, var 2 K) – där de ligger tätt är luften stabil, där de störtar nedåt sjunker luften · <span style='color:#1d4ed8'>streckat blått</span> = nedåtvind 2/4 m/s, <span style='color:#15803d'>grönt</span> = uppåtvind · <span style='color:#c026d3'>lila</span> = byvind 10 m längs linjen.</div>";
  ana.innerHTML = fjAnalys({ xs, zs, z, th, komp, w, by, ni, nk, ex, ey, R, a });
  { const sv0 = ruta.querySelector("svg"), A_ = FJ.ana;   // 3/12: stabilt skikt (gult band uppströms) och kritisk nivå (lila streck)
    if (sv0 && A_ && A_.invZ && A_.invZ < zmax) { const xa = X(xs[Math.min(A_.ic, A_.iu)]), xb = X(xs[Math.max(A_.ic, A_.iu)]);
      sv0.insertBefore(el("rect", { x: Math.min(xa, xb), y: Z(A_.invZ + 200), width: Math.abs(xb - xa) || 20, height: Z(A_.invZ - 200) - Z(A_.invZ + 200), fill: "#fde68a", opacity: 0.4 }), sv0.querySelector("g") ? sv0.querySelector("g").nextSibling : null);
      sv0.appendChild(el("text", { x: Math.min(xa, xb) + 3, y: Z(A_.invZ + 200) - 3, "font-size": 9, fill: "#92400e" }, "stabilt skikt " + (A_.inv || 0).toFixed(0) + " K/km")); }
    if (sv0 && A_ && A_.krit && A_.krit < zmax) { sv0.appendChild(el("line", { x1: m.v, x2: W - m.h, y1: Z(A_.krit), y2: Z(A_.krit), stroke: "#7c3aed", "stroke-width": 1.6, "stroke-dasharray": "8 4" }));
      sv0.appendChild(el("text", { x: m.v + 4, y: Z(A_.krit) - 3, "font-size": 9, fill: "#7c3aed" }, "kritisk nivå ca " + Math.round(A_.krit / 100) * 100 + " m – vinden tvärs fjällen vänder")); } }
  // 3/12: musen i snittet -> orange prick på linjen i kartan + lodlinje och värden i snittet
  const sv = ruta.querySelector("svg"), lod = el("line", { y1: m.o, y2: H - m.n, stroke: "#f97316", "stroke-width": 1.5, visibility: "hidden" }), lt = el("text", { y: m.o + 12, "font-size": 10, fill: "#9a3412", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke", visibility: "hidden" });
  sv.appendChild(lod); sv.appendChild(lt);
  sv.addEventListener("mousemove", ev => { const r = sv.getBoundingClientRect(), xv = (ev.clientX - r.left) / r.width * W, f = Math.max(0, Math.min(1, (xv - m.v) / (W - m.v - m.h))), i = Math.round(f * (ni - 1));
    FJ.hover = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; fjRitaLinje();
    const X0 = X(xs[i]); lod.setAttribute("x1", X0); lod.setAttribute("x2", X0); lod.setAttribute("visibility", "visible");
    lt.setAttribute("x", X0 + (f > 0.7 ? -4 : 4)); lt.setAttribute("text-anchor", f > 0.7 ? "end" : "start"); lt.setAttribute("visibility", "visible");
    const dv = DEM_PA_FJ() ? demVid(FJ.dem, f) : NaN;   /* 16/12: verklig terräng */
    lt.textContent = Math.round(xs[i]) + " km · terräng " + Math.round(zs[i]) + " m" + (isFinite(dv) ? " (verklig " + Math.round(dv) + " m)" : "") + " · byvind " + Math.round(by[i]) + " kt"; });
  sv.addEventListener("mouseleave", () => { FJ.hover = null; fjRitaLinje(); lod.setAttribute("visibility", "hidden"); lt.setAttribute("visibility", "hidden"); });
  // 16/12 (Jakob "Kör alt. 1"): knappen Verklig terräng i rubriken + grön linje (Copernicus DEM, dem.js)
  { const hd = ruta.firstElementChild; if (hd && typeof demKnapp === "function") { const kb = demKnapp(fjSnitt); kb.style.marginLeft = "8px"; kb.style.fontWeight = "400"; hd.appendChild(kb); } }
  FJ.dem = null;
  if (DEM_PA_FJ()) { const km = xs[ni - 1], P = demLangs(a, b, km), lin = FJ.linje, H_ = await demHojder(P.map(q => [q.lat, q.lon]));
    if (FJ.linje !== lin || !sv.isConnected) return;
    FJ.dem = P.map((q, k) => ({ f: q.f, h: H_[k] }));
    const kal = demKallaFor(P.map(q => [q.lat, q.lon])), g = demRita(sv, P.map((q, k) => [X(q.f * km), Z(H_[k])]), "fjKlipp", kal);
    if (g) { sv.insertBefore(g, lod); const k_ = document.createElement("div"); k_.className = "dim"; k_.style.fontSize = "11px"; k_.innerHTML = "<span style='color:#15803d;font-weight:700'>━</span> " + kal.replace("Verklig terräng: ", "verklig terräng – ") + ". Brungrått = modellens terräng (MEPS 2,5 km)."; sv.after(k_); }
    else hd_fel(ruta); }
}
const DEM_PA_FJ = () => typeof DEM !== "undefined" && DEM.pa;
function hd_fel(ruta) { const hd = ruta.firstElementChild; if (hd) { const s = document.createElement("span"); s.className = "dim"; s.style.fontWeight = "400"; s.textContent = " (verklig terräng kunde inte hämtas)"; hd.appendChild(s); } }

async function fjBestall() {
  const info = $("fjBestallInfo"), id = FJ.ruta, dtg = FJ.idx.dtg; info.textContent = "Beställer …";
  try { const r = await fetch("https://modelltittaren.metvyer.workers.dev/fjall/bestall?ruta=" + id, { cache: "no-store", signal: AbortSignal.timeout(30000) }), j = await r.json();
    if (j.fel) { info.textContent = "Kunde inte: " + j.fel; return; }
    FJ.bestallt = id + dtg; info.textContent = j.status === "finns" ? "Finns redan – laddar …" : "Beställt – GitHub hämtar, klart om ca 5–7 min. Sidan kollar själv.";
    const start = Date.now();
    const koll = async () => { if (FJ.ruta !== id || !FJ.idx || FJ.idx.dtg !== dtg) return;
      try { await fjIndex(); } catch (e) {}
      const R = fjRuta(id); if (R && R.h) { FJ.bestallt = ""; if (fjPa()) fjSnitt(); return; }
      if (Date.now() - start > 12 * 60e3) { const i2 = $("fjBestallInfo"); if (i2) i2.textContent = "Tar längre tid än väntat – prova att trycka Hämta om en stund."; return; }
      setTimeout(koll, 30e3); };
    setTimeout(koll, j.status === "finns" ? 0 : 60e3);
  } catch (e) { info.textContent = "Kunde inte: " + e.message; }
}

// ---------- lägesanalys ----------
function fjAnalys(S) {
  const { xs, zs, z, th, komp, w, by, ni, nk } = S, dx = xs[1] - xs[0];
  const ic = zs.indexOf(Math.max(...zs)), zc = zs[ic];
  const iv = (col, h) => { for (let k = nk - 1; k > 0; k--) if (z[k - 1][col] >= h) { const a = (h - z[k][col]) / (z[k - 1][col] - z[k][col]); return [k, a]; } return [0, 0]; };
  const vid = (f, col, h) => { const [k, a] = iv(col, h); return k > 0 ? f[k][col] + a * (f[k - 1][col] - f[k][col]) : f[0][col]; };
  // strömningens riktning tvärs kedjan på krönhöjd (+ = från A mot B)
  let c = 0; for (let h = zc + 200; h <= zc + 1500; h += 200) c += vid(komp, ic, h); c /= 7;
  const fran = c >= 0 ? "A" : "B", sgn = c >= 0 ? 1 : -1;
  // uppströms kolumn ca 40 km från krönet (eller linjens ände)
  const iu = Math.max(0, Math.min(ni - 1, ic - sgn * Math.round(40 / dx)));
  // fjällets höjd räknas mot lägsta terrängen uppströms (inom 60 km), vinden U på krönhöjd i uppströmskolumnen
  let zu = zs[iu]; for (let i = 0; i < ni; i++) { const d = (ic - i) * sgn * dx; if (d > 5 && d <= 60) zu = Math.min(zu, zs[i]); }
  const hM = Math.max(200, zc - zu);
  let U = 0, nU = 0; for (let h = Math.max(zs[iu] + 100, zc - 500); h <= zc + 500; h += 100) { U += sgn * vid(komp, iu, h) / FJ_KT; nU++; } U /= Math.max(1, nU);
  const za = zs[iu] + 50, thA = vid(th, iu, za), thB = vid(th, iu, zc + 1000), N2 = FJ_G / ((thA + thB) / 2) * (thB - thA) / (zc + 1000 - za), N = N2 > 0 ? Math.sqrt(N2) : 0;
  const thC = vid(th, iu, zc + 3000), N2o = FJ_G / ((thB + thC) / 2) * (thC - thB) / 2000, No = N2o > 0 ? Math.sqrt(N2o) : 0;
  const Fr = N > 0 ? U / (N * hM) : Infinity;
  // stabilt skikt nära krönhöjd: största dθ/dz över 300 m mellan krön -700 och krön +1500 m
  let inv = 0, invZ = null; for (let h = Math.max(zs[iu] + 50, zc - 700); h <= zc + 1500; h += 100) { const g = (vid(th, iu, h + 300) - vid(th, iu, h)) / 0.3; if (g > inv) { inv = g; invZ = h + 150; } }
  // kritisk nivå: lägsta höjd över krönet där vinden tvärs kedjan vänder (uppströms)
  let krit = null; for (let h = zc + 200; h <= 6000; h += 100) if (sgn * vid(komp, iu, h) <= 0) { krit = h; break; }
  // byvindens max längs linjen
  let ib = 0; by.forEach((v, i) => { if (v > by[ib]) ib = i; }); const avst = (ib - ic) * dx * sgn;
  const var_ = Math.abs(avst) <= 5 ? "på krönet" : avst > 0 ? Math.round(avst) + " km i lä om krönet" : Math.round(-avst) + " km på lovartsidan";
  // nedåtvind i lä (inom 40 km, under 4 km) och hopp (uppåtvind längre ut)
  let wmin = 0, wmax = 0, iHopp = null; for (let i = 0; i < ni; i++) { const d = (i - ic) * sgn * dx; if (d <= 0 || d > 60) continue;
    for (let k = 0; k < nk; k++) if (z[k][i] < 4000) { if (d <= 40 && w[k][i] < wmin) wmin = w[k][i]; if (d > 10 && w[k][i] > wmax) { wmax = w[k][i]; iHopp = d; } } }
  const Ucr = Math.abs(c) / FJ_KT, f1 = v => v.toFixed(1).replace(".", ","), f2 = v => v.toFixed(2).replace(".", ",");
  let typ, txt;
  const stabNara = inv >= 8, skarm = N > 0 && No > 0 && N > 1.4 * No, kritL = krit !== null && krit < zc + 4000;
  const iLa = avst > 5, nerLa = wmin <= -1.5, orsak = stabNara ? "ett stabilt skikt nära krönhöjd (ca " + Math.round(invZ / 100) * 100 + " m)" : skarm ? "stabilare luft nära krönhöjd än högre upp" : kritL ? "en kritisk nivå där vinden vänder (ca " + Math.round(krit / 100) * 100 + " m)" : "";
  const hopp = iHopp ? " Strömningen studsar upp igen (hydrauliskt hopp) ca " + Math.round(iHopp) + " km i lä – där är det kraftig turbulens, och dalarna längre bort ligger ofta i lä med svagare vind." : "";
  if (Ucr < 8) { typ = "Svag vind tvärs kedjan"; txt = "Vinden tvärs fjällen är svag på krönhöjd (" + f1(Ucr) + " m/s). Inga stora effekter av fjällkedjan som helhet – det som avgör är lokala dal- och kanalvindar."; }
  else if (iLa && nerLa) { typ = "Fallvind i lä" + (orsak ? " – klassiskt läge" : ""); txt = "Modellen låter luften störta nerför läsidan (nedåtvind " + f1(-wmin) + " m/s) och de hårdaste byarna hamnar " + var_ + " – på läsluttningen och de första massiven i lä, inte på krönet." + (orsak ? " Det hänger ihop med " + orsak + ", som är det typiska upplägget för fallvindsstorm." : " Något tydligt stabilt skikt vid krönhöjd syns inte, så det är snarare en kraftig bergvåg än en full fallvindsstorm – men effekten på läsidan är densamma.") + hopp; }
  else if (Fr < 0.5) { typ = "Blockering"; txt = "Luften nära marken är för stabil för att ta sig över fjällen och går runt eller genom pass och dalar. Räkna med kanalisering och starkare vind i pass och dalar i vindens riktning, och förstärkt vind längs lovartsidan (barriärvind). Läsidan har ofta svag vind nere i dalarna, medan vinden ovanför kan vara stark."; }
  else if (Fr <= 1.6 || nerLa) { typ = "Bergvågor"; txt = "Luften tar sig över fjällen och sätter igång bergvågor (nedåtvind i lä " + (nerLa ? f1(-wmin) + " m/s" : "svag") + "). Vinden förstärks på krönet och en bit ner på läsidan. Högsta byvinden " + var_ + ". Turbulens och lävågsmoln är troliga." + hopp; }
  else { typ = "Överströmning"; txt = "Svag stabilitet: luften går rakt över fjällen nästan som om de inte fanns. Det blåser mest på topparna och lovartsidan, läsidan påverkas lite. Högsta byvinden " + var_ + "."; }
  typ += " (Fr ≈ " + (isFinite(Fr) ? f2(Fr) : "∞") + ")";
  let h = "<div style='margin-top:8px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--panel)'><b>Läge: " + typ + "</b><br>" + txt +
    "<br><br><b>Siffrorna</b> (uppströms = kolumnen ca " + Math.round(Math.abs(ic - iu) * dx) + " km från krönet åt " + fran + "-hållet):<ul style='margin:4px 0;padding-left:18px'>" +
    "<li>Krönet i snittet: " + Math.round(zc) + " m (modellterräng) vid " + Math.round(xs[ic]) + " km. Strömningen går från " + fran + " mot " + (fran === "A" ? "B" : "A") + ".</li>" +
    "<li>Vind tvärs kedjan på krönhöjd: " + f1(Ucr) + " m/s (" + Math.round(Ucr * FJ_KT) + " kt). Uppströms (krönhöjd ±500 m) U = " + f1(U) + " m/s.</li>" +
    "<li>Stabilitet uppströms upp till krön + 1 km: N = " + (N > 0 ? f2(N * 100) + "·10⁻² s⁻¹" : "neutral eller instabil") + "; högre upp (krön +1–3 km): " + (No > 0 ? f2(No * 100) + "·10⁻² s⁻¹" : "neutral") + ".</li>" +
    "<li>Fjällets höjd över lägsta terrängen uppströms (inom 60 km) h = " + Math.round(hM) + " m → Froudetal Fr = U/(N·h) = " + (isFinite(Fr) ? f2(Fr) : "∞") + ".</li>" +
    "<li>Stabilt skikt nära krönhöjd: " + (stabNara ? "ja, " + f1(inv) + " K/km vid ca " + Math.round(invZ / 100) * 100 + " m" : "nej (störst " + f1(inv) + " K/km)") + ". Kritisk nivå: " + (krit !== null ? "ca " + Math.round(krit / 100) * 100 + " m" : "ingen under 6 km") + ".</li>" +
    "<li>Nedåtvind i lä (inom 40 km): " + (wmin < -0.5 ? f1(-wmin) + " m/s" : "obetydlig") + ". Högsta byvinden längs linjen: " + Math.round(by[ib]) + " kt, " + var_ + ".</li></ul>" +
    "<span class='dim' style='font-size:12px'>Läget bestäms först av vad modellen faktiskt gör (nedåtvind och byvindens läge), sedan av Froudetalet: Fr &lt; 0,5 blockering · 0,5–1,6 bergvågor/fallvind (fallvind om det finns ett stabilt skikt nära krönhöjd, stabilare luft nedtill än upptill eller en kritisk nivå) · &gt; 1,6 överströmning. Gränserna är grova tumregler; bedöm alltid snittet själv.</span></div>";

  // 3/12: förutsättningar för fallvindsstorm - ingredienserna en och en (1 = finns, ½ = delvis)
  const ingr = [
    ["Stark vind tvärs fjällen på krönhöjd", Ucr >= 15 ? 1 : Ucr >= 10 ? 0.5 : 0, f1(Ucr) + " m/s (" + Math.round(Ucr * FJ_KT) + " kt) – kring 15 m/s eller mer behövs"],
    ["Stabilt skikt / inversion nära krönhöjd", inv >= 8 ? 1 : inv >= 5 ? 0.5 : 0, "störst " + f1(inv) + " K/km" + (invZ ? " vid ca " + Math.round(invZ / 100) * 100 + " m" : "") + " (≥ 8 K/km räknas som tydligt)"],
    ["Mindre stabilt ovanför, eller en kritisk nivå", (skarm || kritL) ? 1 : (N > 0 && No > 0 && N > 1.15 * No) ? 0.5 : 0, kritL ? "kritisk nivå ca " + Math.round(krit / 100) * 100 + " m" : "N nedtill " + (N > 0 ? f2(N * 100) : "–") + " mot " + (No > 0 ? f2(No * 100) : "–") + " ovanför (·10⁻² s⁻¹)"],
    ["Froudetal nära 1 (övergång möjlig)", Fr >= 0.5 && Fr <= 1.6 ? 1 : (Fr >= 0.35 && Fr <= 2.2) ? 0.5 : 0, "Fr ≈ " + (isFinite(Fr) ? f2(Fr) : "∞")],
    ["Modellen visar nedåtvind och hårdast i lä", iLa && nerLa ? 1 : (iLa || nerLa) ? 0.5 : 0, "nedåtvind " + f1(Math.max(0, -wmin)) + " m/s, byvindsmax " + var_]];
  const poang = ingr.reduce((a, q) => a + q[1], 0), risk = poang >= 4 ? ["Hög", "#dc2626"] : poang >= 2.5 ? ["Måttlig", "#f97316"] : poang >= 1.5 ? ["Viss", "#eab308"] : ["Låg", "#16a34a"];
  const prick = v => "<span style='display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px;background:" + (v >= 1 ? "#16a34a" : v > 0 ? "#eab308" : "#cbd5e1") + "'></span>";
  h += "<div style='margin-top:8px;padding:8px;border:2px solid " + risk[1] + ";border-radius:8px'><b>Förutsättningar för fallvindsstorm: <span style='color:" + risk[1] + "'>" + risk[0] + "</span></b> <span class='dim'>(" + String(poang).replace(".", ",") + " av 5)</span>" +
    "<div style='height:8px;border-radius:4px;background:#e2e8f0;margin:6px 0'><div style='height:8px;border-radius:4px;width:" + (poang / 5 * 100) + "%;background:" + risk[1] + "'></div></div>" +
    ingr.map(q => "<div style='font-size:13px;margin:2px 0'>" + prick(q[1]) + "<b>" + q[0] + "</b> <span class='dim'>– " + q[2] + "</span></div>").join("") +
    "<div class='dim' style='font-size:12px;margin-top:4px'>Grön = finns, gul = delvis, grå = saknas. I tvärsnittet: <span style='background:#fde68a'>&nbsp;gult band&nbsp;</span> = det stabila skiktet uppströms, <span style='color:#7c3aed'>╌╌ lila</span> = kritisk nivå. <a href='#fjLaraD' onclick='fjLaraOppna()'>Läs mer om fallvind, skiktning och kritisk nivå</a></div></div>";
  FJ.ana = { krit: kritL ? krit : null, invZ: inv >= 5 ? invZ : null, inv, ic, iu, sgn };
  return h;
}


// ---------- LÄROTEXT (3/12 Jakob "Kör"): skiktning, hydraulisk teori, fallvind och kritisk nivå ----------
// Interaktiv figur: grundvattenteori (ett skikt under en inversion) över ett fjäll. Dimensionslöst: g = 1, uppströms djup 1,
// hastighet Fr, fjällhöjd M (andel av skiktets tjocklek). Bernoulli + massa: q²/(2h²) + h + b = E. Kritisk fjällhöjd
// Mc = 1 + Fr²/2 − 1,5·Fr^(2/3): över den blir flödet kritiskt på toppen, överkritiskt nedför läsidan och slutar i ett hydrauliskt hopp.
function fjSkikt(Fr, M) {
  const q = Fr, hc = Math.pow(q, 2 / 3), E0 = Fr * Fr / 2 + 1, Mc = E0 - 1.5 * hc, trans = M > Mc, E = trans ? 1.5 * hc + M : E0;
  const b = x => Math.abs(x) < 1 ? M * Math.cos(Math.PI * x / 2) ** 2 : 0;
  const rot = (bb, sup) => { const f = h => q * q / (2 * h * h) + h + bb - E; let lo = sup ? 1e-3 : hc, hi = sup ? hc : E - bb + 1; if (f(lo) * f(hi) > 0) return hc;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; } return (lo + hi) / 2; };
  const xs = [], H = [], B = [];
  let hopp = null;
  for (let x = -3; x <= 4.001; x += 0.05) { const bb = b(x); let h;
    if (!trans) h = rot(bb, Fr > 1);
    else if (x <= 0) { h = rot(bb, false);   // 3/12: uppdämningen syns som ett "steg" (bore) som vandrar uppströms - långt bort är det ostört djup 1
      if (Fr < 1 && x < -1.9) { const f = Math.min(1, Math.max(0, (x + 2.5) / 0.6)), g = f * f * (3 - 2 * f); h = 1 + (h - 1) * g; } }
    else if (x < 1.7) h = rot(bb, true);
    else { if (!hopp) { const h1 = H[H.length - 1], F1 = q / Math.pow(h1, 1.5); hopp = { x, h2: h1 / 2 * (Math.sqrt(1 + 8 * F1 * F1) - 1) }; } h = hopp.h2; }
    xs.push(x); H.push(h); B.push(bb); }
  return { xs, H, B, Mc, trans, q, hc, hopp, hk: trans && Fr < 1 ? fjHK(Fr, M) : null };
}
// 11/12 kväll: Houghton & Kasahara (1968) - slutläget när fjället är högre än den kritiska höjden och inflödet underkritiskt.
// En uppdämningsvåg (bore) går uppströms; bakom den är skiktet djupare (hu) och långsammare (uu) så att flödet blir precis
// kritiskt på krönet. Bore mellan (1, Fr) och (hu, uu): (Fr − c)² = hu(hu + 1)/2, massa ger uu. Krön: uu²/2 + hu = M + 1,5 (uu hu)^(2/3).
// Ger { hu, uu, q = andelen som kommer över × Fr } eller q = 0 (helt blockerat).
function fjHK(Fr, M) {
  const f = hu => { const rel = Math.sqrt(hu * (hu + 1) / 2), c = Fr - rel, uu = c + rel / hu; return uu <= 0 ? null : { hu, uu, q: uu * hu, r: uu * uu / 2 + hu - (M + 1.5 * Math.pow(uu * hu, 2 / 3)) }; };
  let lo = 1 + 1e-9, hi = 1 + 1e-9; const a = f(lo); if (!a || a.r >= 0) return { hu: 1, uu: Fr, q: Fr };
  for (let k = 0; k < 400; k++) { hi += 0.01; const b = f(hi); if (!b) return { hu: hi, uu: 0, q: 0 }; if (b.r >= 0) break; lo = hi; }
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2, b = f(m); if (!b || b.r >= 0) hi = m; else lo = m; }
  return f(lo) || { hu: lo, uu: 0, q: 0 };
}
// 3/12 kväll (Jakob "Kör"): TIDSBEROENDE grundvattenflöde i stället för bara jämviktslösningen. Finita volymer (HLL-flöde,
// hydrostatisk rekonstruktion så att vila över berg är i balans), g = 1, ostört djup 1. Inflöde (vänster): genomsläpplig rand
// (11/12, se fjSimL; vid överkritiskt inflöde fast djup och genomströmning), utflöde fritt. Ändras reglagen fortsätter beräkningen från nuvarande läge:
// uppdämningen vandrar uppströms, fallvind och hopp byggs upp, och i energidiagrammet lämnar punkten kurvan (lokal
// genomströmning ≠ uppströms) och går tillbaka när flödet blivit stabilt. Tiden är dimensionslös och uppsnabbad.
const FJS = { x0: -8, x1: 10, dx: 0.05, vx0: -6, vx1: 5, kor: false, paus: false, fg: "fart", ex: "E", t: 0, spar: [] };
function fjSimBerg(M) { const n = FJS.N; for (let i = 0; i < n; i++) { const x = FJS.x[i]; FJS.b[i] = Math.abs(x) < 1 ? M * Math.cos(Math.PI * x / 2) ** 2 : 0; } }
function fjSimStart(Fr, M, ostort) {
  const n = Math.round((FJS.x1 - FJS.x0) / FJS.dx); FJS.N = n; FJS.x = new Float64Array(n); FJS.b = new Float64Array(n); FJS.h = new Float64Array(n); FJS.q = new Float64Array(n);
  for (let i = 0; i < n; i++) FJS.x[i] = FJS.x0 + (i + 0.5) * FJS.dx;
  FJS.Fr = Fr; FJS.M = M; fjSimBerg(M); FJS.t = 0; FJS.spar = [];
  for (let i = 0; i < n; i++) { FJS.h[i] = Math.max(0.05, 1 - (ostort ? 0 : 0)); FJS.q[i] = Fr; }
  if (!ostort) { for (let k = 0; k < 6000; k++) fjSimSteg(); FJS.t = 0; }   // starta i jämvikt
}
// Andra ordningen: MUSCL-rekonstruktion (begränsade lutningar i h, yta η = h + b och fart u) + Audusse hydrostatisk rekonstruktion
// med cellkällterm (brunnsbalanserad: sjö i vila förblir i vila), tidsstegning med SSP-Runge–Kutta 2 (Heun). g′ = 1.
function fjSimL(h, q, dh, dq) {
  const n = FJS.N, b = FJS.b, Fr = FJS.Fr, G = 2, m = n + 2 * G;
  // utökade fält med två spökceller i varje ände: inflöde vänster (fast genomströmning), fritt utflöde höger
  const H = new Float64Array(m), E = new Float64Array(m), U = new Float64Array(m);
  // 11/12 kväll (Jakob "Kör"): GENOMSLÄPPLIG inflödesrand vid underkritiskt inflöde. Förut hölls genomströmningen q = Fr fast;
  // när uppdämningen (boren) nådde randen tvingades hela flödet över fjället och slutläget blev fel (för djupt uppströms,
  // för stark fallvind, aldrig blockering). Nu: inkommande Riemann-invariant u + 2c = Fr + 2 från det ostörda läget långt
  // uppströms, utgående u − 2c från första cellen. Boren lämnar området och slutläget blir Houghton & Kasaharas.
  let hin = 1, qin = Fr;
  if (Fr < 1) { const Rp = Fr + 2, Rm = q[0] / Math.max(h[0], 1e-6) - 2 * Math.sqrt(Math.max(h[0], 1e-6)), c = Math.max(0.05, (Rp - Rm) / 4), u = (Rp + Rm) / 2; hin = c * c; qin = u * hin; }
  for (let j = 0; j < m; j++) { const i = j - G;
    let hh, qq, bb;
    if (i < 0) { hh = hin; qq = qin; bb = b[0]; } else if (i >= n) { hh = h[n - 1]; qq = q[n - 1]; bb = b[n - 1]; } else { hh = h[i]; qq = q[i]; bb = b[i]; }
    H[j] = hh; E[j] = hh + bb; U[j] = qq / Math.max(hh, 1e-6); }
  const lim = (a_, c) => { const t = 1.3; if (a_ * c <= 0) return 0; const s_ = Math.sign(a_); return s_ * Math.min(t * Math.abs(a_), t * Math.abs(c), 0.5 * Math.abs(a_ + c)); };
  // kantvärden per cell: L = vänsterkant (i−½+), R = högerkant (i+½−)
  const hL = new Float64Array(m), hR = new Float64Array(m), eL = new Float64Array(m), eR = new Float64Array(m), uL = new Float64Array(m), uR = new Float64Array(m);
  for (let j = 1; j < m - 1; j++) {
    const sh = lim(H[j] - H[j - 1], H[j + 1] - H[j]), se = lim(E[j] - E[j - 1], E[j + 1] - E[j]), su = lim(U[j] - U[j - 1], U[j + 1] - U[j]);
    hL[j] = Math.max(1e-6, H[j] - sh / 2); hR[j] = Math.max(1e-6, H[j] + sh / 2); eL[j] = E[j] - se / 2; eR[j] = E[j] + se / 2; uL[j] = U[j] - su / 2; uR[j] = U[j] + su / 2;
  }
  hL[0] = hR[0] = H[0]; eL[0] = eR[0] = E[0]; uL[0] = uR[0] = U[0]; hL[m - 1] = hR[m - 1] = H[m - 1]; eL[m - 1] = eR[m - 1] = E[m - 1]; uL[m - 1] = uR[m - 1] = U[m - 1];
  const F0 = new Float64Array(n + 1), F1 = new Float64Array(n + 1), SL = new Float64Array(n + 1), SR = new Float64Array(n + 1);
  let smax = 1e-6;
  for (let k = 0; k <= n; k++) {
    const jl = k - 1 + G, jr = k + G;   // gränsen mellan cell jl (dess högerkant) och cell jr (dess vänsterkant)
    const hl = hR[jl], bl = eR[jl] - hR[jl], ul = uR[jl], hr = hL[jr], br = eL[jr] - hL[jr], ur = uL[jr];
    const bm = Math.max(bl, br), hls = Math.max(0, hl + bl - bm), hrs = Math.max(0, hr + br - bm);
    const cl = Math.sqrt(hls), cr = Math.sqrt(hrs), sl = Math.min(ul - cl, ur - cr), sr = Math.max(ul + cl, ur + cr);
    smax = Math.max(smax, Math.abs(sl), Math.abs(sr));
    const fl0 = hls * ul, fl1 = hls * ul * ul + hls * hls / 2, fr0 = hrs * ur, fr1 = hrs * ur * ur + hrs * hrs / 2;
    if (sl >= 0) { F0[k] = fl0; F1[k] = fl1; } else if (sr <= 0) { F0[k] = fr0; F1[k] = fr1; }
    else { F0[k] = (sr * fl0 - sl * fr0 + sl * sr * (hrs - hls)) / (sr - sl); F1[k] = (sr * fl1 - sl * fr1 + sl * sr * (hrs * ur - hls * ul)) / (sr - sl); }
    SL[k] = (hl * hl - hls * hls) / 2; SR[k] = (hr * hr - hrs * hrs) / 2;
  }
  for (let i = 0; i < n; i++) { const j = i + G, bLi = eL[j] - hL[j], bRi = eR[j] - hR[j], sc = (hL[j] + hR[j]) / 2 * (bLi - bRi);
    dh[i] = -(F0[i + 1] - F0[i]) / FJS.dx; dq[i] = -((F1[i + 1] + SL[i + 1]) - (F1[i] + SR[i]) - sc) / FJS.dx; }
  return smax;
}
function fjSimSteg() {
  const n = FJS.N, h = FJS.h, q = FJS.q, dh = new Float64Array(n), dq = new Float64Array(n);
  const smax = fjSimL(h, q, dh, dq), dt = 0.4 * FJS.dx / smax;
  const h1 = new Float64Array(n), q1 = new Float64Array(n);
  for (let i = 0; i < n; i++) { h1[i] = Math.max(1e-4, h[i] + dt * dh[i]); q1[i] = q[i] + dt * dq[i]; }
  fjSimL(h1, q1, dh, dq);
  for (let i = 0; i < n; i++) { h[i] = Math.max(1e-4, 0.5 * (h[i] + h1[i] + dt * dh[i])); q[i] = 0.5 * (q[i] + q1[i] + dt * dq[i]); }
  FJS.t += dt;
}
function fjSimLoop() {
  if (!FJS.kor) return; if (FJS.paus) { FJS.kor = false; return; } const d = $("fjLaraD"); if (!d || !d.open || !fjPa()) { FJS.kor = false; return; }
  const n = +($("fjLaraTempo") ? $("fjLaraTempo").value : 4); for (let k = 0; k < n; k++) fjSimSteg();
  fjLaraFigur(); requestAnimationFrame(fjSimLoop);
}
function fjSimKor() { if (FJS.paus) { fjLaraFigur(); return; } if (!FJS.kor) { FJS.kor = true; requestAnimationFrame(fjSimLoop); } }
function fjLaraFigur() {
  if (!FJS.N) return;
  const Fr = FJS.Fr, M = FJS.M, S = fjSkikt(Fr, M), W = 800, PW = 680, fg = FJS.fg, Hh = fg === "bada" ? 310 : 276, n = FJS.N, i0 = Math.round((FJS.vx0 - FJS.x0) / FJS.dx), i1 = Math.round((FJS.vx1 - FJS.x0) / FJS.dx);
  // energinivå (g′ = 1): överkantens höjd + fart²/2 – samma för alla luftdelar i en kolumn
  const eN = i => FJS.b[i] + FJS.h[i] + 0.5 * Math.pow(FJS.q[i] / FJS.h[i], 2);
  let top = 0; for (let i = i0; i < i1; i++) top = Math.max(top, FJS.h[i] + FJS.b[i], eN(i)); top = Math.max(1.6, top) * 1.1;
  const X = x => 20 + (x - FJS.vx0) / (FJS.vx1 - FJS.vx0) * (PW - 40), yG = fg === "bada" ? Hh - 80 : Hh - 46, Y = y => yG - y / top * (yG - 44);
  // 3/12: kontinuerlig färg efter farten högerut jämfört med ostört inflöde (hela kolumnen har samma fart i grundvattenteorin)
  const FS = [[0, [30, 64, 175]], [0.5, [59, 130, 246]], [0.85, [191, 219, 254]], [1, [241, 245, 249]], [1.3, [253, 224, 71]], [1.8, [249, 115, 22]], [2.5, [220, 38, 38]], [3.5, [126, 34, 206]]];
  const farg = r => { let k = 0; while (k < FS.length - 2 && r > FS[k + 1][0]) k++; const [a, ca] = FS[k], [b_, cb] = FS[k + 1], t = Math.max(0, Math.min(1, (r - a) / (b_ - a)));
    return "rgb(" + ca.map((v, j) => Math.round(v + (cb[j] - v) * t)).join(",") + ")"; };
  // lokalt Froudetal u/√h (g' = 1, ostört h = 1): blått underkritiskt, vitt kritiskt, rött överkritiskt – samma färger som grenarna i energikurvan
  const FF = [[0, [30, 64, 175]], [0.5, [96, 165, 250]], [0.9, [219, 234, 254]], [1, [255, 255, 255]], [1.1, [254, 202, 202]], [1.6, [248, 113, 113]], [2.5, [220, 38, 38]], [4, [127, 29, 29]]];
  const fargF = r => { let k = 0; while (k < FF.length - 2 && r > FF[k + 1][0]) k++; const [a, ca] = FF[k], [b_, cb] = FF[k + 1], t = Math.max(0, Math.min(1, (r - a) / (b_ - a)));
    return "rgb(" + ca.map((v, j) => Math.round(v + (cb[j] - v) * t)).join(",") + ")"; };
  const frL = i => FJS.q[i] / FJS.h[i] / Math.sqrt(FJS.h[i]);
  let s = "<svg viewBox='0 0 " + W + " " + Hh + "' style='width:100%;max-width:820px;display:block;background:#f8fafc;border-radius:8px' role='img' aria-label='Skikt över fjäll'>";
  for (let i = i0; i < i1; i += 1) { const j = Math.min(i + 1, i1), c = fg === "fr" ? fargF(frL(i)) : farg((FJS.q[i] / FJS.h[i]) / Fr);
    s += "<polygon points='" + [[FJS.x[i], FJS.b[i]], [FJS.x[j], FJS.b[j]], [FJS.x[j], FJS.b[j] + FJS.h[j]], [FJS.x[i], FJS.b[i] + FJS.h[i]]].map(([x, y]) => X(x).toFixed(1) + "," + Y(y).toFixed(1)).join(" ") + "' fill='" + c + "' stroke='" + c + "' stroke-width='1.2'/>"; }
  let lin = ""; for (let i = i0; i < i1; i++) lin += (lin ? " " : "") + X(FJS.x[i]).toFixed(1) + "," + Y(FJS.b[i] + FJS.h[i]).toFixed(1);
  s += "<polyline points='" + lin + "' fill='none' stroke='#1e3a8a' stroke-width='2.5'/>";
  s += "<line x1='" + X(FJS.vx0) + "' x2='" + X(FJS.vx1) + "' y1='" + Y(1) + "' y2='" + Y(1) + "' stroke='#1e3a8a' stroke-width='1' stroke-dasharray='5 4' opacity='0.6'/><text x='" + (X(FJS.vx0) + 4) + "' y='" + (Y(1) - 4) + "' font-size='10' fill='#1e3a8a'>ostörd höjd uppströms</text>";
  // 2/ energilinjen: vågrät där flödet är stabilt och energin bevaras, faller i hoppet (turbulens)
  { let el = ""; for (let i = i0; i < i1; i++) el += (el ? " " : "") + X(FJS.x[i]).toFixed(1) + "," + Y(eN(i)).toFixed(1);
    s += "<polyline points='" + el + "' fill='none' stroke='#ea580c' stroke-width='1.6' stroke-dasharray='7 4'/><text x='" + (X(FJS.vx0) + 4) + "' y='" + (Y(eN(i0)) - 4) + "' font-size='10' fill='#ea580c'>total energihöjd H = överkant + fart²/2g′ – vågrät i stabilt flöde</text>"; }
  let bg = ""; for (let i = i0; i < i1; i++) bg += " " + X(FJS.x[i]).toFixed(1) + "," + Y(FJS.b[i]).toFixed(1);
  s += "<polygon points='" + X(FJS.vx0) + "," + Y(0) + bg + " " + X(FJS.vx1) + "," + Y(0) + "' fill='#78716c'/>";
  // stabilt? största avvikelse i genomströmning inom visat område
  // stabilt = genomströmningen lika i hela området runt fjället (−2,5 … +3). Uppströms kan en uppdämningsvåg fortfarande vandra bort.
  const ia = Math.round((-3 - FJS.x0) / FJS.dx), ib = Math.round((1 - FJS.x0) / FJS.dx), ik = Math.round((0 - FJS.x0) / FJS.dx), qk = FJS.q[ik];
  // stabilt = skiktet uppströms och över fjället (−3 … +1) har inte ändrats märkbart under en tidsenhet (hoppet i lä kan driva vidare nedströms) (jämförs mot en sparad kopia)
  if (!FJS.ref || FJS.t < FJS.tRef || FJS.t - FJS.tRef > 1) { if (FJS.ref && FJS.t > FJS.tRef) { let d = 0; for (let i = ia; i < ib; i++) d = Math.max(d, Math.abs(FJS.h[i] - FJS.ref[i])); FJS.stabil = d < 0.004; }
    FJS.ref = Float64Array.from(FJS.h); FJS.tRef = FJS.t; }
  const stabil = !!FJS.stabil;
  s += "<text x='26' y='16' font-size='11' fill='#1e3a8a'>━ inversion (skiktets överkant)</text><text x='" + (W - 24) + "' y='16' font-size='11' text-anchor='end' fill='" + (stabil ? "#16a34a" : "#dc2626") + "'>" + (stabil ? "stabilt flöde – kurvan gäller" : "i omställning – genomströmningen varierar") + " · tid " + FJS.t.toFixed(1).replace(".", ",") + "</text>";
  const xp = +$("fjLaraX").value, ip = Math.max(0, Math.min(n - 1, Math.round((xp - FJS.x0) / FJS.dx)));
  // vid lila linjen jämfört med vänsterkanten: tak, mark och tjocklek – visar att tjockleken ändras mer än marken när taket sjunker
  { const f = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2).replace(".", ","), dT = FJS.b[ip] + FJS.h[ip] - FJS.b[i0] - FJS.h[i0], dM = FJS.b[ip] - FJS.b[i0], dH = FJS.h[ip] - FJS.h[i0];
    s += "<text x='26' y='32' font-size='11' fill='#334155'>Vid lila linjen jämfört med vänsterkanten: <tspan font-weight='700' fill='" + (dT < -0.005 ? "#dc2626" : dT > 0.005 ? "#16a34a" : "#334155") + "'>tak " + f(dT) + "</tspan> · mark " + f(dM) + " · <tspan font-weight='700'>tjocklek " + f(dH) + "</tspan></text>"; }
  // båda: fart i luften + ett band under marken med lokalt Froudetal
  if (fg === "bada") { const y0 = yG + 6;     for (let i = i0; i < i1; i++) { const c = fargF(frL(i)); s += "<rect x='" + X(FJS.x[i]).toFixed(1) + "' y='" + y0 + "' width='" + (X(FJS.x[i] + FJS.dx) - X(FJS.x[i]) + 0.6).toFixed(1) + "' height='12' fill='" + c + "'/>"; }
    s += "<rect x='" + X(FJS.vx0) + "' y='" + y0 + "' width='" + (X(FJS.vx1) - X(FJS.vx0)) + "' height='12' fill='none' stroke='#94a3b8' stroke-width='0.6'/><text x='" + (X(FJS.vx0) + 4) + "' y='" + (y0 + 9) + "' font-size='9' fill='#1e293b'>Froudetal lokalt</text>"; }
  const leg = (ly, txt, f, v) => { const lx = PW - 250; s += "<text x='" + (lx - 6) + "' y='" + (ly + 8) + "' font-size='10' text-anchor='end' fill='#475569'>" + txt + "</text>";
    v.forEach((w, k) => { s += "<rect x='" + (lx + k * 28) + "' y='" + ly + "' width='28' height='10' fill='" + f(w) + "' stroke='#cbd5e1' stroke-width='0.5'/><text x='" + (lx + k * 28 + 14) + "' y='" + (ly - 2) + "' font-size='9' text-anchor='middle' fill='#475569'>" + String(w).replace(".", ",") + "</text>"; }); };
  const vF = [0.25, 0.5, 0.85, 1, 1.3, 1.8, 2.5, 3.5], vR = [0.25, 0.5, 0.9, 1, 1.1, 1.6, 2.5, 4];
  if (fg === "fart") leg(Hh - 16, "fart högerut × ostört:", farg, vF);
  else if (fg === "fr") leg(Hh - 16, "lokalt Froudetal:", fargF, vR);
  else { leg(Hh - 44, "luften – fart högerut × ostört:", farg, vF); leg(Hh - 16, "bandet – lokalt Froudetal:", fargF, vR); }
    // stapel: energin vid den lila linjen uppdelad i lägesenergi (överkantens höjd) och rörelseenergi (fart²/2g′)
  { const bx = PW + 18, bw = 34, eta = FJS.b[ip] + FJS.h[ip], ek = eN(ip) - eta, e0 = eN(i0);
    s += "<line x1='" + (PW + 4) + "' x2='" + (PW + 4) + "' y1='24' y2='" + yG + "' stroke='#e2e8f0'/>";
    s += "<rect x='" + bx + "' y='" + Y(eta) + "' width='" + bw + "' height='" + (Y(0) - Y(eta)) + "' fill='#60a5fa'/><rect x='" + bx + "' y='" + Y(eta + ek) + "' width='" + bw + "' height='" + (Y(eta) - Y(eta + ek)) + "' fill='#fb923c'/>";
    s += "<line x1='" + (bx - 6) + "' x2='" + (bx + bw + 6) + "' y1='" + Y(e0) + "' y2='" + Y(e0) + "' stroke='#ea580c' stroke-dasharray='4 3'/><text x='" + (bx + bw + 8) + "' y='" + (Y(e0) - 2) + "' font-size='9' fill='#ea580c'>energi</text><text x='" + (bx + bw + 8) + "' y='" + (Y(e0) + 8) + "' font-size='9' fill='#ea580c'>till vänster</text>";
    s += "<text x='" + (bx + bw / 2) + "' y='" + Math.min(Y(eta) - 3 > Y(eta + ek) + 9 ? (Y(eta) + Y(eta + ek)) / 2 + 3 : -99, 9999) + "' font-size='9' text-anchor='middle' fill='#7c2d12'>rörelse</text><text x='" + (bx + bw / 2) + "' y='" + ((Y(eta) + Y(0)) / 2 + 3) + "' font-size='9' text-anchor='middle' fill='#1e3a8a'>läge</text>";
    s += "<text x='" + (bx + bw / 2) + "' y='" + (yG + 12) + "' font-size='9' text-anchor='middle' fill='#7c3aed'>vid lila</text><text x='" + (bx + bw / 2) + "' y='" + (yG + 22) + "' font-size='9' text-anchor='middle' fill='#7c3aed'>linjen</text>"; }
s += "<line x1='" + X(xp) + "' x2='" + X(xp) + "' y1='40' y2='" + (fg === "bada" ? yG + 18 : yG) + "' stroke='#7c3aed' stroke-width='2'/><circle cx='" + X(xp) + "' cy='" + Y(FJS.b[ip] + FJS.h[ip]) + "' r='5' fill='#7c3aed'/></svg>";
  const uMax = Math.max(...Array.from({ length: i1 - i0 }, (_, k) => FJS.q[i0 + k] / FJS.h[i0 + k] / Fr));
  let typ;
  if (S.trans) typ = "<b style='color:#dc2626'>Mot övergång – fallvind och hydrauliskt hopp.</b> Fjället är högre än den kritiska höjden (" + S.Mc.toFixed(2).replace(".", ",") + "). När flödet har stabiliserats är det kritiskt (Fr = 1) på toppen och överkritiskt nedför läsidan: skiktet blir allt tunnare och vinden allt starkare ända ner, sedan ett hydrauliskt hopp med kraftig turbulens. Uppströms dämmer luften upp – skiktet blir tjockare än den ostörda höjden (streckad linje) och uppdämningen vandrar uppströms." ;
  else if (Fr < 1) typ = "<b>Underkritiskt (Fr &lt; 1).</b> Skiktet tunnas över toppen och vinden är starkast just där; på läsidan tjocknar skiktet igen och vinden avtar. Höj fjället eller sänk Fr tills det slår över.";
  else typ = "<b>Överkritiskt (Fr &gt; 1).</b> Skiktet tjocknar över toppen och vinden är svagast där; den tar fart igen på läsidan.";
  // 11/12 kväll: hur mycket av det ostörda flödet som kommer över krönet (resten däms upp uppströms), och vad teorin ger till slut
  const pc = v => Math.round(Math.max(0, v) * 100) + " %";
  const over = Fr < 1 ? " <b>Över fjället just nu: " + pc(qk / Fr) + " av det ostörda flödet</b>" + (S.hk ? " (teorins slutläge, Houghton &amp; Kasahara: " + (S.hk.q <= 0 ? "helt blockerat" : pc(S.hk.q / Fr) + ", uppströmsdjup " + S.hk.hu.toFixed(2).replace(".", ",")) + "). Resten däms upp – uppdämningsvågen vandrar uppströms ut ur bilden." : ".") : "";
  $("fjLaraFig").innerHTML = s + "<div style='font-size:13px;margin-top:4px'>" + typ + " Störst vind just nu: " + uMax.toFixed(1).replace(".", ",") + " × uppströms." + over + "</div>";
  fjLaraEnergi(Fr, ip, stabil, qk);
}
// Specifika energikurvan för uppströms genomströmning q = Fr: E(h) = h + q²/(2h²). Punkten = lokalt läge (h, h + u²/2) med den
// lokala hastigheten - under omställning är genomströmningen en annan än q och punkten ligger då utanför kurvan.
function fjLaraEnergi(Fr, ip, stabil, qk) {
  const ex = FJS.ex, IM = ex === "M", q = qk, q0 = Fr, hc = Math.pow(q, 2 / 3), W = 680, H = 300, m = { v: 50, h: 20, o: 16, n: 34 };
  // M-läge: impuls (tryckkraft + rörelsemängdsflöde) M = q²/h + h²/2 – bevaras i ett hopp på plan mark, inte över fjället
  const Ef = IM ? (h => q * q / h + h * h / 2) : (h => h + q * q / (2 * h * h)), Emin = IM ? 1.5 * hc * hc : 1.5 * hc;
  const h = FJS.h[ip], u = FJS.q[ip] / h, e = IM ? FJS.q[ip] * u + h * h / 2 : h + u * u / 2, bp = FJS.b[ip], o = ex === "H" ? bp : 0, bk = FJS.M;
  // E = energihöjd från marken (kurvan står still, lodlinjen flyttar sig); H = från fast nivå = E + markhöjd (lodlinjen står still, kurvan glider)
  FJS.spar.push([h + u * u / 2, h, bp, FJS.q[ip] * u + h * h / 2]); if (FJS.spar.length > 400) FJS.spar.shift();
  const hmax = Math.max(2.2, h * 1.2), hmin = Math.max(0.05, Math.min(hc * 0.4, h * 0.8)), Emax = (ex === "H" ? Math.max(2.5, (e + o) * 1.35, Emin + bk + 0.8) : IM ? Math.max(2.5, e * 1.3, Emin * 2) : Math.max(Ef(hmin), 2.5, e * 1.1)) * 1.02;   // H: fast skala så att lodlinjen verkligen står still
  const X0 = x => m.v + x / Emax * (W - m.v - m.h), X = x => X0(x + o), Y = y => H - m.n - y / hmax * (H - m.o - m.n);
  let s = "<svg viewBox='0 0 " + W + " " + H + "' style='width:100%;max-width:720px;display:block;background:#f8fafc;border-radius:8px;margin-top:8px' role='img' aria-label='Specifika energikurvan'>";
  s += "<rect x='" + m.v + "' y='" + m.o + "' width='" + Math.max(0, X(Emin) - m.v) + "' height='" + (H - m.o - m.n) + "' fill='#f1f5f9'/><text x='" + (m.v + 6) + "' y='" + (m.o + 14) + "' font-size='11' fill='#64748b'>" + (IM ? "ingen lösning – för liten impuls" : "ingen lösning – för lite energi") + "</text>";
  for (let v = 0.5; v < Emax; v += 0.5) s += "<line x1='" + X0(v) + "' x2='" + X0(v) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#e2e8f0'/><text x='" + X0(v) + "' y='" + (H - m.n + 13) + "' font-size='10' text-anchor='middle' fill='#475569'>" + v.toFixed(1).replace(".", ",") + "</text>";
  for (let v = 0.5; v < hmax; v += 0.5) s += "<line x1='" + m.v + "' x2='" + (W - m.h) + "' y1='" + Y(v) + "' y2='" + Y(v) + "' stroke='#e2e8f0'/><text x='" + (m.v - 5) + "' y='" + (Y(v) + 3) + "' font-size='10' text-anchor='end' fill='#475569'>" + v.toFixed(1).replace(".", ",") + "</text>";
  const kurva = (a, b, f) => { const p = []; for (let i = 0; i <= 80; i++) { const hh = a + (b - a) * i / 80, ee = Ef(hh); if (ee + o <= Emax) p.push(X(ee).toFixed(1) + "," + Y(hh).toFixed(1)); } return "<polyline points='" + p.join(" ") + "' fill='none' stroke='" + f + "' stroke-width='2.5'/>"; };
  if (Math.abs(q0 - q) > 0.01 * q0) { const E0f = IM ? (hh => q0 * q0 / hh + hh * hh / 2) : (hh => hh + q0 * q0 / (2 * hh * hh)), pp = []; for (let i = 0; i <= 80; i++) { const hh = hmin + (hmax - hmin) * i / 80, ee = E0f(hh); if (ee + o <= Emax) pp.push(X(ee).toFixed(1) + "," + Y(hh).toFixed(1)); }
    s += "<polyline points='" + pp.join(" ") + "' fill='none' stroke='#94a3b8' stroke-width='1.5' stroke-dasharray='6 4'/>"; }
  // H-läge: kurvan på krönet som spöke – når dess spets lodlinjen kan flödet byta gren
  if (ex === "H" && Math.abs(bp - bk) > 0.01) { const pg = []; for (let i = 0; i <= 80; i++) { const hh = hmin + (hmax - hmin) * i / 80, ee = Ef(hh) + bk; if (ee <= Emax) pg.push(X0(ee).toFixed(1) + "," + Y(hh).toFixed(1)); }
    s += "<polyline points='" + pg.join(" ") + "' fill='none' stroke='#f59e0b' stroke-width='1.5' stroke-dasharray='3 3' opacity='0.8'/><text x='" + (X0(Emin + bk) + 6) + "' y='" + (Y(hc) + 18) + "' font-size='10' fill='#b45309'>kurvan på krönet</text>"; }
  s += kurva(hmin, hc, "#dc2626") + kurva(hc, hmax, "#2563eb");
  s += "<circle cx='" + X(Emin) + "' cy='" + Y(hc) + "' r='5' fill='#f59e0b'/><text x='" + (X(Emin) + 8) + "' y='" + (Y(hc) + 4) + "' font-size='11' fill='#b45309'>kritiskt, Fr = 1</text>";
  // spåret i tiden (äldre = blekare)
  const sp = FJS.spar, sx = a_ => IM ? a_[3] : a_[0] + (ex === "H" ? a_[2] : 0); for (let k = 1; k < sp.length; k++) s += "<line x1='" + X0(sx(sp[k - 1])).toFixed(1) + "' y1='" + Y(sp[k - 1][1]).toFixed(1) + "' x2='" + X0(sx(sp[k])).toFixed(1) + "' y2='" + Y(sp[k][1]).toFixed(1) + "' stroke='#7c3aed' stroke-width='1.5' opacity='" + (0.1 + 0.6 * k / sp.length).toFixed(2) + "'/>";
  s += "<line x1='" + X(e) + "' x2='" + X(e) + "' y1='" + m.o + "' y2='" + (H - m.n) + "' stroke='#7c3aed' stroke-width='1' opacity='0.5'/><circle cx='" + X(e) + "' cy='" + Y(h) + "' r='7' fill='" + (stabil ? "#7c3aed" : "#dc2626") + "' stroke='#fff' stroke-width='2'/>";
  const ly = Y(hmax * 0.55);
  s += "<text x='" + (W - m.h - 4) + "' y='" + ly + "' font-size='11' text-anchor='end' fill='#2563eb'>━ underkritisk gren (Fr &lt; 1: tjockare och långsammare än i spetsen)</text><text x='" + (W - m.h - 4) + "' y='" + (ly + 16) + "' font-size='11' text-anchor='end' fill='#dc2626'>━ överkritisk gren (Fr &gt; 1: tunnare och snabbare än i spetsen)</text><text x='" + (W - m.h - 4) + "' y='" + (ly + 32) + "' font-size='11' text-anchor='end' fill='#7c3aed'>━ punktens väg i tiden</text>" + (Math.abs(q0 - q) > 0.01 * q0 ? "<text x='" + (W - m.h - 4) + "' y='" + (ly + 48) + "' font-size='11' text-anchor='end' fill='#64748b'>╌ kurvan för ostört inflöde</text>" : "");
  s += "<text x='" + ((m.v + W - m.h) / 2) + "' y='" + (H - 6) + "' font-size='11' text-anchor='middle' fill='#475569'>" + (IM ? "impuls M = fart² × tjocklek + tjocklek²/2 (rörelsemängdsflöde + tryckkraft) – bevaras i hoppet, inte över fjället" : ex === "H" ? "total energihöjd H = markhöjd + tjocklek + fart²/2g′ (från fast nivå) – kurvan flyttas med markhöjden vid lila linjen" : "energihöjd från marken E = tjocklek + fart²/2g′ – kurvan för genomströmningen över krönet just nu") + "</text><text x='" + (m.v - 40) + "' y='" + (m.o - 4) + "' font-size='11' fill='#475569'>skiktets tjocklek h</text></svg>";
  const x = FJS.x[ip], var_ = x < -1 ? "uppströms" : x < -0.1 ? "på väg upp" : x <= 0.1 ? "på krönet" : x < 1 ? "nedför läsidan" : "i lä", Fl = Math.abs(u) / Math.sqrt(h);
  $("fjLaraE").innerHTML = s + "<div style='font-size:13px;margin-top:4px'><b>Där du följer luften (" + var_ + "):</b> tjocklek " + h.toFixed(2).replace(".", ",") + ", vind " + (u / Fr).toFixed(2).replace(".", ",") + " × uppströms, lokal genomströmning " + (FJS.q[ip] / Fr).toFixed(2).replace(".", ",") + " × uppströms, lokalt Froudetal " + Fl.toFixed(2).replace(".", ",") + " → " +
    (Fl > 1.02 ? "<b style='color:#dc2626'>överkritiskt</b>" : Fl < 0.98 ? "<b style='color:#2563eb'>underkritiskt</b>" : "<b style='color:#b45309'>kritiskt</b>") + (stabil ? ". Flödet runt fjället är stabilt – punkten ligger på kurvan." + (Math.abs(q0 - q) > 0.03 * q0 ? " Fjället stryper flödet: över krönet går bara " + (q / q0).toFixed(2).replace(".", ",") + " av det ostörda inflödet – resten bygger upp uppdämningen, som vandrar vidare uppströms." : "") : ". <b style='color:#dc2626'>Flödet ställer om sig</b> – genomströmningen här är inte densamma som över krönet, därför ligger punkten utanför kurvan. Den går tillbaka när omställningen runt fjället är klar.") + "</div>";
}
function fjLaraOppna() { const d = $("fjLaraD"); if (d) { d.open = true; fjLara(); setTimeout(() => d.scrollIntoView({ behavior: "smooth", block: "start" }), 50); } }
function fjLara() {
  const box = $("fjLara"); if (!box || box.dataset.klar) return; box.dataset.klar = "1";
  box.innerHTML = `
  <p><b>Vad styr?</b> Tre saker uppströms: hur hårt det blåser tvärs fjällen (<i>U</i>), hur stabil luften är (<i>N</i> – syns som hur tätt isentroperna ligger i tvärsnittet) och hur högt fjället reser sig över terrängen uppströms (<i>h</i>). De vägs ihop i <b>Froudetalet Fr = U/(N·h)</b>: vindens fart jämfört med hur fort en tyngdvåg kan gå i den stabila luften. <b>Utan stabilitet inget lågt Froudetal:</b> är luften omblandad (neutral) blir N = 0 och Fr går mot oändligheten – då finns ingen tyngdvåg som kan hålla emot och luften strömmar fritt över. Det är stabiliteten som gör det möjligt för Fr att bli lågt, så att luften kan dämmas upp, blockeras eller slå över i fallvind. Samma sak som när vatten rinner över en sten i en bäck – där lugnt, strömmande vatten kan slå över i forsande vatten och ett vattensprång.</p>
  <p><b>Prova själv.</b> Ett stabilt luftskikt under en inversion strömmar över ett fjäll. Dra i reglagen eller välj ett läge. Reglagets Froudetal är <i>skiktets</i>: vinden delad med farten hos en våg på inversionen, Fr = U/√(g′·H) där H är skiktets tjocklek – inte samma tal som lägesanalysens Fr = U/(N·h) ovan, som bygger på fjällets höjd och gäller luft som är stabil hela vägen upp. Fjällhöjden anges som andel av skiktets tjocklek. <b>Tänk dig figuren som vatten i en kanal</b> – den kalla luften under inversionen beter sig likadant, bara med svagare tyngdkraft (g′).</p>
  <p class="dim" style="font-size:13px"><b>Så tänker modellen i figuren:</b> luften ses som ett stort antal <b>lodräta kolumner</b> som färdas högerut. Varje kolumn <b>står kvar upprätt</b> hela vägen – den lutar inte och vrids inte. Inne i en kolumn går luften <b>lika fort på alla höjder</b>, från marken upp till inversionen. Det enda som ändras när kolumnen passerar fjället är <b>hur tjock den är</b> och <b>hur fort den rör sig högerut</b>. Därför räcker en färg per kolumn. Det hänger ihop: lika mycket luft ska passera varje punkt, så när kolumnen pressas ihop till ett tunnt skikt måste den gå fortare (tjocklek × fart = genomströmning). I verkligheten bromsar friktionen nära marken och vinden ändras med höjden – därför ser de riktiga tvärsnitten ovan mer komplicerade ut. Figuren visar mekanismen, inte hela verkligheten. Formlerna, energikurvan och den vågräta energilinjen beskriver dessutom ett <b>idealiserat stabilt flöde</b>; under omställningen (röd text i figuren) gäller de bara ungefär.</p>
  <p class="dim" style="font-size:13px"><b>Varifrån kommer energin?</b> Allt nedan gäller det <b>idealiserade fallet med stabilt flöde</b> – när omställningen är över och flödet ser likadant ut från minut till minut (grön text i figuren). Då är <b>den totala energin densamma i hela flödet</b>, uppströms, över krönet och nedströms (fram till ett hopp). För varje luftdel gäller: <b>fart²/2 + g′ · (takets höjd) = konstant</b>, där taket är skiktets överkant. Det är <i>takets</i> höjd som räknas, inte luftdelens egen. En luftdel nära marken har låg lägesenergi men mycket luft ovanför sig – högt tryck. Lyfts den av fjället samtidigt som kolumnen tunnas, minskar trycket ovanför den lika mycket som lägesenergin ökar. Lägesenergi och tryck byter med varandra, och summan blir densamma i hela kolumnen – därför går hela kolumnen lika fort, och därför är det bara taket som avgör. När luften ska över fjället måste energi gå över från en form till en annan, och det finns två fall:</p>
  <ul class="dim" style="font-size:13px;margin-top:0">
  <li><b>Fall 1 – rörelseenergi blir lägesenergi (överkritiskt, Fr &gt; 1).</b> Det enklaste fallet, som en boll som rullar upp för en backe och tappar fart. Kolumnen bromsas över krönet, rörelseenergin går åt till att lyfta <b>taket</b>, och kolumnen tjocknar trots att botten lyfts.</li>
  <li><b>Fall 2 – lägesenergi blir fart (underkritiskt, Fr &lt; 1).</b> Det motsägelsefulla fallet: luften ska både upp över fjället och gå fortare. Kolumnen tunnas över krönet, och tunnare kolumn måste gå fortare (tjocklek × fart = genomströmning). Den extra rörelseenergin kan bara tas från lägesenergin – alltså måste <b>taket sjunka</b>, i absolut höjd, trots att marken under stiger. Kolumnen blir då tunnare med <b>mer än fjällets höjd</b>: lika mycket som marken stiger plus så mycket som taket sjunker. Skulle taket ligga kvar på samma höjd vore energin oförändrad och farten densamma – men då blir kolumnen tunnare utan att gå fortare, och det går inte ihop. Det fallet finns inte. Siffrorna överst i figuren visar hur mycket taket, marken och tjockleken har ändrats vid den lila linjen.</li></ul>
  <p class="dim" style="font-size:13px"><b>Men kolumnens egen lägesenergi ökar ju också?</b> Ja – och det är det som gör fall 2 svårt att förstå. Över krönet stiger marken mer än taket sjunker, så kolumnens <b>tyngdpunkt stiger</b> (i läget "Underkritiskt" ungefär +0,03 medan taket sjunker 0,05). Både kolumnens lägesenergi och dess fart ökar alltså samtidigt. Förklaringen är <b>trycket</b>. Tänk på ett <b>sugrör</b>: stick in ett rör genom väggen på ett kar med vatten, på valfri höjd, och böj det uppåt. Vattnet i röret stiger alltid till <b>samma höjd som ytan i karet</b> – oavsett om röret sitter nära botten eller nära ytan. Varje del i karet är alltså "värd" ytans höjd: en del nära botten sitter lågt men har mycket vatten ovanför sig som trycker, en del nära ytan sitter högt men har nästan inget tryck. Låg plats + mycket tryck och hög plats + lite tryck ger samma sak. Därför är det bara <b>taket</b> som räknas, och därför går hela kolumnen lika fort. Följ nu en luftdel nära marken över fjället: fjället lyfter den, men taket ovanför har sjunkit – ett sugrör där skulle bara nå det lägre taket. Luftdelen är värd mindre i läge och tryck tillsammans än uppströms, och skillnaden har blivit fart. Att kolumnens tyngdpunkt stiger spelar ingen roll. Det är <b>tryckskillnaden</b> som accelererar luften: högre tryck bakom (tjockare skikt uppströms) än framför (lägre tak över krönet). Före fjället finns energin alltså i tre former – läge, rörelse och tryck – och de omvandlas sinsemellan. Samma bild förklarar varför vatten sprutar hårdare ur ett hål ju längre under ytan det sitter. Figuren räknar som med vatten (inkompressibelt): tryck betyder här tyngden av luften ovanför, inte att luften pressas ihop. <b>Hur djup blir gropen i taket?</b> För ett lågt fjäll sjunker taket ungefär Fr²/(1 − Fr²) gånger fjällets höjd – mindre än fjällets höjd när Fr &lt; 0,71, mer när Fr ligger mellan 0,71 och 1. Det gäller lika för vatten och luft; skillnaden ligger bara i att g′ gör Froudetalet större i luft vid samma vind.</p>
  <p class="dim" style="font-size:13px">I figuren syns det som avståndet mellan skiktets överkant och den <span style="color:#ea580c">orange streckade energilinjen</span> – det avståndet är rörelseenergin. Energilinjen ligger <b>vågrät</b> när flödet är stabilt, och <b>faller i hoppet</b> där energi försvinner i turbulens. Stapeln till höger delar upp energin vid den lila linjen i läge och rörelse. <b>Luft i luft:</b> för vatten under luft är g′ ≈ g. För ett kallt luftskikt under varmare luft är det bara densitetsskillnaden som kostar: g′ = g·Δθ/θ, ungefär 0,2 m/s² för en inversion på 5 K – runt 50 gånger mindre. Samma fysik, men det krävs mycket större sänkning av överkanten för samma fartökning: 10 → 15 m/s kräver ca 6 m för en vattenyta men ca 350 m för en sådan inversion. Därför dyker inversionen så kraftigt i lä. Det som skiljer luft från vatten är att luften ovanför också är skiktad och kan bära vågor – där tar bergsvågor och kritisk nivå vid.</p>
  <div class="pkontroller">
    <div class="falt"><label for="fjLaraFr">Froudetal uppströms: <span id="fjLaraFrV"></span></label><input id="fjLaraFr" type="range" min="0.2" max="2.2" step="0.02" value="0.5" style="width:200px"></div>
    <div class="falt"><label for="fjLaraM">Fjällets höjd (andel av skiktet): <span id="fjLaraMV"></span></label><input id="fjLaraM" type="range" min="0.02" max="0.8" step="0.01" value="0.1" style="width:200px"></div>
    <div class="falt"><label>Lägen</label><div class="rad"><button class="sek liten" data-l="0.5,0.1">Underkritiskt</button><button class="sek liten" data-l="1.6,0.15">Överkritiskt</button><button class="sek liten" data-l="0.6,0.45">Fallvind + hopp</button></div></div>
  </div>
  <div class="pkontroller"><div class="falt"><label for="fjLaraX">Följ luften över fjället (lila linje) – eller för musen över figuren</label><input id="fjLaraX" type="range" min="-6" max="5" step="0.05" value="0" style="width:420px;max-width:100%"></div>
    <div class="falt"><label for="fjLaraFg">Färg</label><select id="fjLaraFg"><option value="fart">Fart högerut</option><option value="fr">Froudetal</option><option value="bada">Båda</option></select></div>
    <div class="falt"><label for="fjLaraTempo">Tempo</label><select id="fjLaraTempo"><option value="3">Långsamt</option><option value="8" selected>Normalt</option><option value="20">Snabbt</option></select></div>
    <div class="falt"><label>Utvecklingen</label><div class="rad"><button class="sek liten" id="fjLaraPaus" title="Frys/fortsätt utvecklingen" style="min-width:96px">⏸ Pausa</button><button class="sek liten" id="fjLaraSteg" title="Räkna en tidsenhet framåt och pausa">⏭ Ett steg</button><button class="sek liten" id="fjLaraStopp" title="Tillbaka till ostört flöde, pausat – tryck Starta när du vill">⏹ Stoppa</button><button class="sek liten" id="fjLaraOmstart" title="Ostört flöde (lika tjockt överallt) som plötsligt möter fjället">↺ Starta från ostört flöde</button></div></div></div>
  <div id="fjLaraFig"></div>
  <div class="pkontroller" style="margin-top:6px"><div class="falt"><label for="fjLaraEx">x-axel</label><select id="fjLaraEx"><option value="E">Energihöjd från marken (E) – kurvan står still</option><option value="H">Total energihöjd från fast nivå (H) – lodlinjen står still</option><option value="M">Impuls (M) – för hydrauliska hopp</option></select></div></div>
  <div id="fjLaraE"></div>
  <p style="margin-top:10px"><b>Specifika energikurvan.</b> För en viss genomströmning (vind × tjocklek) och en viss energi finns <b>två möjliga lösningar</b>: ett djupt, långsamt skikt (blå gren, underkritiskt) och ett grunt, snabbt (röd gren, överkritiskt). De möts i kurvans spets – <b>det kritiska läget, Fr = 1</b>, där energin är så liten den kan bli. <b>Obs!</b> "Djupt" och "grunt" jämförs med <i>spetsen</i>, inte med luften uppströms: i läget "Överkritiskt" bromsas luften och skiktet tjocknar över krönet – ändå ligger punkten kvar på den röda grenen, eftersom skiktet fortfarande är tunnare och snabbare än i spetsen (Fr sjunker men når inte 1). Punkten glider mot spetsen och tillbaka. Till vänster om spetsen finns <b>ingen lösning</b>: energin räcker inte för att trycka igenom luften. När luften går upp över fjället höjs golvet: energin räknad från marken minskar med markhöjden, lodlinjen flyttar sig åt vänster och punkten glider mot spetsen. Når den spetsen precis på krönet kan flödet <b>byta gren</b> och fortsätta nedför läsidan på den snabba röda grenen – fallvinden. Skulle fjället kräva mer än så finns ingen lösning, och då dämmer luften upp framför fjället tills energin räcker. Hoppet i lä är vägen tillbaka från röd till blå gren (med energiförlust i turbulensen). Dra i reglaget och se var punkten är.</p>
  <p class="dim" style="font-size:13px"><b>Hoppet och impulsen.</b> Energikurvan kan inte tala om hur tjockt skiktet blir efter ett hydrauliskt hopp – energin bevaras ju inte där. Det som bevaras i ett hopp på plan mark är i stället <b>impulsen</b>: tryckkraften (tjocklek²/2) plus det flöde av rörelsemängd som strömmar igenom (fart² × tjocklek). Välj x-axel <b>Impuls (M)</b>. Kurvan har samma form – en spets vid Fr = 1, röd och blå gren – men nu går hoppet <b>rakt upp</b> från den röda grenen till den blå på samma M. Där kan man läsa av tjockleken efter hoppet; räknat blir den h₂ = h₁ · (√(1 + 8·Fr₁²) − 1)/2, där h₁ och Fr₁ gäller före hoppet. Över fjället är det tvärtom: energin bevaras men impulsen ändras, eftersom fjällsluttningen trycker på luften. Hoppet syns bäst under omställningen i läget "Fallvind + hopp" – pausa och dra den lila linjen genom det. I stabilt läge har hoppet vandrat ut ur bild åt höger. Ett hopp som rör sig har olika genomströmning på sina två sidor, så punkterna hamnar då bara ungefär på kurvan.</p>
  <p class="dim" style="font-size:13px"><b>Energi mätt som en höjd.</b> Axeln är egentligen energi per kilo delat med g′ – en <b>energihöjd</b> i meter, på samma sätt som geopotentiell höjd eller flygnivå anger något annat (energi, tryck) i en höjdskala. Tjockleken <i>h</i> är lägesdelen, fart²/2g′ är rörelsedelen: hur högt luften skulle nå om all fart gick åt till lyft. Två sätt att bokföra: <b>H</b>, total energihöjd från en fast nivå (markhöjd + tjocklek + fart²/2g′), är <b>konstant</b> i stabilt flöde – den orange vågräta linjen i figuren ovan, och den höjd kolumnens topp skulle nå om den fick rulla upp för en backe tills den stannade. <b>E = H − markhöjd</b> räknas från marken där luften är och minskar därför över fjället. Med E står kurvan still och lodlinjen flyttar sig åt vänster; byt x-axel till H så står lodlinjen still och kurvan glider åt höger med markhöjden tills spetsen (kurvan på krönet, gul streckad) når den. Samma sak – sett från perrongen i stället för från tåget.</p>
  <p class="dim" style="font-size:12px">Figuren räknas fram steg för steg i tiden (grundvattenekvationerna, ett skikt, ingen friktion). Ändrar du reglagen fortsätter räkningen från nuvarande läge – titta på hur uppdämningen vandrar uppströms och hur punkten i energidiagrammet lämnar kurvan och kommer tillbaka. Tiden är dimensionslös och kraftigt uppsnabbad (i verkligheten timmar). Figuren är ren grundvattenteori (ett skikt, ingen friktion) – en förenkling, men den fångar varför vinden kan bli starkast på läsluttningen och varför det tar tvärt slut i ett hopp. Kritisk fjällhöjd: Mc = 1 + Fr²/2 − 1,5·Fr<sup>2/3</sup>.</p>

  <p><b>Varför stark inversion nära topphöjd?</b> Inversionen fungerar som "vattenytan" i bäcken: den håller ihop luften under sig som ett eget skikt. Ligger den strax ovanför krönen kan skiktet tvingas igenom passagen över fjället och störta nedför läsidan – fallvindsstorm. Ligger inversionen långt över topparna märks den knappt; ligger den långt under topparna blir luften i stället blockerad. Därför är <b>stark vind tvärs fjällen + inversion nära topphöjd + svagare stabilitet ovanför</b> det klassiska receptet för extremfallen.</p>

  <p><b>Kritisk nivå</b> är höjden där vinden tvärs fjällen avtar till noll eller vänder. Bergvågorna som fjället sätter igång kan inte ta sig förbi en sådan nivå – deras energi stannar under den, vågen växer och bryter. Den kritiska nivån fungerar som ett lock: luften mellan locket och marken beter sig som skiktet i figuren ovan och kan störta nedför läsidan. Det är den andra vanliga förklaringen till fallvindsstormar (vågbrytning), vid sidan av inversionen. En kritisk nivå bildas t.ex. när vinden vrider kraftigt med höjden eller när en jetström ligger åt andra hållet. <b>Vi letar efter den</b> i den uppströms kolumnen i tvärsnittet: lägsta höjd över krönet (upp till 6 km) där vindkomponenten längs snittet vänder. Hittas den ritas en <span style="color:#7c3aed">lila streckad linje</span> i snittet. Även en nivå där vinden bara blir svag kan verka liknande, även om den inte vänder helt.</p>

  <p><b>Så känner du igen lägena i tvärsnittet</b></p>
  <ul>
    <li><b>Stabilt skikt:</b> isentroperna (svarta linjer) ligger tätt uppströms nära krönhöjd – markerat med ett gult band. Glesa isentroper = lite stabilitet.</li>
    <li><b>Fallvind:</b> isentroperna störtar nedför läsidan och följer terrängen, under dem ett stråk av stark vind (rött) och blå streckad nedåtvind. Byvindskurvan (lila) toppar på läsluttningen eller massiven närmast i lä.</li>
    <li><b>Hydrauliskt hopp:</b> isentroperna reser sig brant en bit ut i lä, grön uppåtvind, och vinden vid marken faller ihop. Kraftig turbulens och rotorer där – farligt för flyg på låg höjd.</li>
    <li><b>Kritisk nivå / vågbrytning:</b> lila streckad linje; ovanför krönet kan isentroperna välva över och bilda ett område med svag eller vänd vind (brytande våg).</li>
    <li><b>Blockering:</b> isentroperna går inte över fjället utan buktar uppåt och dämmer upp på lovart; vinden nära marken är svag på båda sidor – men pass och dalar i vindriktningen kan få kanaliserad, hård vind.</li>
    <li><b>Överströmning:</b> isentroperna följer terrängen jämnt utan stora vågor – mest vind på topparna och lovartsidan.</li>
  </ul>

  <p><b>Läsa vidare</b></p>
  <ul>
    <li><a href="https://www.atmos.uw.edu/academics/classes/2010Q1/536/2003AP_downslope.pdf" target="_blank" rel="noopener">Durran: Downslope Winds</a> – kort och tydlig översikt med hydraulisk teori, vågbrytning och kritisk nivå (University of Washington).</li>
    <li><a href="https://www.atmos.washington.edu/academics/classes/2017Q1/536/downslope_winds.pdf" target="_blank" rel="noopener">Durran: Downslope winds (kursanteckningar)</a> – längre, med fallvindsstormen i Boulder 1982 som exempel.</li>
    <li><a href="https://www.weather.gov/media/wrh/online_publications/TAs/ta9411.pdf" target="_blank" rel="noopener">NWS Western Region TA 94-11</a> – kort prognosfall med figurer över under- och överkritiskt flöde.</li>
  </ul>
  <p class="dim" style="font-size:12px"><b>Modellens gränser:</b> 2,5 km upplösning ser inte pass och dalar smalare än ca 10 km (kanalisering underskattas), topparna är för låga (Kebnekaise ca 1500 m i modellen) och byvinden är framräknad ur vind och turbulens. Tvärsnitten är en enda körning – osäkerheten syns i ensemblens byvind under Sannolikhet.</p>`;
  const fr = $("fjLaraFr"), mm = $("fjLaraM"), etik = () => { $("fjLaraFrV").textContent = (+fr.value).toFixed(2).replace(".", ","); $("fjLaraMV").textContent = (+mm.value).toFixed(2).replace(".", ","); };
  // reglagen ändrar flödet medan det räknas - ingen omstart, så omställningen syns
  const upd = () => { etik(); FJS.stabil = false; FJS.ref = null; FJS.Fr = +fr.value; if (FJS.M !== +mm.value) { FJS.M = +mm.value; fjSimBerg(FJS.M); } FJS.spar = []; FJS.t = 0; fjSimKor(); };
  fr.addEventListener("input", upd); mm.addEventListener("input", upd); $("fjLaraX").addEventListener("input", () => { FJS.spar = []; fjLaraFigur(); });
  $("fjLaraFig").addEventListener("mousemove", ev => { const sv = $("fjLaraFig").querySelector("svg"); if (!sv) return; const r = sv.getBoundingClientRect(), xv = (ev.clientX - r.left) / r.width * 800; if (xv > 670) return;
    $("fjLaraX").value = Math.max(FJS.vx0, Math.min(FJS.vx1, FJS.vx0 + (xv - 20) / 640 * (FJS.vx1 - FJS.vx0))); FJS.spar = []; if (!FJS.kor) fjLaraFigur(); });
  $("fjLaraEx").value = FJS.ex; $("fjLaraEx").addEventListener("change", e => { FJS.ex = e.target.value; fjLaraFigur(); });
  $("fjLaraFg").value = FJS.fg; $("fjLaraFg").addEventListener("change", e => { FJS.fg = e.target.value; fjLaraFigur(); });
  const pk = $("fjLaraPaus"), pausa = p => { FJS.paus = p; pk.textContent = p ? "▶ Starta" : "⏸ Pausa"; if (!p) fjSimKor(); };
  // lägena startar från ostört flöde – annars kan flödet fastna i förra lägets gren (hysteres)
  box.querySelectorAll("[data-l]").forEach(b => b.addEventListener("click", () => { const [a, c] = b.dataset.l.split(","); fr.value = a; mm.value = c; etik(); fjSimStart(+a, +c, true); FJS.stabil = false; FJS.ref = null; pausa(false); }));
  pk.addEventListener("click", () => pausa(!FJS.paus));
  $("fjLaraSteg").addEventListener("click", () => { pausa(true); const t1 = FJS.t + 1; while (FJS.t < t1) fjSimSteg(); fjLaraFigur(); });
  $("fjLaraStopp").addEventListener("click", () => { pausa(true); etik(); fjSimStart(+fr.value, +mm.value, true); FJS.stabil = false; FJS.ref = null; fjLaraFigur(); });
  $("fjLaraOmstart").addEventListener("click", () => { etik(); fjSimStart(+fr.value, +mm.value, true); FJS.stabil = false; FJS.ref = null; pausa(false); });
  etik(); fjSimStart(+fr.value, +mm.value, false); FJS.stabil = true; FJS.paus = false; fjLaraFigur(); fjSimKor();
}

// ---------- tips på kartan ----------
function fjTips(e) {
  if (!FJ.idx) return false;
  const R = fjRuta(FJ.ruta), Y = FJ.yt.get(FJ.ruta); if (!R || !Y) return false;
  const p = kartPunkt(e), gx = p.x, gy = KY - 1 - p.y; if (!fjInne(R, gx, gy)) return false;
  const n = R.nx * R.ny, off = FJ.ti * n, lx = gx - R.x0, ly = gy - R.y0, ll = franRuta(gx, gy), u = fjBil(Y.u, off, R, lx, ly), v = fjBil(Y.v, off, R, lx, ly);
  const t = "byvind " + Math.round(fjBil(Y.by, off, R, lx, ly) * FJ_KT) + " kt · medel " + String(Math.round(fjRiktning(u, v, ll.lon) / 10) * 10 % 360 || 360).padStart(3, "0") + "° " + Math.round(Math.hypot(u, v) * FJ_KT) + " kt\n" +
    fjBil(Y.t, off, R, lx, ly).toFixed(1).replace(".", ",") + " °C · terräng " + Math.round(fjBil(Y.zs, 0, R, lx, ly)) + " m";
  visaKTips(t, e.clientX + 14, e.clientY + 14); return true;
}

// ---------- flik ----------
function fjallLage(nytt) {
  const pa = nytt === "fjall", v = $("vyFjall"); if (!v) return; v.hidden = !pa; $("flikFjall").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("fjall", pa);
  if (!pa) { const g = $("kFjall"); if (g) g.textContent = ""; return; }
  $("underrubrik").textContent = "Fjällvind · MEPS 2,5 km över fjällkedjan: ytfält och tvärsnitt med lägesanalys";
  fjLas(false);
}
(function fjInit() {
  if (!$("flikFjall")) return;
  $("flikFjall").addEventListener("click", () => bytLage("fjall"));
  $("fjHamta").addEventListener("click", () => { FJ.yt.delete(FJ.ruta); fjLas(true); });
  $("fjRutaVal").addEventListener("change", e => fjVaxlaRuta(e.target.value));
  $("fjTid").addEventListener("change", e => fjSattTid(+e.target.value));
  $("fjM1").addEventListener("click", () => fjSattTid(FJ.ti - 1)); $("fjP1").addEventListener("click", () => fjSattTid(FJ.ti + 1));
  $("fjM3").addEventListener("click", () => fjSattTid(FJ.ti - 3)); $("fjP3").addEventListener("click", () => fjSattTid(FJ.ti + 3));
  const lg = $("fjLager"); lg.value = FJ.lager; lg.addEventListener("change", () => { FJ.lager = lg.value; lagra("mt:fjLager", FJ.lager); fjLegend(); fjRitaKarta(); });
  const kn = (id, f, nyck) => { const b = $(id); b.setAttribute("aria-pressed", String(FJ[f])); b.addEventListener("click", () => { FJ[f] = !FJ[f]; lagra(nyck, FJ[f] ? "ja" : "nej"); b.setAttribute("aria-pressed", String(FJ[f])); fjLegend(); fjRitaKarta(); }); };
  kn("fjPilar", "pilar", "mt:fjPilar"); kn("fjIsobar", "isobar", "mt:fjIsobar");
  $("fjEgen").addEventListener("click", () => { FJ.rita = FJ.rita ? 0 : 1; $("fjEgen").setAttribute("aria-pressed", String(!!FJ.rita)); if (FJ.rita) fjStatus("Klicka där linjen ska börja (A), inom den valda rutan."); });
  const ld = $("fjLaraD"); if (ld) ld.addEventListener("toggle", () => { if (ld.open) fjLara(); });
  const lt = $("fjLinjeTyp"); lt.value = FJ.linjeTyp; lt.addEventListener("change", () => { FJ.linjeTyp = lt.value; lagra("mt:fjLinje", FJ.linjeTyp); FJ.egen = false; if (FJ.punkt) fjSnitt(); });
  const ko = $("fjKomp"); ko.value = FJ.komp; ko.addEventListener("change", () => { FJ.komp = ko.value; lagra("mt:fjKomp", FJ.komp); fjSnitt(); });
  const svg = $("karta"); if (svg) new MutationObserver(() => { if (!fjPa()) return; clearTimeout(FJ.mo); FJ.mo = setTimeout(fjRitaKarta, 120); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
})();
