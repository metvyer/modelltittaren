// favovr.js - 10/12 kväll (Jakob "Kör"): ÖVRIGA FÄLT I FAVORITER
// MBR0-flikens alla fält (medlem 0, det-körningen) direkt i Favoriter: ett fält i färg + ett fält som linjer ovanpå,
// följer Favoriters tidslinje (värdet vid periodens slut, Till) och "Detalj här" (400 × 400 km i 2,5 km).
// Fälten är INTE förhämtade - varje timme hämtas från met.no (via mellanservern, delas i cachen).
// MBR0-flikens kontroller (fältval, linjer, förklaring, status) flyttas hit medan läget är på och tillbaka när man
// lämnar det - samma id:n och samma kod i m0karta.js, inget byggs dubbelt.
const FOVR = { pa: false, detalj: null, giltig: null, noder: null, hem: null, timer: 0, senast: "" };
const favOvrPa = () => typeof fav !== "undefined" && fav && FOVR.pa;
const FOVR_RUTA = 80;   // detaljrutan: 80 rutor åt varje håll i 2,5 km = ca 400 × 400 km

function favOvrNoder() {
  if (FOVR.noder) return FOVR.noder;
  const v = $("vyM0"); if (!v) return [];
  FOVR.noder = [v.querySelector(".pkontroller:not(.m0tidrad)"), $("m0IsoRad"), $("m0Forkl"), v.querySelector("dl.info")].filter(Boolean);
  FOVR.hem = FOVR.noder.map(n => { const m = document.createComment("favovr"); n.parentNode.insertBefore(m, n); return m; });
  return FOVR.noder;
}
function favOvrFlytta(tillFav) {
  const N = favOvrNoder(), box = $("favOvrBox"); if (!box) return;
  N.forEach((n, i) => { if (tillFav) box.appendChild(n); else FOVR.hem[i].parentNode.insertBefore(n, FOVR.hem[i].nextSibling); });
}
// giltig tid = Favoriters periodslut (Till) i ensemblekörningen
function favOvrGiltig() {
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  return P.dtg ? dtgDatum(P.dtg).getTime() + b * 3600e3 : Math.round(Date.now() / 3600e3) * 3600e3;
}
function favOvrIn() {
  if (typeof komboVal === "function" && $("pKombo").value) komboVal("");
  if (P.detalj && typeof favDetaljAv === "function") favDetaljAv();
  FOVR.pa = true; FOVR.detalj = null; FOVR.senast = "";
  document.body.classList.add("favOvr"); $("favOvrBox").hidden = false;
  favOvrFlytta(true); favOvrKnapp(); if (typeof favMarkera === "function") favMarkera();
  favOvrTid(true);
}
function favOvrAv() {
  if (!FOVR.pa) return;
  FOVR.pa = false; FOVR.detalj = null; M0F.det = null; if (typeof favDetaljKnappar === "function") favDetaljKnappar();
  document.body.classList.remove("favOvr"); $("favOvrBox").hidden = true; $("kM0").textContent = "";
  favOvrFlytta(false); favOvrKnapp();
}
function favOvrKnapp() {
  const b = $("favOvrKnapp"); if (b) b.setAttribute("aria-pressed", String(FOVR.pa));
  const r = $("favOvr"); if (r && r.closest(".favrad")) r.closest(".favrad").classList.toggle("favAktiv", FOVR.pa);
}
// anropas från probVisa (tidslinjen ändrad) - hämta om när giltig tid eller körning ändrats
function favOvrTid(tvinga) {
  if (!favOvrPa()) return;
  FOVR.giltig = favOvrGiltig();
  const k = FOVR.giltig + ":" + (FOVR.detalj ? FOVR.detalj.y0 + "," + FOVR.detalj.x0 : "");
  if (!tvinga && k === FOVR.senast) { m0Rita(); m0KartTid(); return; }
  FOVR.senast = k; clearTimeout(FOVR.timer); FOVR.timer = setTimeout(() => { if (favOvrPa()) m0Uppdatera(); }, 150);
}
// Detalj här: ruta runt punkten i full upplösning (2,5 km)
function favOvrDetalj(lat, lon) {
  const r = ruta(lat, lon); if (!r) return false;
  const y0 = Math.max(0, r.iy - FOVR_RUTA), y1 = Math.min(KY - 1, r.iy + FOVR_RUTA), x0 = Math.max(0, r.ix - FOVR_RUTA), x1 = Math.min(KX - 1, r.ix + FOVR_RUTA);
  FOVR.detalj = { y0, y1, x0, x1, s: 1, ny: y1 - y0 + 1, nx: x1 - x0 + 1 };
  $("favDetaljInfo").textContent = "Detalj: övriga fält i 2,5 km runt " + lat.toFixed(2) + "N " + lon.toFixed(2) + "E (hämtas från met.no).";
  if (typeof favDetaljKnappar === "function") { const t = $("favDetaljInfo").textContent; favDetaljKnappar(); $("favDetaljInfo").textContent = t; }
  favOvrTid(true); return true;
}
(function favOvrInit() {
  const box = $("favOvr"); if (!box) return;
  const b = document.createElement("button"); b.className = "sek liten"; b.id = "favOvrKnapp"; b.textContent = "Övriga fält ▾";
  b.title = "Alla MBR0-fält (medlem 0): moln i skikt, CAPE, 0-gradersnivå, vind på höjd, tryck, isbildning, havsis, strålning … – ett fält i färg och ett som linjer ovanpå";
  b.addEventListener("click", () => { if (FOVR.pa) favOvrAv(); else favOvrIn(); if (typeof favMarkera === "function") favMarkera(); });
  const ej = document.createElement("span"); ej.className = "dim favOvrEj"; ej.textContent = "ej förhämtade";
  ej.title = "Hämtas från met.no när du väljer dem (några sekunder per timme första gången, sedan ligger de i mellanserverns cache)";
  box.append(b, ej);
})();
