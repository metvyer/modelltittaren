// fall.js - fliken "Spara väderfall". 24/11: bara tanken. 2/12 (Jakob): SPARADE FALL som bildspel.
// Fallen samlas av GitHub (fall.yml: verktyg/fall_samla.py + fall_bilder.py) och ligger i R2 fall/<id>/:
// bildspel.json (titel, inledning, bilder [{id, fil, rubrik, text, auto}], filer [rådata .txt]) + png/txt.
const FALL_MS = "https://modelltittaren.metvyer.workers.dev/r2/fall/";
let FALL = { lista: null, spel: null, i: 0, id: null };
const fallEsc = s => String(s || "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const fallText = s => fallEsc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").split(/\n\n+/).map(p => "<p>" + p.replace(/\n/g, "<br>") + "</p>").join("");
function fallLage(nytt) {
  const pa = nytt === "fall"; $("vyFall").hidden = !pa; $("flikFall").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("fall", pa);
  if (pa) { $("underrubrik").textContent = "Sparade väderfall"; fallLista(); }
}
async function fallLista() {
  const ruta = $("fallLista"); if (!ruta) return;
  ruta.textContent = "Hämtar sparade fall …";
  try { const r = await fetch(FALL_MS + "index.json?t=" + Math.floor(Date.now() / 30e3), { cache: "no-store" }); FALL.lista = r.ok ? (await r.json()).fall || [] : []; } catch (e) { FALL.lista = []; }
  if (!FALL.lista.length) { ruta.textContent = "Inga sparade fall än."; return; }
  ruta.innerHTML = FALL.lista.slice().reverse().map(f => "<button class='fallKort' data-id='" + fallEsc(f.id) + "'><b>" + fallEsc(f.titel) + "</b><br><span class='dim'>" + fallEsc(f.datum) + " · uppdaterad " + fallEsc(f.uppdaterad) + "</span></button>").join("");
  ruta.querySelectorAll(".fallKort").forEach(b => b.addEventListener("click", () => fallOppna(b.dataset.id)));
  if (FALL.id) fallOppna(FALL.id, true);
}
async function fallOppna(id, tyst) {
  const v = $("fallVisare"); FALL.id = id; v.hidden = false; if (!tyst) v.innerHTML = "<p>Hämtar fallet …</p>";
  try { const r = await fetch(FALL_MS + id + "/bildspel.json?t=" + Math.floor(Date.now() / 30e3), { cache: "no-store" }); if (!r.ok) throw new Error(r.status); FALL.spel = await r.json(); }
  catch (e) { v.textContent = "Kunde inte hämta fallet (" + e.message + ")."; return; }
  if (!tyst) FALL.i = 0; FALL.i = Math.min(FALL.i, FALL.spel.bilder.length - 1); fallRita();
  if (!tyst) v.scrollIntoView({ behavior: "smooth", block: "start" });
}
function fallRita() {
  const S = FALL.spel, v = $("fallVisare"); if (!S) return;
  const B = S.bilder[FALL.i] || {}, url = f => FALL_MS + S.id + "/" + f + "?u=" + encodeURIComponent(S.uppdaterad || "");
  v.innerHTML = "<div class='fallHuvud'><div><h3>" + fallEsc(S.titel) + "</h3><span class='dim'>" + fallEsc(S.period) + " · uppdaterad " + fallEsc(S.uppdaterad) + "</span></div>" +
    "<div class='fallNav'><button class='sek' id='fallBak' title='Föregående (vänsterpil)'>◀</button><span>" + (FALL.i + 1) + " / " + S.bilder.length + "</span><button class='sek' id='fallFram' title='Nästa (högerpil)'>▶</button></div></div>" +
    (FALL.i === 0 && S.inledning ? "<div class='fallInl'>" + fallText(S.inledning) + "</div>" : "") +
    "<div class='fallBild'>" + (B.fil ? "<a href='" + url(B.fil) + "' target='_blank' rel='noopener'><img src='" + url(B.fil) + "' alt='" + fallEsc(B.rubrik) + "'></a>" : "") +
    "<div class='fallText'><h4>" + fallEsc(B.rubrik) + "</h4>" + (B.text ? fallText(B.text) : "") + (B.auto ? "<p class='dim'>" + fallEsc(B.auto) + "</p>" : "") + "</div></div>" +
    "<div class='fallTumm'>" + S.bilder.map((b, k) => "<button class='" + (k === FALL.i ? "vald" : "") + "' data-k='" + k + "' title='" + fallEsc(b.rubrik) + "'>" + (b.fil ? "<img loading='lazy' src='" + url(b.fil) + "'>" : "<span>Text</span>") + "</button>").join("") + "</div>" +
    "<p class='dim fallKallor'>Rådata: " + (S.filer || []).map(f => "<a href='" + url(f) + "' target='_blank' rel='noopener'>" + fallEsc(f) + "</a>").join(" · ") + "<br>" + fallEsc(S.kallor) + "</p>";
  $("fallBak").addEventListener("click", () => fallSteg(-1)); $("fallFram").addEventListener("click", () => fallSteg(1));
  v.querySelectorAll(".fallTumm button").forEach(b => b.addEventListener("click", () => { FALL.i = +b.dataset.k; fallRita(); }));
  const t = v.querySelector(".fallTumm .vald"); if (t) t.scrollIntoView({ block: "nearest", inline: "center" });
}
function fallSteg(d) { if (!FALL.spel) return; FALL.i = (FALL.i + d + FALL.spel.bilder.length) % FALL.spel.bilder.length; fallRita(); }
(function fallInit() {
  const b = $("flikFall"); if (!b) return;
  b.addEventListener("click", () => bytLage("fall"));
  document.addEventListener("keydown", e => { if (typeof lage === "undefined" || lage !== "fall" || !FALL.spel || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === "ArrowLeft") fallSteg(-1); if (e.key === "ArrowRight") fallSteg(1); });
  if (typeof lage !== "undefined" && lage === "fall") fallLage("fall");
})();
