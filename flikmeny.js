// Modelltittaren - FLIKMENYN (5/12, Jakob "Kör på 1"): färre flikar i raden.
// Raden visar bara de flikar man fäst (📌). Övriga ligger i "Mer ▾", sorterade under rubriker. Står man i en flik som
// inte är fäst syns den tillfälligt i raden (streckad) så man ser var man är. Valet sparas i webbläsaren (mt:flikNal).
// Knapparna är desamma som förut (samma id och händelser) - de döljs bara med en klass, så inget annat behöver ändras.
(function flikMeny() {
  const rad = document.querySelector(".flikar"); if (!rad) return;
  const GRUPPER = [
    ["Prognos", ["flikF", "flikTH", "flikP", "flikM0", "flikFjall", "flikLed"]],
    ["Nu och observationer", ["flikRad", "flikSat", "flikObsv", "flikTAF"]],
    ["Särskilt", ["flikBrand", "flikRymd", "flikLjus", "flikKlim"]],
    ["Labb", ["flikExp", "flikFall"]]
  ];
  const STANDARD = ["flikF", "flikTH", "flikP", "flikM0", "flikRad", "flikSat", "flikObsv", "flikTAF"];
  const alla = GRUPPER.flatMap(g => g[1]).filter(id => $(id));
  // flikar som finns i raden men inte i någon grupp (nya i framtiden) hamnar i Labb och är alltid fästa tills de sorterats in
  for (const b of rad.querySelectorAll('button[role="tab"]')) if (!alla.includes(b.id)) { GRUPPER[3][1].push(b.id); alla.push(b.id); STANDARD.push(b.id); }
  let nal = STANDARD.slice(); try { const x = JSON.parse(lasa("mt:flikNal") || "null"); if (Array.isArray(x)) nal = x.filter(id => alla.includes(id)); } catch (e) {}
  const spara = () => lagra("mt:flikNal", JSON.stringify(nal));
  const namn = id => $(id).textContent.trim();

  const mk = (tag, attr, txt) => { const e = document.createElement(tag); for (const k in attr) e.setAttribute(k, attr[k]); if (txt !== undefined) e.textContent = txt; return e; };
  const ytter = mk("span", { class: "flmer" }), kn = mk("button", { class: "flmerknapp", id: "flikMer", "aria-expanded": "false", "aria-haspopup": "true", title: "Fler flikar – 📌 fäster en flik i raden" }, "Mer ▾");
  const pan = mk("div", { class: "flpanel", id: "flikMerPanel", hidden: "" });
  ytter.append(kn, pan);
  rad.insertBefore(ytter, $("delaKnapp") || null);

  function byggPanel() {
    pan.textContent = "";
    for (const [rub, ids] of GRUPPER) {
      const fl = ids.filter(id => $(id)); if (!fl.length) continue;
      pan.append(mk("div", { class: "flrub" }, rub));
      for (const id of fl) {
        const r = mk("div", { class: "flrad" }), g = mk("button", { class: "flga", "data-id": id }, namn(id)), p = mk("button", { class: "flnal", "data-id": id, "aria-pressed": String(nal.includes(id)), title: nal.includes(id) ? "Fäst i raden – klicka för att lossa" : "Fäst i raden" }, "📌");
        if ($(id).getAttribute("aria-selected") === "true") g.classList.add("aktiv");
        r.append(g, p); pan.append(r);
      }
    }
    const ater = mk("button", { class: "flater" }, "Återställ standard"); pan.append(ater);
  }
  function uppdatera() {
    for (const id of alla) { const b = $(id), vald = b.getAttribute("aria-selected") === "true", f = nal.includes(id);
      b.classList.toggle("fl-dold", !f && !vald); b.classList.toggle("fl-tillf", !f && vald); }
    const n = alla.length - nal.length; kn.textContent = "Mer" + (n > 0 ? " (" + n + ")" : "") + " ▾";
    if (!pan.hidden) byggPanel();
  }
  const stang = () => { pan.hidden = true; kn.setAttribute("aria-expanded", "false"); };
  kn.addEventListener("click", e => { e.stopPropagation(); const o = pan.hidden; if (o) byggPanel(); pan.hidden = !o; kn.setAttribute("aria-expanded", String(o)); });
  pan.addEventListener("click", e => {
    e.stopPropagation();
    const t = e.target.closest("button"); if (!t) return;
    if (t.classList.contains("flga")) { stang(); $(t.dataset.id).click(); return; }
    if (t.classList.contains("flnal")) { const id = t.dataset.id; nal = nal.includes(id) ? nal.filter(x => x !== id) : alla.filter(x => x === id || nal.includes(x)); spara(); uppdatera(); return; }
    if (t.classList.contains("flater")) { nal = STANDARD.filter(id => alla.includes(id)); spara(); uppdatera(); }
  });
  document.addEventListener("click", e => { if (!pan.hidden && !ytter.contains(e.target)) stang(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !pan.hidden) { stang(); kn.focus(); } });
  new MutationObserver(uppdatera).observe(rad, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  uppdatera();
})();
