// Modelltittaren - FLIKMENYN (5/12, Jakob "Kör på 1"): färre flikar i raden.
// Raden visar bara de flikar man fäst (📌). Övriga ligger i "Mer ▾", sorterade under rubriker. Står man i en flik som
// inte är fäst syns den tillfälligt i raden (streckad) så man ser var man är. Valet sparas i webbläsaren (mt:flikNal).
// Ordning (5/12): dra flikarna i raden (dator) eller ▲▼ under "Anpassa raden" i Mer ▾ (även mobil). Ordningen = listan mt:flikNal.
// Knapparna är desamma som förut (samma id och händelser) - de döljs bara med en klass, så inget annat behöver ändras.
(function flikMeny() {
  const rad = document.querySelector(".flikar"); if (!rad) return;
  const GRUPPER = [
    ["Prognos", ["flikF", "flikTH", "flikP", "flikM0", "flikFjall", "flikLed", "flikSnitt"]],
    ["Nu och observationer", ["flikRad", "flikSat", "flikObsv", "flikTAF", "flikKlim"]],   // 13/12: Klimat heter Statistik och ligger i raden
    ["Särskilt", ["flikBrand", "flikRymd", "flikLjus"]],
    ["Konvektion", ["flikKonv", "flikLyft"]],   // 13/12 (Jakob): egen rubrik - fler konvektionsflikar läggs här
    ["Labb", ["flikExp", "flikTS", "flikFall"]]
  ];
  const STANDARD = ["flikF", "flikTH", "flikRad", "flikSat", "flikObsv", "flikTAF", "flikKlim"];   // 10/12 kväll: MBR0 till Mer ▾ (fälten finns i Favoriter → Övriga fält)
  const alla = GRUPPER.flatMap(g => g[1]).filter(id => $(id));
  // flikar som finns i raden men inte i någon grupp (nya i framtiden) hamnar i Labb och är alltid fästa tills de sorterats in
  for (const b of rad.querySelectorAll('button[role="tab"]')) if (!alla.includes(b.id)) { GRUPPER[GRUPPER.length - 1][1].push(b.id); alla.push(b.id); STANDARD.push(b.id); }
  let nal = STANDARD.slice(); try { const x = JSON.parse(lasa("mt:flikNal") || "null"); if (Array.isArray(x)) nal = x.filter(id => alla.includes(id)); } catch (e) {}
  const spara = () => lagra("mt:flikNal", JSON.stringify(nal));
  if (!lasa("mt:flikEnsUt")) { nal = nal.filter(id => id !== "flikP"); spara(); lagra("mt:flikEnsUt", "1"); }   // 16/12 (Jakob "Kör 1"): Ensemble till Mer ▾ / Prognos (en gång - går att fästa igen med 📌)
  if (!lasa("mt:flikM0Ut")) { nal = nal.filter(id => id !== "flikM0"); spara(); lagra("mt:flikM0Ut", "1"); }   // 10/12 kväll: en gång - MBR0 lossas från raden
  if (!lasa("mt:flikStatIn")) { if (!nal.includes("flikKlim") && $("flikKlim")) { const i = nal.indexOf("flikTAF"); nal.splice(i < 0 ? nal.length : i + 1, 0, "flikKlim"); } spara(); lagra("mt:flikStatIn", "1"); }   // 13/12: en gång - Statistik fästs i raden efter TAF (även hos dem som ordnat raden själva)
  const namn = id => { const e = $(id), l = e.querySelector(".fl"); return (l || e).textContent.trim(); };   // 14/12: flikar med långt och kort namn (.fl/.fk)
  // 14/12 (Jakob): korta namn (TAF-bev., TAF-kon.) när flikraden inte får plats
  { const tajt = () => { rad.classList.remove("tajt");   // raden radbryts (flex-wrap) - trångt = flikarna hamnar på fler än en rad
      const kn = [...rad.children].filter(e => e.offsetParent); if (!kn.length) return;   // alla synliga delar (flikar, Mer, Sändning, Rapportera fel)
      if (rad.scrollWidth > rad.clientWidth + 1 || kn.some(e => e.offsetTop > kn[0].offsetTop + 4)) rad.classList.add("tajt"); };
    try { new ResizeObserver(() => requestAnimationFrame(tajt)).observe(rad); new MutationObserver(() => requestAnimationFrame(tajt)).observe(rad, { childList: true }); } catch (e) {} window.addEventListener("resize", tajt); setTimeout(tajt, 0); setTimeout(tajt, 1500); }

  const mk = (tag, attr, txt) => { const e = document.createElement(tag); for (const k in attr) e.setAttribute(k, attr[k]); if (txt !== undefined) e.textContent = txt; return e; };
  const ytter = mk("span", { class: "flmer" }), kn = mk("button", { class: "flmerknapp", id: "flikMer", "aria-expanded": "false", "aria-haspopup": "true", title: "Fler flikar – 📌 fäster en flik i raden" }, "Mer ▾");
  const pan = mk("div", { class: "flpanel", id: "flikMerPanel", hidden: "" });
  ytter.append(kn, pan);
  rad.insertBefore(ytter, $("delaKnapp") || null);

  // 5/12 kväll (Jakob): Mer ▾ visar bara flikar som INTE redan ligger i raden. Att ordna och lossa flikar i raden
  // görs i läget "Anpassa raden" längst ner (▲▼ och 📌), så listan blir kort till vardags.
  let anpassa = false;
  function byggPanel() {
    pan.textContent = "";
    if (anpassa) {
      pan.append(mk("div", { class: "flrub" }, "I raden – ordning (▲▼ eller dra i raden), 📌 lossar"));
      nal.forEach((id, i) => { const r = mk("div", { class: "flrad" });
        r.append(mk("span", { class: "flordn" }, namn(id)), mk("button", { class: "flupp", "data-id": id, title: "Flytta åt vänster", ...(i === 0 ? { disabled: "" } : {}) }, "▲"), mk("button", { class: "flned", "data-id": id, title: "Flytta åt höger", ...(i === nal.length - 1 ? { disabled: "" } : {}) }, "▼"),
          mk("button", { class: "flnal", "data-id": id, "aria-pressed": "true", title: "Lossa från raden (hamnar i Mer ▾)" }, "📌"));
        pan.append(r); });
      pan.append(mk("button", { class: "flater" }, "Återställ standard"), mk("button", { class: "flanp" }, "◂ Klar"));
      return;
    }
    let n = 0;
    for (const [rub, ids] of GRUPPER) {
      const fl = ids.filter(id => $(id) && !nal.includes(id)); if (!fl.length) continue;
      pan.append(mk("div", { class: "flrub" }, rub));
      for (const id of fl) { n++;
        const r = mk("div", { class: "flrad" }), g = mk("button", { class: "flga", "data-id": id }, namn(id)), p = mk("button", { class: "flnal", "data-id": id, "aria-pressed": "false", title: "Fäst i raden" }, "📌");
        if ($(id).getAttribute("aria-selected") === "true") g.classList.add("aktiv");
        r.append(g, p); pan.append(r); }
    }
    if (!n) pan.append(mk("div", { class: "flrub" }, "Alla flikar ligger redan i raden"));
    pan.append(mk("button", { class: "flanp" }, "Anpassa raden ▸"));
  }
  function ordna() {   // fästa flikar i vald ordning, sedan övriga (dolda / tillfälligt visad), sist Mer ▾
    for (const id of nal) rad.insertBefore($(id), ytter);
    for (const id of alla) if (!nal.includes(id)) rad.insertBefore($(id), ytter);
  }
  function uppdatera() {
    ordna();
    for (const id of alla) { const b = $(id), vald = b.getAttribute("aria-selected") === "true", f = nal.includes(id);
      b.classList.toggle("fl-dold", !f && !vald); b.classList.toggle("fl-tillf", !f && vald); b.draggable = f; }
    const n = alla.length - nal.length; kn.textContent = "Mer" + (n > 0 ? " (" + n + ")" : "") + " ▾";
    if (!pan.hidden) byggPanel();
  }
  const stang = () => { anpassa = false; pan.hidden = true; kn.setAttribute("aria-expanded", "false"); };
  kn.addEventListener("click", e => { e.stopPropagation(); const o = pan.hidden; if (o) byggPanel(); pan.hidden = !o; kn.setAttribute("aria-expanded", String(o)); });
  pan.addEventListener("click", e => {
    e.stopPropagation();
    const t = e.target.closest("button"); if (!t) return;
    if (t.classList.contains("flga")) { stang(); $(t.dataset.id).click(); return; }
    if (t.classList.contains("flnal")) { const id = t.dataset.id; nal = nal.includes(id) ? nal.filter(x => x !== id) : nal.concat(id); spara(); uppdatera(); return; }
    if (t.classList.contains("flupp") || t.classList.contains("flned")) { const i = nal.indexOf(t.dataset.id), j = i + (t.classList.contains("flupp") ? -1 : 1);
      if (i >= 0 && j >= 0 && j < nal.length) { [nal[i], nal[j]] = [nal[j], nal[i]]; spara(); uppdatera(); } return; }
    if (t.classList.contains("flanp")) { anpassa = !anpassa; byggPanel(); return; }
    if (t.classList.contains("flater")) { nal = STANDARD.filter(id => alla.includes(id)); spara(); uppdatera(); }
  });
  document.addEventListener("click", e => { if (!pan.hidden && !ytter.contains(e.target)) stang(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !pan.hidden) { stang(); kn.focus(); } });
  // dra och släpp i raden (dator)
  let dras = null;
  rad.addEventListener("dragstart", e => { const b = e.target.closest && e.target.closest('button[role="tab"]'); if (!b || !nal.includes(b.id)) return; dras = b.id; b.classList.add("fl-dras"); try { e.dataTransfer.setData("text/plain", b.id); e.dataTransfer.effectAllowed = "move"; } catch (x) {} });
  rad.addEventListener("dragover", e => { if (!dras) return; const b = e.target.closest && e.target.closest('button[role="tab"]'); if (b && nal.includes(b.id)) { e.preventDefault(); for (const x of rad.querySelectorAll(".fl-mal")) x.classList.remove("fl-mal"); if (b.id !== dras) b.classList.add("fl-mal"); } });
  rad.addEventListener("drop", e => { if (!dras) return; e.preventDefault(); const b = e.target.closest && e.target.closest('button[role="tab"]');
    if (b && b.id !== dras && nal.includes(b.id)) { const fore = e.clientX < b.getBoundingClientRect().left + b.offsetWidth / 2; nal = nal.filter(x => x !== dras); nal.splice(nal.indexOf(b.id) + (fore ? 0 : 1), 0, dras); spara(); } });
  rad.addEventListener("dragend", () => { for (const x of rad.querySelectorAll(".fl-mal, .fl-dras")) x.classList.remove("fl-mal", "fl-dras"); dras = null; uppdatera(); });
  new MutationObserver(uppdatera).observe(rad, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  uppdatera();
})();
