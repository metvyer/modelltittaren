// radmod.js - 11/12 (Jakob "Kan det finnas en knapp som kan tända MBR0 nederbörd i radarkartan"):
// MBR0 (medlem 0) nederbörd 1 h under radarbilden, för timmen som radarbildens tid ligger i (06:15Z -> 06-07Z).
// Läses ur den förhämtade Sverigeöversikten (5 km, timvis till ca +34 h) - inget hämtas från met.no. Fristående
// från Favoriter (rör inte dess val). Förut låg Favoriters senaste lager kvar under radarn av misstag.
const RMOD = { pa: false, nyck: "", gen: 0, txt: "" };
const RMOD_TIM = 3600e3;

function radModKnapp() {
  const b = $("obsModNb"); if (!b) return;
  b.hidden = !(typeof OBS !== "undefined" && OBS.lage === "rad");
  b.setAttribute("aria-pressed", String(RMOD.pa));
  const t = $("obsModTxt"); if (t) { t.hidden = b.hidden || !RMOD.pa; t.textContent = RMOD.txt; }
}
async function radModRita() {
  const g = $("kRadMod"); if (!g) return;
  const r = typeof OBS !== "undefined" && OBS.lage === "rad" && RMOD.pa ? OBS.ramar[OBS.i] : null;
  if (!r || !r.t) { g.textContent = ""; RMOD.nyck = ""; RMOD.txt = ""; radModKnapp(); return; }
  const idx = await svIndex(); if (!idx || !idx.dtg) { RMOD.txt = "Ingen förhämtad körning hittades."; g.textContent = ""; radModKnapp(); return; }
  const H = Math.ceil(r.t / RMOD_TIM) * RMOD_TIM, d0 = dtgDatum(idx.dtg).getTime(), tB = Math.round((H - d0) / RMOD_TIM), tA = tB - 1;
  const hh = d => String(new Date(d).getUTCHours()).padStart(2, "0");
  const nyck = idx.dtg + ":" + tB; if (nyck === RMOD.nyck) return; RMOD.nyck = nyck;
  const per = hh(H - RMOD_TIM) + "–" + hh(H) + "Z";
  if (tA < 0) { g.textContent = ""; RMOD.txt = "MBR0 " + per + ": före körning " + idx.dtg.slice(9, 12) + " – ingen modell för den timmen."; radModKnapp(); return; }
  if (!idx.tider.includes(tA) || !idx.tider.includes(tB) || !idx.v.includes("nb")) { g.textContent = ""; RMOD.txt = "MBR0 " + per + ": finns inte timvis i det förhämtade (+" + tB + " h)."; radModKnapp(); return; }
  const gen = ++RMOD.gen, s = svS(idx, "nb"), rr = svRektangel(s, idx);
  const o = { v: "nb", s, ...rr, ny: (rr.y1 - rr.y0) / s + 1, nx: (rr.x1 - rr.x0) / s + 1, dtg: idx.dtg };
  RMOD.txt = "MBR0 " + per + ": laddar …"; radModKnapp();
  let B = await timData(o, tB), A = tA > 0 ? await timData(o, tA) : null;
  if (!B || (tA > 0 && !A)) { await svFas(o, [tA, tB].filter(t => t > 0)); if (gen !== RMOD.gen) return; B = await timData(o, tB); A = tA > 0 ? await timData(o, tA) : null; }
  if (gen !== RMOD.gen) return;
  if (!B || (tA > 0 && !A)) { g.textContent = ""; RMOD.txt = "MBR0 " + per + ": kunde inte läsas ur det förhämtade."; radModKnapp(); return; }
  const n = o.ny * o.nx, ms = SAKN[PPARAM.nb.bitar], st = PPARAM.nb.steg, F = vfarg("nb").map(c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny;
  const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data; let mx = 0;
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
    const i = y * o.nx + x; if (B[i] === ms || (A && A[i] === ms)) continue;   // medlem 0 = första n värdena
    const w = Math.max(0, B[i] - (A ? A[i] : 0)) * st; if (w > mx) mx = w;
    const k = vardeKlass("nb", w); if (k < 0) continue;
    const p = ((o.ny - 1 - y) * o.nx + x) * 4; px[p] = F[k][0]; px[p + 1] = F[k][1]; px[p + 2] = F[k][2]; px[p + 3] = 230;
  }
  cx.putImageData(img, 0, 0); g.textContent = "";
  g.appendChild(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none", style: "image-rendering:pixelated" }));
  RMOD.txt = "Under radarn: MBR0 nederbörd " + per + " (körning " + idx.dtg.slice(9, 12) + ", 5 km), max " + mx.toFixed(1).replace(".", ",") + " mm. Skala som Favoriter: ljusgrönt 0,1 mm … mörkgrönt, lila ≥ 40 mm.";
  radModKnapp();
}
(function radModInit() {
  const b = $("obsModNb"); if (!b) return;
  try { RMOD.pa = localStorage.getItem("mt:obsModNb") === "1"; } catch (e) {}
  b.addEventListener("click", () => { RMOD.pa = !RMOD.pa; try { localStorage.setItem("mt:obsModNb", RMOD.pa ? "1" : "0"); } catch (e) {} RMOD.nyck = ""; radModRita(); });
  // följ radarbildens tid och flikbyte
  if (typeof obsVisa === "function") { const orig = obsVisa; obsVisa = function () { const ut = orig.apply(this, arguments); radModRita(); return ut; }; }
  if (typeof obsLage === "function") { const orig2 = obsLage; obsLage = function () { const ut = orig2.apply(this, arguments); RMOD.nyck = ""; radModRita(); return ut; }; }
  radModKnapp();
})();
