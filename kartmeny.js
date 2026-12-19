// Modelltittaren - KARTMENYN (4/12): verktygsraden över kartan samlad.
// Rad 1: + − Hela · Sök plats · Fri punkt · Lager (n) ▾ · Verktyg ▾ · fastnålade lager · etiketter för påslagna lager (× = av).
// Rad 2: flikens egna knappar (m0-linje, Siffror, Isolinjer) + koordinaten.
// Knapparna flyttas bara i sidan (samma element, samma id och händelser) - inget i övriga moduler behöver ändras.
(function kartMeny() {
  const rad = document.querySelector(".kartverktyg"); if (!rad || !$("visaFlyg")) return;
  const nod = id => $(id), omr = id => { const e = $(id); return e && e.closest(".omrvalj") || e; };
  // lagren: nyckel, namn i etiketten, element som flyttas, hur man ser att det är på, hur man stänger av
  const LAGER = [
    { k: "flyg", namn: "Flygplatser", el: ["visaFlyg"], knapp: "visaFlyg", standard: true },   // på från början - ingen etikett
    { k: "forh", namn: "Förhämtat", el: ["visaForh", "gitterMaxVal"], knapp: "visaForh" },   // 11/12: förhämtade platser (gittret) i tid-höjd
    { k: "vc", namn: "⋯ vc-linjer", el: ["vcKnapp"], knapp: "vcKnapp" },   // 19/12 (vc.js): linjerna där profilen hämtas snabbt
    { k: "varn", namn: "⚠ Varningar", el: ["visaVarn"], knapp: "visaVarn" },
    { k: "omr", namn: "Områden", el: [omr("visaOmr")], knapp: "visaOmr" },
    { k: "geo", namn: "🗺 Geodata", el: [omr("geoKnapp")], knapp: "geoKnapp", av: () => typeof geoAllaAv === "function" && geoAllaAv() },   // 16/12: geoKnapp öppnar bara menyn - × släcker alla geodatalager
    { k: "kam", namn: "📷 Kameror", el: ["kamKnapp"], knapp: "kamKnapp" },
    { k: "vvis", namn: "🛣 Vägväder", el: ["vvisKnapp", "vvisPar", "vvisH"], knapp: "vvisKnapp" },
    { k: "obl", namn: "🌡 Observationer", el: ["oblKnapp", "oblKonf", "oblKalla", "oblStorlek", "oblEgen"], knapp: "oblKnapp" },   // 4/12 (obslager.js)
    { k: "konrad", namn: "⚡ KONRAD3D", el: ["konradKnapp"], knapp: "konradKnapp" },
    { k: "blixt", namn: "⚡ Blixt FMI", el: ["blixtKnapp", "blixtPer"], knapp: "blixtKnapp", txt: () => typeof blixtEtikett === "function" ? blixtEtikett() : "⚡ Blixt FMI" },   // 13/12 (blixt.js): etiketten visar period och antal
    { k: "qff", namn: "〰 Isobarer", el: ["qffKnapp", "qffSteg"], knapp: "qffKnapp" },
    { k: "terr", namn: "▲ Terräng", el: ["terrLage"], sel: "terrLage" }
  ].filter(L => L.el.every(e => typeof e === "string" ? nod(e) : e));
  const VERKTYG = ["bildKnapp", "ritKnapp", "matKnapp", "formAter"].filter(nod);
  const pa = L => L.sel ? (nod(L.sel).value && nod(L.sel).value !== "av") : nod(L.knapp).getAttribute("aria-pressed") === "true";
  const av = L => { if (L.av) { L.av(); return; } if (L.sel) { const s = nod(L.sel); s.value = "av"; s.dispatchEvent(new Event("change", { bubbles: true })); } else nod(L.knapp).click(); };
  let nalade = []; try { nalade = JSON.parse(lasa("mt:kartNal") || "[]"); } catch (e) {}

  // --- bygg ---
  const mk = (tag, attr, html) => { const e = document.createElement(tag); for (const k in attr) e.setAttribute(k, attr[k]); if (html !== undefined) e.innerHTML = html; return e; };
  const lagerVal = mk("span", { class: "kmvalj" }), lagerKn = mk("button", { class: "sek liten", id: "kmLager", "aria-expanded": "false", title: "Lager på kartan – kryssa i, 📌 = nåla fast som egen knapp. Zooma med mushjulet, hela området = tangenten 0" }, "Lager ▾");
  const lagerPan = mk("div", { class: "kmpanel", id: "kmLagerPanel", hidden: "" });
  lagerVal.append(lagerKn, lagerPan);
  const verkVal = mk("span", { class: "kmvalj" }), verkKn = mk("button", { class: "sek liten", id: "kmVerktyg", "aria-expanded": "false", title: "Rita, mät, bildspel" }, "Verktyg ▾");
  const verkPan = mk("div", { class: "kmpanel", id: "kmVerktygPanel", hidden: "" });
  verkVal.append(verkKn, verkPan);
  const nalRad = mk("span", { class: "kmnal" }), etik = mk("span", { class: "kmetiketter" });
  const brytn = mk("span", { class: "kmbryt" });
  // rader i lagerpanelen: [kryss-del (de flyttade elementen)] [📌]
  const radFor = {};
  for (const L of LAGER) {
    const r = mk("div", { class: "kmrad" }), inne = mk("span", { class: "kminne" });
    for (const e of L.el) inne.append(typeof e === "string" ? nod(e) : e);
    const pin = mk("button", { class: "kmpin", title: "Nåla fast som egen knapp på raden", "aria-pressed": "false" }, "📌");
    pin.addEventListener("click", ev => { ev.stopPropagation(); nala(L.k, !nalade.includes(L.k)); });
    r.append(inne, pin); radFor[L.k] = { r, inne, pin }; lagerPan.append(r);
  }
  for (const id of VERKTYG) { const r = mk("div", { class: "kmrad" }); r.append(nod(id)); verkPan.append(r); }
  // ordning på raden: + − Hela · Sök · Fri punkt · Lager · Verktyg · nålade · etiketter | bryt | flikens knappar · koordinat
  const sok = document.querySelector(".geosok"), fri = nod("fri");
  const forst = nod("zHem"); forst.after(sok || "", fri);
  fri.after(lagerVal, verkVal, nalRad, etik, brytn);
  for (const id of ["m0Linje", "siffror", "visaIso"]) if (nod(id)) rad.append(nod(id));
  if (nod("kartPos")) rad.append(nod("kartPos"));

  // --- nåla fast ---
  function nala(k, ja) {
    nalade = nalade.filter(x => x !== k); if (ja) nalade.push(k);
    try { lagra("mt:kartNal", JSON.stringify(nalade)); } catch (e) {}
    placera(); uppdatera();
  }
  function placera() {
    for (const L of LAGER) { const R = radFor[L.k], ja = nalade.includes(L.k);
      R.pin.setAttribute("aria-pressed", String(ja));
      if (ja) { const span = nalRad.querySelector("[data-k='" + L.k + "']") || mk("span", { class: "kmnalad", "data-k": L.k }); span.append(...R.inne.childNodes); nalRad.append(span); }
      else { const span = nalRad.querySelector("[data-k='" + L.k + "']"); if (span) { R.inne.append(...span.childNodes); span.remove(); } } }
    // ordningen i nålraden följer listan
    for (const L of LAGER) { const s = nalRad.querySelector("[data-k='" + L.k + "']"); if (s) nalRad.append(s); }
  }

  // --- etiketter och räknare ---
  function uppdatera() {
    let n = 0; etik.textContent = "";
    for (const L of LAGER) { const R = radFor[L.k];   // rader vars knappar är dolda i den här fliken döljs
      if (R) R.r.hidden = ![...R.inne.children].some(e => !e.hidden && getComputedStyle(e).display !== "none");
      if (!pa(L) || L.standard) continue; n++;
      if (nalade.includes(L.k)) continue;
      const namn = L.sel ? "▲ Terräng: " + (nod(L.sel).selectedOptions[0] ? nod(L.sel).selectedOptions[0].textContent.replace(/^Modellterräng:\s*/i, "") : "") : L.txt ? L.txt() : L.namn;
      const c = mk("button", { class: "kmetikett", title: "Stäng av " + namn.replace(/^[^\wÅÄÖåäö]+\s*/, "") }, namn + " <b>×</b>");
      c.addEventListener("click", () => { av(L); setTimeout(uppdatera, 50); }); etik.append(c); }
    lagerKn.textContent = n ? "Lager (" + n + ") ▾" : "Lager ▾";
    if (nod("siffror")) nod("siffror").hidden = typeof lage !== "undefined" && (lage === "th" || lage === "taf" || lage === "exp" || lage === "snitt");   // 4/12: Tid-höjd (bara välja punkt), TAF och Experiment har inga siffror
  }
  const obs = new MutationObserver(() => uppdatera());
  for (const L of LAGER) if (L.knapp) obs.observe(nod(L.knapp), { attributes: true, attributeFilter: ["aria-pressed"] });
  for (const L of LAGER) if (L.sel) nod(L.sel).addEventListener("change", () => setTimeout(uppdatera, 0));
  new MutationObserver(() => setTimeout(uppdatera, 0)).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  lagerKn.addEventListener("click", () => setTimeout(uppdatera, 0));

  // --- öppna/stäng menyerna ---
  function oppna(kn, pan, ja) { pan.hidden = !ja; kn.setAttribute("aria-expanded", String(ja)); }
  lagerKn.addEventListener("click", e => { e.stopPropagation(); oppna(verkKn, verkPan, false); oppna(lagerKn, lagerPan, lagerPan.hidden); });
  verkKn.addEventListener("click", e => { e.stopPropagation(); oppna(lagerKn, lagerPan, false); oppna(verkKn, verkPan, verkPan.hidden); });
  // verktygen stänger menyn när man valt (man ska rita/mäta i kartan)
  verkPan.addEventListener("click", e => { if (e.target.closest("button")) setTimeout(() => oppna(verkKn, verkPan, false), 0); });
  document.addEventListener("click", e => { if (!lagerVal.contains(e.target) && !e.target.closest(".omrmeny")) oppna(lagerKn, lagerPan, false); if (!verkVal.contains(e.target)) oppna(verkKn, verkPan, false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { oppna(lagerKn, lagerPan, false); oppna(verkKn, verkPan, false); } });

  placera(); uppdatera();
  // 4/12: + − Hela är dolda (mushjul/nyp). Hela = tangenten 0 eller Home när man inte skriver i en ruta.
  document.addEventListener("keydown", e => { if ((e.key === "0" || e.key === "Home") && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "") && nod("zHem")) { e.preventDefault(); nod("zHem").click(); } });
  setTimeout(uppdatera, 1500);   // lager som slås på vid start (sparade val) hinner sätta aria-pressed
})();
