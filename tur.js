// tur.js - 19/12 (Jakob): "VISA RUNT" - en guidad tur genom en flik. Mörkar sidan, lyser upp en del i taget och
// förklarar den i ett kort (Tillbaka / Nästa, eller Spela = bläddrar själv). Första fliken: Favoriter.
// Fler flikar läggs till i TURER (sel = CSS-väljare för det som lyses upp, null = kort mitt på skärmen).
const TURER = {
  fav: { namn: "Favoriter", steg: [
    { sel: null, rub: "Favoriter – så funkar sidan", txt: "Här finns det mest använda ur MEPS-ensemblen (30 medlemmar), förhämtat så att det laddas direkt. Turen visar en sak i taget – tryck Nästa, eller Spela så bläddrar den själv." },
    { sel: "#favBy", rub: "Byvind", txt: "Välj vad kartan ska visa: <b>MBR0</b> = huvudkörningen (medlem 0), <b>Ensemble</b> = sannolikheten att byn når tröskeln, <b>Bästa medlem</b> = den medlem som stämt bäst med observationerna i ett område du ritar. Siffrorna (27, 32, 40, 45 kt) är trösklarna." },
    { sel: "#favLinjeRad", rub: "MBR0-linjen", txt: "En blå linje där huvudkörningen når tröskeln, ovanpå ensemblens sannolikhet. Ligger linjen långt från de röda områdena skiljer sig huvudkörningen från ensemblen. Skriv ett eget värde i rutan för att flytta linjen." },
    { sel: "#favSikt", rub: "Sikt och molnbas", txt: "Samma tre val för sikt och molnbas (raden under). Här gäller <b>under</b> tröskeln – sannolikheten för låg sikt eller lågt molntak." },
    { sel: "#favNb", rub: "Nederbörd", txt: "Summan över perioden du valt i tidslinjen. Välj typ (total, regn, snö). <b>Typkarta</b> visar huvudkörningens nederbördstyp. Timnederbörd är brusig – dra gärna ut perioden till 3–12 h." },
    { sel: "#favVinter", rub: "Vinter", txt: "Kombinerade sannolikheter för snödrev, ishalka och rimfrost/frost – räknat per medlem och timme. Förhämtat under vintersäsongen." },
    { sel: "#favSmhi", rub: "SMHI-varning", txt: "SMHI:s tröskelvärden för vädervarningar, länsvis. MBR0 = huvudkörningens högsta nivå, Ensemble = sannolikheten att vald nivå nås." },
    { sel: "#favNedis", rub: "Fartygsnedisning", txt: "Nedisning av sjöstänk på fartyg ur vind, lufttemperatur och havstemperatur. ⓘ förklarar beräkningen." },
    { sel: "#favOvr", rub: "Övriga fält", txt: "Alla fält ur huvudkörningen – ett i färg och ett som linjer ovanpå. De är inte förhämtade och hämtas från met.no när du väljer dem." },
    { sel: "#favDetalj", rub: "Detalj här", txt: "Tryck och klicka sedan på kartan: valt fält hämtas i full upplösning (2,5 km) för 400 × 400 km runt punkten. Tar 15–60 s." },
    { sel: "#karta", rub: "Kartan", txt: "Dra för att flytta, scrolla eller nyp för att zooma. <b>Klicka</b> på en plats för meteogram där. Färgskalan står i rutan uppe till vänster." },
    { sel: "#tidslinje", rub: "Tidslinjen", txt: "Klicka på en timme för bara den timmen. <b>Dra</b> för en period – då visas det värsta under perioden. ◀ ▶ stegar." },
    { sel: "#troskRad", rub: "Isolinjer", txt: "Tänd eller släck sannolikhetens linjer (10–90 %). Tunn streckad = lägst, tjock = högst." },
    { sel: "#pMedl", rub: "Medlemmar", txt: "Alla 30, eller bara de 15 nyaste respektive de 15 från förra körningen. Skiljer de sig mycket har modellen hoppat mellan körningarna." },
    { sel: "#pVisa", rub: "Visa", txt: "Sannolikhet över tröskeln – eller själva värdet: medel, högsta eller lägsta av medlemmarna, eller en enskild medlem." },
    { sel: "#pMeteo", rub: "Meteogram och frimärken", txt: "<b>Meteogram här</b> = hela körningen i vald punkt. <b>Frimärken</b> = alla 30 medlemmar som små kartor bredvid varandra." },
    { sel: "#kmLager", rub: "Sök, lager och verktyg", txt: "Sök en plats i rutan till vänster. <b>Lager</b> lägger till t.ex. radar, blixtar, gränser och geodata. <b>Verktyg</b>: rita, mät och bildspel." },
    { sel: "#frKnapp", rub: "Något som inte stämmer?", txt: "Rapportera fel eller skriv en kommentar – det går direkt till JIn. Turen startar du igen med 🧭 Visa runt." },
  ] },
};
const TUR = { id: null, i: 0, spela: null, rot: null };
const TUR_SPELA_S = 8;

function turStart(id) {
  const t = TURER[id]; if (!t) return;
  TUR.id = id; TUR.i = 0; TUR.sistaD = 1; turBygg(); turVisa();
  try { localStorage.setItem("mt:tur:" + id, "sett"); } catch (e) {}
  const k = $("turKnapp"); if (k) k.classList.remove("turNy");
}
function turSlut() {
  if (TUR.spela) clearTimeout(TUR.spela); TUR.spela = null;
  if (TUR.rot) TUR.rot.remove(); TUR.rot = null; TUR.id = null;
  removeEventListener("keydown", turTangent, true); removeEventListener("resize", turLage); removeEventListener("scroll", turLage, true);
}
function turBygg() {
  if (TUR.rot) return;
  const r = document.createElement("div"); r.id = "turRot";
  r.innerHTML = '<div id="turHal"></div><div id="turKort" role="dialog" aria-live="polite"><div id="turRub"></div><div id="turTxt"></div>' +
    '<div id="turTid"><i></i></div><div id="turKnappar"><span id="turNr"></span><button id="turSpela" class="sek liten">▶ Spela</button>' +
    '<button id="turBak" class="sek liten">‹ Tillbaka</button><button id="turFram" class="liten">Nästa ›</button></div><button id="turStang" aria-label="Avsluta turen" title="Avsluta (Esc)">✕</button></div>';
  document.body.appendChild(r); TUR.rot = r;
  r.querySelector("#turFram").onclick = () => turGa(1);
  r.querySelector("#turBak").onclick = () => turGa(-1);
  r.querySelector("#turStang").onclick = turSlut;
  r.querySelector("#turSpela").onclick = () => { if (TUR.spela) turPaus(); else { TUR.spela = 1; turVisa(); } };
  r.addEventListener("click", e => { if (e.target === r) turGa(1); });   // klick på den mörka ytan = nästa
  addEventListener("keydown", turTangent, true); addEventListener("resize", turLage); addEventListener("scroll", turLage, true);
}
function turTangent(e) {
  if (!TUR.id) return;
  if (e.key === "Escape") { turSlut(); e.preventDefault(); }
  else if (e.key === "ArrowRight" || e.key === "Enter") { turGa(1); e.preventDefault(); }
  else if (e.key === "ArrowLeft") { turGa(-1); e.preventDefault(); }
}
function turPaus() { if (TUR.spela) clearTimeout(TUR.spela); TUR.spela = null; turVisa(true); }
function turGa(d) {
  const n = TURER[TUR.id].steg.length, ny = TUR.i + d;
  if (ny >= n) { turSlut(); return; } if (ny < 0) return;
  TUR.i = ny; TUR.sistaD = d; turVisa();
}
// Synliga mål: hoppar över steg vars del inte syns just nu (t.ex. dold rad)
function turMal(s) { if (!s.sel) return null; const e = document.querySelector(s.sel); if (!e) return null; const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2 ? e : null; }
function turVisa(behallTid) {
  const t = TURER[TUR.id]; if (!t) return;
  let s = t.steg[TUR.i], mal = turMal(s);
  if (s.sel && !mal) { const d = TUR.sistaD || 1; if (TUR.i + d >= 0 && TUR.i + d < t.steg.length) { TUR.i += d; return turVisa(); } }
  const r = TUR.rot;
  r.querySelector("#turRub").textContent = s.rub;
  r.querySelector("#turTxt").innerHTML = s.txt;   // fast text ur TURER (ingen data utifrån)
  r.querySelector("#turNr").textContent = (TUR.i + 1) + " / " + t.steg.length;
  r.querySelector("#turBak").disabled = TUR.i === 0;
  r.querySelector("#turFram").textContent = TUR.i === t.steg.length - 1 ? "Klart ✓" : "Nästa ›";
  r.querySelector("#turSpela").textContent = TUR.spela ? "❚❚ Paus" : "▶ Spela";
  if (mal) mal.scrollIntoView({ block: innerWidth < 700 ? "start" : "center", inline: "nearest", behavior: "smooth" });
  setTimeout(turLage, mal ? 380 : 0); turLage();
  // Spela: tidsstapel och nästa steg efter TUR_SPELA_S sekunder
  const st = r.querySelector("#turTid i"); st.style.transition = "none"; st.style.width = "0%";
  if (TUR.spela) { clearTimeout(TUR.spela); void st.offsetWidth; st.style.transition = "width " + TUR_SPELA_S + "s linear"; st.style.width = "100%";
    TUR.spela = setTimeout(() => { if (TUR.i >= t.steg.length - 1) { TUR.spela = null; turVisa(); } else turGa(1); }, TUR_SPELA_S * 1000); }
  r.querySelector("#turTid").hidden = !TUR.spela;
}
function turLage() {
  if (!TUR.rot || !TUR.id) return;
  const s = TURER[TUR.id].steg[TUR.i], mal = turMal(s), hal = TUR.rot.querySelector("#turHal"), k = TUR.rot.querySelector("#turKort");
  const W = innerWidth, H = innerHeight, smal = W < 700, M = 6;
  if (!mal) { hal.style.cssText = "left:50%;top:50%;width:0;height:0"; k.style.cssText = "left:50%;top:50%;transform:translate(-50%,-50%)"; return; }
  const b = mal.getBoundingClientRect(), x = Math.max(4, b.left - M), y = Math.max(4, b.top - M), w = Math.min(W - 8, b.right + M) - x, h = Math.min(H - 8, b.bottom + M) - y;
  hal.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + w + "px;height:" + h + "px";
  if (smal) { k.style.cssText = "left:8px;right:8px;bottom:8px"; return; }   // mobil: kortet nederst
  const kw = Math.min(380, W - 16), kh = k.offsetHeight || 180;
  let kx = Math.min(W - kw - 8, Math.max(8, x)), ky;
  if (y + h + 12 + kh < H) ky = y + h + 12;                    // under
  else if (y - 12 - kh > 0) ky = y - 12 - kh;                 // över
  else if (x + w + 12 + kw < W) { kx = x + w + 12; ky = Math.max(8, Math.min(H - kh - 8, y)); }   // höger
  else if (x - 12 - kw > 0) { kx = x - 12 - kw; ky = Math.max(8, Math.min(H - kh - 8, y)); }      // vänster
  else ky = H - kh - 8;                                       // stort mål (kartan): kortet nederst inuti
  k.style.cssText = "left:" + kx + "px;top:" + ky + "px;width:" + kw + "px";
}
// Knappen 🧭 Visa runt överst i Favoriters panel (blinkar svagt tills man tagit turen en gång)
(function turInit() {
  const st = document.createElement("style");
  st.textContent = "#turRot{position:fixed;inset:0;z-index:10000}" +
    "#turHal{position:fixed;border-radius:8px;box-shadow:0 0 0 200vmax rgba(15,23,42,.58);outline:3px solid #fbbf24;transition:all .35s ease;pointer-events:none}" +
    "#turKort{position:fixed;background:#fff;color:#0f172a;border-radius:12px;padding:14px 16px 12px;box-shadow:0 10px 30px rgba(0,0,0,.35);max-width:380px;font-size:15px;line-height:1.45;transition:left .35s,top .35s}" +
    "@media(max-width:699px){#turKort{max-width:none}}" +
    "#turRub{font-weight:700;font-size:17px;margin:0 26px 6px 0}#turTxt b{color:#1d4ed8}" +
    "#turKnappar{display:flex;gap:6px;align-items:center;margin-top:12px;flex-wrap:wrap}#turNr{flex:1;color:#64748b;font-size:13px}" +
    "#turKnappar button{min-height:36px}#turStang{position:absolute;right:8px;top:8px;border:0;background:none;font-size:18px;color:#64748b;cursor:pointer;min-width:36px;min-height:36px}" +
    "#turTid{height:3px;background:#e2e8f0;border-radius:2px;margin-top:10px;overflow:hidden}#turTid i{display:block;height:100%;width:0;background:#f59e0b}" +
    "#turKnapp.turNy{animation:turPuls 2s ease-in-out 4}@keyframes turPuls{50%{box-shadow:0 0 0 5px rgba(251,191,36,.6)}}" +
    "@media (prefers-reduced-motion:reduce){#turHal,#turKort{transition:none}#turKnapp.turNy{animation:none}}";
  document.head.appendChild(st);
  const p = $("favPanel"); if (!p) return;
  const b = document.createElement("button"); b.id = "turKnapp"; b.className = "sek liten"; b.textContent = "🧭 Visa runt";
  b.title = "En kort guidad tur: vad du kan göra i Favoriter"; b.style.cssText = "float:right;margin:0 0 4px 8px";
  try { if (localStorage.getItem("mt:tur:fav") !== "sett") b.classList.add("turNy"); } catch (e) {}
  b.onclick = () => turStart("fav"); p.prepend(b);
})();
