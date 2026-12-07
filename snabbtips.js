"use strict";
// ===================================================================
//  SNABBA VERKTYGSTIPS (7/12, Jakob): webbläsarens egna tips (title) dröjer ofta mer än en sekund.
//  Här visas title-texten i en egen ruta efter 0,4 s när musen vilar på ett element. Gäller hela sidan.
//  Bara mus (inte pek/penna). title-attributet lånas medan musen är över elementet (annars kommer även
//  webbläsarens tips) och läggs tillbaka efteråt - om koden inte själv har satt ett nytt under tiden.
//  Element med data-egentips="1" har en egen hovringsruta och hoppas över.
// ===================================================================
(() => {
  const DROJ_MS = 400;
  let tim = null, akt = null, mx = 0, my = 0;
  const ruta = document.createElement("div"); ruta.className = "tips ktips snabbtips"; ruta.hidden = true;
  document.body.appendChild(ruta);
  const placera = () => {
    const w = ruta.offsetWidth, h = ruta.offsetHeight; let x = mx + 14, y = my + 18;
    if (x + w > innerWidth - 8) x = innerWidth - 8 - w; if (y + h > innerHeight - 8) y = my - h - 10;
    ruta.style.left = Math.max(8, x) + "px"; ruta.style.top = Math.max(8, y) + "px";
  };
  const slapp = () => {
    clearTimeout(tim); tim = null; ruta.hidden = true;
    if (akt) { if (!akt.hasAttribute("title") && akt.dataset.snabbTitel !== undefined) akt.setAttribute("title", akt.dataset.snabbTitel); delete akt.dataset.snabbTitel; akt = null; }
  };
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    if (akt && akt.contains(e.target)) return;
    const m = e.target.closest ? e.target.closest("[title]") : null;
    slapp(); if (!m || m.closest("[data-egentips]")) return;
    const txt = m.getAttribute("title"); if (!txt || !txt.trim()) return;
    akt = m; m.dataset.snabbTitel = txt; m.removeAttribute("title");
    tim = setTimeout(() => { if (akt !== m) return; ruta.textContent = txt; ruta.hidden = false; placera(); }, DROJ_MS);
  }, true);
  document.addEventListener("pointermove", e => { if (e.pointerType !== "mouse") return; mx = e.clientX; my = e.clientY; if (!ruta.hidden) placera(); }, { capture: true, passive: true });
  document.addEventListener("pointerout", e => { if (akt && !(e.relatedTarget && akt.contains(e.relatedTarget))) slapp(); }, true);
  for (const t of ["pointerdown", "wheel", "keydown"]) document.addEventListener(t, slapp, { capture: true, passive: true });
  addEventListener("blur", slapp);
})();
