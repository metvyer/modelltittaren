// ===================================================================
//  LYFT (NYTT 13/12, Jakob "Kör") - fliken Lyft under Konvektion: storskaligt lyft enligt Trenberth
// ===================================================================
// Kartan visar forceringen i den kvasigeostrofiska omegaekvationen skriven som Trenberth (1978): uppåtrörelse där
// TERMALVINDEN (925-300 hPa) advekterar cyklonal virvling på mellannivån. Samma karta som nr 2 i van der Veldes
// "Guide to using Convective Weather Maps" (2007). Det är forceringen (tecken och mönster), inte vertikalhastigheten.
// Två modeller med samma räkning (verktyg/lyft.py, GitHub-flödet Lyft, filer i R2 lyft/):
//   IFS  (ECMWF öppna data): virvling och höjdkurvor 600 hPa, +0..+144 h var 3:e timme, hela Europakartan
//   MEPS (medlem 0):         virvling och höjdkurvor 500 hPa (600 finns inte), +0..+66 h var 3:e timme, MEPS-rutan
// Fil per steg: n byte int8 (A / q_steg, -128 = saknas) + n uint16 (mellannivåns höjd i m, 0 = saknas), rad 0 = söder.
const LY_URL = "https://modelltittaren.metvyer.workers.dev/r2/lyft/";
const LY_GRANSER = [0.5, 1, 2, 4, 8];                 // klassgränser, 10^-9 s^-2 (under 0,5 = ingen färg)
const LY_UPP = ["#fde68a", "#fbbf24", "#f97316", "#dc2626", "#9f1239"];   // lyft: gult -> rött
const LY_NER = ["#bae6fd", "#60a5fa", "#2563eb", "#1e3a8a", "#581c87"];   // sjunkning: ljusblått -> mörkblått/lila
const LY_ALFA = 190;                                  // färgernas täckning (0-255)
const LY_FIN = 4;                                     // bildpunkter per ruta (värdena interpoleras, klassgränserna blir mjuka kurvor)
const LY_ISO = 40, LY_ISO_TJOCK = 80;                 // höjdkurvor var 40 m, tjock och med värde (dam) var 80 m
const LY_GAMMAL_H = { ifs: 20, meps: 9 };             // äldre körning än så här (h) märks röd
const LY_NAMN = { ifs: "IFS", meps: "MEPS" };
let LY = { modell: lasa("mt:lyftModell") === "meps" ? "meps" : "ifs", idx: null, idxTid: 0, i: -1, tid: null, falt: new Map(), pagar: new Map(), nu: null, et: [], ritNr: 0, tim: 0, vyn: "" };

const lyM = () => LY.idx && LY.idx[LY.modell] && LY.idx[LY.modell].dtg ? LY.idx[LY.modell] : null;
const lyDtgTid = dtg => Date.UTC(+dtg.slice(0, 4), +dtg.slice(4, 6) - 1, +dtg.slice(6, 8), +dtg.slice(9, 11));
const lyGiltig = (m, i) => lyDtgTid(m.dtg) + i * m.steg_h * 3600e3;
const LY_DAG = ["Sön", "Mån", "Tis", "Ons", "Tor", "Fre", "Lör"];
const lyTidTxt = t => { const d = new Date(t); return LY_DAG[d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z"; };
const lyTal = (v, n) => (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(v).toFixed(n).replace(".", ",");
function lyStatus(t, fel) { const e = $("lyStatus"); if (e) { e.textContent = t; e.style.color = fel ? "#b91c1c" : ""; } }

async function lyIndex(tvinga) {
  if (LY.idx && !tvinga && Date.now() - LY.idxTid < 5 * 60e3) return LY.idx;
  if (!LY.idxLofte) LY.idxLofte = (async () => { try { const r = await fetch(LY_URL + "index.json", { cache: "no-store" }); if (r.ok) { LY.idx = await r.json(); LY.idxTid = Date.now(); } } catch (e) {} LY.idxLofte = null; })();   // ett anrop åt gången
  await LY.idxLofte; return LY.idx;
}
async function lyFalt(modell, m, i) {   // -> { q: Int8Array, z: Float32Array (m, NaN = saknas), o } eller null
  const k = modell + ":" + m.dtg + ":" + i; if (LY.falt.has(k)) return LY.falt.get(k);
  if (LY.pagar.has(k)) return LY.pagar.get(k);
  const lofte = lyFaltHamta(modell, m, i, k); LY.pagar.set(k, lofte); const svar = await lofte; LY.pagar.delete(k); return svar;
}
async function lyFaltHamta(modell, m, i, k) {
  let d = null;
  try {
    const r = await fetch(LY_URL + m.dtg + "/" + modell + "_" + i + ".bin.gz"); if (!r.ok) throw new Error("HTTP " + r.status);
    let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const o = m.o, n = o.nx * o.ny; if (buf.byteLength < 3 * n) throw new Error("för kort fil");
    const q = new Int8Array(buf.slice(0, n)), zu = new Uint16Array(buf.slice(n, 3 * n)), z = new Float32Array(n);
    for (let j = 0; j < n; j++) z[j] = zu[j] ? zu[j] : NaN;
    d = { q, z, o };
  } catch (e) { d = null; }
  if (d) { LY.falt.set(k, d); if (LY.falt.size > 60) LY.falt.delete(LY.falt.keys().next().value); }
  return d;
}
function lyKlass(v) {   // v i 10^-9 s^-2 -> 0 = ingen färg, ±1..±5
  const a = Math.abs(v); let k = 0; while (k < LY_GRANSER.length && a >= LY_GRANSER[k]) k++; return v < 0 ? -k : k;
}
const lyRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const LY_RGB = { upp: LY_UPP.map(lyRgb), ner: LY_NER.map(lyRgb) };
function lyBild(d, skala) {   // färgbilden: värdena interpoleras bilinjärt till LY_FIN punkter per ruta och klassas sedan
  const o = d.o, F = LY_FIN, W = (o.nx - 1) * F + 1, H = (o.ny - 1) * F + 1, c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d"), im = ctx.createImageData(W, H), px = im.data, q = d.q, nx = o.nx;
  for (let py = 0; py < H; py++) {
    const fy = (H - 1 - py) / F, j0 = Math.min(o.ny - 2, Math.floor(fy)), ty = fy - j0;   // översta bildraden = nord = sista fältraden
    for (let pxi = 0; pxi < W; pxi++) {
      const fx = pxi / F, i0 = Math.min(nx - 2, Math.floor(fx)), tx = fx - i0, a = j0 * nx + i0;
      const v00 = q[a], v10 = q[a + 1], v01 = q[a + nx], v11 = q[a + nx + 1];
      if (v00 === -128 || v10 === -128 || v01 === -128 || v11 === -128) continue;
      const v = ((v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty) * skala, k = lyKlass(v); if (!k) continue;
      const f = k > 0 ? LY_RGB.upp[k - 1] : LY_RGB.ner[-k - 1], p = (py * W + pxi) * 4; px[p] = f[0]; px[p + 1] = f[1]; px[p + 2] = f[2]; px[p + 3] = LY_ALFA;
    }
  }
  ctx.putImageData(im, 0, 0);
  const s = o.s / F;   // en bildpunkt i kartenheter; bildpunktens mitt ligger på rutnätspunkten
  return el("image", { href: c.toDataURL("image/png"), x: o.x0 - s / 2, y: KY - 1 - (o.y0 + (o.ny - 1) * o.s) - s / 2, width: W * s, height: H * s, preserveAspectRatio: "none", style: "image-rendering:auto" });
}
async function lyRita() {
  const g = $("kLyft"); if (!g) return; if (typeof lage === "undefined" || lage !== "lyft") { g.textContent = ""; return; }
  const m = lyM(), nr = ++LY.ritNr;
  if (!m) { g.textContent = ""; LY.nu = null; lyStatus(LY.idx ? LY_NAMN[LY.modell] + ": ingen körning finns ännu." : "Kunde inte läsa listan över körningar.", true); lyTexter(); return; }
  LY.i = Math.max(0, Math.min(m.n - 1, LY.i));
  lyTexter(); lyStatus("Hämtar …");
  const d = await lyFalt(LY.modell, m, LY.i); if (nr !== LY.ritNr || lage !== "lyft") return;
  g.textContent = ""; LY.et = []; LY.nu = null;
  if (!d) { lyStatus("Kunde inte hämta fältet för " + lyTidTxt(lyGiltig(m, LY.i)) + ".", true); return; }
  LY.nu = d;
  g.appendChild(lyBild(d, (LY.idx.q_steg || 1e-10) * 1e9));
  let mn = Infinity, mx = -Infinity; for (const v of d.z) if (v === v) { if (v < mn) mn = v; if (v > mx) mx = v; }
  for (let v = Math.ceil(mn / LY_ISO) * LY_ISO; v <= mx; v += LY_ISO) {
    const dd = isoSegment(d.z, d.o, v); if (!dd) continue; const tjock = v % LY_ISO_TJOCK === 0;
    g.appendChild(el("path", { d: dd, fill: "none", stroke: "#111827", "stroke-width": tjock ? 1.5 : 0.8, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: tjock ? 0.8 : 0.55 }));
    if (tjock) LY.et.push({ d: dd, text: String(v / 10) });
  }
  lyEtiketter();
  const o = d.o;   // ramen runt området som fältet täcker (MEPS-rutan syns annars inte i Europakartan)
  g.appendChild(el("rect", { x: o.x0, y: KY - 1 - (o.y0 + (o.ny - 1) * o.s), width: (o.nx - 1) * o.s, height: (o.ny - 1) * o.s, fill: "none", stroke: "#6b7280", "stroke-width": 1, "stroke-dasharray": "5 4", "vector-effect": "non-scaling-stroke", opacity: 0.7 }));
  lyStatus("Klart.");
  // nästa och föregående steg hämtas i förväg så att stegningen går direkt
  for (const j of [LY.i + 1, LY.i - 1]) if (j >= 0 && j < m.n) lyFalt(LY.modell, m, j);
}
function lyEtiketter() {
  const g = $("kLyft"); if (!g || !LY.et.length || typeof isoKantEtiketter !== "function") return;
  g.querySelectorAll(".lyEtikett").forEach(t => t.remove()); isoKantEtiketter(g, LY.et, "#111827", "lyEtikett");
}
function lyTexter() {
  const m = lyM(); lySkylt();
  for (const k of ["ifs", "meps"]) { const b = $("lyM_" + k); if (b) b.setAttribute("aria-pressed", String(LY.modell === k)); }
  const reg = $("lyReglage"), tid = $("lyTid"), korn = $("lyKorn");
  if (!m) { if (tid) tid.textContent = ""; if (korn) korn.textContent = "–"; return; }
  if (reg) { reg.max = m.n - 1; reg.value = LY.i; }
  const t = lyGiltig(m, LY.i);
  if (tid) { tid.textContent = ""; const s = document.createElement("span"); s.textContent = lyTidTxt(t) + " (+" + LY.i * m.steg_h + " h)"; s.style.left = (m.n > 1 ? 4 + LY.i / (m.n - 1) * 92 : 50) + "%"; tid.appendChild(s); }
  if (korn) {
    const t0 = lyDtgTid(m.dtg), alder = (Date.now() - t0) / 3600e3, gammal = alder > LY_GAMMAL_H[LY.modell];
    korn.textContent = ""; const a = document.createElement("span");
    a.textContent = LY_NAMN[LY.modell] + " " + lyTidTxt(t0) + " (" + Math.round(alder) + " h gammal)" + (gammal ? " – äldre än väntat, nyare körning har inte kommit" : "");
    if (gammal) { a.style.color = "#b91c1c"; a.style.fontWeight = "700"; }
    const b = document.createElement("span"); b.className = "dim"; b.textContent = " · termalvind " + m.nivaer[0] + "–" + m.nivaer[2] + " hPa, virvling och höjdkurvor " + m.nivaer[1] + " hPa · " + (m.modell || "");
    korn.append(a, b);
  }
  const andra = LY.modell === "ifs" ? "meps" : "ifs", ma = LY.idx && LY.idx[andra], e = $("lyAndra");
  if (e) e.textContent = ma && ma.dtg ? "Den andra modellen: " + LY_NAMN[andra] + " " + lyTidTxt(lyDtgTid(ma.dtg)) + (ma.dtg !== m.dtg ? " – olika körningar, jämför med det i minnet." : " – samma körtid.") : "";
}
// 13/12 (Jakob): skylt i kartan - tid, modell och körning, vilka nivåer som räknas med, och färgskalan
function lySkylt() {
  const e = $("kartTidLyft"); if (!e) return; const m = lyM();
  if (typeof lage === "undefined" || lage !== "lyft" || !m) { e.hidden = true; e.textContent = ""; return; }
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;"), g = v => String(v).replace(".", ",");
  let sk = ""; for (let k = LY_NER.length - 1; k >= 0; k--) sk += '<span style="background:' + LY_NER[k] + (k >= 2 ? ";color:#fff" : "") + '">−' + g(LY_GRANSER[k]) + "</span>";
  sk += '<span class="m">svag</span>'; for (let k = 0; k < LY_UPP.length; k++) sk += '<span style="background:' + LY_UPP[k] + (k >= 3 ? ";color:#fff" : "") + '">+' + g(LY_GRANSER[k]) + "</span>";
  const t0 = lyDtgTid(m.dtg);
  e.innerHTML = esc(lyTidTxt(lyGiltig(m, LY.i))) + " <span style='font-weight:600'>(+" + LY.i * m.steg_h + " h)</span>" +
    "<small class='lyFet'>Storskaligt lyft · " + LY_NAMN[LY.modell] + " " + esc(lyTidTxt(t0)) + "</small>" +
    "<small class='lyLitet'>Färg: termalvinden " + m.nivaer[0] + "–" + m.nivaer[2] + " hPa för in virvling på " + m.nivaer[1] + " hPa</small>" +
    "<small class='lyLitet'>Linjer: höjd " + m.nivaer[1] + " hPa, dam (var 4:e)</small>" +
    "<div class='lySkala'>" + sk + "</div><div class='lySkalaText'><span style='color:#1e3a8a'>◀ sjunkning</span><span style='font-weight:500;color:var(--dim,#64748b)'>·10⁻⁹ s⁻²</span><span style='color:#b91c1c'>lyft ▶</span></div>";
  e.hidden = false;
}
function lyNarmastNu(m, mal) {   // steget närmast tiden mal (ms)
  let b = 0, bd = Infinity; for (let i = 0; i < m.n; i++) { const a = Math.abs(lyGiltig(m, i) - mal); if (a < bd) { bd = a; b = i; } } return b;
}
function lySteg(d) { const m = lyM(); if (!m) return; const ny = Math.max(0, Math.min(m.n - 1, LY.i + d)); if (ny === LY.i) return; LY.i = ny; LY.tid = lyGiltig(m, ny); lyRita(); }
function lyVy() {   // IFS: hela Europakartan. MEPS: MEPS-rutan. Bara när fliken öppnas - vid modellbyte står kartan kvar.
  if (typeof satVb !== "function" || lage !== "lyft") return;
  const a = kartAspekt();
  if (LY.modell === "ifs" && KARTA_EU) { const G = KARTA_EU, w = Math.max(G.x1 - G.x0, (G.y1 - G.y0) / a); satVb((G.x0 + G.x1) / 2 - w / 2, (G.y0 + G.y1) / 2 - w * a / 2, w); }
  else { const w = Math.max(KX, KY / a) * 1.08; satVb(KX / 2 - w / 2, KY / 2 - w * a / 2, w); }
}
function lyModell(k) {
  if (k === LY.modell) return; LY.modell = k; lagra("mt:lyftModell", k);
  const m = lyM(); if (m) LY.i = lyNarmastNu(m, LY.tid || Date.now());   // samma giltighetstid i den andra modellen (närmaste steg)
  lyRita();   // 13/12 (Jakob): kartan står kvar i samma utsnitt och zoom - då syns skillnaden mellan modellerna direkt
}
// anropas från kartTips i index.html
function lyTips(e) {
  const d = LY.nu; if (!d || typeof kartPunkt !== "function") return false;
  const p = kartPunkt(e), o = d.o, fx = (p.x - o.x0) / o.s, fy = (KY - 1 - p.y - o.y0) / o.s;
  if (fx < 0 || fy < 0 || fx > o.nx - 1 || fy > o.ny - 1) return false;
  const i0 = Math.min(o.nx - 2, Math.floor(fx)), j0 = Math.min(o.ny - 2, Math.floor(fy)), tx = fx - i0, ty = fy - j0, a = j0 * o.nx + i0;
  const bil = (f, sakn) => { const v = [f[a], f[a + 1], f[a + o.nx], f[a + o.nx + 1]]; if (v.some(x => x === sakn || x !== x)) return NaN; return (v[0] * (1 - tx) + v[1] * tx) * (1 - ty) + (v[2] * (1 - tx) + v[3] * tx) * ty; };
  const A = bil(d.q, -128) * (LY.idx.q_steg || 1e-10) * 1e9, z = bil(d.z, NaN), m = lyM();
  if (A !== A && z !== z) return false;
  const ord = A !== A ? "utanför fältet" : Math.abs(A) < LY_GRANSER[0] ? "svag forcering" : A > 0 ? "lyft" : "sjunkning";
  const tak = Math.abs(A) >= 12.6 ? " (minst – skalan tar slut)" : "";
  visaKTips((A === A ? "<b>" + lyTal(A, 1) + " ·10⁻⁹ s⁻²</b> – " + ord + tak : ord) + (z === z ? "\n" + (m ? m.nivaer[1] : "") + " hPa: " + (z / 10).toFixed(0) + " dam" : "") +
    "\n<span style='color:#6b7280;font-size:11px'>Forcering, inte vertikalhastighet</span>", e.clientX + 14, e.clientY + 14, true);
  return true;
}
function lyForklaring() {
  const e = $("lyForkl"); if (!e || e.childNodes.length) return;
  const ruta = (f, t) => '<span class="lyRuta"><i style="background:' + f + '"></i>' + t + '</span>';
  let h = '<b>Sjunkning</b> '; for (let k = LY_NER.length - 1; k >= 0; k--) h += ruta(LY_NER[k], "−" + String(LY_GRANSER[k]).replace(".", ","));
  h += ' <span class="dim">svag</span> '; for (let k = 0; k < LY_UPP.length; k++) h += ruta(LY_UPP[k], "+" + String(LY_GRANSER[k]).replace(".", ","));
  e.innerHTML = h + ' <b>Lyft</b> <span class="dim">(·10⁻⁹ s⁻², gränsen är klassens nedre värde) · svarta linjer = höjd i dam, var 4:e dam</span>';
}
function lyftLage(nytt) {
  const pa = nytt === "lyft", v = $("vyLyft"); if (!v) return; v.hidden = !pa; $("flikLyft").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("lyft", pa);
  if (!pa) { const g = $("kLyft"); if (g) g.textContent = ""; LY.nu = null; LY.vyn = ""; const sk = $("kartTidLyft"); if (sk) { sk.hidden = true; sk.textContent = ""; } return; }
  $("underrubrik").textContent = "Konvektion · storskaligt lyft enligt Trenberth (IFS och MEPS medlem 0)";
  lyForklaring();
  const vy = () => { if (lage === "lyft" && LY.vyn !== "ja") { LY.vyn = "ja"; lyVy(); } };
  if (typeof tafLaddaEuropa === "function") tafLaddaEuropa().then(() => setTimeout(vy, 0)).catch(vy); else vy();
  lyIndex().then(() => { if (lage !== "lyft") return; const m = lyM();
    if (!m && LY.idx) { const andra = LY.modell === "ifs" ? "meps" : "ifs"; if (LY.idx[andra] && LY.idx[andra].dtg) { LY.modell = andra; } }   // vald modell saknas: visa den andra
    const m2 = lyM(); if (m2) LY.i = lyNarmastNu(m2, LY.tid || Date.now());
    lyRita(); });
}
(function lyInit() {
  if (!$("flikLyft")) return;
  $("flikLyft").addEventListener("click", () => bytLage("lyft"));
  for (const k of ["ifs", "meps"]) { const b = $("lyM_" + k); if (b) b.addEventListener("click", () => lyModell(k)); }
  $("lyBak").addEventListener("click", () => lySteg(-1)); $("lyFram").addEventListener("click", () => lySteg(1));
  $("lyNu").addEventListener("click", () => { const m = lyM(); if (!m) return; LY.tid = Date.now(); LY.i = lyNarmastNu(m, LY.tid); lyRita(); });
  $("lyReglage").addEventListener("input", e => { const m = lyM(); if (!m) return; LY.i = +e.target.value; LY.tid = lyGiltig(m, LY.i); clearTimeout(LY.tim); lyTexter(); LY.tim = setTimeout(lyRita, 60); });
  $("lyUppdatera").addEventListener("click", () => lyIndex(true).then(() => { const m = lyM(); if (m) LY.i = lyNarmastNu(m, LY.tid || Date.now()); lyRita(); }));
  document.addEventListener("keydown", ev => { if (lage !== "lyft" || ev.altKey || ev.ctrlKey || ev.metaKey) return; const t = ev.target.tagName; if (t === "INPUT" && ev.target.type !== "range" || t === "SELECT" || t === "TEXTAREA") return;
    if (ev.key === "ArrowLeft") { lySteg(-1); ev.preventDefault(); } else if (ev.key === "ArrowRight") { lySteg(1); ev.preventDefault(); } });
  const svg = $("karta"); let et = 0;
  if (window.MutationObserver && svg) new MutationObserver(() => { if (lage !== "lyft") return; clearTimeout(et); et = setTimeout(lyEtiketter, 200); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  setInterval(() => { if (lage === "lyft" && !document.hidden) lyIndex().then(i => { const m = lyM(); if (m && LY.nu && $("lyKorn") && !$("lyKorn").textContent.includes(lyTidTxt(lyDtgTid(m.dtg)))) { LY.i = lyNarmastNu(m, LY.tid || Date.now()); lyRita(); } else lyTexter(); }); }, 5 * 60e3);
  if (typeof lage !== "undefined" && lage === "lyft") lyftLage("lyft");
})();
