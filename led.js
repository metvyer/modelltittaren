// ===================================================================
//  LEDSKIKT (NYTT 24/11, Jakob) - fliken "Ledskikt": radiovagornas brytning i atmosfaren
// ===================================================================
// For en punkt (klick pa kartan) hamtas MEPS medlem 0 (det-korningen, 2,5 km): temperatur och specifik fukt
// pa modellnivaerna fran ca 500 hPa ner till lagsta nivan (ca 10 m), marktryck, T2m och RH2m, alla timmar.
// Per timme raknas:
//   e  = vattenangans tryck ur q och p                    (hPa)
//   N  = 77,6*P/T + 3,73e5*e/T^2                          (refraktivitet, P och e i hPa, T i K)
//   M  = N + 0,157*z                                      (modifierad refraktivitet, z i m over modellens mark)
//   z  = hypsometriskt uppat fran marken med virtuell temperatur (T2m vid marken)
// Gradienten galler for SKIKTET mellan tva nivaer (ritas som ett band, inte en punkt). dM/dz byter tecken pa
// en nivå (dar M har max/min) - darfor hamnar ledskiktens topp och bas pa nivaerna, utan pahittad precision.
// Klasser (dN/dz i N/km): sub > 0, normal 0..-79, super -79..-157, ledskikt (trapping) < -157 (= dM/dz < 0).
// Uppdelning: T-delen (temperatur + tryck) och fuktdelen ur de partiella derivatorna i skiktets mitt.
// 2 m-punkten (T2m, RH2m) ar DIAGNOSTISK (interpolerad i modellen mellan marken och lagsta nivan) - visas
// ljusare/streckad och kan stangas av.
// 28/11 (Jakob, paket A-C): alltid farg; Skew-T (i hojdkoordinater, foljer zoomen, ledskikten som lila band); vind pa
// modellnivaerna upp till zoomens topp -> vindskjuvning och Richardsontal per skikt + bulk-Ri vid marken; per ledskikt
// lagsta fangade frekvens f = c / (2,5 * d * sqrt(dM * 1e-6)) (vagledning, +-faktor 2 p.g.a. nivaupplosningen);
// avdunstningsskiktet over hav (Monin-Obukhov-bulkmodell, samma som verktyg/forhamta.py led_avd) som EXTRA visning;
// karta over ledskikt/frekvens fran forhamtningen (R2 led/, 10 km, var 3:e timme). Ledskikt ar mest intressant over hav.
// Zoom: mushjul/dra/nyp i alla diagram, synkat (gemensam hojdaxel; tidsaxeln i tid-hojd). Dubbelklick = aterstall.
const LED_KLASS = [   // [ovre grans dN/dz (N/km), farg, namn]
  [-300, "#991b1b", "Starkt ledskikt (dN/dz < −300)"],
  [-157, "#f87171", "Ledskikt / trapping (dN/dz < −157, dM/dz < 0)"],
  [-79, "#fcd34d", "Superrefraktion (−157 till −79)"],
  [0, null, "Normal (−79 till 0)"],
  [1e9, "#93c5fd", "Subrefraktion (dN/dz > 0)"]];
const ledKlass = g => { for (const k of LED_KLASS) if (g < k[0]) return k; return LED_KLASS[LED_KLASS.length - 1]; };
const LED_PTOPP = 480e2;   // hamta upp till ca 480 hPa (ca 5-6 km)
let LED = (() => { let o = {}; try { o = JSON.parse(lasa("mt:led") || "{}"); } catch (e) {}
  return { lat: o.lat || 59.78, lon: o.lon || 21.37, bredvid: o.bredvid !== undefined ? o.bredvid : true,   /* 24/11 kvall: dN/dz bredvid tant som forval */ komp: o.komp || "tot", topp: o.topp || 2000, med2: o.med2 !== false,
    skew: o.skew === true, ri: o.ri === true, avd: o.avd !== false, karta: o.karta || "fmin", kf: o.kf || 3e9,   /* 28/11: Skew-T, Richardson, avdunstningsskikt, karta */
    t: null, z0: 0, z1: o.topp || 2000, tA: 0, tB: null, data: null, dtg: "", hamtar: 0 }; })();
const ledSpara = () => lagra("mt:led", JSON.stringify({ lat: LED.lat, lon: LED.lon, bredvid: LED.bredvid, komp: LED.komp, topp: LED.topp, med2: LED.med2, skew: LED.skew, ri: LED.ri, avd: LED.avd, karta: LED.karta, kf: LED.kf }));
const ledStatus = t => { const e = $("ledStatus"); if (e) e.textContent = t || ""; };
const ledFL = p => (1 - Math.pow(p / 101325, 0.190284)) * 145366.45 / 100;   // Pa -> flygniva (ISA)
const ledEs = tc => 6.112 * Math.exp(17.62 * tc / (243.12 + tc));             // mattnadstryck over vatten (hPa)
const ledKomma = (v, d) => isFinite(v) ? v.toFixed(d).replace(".", ",").replace("-", "−") : "–";
function ledTidText(t) { if (!M0F.t0) return "+" + t; const d = new Date(M0F.t0 + t * 3600e3); return VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCDate()) + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z (+" + t + ")"; }

// ---------------- frekvens, avdunstningsskikt, stabilitet (NYTT 28/11) ----------------
// Lagsta fangade frekvens for ett ledskikt med tjocklek d (m) och styrka dM (M-enheter). Vagledning: konstanten varierar
// mellan kallor och modellens nivaer gor d och dM osakra -> +-faktor 2.
const ledFmin = (d, dM) => d > 0 && dM > 0 ? 3e8 / (2.5 * d * Math.sqrt(dM * 1e-6)) : NaN;
function ledFText(f) { if (!isFinite(f)) return "–"; return f >= 1e9 ? ledKomma(f / 1e9, f < 1e10 ? 1 : 0) + " GHz" : Math.round(f / 1e6) + " MHz"; }
const LED_BAND = [[3e7, "HF"], [3e8, "VHF"], [1e9, "UHF"], [2e9, "L"], [4e9, "S"], [8e9, "C"], [12e9, "X"], [18e9, "Ku"], [27e9, "K"], [40e9, "Ka"], [1e99, "mm-våg"]];
function ledBand(f) { if (!isFinite(f)) return ""; for (const [g, n] of LED_BAND) if (f < g) return n; return ""; }
// 28/11 kvall (Jakob): ALLT som visar frekvens ar slackt tills vidare - koden ligger kvar, satt true for att tanda igen
const LED_FREKV = true;   // 15/12 Jakob: påslagen igen
const ledFTill = (f, sep) => LED_FREKV && isFinite(f) ? sep + ledFangar(f) : "";
const ledFangar = f => isFinite(f) ? "fångar ≳ " + ledFText(f) + " (" + ledBand(f) + (["HF", "VHF", "UHF"].includes(ledBand(f)) ? "" : "-band") + " och högre)" : "";
// stabilitetsfunktioner (psi_m, psi_h): instabilt Businger-Dyer, stabilt Beljaars & Holtslag (1991)
function ledPsi(z) {
  if (z < 0) { const x = Math.pow(1 - 16 * z, 0.25); return [2 * Math.log((1 + x) / 2) + Math.log((1 + x * x) / 2) - 2 * Math.atan(x) + Math.PI / 2, 2 * Math.log((1 + x * x) / 2)]; }
  const a = 1, b = 2 / 3, c = 5, d = 0.35, ex = Math.exp(-d * z);
  return [-(a * z + b * (z - c / d) * ex + b * c / d), -(Math.pow(1 + 2 * a * z / 3, 1.5) + b * (z - c / d) * ex + b * c / d - 1)];
}
// Avdunstningsskiktet over hav (bulkmodell av NPS-typ): ytskiktets profiler av T och q fran havsytan (mattad, 98 % for
// salthalt) upp till lagsta modellnivan med Monin-Obukhov, vind 10 m. Skiktets hojd = dar M har sitt minimum (dM/dz = 0).
// sst, tl (K), ps, pl (Pa), ql (kg/kg), zl (m), u (m/s). null = land/saknas. Samma som led_avd i verktyg/forhamta.py.
function ledAvd(sst, ps, tl, ql, pl, zl, u) {
  if (!(sst > 250 && sst < 320) || !(ps > 0) || !isFinite(tl) || !isFinite(ql)) return null;
  const K = 0.4, G = 9.80665, NY = 1.5e-5, GAM = 0.2857, es = ledEs(sst - 273.15), qs = 0.98 * 0.622 * es / (ps / 100 - 0.378 * es);
  const thl = tl * Math.pow(ps / pl, GAM), dth = thl - sst, dq = ql - qs, U = Math.max(0.5, isFinite(u) ? u : 5), zt = Math.max(2, zl);
  let us = 0.035 * U, L = 1e6, z0t = 1e-4, tst = 0, qst = 0;
  for (let i = 0; i < 20; i++) {
    const z0 = 0.011 * us * us / G + 0.11 * NY / us; z0t = Math.min(1.15e-4, 5.5e-5 * Math.pow(us * z0 / NY, -0.6));
    const pm = ledPsi(10 / L)[0], ph = ledPsi(zt / L)[1];
    us = Math.max(0.01, K * U / (Math.log(10 / z0) - pm)); tst = K * dth / (Math.log(zt / z0t) - ph); qst = K * dq / (Math.log(zt / z0t) - ph);
    let tv = tst * (1 + 0.61 * ql) + 0.61 * thl * qst; if (Math.abs(tv) < 1e-6) tv = tv < 0 ? -1e-6 : 1e-6;
    L = Math.max(-1e6, Math.min(1e6, thl * us * us / (K * G * tv))); if (Math.abs(L) < 1) L = L < 0 ? -1 : 1;
  }
  const prof = []; let iMin = 0;
  for (let i = 0; i < 90; i++) { const z = 0.02 * Math.pow(3000, i / 89), lg = Math.log(Math.max(z, z0t) / z0t) - ledPsi(z / L)[1];
    const th = sst + tst / K * lg, q = Math.max(0, qs + qst / K * lg), p = ps * Math.exp(-G * z / (RD * sst)), T = th * Math.pow(p / ps, GAM), e = q * (p / 100) / (0.622 + 0.378 * q);
    const M = 77.6 * (p / 100) / T + 3.73e5 * e / (T * T) + 0.157 * z; prof.push({ z, M, T, e }); if (M < prof[iMin].M) iMin = i; }
  let h = prof[iMin].z; const dM = prof[0].M - prof[iMin].M; if (iMin === 0 || dM <= 0 || h < 0.5) h = 0;
  return { h, dM, f: h > 0 ? ledFmin(h, dM) : NaN, L, us, tak: h >= 59.5, prof };
}
// bulk-Ri vid marken: ingen skjuvningssiffra (vinden ar 0 vid ytan per definition - siffran blir missvisande), bara vinden pa lagsta nivan
const ledRiMarkText = r => "Vid marken (bulk, ytan–" + Math.round(r.z) + " m): Ri " + ledKomma(r.ri, Math.abs(r.ri) < 10 ? 2 : 0) + (r.ri < 0 ? " (instabilt)" : r.ri < 0.25 ? " (turbulens trolig)" : r.ri < 1 ? " (svag turbulens möjlig)" : " (stabilt)") + ", vind " + Math.round(r.skj * r.z / 100 * KT) + " kt på " + Math.round(r.z) + " m";
// Richardsontal for ett skikt mellan tva punkter med vind (u, v i m/s) - Ri < 0,25 = turbulens troligt, < 0 = instabilt
function ledRi(a, b) {
  if (!a || !b || !isFinite(a.u) || !isFinite(b.u)) return null; const dz = b.z - a.z; if (!(dz > 0)) return null;
  const thv = c => c.T * (1 + 0.608 * (c.q || 0)) * Math.pow(1e5 / c.p, 0.2857), ta = thv(a), tb = thv(b);
  const du = b.u - a.u, dv = b.v - a.v, s2 = (du * du + dv * dv) / (dz * dz);
  return { ri: G0 / ((ta + tb) / 2) * (tb - ta) / dz / Math.max(1e-8, s2), skj: Math.sqrt(du * du + dv * dv) / dz * 100 };   // skj = m/s per 100 m
}
const ledRiText = r => !r ? "" : "Ri " + (Math.abs(r.ri) >= 100 ? (r.ri > 0 ? "> 100" : "< −100") : ledKomma(r.ri, Math.abs(r.ri) < 10 ? 2 : 0)) + (r.ri < 0 ? " (instabilt)" : r.ri < 0.25 ? " (turbulens trolig)" : r.ri < 1 ? " (svag turbulens möjlig)" : " (stabilt, laminärt)") + ", skjuvning " + ledKomma(r.skj, 1) + " m/s per 100 m (" + ledKomma(r.skj * KT * 0.3048 * 10, 0) + " kt/1000 ft)";

// ---------------- hamtning ----------------
// 18/12 (Jakob): met.no:s vertikalsnitt-fil (vc) har hela profilen (T, q, vind, marktryck) i 37 370 punkter langs ca 800 fasta
// linjer. Ur den gar en punkts nivaer pa 2-3 s i stallet for 25-30 s ur hela modellytan. Anvands nar narmaste vc-punkt ligger
// hogst VC_MAX_KM fran klicket; ytfalten (2 m, SST, yttemperatur, vind) hamtas alltid i den klickade rutan. Fel -> som forut.
const VC_FIL = dtg => "meps_det_vc_2_5km_" + dtg + ".ncml";
const VC_PUNKTER = "vc_punkter.bin?v=20261218";   // lat, lon (float32 parvis) for vc-punkterna, ur korningen 2026-12-18 18Z
const VC_MAX_KM = 2.5;                            // en modellruta
let vcPkt = null;
async function vcNarmast(lat, lon) {
  if (!vcPkt) { const r = await fetch(VC_PUNKTER); if (!r.ok) return null; vcPkt = new Float32Array(await r.arrayBuffer()); }
  const kx = Math.cos(lat * Math.PI / 180); let bi = -1, bd = Infinity;
  for (let i = 0; i < vcPkt.length; i += 2) { const dy = vcPkt[i] - lat; if (dy > 0.05 || dy < -0.05) continue; const dx = (vcPkt[i + 1] - lon) * kx, d = dy * dy + dx * dx; if (d < bd) { bd = d; bi = i / 2; } }
  return bi < 0 ? null : { i: bi, km: Math.sqrt(bd) * 111.2, lat: vcPkt[2 * bi], lon: vcPkt[2 * bi + 1] };
}
// T, q och marktryck ur vc-filen i 12 h-bitar parallellt; kontrollerar att punkten ar den vantade (filens lat/lon)
async function ledHamtaVc(vc, nt, kTop, nr, sig) {
  const yx = "[0][" + vc.i + "]", kk = "[" + kTop + ":" + (EXP_NIV - 1) + "]", url = BAS + VC_FIL(M0F.dtg) + ".ascii?";
  const bitar = []; for (let a = 0; a < nt; a += 12) bitar.push([a, Math.min(nt - 1, a + 11)]); let klara = 0;
  const delar = await Promise.all(bitar.map(async ([a, b], n) => { const tt = "[" + a + ":" + b + "]";
    const fraga = ["air_temperature_ml" + tt + kk + yx, "specific_humidity_ml" + tt + kk + yx, "surface_air_pressure" + tt + "[0]" + yx].concat(n ? [] : ["latitude" + yx, "longitude" + yx]).join(",");
    let res = await hamta(url + enc(fraga), true, false, 0, sig); if (res.st !== 200) res = await hamta(url + enc(fraga), true, false, 0, sig);
    if (res.st !== 200) throw new Error("vc svar " + res.st);
    const d = tolka(res.txt); if (!d.air_temperature_ml || !d.surface_air_pressure || d.air_temperature_ml.length !== (b - a + 1) * (EXP_NIV - kTop)) throw new Error("vc oväntat svar");
    if (!n && (!d.latitude || Math.abs(d.latitude[0] - vc.lat) > 0.01 || Math.abs(d.longitude[0] - vc.lon) > 0.01)) throw new Error("vc-punkten har flyttat");
    klara++; if (nr === LED.hamtar) ledLaddar(klara, bitar.length); return d; }));
  const ihop = n => { const u = []; for (const d of delar) for (const v of d[n]) u.push(v); return Float64Array.from(u); };
  return { T: ihop("air_temperature_ml"), q: ihop("specific_humidity_ml"), ps: ihop("surface_air_pressure") };
}
async function ledHamta(nr, sig) {
  const r = ruta(LED.lat, LED.lon); if (!r) throw new Error("punkten ligger utanför MEPS");
  const ab = await expAB(), nt = M0F.nt;
  let kTop = 0; for (let k = 0; k < ab.ap.length; k++) if (ab.ap[k] + ab.b[k] * 101325 >= LED_PTOPP) { kTop = Math.max(0, k - 1); break; }
  const nk = EXP_NIV - kTop, yx = "[" + r.iy + "][" + r.ix + "]", kk = "[" + kTop + ":" + (EXP_NIV - 1) + "]";
  let vc = null; try { vc = await vcNarmast(LED.lat, LED.lon); } catch (e) {}
  if (vc && vc.km <= VC_MAX_KM) {
    try { const YV = ["air_temperature_2m", "relative_humidity_2m", "SFX_SST", "air_temperature_0m", "wind_speed"], yta = {};
      // ytfalten i klickad ruta: alla fem i samma anrop, 12 h-bitar parallellt (ca 1 s); gar det inte - en variabel i taget som forut
      const ytaHamta = async () => { const bit = []; for (let a = 0; a < nt; a += 12) bit.push([a, Math.min(nt - 1, a + 11)]);
        try { const dl = await Promise.all(bit.map(async ([a, b]) => { const tt = "[" + a + ":" + b + "][0]" + yx, res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + enc(YV.map(v => v + tt).join(",")), true, false, 0, sig);
            if (res.st !== 200) throw new Error("yta " + res.st); return tolka(res.txt); }));
          for (const v of YV) { const u = []; for (const d of dl) if (d[v]) for (const x of d[v]) u.push(x); if (u.length >= nt) yta[v] = Float64Array.from(u); }
        } catch (e) { if (sig && sig.aborted) throw e; const tt0 = "[0:" + (nt - 1) + "][0]" + yx;
          await Promise.all(YV.map(async v => { try { const res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + enc(v + tt0), true, false, 0, sig);
            if (res.st === 200) { const d_ = tolka(res.txt); if (d_[v] && d_[v].length >= nt) yta[v] = Float64Array.from(d_[v]); } } catch (e2) { if (sig && sig.aborted) throw e2; } })); } };
      const [V] = await Promise.all([ledHamtaVc(vc, nt, kTop, nr, sig), ytaHamta()]);
      const ll = franRuta(r.ix, r.iy);
      return { dtg: M0F.dtg, nt, kTop, nk, ab, iy: r.iy, ix: r.ix, glat: ll.lat, glon: ll.lon, T: V.T, q: V.q, ps: V.ps,
        t2: yta.air_temperature_2m || null, rh2: yta.relative_humidity_2m || null, sst: yta.SFX_SST || null, ts0: yta.air_temperature_0m || null, ws: yta.wind_speed || null, prof: [], vc };
    } catch (e) { if (sig && sig.aborted) throw e; console.warn("vc gick inte, hämtar som förut:", e.message); }
  }
  // i bitar om 12 timmar parallellt (thredds ar langsamt pa langa tidsserier av modellnivaer)
  const BIT = 12, bitar = []; for (let a = 0; a < nt; a += BIT) bitar.push([a, Math.min(nt - 1, a + BIT - 1)]);
  let klara = 0;
  const delar = await Promise.all(bitar.map(async ([a, b]) => { const tt = "[" + a + ":" + b + "]";
    const fraga = ["air_temperature_ml" + tt + kk + yx, "specific_humidity_ml" + tt + kk + yx, "surface_air_pressure" + tt + "[0]" + yx,
      "air_temperature_2m" + tt + "[0]" + yx, "relative_humidity_2m" + tt + "[0]" + yx].join(",");
    let res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + enc(fraga), true, false, 0, sig); if (res.st !== 200) res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + enc(fraga), true, false, 0, sig);
    if (res.st !== 200) throw new Error("svar " + res.st);
    const d = tolka(res.txt); if (!d.air_temperature_ml || !d.surface_air_pressure) throw new Error("oväntat svar");
    klara++; if (nr === LED.hamtar) ledLaddar(klara, bitar.length); return d; }));
  // 28/11: markvarden for avdunstningsskiktet och Ri vid marken (sma anrop, ett per variabel - far misslyckas var for sig)
  const tt0 = "[0:" + (nt - 1) + "][0]" + yx, yta = {};
  await Promise.all(["SFX_SST", "air_temperature_0m", "wind_speed"].map(async v => { try { const res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + enc(v + tt0), true, false, 0, sig);
    if (res.st === 200) { const d_ = tolka(res.txt); if (d_[v] && d_[v].length >= nt) yta[v] = d_[v]; } } catch (e) { if (sig && sig.aborted) throw e; } }));
  const ihop = n => { const u = []; for (const d of delar) { if (!d[n]) return null; for (const v of d[n]) u.push(v); } return Float64Array.from(u); };
  const d = { air_temperature_ml: ihop("air_temperature_ml"), specific_humidity_ml: ihop("specific_humidity_ml"), surface_air_pressure: ihop("surface_air_pressure"),
    air_temperature_2m: ihop("air_temperature_2m"), relative_humidity_2m: ihop("relative_humidity_2m") };
  const ll = franRuta(r.ix, r.iy);
  return { dtg: M0F.dtg, nt, kTop, nk, ab, iy: r.iy, ix: r.ix, glat: ll.lat, glon: ll.lon, T: d.air_temperature_ml, q: d.specific_humidity_ml, ps: d.surface_air_pressure,
    t2: d.air_temperature_2m, rh2: d.relative_humidity_2m, sst: yta.SFX_SST || null, ts0: yta.air_temperature_0m || null, ws: yta.wind_speed || null, prof: [] };
}
// en timmes profil: punkter nerifran och upp + skikten mellan dem
function ledProfil(D, t) {
  const ps = D.ps[t]; if (!(ps > 0)) return null;
  const t2 = D.t2 ? D.t2[t] : NaN, rh2 = D.rh2 ? Math.max(0.01, Math.min(1, D.rh2[t] > 1.5 ? D.rh2[t] / 100 : D.rh2[t])) : NaN;
  const e2 = isFinite(t2) && isFinite(rh2) ? rh2 * ledEs(t2 - 273.15) : NaN, q2 = isFinite(e2) ? 0.622 * e2 / (ps / 100 - 0.378 * e2) : 0;
  const tvS = (isFinite(t2) ? t2 : D.T[t * D.nk + D.nk - 1]) * (1 + 0.608 * q2);
  const pt = [];
  if (isFinite(e2)) { const p = ps * Math.exp(-G0 * 2 / (RD * tvS)); pt.push({ z: 2, p, T: t2, e: e2, q: q2, diag: true }); }
  let zf = 0, pf = ps, tvf = tvS;
  for (let k = EXP_NIV - 1; k >= D.kTop; k--) {
    const j = t * D.nk + (k - D.kTop), T = D.T[j], q = D.q ? D.q[j] : 0; if (!isFinite(T)) continue;
    const p = D.ab.ap[k] + D.ab.b[k] * ps, tv = T * (1 + 0.608 * q), z = zf + RD / G0 * (tv + tvf) / 2 * Math.log(pf / p);
    pt.push({ z, p, T, q, e: q * (p / 100) / (0.622 + 0.378 * q), niv: k }); zf = z; pf = p; tvf = tv;
  }
  for (const a of pt) { const P = a.p / 100; a.N = 77.6 * P / a.T + 3.73e5 * a.e / (a.T * a.T); a.M = a.N + 0.157 * a.z;
    a.Td = a.e > 0 ? (243.12 * Math.log(a.e / 6.112)) / (17.62 - Math.log(a.e / 6.112)) : NaN; a.FL = ledFL(a.p); }
  // 28/11: hav/land (SFX_SST saknas over land), yttemperatur, vind 10 m och avdunstningsskiktet (ur lagsta modellnivan)
  const sst = D.sst ? D.sst[t] : NaN, hav = sst > 250 && sst < 320, ts0 = D.ts0 ? D.ts0[t] : NaN, ws = D.ws ? D.ws[t] : NaN;
  const lv = pt.find(a => !a.diag), avd = hav && lv ? ledAvd(sst, ps, lv.T, lv.q, lv.p, lv.z, ws) : null;
  return { ps, pt, hav, sst: hav ? sst : NaN, ts: hav ? sst : ts0, ws, avd, harYta: !!D.sst };
}
// skikten for vald uppsattning punkter (med eller utan 2 m)
function ledSkikt(pr, med2) {
  const pt = med2 ? pr.pt : pr.pt.filter(a => !a.diag), sk = [];
  for (let i = 0; i + 1 < pt.length; i++) {
    const a = pt[i], b = pt[i + 1], dz = b.z - a.z; if (!(dz > 0)) continue;
    const Tm = (a.T + b.T) / 2, Pm = (a.p + b.p) / 200, em = (a.e + b.e) / 2;
    const dNdT = -77.6 * Pm / (Tm * Tm) - 2 * 3.73e5 * em / (Tm * Tm * Tm), dNdP = 77.6 / Tm, dNde = 3.73e5 / (Tm * Tm);
    const g = (b.N - a.N) / dz * 1000, gT = (dNdT * (b.T - a.T) + dNdP * (b.p - a.p) / 100) / dz * 1000, gQ = dNde * (b.e - a.e) / dz * 1000;
    sk.push({ z0: a.z, z1: b.z, g, gT, gQ, dM: g + 157, diag: !!(a.diag || b.diag), r: a.diag || b.diag ? null : ledRi(a, b) });
  }
  return { pt, sk };
}
// ledskikt: trappinglagrets topp/bas, ledskiktets bas (dar M = M i toppen), styrka och typ
function ledLedskikt(P) {
  const { pt, sk } = P, ut = [];
  for (let i = 0; i < sk.length; i++) {
    if (!(sk[i].dM < 0) || (i + 1 < sk.length && sk[i + 1].dM < 0)) continue;   // i = oversta skiktet med dM < 0
    let b = i; while (b > 0 && sk[b - 1].dM < 0) b--;
    const topp = pt[i + 1], tb = pt[b], Mt = topp.M;
    let bas = 0, ytb = true;
    for (let j = b; j > 0; j--) { if (pt[j - 1].M <= Mt) { const a = pt[j - 1], c = pt[j]; bas = a.z + (c.z - a.z) * (Mt - a.M) / (c.M - a.M); ytb = false; break; } }
    const typ = b === 0 ? "Ytledskikt" : ytb ? "Ytbaserat" : "Upplyft";
    const dM = tb.M - Mt, d = topp.z - bas, rIn = sk.slice(b, i + 1).map(x => x.r).filter(Boolean);
    ut.push({ typ, tz0: tb.z, tz1: topp.z, bas, topp: topp.z, dM, d, diag: sk[b].diag && b === 0 && i === 0, FL: topp.FL, f: ledFmin(d, dM),
      rTopp: i + 1 < sk.length ? sk[i + 1].r : null, rMin: rIn.length ? rIn.reduce((x, y) => y.ri < x.ri ? y : x) : null });   // 28/11: frekvens + Ri
  }
  return ut;
}
function ledBerakna(D) { D.prof = []; for (let t = 0; t < D.nt; t++) D.prof.push(ledProfil(D, t)); if (D.u) ledVindIn(D); }
// 28/11: VIND pa modellnivaerna fran lagsta nivan upp till zoomens topp (lite marginal), alla timmar, i 12 h-bitar.
// Hamtas efter T/q och igen (bara om det behovs) nar man zoomar hogre an det som finns.
async function ledHamtaVind(D, kW, sig) {
  // 18/12: vc-punkt -> vinden ocksa ur vc-filen (samma gitterriktade komponenter som i hela modellytan, kontrollerat)
  const yx = D.vc ? "[0][" + D.vc.i + "]" : "[" + D.iy + "][" + D.ix + "]", kk = "[" + kW + ":" + (EXP_NIV - 1) + "]", nkW = EXP_NIV - kW, fil = (D.vc ? VC_FIL : FIL)(D.dtg);
  const bitar = []; for (let a = 0; a < D.nt; a += 12) bitar.push([a, Math.min(D.nt - 1, a + 11)]);
  const delar = await Promise.all(bitar.map(async ([a, b]) => { const tt = "[" + a + ":" + b + "]", fr = "x_wind_ml" + tt + kk + yx + ",y_wind_ml" + tt + kk + yx;
    let res = await hamta(BAS + fil + ".ascii?" + enc(fr), true, false, 0, sig); if (res.st !== 200) res = await hamta(BAS + fil + ".ascii?" + enc(fr), true, false, 0, sig);
    if (res.st !== 200) throw new Error("vind svar " + res.st); const d = tolka(res.txt); if (!d.x_wind_ml || !d.y_wind_ml) throw new Error("vind saknas"); return d; }));
  const u = [], v = []; for (const d of delar) { for (const x of d.x_wind_ml) u.push(x); for (const x of d.y_wind_ml) v.push(x); }
  if (u.length < D.nt * nkW) throw new Error("för få vindvärden");
  D.u = Float64Array.from(u); D.v = Float64Array.from(v); D.kW = kW; ledVindIn(D);
}
// vinden (gitterriktad, m/s) in i profilernas punkter + bulk-Ri mellan ytan och lagsta nivan
function ledVindIn(D) {
  const nkW = EXP_NIV - D.kW;
  for (let t = 0; t < D.nt; t++) { const pr = D.prof[t]; if (!pr) continue;
    for (const a of pr.pt) { if (a.diag || a.niv === undefined || a.niv < D.kW) continue; const j = t * nkW + (a.niv - D.kW); a.u = D.u[j]; a.v = D.v[j]; }
    const L = pr.pt.find(a => !a.diag && isFinite(a.u)); pr.rMark = null;
    if (L && isFinite(pr.ts)) { const qs = pr.hav ? 0.98 * 0.622 * ledEs(pr.ts - 273.15) / (pr.ps / 100 - 0.378 * ledEs(pr.ts - 273.15)) : L.q;
      const th0 = pr.ts * (1 + 0.608 * qs), thL = L.T * (1 + 0.608 * L.q) * Math.pow(pr.ps / L.p, 0.2857), U2 = Math.max(0.25, L.u * L.u + L.v * L.v);
      pr.rMark = { ri: G0 * L.z * (thL - th0) / ((thL + th0) / 2 * U2), skj: Math.sqrt(U2) / L.z * 100, z: L.z }; }
  }
}
// vilken niva behovs for zoomens topp (vald timmes profil, 30 % + 150 m marginal)
function ledVindNiva(D) {
  const pr = D.prof[LED.t] || D.prof.find(Boolean); if (!pr) return EXP_NIV - 1; const zMax = LED.z1 * 1.3 + 150;
  let k = EXP_NIV - 1; for (const a of pr.pt) { if (a.diag || a.niv === undefined) continue; k = a.niv; if (a.z > zMax) break; }
  return Math.max(D.kTop, k);
}
let ledVindTimer = 0;
function ledVindKoll() {
  clearTimeout(ledVindTimer); ledVindTimer = setTimeout(async () => { const D = LED.data; if (!D || lage !== "led") return;
    const kW = ledVindNiva(D); if (D.kW !== undefined && D.kW <= kW) return; if (D.vindPagar) return; D.vindPagar = true;
    const e = $("ledVindStatus"); if (e) e.textContent = "· hämtar vind …";
    try { await ledHamtaVind(D, kW, LED.avbryt ? LED.avbryt.signal : null); if (LED.data === D) { if (e) e.textContent = "· vind till ca " + Math.round(D.prof[LED.t] ? (D.prof[LED.t].pt.find(a => a.niv === kW) || {}).z || 0 : 0) + " m"; ledRitaSnart(); } }
    catch (err) { if (e) e.textContent = "· vind kunde inte hämtas (" + err.message + ")"; }
    finally { D.vindPagar = false; } }, 700);
}

// ---------------- geometri och axlar (gemensamma for alla diagram) ----------------
function ledY(G, z) { return G.yB - (z - LED.z0) / (LED.z1 - LED.z0) * (G.yB - G.yT); }
function ledZ(G, y) { return LED.z0 + (G.yB - y) / (G.yB - G.yT) * (LED.z1 - LED.z0); }
const ledStegM = sp => { for (const s of [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000]) if (sp / s <= 9) return s; return 5000; };
const ledStegFL = sp => { for (const s of [1, 2, 5, 10, 20, 25, 50, 100]) if (sp / s <= 9) return s; return 200; };
const ledFarg = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || "#888";
// hojdaxlar: meter over modellens mark till vanster, FL (ur vald timmes tryck) till hoger
function ledAxlar(S, G, pr) {
  const fg = ledFarg("--fg"), dim = ledFarg("--dim"), grid = ledFarg("--grid");
  const sm = ledStegM(LED.z1 - LED.z0);
  for (let z = Math.ceil(LED.z0 / sm) * sm; z <= LED.z1; z += sm) { const y = ledY(G, z);
    S.appendChild(el("line", { x1: G.xL, x2: G.xR, y1: y, y2: y, stroke: grid, "stroke-width": 0.5 }));
    S.appendChild(el("text", { x: G.xL - 4, y: y + 3, "font-size": 10, "text-anchor": "end", fill: dim }, String(Math.round(z)))); }
  S.appendChild(el("text", { x: 2, y: G.yT - 10, "font-size": 9.5, fill: dim }, "m ö. mark"));
  if (pr && pr.pt.length > 1) {   // FL: hojden dar FL-vardet nas, interpolerat langs profilen
    const P = pr.pt, fl0 = ledFL(pr.ps), zFL = f => { if (f <= fl0) return 0; for (let i = 0; i + 1 < P.length; i++) if (P[i + 1].FL >= f) { const a = P[i], b = P[i + 1]; return a.z + (b.z - a.z) * (f - a.FL) / (b.FL - a.FL || 1); }
      return NaN; };
    const top = P[P.length - 1];
    const f0 = Math.max(fl0, interpFL(P, LED.z0, pr.ps)), f1 = Math.min(top.FL, interpFL(P, LED.z1, pr.ps)), st = ledStegFL(f1 - f0);
    for (let f = Math.ceil(f0 / st) * st; f <= f1; f += st) { const z = zFL(f); if (!isFinite(z)) continue; const y = ledY(G, z);
      S.appendChild(el("line", { x1: G.xR, x2: G.xR + 4, y1: y, y2: y, stroke: dim }));
      S.appendChild(el("text", { x: G.xR + 6, y: y + 3, "font-size": 10, fill: dim }, "FL" + String(Math.round(f)).padStart(3, "0"))); }
  }
  S.appendChild(el("line", { x1: G.xL, x2: G.xL, y1: G.yT, y2: G.yB, stroke: fg })); S.appendChild(el("line", { x1: G.xR, x2: G.xR, y1: G.yT, y2: G.yB, stroke: fg }));
  S.appendChild(el("line", { x1: G.xL, x2: G.xR, y1: G.yB, y2: G.yB, stroke: fg }));
}
function interpFL(P, z, ps) { if (z <= 0) return ledFL(ps); for (let i = 0; i + 1 < P.length; i++) if (P[i + 1].z >= z) { const a = P[i], b = P[i + 1]; return a.FL + (b.FL - a.FL) * (z - a.z) / (b.z - a.z || 1); } return P[P.length - 1].FL; }
function ledKlipp(S, G, id) {   // klipp ritningen till plottytan
  const defs = el("defs"), cp = el("clipPath", { id }); cp.appendChild(el("rect", { x: G.xL, y: G.yT, width: G.xR - G.xL, height: G.yB - G.yT })); defs.appendChild(cp); S.appendChild(defs);
  const g = el("g", { "clip-path": "url(#" + id + ")" }); S.appendChild(g); return g;
}

// ---------------- tid-hojd ----------------
function ledRitaTH(svgId, falt, rubrik) {
  const S = $(svgId), D = LED.data; if (!S || !D) return; S.textContent = "";
  const W = 900, H = 300, G = { xL: 58, xR: W - 54, yT: 20, yB: H - 30 }; S.setAttribute("viewBox", "0 0 " + W + " " + H); S._G = G; S._typ = "th";
  const tA = LED.tA, tB = LED.tB, xT = t => G.xL + (t - tA + 0.5) / (tB - tA + 1) * (G.xR - G.xL), bw = (G.xR - G.xL) / (tB - tA + 1);
  S._xT = xT; S._tFranX = x => tA - 0.5 + (x - G.xL) / (G.xR - G.xL) * (tB - tA + 1);
  ledAxlar(S, G, D.prof[LED.t]);
  const g = ledKlipp(S, G, "klip" + svgId);
  if (LED.ri && svgId === "ledTH") { const defs = S.querySelector("defs");
    for (const [id, st, w] of [["ledRiG", 7, 0.9], ["ledRiT", 4, 1.1]]) { const pt = el("pattern", { id, width: st, height: st, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
      pt.appendChild(el("line", { x1: 0, x2: 0, y1: 0, y2: st, stroke: "#111", "stroke-width": w, opacity: 0.55 })); defs.appendChild(pt); } }
  for (let t = Math.max(0, Math.floor(tA)); t <= Math.min(D.nt - 1, Math.ceil(tB)); t++) {
    const pr = D.prof[t]; if (!pr) continue; const P = ledSkikt(pr, LED.med2), x0 = xT(t) - bw / 2;
    for (const s of P.sk) { if (s.z1 < LED.z0 || s.z0 > LED.z1) continue; const k = ledKlass(s[falt]); if (!k[1]) continue;
      const y1 = ledY(G, s.z1), y0 = ledY(G, s.z0);
      g.appendChild(el("rect", { x: x0, y: y1, width: bw + 0.3, height: Math.max(0.5, y0 - y1), fill: k[1], opacity: s.diag ? 0.45 : 0.9 })); }
    if (falt === "g") for (let i = 0; i + 1 < P.sk.length; i++) {   // skarp linje dar dM/dz byter tecken (pa nivan)
      if ((P.sk[i].dM < 0) === (P.sk[i + 1].dM < 0)) continue; const y = ledY(G, P.sk[i].z1);
      g.appendChild(el("line", { x1: x0, x2: x0 + bw, y1: y, y2: y, stroke: "#000", "stroke-width": 2 })); }
    if (falt === "g" && P.sk.length && P.sk[0].dM < 0) { const y = ledY(G, P.sk[0].z0); g.appendChild(el("line", { x1: x0, x2: x0 + bw, y1: y, y2: y, stroke: "#000", "stroke-width": 2, "stroke-dasharray": "3 2" })); }
    // 28/11: turbulens - skikt med Ri < 0,25 snedstreckade (tatare nar Ri < 0)
    if (LED.ri) for (const s of P.sk) { if (!s.r || s.r.ri >= 0.25 || s.z1 < LED.z0 || s.z0 > LED.z1) continue; const y1 = ledY(G, s.z1), y0 = ledY(G, s.z0);
      g.appendChild(el("rect", { x: x0, y: y1, width: bw + 0.3, height: Math.max(0.5, y0 - y1), fill: s.r.ri < 0 ? "url(#ledRiT)" : "url(#ledRiG)" })); }
    if (LED.ri && pr.rMark && pr.rMark.ri < 0.25) { const y1 = ledY(G, pr.rMark.z), y0 = ledY(G, 0); g.appendChild(el("rect", { x: x0, y: y1, width: bw + 0.3, height: Math.max(0.5, y0 - y1), fill: pr.rMark.ri < 0 ? "url(#ledRiT)" : "url(#ledRiG)" })); }
    // 28/11: avdunstningsskiktets hojd (ytskiktsmodellen, bara hav) som turkos steg
    if (LED.avd && pr.avd && pr.avd.h > 0) { const y = ledY(G, pr.avd.h), y0 = ledY(G, 0);
      g.appendChild(el("rect", { x: x0, y, width: bw + 0.3, height: Math.max(0.5, y0 - y), fill: "#0d9488", opacity: 0.25 }));
      g.appendChild(el("line", { x1: x0, x2: x0 + bw, y1: y, y2: y, stroke: "#0d9488", "stroke-width": 2 })); }
  }
  // tidsaxel
  const dim = ledFarg("--dim"), st = (tB - tA) > 40 ? 6 : (tB - tA) > 16 ? 3 : 1;
  for (let t = Math.ceil(tA); t <= tB; t++) { if (t < 0 || t >= D.nt) continue; const dd = new Date(M0F.t0 + t * 3600e3), h = dd.getUTCHours(); if (h % st) continue;
    S.appendChild(el("line", { x1: xT(t), x2: xT(t), y1: G.yB, y2: G.yB + 4, stroke: dim }));
    S.appendChild(el("text", { x: xT(t), y: G.yB + 15, "font-size": 10, "text-anchor": "middle", fill: h === 0 ? ledFarg("--fg") : dim, "font-weight": h === 0 ? 700 : 400 }, h === 0 ? VECKODAG[dd.getUTCDay()] + " " + dd.getUTCDate() : p2(h))); }
  // vald timme
  if (LED.t >= tA - 0.5 && LED.t <= tB + 0.5) S.appendChild(el("rect", { x: xT(LED.t) - bw / 2, y: G.yT, width: bw, height: G.yB - G.yT, fill: "none", stroke: "#2563eb", "stroke-width": 1.6 }));
  S.appendChild(el("text", { x: G.xL + 60, y: 13, "font-size": 11.5, "font-weight": 700, fill: ledFarg("--fg") }, rubrik));
}

// ---------------- profilen (termodynamik + gradient) ----------------
function ledRitaProfil() {
  const D = LED.data, S = $("ledProfSvg"), S2 = $("ledGradSvg"); if (!D || !S) return;
  const pr = D.prof[LED.t]; S.textContent = ""; S2.textContent = "";
  const bredvid = LED.bredvid; $("ledGradRam").hidden = !bredvid; $("ledGradRam").parentElement.classList.toggle("en", !bredvid);
  if (!pr) { S.appendChild(el("text", { x: 20, y: 30 }, "Timmen saknas.")); return; }
  const P = ledSkikt(pr, LED.med2), L = ledLedskikt(P), dim = ledFarg("--dim"), avd = LED.avd ? pr.avd : null;
  // --- termodynamiskt diagram (T och Td mot hojd), rakt eller Skew-T (28/11) ---
  const W = 440, H = 420, G = { xL: 58, xR: W - 54, yT: 22, yB: H - 32 }; S.setAttribute("viewBox", "0 0 " + W + " " + H); S._G = G; S._typ = "prof";
  const syns = P.pt.filter(a => a.z >= LED.z0 - 1 && a.z <= LED.z1 + 1), bas = syns.length ? syns : P.pt;
  // Skew-T i hojdkoordinater: x = T-skala + (yB - y) (45 grader), sa att zoomen i hojd foljer de andra diagrammen
  // Skew-T i hojdkoordinater: isotermerna lutar 7 °C per km at hoger (standardatmosfaren star nastan lodratt), fran zoomens botten
  const SKEW_K = 7, skew = LED.skew; let sx = 1; const sk = y => skew ? sx * SKEW_K * (ledZ(G, y) - LED.z0) / 1000 : 0;
  let tmin, tmax;
  { let lo = 1e9, hi = -1e9; for (const a of bas) { lo = Math.min(lo, a.T - 273.15, isFinite(a.Td) ? a.Td : 1e9); hi = Math.max(hi, a.T - 273.15); }
    if (!skew) { tmin = Math.floor((lo - 2) / 5) * 5; tmax = Math.ceil((hi + 2) / 5) * 5; if (tmax - tmin < 10) tmax = tmin + 10; sx = (G.xR - G.xL) / (tmax - tmin); }
    else { let a0 = 1e9, a1 = -1e9;
      for (const a of bas) { const u = c => c + SKEW_K * (a.z - LED.z0) / 1000; a0 = Math.min(a0, u(a.T - 273.15), isFinite(a.Td) ? u(a.Td) : 1e9); a1 = Math.max(a1, u(a.T - 273.15)); }
      tmin = Math.floor(a0 - 2); tmax = Math.max(tmin + 15, Math.ceil(a1 + 3)); sx = (G.xR - G.xL) / (tmax - tmin); } }
  const xT = (c, y) => G.xL + (c - tmin) * sx + sk(y);
  ledAxlar(S, G, pr);
  const g = ledKlipp(S, G, "klipLedProf");
  if (!skew) for (const s of P.sk) { const k = ledKlass(s.g); if (!k[1]) continue; const y1 = ledY(G, s.z1), y0 = ledY(G, s.z0);   // 28/11: alltid farg (knappen Som farg borttagen)
    g.appendChild(el("rect", { x: G.xL, y: y1, width: G.xR - G.xL, height: Math.max(0.5, y0 - y1), fill: k[1], opacity: s.diag ? 0.3 : 0.55 })); }
  else for (const d of L) {   // Skew-T: ledskikten som lila band (hela ledskiktet ljust, trappingskiktet morkare)
    const y1 = ledY(G, d.topp), y0 = ledY(G, d.bas), t1 = ledY(G, d.tz1), t0 = ledY(G, d.tz0);
    g.appendChild(el("rect", { x: G.xL, y: y1, width: G.xR - G.xL, height: Math.max(0.5, y0 - y1), fill: "#7c3aed", opacity: 0.12 }));
    g.appendChild(el("rect", { x: G.xL, y: t1, width: G.xR - G.xL, height: Math.max(0.5, t0 - t1), fill: "#7c3aed", opacity: 0.2 })); }
  if (avd && avd.h > 0) { const y = ledY(G, avd.h); g.appendChild(el("rect", { x: G.xL, y, width: G.xR - G.xL, height: Math.max(0.5, ledY(G, 0) - y), fill: "#0d9488", opacity: 0.18 })); }
  for (let i = 0; i + 1 < P.sk.length; i++) { if ((P.sk[i].dM < 0) === (P.sk[i + 1].dM < 0)) continue; const y = ledY(G, P.sk[i].z1);
    g.appendChild(el("line", { x1: G.xL, x2: G.xR, y1: y, y2: y, stroke: skew ? "#7c3aed" : "#000", "stroke-width": skew ? 1.2 : 2 })); }
  // hjalplinjer: isotermer (snett i Skew-T), torradiabater och blandningskvot (bara Skew-T) - trycket ur profilen
  const pz = z => { const Q = P.pt; if (z <= Q[0].z) return Q[0].p * Math.exp(-G0 * (z - Q[0].z) / (RD * Q[0].T));
    for (let i = 0; i + 1 < Q.length; i++) if (Q[i + 1].z >= z) { const a = Q[i], b = Q[i + 1]; return a.p * Math.pow(b.p / a.p, (z - a.z) / (b.z - a.z || 1)); }
    const a = Q[Q.length - 1]; return a.p * Math.exp(-G0 * (z - a.z) / (RD * a.T)); };
  const yS = []; for (let i = 0; i <= 24; i++) yS.push(G.yB - (G.yB - G.yT) * i / 24);
  const kurva = (f, attr) => { let d = ""; for (const y of yS) { const c = f(ledZ(G, y), y); if (!isFinite(c)) continue; d += (d ? "L" : "M") + xT(c, y).toFixed(1) + " " + y.toFixed(1); } if (d) g.appendChild(el("path", { d, fill: "none", ...attr })); };
  const iSt = (tmax - tmin) > 30 ? 10 : 5;
  for (let c = Math.floor((tmin - (skew ? SKEW_K * (LED.z1 - LED.z0) / 1000 : 0)) / iSt) * iSt; c <= tmax; c += iSt) {
    g.appendChild(el("line", { x1: xT(c, G.yB), x2: xT(c, G.yT), y1: G.yB, y2: G.yT, stroke: c === 0 ? "#2563eb" : skew ? "#7f1d1d" : ledFarg("--grid"), "stroke-width": c === 0 ? 0.9 : 0.4, opacity: skew && c !== 0 ? 0.45 : 1 }));
    if (c >= tmin) S.appendChild(el("text", { x: xT(c, G.yB), y: G.yB + 14, "font-size": 10, "text-anchor": "middle", fill: c < 0 ? "#2563eb" : c > 0 ? "#dc2626" : dim }, String(c).replace("-", "−"))); }
  if (skew) {
    const th0 = Math.floor((P.pt[0].T * Math.pow(1e5 / P.pt[0].p, 0.2857) - 15) / 2) * 2;
    for (let th = th0; th < th0 + 60; th += 2) kurva(z => th * Math.pow(pz(z) / 1e5, 0.2857) - 273.15, { stroke: "#a16207", "stroke-width": 0.55, opacity: 0.45 });
    for (const w of [1, 2, 3, 4, 5, 6, 8, 10, 12]) kurva(z => { const p = pz(z) / 100, e = w * p / (622 + w), l = Math.log(e / 6.112); return 243.12 * l / (17.62 - l); }, { stroke: "#6b8e5a", "stroke-width": 0.6, "stroke-dasharray": "4 3", opacity: 0.8 });
  }
  S.appendChild(el("text", { x: (G.xL + G.xR) / 2, y: H - 4, "font-size": 10, "text-anchor": "middle", fill: dim }, skew ? "Skew-T (isotermer lutar 7 °C/km) – röd T, grön Td, lila = ledskikt, turkos = avdunstning" : "°C – röd T, grön Td"));
  const linje = (f, farg, streck, w) => { let d = "", d2 = "";
    for (const a of P.pt) { const v = f(a); if (!isFinite(v)) continue; const y = ledY(G, a.z), s_ = xT(v, y).toFixed(1) + " " + y.toFixed(1); if (a.diag) d2 = "M" + s_; else { if (d2 && !d) d2 += "L" + s_; d += (d ? "L" : "M") + s_; } }
    g.appendChild(el("path", { d, fill: "none", stroke: farg, "stroke-width": w, "stroke-dasharray": streck || null }));
    if (d2.includes("L")) g.appendChild(el("path", { d: d2, fill: "none", stroke: farg, "stroke-width": w, "stroke-dasharray": "2 3", opacity: 0.6 })); };
  linje(a => a.T - 273.15, "#dc2626", null, 2); linje(a => a.Td, "#16a34a", "6 3", 1.8);
  for (const a of P.pt) if (a.z >= LED.z0 && a.z <= LED.z1) { const y = ledY(G, a.z); g.appendChild(el("circle", { cx: xT(a.T - 273.15, y), cy: y, r: a.diag ? 2.6 : 1.4, fill: a.diag ? "#fff" : "#dc2626", stroke: "#dc2626", "stroke-width": a.diag ? 1 : 0 })); }
  // avdunstningsskiktets T/Td-profil (ytskiktsmodellen) under lagsta nivan, turkos
  if (avd) { const lv = P.pt.find(a => !a.diag), zMax = lv ? lv.z : 12; let dT = "", dD = "";
    for (const q of avd.prof) { if (q.z > zMax) break; const y = ledY(G, q.z); if (y > G.yB + 1) continue; const td = q.e > 0 ? 243.12 * Math.log(q.e / 6.112) / (17.62 - Math.log(q.e / 6.112)) : NaN;
      dT += (dT ? "L" : "M") + xT(q.T - 273.15, y).toFixed(1) + " " + y.toFixed(1); if (isFinite(td)) dD += (dD ? "L" : "M") + xT(td, y).toFixed(1) + " " + y.toFixed(1); }
    if (dT) g.appendChild(el("path", { d: dT, fill: "none", stroke: "#0d9488", "stroke-width": 1.6 })); if (dD) g.appendChild(el("path", { d: dD, fill: "none", stroke: "#0d9488", "stroke-width": 1.3, "stroke-dasharray": "4 2" })); }
  // vindflaggor till hoger (Skew-T), glesade sa att de inte krockar
  if (skew && typeof vindflagga === "function") { const lon = isFinite(D.glon) ? D.glon : LED.lon, th = LCC.n * (lon - 15) * LCC.rad, c = Math.cos(th), sn = Math.sin(th); let senY = 1e9;
    for (const a of P.pt) { if (!isFinite(a.u) || a.z < LED.z0 || a.z > LED.z1) continue; const y = ledY(G, a.z); if (senY - y < 15) continue; senY = y;
      const ue = a.u * c + a.v * sn, ve = -a.u * sn + a.v * c; vindflagga(S, G.xR - 16, y, (Math.atan2(-ue, -ve) * 180 / Math.PI + 360) % 360, Math.hypot(ue, ve) * KT, "#1f2937"); }
    if (!P.pt.some(a => isFinite(a.u))) S.appendChild(el("text", { x: G.xR - 4, y: G.yT + 12, "font-size": 9.5, "text-anchor": "end", fill: dim }, "vind hämtas …")); }
  // tipsrader per skikt
  for (const s of P.sk) { if (s.z1 < LED.z0 || s.z0 > LED.z1) continue; const y1 = ledY(G, s.z1), y0 = ledY(G, s.z0);
    const r = el("rect", { x: G.xL, y: y1, width: G.xR - G.xL, height: Math.max(1, y0 - y1), fill: "transparent" }), ti = el("title");
    ti.textContent = ledTipsSkikt(s); r.appendChild(ti); g.appendChild(r); }
  S.appendChild(el("text", { x: G.xR, y: 12, "font-size": 11.5, "font-weight": 700, "text-anchor": "end", fill: ledFarg("--fg") }, ledTidText(LED.t)));
  // --- gradient + M bredvid ---
  if (bredvid) {
    const W2 = 380; S2.setAttribute("viewBox", "0 0 " + W2 + " " + H); const G2 = { xL: 14, xR: W2 - 54, yT: 22, yB: H - 32 }; S2._G = G2; S2._typ = "prof";
    const gMin = -400, gMax = 100, xG = v => G2.xL + (Math.max(gMin, Math.min(gMax, v)) - gMin) / (gMax - gMin) * (G2.xR - G2.xL);
    ledAxlar(S2, G2, pr); [...S2.querySelectorAll("text")].forEach(t => { if (+t.getAttribute("x") < G2.xL) t.remove(); });   // meter star redan till vanster om termodiagrammet
    const g2 = ledKlipp(S2, G2, "klipLedGrad");
    for (const k of [[-1e9, -157, "#f87171"], [-157, -79, "#fcd34d"], [0, 1e9, "#93c5fd"]]) g2.appendChild(el("rect", { x: xG(k[0]), y: G2.yT, width: xG(k[1]) - xG(k[0]), height: G2.yB - G2.yT, fill: k[2], opacity: 0.25 }));
    for (const v of [-300, -157, -79, 0]) { g2.appendChild(el("line", { x1: xG(v), x2: xG(v), y1: G2.yT, y2: G2.yB, stroke: v === 0 || v === -157 ? "#444" : ledFarg("--grid"), "stroke-width": 0.8 }));
      S2.appendChild(el("text", { x: xG(v), y: G2.yB + 14, "font-size": 9.5, "text-anchor": "middle", fill: dim }, String(v).replace("-", "−"))); }
    S2.appendChild(el("text", { x: (G2.xL + G2.xR) / 2, y: H - 4, "font-size": 10, "text-anchor": "middle", fill: dim }, "dN/dz N/km (−157 = dM/dz 0)"));
    const steg = (f, farg, w, op) => { let d = ""; for (const s of P.sk) { const x = xG(f(s)).toFixed(1); d += (d ? "L" : "M") + x + " " + ledY(G2, s.z0).toFixed(1) + "L" + x + " " + ledY(G2, s.z1).toFixed(1); }
      g2.appendChild(el("path", { d, fill: "none", stroke: farg, "stroke-width": w, opacity: op || 1 })); };
    if (LED.komp === "tq") { steg(s => s.gT, "#dc2626", 1.4); steg(s => s.gQ, "#2563eb", 1.4); }
    steg(s => s.g, "#111", 2);
    // M-kurvan (egen skala over synliga punkter, inkl. avdunstningsskiktets profil)
    const avdP = avd ? avd.prof.filter(q => q.z < (P.pt.find(a => !a.diag) || { z: 12 }).z) : [];
    const syn = P.pt.filter(a => a.z >= LED.z0 && a.z <= LED.z1).concat(avdP.filter(q => q.z >= LED.z0 && q.z <= LED.z1));
    if (syn.length > 1) { let m0 = 1e9, m1 = -1e9; for (const a of syn) { m0 = Math.min(m0, a.M); m1 = Math.max(m1, a.M); }
      const xM = m => G2.xL + 6 + (m - m0) / (m1 - m0 || 1) * (G2.xR - G2.xL - 12); let d = ""; for (const a of P.pt) d += (d ? "L" : "M") + xM(a.M).toFixed(1) + " " + ledY(G2, a.z).toFixed(1);
      g2.appendChild(el("path", { d, fill: "none", stroke: "#7c3aed", "stroke-width": 1.4, "stroke-dasharray": "5 2" }));
      if (avdP.length) { let da = ""; for (const q of avdP) da += (da ? "L" : "M") + xM(q.M).toFixed(1) + " " + ledY(G2, q.z).toFixed(1); g2.appendChild(el("path", { d: da, fill: "none", stroke: "#0d9488", "stroke-width": 1.6 })); }
      // 28/11: lodrat linje i M-kurvan fran ledskiktets topp ner till basen (eller marken) = det fangande skiktet
      for (const dd of L) { const tp = P.pt.find(a => a.z === dd.topp); if (!tp) continue; const x = xM(tp.M);
        const y1 = ledY(G2, dd.topp), y0 = ledY(G2, dd.bas); g2.appendChild(el("line", { x1: x, x2: x, y1, y2: y0, stroke: "#7c3aed", "stroke-width": 2.2 }));
        g2.appendChild(el("line", { x1: x - 5, x2: x + 5, y1: y0, y2: y0, stroke: "#7c3aed", "stroke-width": 2.2 })); }
      if (avd && avd.h > 0) { const mA = avd.prof.reduce((a, q) => q.M < a.M ? q : a), x = xM(mA.M), y1 = ledY(G2, avd.h), y0 = ledY(G2, 0);
        g2.appendChild(el("line", { x1: x, x2: x, y1, y2: y0, stroke: "#0d9488", "stroke-width": 2.2 })); }
      S2.appendChild(el("text", { x: G2.xL + 2, y: 14, "font-size": 9.5, fill: "#7c3aed" }, "Lila streckad = M (vänster " + Math.round(m0) + ", höger " + Math.round(m1) + ")" + (avdP.length ? " · turkos = ytskiktsmodellen" : ""))); }
    // 28/11: text per ledskikt vid toppen: typ, hojd m + FL, dM, lagsta fangade frekvens och band
    let senY = -1e9;
    for (const dd of L.slice().sort((a, b) => b.topp - a.topp)) { if (dd.topp < LED.z0 || dd.bas > LED.z1) continue; let y = Math.max(G2.yT + 10, ledY(G2, dd.topp) - 4); if (y - senY < 24) y = senY + 24; senY = y;
      const t1 = dd.typ + " " + Math.round(dd.bas) + "–" + Math.round(dd.topp) + " m (FL" + String(Math.round(dd.FL)).padStart(3, "0") + ") ΔM " + ledKomma(dd.dM, 1), t2 = LED_FREKV ? "≳ " + ledFText(dd.f) + " (" + ledBand(dd.f) + ")" : "";
      for (const [t, dy, fw] of [[t1, 0, 700], [t2, 11, 400]].filter(x => x[0])) { S2.appendChild(el("text", { x: G2.xR - 3, y: y + dy, "font-size": 9.5, "font-weight": fw, "text-anchor": "end", fill: "#fff", stroke: "#fff", "stroke-width": 3 }, t));
        S2.appendChild(el("text", { x: G2.xR - 3, y: y + dy, "font-size": 9.5, "font-weight": fw, "text-anchor": "end", fill: "#5b21b6" }, t)); } }
    if (avd && avd.h > 0 && avd.h >= LED.z0 && avd.h <= LED.z1) { const y = Math.min(G2.yB - 14, ledY(G2, avd.h) - 4), t = "Avdunstning " + ledKomma(avd.h, 1) + " m" + (LED_FREKV ? " ≳ " + ledFText(avd.f) + " (" + ledBand(avd.f) + ")" : "");
      S2.appendChild(el("text", { x: G2.xR - 3, y, "font-size": 9.5, "text-anchor": "end", fill: "#fff", stroke: "#fff", "stroke-width": 3 }, t)); S2.appendChild(el("text", { x: G2.xR - 3, y, "font-size": 9.5, "text-anchor": "end", fill: "#0f766e", "font-weight": 700 }, t)); }
    for (const s of P.sk) { if (s.z1 < LED.z0 || s.z0 > LED.z1) continue; const y1 = ledY(G2, s.z1), y0 = ledY(G2, s.z0);
      const r = el("rect", { x: G2.xL, y: y1, width: G2.xR - G2.xL, height: Math.max(1, y0 - y1), fill: "transparent" }), ti = el("title"); ti.textContent = ledTipsSkikt(s); r.appendChild(ti); g2.appendChild(r); }
  }
  // --- ledskikten i text ---
  const lt = $("ledLista"), rad = [];
  if (pr.harYta && !pr.hav) rad.push("<p class='ledland'><b>Landpunkt.</b> Ledskikt över land är sällan intressant – avdunstningsskiktet räknas bara över hav.</p>");
  if (L.length) rad.push("<b>Ledskikt " + ledTidText(LED.t) + ":</b><ul>" + L.map(d => "<li><b>" + d.typ + "</b>: bas " + Math.round(d.bas) + " m, topp " + Math.round(d.topp) + " m (FL" + String(Math.round(d.FL)).padStart(3, "0") + "), tjocklek " + Math.round(d.d) +
    " m, styrka ΔM " + ledKomma(d.dM, 1) + (LED_FREKV ? " – <b>" + ledFangar(d.f) + "</b>" : "") + (d.diag ? " <span class='dim'>(bara mellan 2 m och lägsta nivån – diagnostiskt, osäkert)</span>" : "") +
    (d.rMin || d.rTopp ? "<br><span class='dim'>" + (d.rMin ? "I skiktet: " + ledRiText(d.rMin) : "") + (d.rTopp ? (d.rMin ? "; " : "") + "ovanför toppen: " + ledRiText(d.rTopp) : "") + "</span>" : "") + "</li>").join("") + "</ul>");
  else rad.push("<b>Inga ledskikt</b> (dM/dz < 0) " + ledTidText(LED.t) + " i modellens nivåer" + (LED.med2 ? " (2 m medräknad)" : "") + ".");
  if (pr.hav && LED.avd) rad.push(avd && avd.h > 0 ? "<b style='color:#0f766e'>Avdunstningsskikt</b> (ytskiktsmodell, havsyta " + ledKomma(pr.sst - 273.15, 1) + " °C, vind 10 m " + ledKomma(pr.ws, 1) + " m/s): höjd " + (avd.tak ? "≥ 60 m (mycket stabilt – osäkert)" : ledKomma(avd.h, 1) + " m") + ", ΔM " + ledKomma(avd.dM, 1) + (LED_FREKV ? " – <b>" + ledFangar(avd.f) + "</b>" : "") + ". <span class='dim'>Stabilitet " + (avd.L > 0 ? "stabil" : "instabil") + " (L = " + Math.round(avd.L) + " m).</span>"
    : "<b style='color:#0f766e'>Avdunstningsskikt:</b> inget (luften nära ytan är lika fuktig som vid havsytan, eller fuktigare).");
  if (pr.rMark) rad.push("<span class='dim'>" + ledRiMarkText(pr.rMark) + "</span>");
  lt.innerHTML = rad.join("<br>");
}
function ledTipsSkikt(s) {
  const k = ledKlass(s.g);
  return Math.round(s.z0) + "–" + Math.round(s.z1) + " m" + (s.diag ? " (2 m, diagnostiskt)" : "") + "\n" + k[2] + "\ndN/dz " + ledKomma(s.g, 0) + " N/km (temperatur+tryck " + ledKomma(s.gT, 0) + ", fukt " + ledKomma(s.gQ, 0) + ")\ndM/dz " + ledKomma(s.dM, 0) + " M/km" + (s.r ? "\n" + ledRiText(s.r) : "");
}

// lila sikte pa kartan: fast storlek i skarmpixlar, vit kant (syns over de grona forhamtade punkterna)
function ledMarkor() {
  const g = $("kLed"), svg = $("karta"); if (!g) return; g.textContent = ""; if (lage !== "led") return;
  const r = ruta(LED.lat, LED.lon); if (!r) return;
  const s = vb.w / Math.max(1, svg.clientWidth), x = r.ix, y = KY - 1 - r.iy, R = 11 * s, L = 20 * s;
  const d = "M" + (x - L) + " " + y + "H" + (x - R * 0.45) + "M" + (x + R * 0.45) + " " + y + "H" + (x + L) + "M" + x + " " + (y - L) + "V" + (y - R * 0.45) + "M" + x + " " + (y + R * 0.45) + "V" + (y + L);
  for (const [f, w] of [["#fff", 6], ["#7c3aed", 3]]) { g.appendChild(el("circle", { cx: x, cy: y, r: R, fill: "none", stroke: f, "stroke-width": w, "vector-effect": "non-scaling-stroke" }));
    g.appendChild(el("path", { d, stroke: f, "stroke-width": w, "vector-effect": "non-scaling-stroke" })); }
  g.appendChild(el("circle", { cx: x, cy: y, r: 2 * s, fill: "#7c3aed", stroke: "#fff", "stroke-width": 1, "vector-effect": "non-scaling-stroke" }));
}
// ---------------- allt ----------------
function ledRita() {
  if (lage !== "led" || !LED.data) return;
  const D = LED.data; if (LED.tB === null || LED.tB > D.nt - 1) { LED.tA = 0; LED.tB = D.nt - 1; }
  if (LED.komp === "tq") { $("ledTH2").hidden = false; ledRitaTH("ledTH", "gT", "Temperaturbidrag (inkl. tryck) dN/dz"); ledRitaTH("ledTH2", "gQ", "Fuktbidrag dN/dz"); }
  else { $("ledTH2").hidden = true; ledRitaTH("ledTH", "g", "dN/dz – svart linje: dM/dz = 0 (ledskiktets topp/bas)"); }
  ledRitaProfil();
  $("ledTid").textContent = ledTidText(LED.t); $("ledReglage").max = D.nt - 1; $("ledReglage").value = LED.t;
  ledMarkor(); ledVindKoll(); ledRiStatus(); if (typeof ledKRita === "function") ledKRita(); if (typeof strRitaSnart === "function") strRitaSnart();   // 28/11: stralgang (stral.js)
}
// 15/12 (Jakob): vid turbulensknappen - finns vind att räkna Ri ur, och hittades något i bilden?
function ledRiStatus() {
  const e = $("ledRiStatus"), D = LED.data; if (!e) return; if (!D) { e.textContent = ""; return; }
  if (!D.u) { e.textContent = D.vindPagar ? "· vinden hämtas – Ri räknas när den kommit" : "· ingen vind hämtad än – Ri kan inte räknas"; return; }
  let zv = 0, n = 0;
  for (let t = LED.tA; t <= LED.tB; t++) { const pr = D.prof[t]; if (!pr) continue;
    for (const a of pr.pt) if (a.u !== undefined && isFinite(a.u)) zv = Math.max(zv, a.z);
    if (ledSkikt(pr, LED.med2).sk.some(sk => sk.r && sk.r.ri < 0.25 && sk.z1 >= LED.z0 && sk.z0 <= LED.z1)) n++; }
  e.textContent = "· vind finns upp till ca " + Math.round(zv / 50) * 50 + " m" + (n ? " · Ri < 0,25 i " + n + " av " + (LED.tB - LED.tA + 1) + " timmar i bilden" : " · inga skikt med Ri < 0,25 i bilden (ingen turbulens)") + (D.vindPagar ? " · mer vind hämtas …" : "");
}
let ledRaf = 0; const ledRitaSnart = () => { if (!ledRaf) ledRaf = requestAnimationFrame(() => { ledRaf = 0; ledRita(); }); };
// laddningslage: snurra + stapel i status, gamla diagram slacks
function ledLaddar(klara, av) {
  document.body.classList.toggle("ledLaddar", klara !== null && !(LED.data && LED.data.forh && LED.pagar));   // 15/12: förhämtat ritat - tona inte ner medan resten hämtas
  const e = $("ledStatus"); if (!e) return; if (klara === null) return;
  e.innerHTML = "<span class='ledsnurr'></span> " + (LED.data && LED.data.forh ? "Förhämtat visas – hämtar resten från met.no: " : "Hämtar ") + (av ? klara + " av " + av + " delar (12 timmar var, alla nivåer upp till ca 5 km)" : "…") +
    (av ? " <span class='ledstapel'><i style='width:" + Math.round(klara / av * 100) + "%'></i></span>" : "");
}
// 15/12 (Jakob): FÖRHÄMTAT FÖRST. Ligger en förhämtad flygplats/gitterpunkt (samma körning) inom ca 10 km ritas profil och
// tid-höjd direkt ur den (T, q och markvärden, +3..+23 timvis och var 3:e timme till +45, upp till FL200) - sedan hämtas allt
// från met.no som vanligt och ersätter den. Profilens förhämtning laddas med samma kod som Profil/TAF-snittet (hamtaAllt).
async function ledForhamtat(nr) {
  if (typeof forhamtatIndex !== "function" || typeof hamtaAllt !== "function") return null;
  const idx = await forhamtatIndex(), r = ruta(LED.lat, LED.lon); if (!idx || !r || idx.dtg !== M0F.dtg) return null;
  const nk0 = r.iy + ":" + r.ix; let g = idx.punkter && idx.punkter[nk0] || gitterHar(idx, r.iy, r.ix) ? { iy: r.iy, ix: r.ix, km: 0 } : gitterNarmast(idx, r);
  if (!g || g.forra || g.km > 10) return null;
  const ll = franRuta(g.ix, g.iy), har = () => typeof M !== "undefined" && M && M.tid && M.iy === g.iy && M.ix === g.ix && M.dtg === M0F.dtg;
  if (!har()) { $("punkt").value = "egen"; $("lat").value = ll.lat.toFixed(4); $("lon").value = ll.lon.toFixed(4);
    for (let k = 0; k < 30 && typeof upptagen !== "undefined" && upptagen; k++) await new Promise(r_ => setTimeout(r_, 500));
    ledStatus("Laddar förhämtad punkt" + (g.km ? " " + g.km.toFixed(0) + " km bort" : "") + " …"); try { await hamtaAllt(); } catch (e) {} }
  if (!har() || nr !== LED.hamtar) return null;
  const ab = await expAB(), nt = M0F.nt; let kTop = 0; for (let k = 0; k < ab.ap.length; k++) if (ab.ap[k] + ab.b[k] * 101325 >= LED_PTOPP) { kTop = Math.max(0, k - 1); break; }
  const nk = EXP_NIV - kTop, T = new Float64Array(nt * nk).fill(NaN), q = new Float64Array(nt * nk).fill(NaN), ps = new Float64Array(nt).fill(NaN), t2 = new Float64Array(nt).fill(NaN), rh2 = new Float64Array(nt).fill(NaN), ws = new Float64Array(nt).fill(NaN);
  let timmar = 0;
  for (let t = 0; t < Math.min(nt, M.nt); t++) { if (!M.ytaOK[t] || !M.tqHar[t * NIV + NIV - 1]) continue; timmar++;
    ps[t] = M.yta[0][t]; t2[t] = M.yta[1][t]; rh2[t] = M.yta[2][t]; ws[t] = M.yta[3][t];
    for (let k = kTop; k < EXP_NIV; k++) if (M.tqHar[t * NIV + k]) { T[t * nk + k - kTop] = M.ta[t * NIV + k]; q[t * nk + k - kTop] = M.qv[t * NIV + k]; } }
  if (!timmar) return null;
  return { dtg: M0F.dtg, nt, kTop, nk, ab, iy: g.iy, ix: g.ix, glat: ll.lat, glon: ll.lon, T, q, ps, t2, rh2, sst: null, ts0: null, ws, prof: [], forh: { timmar, km: g.km } };
}
async function ledUppdatera() {
  if (lage !== "led") return;
  if (!await m0Korning()) { ledStatus("Hittade ingen körning."); return; }
  $("ledKorn").textContent = M0F.dtg + " (MEPS medlem 0, 2,5 km)";
  if (LED.data && LED.data.dtg === M0F.dtg && LED.data.ry === LED.lat && LED.data.rx === LED.lon) { ledRita(); return; }
  const nyckel = M0F.dtg + ":" + LED.lat + ":" + LED.lon; if (LED.pagar === nyckel) return;   // samma hamtning pagar redan
  if (LED.avbryt) LED.avbryt.abort();   // 24/11: en tidigare punkts hamtning avbryts direkt (sparar thredds och bandbredd)
  const ac = new AbortController(); LED.avbryt = ac;
  LED.pagar = nyckel; const nr = ++LED.hamtar, t0 = performance.now();
  $("ledPlats").textContent = (platsNamn(LED.lat, LED.lon) || "") + " " + LED.lat.toFixed(2) + ", " + LED.lon.toFixed(2);
  ledLaddar(0, Math.ceil(M0F.nt / 12));
  try { const F = await ledForhamtat(nr);
    if (F && nr === LED.hamtar) { F.ry = LED.lat; F.rx = LED.lon; ledBerakna(F); LED.data = F;
      const tn = Math.max(0, Math.round((Date.now() - M0F.t0) / 3600e3)); LED.t = F.prof[tn] ? tn : F.prof.findIndex(Boolean); LED.tA = 0; LED.tB = F.nt - 1;
      $("ledPlats").textContent = (platsNamn(F.glat, F.glon) || "") + " " + F.glat.toFixed(2) + ", " + F.glon.toFixed(2) + " (förhämtad punkt" + (F.forh.km ? ", " + F.forh.km.toFixed(0) + " km bort" : "") + ")";
      ledRita(); ledLaddar(0, Math.ceil(M0F.nt / 12)); }
  } catch (e) {}
  try {
    const D = await ledHamta(nr, ac.signal); if (nr !== LED.hamtar) return;
    D.ry = LED.lat; D.rx = LED.lon; ledBerakna(D); LED.data = D;
    if (LED.t === null || LED.t >= D.nt) LED.t = Math.max(0, Math.min(D.nt - 1, Math.round((Date.now() - M0F.t0) / 3600e3)));
    LED.tA = 0; LED.tB = D.nt - 1;
    $("ledPlats").textContent = (platsNamn(D.glat, D.glon) || "") + " " + D.glat.toFixed(2) + ", " + D.glon.toFixed(2);
    ledLaddar(null); ledStatus("Klart på " + ((performance.now() - t0) / 1000).toFixed(1) + " s (" + D.nt + " timmar, nivå " + D.kTop + "–64" +
      (D.vc ? "; nivåerna ur met.no:s vertikalsnitt, punkt " + ledKomma(D.vc.km, 1) + " km bort – ytvärdena i klickad ruta" : "") + ").");
    ledRita();
  } catch (e) { if (nr === LED.hamtar) { ledLaddar(null); ledStatus("Kunde inte hämta (" + e.message + ")."); } }
  finally { if (nr === LED.hamtar) LED.pagar = ""; }
}

// ---------------- zoom (synkad) ----------------
function ledNollstall() { LED.z0 = 0; LED.z1 = LED.topp; if (LED.data) { LED.tA = 0; LED.tB = LED.data.nt - 1; } ledRitaSnart(); }
function ledBegransa() {
  const maxZ = 5500, sp = Math.max(20, Math.min(maxZ, LED.z1 - LED.z0));
  if (LED.z0 < 0) LED.z0 = 0; LED.z1 = LED.z0 + sp; if (LED.z1 > maxZ) { LED.z1 = maxZ; LED.z0 = maxZ - sp; }
  if (LED.data) { const n = LED.data.nt, ts = Math.max(3, Math.min(n, LED.tB - LED.tA)); if (LED.tA < 0) LED.tA = 0; LED.tB = LED.tA + ts; if (LED.tB > n - 1) { LED.tB = n - 1; LED.tA = Math.max(0, LED.tB - ts); } }
}
function ledZoomKoppla(S) {
  const vbP = ev => { const r = S.getBoundingClientRect(), vb = S.viewBox.baseVal; return { x: (ev.clientX - r.left) / r.width * vb.width, y: (ev.clientY - r.top) / r.height * vb.height }; };
  S.addEventListener("wheel", ev => { const G = S._G; if (!G) return; ev.preventDefault(); const p = vbP(ev), f = Math.exp(ev.deltaY * 0.0015);
    if (ev.shiftKey && S._typ === "th") { const tc = S._tFranX(p.x); LED.tA = tc - (tc - LED.tA) * f; LED.tB = tc + (LED.tB - tc) * f; }
    else { const zc = Math.max(0, ledZ(G, p.y)); LED.z0 = zc - (zc - LED.z0) * f; LED.z1 = zc + (LED.z1 - zc) * f; }
    ledBegransa(); ledRitaSnart(); }, { passive: false });
  const pek = new Map(); let start = null, drog = false;
  S.addEventListener("pointerdown", ev => { pek.set(ev.pointerId, vbP(ev)); S.setPointerCapture(ev.pointerId); drog = false;
    start = { z0: LED.z0, z1: LED.z1, tA: LED.tA, tB: LED.tB, p: vbP(ev), avst: null };
    if (pek.size === 2) { const [a, b] = [...pek.values()]; start.avst = Math.max(10, Math.abs(a.y - b.y)); start.mid = (a.y + b.y) / 2; start.avstX = Math.max(10, Math.abs(a.x - b.x)); start.midX = (a.x + b.x) / 2; } });
  S.addEventListener("pointermove", ev => { if (!pek.has(ev.pointerId) || !start) return; const G = S._G; pek.set(ev.pointerId, vbP(ev));
    if (pek.size === 2 && start.avst) { const [a, b] = [...pek.values()], f = start.avst / Math.max(10, Math.abs(a.y - b.y)), sp = (start.z1 - start.z0) * f;
      const zc = start.z0 + (G.yB - start.mid) / (G.yB - G.yT) * (start.z1 - start.z0); LED.z0 = zc - (zc - start.z0) * f; LED.z1 = LED.z0 + sp;
      if (S._typ === "th") { const fx = start.avstX / Math.max(10, Math.abs(a.x - b.x)), tc = S._tFranX(start.midX); LED.tA = tc - (tc - start.tA) * fx; LED.tB = tc + (start.tB - tc) * fx; }
      drog = true; ledBegransa(); ledRitaSnart(); return; }
    const p = vbP(ev), dy = p.y - start.p.y, dx = p.x - start.p.x; if (!drog && Math.hypot(dx, dy) < 5) return; drog = true;
    const dz = dy / (G.yB - G.yT) * (start.z1 - start.z0); LED.z0 = start.z0 + dz; LED.z1 = start.z1 + dz;
    if (S._typ === "th") { const dt = dx / (G.xR - G.xL) * (start.tB - start.tA + 1); LED.tA = start.tA - dt; LED.tB = start.tB - dt; }
    ledBegransa(); ledRitaSnart(); });
  // 24/11: tipsruta vid hovring i tid-hojd (timme, skiktet under musen, klass och bidrag)
  if (S.id === "ledTH" || S.id === "ledTH2") {
    S.addEventListener("pointermove", ev => { if (pek.size || ev.pointerType === "touch" || !LED.data || !S._G) return; const G = S._G, p = vbP(ev);
      if (p.x < G.xL || p.x > G.xR || p.y < G.yT || p.y > G.yB) { $("kTips").hidden = true; return; }
      const t = Math.round(S._tFranX(p.x)), z = ledZ(G, p.y), pr = LED.data.prof[t]; if (!pr) { $("kTips").hidden = true; return; }
      const P = ledSkikt(pr, LED.med2), sk = P.sk.find(s => z >= s.z0 && z <= s.z1);
      let txt = ledTidText(t) + "\n" + Math.round(z) + " m ≈ FL" + String(Math.round(interpFL(P.pt, z, pr.ps))).padStart(3, "0");
      if (sk) { const a = P.pt.reduce((b, c) => Math.abs(c.z - z) < Math.abs(b.z - z) ? c : b); txt += "\n" + ledTipsSkikt(sk) + "\nT " + ledKomma(a.T - 273.15, 1) + " °C, Td " + ledKomma(a.Td, 1) + " °C (nivån " + Math.round(a.z) + " m)"; }
      const L = ledLedskikt(P).filter(d => z >= d.bas - 1 && z <= d.topp + 1); for (const d of L) txt += "\n▶ " + d.typ + " " + Math.round(d.bas) + "–" + Math.round(d.topp) + " m, ΔM " + ledKomma(d.dM, 1) + ledFTill(d.f, ", ");
      if (pr.avd && pr.avd.h > 0 && LED.avd) txt += "\n▶ Avdunstningsskikt " + ledKomma(pr.avd.h, 1) + " m" + ledFTill(pr.avd.f, ", ");
      if (pr.rMark && pr.rMark.z >= z) txt += "\n" + ledRiMarkText(pr.rMark);
      visaKTips(txt + "\nKlicka = välj timmen", ev.clientX + 14, ev.clientY + 14); });
    S.addEventListener("pointerleave", () => { $("kTips").hidden = true; });
  }
  const slut = ev => { const var1 = pek.size === 1; pek.delete(ev.pointerId);
    if (var1 && !drog && S._typ === "th" && ev.type === "pointerup" && LED.data) { const t = Math.round(S._tFranX(vbP(ev).x)); if (t >= 0 && t < LED.data.nt) { LED.t = t; ledRitaSnart(); } }
    if (!pek.size) start = null; };
  S.addEventListener("pointerup", slut); S.addEventListener("pointercancel", slut);
  S.addEventListener("dblclick", ledNollstall);
  S.style.touchAction = "none";
}

// ---------------- karta fran forhamtningen (NYTT 28/11, paket C) ----------------
// R2 led/<DTG>/l_<t>.bin.gz (verktyg/forhamta.py varv_led): 10 km, var 3:e timme, 5 plan a ny*nx byte:
// fkod (lagsta fangade frekvens, alla ledskikt i nivaerna), typ (+8 = land), topp/20 m, avdunstningsskiktets hojd*2, dess fkod.
const LED_R2 = "https://modelltittaren.metvyer.workers.dev/r2/led/";
const LED_KARTOR_ALLA = [["av", "Ingen karta"], ["fmin", "Lägsta fångade frekvens – ledskikt i nivåerna"], ["avd", "Avdunstningsskiktets höjd (hav)"], ["fA", "Avdunstningsskiktets lägsta frekvens (hav)"], ["fang", "Fångas vald frekvens? (båda sorterna)"]];
const LED_KARTOR = LED_KARTOR_ALLA.filter(k => LED_FREKV || !["fmin", "fA", "fang"].includes(k[0]));   // frekvenskartorna slackta (LED_FREKV)
const LED_KF = [[1e8, "100 MHz (VHF)"], [3e8, "300 MHz (UHF)"], [1e9, "1 GHz (L)"], [3e9, "3 GHz (S)"], [5.6e9, "5,6 GHz (C)"], [9.4e9, "9,4 GHz (X)"], [1.6e10, "16 GHz (Ku)"], [3.5e10, "35 GHz (Ka)"]];
const LED_FSTEG = [[3e8, "#3b0764", "< 300 MHz"], [1e9, "#7c3aed", "300 MHz–1 GHz"], [3e9, "#2563eb", "1–3 GHz"], [1e10, "#0891b2", "3–10 GHz"], [3e10, "#34d399", "10–30 GHz"], [1e99, "#d9f99d", "≥ 30 GHz"]];
const LED_HSTEG = [[2, "#fef9c3", "< 2 m"], [4, "#fde68a", "2–4"], [6, "#bef264", "4–6"], [8, "#4ade80", "6–8"], [10, "#2dd4bf", "8–10"], [12, "#0ea5e9", "10–12"], [15, "#3b82f6", "12–15"], [20, "#6366f1", "15–20"], [30, "#a21caf", "20–30"], [1e9, "#7c2d12", "≥ 30 m (stabilt, osäkert)"]];   // 28/11 kvall: tatare steg, de flesta ligger 4-12 m
const LED_TYP = ["", "Ytledskikt", "Ytbaserat", "Upplyft"];
let LEDK = { idx: null, idxT: 0, data: new Map(), cur: null, nyck: "" };
const ledFdek = (k, i) => k ? Math.pow(10, i.fkod[0] + (k - 1) / i.fkod[1]) : NaN;
const ledDtgMs = d => Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(9, 11));
async function ledKIndex() {
  if (LEDK.idx && Date.now() - LEDK.idxT < 300e3) return LEDK.idx;
  try { const r = await fetch(LED_R2 + "index.json", { cache: "no-store" }); if (r.ok) { LEDK.idx = await r.json(); LEDK.idxT = Date.now(); } } catch (e) {}
  return LEDK.idx;
}
async function ledKFil(i, t) {
  const k = i.dtg + "/" + t; if (LEDK.data.has(k)) return LEDK.data.get(k);
  const r = await fetch(LED_R2 + i.dtg + "/l_" + t + ".bin.gz"); if (!r.ok) return null;
  const u = new Uint8Array(await new Response(new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  if (LEDK.data.size > 30) LEDK.data.delete(LEDK.data.keys().next().value); LEDK.data.set(k, u); return u;
}
// kartans timme for vald giltig tid (Ledskiktets timme LED.t i dess korning) - narmaste sparade (var 3:e timme)
function ledKTid(i) {
  const giltig = (M0F.t0 || Date.now()) + (LED.t || 0) * 3600e3, t = Math.round((giltig - ledDtgMs(i.dtg)) / 3600e3);
  let b = i.tider[0]; for (const x of i.tider) if (Math.abs(x - t) < Math.abs(b - t)) b = x; return { t: b, diff: b - t, giltig: ledDtgMs(i.dtg) + b * 3600e3 };
}
function ledKFarg(i, u, n, q) {
  const kar = LED.karta, typ = u[n + q], land = typ & 8;
  if (land) return "#9ca3af";
  if (kar === "fmin") { const k = u[q]; if (!k) return null; const f = ledFdek(k, i); for (const s of LED_FSTEG) if (f < s[0]) return s[1]; }
  if (kar === "fA") { const k = u[4 * n + q]; if (!k) return null; const f = ledFdek(k, i); for (const s of LED_FSTEG) if (f < s[0]) return s[1]; }
  if (kar === "avd") { const h = u[3 * n + q]; if (!h) return null; const m = h === 255 ? 60 : h / 2; for (const s of LED_HSTEG) if (m < s[0]) return s[1]; }
  if (kar === "fang") { const a = u[q] && ledFdek(u[q], i) <= LED.kf, b = u[4 * n + q] && ledFdek(u[4 * n + q], i) <= LED.kf; return a && b ? "#1e1b4b" : a ? "#7c3aed" : b ? "#0d9488" : null; }
  return null;
}
async function ledKRita() {
  const g = $("kLedK"); if (!g) return; if (lage !== "led" || LED.karta === "av") { g.textContent = ""; ledKForkl(); if ($("ledKInfo")) $("ledKInfo").textContent = ""; return; }
  const i = await ledKIndex(); if (lage !== "led") return;
  if (!i) { g.textContent = ""; $("ledKInfo").textContent = "Ingen ledskiktskarta än – den räknas i förhämtningen efter varje ny körning (efter tid-höjd)."; ledKForkl(); return; }
  const kt = ledKTid(i), nyck = i.dtg + kt.t + LED.karta + LED.kf; if (nyck === LEDK.nyck && g.firstChild) return;
  const u = await ledKFil(i, kt.t); if (lage !== "led") return;
  if (!u) { $("ledKInfo").textContent = "Kunde inte hämta kartan."; return; }
  LEDK.cur = { i, u, t: kt.t }; LEDK.nyck = nyck;
  const n = i.ny * i.nx, cv = document.createElement("canvas"); cv.width = i.nx; cv.height = i.ny;
  const cx = cv.getContext("2d"), img = cx.createImageData(i.nx, i.ny), px = img.data, rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  for (let y = 0; y < i.ny; y++) for (let x = 0; x < i.nx; x++) { const q = y * i.nx + x, c = ledKFarg(i, u, n, q); if (!c) continue;
    const [r_, g_, b_] = rgb(c), o = ((i.ny - 1 - y) * i.nx + x) * 4; px[o] = r_; px[o + 1] = g_; px[o + 2] = b_; px[o + 3] = c === "#9ca3af" ? 70 : 210; }
  cx.putImageData(img, 0, 0); g.textContent = "";
  const s = i.s; g.appendChild(el("image", { href: skarpaRutor(cv), x: i.x0 - s / 2, y: KY - 1 - (i.y0 + (i.ny - 1) * s) - s / 2, width: i.nx * s, height: i.ny * s,
    preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges", opacity: 0.8 }));
  const d = new Date(kt.giltig);
  $("ledKInfo").textContent = "Kartan: " + VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + "Z (+" + kt.t + " i " + i.dtg + ")" + (kt.diff ? " – närmaste sparade timme (var 3:e), " + (kt.diff > 0 ? kt.diff + " h senare" : -kt.diff + " h tidigare") + " än vald" : "") +
    ". 10 km, nivåer upp till ca 3 km, land grått." + (LED_FREKV ? " Frekvensen är vägledning (±faktor 2)." : "") + " Hovra för värden.";
  ledKForkl();
}
function ledKForkl() {
  const f = $("ledKForkl"); if (!f) return; f.textContent = ""; $("ledKf").hidden = LED.karta !== "fang";
  const rad = (c, t) => { const sp = document.createElement("span"), i = document.createElement("i"); i.className = "pruta"; i.style.background = c; sp.append(i, t); f.append(sp); };
  if (LED.karta === "fmin" || LED.karta === "fA") for (const s of LED_FSTEG) rad(s[1], s[2]);
  if (LED.karta === "avd") for (const s of LED_HSTEG) rad(s[1], s[2]);
  if (LED.karta === "fang") { rad("#7c3aed", "ledskikt i nivåerna"); rad("#0d9488", "avdunstningsskikt"); rad("#1e1b4b", "båda"); }
  if (LED.karta !== "av") rad("#9ca3af", "land");
}
// hovring pa kartan
function ledKTips(e) {
  const c = LEDK.cur; if (lage !== "led" || LED.karta === "av" || !c) return false;
  const p = kartPunkt(e), i = c.i, n = i.ny * i.nx, x = Math.round((p.x - i.x0) / i.s), y = Math.round((KY - 1 - p.y - i.y0) / i.s);
  if (x < 0 || y < 0 || x >= i.nx || y >= i.ny) return false;
  const q = y * i.nx + x, u = c.u, typ = u[n + q];
  let t = (typ & 8 ? "Land (ledskikt över land är sällan intressant)" : "Hav") + " · +" + c.t;
  if (u[q]) t += "\n" + (LED_TYP[typ & 7] || "Ledskikt") + ", topp ca " + u[2 * n + q] * 20 + " m" + ledFTill(ledFdek(u[q], i), " – "); else t += "\nInget ledskikt i nivåerna (ca 12 m–3 km)";
  if (!(typ & 8)) t += u[3 * n + q] ? "\nAvdunstningsskikt " + (u[3 * n + q] === 255 ? "≥ 60 m (stabilt, osäkert)" : ledKomma(u[3 * n + q] / 2, 1) + " m") + ledFTill(ledFdek(u[4 * n + q], i), " – ") : "\nInget avdunstningsskikt";
  visaKTips(t + "\nKlicka = profil och tid-höjd här", e.clientX + 14, e.clientY + 14); return true;
}
function ledArLand(lat, lon) {
  const c = LEDK.cur; if (!c) return false; const r = ruta(lat, lon); if (!r) return false; const i = c.i, n = i.ny * i.nx;
  const x = Math.round((r.ix - i.x0) / i.s), y = Math.round((r.iy - i.y0) / i.s); if (x < 0 || y < 0 || x >= i.nx || y >= i.ny) return false;
  return !!(c.u[n + y * i.nx + x] & 8);
}

// ---------------- flik och klick ----------------
function ledLage(nytt) {
  for (const e of document.querySelectorAll(".ledFrekv")) e.hidden = !LED_FREKV;
  const pa = nytt === "led"; $("vyLed").hidden = !pa; $("ledRuta").hidden = !pa; $("flikLed").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("led", pa);
  if (!pa) { for (const id of ["kLed", "kLedK", "kStral"]) { const g = $(id); if (g) g.textContent = ""; } LEDK.nyck = ""; return; }
  $("underrubrik").textContent = "Ledskikt · refraktion ur MEPS medlem 0 (2,5 km, 65 nivåer)";
  ledMarkor(); ledUppdatera(); ledKRita();
}
function ledKartKlick(lat, lon, anda) {
  if (typeof strKartKlick === "function" && strKartKlick(lat, lon)) return;   // 28/11: valjer linje for stralgang
  LED.lat = lat; LED.lon = lon; ledSpara(); ledMarkor();
  // 28/11 (Jakob: ledskikt ar inte sa intressant over land): landpunkt enligt kartan -> fraga i stallet for att hamta direkt
  if (!anda && ledArLand(lat, lon)) { $("ledPlats").textContent = (platsNamn(lat, lon) || "") + " " + lat.toFixed(2) + ", " + lon.toFixed(2);
    $("ledLista").innerHTML = "<p class='ledland'><b>Landpunkt.</b> Ledskikt över land är sällan intressant (avdunstningsskiktet finns bara över hav). <button class='sek liten' id='ledAnda'>Hämta ändå</button></p>";
    $("ledAnda").addEventListener("click", () => ledKartKlick(lat, lon, true)); ledStatus("Landpunkt – inget hämtat."); return; }
  ledUppdatera();
}
(function ledInit() {
  if (!$("ledBredvid")) return;
  const knapp = (id, nyckel, varde) => { const b = $(id); const satt = () => b.setAttribute("aria-pressed", String(LED[nyckel] === varde));
    b.addEventListener("click", () => { LED[nyckel] = varde; ledSpara(); for (const x of document.querySelectorAll("[data-led='" + nyckel + "']")) x._satt(); ledRita(); }); b.dataset.led = nyckel; b._satt = satt; satt(); };
  for (const [id, k] of [["ledBredvid", "bredvid"], ["ledSkew", "skew"], ["ledRiK", "ri"], ["ledAvdK", "avd"]]) { const b = $(id); b.setAttribute("aria-pressed", String(LED[k]));   // 24/11: av/pa var for sig, bada kan vara tanda
    b.addEventListener("click", () => { LED[k] = !LED[k]; b.setAttribute("aria-pressed", String(LED[k])); ledSpara(); ledRita(); }); }
   knapp("ledTot", "komp", "tot"); knapp("ledTQ", "komp", "tq");
  const tp = $("ledTopp"); for (const v of [1000, 2000, 3000, 5000]) tp.add(new Option(v === 5000 ? "5000 m (allt hämtat)" : v + " m", v)); tp.value = LED.topp;
  tp.addEventListener("change", () => { LED.topp = +tp.value; ledSpara(); ledNollstall(); });
  const m2 = $("led2m"); m2.checked = LED.med2; m2.addEventListener("change", () => { LED.med2 = m2.checked; ledSpara(); ledRita(); });
  $("ledAter").addEventListener("click", ledNollstall);
  const ks = $("ledKarta"); for (const [k, t] of LED_KARTOR) ks.add(new Option(t, k)); ks.value = LED_KARTOR.some(x => x[0] === LED.karta) ? LED.karta : (LED_FREKV ? "fmin" : "avd"); LED.karta = ks.value;
  ks.addEventListener("change", () => { LED.karta = ks.value; ledSpara(); LEDK.nyck = ""; ledKRita(); });
  const kf = $("ledKf"); for (const [f, t] of LED_KF) kf.add(new Option("vid " + t, f)); kf.value = String(LED.kf); if (!kf.value) kf.value = "3000000000";
  kf.addEventListener("change", () => { LED.kf = +kf.value; ledSpara(); LEDK.nyck = ""; ledKRita(); });
  const steg = d => { if (!LED.data) return; LED.t = Math.max(0, Math.min(LED.data.nt - 1, LED.t + d)); ledRitaSnart(); };
  $("ledBak").addEventListener("click", () => steg(-1)); $("ledFram").addEventListener("click", () => steg(1));
  $("ledReglage").addEventListener("input", () => { LED.t = +$("ledReglage").value; ledRitaSnart(); });
  for (const id of ["ledTH", "ledTH2", "ledProfSvg", "ledGradSvg"]) ledZoomKoppla($(id));
  document.addEventListener("keydown", ev => { if (lage !== "led" || ev.altKey || ev.ctrlKey || ev.metaKey) return; const t = ev.target.tagName; if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
    if (ev.key === "ArrowLeft") { steg(-1); ev.preventDefault(); } else if (ev.key === "ArrowRight") { steg(1); ev.preventDefault(); } });
  $("flikLed").addEventListener("click", () => bytLage("led"));
  LED.z1 = LED.topp;
  if (typeof lage !== "undefined" && lage === "led") ledLage("led");
})();
