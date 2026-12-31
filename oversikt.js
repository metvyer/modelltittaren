// oversikt.js - 31/12 (Jakob "Kör"): ÖVERSIKT I FAVORITER - en väderkarta som kombinerar flera fält (medlem 0, MBR0)
// Inspiration: SMHI:s PMP-karta. Lager (nerifrån): höga moln (ljusblått), medelhöga (brunt), låga (gult, orange när
// molnbasen är under 1000 ft), nederbörd som snedstreck (tätare/tjockare = mer, färg efter typ), duggregn som
// kommatecken, sikt i rött (streckat < 5 km, rutigt < 1000 m), isobarer med L/H, temperatur 2 m (röd plus, blå minus)
// och vind 10 m (vindpilar). Molnmängd: ljus = SCT (3-4/8), mörk = BKN/OVC (5/8 eller mer).
// Ur den förhämtade översikten (R2): lm/mm/hm, bas, sikt, nb, ptyp, t2, u10, v10; isobarerna ur QFF för hela MEPS-området (qff.js, 10 km).
// Rastret ritas om för det som syns på skärmen vid varje zoom/panorering (skarpa streck), och tal/pilar blir tätare
// ju mer man zoomar in. Upplägg: Allt / Flyg / Synoptisk / Eget (bockarna), Låga moln: genomskinligt / rastrerat / kontur.
const OVS = { pa: false, data: null, nyckel: "", laddar: false, timer: 0, minne: new Map(), forDtg: "" };
// 31/12 (Jakob: "Översikt laddar om varje gång man byter tid"): avkodade fält sparas i minnet (dtg:v:t), och när Översikt
// slås på laddas ALLA förhämtade timmar i bakgrunden (4 åt gången) - som de andra favoriterna. Filerna är samma som
// de andra favoriterna använder, så det man redan tittat på (nederbörd, sikt …) ligger i webbläsarens cache.
const OVS_V = ["lm", "mm", "hm", "bas", "sikt", "nb", "ptyp", "qff", "t2", "u10", "v10"];
const favOvsPa = () => typeof fav !== "undefined" && fav && OVS.pa;
const OVS_LAGER = [["hm", "Höga moln"], ["mm", "Medelhöga moln"], ["lm", "Låga moln"], ["nb", "Nederbörd"], ["dz", "Duggregn"], ["sikt", "Sikt"], ["iso", "Isobarer"], ["t", "Temperatur"], ["vind", "Vind"]];
const OVS_UPP = {
  allt: { namn: "Allt", lager: ["hm", "mm", "lm", "nb", "dz", "sikt", "iso", "t", "vind"] },
  flyg: { namn: "Flyg", lager: ["lm", "nb", "dz", "sikt", "iso"], tunnIso: true },
  syn: { namn: "Synoptisk", lager: ["hm", "mm", "nb", "iso", "t", "vind"], tunnMoln: true },
};
const OVS_F = {   // färger (r, g, b)
  hm: [[186, 226, 250], [125, 196, 240]], mm: [[214, 190, 160], [168, 130, 92]], lm: [[253, 230, 120], [240, 196, 40]], lmLag: [[252, 205, 95], [238, 158, 28]],
  regn: [22, 140, 60], sno: [37, 99, 235], bland: [8, 145, 178], under: [192, 38, 211], sikt: [220, 38, 38] };
function ovsInst() {
  let u = lasa("mt:ovsUpp") || "allt"; if (!OVS_UPP[u] && u !== "eget") u = "allt";
  let eg = null; try { eg = JSON.parse(lasa("mt:ovsEget") || "null"); } catch (e) {}
  const lager = new Set(u === "eget" && Array.isArray(eg) ? eg : OVS_UPP[u === "eget" ? "allt" : u].lager);
  const lag = ["genom", "raster", "kontur", "brun"].includes(lasa("mt:ovsLag")) ? lasa("mt:ovsLag") : "genom";
  return { u, lager, lag, tunnIso: u === "flyg", tunnMoln: u === "syn" };
}
// ---------- data ur den förhämtade översikten ----------
function ovsGiltig() { return typeof favOvrGiltig === "function" ? favOvrGiltig() : Math.round(Date.now() / 3600e3) * 3600e3; }
async function ovsFalt(idx, v, t) {
  const nk = idx.dtg + ":" + v + ":" + t + ":" + ((idx.m0_saknas || []).includes(v) ? "s" : "k");
  if (OVS.minne.has(nk)) return OVS.minne.get(nk);
  const f = await ovsFalt0(idx, v, t); OVS.minne.set(nk, f);
  if (OVS.minne.size > 1500) OVS.minne.delete(OVS.minne.keys().next().value);
  return f;
}
async function ovsFalt0(idx, v, t) {
  const lang = idx.lang && idx.lang.tider.includes(t), S = lang ? idx.lang.s : svS(idx, v);
  const NY = Math.floor((idx.y1 - idx.y0) / S) + 1, NX = Math.floor((idx.x1 - idx.x0) / S) + 1, n = NY * NX;
  if (!(idx.v || []).includes(v)) return null;
  const q = ["sikt", "bas", "ptyp", "lm", "mm", "hm"].includes(v) ? ((idx.m0_saknas || []).includes(v) ? "s" : "k") : "";
  // 31/12: egen liten fil med bara medlem 0 (m0_<v>_<t>, ca 0,1 MB) om förhämtningen har gjort den - annars hela ensemblefilen
  let d = (idx.m0f || []).includes(v) ? await svFil(idx.dtg, "m0_" + v, t, idx.bas, q) : null;
  if (!d) d = await svFil(idx.dtg, v, t, idx.bas, q); if (!d) return null;
  const b16 = v === "nb" || v === "qff", ut = new Float32Array(n).fill(NaN);
  if (b16) { const u = new Uint16Array(d.buffer, d.byteOffset, d.byteLength >> 1), st = (idx.vsteg && idx.vsteg[v]) || 0.1;
    for (let i = 0; i < n && i < u.length; i++) if (u[i] !== 65535) ut[i] = u[i] * st; }
  else for (let i = 0; i < n && i < d.length; i++) { const c = d[i]; if (c === 255) continue;
    ut[i] = v === "sikt" || v === "bas" || v === "t2" ? (PPARAM[v].tabell ? PPARAM[v].tabell[c] : c) : v === "u10" || v === "v10" ? c * 0.5 - 64 : c; }
  let tom = true; for (let i = 0; i < n; i++) if (isFinite(ut[i])) { tom = false; break; }
  return tom ? null : { v, S, NY, NX, d: ut };
}
async function ovsLadda() {
  const idx = await svIndex(); if (!idx || !idx.dtg) { status("Översikt: ingen förhämtad översikt hittades.", "fel"); return null; }
  const giltig = ovsGiltig(), t0 = Math.round((giltig - dtgDatum(idx.dtg).getTime()) / 3600e3);
  const tider = idx.tider || []; let t = tider.includes(t0) ? t0 : tider.filter(x => x <= t0).pop(); if (t === undefined) t = tider[0];
  const ny = idx.dtg + ":" + t + ":" + (idx.m0_saknas || []).join(","); if (OVS.data && OVS.nyckel === ny) return OVS.data;
  if (!OVS.minne.has(idx.dtg + ":t2:" + t + ":k") && !OVS.minne.has(idx.dtg + ":nb:" + t + ":k")) status("Översikt: laddar +" + t + " h …");
  const F = {};
  ovsForladda(idx);
  // 31/12: QFF för hela området först - lyckas den behövs inte Sverigerutans qff-fil (hela ensemblen, ca 0,5 MB per timme)
  let QH = null; const gT = dtgDatum(idx.dtg).getTime() + t * 3600e3;
  if (typeof qffFalt === "function") try { const q = await qffFalt(gT);
    if (q && q.f && q.o) QH = { d: typeof qffJamna === "function" ? qffJamna(q.f, q.o) : q.f, NY: q.o.ny, NX: q.o.nx, S: q.o.s, x0: q.o.x0, y0: q.o.y0 }; } catch (e) {}
  const V = OVS_V.filter(v => !(v === "qff" && QH));
  await Promise.all(V.map(async v => { F[v] = await ovsFalt(idx, v, t); }));
  // medlem 0:s det-fält (moln, molnbas, sikt, typ) saknas tills det-körningen är klar - ta dem då ur förra körningens
  // medlem 0 vid samma giltighetstid (samma reserv som nederbördstypen i Favoriter)
  const ers = [];
  if (typeof ENS_LAGG_H !== "undefined") { const fr = dtgText(new Date(dtgDatum(idx.dtg).getTime() - ENS_LAGG_H * 3600e3));
    const sakn = V.filter(v => !F[v] && ["lm", "mm", "hm", "bas", "sikt", "ptyp"].includes(v));
    if (sakn.length) { const idxF = await svIndexKor(fr); if (idxF && (idxF.tider || []).includes(t + ENS_LAGG_H))
      await Promise.all(sakn.map(async v => { const f = await ovsFalt(idxF, v, t + ENS_LAGG_H); if (f) { F[v] = f; ers.push(v); } })); } }
  // nederbörd per timme = skillnaden mot förra tiden i översikten (förlängningen: 3 h -> delat med 3)
  const tp = tider.filter(x => x < t).pop();
  if (F.nb && tp !== undefined) { const a = await ovsFalt(idx, "nb", tp);
    if (a && a.NY === F.nb.NY && a.NX === F.nb.NX) { const h = t - tp; for (let i = 0; i < F.nb.d.length; i++) F.nb.d[i] = isFinite(F.nb.d[i]) && isFinite(a.d[i]) ? Math.max(0, F.nb.d[i] - a.d[i]) / h : NaN; }
    else F.nb = null; }
  else F.nb = null;
  // 31/12 (rapport 48): isobarerna ur QFF för HELA MEPS-området (QH, 10 km, samma som knappen Isobarer) - Sverigerutans qff är reserv
  OVS.data = { idx, t, F, QH, giltig: gT }; OVS.nyckel = ny;
  const saknas = V.filter(v => !F[v] && !(v === "qff" && QH) && v !== "u10" && v !== "v10").map(v => ({ lm: "låga moln", mm: "medelhöga moln", hm: "höga moln", bas: "molnbas", sikt: "sikt", nb: "nederbörd", ptyp: "nederbördstyp", qff: "lufttryck", t2: "temperatur" })[v]);
  const ersN = ers.map(v => ({ lm: "låga", mm: "medelhöga", hm: "höga moln", bas: "molnbas", sikt: "sikt", ptyp: "typ" })[v]);
  // kort statusrad (på mobil blir den en ruta mitt i kartan)
  status("Översikt " + idx.dtg.slice(9, 12) + " +" + t + " h" + (ersN.length ? " · " + ersN.join(", ") + " ur förra körningen" : "") + (saknas.length ? " · saknas: " + saknas.join(", ") : ""));
  return OVS.data;
}
// 31/12 (rapport 50): förladdar BARA små filer med enbart medlem 0 - nedan, plus fälten i idx.m0f (egna m0_-filer, Kör 31/12) (moln lm/mm/hm, nederbördstyp, ca 0,1 MB per timme).
// Sikt, molnbas, nederbörd, T2m och vind ligger i filer med hela ensemblen (ca 8 MB per timme) - att förladda alla
// timmar blev 300-400 MB och tog all bandbredd, så att Sannolikhet stod och "tuggade". De laddas per timme i stället.
// Förladdningen avbryts när man lämnar Översikt (och fortsätter där den var när man kommer tillbaka).
const OVS_FORLADDA = ["lm", "mm", "hm", "ptyp"];
async function ovsForladda(idx) {
  if (OVS.forDtg === idx.dtg) return; OVS.forDtg = idx.dtg;
  const lista = [...OVS_FORLADDA, ...(idx.m0f || []).filter(v => OVS_V.includes(v))];   // 31/12: + fälten med egna medlem 0-filer
  const jobb = []; for (const t of idx.tider || []) for (const v of lista) if ((idx.v || []).includes(v)) jobb.push([v, t]);
  let i = 0, klara = 0;
  const arb = async () => { while (i < jobb.length && OVS.forDtg === idx.dtg) { if (!favOvsPa()) { OVS.forDtg = null; return; } const [v, t] = jobb[i++]; try { await ovsFalt(idx, v, t); } catch (e) {} klara++;
    if (klara % 40 === 0 && favOvsPa()) { const e = $("ovsLadd"); if (e) e.textContent = "Förladdar timmarna: " + Math.round(100 * klara / jobb.length) + " %"; } } };
  await Promise.all([arb(), arb(), arb(), arb()]);
  const e = $("ovsLadd"); if (e) e.textContent = OVS.forDtg === idx.dtg ? ((idx.m0f || []).length ? "Alla " + (idx.tider || []).length + " timmar laddade – tidsstegen går direkt." : "Molnen för alla " + (idx.tider || []).length + " timmar är laddade.") : "";
}
// värde i en kartpunkt (karta: x = ix, y = KY-1-iy) - närmaste ruta
function ovsVid(f, idx, ix, iy) {
  if (!f) return NaN; const yy = Math.round((iy - idx.y0) / f.S), xx = Math.round((ix - idx.x0) / f.S);
  return yy < 0 || xx < 0 || yy >= f.NY || xx >= f.NX ? NaN : f.d[yy * f.NX + xx];
}
const ovsTyp = k => k === 0 ? "dz" : k === 1 ? "regn" : k === 2 ? "bland" : k === 3 || k === 6 || k === 7 ? "sno" : k === 4 ? "fzdz" : k === 5 ? "under" : null;
// ---------- ritning ----------
function ovsRita() {
  const g = $("kOvs"); if (!g) return; g.textContent = ""; if (!favOvsPa() || !OVS.data) return;
  const D = OVS.data, idx = D.idx, F = D.F, I = ovsInst(), L = I.lager, svg = $("karta");
  const cw = Math.max(50, Math.round(svg.clientWidth)), ch = Math.max(50, Math.round(svg.clientHeight)), dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(cw * dpr), H = Math.round(ch * dpr), cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d"), img = ctx.createImageData(W, H), px = img.data, k = dpr;
  // lägg färg c med täckning a ovanpå (första lagret på en tom pixel tar färgen rakt av)
  const blanda = (o, c, a) => { const A = px[o + 3] / 255;
    if (A === 0) { px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255 * a; return; }
    const ut = a + A * (1 - a); for (let j = 0; j < 3; j++) px[o + j] = (c[j] * a + px[o + j] * A * (1 - a)) / ut; px[o + 3] = 255 * ut; };
  // förberäkna rutindex per pixelkolumn/-rad och rutstorlek (närmaste ruta) - snabbt även på stora skärmar
  const IND = {}, ind = S => { if (IND[S]) return IND[S]; const NX = Math.floor((idx.x1 - idx.x0) / S) + 1, NY = Math.floor((idx.y1 - idx.y0) / S) + 1, X = new Int32Array(W), Y = new Int32Array(H);
    for (let x = 0; x < W; x++) { const xx = Math.round((vb.x + (x + 0.5) / W * vb.w - idx.x0) / S); X[x] = xx < 0 || xx >= NX ? -1 : xx; }
    for (let y = 0; y < H; y++) { const yy = Math.round((KY - 1 - (vb.y + (y + 0.5) / H * vb.h) - idx.y0) / S); Y[y] = yy < 0 || yy >= NY ? -1 : yy; }
    return (IND[S] = { X, Y }); };
  const v = (f, x, y) => { if (!f) return NaN; const q = ind(f.S), a = q.X[x], b = q.Y[y]; return a < 0 || b < 0 ? NaN : f.d[b * f.NX + a]; };
  const SCT = 31.25, BKN = 56.25, lmA = I.lag === "genom" ? 0.6 : 0.85, molnA = I.tunnMoln ? 0.35 : 0.7;
  const lmLag = (x, y) => { const b = v(F.bas, x, y); return isFinite(b) && b < 1000; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    // moln: höga, medelhöga, låga
    if (L.has("hm") && F.hm) { const c = v(F.hm, x, y); if (c >= SCT) blanda(o, OVS_F.hm[c >= BKN ? 1 : 0], molnA); }
    if (L.has("mm") && F.mm) { const c = v(F.mm, x, y); if (c >= SCT) blanda(o, OVS_F.mm[c >= BKN ? 1 : 0], molnA); }
    if (L.has("lm") && F.lm) { const c = v(F.lm, x, y);
      if (c >= SCT) { const col = (lmLag(x, y) ? OVS_F.lmLag : OVS_F.lm)[c >= BKN ? 1 : 0];
        // 31/12 (Jakob): "brun" - de medelhöga (bruna) ligger överst; där det finns medelhöga blir de låga prickar
        // ovanpå det bruna, utan medelhöga ritas de låga heltäckande som vanligt
        if (I.lag === "brun") { const mmc = L.has("mm") && F.mm ? v(F.mm, x, y) : NaN;
          if (mmc >= SCT) { const sx = x / k, sy = y / k, r = (sx % 5 - 2.5) ** 2 + (sy % 5 - 2.5) ** 2; if (r < (c >= BKN ? 1.1 : 0.6)) blanda(o, col, 1); }   // 31/12: mindre prickar (två gånger)
          else blanda(o, col, 0.85); }
        else if (I.lag === "genom") blanda(o, col, lmA);
        else if (I.lag === "raster") { const sx = x / k, sy = y / k, r = (sx % 5 - 2.5) ** 2 + (sy % 5 - 2.5) ** 2; if (r < (c >= BKN ? 3.2 : 1.8)) blanda(o, col, 0.95); }
        else { // kontur: kant där grannen (3 px bort) inte har låga moln
          const d = Math.round(2 * k), nb_ = (xx, yy) => xx < 0 || yy < 0 || xx >= W || yy >= H || !(v(F.lm, xx, yy) >= SCT);
          if (nb_(x - d, y) || nb_(x + d, y) || nb_(x, y - d) || nb_(x, y + d)) blanda(o, col, 1); } } }
    // nederbörd: snedstreck "/" - tätare och tjockare ju mer (mm/h); färg efter typ (duggregn ritas som kommatecken)
    if (L.has("nb") && F.nb) { const r = v(F.nb, x, y);
      if (r >= 0.1) { const ty = ovsTyp(v(F.ptyp, x, y)); if (!(ty === "dz" || ty === "fzdz") || r >= 0.5) {
        const col = ty === "sno" ? OVS_F.sno : ty === "bland" ? OVS_F.bland : ty === "under" || ty === "fzdz" ? OVS_F.under : OVS_F.regn;
        const [sp, br, a] = r < 0.5 ? [11, 1.1, 0.75] : r < 2 ? [7, 1.6, 0.85] : [4.5, 2.1, 0.95];
        const q = ((x - y) / k % sp + sp) % sp; if (q < br) blanda(o, col, a); } } }
    // sikt: "\" streckat < 5 km, rutigt < 1000 m
    if (L.has("sikt") && F.sikt) { const s = v(F.sikt, x, y);
      if (s < 5000) { const sp = 7, q1 = ((x + y) / k % sp + sp) % sp, q2 = ((x - y) / k % sp + sp) % sp;
        if (q1 < 1.3 || (s < 1000 && q2 < 1.3)) blanda(o, OVS_F.sikt, 0.85); } }
  }
  ctx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: cv.toDataURL(), x: vb.x, y: vb.y, width: vb.w, height: vb.h, preserveAspectRatio: "none", style: "pointer-events:none" }));
  const pm = vb.w / cw;   // kartenheter per skärmpixel
  // isobarer (marching squares på qff-rutnätet)
  if (L.has("iso") && (D.QH || F.qff)) ovsIsobarer(g, D.QH || F.qff, D.QH || idx, pm, I.tunnIso);
  // duggregn: kommatecken (grönt), underkylt duggregn: rött kommatecken, underkylt regn (>= 0,1 mm/h): eget rött tecken
  if (L.has("dz") && F.ptyp && F.nb) { const st = Math.max(1, Math.round(38 * pm)), gs = el("g", { "pointer-events": "none" }); g.appendChild(gs);
    for (let my = Math.ceil(vb.y / st) * st; my < vb.y + vb.h; my += st) for (let mx = Math.ceil(vb.x / st) * st; mx < vb.x + vb.w; mx += st) {
      const iy = KY - 1 - my, ty = ovsTyp(ovsVid(F.ptyp, idx, mx, iy)), r = ovsVid(F.nb, idx, mx, iy);
      if (ty === "under" && r >= 0.1) { ovsUnderRegn(gs, mx, my, pm); continue; }   // 31/12: underkylt regn får eget tecken
      if (!(r >= 0.02) || (ty !== "dz" && ty !== "fzdz")) continue;
      ovsDugg(gs, mx, my, pm, ty === "fzdz"); } }
  // temperatur 2 m och vindpilar - tätare ju mer man zoomar in
  const st = Math.max(1, Math.round(44 * pm));   // 31/12 (Jakob): tätare (förut 64 px)
  if ((L.has("t") && F.t2) || (L.has("vind") && F.u10 && F.v10)) { const gt = el("g", { "pointer-events": "none" }); g.appendChild(gt);
    for (let my = Math.ceil(vb.y / st) * st + st / 2; my < vb.y + vb.h; my += st) for (let mx = Math.ceil(vb.x / st) * st + st / 2; mx < vb.x + vb.w; mx += st) {
      const iy = KY - 1 - my;
      if (L.has("vind") && F.u10 && F.v10) { const u = ovsVid(F.u10, idx, mx, iy), w = ovsVid(F.v10, idx, mx, iy); if (isFinite(u) && isFinite(w)) ovsPil(gt, mx - 7 * pm, my, u, w, pm); }
      if (L.has("t") && F.t2) { const T = ovsVid(F.t2, idx, mx, iy); if (isFinite(T))
        gt.appendChild(el("text", { x: mx + 5 * pm, y: my + 4 * pm, "font-size": 10.5 * pm, "font-weight": 700, fill: T < 0 ? "#1d4ed8" : "#b91c1c", stroke: "#fff", "stroke-width": 2.5 * pm, "paint-order": "stroke" }, String(Math.round(T)))); }
    } }
  // rubrik i kartan
  const d = new Date(D.giltig), dag = ["Sön", "Mån", "Tis", "Ons", "Tor", "Fre", "Lör"][d.getUTCDay()];
  // 31/12 (rapport 53): rubriken i en vit ruta (som de andra kartornas rubrik) - annars hamnade den bland T, vind och isobarer
  const rr = el("rect", { x: vb.x + 4 * pm, y: vb.y + 4 * pm, width: 10, height: 22 * pm, rx: 4 * pm, fill: "#fff", "fill-opacity": 0.93, stroke: "#cbd5e1", "stroke-width": 0.8 * pm, style: "pointer-events:none" });
  const tx = el("text", { x: vb.x + 10 * pm, y: vb.y + 20 * pm, "font-size": 14 * pm, "font-weight": 700, fill: "#111", style: "pointer-events:none" },
    "Översikt MBR0 · " + dag + " " + String(d.getUTCHours()).padStart(2, "0") + " UTC · körning " + idx.dtg.slice(9, 12) + " +" + D.t);
  g.append(rr, tx); let bw = 0; try { bw = tx.getBBox().width; } catch (e) {} rr.setAttribute("width", (bw || 330 * pm) + 12 * pm);
}
// 31/12 (Jakob): standardtecknet för duggregn - en fylld prick med en krok nedåt åt vänster (som ett kommatecken).
// Underkylt duggregn: samma tecken i rött (31/12: utan den vågiga linjen - Jakob).
function ovsDugg(g, x, y, pm, frys) {
  const r = 2.6 * pm, f = frys ? "#dc2626" : "#15803d";
  g.appendChild(el("circle", { cx: x, cy: y, r, fill: f, stroke: "#fff", "stroke-width": 0.8 * pm, "paint-order": "stroke" }));
  g.appendChild(el("path", { d: "M" + (x + r * 0.9) + " " + (y + r * 0.2) + "Q" + (x + r * 0.8) + " " + (y + r * 2.6) + " " + (x - r * 1.1) + " " + (y + r * 3.3), fill: "none", stroke: f, "stroke-width": 1.5 * pm, "stroke-linecap": "round" }));
}
// 31/12 (Jakob): underkylt regn - röd prick i den vänstra slingan av en liggande S-kurva (som SYNOP-tecknet för underkylt regn)
function ovsUnderRegn(g, x, y, pm) {
  const r = 2.6 * pm, f = "#dc2626", P = (a, b) => (x + a * r).toFixed(2) + " " + (y + b * r).toFixed(2);
  g.appendChild(el("circle", { cx: x - r * 0.9, cy: y, r, fill: f, stroke: "#fff", "stroke-width": 0.8 * pm, "paint-order": "stroke" }));
  g.appendChild(el("path", { d: "M" + P(0.5, -2.4) + "C" + P(-4.4, -3.2) + " " + P(-4.4, 3.2) + " " + P(0.5, 2.4) + "C" + P(2, 1.6) + " " + P(2.8, -1.2) + " " + P(4.2, -2.4),
    fill: "none", stroke: f, "stroke-width": 1.3 * pm, "stroke-linecap": "round", "paint-order": "stroke" }));
}
// vindpil (knop): stav mot där vinden kommer ifrån, fjädrar 10 kt, halva 5 kt, flagga 50 kt. u, w gitterriktade m/s.
function ovsPil(g, x, y, u, w, pm) {
  const kt = Math.hypot(u, w) * 1.943844; if (kt < 2.5) { g.appendChild(el("circle", { cx: x, cy: y, r: 3 * pm, fill: "none", stroke: "#111", "stroke-width": pm })); return; }
  const dx = -u / Math.hypot(u, w), dy = w / Math.hypot(u, w), Ls = 17 * pm, ex = x + dx * Ls, ey = y + dy * Ls, nx = -dy, ny = dx;   // kartans y nedåt
  let d = "M" + x.toFixed(2) + " " + y.toFixed(2) + "L" + ex.toFixed(2) + " " + ey.toFixed(2), rest = Math.round(kt / 5) * 5, p = 0;
  while (rest >= 50) { const ax = ex - dx * p, ay = ey - dy * p; d += "M" + ax + " " + ay + "L" + (ax + nx * 9 * pm - dx * 2 * pm) + " " + (ay + ny * 9 * pm - dy * 2 * pm) + "L" + (ax - dx * 5 * pm) + " " + (ay - dy * 5 * pm) + "Z"; p += 7 * pm; rest -= 50; }
  while (rest >= 10) { const ax = ex - dx * p, ay = ey - dy * p; d += "M" + ax + " " + ay + "L" + (ax + nx * 9 * pm + dx * 3 * pm) + " " + (ay + ny * 9 * pm + dy * 3 * pm); p += 4 * pm; rest -= 10; }
  if (rest >= 5) { if (p === 0) p = 4 * pm; const ax = ex - dx * p, ay = ey - dy * p; d += "M" + ax + " " + ay + "L" + (ax + nx * 4.5 * pm + dx * 1.5 * pm) + " " + (ay + ny * 4.5 * pm + dy * 1.5 * pm); }
  g.appendChild(el("path", { d, stroke: "#111", "stroke-width": 1.2 * pm, fill: "#111" }));
}
function ovsIsobarer(g, f, idx, pm, tunn) {
  const steg = vb.w < 160 ? 2 : 4, NY = f.NY, NX = f.NX, S = f.S, val = (y, x) => f.d[y * NX + x];
  let lo = Infinity, hi = -Infinity; for (const q of f.d) if (isFinite(q)) { if (q < lo) lo = q; if (q > hi) hi = q; }
  if (!isFinite(lo)) return;
  const kx = x => idx.x0 + x * S, ky = y => KY - 1 - (idx.y0 + y * S), gi = el("g", { "pointer-events": "none" }); g.appendChild(gi);
  // bara den del som syns (+ marginal)
  const y0 = Math.max(0, Math.floor((KY - 1 - (vb.y + vb.h) - idx.y0) / S) - 1), y1 = Math.min(NY - 2, Math.ceil((KY - 1 - vb.y - idx.y0) / S) + 1);
  const x0 = Math.max(0, Math.floor((vb.x - idx.x0) / S) - 1), x1 = Math.min(NX - 2, Math.ceil((vb.x + vb.w - idx.x0) / S) + 1);
  const lagda = [], ledig = (x, y) => lagda.every(([a, b]) => Math.hypot(a - x, b - y) > 120 * pm);   // 31/12: etiketterna krockade
  for (let niv = Math.ceil(lo / steg) * steg; niv <= hi; niv += steg) {
    let d = ""; const etik = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const a = val(y, x), b = val(y, x + 1), c = val(y + 1, x + 1), e = val(y + 1, x); if (!(isFinite(a) && isFinite(b) && isFinite(c) && isFinite(e))) continue;
      const p = []; const kant = (v1, v2, x1_, y1_, x2_, y2_) => { if ((v1 < niv) !== (v2 < niv)) { const t = (niv - v1) / (v2 - v1); p.push([kx(x1_ + (x2_ - x1_) * t), ky(y1_ + (y2_ - y1_) * t)]); } };
      kant(a, b, x, y, x + 1, y); kant(b, c, x + 1, y, x + 1, y + 1); kant(e, c, x, y + 1, x + 1, y + 1); kant(a, e, x, y, x, y + 1);
      for (let i = 0; i + 1 < p.length; i += 2) { d += "M" + p[i][0].toFixed(2) + " " + p[i][1].toFixed(2) + "L" + p[i + 1][0].toFixed(2) + " " + p[i + 1][1].toFixed(2); if ((x * 7 + y * 13) % 53 === 0) etik.push(p[i]); }
    }
    if (!d) continue;
    const huvud = niv % 8 === 0 && !tunn;
    gi.appendChild(el("path", { d, fill: "none", stroke: "#111", "stroke-width": (tunn ? 0.8 : huvud ? 2 : 1.3) * pm, "stroke-linecap": "round" }));
    for (const [ex, ey] of etik) if (ex > vb.x && ex < vb.x + vb.w && ey > vb.y && ey < vb.y + vb.h && ledig(ex, ey) && (lagda.push([ex, ey]), true))
      gi.appendChild(el("text", { x: ex, y: ey, "font-size": 11 * pm, "text-anchor": "middle", fill: "#111", stroke: "#fff", "stroke-width": 3 * pm, "paint-order": "stroke" }, String(Math.round(niv))));
  }
  // L och H: lokala min/max i ett fönster (ca 200 km) med minst 2 hPa djup
  const R = Math.max(4, Math.round(80 / S));
  for (let y = Math.max(R, y0); y <= Math.min(NY - 1 - R, y1); y += 2) for (let x = Math.max(R, x0); x <= Math.min(NX - 1 - R, x1); x += 2) {
    const c = val(y, x); if (!isFinite(c)) continue; let min = true, max = true, mn = Infinity, mx = -Infinity;
    for (let j = -R; j <= R && (min || max); j += 2) for (let i = -R; i <= R; i += 2) { const q = val(y + j, x + i); if (!isFinite(q)) continue; if (q < c) min = false; if (q > c) max = false; mn = Math.min(mn, q); mx = Math.max(mx, q); }
    if ((min && mx - c >= 2) || (max && c - mn >= 2)) {
      gi.appendChild(el("text", { x: kx(x), y: ky(y), "font-size": 26 * pm, "font-weight": 800, "text-anchor": "middle", fill: min ? "#b91c1c" : "#1d4ed8", stroke: "#fff", "stroke-width": 3 * pm, "paint-order": "stroke" }, min ? "L" : "H"));
      gi.appendChild(el("text", { x: kx(x), y: ky(y) + 14 * pm, "font-size": 11 * pm, "font-weight": 700, "text-anchor": "middle", fill: "#111", stroke: "#fff", "stroke-width": 2.5 * pm, "paint-order": "stroke" }, String(Math.round(c)))); }
  }
}
// ---------- läget ----------
async function ovsTid() {
  if (!favOvsPa()) return; clearTimeout(OVS.timer);
  OVS.timer = setTimeout(async () => { if (!favOvsPa()) return; try { await ovsLadda(); } catch (e) { status("Översikt: kunde inte ladda (" + e.message + ")", "fel"); } ovsRita(); ovsForkl(); }, 120);
}
function ovsVy() { if (favOvsPa() && OVS.data) ovsRita(); }
function favOvsIn() {
  if (typeof favOvrAv === "function") favOvrAv();
  if (typeof komboVal === "function" && $("pKombo") && $("pKombo").value) komboVal("");
  if (P.detalj && typeof favDetaljAv === "function") favDetaljAv();
  OVS.pa = true; document.body.classList.add("favOvs"); $("favOvsBox").hidden = false; ovsKnapp();
  if (typeof favMarkera === "function") favMarkera(); if (typeof probVisa === "function") probVisa(); ovsTid();
}
function favOvsAv() {
  if (!OVS.pa) return; OVS.pa = false; document.body.classList.remove("favOvs"); $("favOvsBox").hidden = true; const g = $("kOvs"); if (g) g.textContent = ""; ovsKnapp();
}
function ovsKnapp() { const b = $("favOvsKnapp"); if (b) b.setAttribute("aria-pressed", String(OVS.pa)); const r = $("favOvs"); if (r && r.closest(".favrad")) r.closest(".favrad").classList.toggle("favAktiv", OVS.pa); }
function ovsForkl() {
  const e = $("ovsForkl"); if (!e) return; const I = ovsInst(), L = I.lager, sw = (c, txt, extra) => '<span><i style="background:rgb(' + c.join(",") + ')' + (extra || "") + '"></i>' + txt + "</span>";
  let h = "";
  if (L.has("lm")) h += sw(OVS_F.lm[0], "låga SCT") + sw(OVS_F.lm[1], "låga BKN+") + sw(OVS_F.lmLag[1], "låga, bas < 1000 ft");
  if (L.has("mm")) h += sw(OVS_F.mm[0], "medel SCT") + sw(OVS_F.mm[1], "medel BKN+");
  if (L.has("hm")) h += sw(OVS_F.hm[0], "höga SCT") + sw(OVS_F.hm[1], "höga BKN+");
  if (L.has("nb")) h += sw(OVS_F.regn, "regn") + sw(OVS_F.sno, "snö") + sw(OVS_F.bland, "snöblandat") + sw(OVS_F.under, "underkylt") + "<span>glesa streck &lt; 0,5 · tätare 0,5–2 · täta &gt; 2 mm/h</span>";
  if (L.has("dz")) h += '<span><svg width="12" height="14" viewBox="-6 -5 12 14"><circle r="2.6" fill="#15803d"/><path d="M2.3 0.5Q2 6.8-2.9 8.6" fill="none" stroke="#15803d" stroke-width="1.5" stroke-linecap="round"/></svg> duggregn · <svg width="12" height="14" viewBox="-6 -5 12 14"><circle r="2.6" fill="#dc2626"/><path d="M2.3 0.5Q2 6.8-2.9 8.6" fill="none" stroke="#dc2626" stroke-width="1.5" stroke-linecap="round"/></svg> underkylt duggregn · <svg width="24" height="16" viewBox="-12 -8 24 16"><circle cx="-2.3" r="2.6" fill="#dc2626"/><path d="M1.3-6.2C-11.4-8.3-11.4 8.3 1.3 6.2C5.2 4.2 7.3-3.1 10.9-6.2" fill="none" stroke="#dc2626" stroke-width="1.3" stroke-linecap="round"/></svg> underkylt regn</span>';
  if (L.has("sikt")) h += '<span style="color:#dc2626">⧄ sikt &lt; 5 km · ▦ &lt; 1000 m</span>';
  if (L.has("t")) h += '<span><b style="color:#b91c1c">5</b>/<b style="color:#1d4ed8">-3</b> temperatur 2 m</span>';
  e.innerHTML = h;
}
(function ovsInit() {
  const box = $("favOvs"); if (!box) return;
  const b = document.createElement("button"); b.className = "sek liten"; b.id = "favOvsKnapp"; b.textContent = "MBR0";
  b.title = "Översiktskarta för medlem 0: moln i tre lager, nederbörd med intensitet och typ, duggregn, sikt, isobarer, temperatur och vind – för tiden i tidslinjen (periodens slut). Förhämtat, laddas direkt.";
  b.addEventListener("click", () => { if (OVS.pa) favOvsAv(); else favOvsIn(); if (typeof favMarkera === "function") favMarkera(); });
  box.appendChild(b);
  const ob = $("favOvsBox"); if (!ob) return;
  const I = ovsInst(), upp = document.createElement("select"); upp.className = "liten"; upp.id = "ovsUpp"; upp.title = "Upplägg: vilka lager som visas. Ändrar du en bock blir det Eget (sparas).";
  for (const [k, n] of [["allt", "Allt"], ["flyg", "Flyg"], ["syn", "Synoptisk"], ["eget", "Eget"]]) { const o = document.createElement("option"); o.value = k; o.textContent = "Upplägg: " + n; upp.appendChild(o); }
  upp.value = I.u;
  const lag = document.createElement("select"); lag.className = "liten"; lag.id = "ovsLag"; lag.title = "Hur de låga molnen ritas ovanpå de medelhöga/höga";
  for (const [k, n] of [["genom", "genomskinligt"], ["raster", "rastrerat"], ["kontur", "kontur"], ["brun", "prickar under medelhöga"]]) { const o = document.createElement("option"); o.value = k; o.textContent = "Låga moln: " + n; lag.appendChild(o); }
  lag.value = I.lag;
  const bockar = document.createElement("span"); bockar.className = "ovsBockar";
  const satt = () => { const J = ovsInst(); for (const c of bockar.querySelectorAll("input")) c.checked = J.lager.has(c.value); upp.value = J.u; lag.value = J.lag; };
  for (const [k, n] of OVS_LAGER) { const l = document.createElement("label"), c = document.createElement("input"); c.type = "checkbox"; c.value = k;
    c.addEventListener("change", () => { const val = [...bockar.querySelectorAll("input")].filter(x => x.checked).map(x => x.value); lagra("mt:ovsEget", JSON.stringify(val)); lagra("mt:ovsUpp", "eget"); satt(); ovsRita(); ovsForkl(); });
    l.append(c, " " + n); bockar.appendChild(l); }
  upp.addEventListener("change", () => { lagra("mt:ovsUpp", upp.value); satt(); ovsRita(); ovsForkl(); });
  lag.addEventListener("change", () => { lagra("mt:ovsLag", lag.value); ovsRita(); });
  const fk = document.createElement("div"); fk.id = "ovsForkl"; fk.className = "ovsForkl";
  const ld = document.createElement("div"); ld.id = "ovsLadd"; ld.className = "dim"; ld.style.fontSize = "11.5px";
  ob.append(upp, " ", lag, bockar, fk, ld); satt(); ovsForkl();
  // andra favoriter avslutar Översikt (de anropar favOvrAv), och Övriga fält avslutar den också
  if (typeof favOvrAv === "function") { const o1 = favOvrAv; favOvrAv = function () { favOvsAv(); return o1.apply(this, arguments); }; }
  if (typeof favOvrIn === "function") { const o2 = favOvrIn; favOvrIn = function () { favOvsAv(); return o2.apply(this, arguments); }; }
})();
