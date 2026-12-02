// lagvader.js - Experiment "Lågväder" (2/12 Jakob "Kör").
// Karta per 6-timmarsperiod över områden med lågväder ur ensemblens förhämtade sikt och molnbas (verktyg/lagvader.py,
// GitHub var 6:e timme -> R2 lagvader/). Dager: sikt < 2000 m eller molnbas < 400 ft; mörker (sol < −6°): < 5000 m eller
// < 1200 ft; hav: < 300 m eller < 100 ft. Minst hälften av medlemmarna, minst halva perioden, små fläckar bort.
// Ovanpå: observationer just nu (METAR, SMHI-/FMI-synop) - grön = stämmer med modellen, röd = stämmer inte, grå = okänt -
// och manuella justeringar från granskningen mot satellit/observationer (verktyg/lagvader_just.json) med motivering.
const LAG_MS = "https://modelltittaren.metvyer.workers.dev/r2/lagvader/";
const LAG_F = { dag: [249, 115, 22], mork: [124, 58, 237], hav: [8, 145, 178] };
let LAG = { idx: null, p: 0, del: 0, obs: lasa("mt:lagObs") !== "nej", bin: new Map(), laddar: false };
const lagAktiv = () => typeof lage !== "undefined" && lage === "exp" && typeof tfExpVal === "function" && tfExpVal() === "lag";
const lagTid = s => { const d = new Date(s.replace(/T(\d\d)Z$/, "T$1:00:00Z")); return VECKODAG[d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z"; };
async function lagLas() {
  LAG.laddar = true; $("lagStatus").textContent = "Hämtar …";
  try { const r = await fetch(LAG_MS + "index.json?t=" + Math.floor(Date.now() / 60e3), { cache: "no-store" }); if (!r.ok) throw new Error(r.status); LAG.idx = await r.json(); }
  catch (e) { LAG.idx = null; $("lagStatus").textContent = "Ingen lågväderkarta än (" + e.message + ") – den görs var 6:e timme (ca 03:47, 09:47, 15:47, 21:47Z)."; }
  LAG.laddar = false; lagPanel(); lagRita();
}
async function lagFil(f) {
  if (LAG.bin.has(f)) return LAG.bin.get(f);
  const r = await fetch(LAG_MS + f); if (!r.ok) throw new Error("fil saknas (" + r.status + ")");
  let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const u = new Uint8Array(buf); LAG.bin.set(f, u); return u;
}
function lagPanel() {
  const I = LAG.idx, ruta = $("lagPerioder"); if (!ruta) return; ruta.textContent = "";
  if (!I) return;
  LAG.p = Math.min(LAG.p, I.perioder.length - 1);
  I.perioder.forEach((P, k) => { const b = document.createElement("button"); b.className = "sek liten"; b.setAttribute("aria-pressed", String(k === LAG.p));
    b.textContent = lagTid(P.fran).replace(/ \d+\/\d+/, "") + "–" + P.till.slice(11, 13) + "Z" + (P.just && P.just.length ? " ✎" : ""); b.title = lagTid(P.fran) + " – " + lagTid(P.till) + (P.just && P.just.length ? " · justerad vid granskning" : "");
    b.addEventListener("click", () => { LAG.p = k; LAG.del = 0; lagPanel(); lagRita(); }); ruta.appendChild(b); });
  const P = I.perioder[LAG.p], dr = $("lagDelar"); dr.textContent = "";
  if (P && P.delad) for (const [k, t] of [[0, "Hela perioden"], [1, "Första halvan"], [2, "Andra halvan"]]) {
    const b = document.createElement("button"); b.className = "sek liten"; b.textContent = t; b.setAttribute("aria-pressed", String(k === LAG.del));
    b.addEventListener("click", () => { LAG.del = k; lagPanel(); lagRita(); }); dr.appendChild(b); }
  $("lagDelarRad").style.display = "none";
  const ok = I.obs.filter(o => o.stammer === true).length, fel = I.obs.filter(o => o.stammer === false).length;
  $("lagStatus").textContent = "Ensemblekörning " + I.dtg + ", karta gjord " + I.skapad.slice(11) + ". " + (P ? lagTid(P.fran) + "–" + P.till.slice(11) + ": lågväder på " + P.andel + " % av ytan" + (P.linjer && P.linjer.length ? ", läget ändras – streckade linjer visar kanten kl. " + P.linjer.join(", ") : "") + (P.rattatObs && P.rattatObs.length ? ". Rättat mot " + P.rattatObs.length + " observationer" : "") + "." : "") +
    (I.obs.length ? " Observationer " + (I.obsTid || "").slice(11) + " mot modellen " + (I.obsModellTid || "").slice(11) + ": " + ok + " stämmer, " + fel + " stämmer inte." : "");
  const J = $("lagJust"); J.innerHTML = P && P.just && P.just.length ? "<b>Bedömning:</b><ul>" + P.just.map(j => "<li>" + String(typeof j === "string" ? j : j.motivering || "").replace(/[<>&]/g, "") + "</li>").join("") + "</ul>" : "";
}
async function lagRita() {
  const g = $("kLag"); if (!g) return; g.textContent = "";
  if (!lagAktiv() || !LAG.idx) return;
  const I = LAG.idx, P = I.perioder[LAG.p]; if (!P) return;
  let u; try { u = await lagFil(P.fil); } catch (e) { $("lagStatus").textContent = "Kunde inte hämta kartan (" + e.message + ")."; return; }
  if (!lagAktiv()) return;
  const G = I.rutnat, n = G.ny * G.nx, v2 = P.version === 2;
  // version 2 (2/12 kväll): [sannolikhet, flaggor (bit0 lågväder i dagertimmar, bit1 i mörkertimmar, bit2 hav), tidslinjer ...]
  const prob = u.subarray(0, n), fl = v2 ? u.subarray(n, 2 * n) : u.subarray(3 * n, 4 * n);
  const o = { x0: G.x0, y0: G.y0, s: G.s, nx: G.nx, ny: G.ny, y1: G.y1 };
  // ritas i 4x upplösning så att ränderna (både dager och mörker) syns
  const R = 4, cv = document.createElement("canvas"); cv.width = G.nx * R; cv.height = G.ny * R; const cx = cv.getContext("2d"), img = cx.createImageData(cv.width, cv.height), px = img.data;
  for (let y = 0; y < G.ny; y++) for (let x = 0; x < G.nx; x++) { const i = y * G.nx + x; if (prob[i] < 50) continue;
    const f_ = fl[i], hav = v2 ? f_ & 4 : f_ & 2, dag = v2 ? f_ & 1 : !(f_ & 1), mork = v2 ? f_ & 2 : f_ & 1, a = prob[i] >= 80 ? 165 : 105;
    for (let yy = 0; yy < R; yy++) for (let xx = 0; xx < R; xx++) {
      const X = x * R + xx, Y = (G.ny - 1 - y) * R + yy, rand = ((X + Y) >> 2) & 1;
      const c = hav ? LAG_F.hav : dag && mork ? (rand ? LAG_F.dag : LAG_F.mork) : mork ? LAG_F.mork : LAG_F.dag, q = (Y * cv.width + X) * 4;
      px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; px[q + 3] = a; } }
  cx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: cv.toDataURL(), x: G.x0 - G.s / 2, y: KY - 1 - G.y1 - G.s / 2, width: G.nx * G.s, height: G.ny * G.s, preserveAspectRatio: "none", style: "image-rendering:pixelated" }));
  const f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = prob[i];
  const dd = isoSegment(f, o, 50); if (dd) g.appendChild(el("path", { d: dd, fill: "none", stroke: "#1e293b", "stroke-width": 1.6, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round" }));
  // tidslinjer: områdets kant vid olika tider (bara när läget ändras tydligt)
  const LF = ["#0f766e", "#b45309", "#be185d"];
  (P.linjer || []).forEach((tt, k) => { const L = u.subarray((2 + k) * n, (3 + k) * n); if (L.length < n) return;
    const ff = new Float32Array(n); for (let i = 0; i < n; i++) ff[i] = L[i];
    const d2 = isoSegment(ff, o, 50); if (!d2) return;
    g.appendChild(el("path", { d: d2, fill: "none", stroke: "#fff", "stroke-width": 4.5, "vector-effect": "non-scaling-stroke", opacity: 0.8 }));
    g.appendChild(el("path", { d: d2, fill: "none", stroke: LF[k % 3], "stroke-width": 2.4, "stroke-dasharray": "7 4", "vector-effect": "non-scaling-stroke" }));
    if (typeof isoEtiketter === "function") isoEtiketter(g, d2, tt); });
  // observationer
  if (LAG.obs) { const r_ = vb.w / 170;
    for (const ob of I.obs) { const r = rutaF(ob.lat, ob.lon);
      const c = el("circle", { cx: r.fx, cy: KY - 1 - r.fy, r: ob.kalla === "METAR" ? r_ * 1.25 : r_, fill: ob.stammer === true ? "#16a34a" : ob.stammer === false ? "#dc2626" : "#94a3b8", stroke: ob.obsLag ? "#111" : "#fff", "stroke-width": r_ * 0.35 });
      const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
      t.textContent = ob.id + " (" + ob.kalla + ")\nsikt " + (ob.sikt == null ? "–" : Math.round(ob.sikt) + " m") + ", molntak " + (ob.tak == null ? (ob.harTak === false ? "mäts inte" : "inget BKN+") : Math.round(ob.tak) + " ft") +
        "\nobservation: " + (ob.obsLag ? "lågväder" : "inte lågväder") + (ob.mork ? " (mörkergränser)" : " (dagergränser)") + "\nmodellen samma timme: " + ob.modProc + " % av medlemmarna" + (ob.stammer === null ? "\nmolnbasen mäts inte – kan inte avgöras" : "") + (ob.rad ? "\n" + ob.rad : "");
      c.appendChild(t); g.appendChild(c); } }
}
(function lagInit() {
  if (!$("lagPerioder")) return;
  const ob = $("lagObs"); ob.setAttribute("aria-pressed", String(LAG.obs));
  ob.addEventListener("click", () => { LAG.obs = !LAG.obs; lagra("mt:lagObs", LAG.obs ? "ja" : "nej"); ob.setAttribute("aria-pressed", String(LAG.obs)); lagRita(); });
  $("lagUppdatera").addEventListener("click", () => { LAG.bin.clear(); lagLas(); });
  setInterval(() => { if (lagAktiv() && !LAG.laddar) lagLas(); }, 15 * 60e3);
})();
function lagLage() { const g = $("kLag"); if (!lagAktiv()) { if (g) g.textContent = ""; return; } if (!LAG.idx) lagLas(); else { lagPanel(); lagRita(); } }
