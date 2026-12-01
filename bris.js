// bris.js - NYTT 1/12 kvall: BRIS (MET Norways AI-ensemble) i fliken Sannolikhet, valet "Modell".
// Marktryck ur 50 medlemmar, 6 h-steg till ca +258 h (10 dygn). Medel som isobarer, spridning (standardavvikelse
// mellan medlemmarna, hPa) som färg. Förhämtat i GitHub Actions (verktyg/bris.py) till R2 bris/, 10 km.
// Bris saknar byvind, sikt och molnbas - därför bara marktryck (nederbörd kan läggas till senare).
// Data: MET Norway, CC BY 4.0. Bris är märkt "staging" hos met.no - namn och fält kan ändras utan förvarning.
const BRIS_R2 = "https://modelltittaren.metvyer.workers.dev/r2/bris/";
// spridning hPa: [från, färg] - under 1 hPa ofärgat
const BRIS_SPRID = [[1, "#fef9c3"], [2, "#fde68a"], [3, "#fbbf24"], [4, "#f97316"], [6, "#dc2626"], [8, "#9d174d"], [12, "#581c87"]];
let BRI = { modell: lasa("mt:pModell") === "bris" ? "bris" : "meps", idx: null, idxT: 0, i: null, falt: new Map(),
  medel: lasa("mt:brisMedel") !== "nej", sprid: lasa("mt:brisSprid") !== "nej", steg: [2, 4, 5].includes(+lasa("mt:brisSteg")) ? +lasa("mt:brisSteg") : 4, et: [], nyckel: "" };
const brisPa = () => typeof lage !== "undefined" && lage === "p" && !(typeof fav !== "undefined" && fav) && BRI.modell === "bris";

async function brisIndex() {
  if (BRI.idx && Date.now() - BRI.idxT < 5 * 60e3) return BRI.idx;
  try { const r = await fetch(BRIS_R2 + "index.json", { cache: "no-store", signal: AbortSignal.timeout(20000) }); if (r.ok) { BRI.idx = await r.json(); BRI.idxT = Date.now(); } } catch (e) {}
  return BRI.idx;
}
async function brisFalt(idx, i) {
  const k = idx.dtg + ":" + i; if (BRI.falt.has(k)) return BRI.falt.get(k);
  const r = await fetch(BRIS_R2 + idx.dtg + "/p_" + i + ".bin.gz", { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error("fil saknas (" + r.status + ")");
  let buf = await r.arrayBuffer();
  if (new Uint8Array(buf, 0, 2)[0] === 0x1f && typeof DecompressionStream !== "undefined") buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = idx.ny * idx.nx, u = new Uint16Array(buf), m = new Float32Array(n), s = new Float32Array(n);
  if (u.length < 2 * n) throw new Error("för kort fil");
  for (let j = 0; j < n; j++) { m[j] = u[j] === 65535 ? NaN : u[j] * idx.medelSteg; s[j] = u[n + j] === 65535 ? NaN : u[n + j] * idx.spridSteg; }
  const ut = { m, s }; BRI.falt.set(k, ut); if (BRI.falt.size > 30) BRI.falt.delete(BRI.falt.keys().next().value); return ut;
}
const brisO = idx => ({ x0: idx.x0, y0: idx.y0, s: idx.s, nx: idx.nx, ny: idx.ny, y1: idx.y0 + (idx.ny - 1) * idx.s });
function brisTidTxt(idx, t) {
  const d = new Date(t), h = Math.round((t - idx.ref) / 3600e3);
  return ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z (+" + h + " h)";
}

// ---------- panelen ----------
function brisLage() {
  const pa = brisPa(); document.body.classList.toggle("bris", pa);
  const bp = $("brisPanel"); if (bp) bp.hidden = !pa; const kt = $("kartTidBris"); if (kt) kt.hidden = !pa;
  if (!pa) { const g = $("kBris"); if (g) g.textContent = ""; BRI.nyckel = ""; return; }
  brisFyll();
}
async function brisFyll() {
  const info = $("brisInfo"); info.textContent = "Hämtar index …";
  const idx = await brisIndex();
  if (!brisPa()) return;
  if (!idx || !idx.tider || !idx.tider.length) { info.textContent = "Bris finns inte förhämtat just nu (R2 bris/index.json)."; return; }
  const sel = $("brisTid"), nu = Date.now();
  if (sel.dataset.dtg !== idx.dtg) {
    sel.textContent = ""; for (const [i, t] of idx.tider.entries()) sel.add(new Option(brisTidTxt(idx, t), String(i)));
    sel.dataset.dtg = idx.dtg;
    let i = idx.tider.findIndex(t => t >= nu - 3 * 3600e3); if (i < 0) i = idx.tider.length - 1;
    if (BRI.i === null || BRI.i >= idx.tider.length) BRI.i = i;
  }
  sel.value = String(BRI.i);
  const r = idx.dtg; info.innerHTML = "Körning " + r.slice(6, 8) + "/" + (+r.slice(4, 6)) + " " + r.slice(9, 11) + "Z · " + idx.medl + " medlemmar · 10 km · " + idx.tider.length + " tider (6 h) · förhämtad " + (idx.skapad || "").slice(11, 16) + "Z" +
    (idx.klar ? "" : ' · <b>ofullständig</b>');
  brisRita();
}
async function brisRita() {
  const g = $("kBris"); if (!g || !brisPa()) return;
  const idx = BRI.idx; if (!idx) return;
  const i = BRI.i, nyck = idx.dtg + ":" + i + ":" + BRI.medel + BRI.sprid + BRI.steg;
  if (BRI.nyckel === nyck && g.childNodes.length) return;
  $("brisStatus").textContent = "Hämtar " + brisTidTxt(idx, idx.tider[i]) + " …";
  let d; try { d = await brisFalt(idx, i); } catch (e) { $("brisStatus").textContent = "Kunde inte hämta: " + e.message; return; }
  if (!brisPa() || BRI.i !== i) return;
  BRI.nyckel = nyck; g.textContent = ""; BRI.et = [];
  const o = brisO(idx);
  if (BRI.sprid) {
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny; const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    const rgb = BRIS_SPRID.map(([v, c]) => [v, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
      const w = d.s[y * o.nx + x]; if (!(w >= rgb[0][0])) continue; let f = rgb[0]; for (const k of rgb) if (w >= k[0]) f = k;
      const q = ((o.ny - 1 - y) * o.nx + x) * 4; px[q] = f[1]; px[q + 1] = f[2]; px[q + 2] = f[3]; px[q + 3] = 150;
    }
    cx.putImageData(img, 0, 0);
    g.appendChild(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none" }));
  }
  if (BRI.medel) {
    if (!d.j && typeof qffJamna === "function") { d.j = qffJamna(d.m, o); d.c = typeof qffCentra === "function" ? qffCentra(d.j, o) : []; }
    const f = d.j || d.m; let mn = Infinity, mx = -Infinity; for (const w of f) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
    const tS = 20;
    for (let v = Math.ceil(mn / BRI.steg) * BRI.steg; v <= mx; v += BRI.steg) {
      const dd = isoSegment(f, o, v); if (!dd) continue; const tjock = v % tS === 0;
      g.appendChild(el("path", { d: dd, fill: "none", stroke: "#1e293b", "stroke-width": tjock ? 1.8 : 1.1, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.9 }));
      if (tjock || BRI.steg >= 4) BRI.et.push({ d: dd, text: String(v) });
    }
    brisEtiketter();
    const fs = vb.w / 30;
    for (const c of d.c || []) { const X = o.x0 + c.x * o.s, Y = KY - 1 - (o.y0 + c.y * o.s), fa = c.typ === "H" ? "#1d4ed8" : "#b91c1c";
      g.appendChild(el("text", { x: X, y: Y, class: "brisHL", "font-size": fs, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 7, "paint-order": "stroke" }, c.typ));
      g.appendChild(el("text", { x: X, y: Y + fs * 0.78, class: "brisHLv", "font-size": fs * 0.4, "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 14, "paint-order": "stroke" }, String(Math.round(c.v)))); }
  }
  let smx = 0; for (const w of d.s) if (w > smx) smx = w;
  $("kartTidBris").textContent = "Bris marktryck " + brisTidTxt(idx, idx.tider[i]);
  $("brisStatus").textContent = brisTidTxt(idx, idx.tider[i]) + " · största spridning " + smx.toFixed(1).replace(".", ",") + " hPa";
}
function brisEtiketter() {
  const g = $("kBris"); if (!g || !BRI.et.length || typeof isoKantEtiketter !== "function") return;
  g.querySelectorAll(".brisEt").forEach(t => t.remove()); isoKantEtiketter(g, BRI.et, "#1e293b", "brisEt");
}
// muspekaren: medel och spridning i punkten
function brisTips(e) {
  const idx = BRI.idx; if (!idx || BRI.i === null) return false;
  const d = BRI.falt.get(idx.dtg + ":" + BRI.i); if (!d) return false;
  const p = kartPunkt(e), fy = KY - 1 - p.y, x = Math.round((p.x - idx.x0) / idx.s), y = Math.round((fy - idx.y0) / idx.s);
  if (x < 0 || y < 0 || x >= idx.nx || y >= idx.ny) { $("kTips").hidden = true; return true; }
  const m = d.m[y * idx.nx + x], s = d.s[y * idx.nx + x];
  if (!isFinite(m)) { $("kTips").hidden = true; return true; }
  visaKTips("<b>Bris</b> " + brisTidTxt(idx, idx.tider[BRI.i]) + "<br>Marktryck medel " + m.toFixed(1).replace(".", ",") + " hPa<br>Spridning ±" + s.toFixed(1).replace(".", ",") + " hPa (50 medlemmar)", e.clientX + 14, e.clientY + 14, true);
  return true;
}
function brisStega(d) { if (!BRI.idx) return; BRI.i = Math.max(0, Math.min(BRI.idx.tider.length - 1, BRI.i + d)); $("brisTid").value = String(BRI.i); brisRita(); }

(function brisStart() {
  const m = $("pModell"); if (!m) return;
  m.value = BRI.modell;
  m.addEventListener("change", () => { BRI.modell = m.value; lagra("mt:pModell", BRI.modell); brisLage(); if (!brisPa() && typeof probVisa === "function") probVisa(); });
  $("brisTid").addEventListener("change", () => { BRI.i = +$("brisTid").value; brisRita(); });
  $("brisBak").addEventListener("click", () => brisStega(-1));
  $("brisFram").addEventListener("click", () => brisStega(1));
  const kn = (id, nyckel, falt) => { const b = $(id); b.setAttribute("aria-pressed", String(BRI[falt]));
    b.addEventListener("click", () => { BRI[falt] = !BRI[falt]; lagra(nyckel, BRI[falt] ? "ja" : "nej"); b.setAttribute("aria-pressed", String(BRI[falt])); BRI.nyckel = ""; brisRita(); }); };
  kn("brisMedel", "mt:brisMedel", "medel"); kn("brisSprid", "mt:brisSprid", "sprid");
  const st = $("brisSteg"); st.value = String(BRI.steg); st.addEventListener("change", () => { BRI.steg = +st.value; lagra("mt:brisSteg", String(BRI.steg)); BRI.nyckel = ""; brisRita(); });
  $("brisSkala").innerHTML = BRIS_SPRID.map(([v, c], k) => '<span' + (k >= 4 ? ' class="mork"' : "") + ' style="background:' + c + '">' + v + (k === BRIS_SPRID.length - 1 ? "+" : "–" + BRIS_SPRID[k + 1][0]) + "</span>").join("") + " hPa";
  // flikbyte (body-klassen p/fav) -> visa/dölj; zoom -> etiketterna till nya kanten
  let senast = ""; new MutationObserver(() => { const k = String(brisPa()); if (k !== senast) { senast = k; brisLage(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  const svg = $("karta"); if (svg) new MutationObserver(() => { if (!brisPa()) return; clearTimeout(BRI.etT); BRI.etT = setTimeout(() => {
    brisEtiketter(); const fs = vb.w / 30; document.querySelectorAll(".brisHL").forEach(t => { t.setAttribute("font-size", fs); t.setAttribute("stroke-width", fs / 7); });
    document.querySelectorAll(".brisHLv").forEach(t => { const h = t.previousSibling; if (h) t.setAttribute("y", +h.getAttribute("y") + fs * 0.78); t.setAttribute("font-size", fs * 0.4); t.setAttribute("stroke-width", fs / 14); }); }, 80); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  setInterval(() => { if (brisPa() && !document.hidden) { BRI.idxT = 0; brisFyll(); } }, 30 * 60e3);
  setTimeout(brisLage, 0);
})();
