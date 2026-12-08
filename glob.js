// ===================================================================
//  HELA KLOTET (8/12, Jakob "Kör") - globvy i fliken Satellit
// ===================================================================
// Jorden sedd från den geostationära satelliten över 0° (MTG/MSG), som en riktig helskivebild. Egen canvas ovanpå
// kartan; samma bildval, tider och loop som vanliga kartan (OBS i obs.js). Bilden hämtas från EUMETView i lat/lon
// (EPSG:4326) för det som syns och räknas om till satellitens vy i webbläsaren. Kustlinjer och landsgränser från
// EUMETView:s bakgrundslager. Dra = flytta, hjul/nyp = zooma, dubbelklick = hela skivan igen.
// Polära bilder (NASA) och blixtar visas inte här. Radar, TAF och modellfält finns bara i vanliga kartan.

const GLOB = { pa: false, cx: 0, cy: 0, skala: 0, cache: new Map(), gen: 0, kalla: null, ritTimer: 0 };
const GLOB_H = 42164.16, GLOB_REQ = 6378.137, GLOB_RPOL = 6356.7523, GLOB_MAX = 0.1535;   // km, skivans kant ca 8,7°

// skanningsvinklar (x öst-väst, y nord-syd, radianer) -> lat/lon, eller null utanför jorden
function globTillLL(x, y) {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), q = (GLOB_REQ * GLOB_REQ) / (GLOB_RPOL * GLOB_RPOL);
  const a = sx * sx + cx * cx * (cy * cy + q * sy * sy), b = -2 * GLOB_H * cx * cy, c = GLOB_H * GLOB_H - GLOB_REQ * GLOB_REQ, d = b * b - 4 * a * c;
  if (d < 0) return null;
  const rs = (-b - Math.sqrt(d)) / (2 * a), px = rs * cx * cy, py = -rs * sx, pz = rs * cx * sy;
  return { lat: Math.atan(q * pz / Math.hypot(GLOB_H - px, py)) * 180 / Math.PI, lon: -Math.atan(py / (GLOB_H - px)) * 180 / Math.PI };
}
// lat/lon -> skanningsvinklar (för att centrera på en plats)
function globFranLL(lat, lon) {
  const r = Math.PI / 180, q = (GLOB_RPOL * GLOB_RPOL) / (GLOB_REQ * GLOB_REQ), cl = Math.atan(q * Math.tan(lat * r));
  const rl = GLOB_RPOL / Math.sqrt(1 - (1 - q) * Math.cos(cl) ** 2), r1 = GLOB_H - rl * Math.cos(cl) * Math.cos(lon * r), r2 = -rl * Math.cos(cl) * Math.sin(lon * r), r3 = rl * Math.sin(cl);
  return { x: Math.atan(-r2 / r1), y: Math.asin(r3 / Math.hypot(r1, r2, r3)) };
}
const globDuk = () => $("globDuk");
function globStorlek() { const d = globDuk(), r = d.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  return { W: Math.max(200, Math.round(r.width * dpr)), H: Math.max(200, Math.round(r.height * dpr)) }; }
function globHela() { const { W, H } = globStorlek(); GLOB.cx = 0; GLOB.cy = 0; GLOB.skala = 2 * GLOB_MAX * 1.03 / Math.min(W, H); }
// vad som syns, i lat/lon (stickprov i ett rutnät)
function globRuta(W, H) {
  let s = 90, n = -90, w = 180, e = -180, fanns = false;
  for (let j = 0; j <= 16; j++) for (let i = 0; i <= 16; i++) {
    const ll = globTillLL(GLOB.cx + (i / 16 - 0.5) * W * GLOB.skala, GLOB.cy - (j / 16 - 0.5) * H * GLOB.skala); if (!ll) continue;
    fanns = true; s = Math.min(s, ll.lat); n = Math.max(n, ll.lat); w = Math.min(w, ll.lon); e = Math.max(e, ll.lon); }
  if (!fanns) return null;
  const m = 2; return { s: Math.max(-81.5, s - m), n: Math.min(81.5, n + m), w: Math.max(-81.5, w - m), e: Math.min(81.5, e + m) };
}
function globUrl(lager, fmt, b, W, H, t) {
  return OBS_EUM + "wms?service=WMS&version=1.3.0&request=GetMap&layers=" + lager + "&styles=&crs=EPSG:4326&bbox=" + [b.s, b.w, b.n, b.e].map(v => v.toFixed(3)).join(",") +
    "&width=" + W + "&height=" + H + "&format=" + encodeURIComponent(fmt) + "&transparent=true" + (t ? "&time=" + obsIso(t) : "");
}
// hämtar källbilden (lat/lon) för en tid och ruta - cachas
function globKalla(L, t, b) {
  const W = Math.min(2048, Math.max(256, Math.round(globStorlek().W * 1.3))), H = Math.min(2048, Math.max(128, Math.round(W * (b.n - b.s) / (b.e - b.w))));
  const nyck = (L.hard || L.lager) + "|" + t + "|" + [b.s, b.w, b.n, b.e].map(v => v.toFixed(2)).join(",") + "|" + W;
  if (GLOB.cache.has(nyck)) return GLOB.cache.get(nyck);
  const p = (async () => {
    let bild;
    if (L.hard) { const [a, c] = await Promise.all([obsLaddaBild(globUrl(L.lager, L.fmt, b, W, H, t)), obsLaddaBild(globUrl("mtg_fd:ir105_hrfi", "image/png", b, W, H, t))]); bild = obsMik24(a, c); }
    else bild = await obsLaddaBild(globUrl(L.lager, L.fmt, b, W, H, t));
    let kust = null; try { kust = await obsLaddaBild(globUrl("backgrounds:ne_10m_coastline,backgrounds:ne_boundary_lines_land", "image/png", b, W, H, null)); } catch (e) {}
    const pix = im => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H); return new Uint32Array(g.getImageData(0, 0, W, H).data.buffer); };
    return { b, W, H, sat: pix(bild), kust: kust ? pix(kust) : null };
  })();
  GLOB.cache.set(nyck, p); p.catch(() => GLOB.cache.delete(nyck));
  if (GLOB.cache.size > 40) GLOB.cache.delete(GLOB.cache.keys().next().value);
  return p;
}
function globStatus(txt) { const s = $("globStatus"); if (s) { s.textContent = txt; s.hidden = !txt; } }
async function globRita() {
  if (!GLOB.pa) return;
  const d = globDuk(), { W, H } = globStorlek(); if (d.width !== W || d.height !== H) { d.width = W; d.height = H; }
  if (!GLOB.skala) globHela();
  const L = OBS_SAT[OBS.sat], r = OBS.ramar[OBS.i], g = d.getContext("2d");
  if (!L || L.gibs) { g.fillStyle = "#000"; g.fillRect(0, 0, W, H); globStatus("Polära bilder (NASA) visas inte i globvyn – välj en MTG- eller MSG-bild."); return; }
  if (!r) { globStatus("Väntar på bildlistan …"); return; }
  const b = globRuta(W, H); if (!b) { g.fillStyle = "#000"; g.fillRect(0, 0, W, H); globStatus(""); return; }
  const gen = ++GLOB.gen; globStatus("Hämtar " + L.namn + " " + obsTidTxt(r.t) + " …");
  let k; try { k = await globKalla(L, r.t, b); } catch (e) { if (gen === GLOB.gen) globStatus("Kunde inte hämta bilden (" + e.message + ")"); return; }
  if (gen !== GLOB.gen) return;
  const ut = g.createImageData(W, H), dst = new Uint32Array(ut.data.buffer), SVART = 0xff000000, RYMD = 0xff140c0a;
  // grovt nät (var 4:e pixel) med lat/lon, linjärt emellan
  const S = 4, gw = Math.ceil(W / S) + 1, gh = Math.ceil(H / S) + 1, LA = new Float32Array(gw * gh), LO = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const ll = globTillLL(GLOB.cx + (i * S / W - 0.5) * W * GLOB.skala, GLOB.cy - (j * S / H - 0.5) * H * GLOB.skala);
    LA[j * gw + i] = ll ? ll.lat : NaN; LO[j * gw + i] = ll ? ll.lon : NaN; }
  const kx = k.W / (k.b.e - k.b.w), ky = k.H / (k.b.n - k.b.s);
  for (let y = 0; y < H; y++) { const j = Math.floor(y / S), fy = (y - j * S) / S;
    for (let x = 0; x < W; x++) { const i = Math.floor(x / S), fx = (x - i * S) / S, a = j * gw + i;
      const a1 = LA[a], a2 = LA[a + 1], a3 = LA[a + gw], a4 = LA[a + gw + 1];
      let lat, lon;
      if (a1 === a1 && a2 === a2 && a3 === a3 && a4 === a4) { lat = (a1 * (1 - fx) + a2 * fx) * (1 - fy) + (a3 * (1 - fx) + a4 * fx) * fy; lon = (LO[a] * (1 - fx) + LO[a + 1] * fx) * (1 - fy) + (LO[a + gw] * (1 - fx) + LO[a + gw + 1] * fx) * fy; }
      else { const ll = globTillLL(GLOB.cx + (x / W - 0.5) * W * GLOB.skala, GLOB.cy - (y / H - 0.5) * H * GLOB.skala); if (!ll) { dst[y * W + x] = RYMD; continue; } lat = ll.lat; lon = ll.lon; }
      const px = (lon - k.b.w) * kx, py = (k.b.n - lat) * ky;
      if (px < 0 || py < 0 || px >= k.W || py >= k.H) { dst[y * W + x] = SVART; continue; }
      const q = (py | 0) * k.W + (px | 0); let v = k.sat[q]; if ((v >>> 24) < 128) v = SVART;
      if (k.kust) { const c = k.kust[q], al = (c >>> 24) / 255 * 0.6; if (al > 0.05) {   // kust/gräns: ljusgrå, halvgenomskinlig
        const r = v & 255, gg = (v >>> 8) & 255, bb = (v >>> 16) & 255, L = 225;
        v = 0xff000000 | (Math.round(bb + (L - bb) * al) << 16) | (Math.round(gg + (L - gg) * al) << 8) | Math.round(r + (L - r) * al); } }
      dst[y * W + x] = v; } }
  g.putImageData(ut, 0, 0);
  globStatus("");
  $("globTid").textContent = L.namn + " · " + obsTidTxt(r.t) + " (" + obsAlder(r.t) + ")";
}
function globSlaPa(pa) {
  GLOB.pa = pa; $("globPa").setAttribute("aria-pressed", String(pa)); $("globRam").hidden = !pa; document.body.classList.toggle("globpa", pa);
  if (pa) { GLOB.skala = 0; setTimeout(globRita, 0); } else GLOB.gen++;
}
(function globInit() {
  if (!$("globPa")) return;
  $("globPa").addEventListener("click", () => globSlaPa(!GLOB.pa));
  $("globTillbaka").addEventListener("click", () => globSlaPa(false));
  $("globNorden").addEventListener("click", () => { const c = globFranLL(62, 15), { W, H } = globStorlek(); GLOB.cx = c.x; GLOB.cy = c.y; GLOB.skala = 0.032 / Math.min(W, H); globRita(); });
  $("globHelaKn").addEventListener("click", () => { globHela(); globRita(); });
  // obs.js ritar om vid ny bild/tid - följ med
  const orig = obsVisa; obsVisa = function () { orig.apply(this, arguments); if (GLOB.pa) { clearTimeout(GLOB.ritTimer); GLOB.ritTimer = setTimeout(globRita, 30); } };
  const d = globDuk(); let drag = null, nyp = null;
  const omrita = () => { clearTimeout(GLOB.ritTimer); GLOB.ritTimer = setTimeout(globRita, 120); };
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  d.addEventListener("pointerdown", e => { d.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, cx: GLOB.cx, cy: GLOB.cy }; });
  d.addEventListener("pointermove", e => { if (!drag || nyp) return; GLOB.cx = drag.cx - (e.clientX - drag.x) * dpr() * GLOB.skala; GLOB.cy = drag.cy + (e.clientY - drag.y) * dpr() * GLOB.skala; omrita(); });
  d.addEventListener("pointerup", () => { drag = null; });
  const zooma = (f, ex, ey) => { const r = d.getBoundingClientRect(), { W, H } = globStorlek(), mx = ((ex - r.left) * dpr() / W - 0.5) * W, my = ((ey - r.top) * dpr() / H - 0.5) * H;
    const ny = Math.min(2 * GLOB_MAX * 1.3 / Math.min(W, H), Math.max(0.0006 / Math.min(W, H), GLOB.skala * f));
    GLOB.cx += mx * (GLOB.skala - ny); GLOB.cy -= my * (GLOB.skala - ny); GLOB.skala = ny; omrita(); };
  d.addEventListener("wheel", e => { e.preventDefault(); zooma(e.deltaY > 0 ? 1.25 : 0.8, e.clientX, e.clientY); }, { passive: false });
  d.addEventListener("dblclick", () => { globHela(); globRita(); });
  d.addEventListener("touchstart", e => { if (e.touches.length === 2) { drag = null; nyp = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); } }, { passive: true });
  d.addEventListener("touchmove", e => { if (e.touches.length === 2 && nyp) { e.preventDefault(); const n = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    zooma(nyp / n, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); nyp = n; } }, { passive: false });
  d.addEventListener("touchend", e => { if (e.touches.length < 2) nyp = null; });
  window.addEventListener("resize", () => { if (GLOB.pa) omrita(); });
  // lämnar man Satellit-fliken stängs globen
  new MutationObserver(() => { if (GLOB.pa && !document.body.classList.contains("sat")) globSlaPa(false); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();
