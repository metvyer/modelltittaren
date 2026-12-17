// ===================================================================
//  PROFIL: FÖRHÄMTAT MBR0-FÄLT PÅ KARTAN (6/12, Jakob)
//  En rullista ovanför kartan, bara i fliken Profil: av / byvind / sikt / molnbas / nederbörd / nederbördstyp.
//  Fältet är medlem 0 ur den förhämtade Sverigeöversikten (samma filer som Favoriter, 5 km, laddas direkt).
//  Tiden följer profilen: den timme som är vald i diagrammet (skew-T), annars närmaste hela timme från nu.
//  Inga andra val - färgskala och legend som i Favoriter MBR0 (med Byt skala för molnbas och byvind).
// ===================================================================
const PF = { v: (() => { try { return localStorage.getItem("mt:profFalt") || ""; } catch (e) { return ""; } })(), nyckel: "", upptagen: false };
const PF_PARAM = [["", "av"], ["by", "Byvind"], ["sikt", "Sikt"], ["bas", "Molnbas"], ["nb", "Nederbörd"], ["ptKod", "Nederbördstyp"]];

// 17/12 (Jakob "Kör båda"): även i Observationer - fältet visar obsens timme, och "Obs − modell" skriver modellens värde vid stationerna
const pfFlik = () => typeof lage !== "undefined" && (lage === "th" || lage === "taf" || lage === "obsv");
// den tid kartan ska visa: vald timme i profilen, annars närmaste hela timme
function pfMalTid() {
  if (lage === "obsv" && typeof OBV !== "undefined" && OBV.data && OBV.data.t) return Math.round(new Date(OBV.data.t).getTime() / 3600e3) * 3600e3;
  if (lage === "th" && typeof M !== "undefined" && M && M.tid && typeof skewT !== "undefined" && $("skewRuta") && !$("skewRuta").hidden && isFinite(M.tid[skewT])) return M.tid[skewT] * 1000;
  return Math.round(Date.now() / 3600e3) * 3600e3;
}

function pfForklaring(f, v) {
  f.textContent = "";
  if (!v) return;
  if (v === "bas") { basForklaring(f, () => { PF.nyckel = ""; pfUppdatera(); }, false); return; }
  const pa = PPARAM[v], K = VKLASS[v], lv = pa.villkor === "<", km = v === "sikt", ft = w => km ? (w / 1000).toLocaleString("sv-SE") : w.toLocaleString("sv-SE"), enh = km ? "km" : pa.enhet;
  if (pa.kat) { K.forEach((g, i) => { const sp = document.createElement("span"), r = document.createElement("i"); r.className = "pruta"; r.style.background = vfarg(v)[i]; sp.append(r, pa.kat[i]); f.append(sp); }); return; }
  K.forEach((g, i) => { const n = K[i + 1], sp = document.createElement("span"), r = document.createElement("i"); r.className = "pruta"; r.style.background = vfarg(v)[i];
    sp.append(r, lv ? (n !== undefined ? ft(n) + "–" + ft(g) : "< " + ft(g)) + " " + enh : (n !== undefined ? ft(g) + "–" + ft(n) : "≥ " + ft(g)) + " " + enh); f.append(sp); });
  if (v === "by") byForklaringVal(f, () => { PF.nyckel = ""; pfUppdatera(); });
  if (v === "sikt") siktForklaringVal(f, () => { PF.nyckel = ""; pfUppdatera(); });
}

async function pfUppdatera() {
  const g = $("kProfF"), tx = $("kartTidProf"), f = $("pfForkl"); if (!g) return;
  const pa_ = typeof lage !== "undefined" && pfFlik() && PF.v;   /* 7/12: även TAF-fliken */
  if (!pa_) { PF.rut = null; pfAvvRita(); g.textContent = ""; tx.hidden = true; f.textContent = ""; PF.nyckel = ""; if (typeof kartLegend === "function") kartLegend(); return; }
  const v = PF.v, pa = PPARAM[v], idx = await svIndex();
  if (!idx) { g.textContent = ""; tx.hidden = false; tx.textContent = "Den förhämtade översikten svarar inte just nu."; return; }
  const KV = pa.kalla || v, t0 = dtgDatum(idx.dtg).getTime(), mal = pfMalTid();
  const tider = [...idx.tider, ...((idx.lang && idx.lang.tider) || [])].filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a - b);
  if (!idx.v.includes(KV) || !tider.length) { g.textContent = ""; tx.hidden = false; tx.textContent = pa.namn.split(",")[0] + " finns inte i den förhämtade översikten."; return; }
  const onsk = Math.round((mal - t0) / 3600e3); let t = tider[0]; for (const x of tider) if (Math.abs(x - onsk) < Math.abs(t - onsk)) t = x;
  const nyck = idx.dtg + ":" + v + ":" + t + ":" + (lage === "obsv" ? onsk + ":" : "") + (v === "bas" ? basSkalaNamn() : v === "by" ? bySkalaNamn() : v === "sikt" ? siktSkalaNamn() : "");
  if (nyck === PF.nyckel) return; if (PF.upptagen) { PF.igen = true; return; } PF.upptagen = true;
  try {
    const lang = idx.lang && idx.lang.tider.includes(t), S = lang ? idx.lang.s : svS(idx, KV);
    const NY = Math.floor((idx.y1 - idx.y0) / S) + 1, NX = Math.floor((idx.x1 - idx.x0) / S) + 1, n = NY * NX, b16 = pa.bitar === 16, ms = SAKN[pa.bitar];
    const las = async tt => { const d0 = await svFil(idx.dtg, KV, tt, idx.bas); if (!d0) return null; const d = b16 ? svOmkoda(idx, KV, new Uint16Array(d0.buffer, 0, Math.floor(d0.byteLength / 2))) : d0; return d.length >= ENS_MEDL * n ? d : null; };   // 10/12: 0,01 mm
    if (lage === "obsv" && t !== onsk) { g.textContent = ""; PF.rut = null; pfAvvRita(); tx.hidden = false;
      tx.textContent = "Inget modellfält för obsens timme – den förhämtade körningen " + idx.dtg.slice(9, 12) + " täcker " + (onsk < t ? "inte så långt bakåt" : "inte den tiden") + "."; f.textContent = ""; PF.nyckel = nyck; return; }
    const d = await las(t); if (!d) { tx.hidden = false; tx.textContent = "Kunde inte läsa det förhämtade fältet (+" + t + " h)."; return; }
    // nederbörd: mängden sedan förra tillgängliga timmen (1 h, efter +36 h 3 h)
    let dFore = null, tFore = null; if (v === "nb") { const i = tider.indexOf(t); if (i > 0) { tFore = tider[i - 1]; dFore = await las(tFore); } }
    // medlem 0 saknar ibland sikt/molnbas i ensemblefilen -> förra körningens medlem 0 (= medlem 15)
    let m = 0; if (v === "sikt" || v === "bas") { let har0 = false, har15 = false; for (let p = 0; p < n; p++) { if (d[p] !== ms) har0 = true; if (d[ENS_NYA * n + p] !== ms) har15 = true; if (har0) break; } if (!har0 && har15) m = ENS_NYA; }
    const cv = document.createElement("canvas"); cv.width = NX; cv.height = NY; const cx = cv.getContext("2d"), img = cx.createImageData(NX, NY), px = img.data;
    const fr = vfarg(v).map(c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]), T = pa.tabell;
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const p = y * NX + x, k = d[m * n + p]; if (k === ms) continue;
      let w = T ? T[k] : k * pa.steg;
      if (v === "nb") { if (!dFore) continue; const k0 = dFore[p]; if (k0 === ms) continue; w = Math.max(0, k - k0) * pa.steg; }
      const kl = vardeKlass(v, w); if (kl < 0) continue; const c = fr[kl], i = ((NY - 1 - y) * NX + x) * 4;
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
    }
    /* 16/12 (Jakob, felrapport 25/26: regn över molnbas/sikt i Favoriter): hämtningen ovan kan ta flera sekunder - har man
       hunnit lämna Profil/TAF under tiden ska fältet inte ritas in i en annan flik */
    if (!(typeof lage !== "undefined" && pfFlik() && PF.v === v)) { g.textContent = ""; tx.hidden = true; f.textContent = ""; PF.nyckel = ""; return; }
    cx.putImageData(img, 0, 0); g.textContent = "";
    PF.rut = { v, d, dFore, m, n, NX, NY, S, x0: idx.x0, y0: idx.y0, ms, T, steg: pa.steg, t: tid_(t0, t) }; pfAvvRita();
    g.appendChild(el("image", { href: skarpaRutor(cv), x: idx.x0 - S / 2, y: KY - 1 - idx.y1 - S / 2, width: NX * S, height: NY * S, preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges", opacity: 0.85 }));
    const tid = new Date(t0 + t * 3600e3), hh = String(tid.getUTCHours()).padStart(2, "0") + "Z", dag = ["Sön", "Mån", "Tis", "Ons", "Tor", "Fre", "Lör"][tid.getUTCDay()];
    tx.hidden = false;
    // 6/12 (Jakob): körningen först och diskret, allt utom giltighetstiden i mindre text - tiden ska synas mest
    const sm = t_ => { const e = document.createElement("span"); e.className = "pfSm"; e.textContent = t_; return e; }, tb = document.createElement("b"); tb.textContent = dag + " " + hh;
    tx.textContent = ""; tx.append(sm("körning " + idx.dtg.slice(9, 12) + " · MBR0 " + pa.namn.split(",")[0].split(":")[0].toLowerCase() + (v === "nb" && tFore !== null ? " senaste " + (t - tFore) + " h" : "") + " "), tb);
    if (m || Math.abs(t - onsk) >= 1) tx.append(sm(" · " + (m ? "förra körningens medlem 0 (det-körningen inte klar)" : "närmaste förhämtade timme")));
    pfForklaring(f, v); PF.nyckel = nyck; if (typeof kartLegend === "function") kartLegend();
  } finally { PF.upptagen = false; if (PF.igen) { PF.igen = false; setTimeout(pfUppdatera, 0); } }
}

const tid_ = (t0, t) => t0 + t * 3600e3;
// ---------- Obs − modell (bara Observationer): modellens värde i stationens ruta, färgat mot obsen ----------
const PF_OBS = { by: "fx", sikt: "vis", bas: "bas", nb: "rr" };   // fält -> obsens nyckel (obvStationer); nederbördstyp jämförs inte
PF.avv = (() => { try { return localStorage.getItem("mt:pfAvv") !== "nej"; } catch (e) { return true; } })();
function pfModellVarde(lat, lon) {   // modellens värde (visningsenhet) i punkten, NaN = saknas
  const R = PF.rut; if (!R) return NaN; const f = rutaF(lat, lon), x = Math.round((f.fx - R.x0) / R.S), y = Math.round((f.fy - R.y0) / R.S);
  if (x < 0 || y < 0 || x >= R.NX || y >= R.NY) return NaN; const p = y * R.NX + x, k = R.d[R.m * R.n + p]; if (k === R.ms) return NaN;
  if (R.v === "nb") { if (!R.dFore || R.dFore[p] === R.ms) return NaN; return Math.max(0, k - R.dFore[p]) * R.steg; }
  return R.T ? R.T[k] : k * R.steg;
}
function pfObsVarde(s, v) { const w = s[PF_OBS[v]]; if (v === "bas" && w === Infinity) return 25000; return typeof w === "number" && isFinite(w) ? w : NaN; }
function pfFormat(v, w) { if (!isFinite(w)) return "–";
  if (v === "sikt") return w >= 10000 ? "≥10 km" : (w < 1000 ? Math.round(w / 10) * 10 + " m" : (w / 1000).toFixed(w < 5000 ? 1 : 0).replace(".", ",") + " km");
  if (v === "bas") return w >= 20000 ? "inga moln" : Math.round(w / 100) * 100 + " ft"; if (v === "nb") return w.toFixed(1).replace(".", ",") + " mm"; return Math.round(w) + " kt"; }
// jämförelse i fältets klasser: + = obsen sämre än modellen (sämre sikt/lägre bas/mer by/mer nb), − = bättre, 0 = samma klass
function pfJmf(v, o, m) { if (!isFinite(o) || !isFinite(m)) return null; const a = vardeKlass(v, o), b = vardeKlass(v, m); return a > b ? 1 : a < b ? -1 : 0; }
function pfAvvText(s) {   // rad i stationens pekarruta
  if (!PF.rut || lage !== "obsv" || !PF_OBS[PF.rut.v]) return ""; const v = PF.rut.v, m = pfModellVarde(s.lat, s.lon), o = pfObsVarde(s, v); if (!isFinite(m)) return "";
  const j = pfJmf(v, o, m); return "Modellen (MBR0): " + pfFormat(v, m) + (j === null ? "" : j > 0 ? " – obsen sämre än modellen" : j < 0 ? " – obsen bättre än modellen" : " – samma klass");
}
function pfAvvRita() {
  let g = $("kPfAvv"); const k = $("kObv"); if (!k) return;
  if (!g) { g = el("g", { id: "kPfAvv", style: "pointer-events:none" }); k.after(g); }
  g.textContent = ""; const kn = $("pfAvv"); if (kn) kn.hidden = !(lage === "obsv" && PF.v && PF_OBS[PF.v]);
  const R = PF.rut; if (!R || lage !== "obsv" || !PF.avv || !PF_OBS[R.v] || typeof OBV === "undefined" || !OBV.ritade) return;
  const px = vb.w / Math.max(1, $("karta").clientWidth), plot = OBV.visa === "plot", fs = 9.5 * px;
  for (const { s, x, y } of OBV.ritade) {
    const m = pfModellVarde(s.lat, s.lon); if (!isFinite(m)) continue; const j = pfJmf(R.v, pfObsVarde(s, R.v), m);
    const t = el("text", { x: x + (plot ? 9 : 7) * px, y: y + (plot ? 30 : 15) * px, "font-size": fs, "font-weight": 700, fill: j > 0 ? "#dc2626" : j < 0 ? "#2563eb" : "#64748b",
      stroke: "#fff", "stroke-width": 2.6 * px, "paint-order": "stroke" });
    t.textContent = "M " + pfFormat(R.v, m).replace(" km", "").replace(" ft", "").replace(" kt", "").replace(" mm", "").replace("inga moln", "–"); g.appendChild(t);
  }
}
function pfLage() {
  const s = $("pfVal"); if (!s) return;
  s.hidden = !pfFlik(); pfAvvRita();
  PF.nyckel = ""; pfUppdatera();
}

(function pfInit() {
  const s = $("pfVal"); if (!s) return;
  for (const [k, t] of PF_PARAM) s.add(new Option(k ? "Fält: " + t : "Fält: av", k));
  s.value = PF.v; if (s.value !== PF.v) { PF.v = ""; s.value = ""; }
  s.addEventListener("change", () => { PF.v = s.value; try { localStorage.setItem("mt:profFalt", PF.v); } catch (e) {} PF.nyckel = ""; pfUppdatera(); });
  // tiden följer profilens valda timme - titta efter ändring en gång i sekunden (billigt: bara en jämförelse)
  let sist = 0; setInterval(() => { if (typeof lage === "undefined" || !pfFlik() || !PF.v) return; const t = Math.round(pfMalTid() / 3600e3); if (t !== sist) { sist = t; pfUppdatera(); } }, 1000);
  // knappen Obs − modell (bara i Observationer, för by/sikt/molnbas/nederbörd)
  const kn = document.createElement("button"); kn.type = "button"; kn.id = "pfAvv"; kn.className = "sek liten"; kn.hidden = true;
  kn.title = "Skriv modellens värde (MBR0, samma timme) vid varje station: rött = obsen sämre än modellen (lägre sikt/molnbas, mer by eller nederbörd), blått = bättre, grått = samma klass. Pekarrutan visar båda.";
  const knT = () => { kn.textContent = "Obs − modell: " + (PF.avv ? "på" : "av"); kn.setAttribute("aria-pressed", String(PF.avv)); };
  kn.addEventListener("click", () => { PF.avv = !PF.avv; try { localStorage.setItem("mt:pfAvv", PF.avv ? "ja" : "nej"); } catch (e) {} knT(); pfAvvRita(); }); knT(); s.after(kn);
  setTimeout(pfLage, 0);
})();
