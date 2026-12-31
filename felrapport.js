// felrapport.js - 11/12 (Jakob "Kör"): knappen "Rapportera fel" i flikraden. Man skriver vad som är fel; sidans
// läge, de senaste klicken/valen, felmeddelanden, statusrader och en bild av kartan skickas till mellanservern
// (/felrapport -> D1). Claude läser rapporterna direkt i databasen. Inget skickas förrän man trycker Skicka.
const FR = { klick: [], fel: [], status: [], start: Date.now() };
try { for (const f of (window.__tidigaFel || [])) FR.fel.push({ ...f, tidigt: true }); } catch (e) {}   // 31/12: fel från innan den här filen laddades
const FR_URL = "https://modelltittaren.metvyer.workers.dev/felrapport";
const frRing = (a, o, max) => { a.push(o); if (a.length > max) a.splice(0, a.length - max); };
const frTid = () => new Date().toISOString().slice(11, 19) + "Z";
const frKort = (t, n) => String(t == null ? "" : t).replace(/\s+/g, " ").trim().slice(0, n || 80);

// ---------- insamling (bara sidans egna knappar och val) ----------
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("button, a, [role=tab], summary, label"); if (!b || b.closest("#frDialog")) return;
  frRing(FR.klick, { t: frTid(), typ: "klick", id: b.id || "", txt: frKort(b.textContent || b.title, 50), lage: typeof lage !== "undefined" ? lage : "" }, 40);
}, true);
document.addEventListener("change", e => {
  const el_ = e.target; if (!el_ || el_.closest("#frDialog") || !/^(SELECT|INPUT)$/.test(el_.tagName) || el_.type === "password") return;
  frRing(FR.klick, { t: frTid(), typ: "val", id: el_.id || el_.name || "", varde: frKort(el_.type === "checkbox" ? el_.checked : el_.value, 60) }, 40);
}, true);
window.addEventListener("error", e => frRing(FR.fel, { t: frTid(), fel: frKort(e.message, 300), var: frKort((e.filename || "").split("/").pop() + ":" + e.lineno + ":" + e.colno, 80) }, 20));
window.addEventListener("unhandledrejection", e => frRing(FR.fel, { t: frTid(), fel: "promise: " + frKort(e.reason && (e.reason.stack || e.reason.message) || e.reason, 300) }, 20));
{ const orig = console.error; console.error = function () { try { frRing(FR.fel, { t: frTid(), fel: "console: " + frKort([...arguments].map(x => x && x.message || x).join(" "), 300) }, 20); } catch (x) {} return orig.apply(this, arguments); }; }
setTimeout(() => {
  for (const id of ["pStatus", "iStatus", "gitterNot", "brisHamtInfo", "brisKlStatus", "brisKlGammal", "brisKlDom", "obsStatus", "m0Status", "favDetaljInfo", "obsModTxt"]) {   // 14/12: + iStatus och gitterNot (Profil) - "status" fanns aldrig som id
    const e = $(id); if (!e) continue; let forra = "";
    new MutationObserver(() => { const t = frKort(e.textContent, 200); if (t && t !== forra) { forra = t; frRing(FR.status, { t: frTid(), id, txt: t }, 30); } })
      .observe(e, { childList: true, subtree: true, characterData: true });
  }
}, 1500);

// ---------- sidans läge ----------
function frLage() {
  const v = id => { const e = $(id); return e ? (e.type === "checkbox" ? e.checked : e.value) : undefined; };
  const txt = id => { const e = $(id); return e ? frKort(e.textContent, 300) : undefined; };
  const L = { lage: typeof lage !== "undefined" ? lage : null, fav: typeof fav !== "undefined" ? fav : null, url: location.pathname + location.search + location.hash };
  try { L.ens = { dtg: P.dtg, param: v("pParam"), visa: v("pVisa"), fran: v("pFran"), till: v("pTill"), trosk: v("pTrosk"), uppl: v("pUppl"), storlek: v("pStorlek"),
    kombo: v("pKombo"), lat: v("lat"), lon: v("lon"), detalj: !!P.detalj, upptagen: !!P.upptagen, vis: P.varden ? P.varden.vis.map(r => r.o.s + ":" + r.o.ny + "x" + r.o.nx) : null }; } catch (e) {}
  try { L.svidx = typeof SVIDX !== "undefined" && SVIDX ? { dtg: SVIDX.dtg, vs: SVIDX.vs, n: (SVIDX.tider || []).length } : null; } catch (e) {}
  try { L.vy = typeof vb !== "undefined" ? { x: Math.round(vb.x), y: Math.round(vb.y), w: Math.round(vb.w) } : null; } catch (e) {}
  try { if (typeof M0F !== "undefined") L.m0 = { v: M0F.v, v2: M0F.v2, t: M0F.t, dtg: M0F.dtg, lyssnar: !!M0F.lyssnar, valt: $("m0Param") ? $("m0Param").value : null, favOvr: typeof FOVR !== "undefined" && FOVR.pa }; } catch (e) {}
  try { if (typeof OBS !== "undefined" && OBS.lage) L.obs = { lage: OBS.lage, i: OBS.i, n: OBS.ramar.length, t: OBS.ramar[OBS.i] && OBS.ramar[OBS.i].t, modNb: typeof RMOD !== "undefined" && RMOD.pa }; } catch (e) {}
  L.texter = { kartTid: txt("kartTid"), kartTidM0: txt("kartTidM0"), status: txt("pStatus"), sam: txt("pSam"), obsStatus: txt("obsStatus"), m0Status: txt("m0Status"),
    profilStatus: txt("iStatus"), punkt: (() => { const e = $("gitterNot"); return e && !e.hidden ? txt("gitterNot") : ""; })() };   // 14/12 (Jakob): Profils statusrad och raden "Punkt" - rapport 12 gick inte att avgöra utan dem
  // 14/12 (felrapport 15): Bris/AIFS/IFS-panelen och klustren - vad raderna sa och vad som var valt
  try { if (typeof BRI !== "undefined" && typeof brisPa === "function" && brisPa()) { const sy = id => { const e = $(id); return e && !e.hidden && e.offsetParent ? txt(id) : ""; };
    L.bris = { ens: BRI.ens, dtg: BRI.dtg, tid: BRI.i, pagar: typeof brisPagar === "function" && brisPagar(), hamtInfo: sy("brisHamtInfo"), klStatus: sy("brisKlStatus"), klGammal: sy("brisKlGammal"), klDom: sy("brisKlDom"), klInfo: sy("brisKlInfo"),
      kluster: typeof KLU !== "undefined" ? { pa: KLU.pa, set: KLU.set, f: KLU.f, metod: KLU.metod, om: KLU.om, skapad: KLU.raw && KLU.raw.skapad, korningar: KLU.raw && KLU.raw.korningar } : null }; } } catch (e) {}
  try { if (typeof M !== "undefined" && M) L.profil = { dtg: M.dtg, iy: M.iy, ix: M.ix, lat: M.lat, lon: M.lon, harData: !!M.stat }; } catch (e) {}
  try { const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^mt:/.test(k) && !/nyckel|delning|losen|token/i.test(k)) ls[k] = frKort(localStorage.getItem(k), 120); } L.inst = ls; } catch (e) {}   // 11/12: aldrig Sändningens nycklar (nyckel/delning)
  return L;
}
// ---------- kartbild: kartans SVG med de lager som syns, som JPEG (externa radar-/satellitbilder kommer inte med) ----------
async function frKartBild() {
  const svg = $("karta"); if (!svg) return "";
  const kl = svg.cloneNode(true), O = svg.querySelectorAll("*"), K = kl.querySelectorAll("*");
  // kartans färger och linjer kommer från CSS - skriv in de beräknade värdena på kopian (annars svart bild)
  const EG = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "opacity", "visibility", "font-size", "font-weight", "font-family", "paint-order", "text-anchor"];
  for (let i = 0; i < O.length; i++) { const o = O[i], k = K[i]; if (!k || !k.style) continue;
    const cs = getComputedStyle(o); if (cs.display === "none") { k.setAttribute("display", "none"); continue; }
    if (o.tagName === "image" || o.tagName === "mask" || o.tagName === "clipPath") continue;
    for (const e of EG) { const w = cs.getPropertyValue(e); if (w) k.style.setProperty(e, w); } }
  for (const im of kl.querySelectorAll("image")) { const h = im.getAttribute("href") || ""; if (!/^data:/.test(h)) im.remove(); }
  const r = svg.getBoundingClientRect(), W = Math.min(1400, Math.round(r.width * 1.5)), H = Math.round(W * r.height / Math.max(1, r.width));
  kl.setAttribute("width", W); kl.setAttribute("height", H); kl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(kl)], { type: "image/svg+xml" }));
  try {
    const img = new Image(); await new Promise((ok, nej) => { img.onload = ok; img.onerror = nej; img.src = url; });
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const cx = cv.getContext("2d");
    cx.fillStyle = getComputedStyle(svg).backgroundColor && getComputedStyle(svg).backgroundColor !== "rgba(0, 0, 0, 0)" ? getComputedStyle(svg).backgroundColor : "#dbe7f3"; cx.fillRect(0, 0, W, H); cx.drawImage(img, 0, 0, W, H);
    cx.font = "bold 15px system-ui, sans-serif"; cx.fillStyle = "#111827";   // kartrubriken (HTML ovanpå kartan) skrivs in
    const rub = [$("kartTid"), $("kartTidM0")].find(e => e && e.offsetParent && e.textContent.trim());
    if (rub) { cx.fillStyle = "rgba(255,255,255,.9)"; cx.fillRect(6, 6, Math.min(W - 12, 560), 26); cx.fillStyle = "#111827"; cx.fillText(frKort([...rub.childNodes].map(n => n.textContent).join(" · "), 110), 12, 24); }
    let q = 0.82, d = cv.toDataURL("image/jpeg", q); while (d.length > 1400000 && q > 0.4) { q -= 0.15; d = cv.toDataURL("image/jpeg", q); }
    return d;
  } catch (e) { frRing(FR.fel, { t: frTid(), fel: "kartbild: " + frKort(e && e.message || e, 120) }, 20); return ""; }
  finally { URL.revokeObjectURL(url); }
}
// ---------- 16/12 (Jakob): riktig skärmdump - webbläsaren frågar vilken flik/vilket fönster; en enda bild, sedan stängs delningen ----------
async function frSkarmBild() {
  if (!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia)) return { fel: "webbläsaren kan inte ta skärmdump" };
  let st = null;
  try {
    st = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "browser" }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude" });
    const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = st; await v.play();
    await new Promise(r => setTimeout(r, 400));   // låt första bilden komma fram (och delningsraden lägga sig)
    const w0 = v.videoWidth, h0 = v.videoHeight; if (!w0 || !h0) return { fel: "tom bild" };
    const k = Math.min(1, 1920 / w0), W = Math.round(w0 * k), H = Math.round(h0 * k);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; cv.getContext("2d").drawImage(v, 0, 0, W, H);
    let q = 0.8, d = cv.toDataURL("image/jpeg", q); while (d.length > 1400000 && q > 0.35) { q -= 0.15; d = cv.toDataURL("image/jpeg", q); }
    return { bild: d };
  } catch (e) { return { fel: e && e.name === "NotAllowedError" ? "skärmdumpen avbröts" : "skärmdump: " + frKort(e && e.message || e, 80) }; }
  finally { if (st) st.getTracks().forEach(t => t.stop()); }
}
// ---------- rutan ----------
function frOppna() {
  const d = $("frDialog"); if (!d) return;
  $("frText").value = ""; $("frSvar").textContent = ""; $("frSkicka").disabled = false;
  try { $("frNamn").value = localStorage.getItem("mt:frNamn") || ""; } catch (e) {}
  if (d.showModal) d.showModal(); else d.setAttribute("open", "");
  setTimeout(() => $("frText").focus(), 50);
}
async function frSkicka() {
  const text = $("frText").value.trim(), svar = $("frSvar");
  if (text.length < 3) { svar.textContent = "Skriv några ord om vad som är fel."; return; }
  $("frSkicka").disabled = true; svar.textContent = "Skickar …";
  try { localStorage.setItem("mt:frNamn", $("frNamn").value.trim()); } catch (e) {}
  const d = $("frDialog"), bildMed = $("frBild").checked;
  if (d.close) d.close(); else d.removeAttribute("open");   // stäng först så att rutan inte kommer med i bilden
  const bild = bildMed ? await frKartBild() : "";
  const sk = $("frSkarm") && $("frSkarm").checked ? await frSkarmBild() : null, skarmbild = sk && sk.bild || "";
  if (sk && sk.fel) frRing(FR.fel, { t: frTid(), fel: sk.fel }, 20);
  /* 16/12 (Jakob): rutan öppnas inte igen - svaret visas som en kort lapp nere till höger; bara vid fel kommer rutan tillbaka med texten kvar */
  const lapp = t => { let e = $("frLapp"); if (!e) { e = document.createElement("div"); e.id = "frLapp"; e.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;max-width:420px;background:#111827;color:#fff;padding:10px 14px;border-radius:8px;font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.25)"; document.body.appendChild(e); }
    e.textContent = t; e.hidden = false; clearTimeout(e._t); e._t = setTimeout(() => { e.hidden = true; }, 7000); };
  const igen = t => { svar.textContent = t; $("frSkicka").disabled = false; if (d.showModal) d.showModal(); else d.setAttribute("open", ""); };
  lapp("Skickar felrapporten …");
  const kropp = { text, namn: $("frNamn").value.trim(), flik: typeof lage !== "undefined" ? lage : "", lage: frLage(), klick: FR.klick, fel: FR.fel, status: FR.status,
    ver: [...document.scripts].map(s => (s.src.match(/\/([a-z0-9]+)\.js\?v=([0-9-]+)/) || []).slice(1).join("@")).filter(Boolean).join(" "),
    ua: navigator.userAgent, skarm: innerWidth + "x" + innerHeight + "@" + (devicePixelRatio || 1), bild, skarmbild };
  try {
    const r = await fetch(FR_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(kropp) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) { lapp("Tack! Rapport nr " + j.id + " är sparad" + (bild ? " med kartbild" : "") + (skarmbild ? (bild ? " och skärmdump" : " med skärmdump") : sk ? " (utan skärmdump: " + sk.fel + ")" : "") + "."); $("frText").value = ""; }
    else { lapp("Felrapporten gick inte att skicka."); igen("Gick inte att skicka: " + (j.fel || ("svar " + r.status))); }
  } catch (e) { lapp("Felrapporten gick inte att skicka."); igen("Gick inte att skicka (" + frKort(e.message, 80) + ")."); }
}
(function frInit() {
  const k = $("frKnapp"); if (!k) return;
  k.addEventListener("click", frOppna);
  $("frSkicka").addEventListener("click", frSkicka);
  $("frAvbryt").addEventListener("click", () => { const d = $("frDialog"); if (d.close) d.close(); else d.removeAttribute("open"); });
})();
