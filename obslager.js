// ===================================================================
//  OBSERVATIONSLAGRET (4/12, Jakob "Kör") - "🌡 Observationer" i Lager ▾ på kartorna i alla flikar utom Observationer
// ===================================================================
// Samma data och stationsplott som fliken Obs (obsv.js: obvStationer, obvPlott, obvText), men som lager ovanpå
// kartan i de andra flikarna. Konfigurationer: Full, Flyg, Temperatur, Vind, Egen (kryssa i fälten själv).
// Krockar: varje fält har en fast plats runt stationen (obvPlott), och stationer gallras så att plottarna inte överlappar -
// rutan per station blir större ju fler fält som är tända. METAR först, sedan stationer med flest värden. Zooma in = fler.
// Hovra nära en station (även en bortgallrad) = alla värden.
// Stationen: med molnmängd = molncirkel (rund = synop, fyrkant = METAR), annars bara en liten prick (källan står i hovringen).
// Synop: SMHI, FMI (Finland) och DMI (Danmark) via mellanservern från 4/12.
// Tid: står kartan i nu eller framtid visas senaste observationerna (etikett med tid). Står kartan bakåt i tiden visas
// timmen kartan står på ur arkivet (/obs/arkiv, sparas varje timme sedan 30/11). METAR: den senaste som gjorts SENAST
// vid den timmen (ur samma och föregående arkivtimme) - aldrig en som kommit efter.
const OBL_KONF = {
  full: { namn: "Full stationsplott", F: { T: 1, Td: 1, vind: 1, by: 1, N: 1, vis: 1, wx: "bada", bas: 1, p: 1 } },
  flyg: { namn: "Flyg (vind, sikt, väder, molnbas)", F: { vind: 1, by: 1, N: 1, vis: 1, wx: "bada", bas: 1 } },
  temp: { namn: "Temperatur (T, Td, T−Td)", F: { T: 1, Td: 1, spr: 1 } },
  vind: { namn: "Vind (hulling + by)", F: { vind: 1, by: 1 } },
  egen: { namn: "Egen …", F: null }
};
const OBL_FALT = [["T", "T"], ["Td", "Td"], ["spr", "T−Td"], ["vind", "Vind"], ["by", "By"], ["N", "Molnmängd"], ["vis", "Sikt"], ["wx", "Väder"], ["bas", "Molnbas"], ["p", "Tryck"], ["rr", "Nederbörd"]];
let OBL = (() => { let o = {}; try { o = JSON.parse(lasa("mt:obl") || "{}"); } catch (e) {}
  return { pa: o.pa === true, konf: OBL_KONF[o.konf] ? o.konf : "full", kalla: ["bada", "smhi", "metar"].includes(o.kalla) ? o.kalla : "bada",
    egen: Array.isArray(o.egen) ? o.egen : ["T", "vind", "vis", "bas"], storlek: [0.7, 1, 1.3].includes(o.storlek) ? o.storlek : 1, senaste: null, senT: 0, arkiv: new Map(), ritade: [], data: null, etikett: "", tim: 0 }; })();
const oblSpara = () => lagra("mt:obl", JSON.stringify({ pa: OBL.pa, konf: OBL.konf, kalla: OBL.kalla, egen: OBL.egen, storlek: OBL.storlek }));
const oblFalt = () => { if (OBL.konf !== "egen") return OBL_KONF[OBL.konf].F; const F = {}; for (const k of OBL.egen) F[k] = k === "wx" ? "bada" : 1; return F; };
const oblSyns = () => OBL.pa && typeof lage !== "undefined" && lage !== "obsv";
const oblNyckel = t => { const d = new Date(t); return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + p2(d.getUTCHours()); };

// Kartans tid i den flik man står i (ms), eller null = ingen tid (då visas senaste)
function oblKartTid() {
  try {
    if (lage === "p" && P.dtg) { const a = +$("pFran").value, b = +$("pTill").value; if (isFinite(a)) return dtgDatum(P.dtg).getTime() + Math.min(a, isFinite(b) ? b : a) * 3600e3; }
    if (lage === "m0" && M0F.t0) return M0F.t0 + M0F.t * 3600e3;
    if ((lage === "sat" || lage === "rad") && typeof OBS !== "undefined" && OBS.ramar && OBS.ramar[OBS.i] && !OBS.ramar[OBS.i].prognos) return OBS.ramar[OBS.i].t;
    if (lage === "exp" && typeof LAG !== "undefined" && LAG.idx && typeof lagAktiv === "function" && lagAktiv()) { const P_ = LAG.idx.perioder[LAG.p]; if (P_) return Date.parse(P_.fran.replace(/T(\d\d)Z$/, "T$1:00:00Z")); }
  } catch (e) {}
  return null;
}
async function oblHamtaSenaste(tvinga) {
  if (!tvinga && OBL.senaste && Date.now() - OBL.senT < 600e3) return OBL.senaste;
  try { const r = await fetch(OBV_URL); if (r.ok) { const d = await r.json(); if (d.st) { OBL.senaste = d; OBL.senT = Date.now(); } } } catch (e) {}
  return OBL.senaste;
}
async function oblArkiv(nyck) {
  if (OBL.arkiv.has(nyck)) return OBL.arkiv.get(nyck);
  let d = null; try { const r = await fetch(OBV_URL + "/arkiv?t=" + nyck); if (r.ok) { d = await r.json(); if (!d.st) d = null; } } catch (e) {}
  if (OBL.arkiv.size > 60) OBL.arkiv.clear(); OBL.arkiv.set(nyck, d); return d;
}
// Väljer data för kartans tid och ritar
async function oblUppdatera() {
  const g = $("kObvL"); if (!g) return;
  if (!oblSyns()) { g.textContent = ""; OBL.ritade = []; return; }
  const sen = await oblHamtaSenaste(false), mal = oblKartTid();
  let data = sen, etikett = "";
  const vt = t => { const d = new Date(t); return VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + "Z"; };
  if (mal !== null && sen && mal < sen.t - 30 * 60e3) {   // bakåt i tiden -> arkivet
    const H = Math.floor(mal / 3600e3) * 3600e3, a = await oblArkiv(oblNyckel(H)), f = await oblArkiv(oblNyckel(H - 3600e3));
    if (!a && !f) { data = null; etikett = "Obs: inga observationer sparade från " + vt(H) + " (arkivet börjar 30/11)"; }
    else { const metar = {}; for (const m of [...((f && f.metar) || []), ...((a && a.metar) || [])]) {
        if (!m.t || m.t > H + 5 * 60e3 || m.t < H - 90 * 60e3) continue; if (!metar[m.id] || m.t > metar[m.id].t) metar[m.id] = m; }
      data = { t: H, st: a ? a.st : [], metar: Object.values(metar) };
      etikett = "Obs " + vt(H) + (a ? "" : " (bara METAR – SMHI-timmen saknas)"); }
  } else if (sen) {
    etikett = "Obs senaste " + vt(sen.t) + (mal !== null && mal > sen.t + 90 * 60e3 ? " · kartan visar " + Math.round((mal - sen.t) / 3600e3) + " h senare" : "");
  } else etikett = "Obs: kunde inte hämta observationer";
  OBL.data = data; OBL.etikett = etikett; oblRita();
}
function oblRita() {
  const g = $("kObvL"); if (!g) return; g.textContent = ""; OBL.ritade = [];
  if (!oblSyns()) return;
  const svg = $("karta"), px = vb.w / Math.max(1, svg.clientWidth), F = { ...oblFalt() }; F.ram = !!F.N;   // 4/12 (Jakob): ring/fyrkant bara när molnmängden ritas, annars en liten prick
  // etikett uppe till höger i kartan
  if (OBL.etikett) { const e = el("text", { x: vb.x + vb.w - 6 * px, y: vb.y + 14 * px, "font-size": 11 * px, "text-anchor": "end", fill: OBL.data ? "#0f172a" : "#b45309", "font-weight": 700,
      stroke: "#fff", "stroke-width": 3 * px, "paint-order": "stroke" }); e.textContent = OBL.etikett; g.appendChild(e); }
  if (!OBL.data) return;
  const st = obvStationer(OBL.data, OBL.kalla !== "metar", OBL.kalla !== "smhi");
  const syns = st.map(s => { const f = rutaF(s.lat, s.lon); return { s, x: f.fx, y: KY - 1 - f.fy }; }).filter(o => o.x >= vb.x && o.x <= vb.x + vb.w && o.y >= vb.y && o.y <= vb.y + vb.h);
  OBL.alla = syns;
  const vikt = o => (o.s.typ === "m" ? 100 : 0) + ["T", "Td", "ff", "vis", "bas", "wx", "N"].filter(k => fin(o.s[k]) || (k === "wx" && o.s.wx)).length;
  syns.sort((a, b) => vikt(b) - vikt(a));
  // plottens utbredning (skärmpixlar) efter tända fält -> gallring utan överlapp
  const vindR = F.vind ? 28 : 0, txtV = F.T || F.Td ? 36 : 0, txtH = F.p || F.bas || F.rr || F.spr ? 38 : 0, rad = F.vis || F.wx;
  const V = Math.max(8, txtV, vindR), Hh = Math.max(8, txtH, vindR), U = Math.max(8, F.by ? 30 : 0, vindR, F.T || F.p || (F.spr && !F.p) ? 15 : 0), N_ = Math.max(8, rad ? 26 : 0, vindR, F.Td || F.bas ? 15 : 0, F.spr && F.p && F.rr ? 31 : 0);
  const enda = !F.ram && !F.vind && ["T", "Td", "spr", "vis", "wx", "bas", "p", "rr"].filter(k => F[k]).length === 1;   // ett fält mitt på stationen
  const ps = px * OBL.storlek, DX = (enda ? 28 : V + Hh) * ps, DY = (enda ? 14 : U + N_) * ps, vald = [];   // 4/12: Storlek (liten/normal/stor) skalar plotten och gallringsrutan   // 4/12: Storlek (liten/normal/stor) skalar plotten och gallringsrutan
  for (const o of syns) { if (vald.some(q => Math.abs(q.x - o.x) < DX && Math.abs(q.y - o.y) < DY)) continue; vald.push(o); }
  for (const { s, x, y } of vald) obvPlott(g, s, x, y, ps, F, false);
  OBL.ritade = vald;
}
const oblRitaSnart = () => { clearTimeout(OBL.tim); OBL.tim = setTimeout(oblUppdatera, 250); };
// hovring: närmaste station bland ALLA i bilden (även bortgallrade)
function oblTips(e) {
  if (!oblSyns() || !OBL.alla || !OBL.alla.length) return false;
  const p = kartPunkt(e), px = vb.w / Math.max(1, $("karta").clientWidth); let b = null, bd = 12 * px;
  for (const o of OBL.alla) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < bd) { bd = d; b = o.s; } }
  if (!b) return false;
  const hr = typeof obvHojd === "function" ? obvHojd(b) : "";
  visaKTips(obvText(b) + (hr ? "\n" + hr : "") + "\n" + OBL.etikett, e.clientX + 14, e.clientY + 14); return true;
}
(function oblInit() {
  const b = $("oblKnapp"), k = $("oblKonf"), q = $("oblKalla"), eg = $("oblEgen"), sz = $("oblStorlek"); if (!b || !k) return;
  sz.value = String(OBL.storlek);
  for (const [id, x] of Object.entries(OBL_KONF)) k.add(new Option(x.namn, id)); k.value = OBL.konf; q.value = OBL.kalla;
  for (const [id, t] of OBL_FALT) { const l = document.createElement("label"), c = document.createElement("input"); c.type = "checkbox"; c.checked = OBL.egen.includes(id);
    c.addEventListener("change", () => { OBL.egen = OBL_FALT.map(f => f[0]).filter(f => eg.querySelector("input[data-f='" + f + "']").checked); oblSpara(); oblRita(); });
    c.dataset.f = id; l.append(c, " " + t); eg.appendChild(l); }
  const kallRad = () => { const e = $("obsKallRad");   /* 6/12: eget id - "obsKalla" är satellit/radar-väljaren */ if (e) e.hidden = !(OBL.pa || lage === "obsv"); };   // 4/12: källor och licenser när observationer visas
  const visa = () => { kallRad(); b.setAttribute("aria-pressed", String(OBL.pa)); b.hidden = lage === "obsv"; k.hidden = q.hidden = sz.hidden = !OBL.pa || b.hidden; eg.hidden = k.hidden || OBL.konf !== "egen"; };
  b.addEventListener("click", () => { OBL.pa = !OBL.pa; oblSpara(); visa(); if (OBL.pa) oblHamtaSenaste(true).then(oblUppdatera); else oblUppdatera(); });
  k.addEventListener("change", () => { OBL.konf = k.value; oblSpara(); visa(); oblRita(); });
  q.addEventListener("change", () => { OBL.kalla = q.value; oblSpara(); oblRita(); });
  sz.addEventListener("change", () => { OBL.storlek = +sz.value; oblSpara(); oblRita(); });
  visa();
  const svg = $("karta"); if (svg) new MutationObserver(() => { clearTimeout(OBL.zt); OBL.zt = setTimeout(oblRita, 200); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  // flikbyte och kartans tid (samma tidsrutor som qff.js lyssnar på)
  new MutationObserver(() => { visa(); oblRitaSnart(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  for (const id of ["kartTid", "kartTidM0", "obsTid", "lagStatus"]) { const e = $(id); if (e) new MutationObserver(oblRitaSnart).observe(e, { childList: true, subtree: true, characterData: true }); }
  setInterval(() => { if (OBL.pa && !document.hidden) oblHamtaSenaste(true).then(oblUppdatera); }, 600e3);
  if (OBL.pa) setTimeout(oblUppdatera, 1500);
})();
