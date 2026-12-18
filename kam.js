// kam.js - NYTT 23/11: WEBBKAMEROR pa kartan (knappen "📷 Kameror"), fran Windy Webcams via mellanservern /kameror.
// Hamtar kamerorna i det synliga kartutsnittet (max 50, mest populara forst) nar kartan flyttas/zoomas (0,6 s efter sista
// rorelsen). + vägkameror Sverige (Trafikverket) och Finland (Fintraffic). Hovra = liten bild, namn och senaste bildtid. Klick = kamerans sida hos Windy (ny flik).
// Bildlankarna galler ca 10 min (Windys gratisniva) - darfor hamtas listan om nar man tittar igen efter en stund.
// Titlar och adresser fran Windy visas alltid escapade.
const KAM_URL = "https://modelltittaren.metvyer.workers.dev/kameror?bbox=";
// 17/12 (Jakob "Kör"): + FINLANDS VÄGKAMEROR (Fintraffic via digitraffic.fi, CC 4.0 BY, CORS tillåtet). Stationslistan hämtas en gång,
// bilden (senaste, ca var 10:e min) länkas direkt från weathercam.digitraffic.fi när man hovrar - inget sparas här. Max 60 i utsnittet.
const KAM_FI_URL = "https://tie.digitraffic.fi/api/weathercam/v1/stations", KAM_FI_BILD = "https://weathercam.digitraffic.fi/";
async function kamFinland(b) {
  if (!KAM.fi) { try { const r = await fetch(KAM_FI_URL, { headers: { "Digitraffic-User": "Modelltittaren/metvyer" } }); const j = r.ok ? await r.json() : null;
    KAM.fi = (j && j.features || []).map(f => { const p = f.properties || {}, pr = (p.presets || []).filter(x => x.inCollection !== false);
      return pr.length && f.geometry ? { n: String(p.name || f.id).replace(/_/g, " "), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], t: p.dataUpdatedTime || "", fi: pr.map(x => x.id) } : null; }).filter(Boolean);
  } catch (e) { return []; } }
  const [N, O, S, V] = b; return KAM.fi.filter(k => k.lat <= N && k.lat >= S && k.lon <= O && k.lon >= V)
    .map(k => ({ ...k, t: "", b: KAM_FI_BILD + k.fi[0] + ".jpg?" + Math.floor(Date.now() / 600e3), u: KAM_FI_BILD + k.fi[0] + ".jpg" }));   // ?10-min-steg: inte gammal bild ur webbläsarens cache
}
// 18/12 (Jakob "Kör"): + TRAFIKVERKETS VÄGKAMEROR (ca 1 500, CC0) via mellanservern /kameror/trv (cache 10 min). Bilden länkas direkt
// från Trafikverket. Alla kameror i utsnittet ritas, men prickar som skulle hamna på varandra sållas bort (ruta ca 16 px på skärmen).
const KAM_SE_URL = "https://modelltittaren.metvyer.workers.dev/kameror/trv";
async function kamSverige(b) {
  if (!KAM.se || Date.now() - KAM.seT > 10 * 60e3) { try { const r = await fetch(KAM_SE_URL); const j = r.ok ? await r.json() : null; if (Array.isArray(j)) { KAM.se = j; KAM.seT = Date.now(); } } catch (e) {} }
  if (!KAM.se) return []; const [N, O, S, V] = b, st = Math.floor(Date.now() / 300e3);
  return KAM.se.filter(k => k.lat <= N && k.lat >= S && k.lon <= O && k.lon >= V).map(k => ({ n: k.n, lat: k.lat, lon: k.lon, t: k.t, se: true, b: k.b + "?" + st, u: k.f || k.b }));
}
let KAM = { pa: lasa("mt:kam") === "ja", lista: [], nyckel: "", t: 0, tim: 0 };
const kamEsc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function kamBbox() {   // synliga utsnittet i grader (horn + kantmitter, Lambert-rutnatet ar snett)
  if (typeof vb === "undefined") return null;
  let N = -90, S = 90, O = -180, V = 180;
  for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
    const x = vb.x + fx * vb.w, y = vb.y + fy * vb.h, ll = franRuta(x, KY - 1 - y);
    if (!ll || !isFinite(ll.lat)) continue; N = Math.max(N, ll.lat); S = Math.min(S, ll.lat); O = Math.max(O, ll.lon); V = Math.min(V, ll.lon); }
  return N > S ? [N, O, S, V].map(v => +v.toFixed(2)) : null;
}
async function kamHamta() {
  if (!KAM.pa) return;
  const b = kamBbox(); if (!b) return;
  const nyck = b.map(v => Math.round(v * 2) / 2).join(",");
  if (nyck === KAM.nyckel && Date.now() - KAM.t < 8 * 60e3) { kamRita(); return; }
  const [js, fi, se] = await Promise.all([fetch(KAM_URL + b.join(",")).then(r => r.ok ? r.json() : []).catch(() => []), kamFinland(b), kamSverige(b)]);
  if (Array.isArray(js) || fi.length || se.length) { KAM.lista = [...(Array.isArray(js) ? js : []), ...se, ...fi]; KAM.nyckel = nyck; KAM.t = Date.now(); }
  kamRita();
}
function kamRita() {
  const g = $("kKam"); if (!g) return; g.textContent = ""; if (!KAM.pa) return;
  const px = vb.w / Math.max(300, ($("karta") || {}).clientWidth || 800), r = 7 * px, cell = 16 * px, upptagen = new Set(); let n = 0;
  KAM.lista.forEach((k, i) => { const p = tillKarta(k.lat, k.lon); if (!isFinite(p.x)) return;
    // sållning: en prick per ruta om ca 16 px (Windy först = mest populära, sedan vägkamerorna)
    const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), nk = cx + ":" + cy; if (upptagen.has(nk)) return; upptagen.add(nk); n++;
    const c = el("g", { class: "kam", "data-i": i, transform: "translate(" + p.x.toFixed(1) + "," + p.y.toFixed(1) + ")", style: "cursor:pointer" });
    c.appendChild(el("circle", { r, fill: k.fi ? "#1e3a8a" : k.se ? "#15803d" : "#0f172a", stroke: "#fff", "stroke-width": r * 0.25 }));
    c.appendChild(el("text", { "text-anchor": "middle", y: r * 0.38, "font-size": r * 1.05, fill: "#fff" }, "📷"));
    g.appendChild(c); });
  const k = $("kamKnapp"); if (k) k.title = "Kameror: " + KAM.lista.length + " i utsnittet, " + n + " ritade (prickar som skulle hamna på varandra sållas - zooma in för fler). Svart = webbkameror (Windy.com, max 50 mest populära; klick = kamerans sida). Grön = Trafikverkets vägkameror (CC0). Blå = Finlands vägkameror (Fintraffic / digitraffic.fi, CC 4.0 BY). Hovra = bild.";
}
function kamFran(mal) { const m = mal && mal.closest && mal.closest(".kam"); return m ? KAM.lista[+m.dataset.i] : null; }
// anropas fran kartTips och kartKlick i index.html
function kamTips(e) {
  const k = kamFran(e.target); if (!k) return false;
  const tid = k.t ? new Date(k.t) : null;
  $("kTips").style.maxWidth = "420px";
  visaKTips('<b>' + kamEsc(k.n) + '</b>' + (tid && !isNaN(tid) ? ' <span style="color:#6b7280">' + p2(tid.getUTCHours()) + p2(tid.getUTCMinutes()) + 'Z ' + tid.getUTCDate() + '/' + (tid.getUTCMonth() + 1) + '</span>' : '') +
    (k.b && /^https:\/\//.test(k.b) ? '\n<img src="' + kamEsc(k.b) + '" style="width:400px;max-width:100%;display:block;margin-top:4px;border-radius:4px" alt="">' : '\n(ingen bild)') +
    (k.se ? '\n<span style="color:#6b7280;font-size:11px">Vägkamera, Trafikverket (CC0) · klicka för full storlek</span>' : k.fi ? '\n<span style="color:#6b7280;font-size:11px">Vägkamera, Fintraffic / digitraffic.fi, licens CC 4.0 BY' + (k.fi.length > 1 ? ' · ' + k.fi.length + ' vyer, klick = första' : '') + ' · klicka för full storlek</span>'
      : '\n<span style="color:#6b7280;font-size:11px">Klicka för kamerans sida hos Windy.com</span>'), e.clientX + 14, e.clientY + 14, true);
  return true;
}
function kamKlick(e, mal) { const k = kamFran(mal); if (!k) return false; if (/^https:\/\//.test(k.u)) window.open(k.u, "_blank", "noopener"); return true; }
(function kamInit() {
  const b = $("kamKnapp"); if (!b) return;
  b.setAttribute("aria-pressed", String(KAM.pa));
  b.addEventListener("click", () => { KAM.pa = !KAM.pa; lagra("mt:kam", KAM.pa ? "ja" : ""); b.setAttribute("aria-pressed", String(KAM.pa)); if (KAM.pa) kamHamta(); else kamRita(); });
  const svg = $("karta");
  if (window.MutationObserver && svg) new MutationObserver(() => { clearTimeout(KAM.tim); KAM.tim = setTimeout(kamHamta, 600); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  if (KAM.pa) setTimeout(kamHamta, 1500);
})();
