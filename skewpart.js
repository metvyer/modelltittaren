// skewpart.js - 19/12 (Jakob "kör"): HYDROMETEORER i skew-T (väljaren "Hydrometeorer" i skew-T-rutan; hette först "Partiklar").
// Molnvatten, molnis, snö, graupel och regn (g/kg) per modellnivå ur MEPS medlem 0, för timmen man tittar på.
//  • Staplar: en samlad kolumn till höger, staplade i ordningen molnvatten · molnis · snö · graupel · regn
//    (ersätter kolumnerna Molnvatten/Graupel medan den är på).
//  • Kurvor / Kurvor (log): en kurva per sort inne i diagrammet med EGEN x-skala i g/kg längs överkanten
//    (temperaturskalan nedtill gäller T/Td). Rutnätet tonas ner, T och Td ritas ovanpå.
// Markeringar i båda lägena: smältskikt (snö/graupel ovanför 0 °C-gränsen), underkylt regn (regn där T < 0 °C, röd),
// frysskikt (kall luft under ett varmt skikt där det regnar) och vad modellen har i lägsta nivån.
const PART_ORD = ["lw", "ci", "sn", "gr", "ra"];
// 19/12 (Jakob): feedback medan partiklarna hämtas - t = timmen som hämtas, start = när, fel = felmeddelande
const PARTH = { t: null, M: null, start: 0, fel: "", ur: null };
function partSek() { return Math.max(0, Math.round((Date.now() - PARTH.start) / 1000)); }
function partStatus(g, x, y, mitt) {   // snurra + rader; sekunderna räknas upp utan att hela diagrammet ritas om
  const hamtar = PARTH.t === skewT && PARTH.M === M && !PARTH.fel, fel = PARTH.t === skewT && PARTH.fel;
  if (!hamtar && !fel) return false;
  const a = mitt ? "middle" : "start";
  if (hamtar) {
    const sn = g("g", { transform: "translate(" + (mitt ? x : x + 9) + "," + y + ")" });
    sn.appendChild(el("circle", { r: 8, fill: "none", stroke: "#cbd5e1", "stroke-width": 3 }));
    const bg = el("path", { d: "M0,-8A8,8 0 0 1 8,0", fill: "none", stroke: "#0f766e", "stroke-width": 3, "stroke-linecap": "round" });
    bg.appendChild(el("animateTransform", { attributeName: "transform", type: "rotate", from: "0", to: "360", dur: "0.9s", repeatCount: "indefinite" })); sn.appendChild(bg);
    const x2 = mitt ? x : x + 24, y2 = mitt ? y + 22 : y + 4;
    g("text", { x: x2, y: y2, "font-size": 9, "font-weight": 700, "text-anchor": a, fill: "#0f766e" }, "hämtar");
    g("text", { id: "partSek", x: x2, y: y2 + 11, "font-size": 8.5, "text-anchor": a, fill: "var(--dim, #64748b)" }, "met.no · " + partSek() + " s");
    g("text", { x: x2, y: y2 + 22, "font-size": 8, "text-anchor": a, fill: "var(--dim, #64748b)" }, "molnis·regn·snö");
    g("text", { x: x2, y: y2 + 32, "font-size": 8, "text-anchor": a, fill: "var(--dim, #64748b)" }, "graupel · moln");
    clearInterval(PARTH.ur); PARTH.ur = setInterval(() => { const e = document.getElementById("partSek"); if (!e || PARTH.t !== skewT || PARTH.fel) { clearInterval(PARTH.ur); return; }
      e.textContent = "met.no · " + partSek() + " s" + (partSek() > 20 ? " – segt" : ""); }, 1000);
  } else {
    g("text", { x, y, "font-size": 9, "font-weight": 700, "text-anchor": a, fill: "#dc2626" }, "hydrometeorer");
    g("text", { x, y: y + 11, "font-size": 9, "font-weight": 700, "text-anchor": a, fill: "#dc2626" }, "kunde inte hämtas");
    g("text", { x, y: y + 22, "font-size": 8, "text-anchor": a, fill: "var(--dim, #64748b)" }, "stega ◀ ▶ = nytt försök");
  }
  return true;
}
function partVal(t, k) {
  const i = t * NIV + k; if (!M.pHar || !M.pHar[i] || !M.lwHar[i] || !M.grHar[i]) return null;
  return { lw: M.lw[i] * 1000, ci: M.ci[i] * 1000, sn: M.sn[i] * 1000, gr: M.gr[i] * 1000, ra: M.ra[i] * 1000, T: M.tqHar[i] ? M.ta[i] - 273.15 : NaN };
}
const partKom = (v, d) => v.toFixed(d === undefined ? (v >= 1 ? 2 : 3) : d).replace(".", ",");
const partFL = p => Math.max(0, Math.round((1 - (p / 1013.25) ** 0.190263) * 145366.45 / 100));
function partFarg(s, v) { return s === "lw" && v.T < 0 ? UNDERKYLT_FARG : PART_F[s]; }
function partSkala(mx) { return [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find(x => x >= mx * 1.05) || 20; }

function partRita(o) {
  const { g, t, pk, yP, X0, X1, Y0, Y1, Wd, ps, pTopp, pBott, c, kolP, PKB } = o;
  const kw = skewKW(t), niv = [];
  for (let k = NIV - 1; k >= kw; k--) { const v = partVal(t, k); if (!v) continue; const p = pk(k);
    const pa = k === NIV - 1 ? ps / 100 : (pk(k) + pk(k + 1)) / 2, pb = k > 0 ? (pk(k) + pk(k - 1)) / 2 : pk(k); niv.push({ k, p, pa, pb, v }); }
  const finns = niv.length > 0, sum = n => PART_ORD.reduce((a, s) => a + n.v[s], 0);
  // ---- staplar ----
  if (visaPart === "stapel") {
    const x0 = kolP, KB = PKB, xm = x0 + KB / 2, mx = Math.max(0, ...niv.map(sum)), sk = partSkala(mx || 0.02);
    g("rect", { x: x0 + 2, y: Y0, width: KB - 4, height: Y1 - Y0, fill: "none", stroke: c("--grid"), "stroke-width": 0.6 });
    for (const n of niv) { if (n.p < pTopp || n.p > pBott) continue; const y0 = Math.max(Y0, yP(n.pb)), y1 = Math.min(Y1, yP(n.pa)); if (y1 <= y0) continue; let x = x0 + 3;
      for (const s of PART_ORD) { const w = (KB - 6) * n.v[s] / sk; if (!(w > 0.15)) continue; const ww = Math.min(w, x0 + KB - 3 - x); if (ww <= 0) break;
        g("rect", { x, y: y0, width: ww, height: Math.max(0.6, y1 - y0), fill: partFarg(s, n.v), opacity: 0.9 });
        if (s === "ra" && n.v.T < 0 && n.v.ra > 0.005) g("rect", { x, y: y0, width: ww, height: Math.max(0.6, y1 - y0), fill: "none", stroke: "#dc2626", "stroke-width": 1.2 });
        x += ww; } }
    // 19/12 kväll (Jakob): summor under stapeln. ∑ = allt kondensat i kolumnen (g/m², = vatten+is som redan finns i moln och nederbörd),
    // därav nederbörd = regn+snö+graupel. PW = utfällbart vatten (vattenånga i kolumnen, mm) - det man tittar på vid konvektion.
    const dpg = n => Math.max(0, (n.pa - n.pb) * 100 / 9.81);   // kg/m² per nivå
    const sumAll = niv.reduce((a, n) => a + sum(n) * dpg(n), 0), sumNb = niv.reduce((a, n) => a + (n.v.ra + n.v.sn + n.v.gr) * dpg(n), 0);
    let pw = 0, pwOk = false; for (let k = kw; k < NIV; k++) { const i = t * NIV + k; if (!M.tqHar[i] || !isFinite(M.qv[i])) continue; pwOk = true;
      const pa = k === NIV - 1 ? ps / 100 : (pk(k) + pk(k + 1)) / 2, pb = k > 0 ? (pk(k) + pk(k - 1)) / 2 : pk(k); pw += M.qv[i] * Math.max(0, (pa - pb) * 100) / 9.81; }
    const rad = (y, txt, at) => g("text", Object.assign({ x: xm, y: Y1 + y, "font-size": 8, "text-anchor": "middle", fill: c("--fg") }, at || {}), txt);
    if (finns) {
      rad(11, "max " + partKom(mx) + " g/kg", { fill: c("--dim") });
      rad(21, "∑ " + Math.round(sumAll) + " g/m²", { "font-weight": 700 });
      rad(31, "nederb. " + Math.round(sumNb) + " g/m²", { fill: sumNb >= 1 ? PART_F.ra : c("--dim") });
      if (pwOk) rad(41, "PW " + pw.toFixed(1).replace(".", ",") + " mm", { "font-weight": 700, fill: "#0f766e" });
      rad(50, "skala " + partKom(sk, sk < 0.1 ? 2 : sk < 1 ? 1 : 0) + " g/kg", { "font-size": 7, fill: c("--dim") });
      const tt = el("title", {}, "Under stapeln:\nmax = största värdet på någon nivå (g/kg)\n∑ = allt kondensat i kolumnen – molnvatten, molnis, snö, graupel och regn (g/m²)\nnederb. = därav regn + snö + graupel (g/m²)\nPW = utfällbart vatten: all vattenånga i kolumnen (mm). Högt PW (> 25–30 mm) = mycket vatten för konvektion att regna ut.\nskala = full stapelbredd");
      g("rect", { x: x0, y: Y1 + 2, width: KB, height: 50, fill: "transparent" }).appendChild(tt);
    } else rad(21, PARTH.fel && PARTH.t === skewT ? "fel" : "hämtas …");
  }
  // ---- kurvor i diagrammet ----
  if ((visaPart === "kurva" || visaPart === "log") && finns) {
    const gU = document.getElementById("skPartUnder") || null, ad = (n, a, txt) => { const e = el(n, a, txt); (gU || o.svgFallback).appendChild(e); return e; };
    ad("rect", { x: X0, y: Y0, width: Wd, height: Y1 - Y0, fill: c("--panel") || "#fff", opacity: 0.5 });   // tonar ner rutnätet
    const mx = Math.max(...niv.flatMap(n => PART_ORD.map(s => n.v[s]))), sk = partSkala(mx || 0.02), logg = visaPart === "log", vmin = sk / 1000, B = Wd * 0.94;
    const xv = v => X0 + B * (logg ? (v <= vmin ? 0 : Math.log10(v / vmin) / Math.log10(sk / vmin)) : Math.min(1, v / sk));
    for (const s of PART_ORD) {
      const pts = niv.filter(n => n.p >= pTopp && n.p <= pBott).map(n => [xv(n.v[s]), yP(n.p), n.v]); if (!pts.some(q => q[0] > X0 + 0.5)) continue;
      let d = "M" + X0 + " " + pts[0][1].toFixed(1); for (const q of pts) d += "L" + q[0].toFixed(1) + " " + q[1].toFixed(1); d += "L" + X0 + " " + pts[pts.length - 1][1].toFixed(1) + "Z";
      ad("path", { d, fill: PART_F[s], opacity: 0.12, stroke: "none" });
      ad("path", { d: "M" + pts.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L"), fill: "none", stroke: PART_F[s], "stroke-width": 2.2, "stroke-linejoin": "round" });
      // underkylt molnvatten/regn: lila respektive röd förstärkning där T < 0
      if (s === "lw" || s === "ra") for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; if (!(a[2].T < 0 && b[2].T < 0) || (a[2][s] < 0.005 && b[2][s] < 0.005)) continue;
        ad("path", { d: "M" + a[0].toFixed(1) + " " + a[1].toFixed(1) + "L" + b[0].toFixed(1) + " " + b[1].toFixed(1), stroke: s === "ra" ? "#dc2626" : UNDERKYLT_FARG, "stroke-width": 3, fill: "none" }); } }
    // skala längs överkanten
    const steg = logg ? [vmin * 10, vmin * 100, sk] : [sk / 4, sk / 2, sk * 3 / 4, sk];
    ad("line", { x1: X0, x2: X0 + B, y1: Y0 + 1, y2: Y0 + 1, stroke: "#0f766e", "stroke-width": 1.2 });
    for (const v of steg) { const x = xv(v); ad("line", { x1: x, x2: x, y1: Y0 + 1, y2: Y0 + 6, stroke: "#0f766e" }); ad("text", { x, y: Y0 + 15, "font-size": 9, "text-anchor": "middle", fill: "#0f766e", "font-weight": 600 }, partKom(v, v < 0.01 ? 3 : v < 0.1 ? 2 : v < 1 ? 1 : 0)); }
    ad("text", { x: X0 + 4, y: Y0 + 15, "font-size": 9, fill: "#0f766e", "font-weight": 700 }, "g/kg" + (logg ? " (log)" : "") + " – hydrometeorer");
  }
  // teckenförklaring uppe till vänster i diagrammet (där luften oftast är kall och torr och T-kurvan sällan går) - båda lägena
  // 19/12 kväll (Jakob): flyttad från botten, där markens grå skuggning gjorde färgerna svåra att skilja; full färg
  { const rader = [PART_ORD.map(s => [PART_F[s], PART_N[s], null]), [[UNDERKYLT_FARG, "underkylt molnvatten", null], [PART_F.ra, "underkylt regn", "#dc2626"]]];   // två rader - smal, så T-kurvan sällan skyms
    const ly = visaPart === "stapel" ? Y0 + 4 : Y0 + 20, bredd = Math.max(...rader.map(r => r.reduce((a, q) => a + 18 + q[1].length * 5.1, 0))) + 6;
    g("rect", { x: X0 + 2, y: ly, width: Math.min(bredd, X1 - X0 - 4), height: 28, fill: "#fff", opacity: 0.85, rx: 3, stroke: c("--grid"), "stroke-width": 0.6 });
    rader.forEach((rad, ri) => { let lx = X0 + 6; const yy = ly + 3 + ri * 13;
      for (const [f, n, kant] of rad) { g("rect", { x: lx, y: yy, width: 9, height: 9, fill: f, stroke: kant || "none", "stroke-width": kant ? 1.8 : 0 });
        g("text", { x: lx + 12, y: yy + 8, "font-size": 9, fill: c("--fg") }, n); lx += 18 + n.length * 5.1; } }); }
  if (!finns) { if (visaPart !== "stapel") partStatus(g, X0 + 8, Y0 + 66, false); return; }
  // ---- markeringar (båda lägena) ----
  const ner = niv.slice().sort((a, b) => a.p - b.p);   // uppifrån och ner
  // smältskikt: från <= 0 till > 0 °C på väg ner, med snö/graupel ovanför
  for (let i = 0; i + 1 < ner.length; i++) { const a = ner[i], b = ner[i + 1]; if (!(a.v.T <= 0 && b.v.T > 0) || a.v.sn + a.v.gr < 0.01) continue;
    const p = a.p + (b.p - a.p) * (0 - a.v.T) / (b.v.T - a.v.T), y = yP(p); if (p < pTopp || p > pBott) continue;
    g("line", { x1: X0, x2: X1, y1: y, y2: y, stroke: "#0ea5e9", "stroke-width": 1.6, "stroke-dasharray": "8 4" });
    g("text", { x: X1 - 4, y: y - 4, "font-size": 10.5, "font-weight": 700, "text-anchor": "end", fill: "#0369a1", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, "smältning ≈ FL" + String(partFL(p)).padStart(3, "0")); }
  // underkylt regn
  const uk = ner.filter(n => n.v.T < 0 && n.v.ra > 0.005);
  if (uk.length) { for (const n of uk) { const y0 = Math.max(Y0, yP(n.pb)), y1 = Math.min(Y1, yP(n.pa)); if (y1 > y0) g("rect", { x: X0, y: y0, width: 5, height: y1 - y0, fill: "#dc2626" }); }
    const top = uk[0]; g("text", { x: X0 + 9, y: Math.max(Y0 + 62, yP(top.p) + 4), "font-size": 11, "font-weight": 700, fill: "#dc2626", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, "underkylt regn – isbildning! (max " + partKom(Math.max(...uk.map(n => n.v.ra))) + " g/kg)"); }
  // frysskikt: varmt skikt (> 0 °C) ovanför ett kallt skikt närmast marken, och regn/smältande nederbörd ovanför
  { let varm = null; for (const n of ner) { if (n.v.T > 0) varm = n; }   // lägsta (närmast marken) varma nivån ...
    const kallUnder = varm ? ner.filter(n => n.p > varm.p && n.v.T < 0) : [];
    const regnar = ner.some(n => n.v.ra > 0.005 || n.v.sn + n.v.gr > 0.01);
    if (varm && kallUnder.length && regnar) { const pT_ = Math.min(...kallUnder.map(n => n.pb)), y0 = Math.max(Y0, yP(pT_)), y1 = Math.min(Y1, yP(ps / 100));
      if (y1 > y0) { g("rect", { x: X0, y: y0, width: X1 - X0, height: y1 - y0, fill: "#dc2626", opacity: 0.07 });
        g("text", { x: X0 + 9, y: Math.min(Y1 - 20, y0 + 13), "font-size": 10, "font-weight": 700, fill: "#b91c1c", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, "frysskikt under varm luft – underkylt regn/iskorn möjligt"); } } }
  // lägsta nivån
  const L = ner[ner.length - 1], txt = PART_ORD.filter(s => L.v[s] >= 0.005).map(s => PART_N[s] + " " + partKom(L.v[s])).join(" · ");
  // 19/12 kväll (Jakob): visas bara när modellen har något i lägsta nivån - "inga" stod nästan alltid där
  if (txt) g("text", { x: X0 + 4, y: Y1 - 8, "font-size": 9.5, "font-weight": 600, fill: c("--fg"), stroke: "#fff", "stroke-width": 2.5, "paint-order": "stroke" }, "Vid marken (lägsta nivån): " + txt + " g/kg");
}
function partHover(t, k) {
  const v = partVal(t, k); if (!v) return " · hydrometeorer hämtas …";
  const d = PART_ORD.filter(s => v[s] >= 0.001).map(s => PART_N[s] + " " + partKom(v[s])); return d.length ? " · " + d.join(" · ") + " g/kg" : " · inga hydrometeorer";
}
