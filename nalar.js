// nalar.js - 17/12 (Jakob "Kör"): SÖKTA PLATSER BLIR KVAR SOM NÅLAR I KARTAN.
// Varje plats man väljer i "Sök plats" (ort, sjö, brytpunkt, radiofyr …) får en röd nål med namn som ligger kvar - i alla flikar,
// och efter omladdning (mt:nalar). Etiketten "📍 Sökta (n) ×" ovanför kartan tar bort alla. Klick på en nål = liten meny:
// flikens vanliga kartval på platsen (meteogram, profil, närmaste station …), ta bort nålen, ta bort alla.
const NAL = { lista: (() => { try { const l = JSON.parse(lasa("mt:nalar") || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } })(), meny: null };
const nalSpara = () => { lagra("mt:nalar", JSON.stringify(NAL.lista)); nalRita(); nalEtikett(); };
function nalLagg(a) {
  if (!a || !isFinite(a.lat) || !isFinite(a.lon)) return;
  NAL.lista = NAL.lista.filter(q => !(q.n === a.n && Math.abs(q.lat - a.lat) < 1e-4 && Math.abs(q.lon - a.lon) < 1e-4));
  NAL.lista.push({ n: a.n, lat: +(+a.lat).toFixed(5), lon: +(+a.lon).toFixed(5), typ: (typeof GEO_KOD !== "undefined" && GEO_KOD[a.k]) || "" });
  if (NAL.lista.length > 40) NAL.lista.shift(); nalSpara();
}
// sökningen: geoGaTill (geo.js) omsluts - samma zoom och ring som förut, plus nålen
if (typeof geoGaTill === "function") { const g0 = geoGaTill; geoGaTill = a => { g0(a); nalLagg(a); }; }

function nalRita() {
  const svg = $("karta"); if (!svg) return; let g = $("kNalar");
  if (!g) { g = el("g", { id: "kNalar" }); svg.appendChild(g); }
  if (g !== svg.lastElementChild) svg.appendChild(g);   // överst - nålarna ska gå att klicka på
  g.textContent = ""; if (!NAL.lista.length) return;
  const s = vb.w / Math.max(300, svg.clientWidth), h = 16 * s, fs = 11 * s;
  NAL.lista.forEach((p, i) => { const k = tillKarta(p.lat, p.lon); if (!isFinite(k.x)) return;
    const c = el("g", { class: "nal", "data-nal": i, transform: "translate(" + k.x.toFixed(2) + "," + k.y.toFixed(2) + ")", style: "cursor:pointer" });
    c.appendChild(el("path", { d: "M0,0 C" + (-h * 0.15) + "," + (-h * 0.45) + " " + (-h * 0.38) + "," + (-h * 0.6) + " " + (-h * 0.38) + "," + (-h * 0.78) +
      " A" + (h * 0.38) + "," + (h * 0.38) + " 0 1 1 " + (h * 0.38) + "," + (-h * 0.78) + " C" + (h * 0.38) + "," + (-h * 0.6) + " " + (h * 0.15) + "," + (-h * 0.45) + " 0,0 Z",
      fill: "#dc2626", stroke: "#fff", "stroke-width": s * 1.3 }));
    c.appendChild(el("circle", { cy: -h * 0.78, r: h * 0.15, fill: "#fff" }));
    c.appendChild(el("text", { x: h * 0.45, y: -h * 0.7, "font-size": fs, "font-weight": 700, fill: "#991b1b", stroke: "#fff", "stroke-width": fs * 0.28, "paint-order": "stroke" }, p.n));
    g.appendChild(c); });
}
function nalEtikett() {
  let b = $("nalEtikett"); const et = document.querySelector(".kmetiketter");
  if (!b) { b = document.createElement("button"); b.id = "nalEtikett"; b.className = "kmetikett"; b.title = "Ta bort alla nålar från sökningen";
    b.addEventListener("click", () => { NAL.lista = []; nalStangMeny(); nalSpara(); });
    if (et) et.after(b); else { const k = $("kartPos"); if (k) k.before(b); } }
  b.hidden = !NAL.lista.length; b.innerHTML = "📍 Sökta (" + NAL.lista.length + ") <b>×</b>";
}
// flikens vanliga kartklick på platsen
const NAL_HAR = { p: "Meteogram här", m0: "Meteogram här", th: "Profil här", taf: "Närmaste flygplats till TAF-bevakningen", obsv: "Närmaste station", fjall: "Fjällvind här",
  ljus: "Ljus här", klim: "Närmaste klimatstation", led: "Ledskikt här", brand: "Brandrisk här", exp: "Välj här" };
function nalAnvand(p) {
  const svg = $("karta"), k = tillKarta(p.lat, p.lon), r = svg.getBoundingClientRect();
  const cx = r.left + (k.x - vb.x) / vb.w * r.width, cy = r.top + (k.y - vb.y) / vb.h * r.height;
  // som ett klick med Skift (fri punkt) - träffar inte flygplatser eller andra markeringar under nålen
  kartKlick({ clientX: cx, clientY: cy, shiftKey: true, pointerType: "mouse", target: svg, preventDefault() {}, stopPropagation() {} }, svg);
  // Favoriter/MBR0: klicket väljer bara punkten - öppna meteogrammet direkt (som knappen Meteogram)
  if ((lage === "p" || lage === "m0") && $("pMeteo")) setTimeout(() => $("pMeteo").click(), 50);
}
function nalStangMeny() { if (NAL.meny) { NAL.meny.remove(); NAL.meny = null; } }
function nalKlick(e, mal) {
  const m = mal && mal.closest ? mal.closest(".nal") : null; if (!m) return false;
  const i = +m.dataset.nal, p = NAL.lista[i]; if (!p) return false; nalStangMeny();
  const d = document.createElement("div"); d.className = "nalMeny";
  d.style.cssText = "position:fixed;z-index:60;left:" + Math.min(innerWidth - 230, e.clientX + 8) + "px;top:" + Math.min(innerHeight - 170, e.clientY + 8) + "px;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:6px;box-shadow:0 4px 14px rgba(0,0,0,.18);display:grid;gap:4px;min-width:200px;font-size:13px";
  const rub = document.createElement("div"); rub.innerHTML = "<b></b><br><span class='dim'></span>"; rub.querySelector("b").textContent = "📍 " + p.n;
  rub.querySelector("span").textContent = (p.typ ? p.typ + " · " : "") + p.lat.toFixed(3) + "N " + p.lon.toFixed(3) + "E"; d.appendChild(rub);
  const kn = (t, f, sek) => { const b = document.createElement("button"); b.className = sek ? "sek liten" : "liten"; b.textContent = t; b.addEventListener("click", ev => { ev.stopPropagation(); nalStangMeny(); f(); }); d.appendChild(b); };
  if (NAL_HAR[lage]) kn(NAL_HAR[lage], () => nalAnvand(p));
  kn("Ta bort nålen", () => { NAL.lista.splice(i, 1); nalSpara(); }, true);
  if (NAL.lista.length > 1) kn("Ta bort alla (" + NAL.lista.length + ")", () => { NAL.lista = []; nalSpara(); }, true);
  document.body.appendChild(d); NAL.meny = d; NAL.oppnad = Date.now(); return true;
}
function nalTips(e) {
  const m = e.target && e.target.closest ? e.target.closest(".nal") : null; if (!m) return false; const p = NAL.lista[+m.dataset.nal]; if (!p) return false;
  visaKTips(p.n + (p.typ ? "\n" + p.typ : "") + "\n" + p.lat.toFixed(3) + "N " + p.lon.toFixed(3) + "E\nKlicka för " + (NAL_HAR[lage] ? NAL_HAR[lage].toLowerCase() + " eller " : "") + "ta bort", e.clientX + 14, e.clientY + 14);
  return true;
}
(function nalInit() {
  const svg = $("karta"); if (!svg) return;
  // kartan fångar pekaren (setPointerCapture) - klicket som öppnade menyn kommer därför till svg:n, inte nålen: vänta 400 ms
  document.addEventListener("click", e => { if (NAL.meny && Date.now() - NAL.oppnad > 400 && !NAL.meny.contains(e.target) && !(e.target.closest && e.target.closest(".nal"))) nalStangMeny(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") nalStangMeny(); });
  let t = 0; new MutationObserver(() => { if (!NAL.lista.length) return; clearTimeout(t); t = setTimeout(nalRita, 120); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  nalRita(); nalEtikett();
})();
