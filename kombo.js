// Modelltittaren - KOMBINERAD SANNOLIKHET (NYTT 21/11)
// Två (eller tre) fält räknas ihop PER MEDLEM och TIMME: en medlem räknas om villkoren är uppfyllda samtidigt
// någon gång i perioden. Det blir en riktig sannolikhet för kombinationen (inte två kartor ovanpå varandra).
//  * Ishalka:        FLYTANDE nederbörd (nederbörd − snöfall) ≥ A mm/h och yttemperatur < B °C (23/11: förut all nederbörd,
//                    då gav snöfall vid -10 grader "ishalka"). Fångar både underkylt regn och regn på frusen mark.
//  * Rimfrost/frost: yttemperatur < B °C och yttemperatur under daggpunkten 2 m (daggpunkt ur temperatur + fukt 2 m)
//  * Snödrev:         snöfall ≥ A mm/h och byvind ≥ B kt
// Fukt 2 m, snöfall och nederbörd finns för alla 30 medlemmar (mätprov S 21/11).
// Hämtning: "Hämta fält" hämtar varje ingående fält i tur och ordning med sidans vanliga hämtning (cache, GitHub,
// mellanservern) - P.vOverride / P.listaOverride styr vilket fält och vilka timmar. Nederbörd/snöfall per timme =
// skillnaden mellan två ackumulerade värden, så timmen före perioden hämtas också.

const KOMBO = {
  ishalka: { namn: "Ishalka", delar: ["nb", "sno", "t0"], A: { namn: "Flytande nb ≥", enhet: "mm/h", std: 0.1 }, B: { namn: "Yttemp <", enhet: "°C", std: 0 },
    text: (A, B) => "flytande nederbörd (nederbörd − snöfall) ≥ " + tal(A) + " mm/h och yttemperatur < " + tal(B) + " °C samtidigt",
    villkor: (h, A, B) => Math.max(0, h.nb - h.sno) >= A && h.t0 < B },
  // 22/11: A = marginal - ytan ska vara minst A grader under daggpunkten (0 = bara under)
  rimfrost: { namn: "Rimfrost/frost", delar: ["t0", "t2", "rh"], A: { namn: "Marginal under daggpunkt ≥", enhet: "°C", std: 0 }, B: { namn: "Yttemp <", enhet: "°C", std: 0 },
    text: (A, B) => "yttemperatur < " + tal(B) + " °C och minst " + tal(A) + " °C under daggpunkten (2 m)",
    villkor: (h, A, B) => h.t0 < B && h.t0 <= daggpunkt(h.t2, h.rh) - Math.max(0, A) && (A > 0 || h.t0 < daggpunkt(h.t2, h.rh)) },
  snofok: { namn: "Snödrev", delar: ["sno", "by"], A: { namn: "Snöfall ≥", enhet: "mm/h", std: 0.3 }, B: { namn: "Byvind ≥", enhet: "kt", std: 25 },
    text: (A, B) => "snöfall ≥ " + tal(A) + " mm/h och byvind ≥ " + tal(B) + " kt samtidigt",
    villkor: (h, A, B) => h.sno >= A && h.by >= B },
  // 8/12 (Jakob "Kör"): SMHI:s varningströsklar - tröskel och tidsfönster efter rutans län (smhitrosk.js). B = nivå 1-3.
  smhiSno: { namn: "SMHI: snöfall", smhi: "sno", delar: ["sno"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("sno", B) },
  smhiSnv: { namn: "SMHI: snöfall + vind", smhi: "snv", delar: ["sno", "u10", "v10"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("snv", B) },
  smhiBy: { namn: "SMHI: byvind", smhi: "by", delar: ["by"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("by", B) },
  // 10/12 (Jakob "Kör"): regn och skyfallsliknande regn - samma trösklar i hela landet
  smhiRegn: { namn: "SMHI: regn", smhi: "regn", delar: ["nb"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("regn", B) },
  smhiSkyf: { namn: "SMHI: skyfallsliknande regn", smhi: "skyf", delar: ["nb"], B: { namn: "Nivå", enhet: "", std: 1 }, text: (A, B) => smhiText("skyf", B) }
};
const tal = v => String(v).replace(".", ",");
// Daggpunkt (°C) ur temperatur (°C) och relativ fukt (%) - Magnus-formeln (a = 17,62, b = 243,12 °C)
function daggpunkt(t, rh) { if (!isFinite(t) || !(rh > 0)) return NaN; const g = Math.log(Math.min(100, rh) / 100) + 17.62 * t / (243.12 + t); return 243.12 * g / (17.62 - g); }

const komboAktiv = () => { const s = $("pKombo"); return s && KOMBO[s.value] ? KOMBO[s.value] : null; };
const komboA = () => parseFloat(($("pKomboA").value || "").replace(",", "."));
const komboB = () => parseFloat(($("pKomboB").value || "").replace(",", "."));

// Timmarna perioden behöver för fältet p (summa-fält: även steget före varje timme)
// 25/11: perioden lases EN gang nar hamtningen startar (P.komboPer) - forut lastes den om for varje del, och flyttades
// tidslinjen under tiden (Favoriter satter "nu") hamtades delarna for olika timmar -> "... saknas for ..." som stod kvar
const komboPeriod = () => { let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a]; return [a, b, +$("pDt").value || 1]; };
const komboNyckel = K => [P.dtg, K.namn, ...komboPeriod(), $("pUppl").value, P.detalj ? "d" : ""].join(":");
function komboTimmar(p) {
  { const K = komboAktiv(); if (K && K.smhi) return smhiTimmar(K, p); }
  const [a, b, dt] = P.komboPer || komboPeriod(), L = []; for (let t = a; t <= b; t++) if (t % dt === 0 || t === a) L.push(t);
  if (PPARAM[p].agg !== "summa") return L;
  return [...new Set(L.flatMap(t => t - dt >= 0 ? [t - dt, t] : [t]))].sort((x, y) => x - y);
}

// Hämta alla ingående fält i tur och ordning
async function komboHamta(auto) {
  const K = komboAktiv(); if (!K || P.upptagen) return;
  // 22/11 kvall: "Snödrev – del 1 av 2 (snöfall)" star forst i varje status medan delarna hamtas (status() i index.html),
  // och stapeln under visar anropen for den del som hamtas
  // 23/11: misslyckas en del STOPPAR kombinationen och felet star kvar i rott med delens namn (forut nollstallde
  // nasta del felflaggan och felet skrevs over av "behover ... hamtas ..." som stod kvar for alltid). Blir
  // kombinationen tom fast alla delar ar hamtade sags vad som saknas (falt, timme, rutnat).
  const t0 = Date.now(); let fel = null;
  P.komboPer = komboPeriod(); P.komboSenast = komboNyckel(K); clearTimeout(P.komboTimer);
  try {
    for (let di = 0; di < K.delar.length; di++) { const p = K.delar[di];
      if (stoppad && P.komboStopp) break;
      P.vOverride = p; P.listaOverride = komboTimmar(p); P.komboStopp = true;
      P.komboDel = K.namn + " – del " + (di + 1) + " av " + K.delar.length + " (" + PPARAM[p].namn.split(",")[0].toLowerCase() + ")";
      status("Hämtar …");
      await probHamta(auto === true);
      if (P.fragar) { fel = P.komboDel + " avbröts: " + $("pStatus").textContent.replace(/^.*?\): /, ""); break; }
    }
  } finally { const delNamn = P.komboDel; P.vOverride = null; P.listaOverride = null; P.komboStopp = false; P.komboDel = null; P.komboPer = null;
    P.komboSakn = null; await probVisa();
    if (fel) { status(fel, "fel"); P.fragar = true; }
    else if (stoppad) { /* Stoppad-texten fran probHamta far sta kvar */ }
    else if (P.komboTom === false && !/fel/.test($("pStatus").className)) status("Klart: " + K.namn + " – alla delar hämtade (" + Math.round((Date.now() - t0) / 1000) + " s).");
    else if (P.komboTom) { const s = P.komboSakn;
      status(K.namn + " kunde inte räknas" + (s ? ": " + PPARAM[s.p].namn.split(",")[0].toLowerCase() + " saknas för " + tidText(s.t) + " i det valda området (rutnät " +
        (s.s * 2.5).toLocaleString("sv-SE") + " km)" : "") + ". Tryck " + (fav ? K.namn : "Hämta fält") + " igen – kvarstår det, byt till 3-timmarssteg eller kortare period.", "fel");
      P.fragar = true; } }
}

// Sannolikheten för ett sparat område e (det första fältets rutnät). null om något saknas.
async function komboOmrade(e, K, A, B) {
  // 22/11: rakna pa det valda omradet (inte hela det sparade, som ar avrundat storre) - de andra falten kan vara sparade
  // for just det omradet (t.ex. byvind ur den forhamtade Sverigeoversikten) och tacker da inte de extra kanterna
  const bv = berakna(), inom = bv && bv.s === e.s && innehaller(e, { ...bv, v: e.v, dtg: e.dtg });
  const g = inom ? { y0: bv.y0, y1: bv.y1, x0: bv.x0, x1: bv.x1 } : {};
  const o = { ...e, ...g, ny: ((g.y1 ?? e.y1) - (g.y0 ?? e.y0)) / e.s + 1, nx: ((g.x1 ?? e.x1) - (g.x0 ?? e.x0)) / e.s + 1 }, n = o.ny * o.nx, N = ENS_MEDL * n;
  if (K.smhi) return smhiOmrade(o, K, B);
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  const dt = +$("pDt").value || 1, L = []; for (let t = a; t <= b; t++) if (t % dt === 0 || t === a) L.push(t);
  const traff = new Uint16Array(N), harData = new Uint8Array(ENS_MEDL);
  for (const t of L) {
    const h = {}, sakn = {};
    for (const p of K.delar) {
      const pa = PPARAM[p], ms = SAKN[pa.bitar], T = pa.tabell;
      const d = await timData({ ...o, v: p }, t); if (!d) { P.komboSakn = { p, t, s: o.s }; return null; }
      const v = new Float32Array(N);
      if (pa.agg === "summa") {   // mangd per timme = (ack(t) - ack(t - dt)) / dt
        let f = t - dt >= 0 ? await timData({ ...o, v: p }, t - dt) : null; if (t - dt >= 0 && !f) { P.komboSakn = { p, t: t - dt, s: o.s }; return null; }
        f = svLikna(o, t, t - dt, f, P.dtg);   // 10/12: samma punkter över gränsen 5/10 km
        for (let i = 0; i < N; i++) v[i] = d[i] === ms || (f && f[i] === ms) ? NaN : Math.max(0, d[i] - (f ? f[i] : 0)) * pa.steg / (f ? dt : 1);
      } else for (let i = 0; i < N; i++) v[i] = d[i] === ms ? NaN : T ? T[d[i]] : d[i] * pa.steg;
      h[p] = v;
    }
    const rad = {};
    for (let i = 0; i < N; i++) {
      let ok = true; for (const p of K.delar) { const w = h[p][i]; if (!isFinite(w)) { ok = false; break; } rad[p] = w; }
      if (!ok) continue;
      harData[Math.floor(i / n)] = 1;
      if (K.villkor(rad, A, B)) traff[i]++;
    }
  }
  const ute = new Set(); for (let m = 0; m < ENS_MEDL; m++) if (!iUrval(m) || !harData[m]) ute.add(m);
  const nAnv = Math.max(1, ENS_MEDL - ute.size), prob = new Float32Array(n), agg = new Float32Array(N);
  for (let i = 0; i < N; i++) agg[i] = ute.has(Math.floor(i / n)) ? NaN : traff[i];
  for (let p = 0; p < n; p++) { let c = 0; for (let m = 0; m < ENS_MEDL; m++) if (!ute.has(m) && traff[m * n + p] > 0) c++; prob[p] = c / nAnv; }
  return { o, agg, prob, utan: [...ute].filter(m => iUrval(m)), nAnv, timmar: L.length };
}

// 25/11 (Jakob: "byter man tid eller tidssteg hander ingenting, felet star kvar"): nar perioden, tidssteget eller
// upplosningen andras och kombinationen saknar data hamtas den automatiskt i Favoriter (en gang per period, sa
// det inte blir en slinga om datat verkligen saknas hos met.no). I Sannolikhet: tydlig uppmaning i stallet for gammalt fel.
function komboNyPeriod(K) {
  if (P.upptagen || P.autoVantar || P.komboVantar || P.komboPer) return;
  const k = komboNyckel(K); if (P.komboSenast === k) return;
  P.komboSenast = k; P.fragar = false; clearTimeout(P.komboTimer);
  if (!fav) { status("Perioden eller tidssteget har ändrats – tryck Hämta fält för att räkna " + K.namn + "."); return; }
  if (P.detalj && typeof favDetaljPeriod === "function") { favDetaljPeriod(); return; }   // 1/12: Detalj - oversikt + detaljruta
  status(K.namn + ": ny period – hämtar strax …");
  P.komboTimer = setTimeout(() => { if (komboAktiv() !== K || P.upptagen || komboNyckel(K) !== k) return; P.komboSenast = ""; komboHamta(false); }, 1200);
}
// Ritar kombinationen (anropas från probVisa när en kombination är vald)
async function komboVisa(g, rensa) {
  const K = komboAktiv(), A = komboA(), B = komboB();
  if ((K.A && !isFinite(A)) || !isFinite(B)) { rensa(); return; }
  const kand = P.index.filter(e => e.dtg === P.dtg && e.v === K.delar[0]).sort((x, y) => y.s - x.s);
  const vis = []; let pmax = 0, komboRitade = 0;   // 22/11: komboRitade = antal fargade rutor (skylt om 0)
  for (const e of kand) { const r = await komboOmrade(e, K, A, B); if (r) vis.push(r); }
  P.komboTom = !vis.length;   // 22/11: Favoriternas vinterknapp hamtar nar detta ar sant (P.varden kunde ligga kvar fran forra faltet)
  if (!vis.length) komboNyPeriod(K);   // 25/11: ny period/tidssteg som inte ar hamtad
  if (!vis.length && (P.upptagen || P.autoVantar)) return;
  rensa();
  const rgb = PKLASS.map(([gr, c]) => [gr, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  for (const r of vis) {
    const { o, prob } = r;
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny;
    const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    const fin = isoFinare(vis, r);   // 1/12: grova rutor ritas inte under ett finare omrade (Detalj)
    const m0 = fav && P.smhiM0 && r.smhi ? r.m0niv : null;   // 10/12: Favoriter MBR0 - medlem 0:s högsta SMHI-nivå
    if (fav && P.smhiM0 && r.smhi && !m0) continue;
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
      if (m0) { const l = m0[y * o.nx + x]; if (!l || (fin.length && tacktAvFinare(o, x, y, fin))) continue; komboRitade++; const c = VT_NIVAFARG[l - 1], i = ((o.ny - 1 - y) * o.nx + x) * 4;
        px[i] = parseInt(c.slice(1, 3), 16); px[i + 1] = parseInt(c.slice(3, 5), 16); px[i + 2] = parseInt(c.slice(5, 7), 16); px[i + 3] = 255; continue; }
      const p = prob[y * o.nx + x]; if (p > pmax) pmax = p; if (fin.length && tacktAvFinare(o, x, y, fin)) continue;
      const pr = p * 100; if (pr < rgb[0][0]) continue; komboRitade++;
      let f = rgb[0]; for (const k of rgb) if (pr >= k[0]) f = k;
      const i = ((o.ny - 1 - y) * o.nx + x) * 4; px[i] = f[1]; px[i + 1] = f[2]; px[i + 2] = f[3]; px[i + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    g.appendChild(el("image", { href: typeof skarpaRutor === "function" ? skarpaRutor(cv) : cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s,
      preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges" }));
  }
  const m0lage = fav && P.smhiM0 && K.smhi;
  P.siffKalla = m0lage ? [] : vis.map(r => ({ o: r.o, fin: isoFinare(vis, r), d: r.prob, proc: true, lagre: false, enh: "%" }));
  setTimeout(ritaSiffror, 0);
  if (visaIso && !m0lage) for (const r of vis) for (const nv of isoProbNivaer()) {
    const d = isoSegment(r.prob, r.o, nv.v, undefined, isoFinare(vis, r)); if (!d) continue;
    g.appendChild(el("path", { d, fill: "none", stroke: c_isoKant(), "stroke-width": nv.bredd + 2.6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.85 }));
    g.appendChild(el("path", { d, fill: "none", stroke: c_iso(), "stroke-width": nv.bredd + 0.4, "stroke-dasharray": nv.streck, "vector-effect": "non-scaling-stroke", "stroke-linecap": nv.streck ? "butt" : "round" }));
    isoEtiketter(g, d, nv.namn ? nv.namn.replace(" %", "") : String(nv.v));
  }
  P.varden = vis.length ? { vis: vis.slice().reverse(), pa: PPARAM[K.delar[0]], visa: "sannolikhet", kombo: K } : null;
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  if (!vis.length) {
    // 23/11: aldrig "hamtas ..." har (det lat som om nagot pagick) - i Favoriter skriver favVinter/komboHamta statusen
    if (!P.upptagen && !P.fragar && !P.vOverride && !P.komboVantar) status("Kombinationen " + K.namn + " behöver " + K.delar.map(p => PPARAM[p].namn.split(",")[0].toLowerCase()).join(", ") +
      " för perioden – tryck " + (fav ? K.namn : "Hämta fält") + ".", "");
    $("pSam").textContent = ""; return;
  }
  if (m0lage) {   // 10/12: Favoriter MBR0 för SMHI-varning
    const T = VT_TYP[K.smhi], harM0 = vis.some(r => r.m0niv);
    if (!komboRitade && typeof kartTomSkylt === "function") kartTomSkylt(harM0 ? "MBR0 (medlem 0) når ingen SMHI-nivå för " + T.kort + " " + tidText(a) + " – " + tidText(b) + "." : "Medlem 0 saknas i den här körningen – välj Ensemble.");
    $("pSam").textContent = "MBR0 (medlem 0): högsta SMHI-nivå för " + T.kort + " någon gång " + tidText(a) + " – " + tidText(b) + (T.riks ? " (" + vtNivaText(K.smhi, 1) + ")" : " (tröskel efter rutans län)") + ". Hovra för ensemblens sannolikhet.";
    return; }
  if (!komboRitade && typeof kartTomSkylt === "function") kartTomSkylt("Fältet är inläst – ingen ruta når " + PKLASS[0][0] + " % för " + K.namn.toLowerCase() + " (" + K.text(A, B) + "). Högsta sannolikhet " + Math.round(pmax * 100) + " %. Prova andra trösklar A/B.");
  $("pSam").textContent = K.namn + ": " + K.text(A, B) + " någon gång " + tidText(a) + " – " + tidText(b) + ". Högsta sannolikhet: " + Math.round(pmax * 100) + " %." + (K.smhi ? " Räknat per medlem med glidande fönster. Hovra för alla tre nivåerna. Länsgränserna: Områden ▾ → SMHI varningströsklar." : " Räknat per medlem och timme.");
}

function komboTips(e) {
  const V = P.varden, K = V.kombo, p = kartPunkt(e), fy = KY - 1 - p.y;
  for (const r of V.vis) {
    const o = r.o, y = Math.round((fy - o.y0) / o.s), x = Math.round((p.x - o.x0) / o.s);
    if (y < 0 || y >= o.ny || x < 0 || x >= o.nx) continue;
    const i = y * o.nx + x, n = o.ny * o.nx; let c = 0, tim = 0;
    if (r.smhi) { smhiTips(e, r, i); return; }
    for (let m = 0; m < ENS_MEDL; m++) { const w = r.agg[m * n + i]; if (isFinite(w) && w > 0) { c++; tim += w; } }
    const ll = franRuta(o.x0 + x * o.s, o.y0 + y * o.s);
    visaKTips(K.namn + ": " + Math.round(r.prob[i] * 100) + " % (" + c + " av " + r.nAnv + " medlemmar)\n" + K.text(komboA(), komboB()) +
      (c ? "\nI snitt " + (tim / c).toFixed(1).replace(".", ",") + " av " + r.timmar + " timmar för de medlemmar som når det" : "") +
      "\n" + ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E (rutnät " + (o.s * 2.5).toLocaleString("sv-SE") + " km)", e.clientX + 14, e.clientY + 14);
    return;
  }
  $("kTips").hidden = true;
}

// Valet och tröskelrutorna
function komboSynka() {
  const K = komboAktiv(), fA = $("pKomboAFalt"), fB = $("pKomboBFalt");
  document.body.classList.toggle("kombo", !!K);
  fA.hidden = !K || !K.A; fB.hidden = !K;
  { const sv = $("pSmhiNiva"), sm = !!(K && K.smhi); $("pKomboB").hidden = sm; if (sv) { sv.hidden = !sm; if (sm) sv.value = String(Math.min(3, Math.max(1, Math.round(komboB()) || 1))); } }
  if (K) { if (K.A) $("pKomboAEt").textContent = K.A.namn + " (" + K.A.enhet + ")"; $("pKomboBEt").textContent = K.B.namn + (K.B.enhet ? " (" + K.B.enhet + ")" : "");
    if ($("pVisa").value !== "sannolikhet") { $("pVisa").value = "sannolikhet"; } }
  $("pVisa").disabled = !!K; $("pParam").disabled = !!K;
  // 23/11: tala om VARFOR Visa (medlem, max, min, medel) ar last - forut syntes bara en gra ruta
  const lv = document.querySelector('label[for="pVisa"]');
  if (lv) { lv.textContent = K ? "Visa (låst – kombination vald)" : "Visa"; lv.title = K ? "Kombinationen " + K.namn + " är vald under Kombinera. Välj ”– ingen –” där för att kunna välja enskild medlem, max, min eller medel." : ""; }
  const pv = $("pVisa"); if (pv.dataset.titel === undefined) pv.dataset.titel = pv.title || ""; pv.title = K ? lv.title : pv.dataset.titel;
}
function komboVal(nyckel, A, B) {   // anvands av vinterknapparna i Favoriter och av Dela
  $("pKombo").value = nyckel || ""; const K = komboAktiv();
  if (!K || !K.smhi) P.smhiM0 = false;   // 10/12: MBR0-läget gäller bara SMHI-varningen i Favoriter
  if (K) { $("pKomboA").value = A !== undefined ? A : K.A ? K.A.std : ""; $("pKomboB").value = B !== undefined ? B : K.B.std; }
  if (!fav) lagra("mt:pKombo", $("pKombo").value);   // 23/11: Favoriternas vinterknappar ska inte folja med till Sannolikhet
  komboSynka();
}
(function komboInit() {
  const s = $("pKombo"); s.add(new Option("– ingen –", ""));
  for (const k in KOMBO) s.add(new Option(KOMBO[k].namn, k));
  // 23/11: en gang - nollstall en kombination som Favoriterna lamnat kvar (den lasta Visa i Sannolikhet)
  if (!lasa("mt:komboRensad")) { lagra("mt:pKombo", ""); lagra("mt:komboRensad", "1"); }
  const sp = lasa("mt:pKombo") || ""; s.value = KOMBO[sp] ? sp : "";
  const K = komboAktiv(); if (K) { $("pKomboA").value = lasa("mt:pKomboA:" + s.value) || (K.A ? K.A.std : ""); $("pKomboB").value = lasa("mt:pKomboB:" + s.value) || K.B.std; }
  komboSynka();
  s.addEventListener("change", () => { const K = komboAktiv(); lagra("mt:pKombo", s.value);
    if (K) { $("pKomboA").value = lasa("mt:pKomboA:" + s.value) || (K.A ? K.A.std : ""); $("pKomboB").value = lasa("mt:pKomboB:" + s.value) || K.B.std; }
    komboSynka(); P.fragar = false; ritaOmrade(); if (typeof ritaKartTid === "function") ritaKartTid(); probVisa().then(() => { if (komboAktiv() && !P.varden) autoHamta(); }); });
  for (const id of ["pKomboA", "pKomboB"]) $(id).addEventListener("input", () => { lagra("mt:" + id + ":" + s.value, $(id).value); probVisa(); if (typeof ritaKartTid === "function") ritaKartTid(); });
})();
