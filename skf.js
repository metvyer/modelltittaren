// skf.js - 19/12 (Jakob "Kör allt"): SKEW-T FÖLJER MUSEN i Profil.
// Knappen "🖱 Följer musen" i skew-T-rutan. Då visar skew-T närmaste SNABBA punkt där pekaren står - samma val som ett klick
// (förhämtad punkt, eller vc-punkt enligt vcVinner) - för vald timme. Profilen laddas när pekaren stått still 0,3 s och
// sparas i minnet (flera timmar på samma punkt går direkt). Tid-höjd gäller fortfarande den inlästa punkten och gråas
// ut med en rad överst: "📈 Tid-höjd här" laddar hela punkten som skew-T visar och stänger läget. Klick på kartan låser
// skew-T på punkten (klick igen = släpp). Esc eller knappen igen = av. Pekskärm: tryck på kartan för att byta punkt.
// Tekniken: varje punkt får ett eget modellobjekt (som M); ritning och inläsning sker med M tillfälligt utbytt (synkront,
// inga await under bytet), så all befintlig skew-T-kod används som den är.
const SKF = { pa: false, last: false, mal: null, cache: new Map(), timer: null, nr: 0, M: null };
const SKF_VANTA = 200;   // 19/12 (Jakob): 0,3 -> 0,2 s

function skfNyckel(dtg, iy, ix) { return dtg + "|" + iy + ":" + ix; }
function skfMed(Mh, fn) { const g = M; M = Mh; try { return fn(); } finally { M = g; } }

// vilken punkt skulle ett klick här ge (bara snabba: förhämtad eller vc) - samma regler som hovGitter/hamtaAllt
const SKF_GITTER_KM = 25, SKF_VC_KM = 10;   // 19/12: räckvidd i "Skew-T följer musen"
function skfMalVid(e) {
  const idx = FORH && FORH.idx, dtg = idx && idx.dtg && $("korning").value === "senaste" ? idx.dtg : M ? M.dtg : null; if (!dtg) return null;
  const p = kartPunkt(e), r = { iy: Math.round(KY - 1 - p.y), ix: Math.round(p.x) }; if (r.iy < 0 || r.ix < 0 || r.iy >= KY || r.ix >= KX) return null;
  const ok = idx && idx.dtg === dtg, nk = r.iy + ":" + r.ix;
  if (ok && ((idx.punkter && idx.punkter[nk]) || (idx.gitter && gitterHar(idx, r.iy, r.ix)))) return { dtg, iy: r.iy, ix: r.ix, typ: "forh", km: 0 };
  let n = ok && idx.gitter ? gitterNarmast(idx, r) : null;
  const ll = franRuta(r.ix, r.iy), v = typeof vcNarmastNu === "function" ? vcNarmastNu(ll.lat, ll.lon) : null;
  const gA = n || (ok && idx.gitter ? gitterNarmast(idx, r, true) : null);
  // 19/12 (Jakob): i följ-läget får pekaren träffa längre bort än vid klick - förhämtad punkt inom 25 km, vc-punkt inom 10 km.
  // Båda inom räckhåll: samma regel som vid klick (vcVinner). Siktet på kartan visar alltid var skew-T:n faktiskt gäller.
  const gOk = gA && !gA.forra && gA.km <= SKF_GITTER_KM, vOk = v && v.km <= SKF_VC_KM;
  const vcMal = () => { const rv = ruta(v.lat, v.lon); return rv ? { dtg, iy: rv.iy, ix: rv.ix, typ: "vc", vc: v, km: v.km, lat: v.lat, lon: v.lon } : null; };
  if (vOk && (!gOk || (typeof vcVinner === "function" && vcVinner(gA.km, !!n, v.km)))) { const m = vcMal(); if (m) return m; }
  if (gOk) return { dtg, iy: gA.iy, ix: gA.ix, typ: "forh", km: gA.km, lat: gA.lat, lon: gA.lon };
  return null;
}

// modellobjekt för punkten (förhämtad: hela filen; vc: fasta data ur rutan, timmarna hämtas efter hand)
async function skfModell(mal) {
  const k = skfNyckel(mal.dtg, mal.iy, mal.ix); if (SKF.cache.has(k)) return SKF.cache.get(k);
  const nt = M && M.dtg === mal.dtg ? M.nt : (FORH && FORH.idx && FORH.idx.dtg === mal.dtg ? FORH.idx.nt : await antalTider(mal.dtg));
  const Mh = nyModell(mal.dtg, nt, mal.iy, mal.ix), ll = franRuta(mal.ix, mal.iy); Mh.lat = mal.lat || ll.lat; Mh.lon = mal.lon || ll.lon;
  if (mal.typ === "forh") {
    const idx = await forhamtatIndex(), nk = mal.iy + ":" + mal.ix, fil = idx && idx.punkter && idx.punkter[nk];
    const r = await fetch(fil ? "forhamtat/th/" + idx.dtg + "/" + fil : GITTER_URL + mal.dtg + "/" + mal.iy + "_" + mal.ix + ".json", { cache: "no-store" });
    if (!r.ok) throw new Error("förhämtad punkt saknas (" + r.status + ")");
    const d = await r.json(); if (!d.static || !d.bitar) throw new Error("förhämtad fil ofullständig");
    skfMed(Mh, () => { lasStatik(d.static); for (const [a, b, e, txt] of d.bitar) laggIn(txt, a, b, e); });
  } else {
    const yx = "[" + mal.iy + "][" + mal.ix + "]";
    const s = await hamta(BAS + FIL(mal.dtg) + ".ascii?" + enc("time,ap,b,pressure,height5,latitude" + yx + ",longitude" + yx + ",surface_geopotential[0][0]" + yx));
    if (s.st !== 200) throw new Error("fasta data svar " + s.st);
    skfMed(Mh, () => lasStatik(s.txt)); Mh.vc = { i: mal.vc.i, km: 0, lat: mal.vc.lat, lon: mal.vc.lon };
  }
  if (!Mh.stat) throw new Error("fasta data saknas");
  Mh.t0 = Mh.tid[0] * 1000; Mh.skfTyp = mal.typ; Mh.skfKm = mal.km;
  SKF.cache.set(k, Mh); if (SKF.cache.size > 60) SKF.cache.delete(SKF.cache.keys().next().value);
  return Mh;
}
// det skew-T behöver för timmen t (som skewDelar säger) - rutan och vc parallellt
async function skfTimme(Mh, t) {
  const bu = skfMed(Mh, () => skewBehov(t).nagot ? skewDelar(t, t) : null); if (!bu) return;
  const [rg, rv] = await Promise.all([bu.url ? hamta(bu.url) : null, bu.vcUrl ? hamta(bu.vcUrl) : null]);
  skfMed(Mh, () => { if (rg && rg.st === 200) laggIn(rg.txt, t, t, bu.etikett); if (rv && rv.st === 200) laggIn(rv.txt, t, t, bu.vcEtikett); });
}
// all annan kod som ritar om skew-T (zoom, knappar, timbyte) ska rita den följda punkten medan läget är på
const SKF_ORIG = ritaSkewT;
ritaSkewT = function () { if (SKF.pa && SKF.M) return skfRita(); return SKF_ORIG(); };
function skfRita() {
  if (!SKF.M || skewT === null) return;
  const t = Math.max(0, Math.min(SKF.M.nt - 1, skewT));
  skfMed(SKF.M, () => { const g = skewT; skewT = t; try { SKF_ORIG(); } finally { skewT = g; } });
  const tt = $("skewTitel"); tt.textContent = tt.textContent.replace(/^Skew-T /, "Skew-T " + (SKF.last ? "🔒 " : "🖱 ")) + " · " + (SKF.M.skfTyp === "vc" ? "vc-punkt" : "förhämtad punkt") + (SKF.M.skfKm >= 0.5 ? " " + SKF.M.skfKm.toFixed(SKF.M.skfKm < 10 ? 1 : 0).replace(".", ",") + " km bort" : "");
}
async function skfVisa(mal) {
  const nr = ++SKF.nr; $("skewInfo").textContent = "Hämtar punkten …";
  try { const Mh = await skfModell(mal); if (nr !== SKF.nr || !SKF.pa) return;
    SKF.M = Mh; skfRita(); skfKarta();
    const t = Math.max(0, Math.min(Mh.nt - 1, skewT)); if (skfMed(Mh, () => skewBehov(t).nagot)) { await skfTimme(Mh, t); if (nr !== SKF.nr || !SKF.pa) return; skfRita(); }
    $("skewInfo").textContent = SKF.last ? "🔒 Låst på " + platsNamn(SKF.M.lat, SKF.M.lon) + " – musen ändrar inget. Klick på en annan punkt låser där. Följa musen igen: knappen 🔓 Lås upp, klick på siktet igen eller Esc." : "";
    skfTidHar(); }
  catch (e) { if (nr === SKF.nr) $("skewInfo").textContent = "Kunde inte hämta punkten (" + e.message + ")."; }
}
// 19/12 (Jakob): RÖTT SIKTE på kartan där skew-T:s data faktiskt kommer ifrån (som vald punkt annars), lila om det är en vc-punkt
function skfLasKnapp() { const b = $("skfLasUpp"); if (b) b.hidden = !(SKF.pa && SKF.last); }
function skfLasUpp() { SKF.last = false; skfLasKnapp(); skfKarta(); $("skewInfo").textContent = "Följer musen igen."; }
function skfKarta() {
  skfLasKnapp();
  let g = $("kSkf"); if (!g) { g = el("g", { id: "kSkf", style: "pointer-events:none" }); const m = $("kHov") || $("kMark"); if (m) m.after(g); else return; }
  g.textContent = ""; if (!SKF.pa || !SKF.M || lage !== "th") return;
  const Mh = SKF.M, la = Mh.skfTyp === "vc" && Mh.vc ? Mh.vc.lat : Mh.lat, lo = Mh.skfTyp === "vc" && Mh.vc ? Mh.vc.lon : Mh.lon, k = tillKarta(la, lo), s = vb.w / Math.max(1, $("karta").clientWidth);
  const v = el("g", { transform: "translate(" + k.x + "," + k.y + ") scale(" + s + ")" });
  v.appendChild(el("circle", { r: 9, style: "fill:none;stroke:#fff;stroke-width:4.5;opacity:.85" }));
  v.appendChild(el("circle", { r: 9, style: "fill:none;stroke:var(--red);stroke-width:2.4" }));
  v.appendChild(el("path", { d: "M-14,0h7M7,0h7M0,-14v7M0,7v7", style: "stroke:var(--red);stroke-width:2" }));
  v.appendChild(el("text", { x: 13, y: 22, "font-size": 11, "font-weight": 700, fill: "var(--red)", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, (SKF.last ? "🔒 " : "") + "skew-T här"));
  g.appendChild(v);
}
// ingen snabb punkt under pekaren: skew-T gråas ut med en tydlig rad - man ska inte tro att datat är därifrån
function skfGra(ja) {
  const ram = $("skewSvg"); if (!ram) return; ram.style.opacity = ja ? "0.25" : ""; ram.style.filter = ja ? "grayscale(1)" : "";
  let r = $("skfIngen"); if (!r) { r = document.createElement("div"); r.id = "skfIngen"; r.className = "skfrad"; r.style.borderColor = "var(--red)"; r.style.background = "rgba(255,255,255,.95)";
    // 19/12 (Jakob): raden ligger OVANPÅ diagrammet (absolut) - när den kom och gick knuffade den sidan så kartan hoppade
    const fo = ram.parentElement; if (getComputedStyle(fo).position === "static") fo.style.position = "relative";
    Object.assign(r.style, { position: "absolute", left: "8%", right: "8%", zIndex: 5, margin: 0, pointerEvents: "none", boxShadow: "0 2px 8px rgba(0,0,0,.15)" }); fo.appendChild(r); }
  { const fo = r.parentElement; r.style.top = Math.round(ram.getBoundingClientRect().top - fo.getBoundingClientRect().top + 40) + "px"; }
  r.hidden = !ja; if (ja) r.textContent = "Ingen förhämtad punkt eller vc-punkt här – inget hämtas. " + (SKF.M ? "Diagrammet (gråat) gäller fortfarande " + platsNamn(SKF.M.lat, SKF.M.lon) + " – se röda siktet på kartan." : "Peka nära en grön prick (förhämtat) eller lila linje/prick (vc).");
}
function skfTidHar() { const b = $("skfTH"); if (b && SKF.M) b.textContent = "📈 Tid-höjd här (" + platsNamn(SKF.M.lat, SKF.M.lon) + ")"; }
// pekaren över kartan (anropas från kartans pointermove i Profil)
function skfHover(e) {
  if (!SKF.pa || SKF.last || lage !== "th") return;
  const mal = skfMalVid(e); clearTimeout(SKF.timer);
  if (!mal) { $("skewInfo").textContent = ""; skfGra(true); return; }
  skfGra(false);
  if (SKF.mal && SKF.mal.iy === mal.iy && SKF.mal.ix === mal.ix && SKF.mal.dtg === mal.dtg) return;
  SKF.timer = setTimeout(() => { SKF.mal = mal; skfVisa(mal); }, SKF_VANTA);
}
// klick/tryck på kartan i läget: lås (eller byt låst punkt) - klick på samma punkt släpper
function skfKlick(e) {
  if (!SKF.pa || lage !== "th") return false;
  const mal = skfMalVid(e); if (!mal) { skfGra(true); return true; }
  skfGra(false);
  const samma = SKF.mal && SKF.mal.iy === mal.iy && SKF.mal.ix === mal.ix;
  SKF.last = !(samma && SKF.last); SKF.mal = mal; skfVisa(mal); skfKarta(); return true;
}
function skfLage(pa) {
  if (pa && (!M || !M.stat)) { $("skewInfo").textContent = "Hämta en punkt först."; return; }
  SKF.pa = pa; SKF.last = false; SKF.mal = null; SKF.nr++; clearTimeout(SKF.timer);
  $("skfKnapp").setAttribute("aria-pressed", String(pa)); document.body.classList.toggle("skfPa", pa);
  const rad = $("skfRad"); if (rad) rad.hidden = !pa;
  skfGra(false); try { ritaMarkorer(); } catch (e) { skfKarta(); }   // ritar om båda siktena (tid-höjds blir grått i läget)
  // 19/12 (Jakob): lagren Förhämtat och vc-linjer tänds automatiskt (det är där skew-T kan visas). De som läget tände släcks igen när läget avslutas.
  if (pa) { SKF.tande = []; for (const id of ["visaForh", "vcKnapp"]) { const b = $(id); if (b && b.getAttribute("aria-pressed") !== "true") { b.click(); SKF.tande.push(id); } } }
  else { for (const id of SKF.tande || []) { const b = $(id); if (b && b.getAttribute("aria-pressed") === "true") b.click(); } SKF.tande = []; }
  if (pa && typeof gomTips === "function") gomTips();   // 19/12 (felrapport 44): tid-höjds hovringsruta låg kvar när diagrammet gråades (inga pekarhändelser)
  if (pa) { SKF.M = null; $("skewInfo").textContent = "Peka på kartan – skew-T visar närmaste förhämtade punkt eller vc-punkt. Klick låser."; $("skfOm").textContent = "Skew-T följer musen – tid-höjd nedan gäller " + platsNamn(M.lat, M.lon) + "."; skfTidHar(); }
  else { SKF.M = null; $("skewInfo").textContent = ""; if (skewT !== null) ritaSkewT(); }
}
// kartan ritas om (zoom, flytt) -> siktet följer med
{ const orig = ritaMarkorer; ritaMarkorer = function () { const r = orig.apply(this, arguments); try { skfKarta(); } catch (e) {} return r; }; }
(function skfInit() {
  const st = $("skewStang"); if (!st) return;
  const b = document.createElement("button"); b.className = "sek liten"; b.id = "skfKnapp"; b.setAttribute("aria-pressed", "false"); b.textContent = "🖱 Följer musen";
  b.title = "Skew-T visar närmaste förhämtade punkt eller vc-punkt där pekaren står på kartan (samma timme). Klick på kartan låser. Tid-höjd gråas ut så länge – \"Tid-höjd här\" laddar punkten. Esc = av.";
  b.addEventListener("click", () => skfLage(!SKF.pa)); $("skewInfo").before(b);
  // 19/12 (Jakob): låst sikte -> egen knapp för att följa musen igen (syns bara när det är låst)
  const lu = document.createElement("button"); lu.className = "sek liten"; lu.id = "skfLasUpp"; lu.hidden = true; lu.textContent = "🔓 Lås upp – följ musen";
  lu.title = "Siktet är låst efter ett klick. Tryck här (eller Esc, eller klicka på siktet igen) så följer skew-T musen igen."; lu.addEventListener("click", skfLasUpp); b.after(lu);
  // raden över tid-höjd när läget är på
  const sk = $("skroll"); if (sk) { const r = document.createElement("div"); r.id = "skfRad"; r.className = "skfrad"; r.hidden = true;
    r.innerHTML = '<span id="skfOm"></span> <button class="liten" id="skfTH"></button> <button class="sek liten" id="skfAv">Avsluta läget</button>'; (sk.closest(".diagram") || sk).before(r);
    $("skfTH").addEventListener("click", () => { const Mh = SKF.M; if (!Mh) { skfLage(false); return; }
      const la = Mh.skfTyp === "vc" && Mh.vc ? Mh.vc.lat : Mh.lat, lo = Mh.skfTyp === "vc" && Mh.vc ? Mh.vc.lon : Mh.lon; skfLage(false);
      $("lat").value = la.toFixed(4); $("lon").value = lo.toFixed(4); hamtaAllt(); });
    $("skfAv").addEventListener("click", () => skfLage(false)); }
  const css = document.createElement("style");
  css.textContent = "body.skfPa .diagram{opacity:.3;pointer-events:none;filter:grayscale(.6)}.skfrad{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 8px;margin:4px 0;border:1px dashed #7c3aed;border-radius:6px;background:rgba(124,58,237,.07);font-size:13px}.skfrad[hidden]{display:none}";
  document.head.appendChild(css);
  // timbyte i skew-T medan läget är på: rita om den följda punkten (och hämta timmen om den saknas)
  for (const id of ["skewBak", "skewFram"]) $(id).addEventListener("click", () => { if (SKF.pa && SKF.M) setTimeout(() => { if (SKF.mal) skfVisa(SKF.mal); }, 0); });
  document.addEventListener("keydown", ev => { if (SKF.pa && ev.key === "Escape") { if (SKF.last) skfLasUpp(); else skfLage(false); } });
})();
