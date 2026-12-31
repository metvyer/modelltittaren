"use strict";
// ===================================================================
//  SANNOLIKHETSKARTOR FRAN MEPS-ENSEMBLEN (30 medlemmar)
//  Fil: meps_lagged_6_h_subset_2_5km_<DTG>.ncml, [tid=62][1][medlem=30][y][x]
//  Ett omrade kostar ungefar lika mycket servertid som en punkt (utsnittstest 16/11),
//  det som vaxer ar datamangden. Data sparas i webblasarens databas (IndexedDB): de tva senaste
//  korningarna, hogst 2 GB / 20 % av webblasarens utrymme (minst anvant tas bort forst).
// ===================================================================
// 8/12 (Jakob "Kör"): MEPS kör 5 medlemmar VARJE TIMME (kontrollen var 3:e). met.no lägger en eftersläpande fil med alla 30
// medlemmar varje timme (meps_lagged_6_h_latest_..._<DTG>.nc, ca 1 h 50 min efter körtiden) - men bara med grundfälten
// (TIMFIL_V). Subset-filen (ca 40 fält) kommer bara var 3:e timme. Samma medlemsordning i båda: index i (0-14) = medlem i:s
// senaste körning, 15-29 = samma medlem 3 h tidigare (kontrollerat värde för värde mot arkivet 8/12) - så ENS_LAGG_H gäller.
// Tidsaxeln börjar på filens timme. Körningar som inte är 00/03/.../21Z läses ur timfilen.
const arTim = dtg => !!dtg && +String(dtg).slice(9, 11) % 3 !== 0;
const ENS_FIL = dtg => arTim(dtg) ? "meps_lagged_6_h_latest_2_5km_" + dtg + ".nc" : "meps_lagged_6_h_subset_2_5km_" + dtg + ".ncml";
const TIMFIL_V = new Set(["by", "nb", "sno", "regn", "tot", "dimma", "t2", "rh", "qff", "u10", "v10"]);
// Finns allt som behövs nu (parametern eller kombinationens delar) i timfilen?
function timOk() {
  const K = typeof komboAktiv === "function" ? komboAktiv() : null;
  const v = P.vOverride || (document.getElementById("pParam") || {}).value;
  return K ? K.delar.every(d => TIMFIL_V.has(d)) : TIMFIL_V.has(v);
}
// 9/12: förlängningen (10 km, var 3:e timme) i den förhämtade översikten. I en timkörning ligger den på
// 3-timmarskörningens tider (t.ex. +38, +41 ... när timkörningen är 1 h nyare) - därför rest mod 3 mot förlängningens rutnät.
function svLang() { if (typeof SVIDX === "undefined" || !SVIDX || !SVIDX.lang || !SVIDX.lang.tider.length) return null; const l = SVIDX.lang.tider;
  return { L: Math.max(...SVIDX.tider.filter(t => !l.includes(t))), m: ((l[0] % 3) + 3) % 3, sist: Math.max(...l) }; }   // 11/12: sist = sista förlängningstiden
const r3 = (t, m) => (((t - m) % 3) + 3) % 3;
const treTim = dtg => dtgText(new Date(dtgDatum(dtg).getTime() - (+dtg.slice(9, 11) % 3) * 3600e3));   // närmast äldre 00/03/...
// 9/12 (Jakob "Kör förhämtning"): alla fält går att välja i en timkörning. Det som inte finns i timfilen (sikt, molnbas,
// moln i skikt, CAPE ...) läses ur närmast äldre 3-timmarskörning, tid + off - samma giltighetstid, samma medlemsordning
// (index 15+i = index i 3 h tidigare gäller även där). Förhämtningen gör likadant (forhamta.py, ens_steg).
function ensKalla(dtg, v) {
  if (arTim(dtg) && !TIMFIL_V.has(v)) { const b = treTim(dtg); return { ens: ENS_FIL(b), det: DET_FIL(b), off: +dtg.slice(9, 11) % 3, kor: b }; }
  return { ens: ENS_FIL(dtg), det: DET_FIL(dtg), off: 0, kor: dtg };
}
const ENS_MEDL = 30, ENS_TIDER = 62, ENS_BIT = 13;
// NYTT 19/11 kvall (testkorning G): medlem 15-29 i en ensemblefil = medlem 0-14 i filen 3 h tidigare (samma
// ordning, samma varden vid samma giltighetstid). Bara 0-14 ar nya. Finns forra korningens omrade sparat
// hamtas darfor bara 0-14 (+ de medlemmar dar forra filen saknade data) och resten kopieras, forskjutet 3 h.
const ENS_NYA = 15, ENS_LAGG_H = 3;
const DET_FIL = dtg => "meps_det_2_5km_" + dtg + ".ncml";   // medlem 0:s sikt/molnbas (saknas i ensemblefilen)   // hogst 13 timmar per anrop (t.ex. +0 till +12) = 390 kartfalt
const ENS_GRANS_MB = 200;                            // hard grans per hamtning (21/11: 150 -> 200, hela forhamtade rutan behover ca 175)
const MAX_KM_25 = 400;                               // 2,5 km bara for omraden upp till 400 x 400 km
const AUTO_MAX_MB = 100;                             // automatisk hamtning vid stegning bara under detta
const ENS_MAX_MB_ANROP = { txt: 40, bin: 150 };      // hogst per anrop (thredds: text ca 50 MB, binart ca 500 MB)
const ENS_BYTE = { txt: 9, bin: 4 };                 // ungefar sa manga byte per varde
const ENS_MAX_VARDEN = 200e6;                        // hard sparr per hamtning (skyddar webblasaren och met.no)
let ensFormat = "bin";                               // binart (.dods) forst, text (.ascii) som reserv
// Parametrar. villkor ">=" eller "<". agg = hur timmarna i perioden slas ihop per medlem.
const PPARAM = {
  // Lagring: heltal (kod) * steg i visningsenheten. 8 bitar for byvind (1 kt, 0-254), annars 16 bitar.
  by:   { namn: "Byvind", var: "wind_speed_of_gust", enhet: "kt", konv: v => v * KT, villkor: "≥", agg: "max", std: 32, snabb: [25, 27, 32, 35, 45, 50], bitar: 8, steg: 1 },
  // 19/12 kväll (Jakob "Kör vind 10 m"): medelvind 10 m per medlem = hypot(x_wind_10m, y_wind_10m) - ensemblefilen har ingen färdig vindstyrka
  vind10: { namn: "Medelvind 10 m", var: "x_wind_10m", vind: ["x_wind_10m", "y_wind_10m"], enhet: "kt", konv: v => v * KT, villkor: "≥", agg: "max", std: 20, snabb: [10, 15, 20, 25, 30, 35], bitar: 8, steg: 1 },
  nb:   { namn: "Nederbörd, summa i perioden", var: "precipitation_amount_acc", enhet: "mm", konv: v => v, villkor: "≥", agg: "summa", std: 5, snabb: [1, 5, 10, 20, 40], bitar: 16, steg: 0.01 },
  sikt: { namn: "Sikt", var: "visibility_in_air", enhet: "m", konv: v => v, villkor: "<", agg: "min", std: 1500, snabb: [10000, 5000, 3000, 2000, 1500, 1000, 800, 500, 300, 100], bitar: 8,
          tabell: trappSkala([[0, 200, 10], [225, 500, 25], [550, 1000, 50], [1100, 5000, 100], [5200, 10000, 200], [11000, 75000, 1000]]) },
  bas:  { namn: "Molnbas", var: "cloud_base_altitude", enhet: "ft", konv: v => v * FOT, villkor: "<", agg: "min", std: 1000, snabb: [1500, 1200, 1000, 500, 400, 300, 200, 100], bitar: 8,
          tabell: trappSkala([[0, 200, 10], [250, 1000, 50], [1100, 5000, 100], [5500, 20000, 500], [25000, 25000, 1]]) },   // 25000 = "over 20 000 ft"
  // NYTT 20/11: fler falt ur ensemblefilen (meps_lagged_6_h_subset). Molnmangd i oktas (andel 0-1 -> x 8; skulle
  // met.no leverera procent raknas det om). Laga/medel/hoga = modellens egna molnslag (AROME-definition, ej kontrollerad).
  lag:   { namn: "Låga moln (modellens låga molnslag)", var: "low_type_cloud_area_fraction", enhet: "/8", konv: oktas, villkor: "≥", agg: "max", std: 5, snabb: [1, 3, 5, 7, 8], bitar: 8, steg: 0.1 },
  medel: { namn: "Medelhöga moln", var: "medium_type_cloud_area_fraction", enhet: "/8", konv: oktas, villkor: "≥", agg: "max", std: 5, snabb: [1, 3, 5, 7, 8], bitar: 8, steg: 0.1 },
  hog:   { namn: "Höga moln", var: "high_type_cloud_area_fraction", enhet: "/8", konv: oktas, villkor: "≥", agg: "max", std: 5, snabb: [1, 3, 5, 7, 8], bitar: 8, steg: 0.1 },
  tot:   { namn: "Total molnmängd", var: "cloud_area_fraction", enhet: "/8", konv: oktas, villkor: "≥", agg: "max", std: 7, snabb: [1, 3, 5, 7, 8], bitar: 8, steg: 0.1 },
  // 3/12: precipitation_type finns bara i det-filen (medlem 0), inte i ensemblefilerna -> dold i Sannolikhet
  //       (hämtning därifrån gav 400); Favoriter använder den förhämtade medlem 0.
  // 2/12 (Jakob "Kör"): NEDERBÖRDSTYP ur MEPS precipitation_type (0 duggregn, 1 regn, 2 snöblandat, 3 snö, 4 underkylt duggregn,
  // 5 underkylt regn, 6 graupel/iskorn, 7 hagel; ingen nederbörd = fyllnadsvärde). Fyra "ja/nej"-parametrar: 1 = medlemmen har
  // den typen den timmen, 0 = annan typ eller ingen nederbörd. Sannolikheten = andel medlemmar med typen någon gång i perioden.
  // Förhämtningen sparar koden en gång (ptyp_<t>) - kalla/ind säger hur den görs om till ja/nej här.
  // ptKod = själva typkoden (för "Typkarta" = medlem 0 i Favoriter). Över flera timmar visas den högsta koden, dvs.
  // underkylt/graupel går före snö, snö före snöblandat och regn.
  ptKod:   { gomd: true, namn: "Nederbördstyp", var: "precipitation_type", kalla: "ptyp", enhet: "", konv: v => (isFinite(v) && v >= 0 && v < 20 ? Math.round(v) : NaN), villkor: "≥", agg: "max", std: 0, snabb: [0], bitar: 8, steg: 1, kat: ["duggregn", "regn", "snöblandat", "snö", "underkylt duggregn", "underkylt regn", "graupel/iskorn", "hagel"] },
  ptRegn:  { gomd: true, namn: "Nederbördstyp: regn/duggregn", var: "precipitation_type", kalla: "ptyp", ind: [0, 1], enhet: "", konv: v => (isFinite(v) && [0, 1].includes(Math.round(v)) ? 1 : 0), saknasSom: 0, villkor: "≥", agg: "max", std: 1, snabb: [1], bitar: 8, steg: 1 },
  ptBland: { gomd: true, namn: "Nederbördstyp: snöblandat", var: "precipitation_type", kalla: "ptyp", ind: [2], enhet: "", konv: v => (isFinite(v) && Math.round(v) === 2 ? 1 : 0), saknasSom: 0, villkor: "≥", agg: "max", std: 1, snabb: [1], bitar: 8, steg: 1 },
  ptSno:   { gomd: true, namn: "Nederbördstyp: snö (även graupel)", var: "precipitation_type", kalla: "ptyp", ind: [3, 6], enhet: "", konv: v => (isFinite(v) && [3, 6].includes(Math.round(v)) ? 1 : 0), saknasSom: 0, villkor: "≥", agg: "max", std: 1, snabb: [1], bitar: 8, steg: 1 },
  ptUnder: { gomd: true, namn: "Nederbördstyp: underkylt regn/duggregn", var: "precipitation_type", kalla: "ptyp", ind: [4, 5], enhet: "", konv: v => (isFinite(v) && [4, 5].includes(Math.round(v)) ? 1 : 0), saknasSom: 0, villkor: "≥", agg: "max", std: 1, snabb: [1], bitar: 8, steg: 1 },
  dimma: { namn: "Dimma (modellens dimandel)", var: "fog_area_fraction", enhet: "%", konv: v => Math.min(100, (v > 1.5 ? v : v * 100)), villkor: "≥", agg: "max", std: 50, snabb: [10, 30, 50, 70, 90], bitar: 8, steg: 1 },
  // 20/11 kvall (test P): 0-gradersnivan finns BARA for medlem 0 i ensemblefilen - sidan visar da medlem 0 automatiskt
  noll:  { namn: "0-gradersnivå", baraM0: true, var: "altitude_of_0_degree_isotherm", enhet: "ft", konv: v => v * FOT, villkor: "<", agg: "min", std: 2000, snabb: [5000, 3000, 2000, 1000, 500], bitar: 8,
           tabell: trappSkala([[0, 1000, 50], [1100, 5000, 100], [5500, 15000, 500], [16000, 20000, 1000]]) },
  // 10/12 kväll (Jakob "Kör"): regn = nederbörd − snöfall per medlem (härledd, bara ur det förhämtade + meteogrammet)
  regn:  { gomd: true, harled: ["nb", "sno"], namn: "Regn (nederbörd − snöfall), summa i perioden", var: "precipitation_amount_acc", enhet: "mm", konv: v => v, villkor: "≥", agg: "summa", std: 1, snabb: [0.5, 1, 2, 5, 10], bitar: 16, steg: 0.01 },
  sno:   { namn: "Snöfall, summa i perioden (vatten)", var: "snowfall_amount_acc", enhet: "mm", konv: v => v, villkor: "≥", agg: "summa", std: 2, snabb: [0.5, 1, 2, 5, 10], bitar: 16, steg: 0.01 },
  // NYTT 20/11: medelvind 10 m (gitterriktad, m/s) - bara for riskpanelens sidvind, visas inte i parameterlistan
  // 10/12: vindkomponenterna kan vara negativa - lagras med förskjutning (off) 64 m/s och steg 0,5 (förut klipptes
  // negativa till 0, så snöfall + vind räknade fel medelvind för vind från norr eller öster)
  u10:   { namn: "Vind 10 m (x)", var: "x_wind_10m", enhet: "m/s", konv: v => v, villkor: "≥", agg: "max", std: 0, snabb: [], bitar: 8, steg: 0.5, off: 64, dold: true },
  v10:   { namn: "Vind 10 m (y)", var: "y_wind_10m", enhet: "m/s", konv: v => v, villkor: "≥", agg: "max", std: 0, snabb: [], bitar: 8, steg: 0.5, off: 64, dold: true },
  // 20/11 kvall: yttemperatur (air_temperature_0m = modellens marktemperatur/hudtemperatur, alla 30 medlemmar enligt test P)
  t0:    { namn: "Yttemperatur (0 m)", var: "air_temperature_0m", enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: 0, snabb: [2, 0, -2, -5, -10], bitar: 8,
           tabell: trappSkala([[-50, 40, 1]]) },
  // 17/12 (felrapport 38, Jakob "Kör"): daggpunkt 2 m räknas per medlem ur T 2 m och relativ fukt - bara i meteogrammen (dold på kartan)
  td:    { namn: "Daggpunkt 2 m (beräknad ur T och RH)", td: ["t2", "rh"], enhet: "°C", konv: v => v, villkor: "<", agg: "min", std: 0, snabb: [5, 2, 0, -5, -10], bitar: 8,
           tabell: trappSkala([[-60, 40, 1]]), dold: true, meteo: true },
  // 20/11 kvall (test P): havsytans temperatur heter SFX_SST (SURFEX), finns for alla 30 medlemmar; saknas over land
  sst:   { namn: "Havsytans temperatur", var: "SFX_SST", enhet: "°C", konv: v => v - 273.15, villkor: "≥", agg: "max", std: 6, snabb: [0, 2, 4, 6, 8, 10], bitar: 8,
           tabell: [-5, -4, -3, ...Array.from({ length: 241 }, (_, i) => Math.round(-20 + i) / 10), 23, 24, 25, 26, 27, 28, 30, 32, 35], konst: true, enTimme: true },   // 10/12: 0,1 °C mellan −2 och 22 (nedisningen), konst = samma hela prognosen
  t2:    { namn: "Temperatur 2 m", var: "air_temperature_2m", enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: 0, snabb: [5, 2, 0, -5, -10, -20], bitar: 8,
           tabell: trappSkala([[-50, 40, 1]]) },
  // 21/11 (matprov S): relativ fukt 2 m finns for alla 30 medlemmar - anvands for daggpunkten (rimfrost) i kombinationerna
  // 8/12 (Jakob): lufttryck vid havsytan - bara för isobarerna i frimärkskartorna (dold i listan), 0,1 hPa i 16 bitar
  qff:   { namn: "Lufttryck vid havsytan", var: "air_pressure_at_sea_level", enhet: "hPa", konv: v => v / 100, villkor: "<", agg: "min", std: 1000, snabb: [], bitar: 16, steg: 0.1, dold: true, enTimme: true },
  rh:    { namn: "Relativ fukt 2 m", var: "relative_humidity_2m", enhet: "%", konv: v => Math.min(100, v > 1.5 ? v : v * 100), villkor: "≥", agg: "max", std: 95, snabb: [70, 80, 90, 95, 100], bitar: 8, steg: 1 },
  // 9/12 (Jakob "Kör"): RESTEN AV ENSEMBLEFILEN (subset-ncml, alla 30 medlemmar) - hämtas vid behov, förhämtas INTE.
  // grupp = rubrik i listan. niv = index i 2:a dimensionen (tryckytor 300/500/700/850/925/1000 = 0-5), utanNiva = ingen
  // sådan dimension (SURFEX-fälten). vind = [x, y] -> fart. Strålning: ackumulerad J/m² -> Wh/m² (summa i perioden;
  // en timmes summa i Wh/m² = timmens medel i W/m²). Utelämnat: impulsflöden, sensibelt värmeflöde (kan vara negativt
  // ackumulerat), råhet (Z0), snödensitet, SURFEX lapp 2 och temperatur på lägsta modellnivån.
  // Kontrollerat 9/12 (09Z): CIN, gränsskiktet, utfällbart vatten, snöns vattenvärde och TKE finns bara för medlem 0;
  // sol- och långvågsinstrålning bara för medlem 0, 1, 9, 15, 16, 24; CAPE saknas för medlem 0. Resten alla 30.
  cape:  { grupp: "Konvektion och gränsskikt", namn: "CAPE", m0Det: true, var: "specific_convective_available_potential_energy", enhet: "J/kg", konv: v => Math.max(0, v), villkor: "≥", agg: "max", std: 500, snabb: [100, 300, 500, 1000, 2000], bitar: 16, steg: 1 },
  cin:   { grupp: "Konvektion och gränsskikt", namn: "CIN (konvektiv hämning) – bara medlem 0", baraM0: true, var: "atmosphere_convective_inhibition", enhet: "J/kg", konv: v => v, villkor: "≥", agg: "max", std: 50, snabb: [10, 25, 50, 100, 200], bitar: 16, tabell: trappSkala([[-2000, -200, 10], [-199, 200, 1], [210, 2000, 10]]) },
  // 19/12 kväll (Jakob): utfällbart vatten (PW) - finns bara för medlem 0 i ensemblefilen (provat 19/12; enheten står som "m" men värdena är mm = kg/m²)
  pw:    { grupp: "Konvektion och gränsskikt", namn: "Utfällbart vatten (PW) – bara medlem 0", baraM0: true, var: "lwe_thickness_of_atmosphere_mass_content_of_water_vapor", enhet: "mm", konv: v => v, villkor: "≥", agg: "max", std: 25, snabb: [10, 15, 20, 25, 30, 40], bitar: 8, steg: 0.5 },
  gsk:   { grupp: "Konvektion och gränsskikt", namn: "Gränsskiktets höjd – bara medlem 0", baraM0: true, var: "atmosphere_boundary_layer_thickness", enhet: "m", konv: v => v, villkor: "<", agg: "min", std: 200, snabb: [100, 200, 300, 500, 1000], bitar: 8, tabell: trappSkala([[0, 500, 10], [520, 2000, 20], [2050, 5000, 50]]) },
  pw:    { grupp: "Konvektion och gränsskikt", namn: "Utfällbart vatten – bara medlem 0", baraM0: true, var: "lwe_thickness_of_atmosphere_mass_content_of_water_vapor", enhet: "mm", konv: v => v, villkor: "≥", agg: "max", std: 20, snabb: [10, 15, 20, 25, 30], bitar: 16, steg: 0.1 },
  psurf: { grupp: "Konvektion och gränsskikt", namn: "Lufttryck vid marken", var: "surface_air_pressure", enhet: "hPa", konv: v => v / 100, villkor: "<", agg: "min", std: 980, snabb: [960, 980, 1000, 1010], bitar: 16, steg: 0.1 },
  swd:   { grupp: "Strålning", namn: "Solinstrålning vid marken, summa i perioden – bara 6 medlemmar", var: "integral_of_surface_downwelling_shortwave_flux_in_air_wrt_time", enhet: "Wh/m²", konv: v => v / 3600, villkor: "≥", agg: "summa", std: 500, snabb: [100, 500, 1000, 3000], bitar: 16, steg: 1 },
  swn:   { grupp: "Strålning", namn: "Netto kortvåg vid marken, summa i perioden", var: "integral_of_surface_net_downward_shortwave_flux_wrt_time", enhet: "Wh/m²", konv: v => v / 3600, villkor: "≥", agg: "summa", std: 500, snabb: [100, 500, 1000, 3000], bitar: 16, steg: 1 },
  lwd:   { grupp: "Strålning", namn: "Långvågig instrålning vid marken, summa i perioden – bara 6 medlemmar", var: "integral_of_surface_downwelling_longwave_flux_in_air_wrt_time", enhet: "Wh/m²", konv: v => v / 3600, villkor: "≥", agg: "summa", std: 3000, snabb: [1000, 3000, 6000], bitar: 16, steg: 1 },
  snodj: { grupp: "Snö, is och mark", namn: "Snödjup", var: "SFX_DSN_T_ISBA", utanNiva: true, enhet: "cm", konv: v => v * 100, villkor: "≥", agg: "max", std: 10, snabb: [1, 5, 10, 20, 50], bitar: 8, tabell: trappSkala([[0, 100, 1], [105, 400, 5]]) },
  swe:   { grupp: "Snö, is och mark", namn: "Snötäcke (vattenvärde) – bara medlem 0", baraM0: true, var: "liquid_water_content_of_surface_snow", enhet: "mm", konv: v => v, villkor: "≥", agg: "max", std: 10, snabb: [1, 5, 10, 50, 100], bitar: 16, steg: 0.1 },
  sic:   { grupp: "Snö, is och mark", namn: "Havsis (andel)", var: "SFX_SIC", enhet: "%", konv: v => Math.min(100, v > 1.5 ? v : v * 100), villkor: "≥", agg: "max", std: 50, snabb: [10, 30, 50, 70, 90], bitar: 8, steg: 1 },
  tice:  { grupp: "Snö, is och mark", namn: "Havsisens temperatur (översta skiktet)", var: "SFX_TICE_01", utanNiva: true, enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: -5, snabb: [0, -5, -10, -20], bitar: 8, tabell: trappSkala([[-60, 10, 1]]) },
  tmark: { grupp: "Snö, is och mark", namn: "Marktemperatur, översta skiktet (SURFEX)", var: "SFX_X001TG1", utanNiva: true, enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: 0, snabb: [5, 2, 0, -2, -5], bitar: 8, tabell: trappSkala([[-50, 40, 1]]) },
  tmark2:{ grupp: "Snö, is och mark", namn: "Marktemperatur, andra skiktet (SURFEX)", var: "SFX_X001TG2", utanNiva: true, enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: 0, snabb: [5, 2, 0, -2, -5], bitar: 8, tabell: trappSkala([[-50, 40, 1]]) },
  mfukt: { grupp: "Snö, is och mark", namn: "Markfukt, översta skiktet (SURFEX)", var: "SFX_X001WG1", utanNiva: true, enhet: "%", konv: v => v * 100, villkor: "≥", agg: "max", std: 30, snabb: [10, 20, 30, 40], bitar: 8, steg: 1 },
  // 9/12 em (Jakob "Lägg till alla"): resten av ensemblefilen. Sensibelt värmeflöde kan vara negativt ackumulerat ->
  // lagras med +30000 Wh/m² (skillnaden i en summa tar bort tillägget).
  shf:   { grupp: "Strålning", namn: "Sensibelt värmeflöde vid marken (nedåt +), summa i perioden", var: "integral_of_surface_downward_sensible_heat_flux_wrt_time", enhet: "Wh/m²", konv: v => v / 3600 + 30000, villkor: "≥", agg: "summa", std: 100, snabb: [50, 100, 200], bitar: 16, steg: 1 },
  taux:  { grupp: "Övrigt", namn: "Impulsflöde öst (vindens drag mot marken)", var: "downward_eastward_momentum_flux_in_air", enhet: "N/m²", konv: v => v, villkor: "≥", agg: "max", std: 0.5, snabb: [0.1, 0.5, 1], bitar: 16, tabell: Array.from({ length: 2001 }, (_, i) => +((i - 1000) * 0.005).toFixed(3)) },
  tauy:  { grupp: "Övrigt", namn: "Impulsflöde nord (vindens drag mot marken)", var: "downward_northward_momentum_flux_in_air", enhet: "N/m²", konv: v => v, villkor: "≥", agg: "max", std: 0.5, snabb: [0.1, 0.5, 1], bitar: 16, tabell: Array.from({ length: 2001 }, (_, i) => +((i - 1000) * 0.005).toFixed(3)) },
  z0:    { grupp: "Övrigt", namn: "Råhetslängd för impuls (Z0)", var: "SFX_Z0", utanNiva: true, enhet: "m", konv: v => v, villkor: "≥", agg: "max", std: 0.1, snabb: [0.01, 0.1, 0.5, 1], bitar: 16, steg: 0.001 },
  z0h:   { grupp: "Övrigt", namn: "Råhetslängd för värme (Z0H)", var: "SFX_Z0H", utanNiva: true, enhet: "m", konv: v => v, villkor: "≥", agg: "max", std: 0.01, snabb: [0.001, 0.01, 0.1], bitar: 16, steg: 0.0001 },
  zs:    { grupp: "Övrigt", namn: "Modellens markhöjd", var: "surface_geopotential", enhet: "m", konv: v => v / 9.80665, villkor: "≥", agg: "max", std: 500, snabb: [100, 300, 500, 1000], bitar: 16, steg: 1 },
  tml:   { grupp: "Övrigt", namn: "Temperatur lägsta modellnivån (ca 12 m)", var: "air_temperature_ml", enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: 0, snabb: [5, 2, 0, -5, -10], bitar: 8, tabell: trappSkala([[-50, 40, 1]]) },
  tice2: { grupp: "Snö, is och mark", namn: "Havsisens temperatur (andra skiktet)", var: "SFX_TICE_02", utanNiva: true, enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: -5, snabb: [0, -5, -10, -20], bitar: 8, tabell: trappSkala([[-60, 10, 1]]) },
  mfukt2:{ grupp: "Snö, is och mark", namn: "Markfukt, andra skiktet (SURFEX)", var: "SFX_X001WG2", utanNiva: true, enhet: "%", konv: v => v * 100, villkor: "≥", agg: "max", std: 30, snabb: [10, 20, 30, 40], bitar: 8, steg: 1 },
  wsn1:  { grupp: "Snö, is och mark", namn: "Snöns vattenvärde, översta snöskiktet (SURFEX)", var: "SFX_X001WSN_VEG1", utanNiva: true, enhet: "mm", konv: v => v, villkor: "≥", agg: "max", std: 10, snabb: [1, 5, 10, 50], bitar: 16, steg: 0.1 },
  rsn1:  { grupp: "Snö, is och mark", namn: "Snöns densitet, översta snöskiktet (SURFEX)", var: "SFX_X001RSN_VEG1", utanNiva: true, enhet: "kg/m³", konv: v => v, villkor: "≥", agg: "max", std: 300, snabb: [100, 200, 300, 400], bitar: 16, steg: 1 },
  // SURFEX "lapp 2" (patch 2 - en annan del av rutan, t.ex. skog i st f öppen mark)
  tmarkB:  { grupp: "Snö, is och mark", namn: "Marktemperatur, översta skiktet (SURFEX lapp 2)", var: "SFX_X002TG1", utanNiva: true, enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: 0, snabb: [5, 2, 0, -2, -5], bitar: 8, tabell: trappSkala([[-50, 40, 1]]) },
  tmark2B: { grupp: "Snö, is och mark", namn: "Marktemperatur, andra skiktet (SURFEX lapp 2)", var: "SFX_X002TG2", utanNiva: true, enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: 0, snabb: [5, 2, 0, -2, -5], bitar: 8, tabell: trappSkala([[-50, 40, 1]]) },
  mfuktB:  { grupp: "Snö, is och mark", namn: "Markfukt, översta skiktet (SURFEX lapp 2)", var: "SFX_X002WG1", utanNiva: true, enhet: "%", konv: v => v * 100, villkor: "≥", agg: "max", std: 30, snabb: [10, 20, 30, 40], bitar: 8, steg: 1 },
  mfukt2B: { grupp: "Snö, is och mark", namn: "Markfukt, andra skiktet (SURFEX lapp 2)", var: "SFX_X002WG2", utanNiva: true, enhet: "%", konv: v => v * 100, villkor: "≥", agg: "max", std: 30, snabb: [10, 20, 30, 40], bitar: 8, steg: 1 },
  wsnB:    { grupp: "Snö, is och mark", namn: "Snöns vattenvärde, översta snöskiktet (SURFEX lapp 2)", var: "SFX_X002WSN_VEG1", utanNiva: true, enhet: "mm", konv: v => v, villkor: "≥", agg: "max", std: 10, snabb: [1, 5, 10, 50], bitar: 16, steg: 0.1 },
  rsnB:    { grupp: "Snö, is och mark", namn: "Snöns densitet, översta snöskiktet (SURFEX lapp 2)", var: "SFX_X002RSN_VEG1", utanNiva: true, enhet: "kg/m³", konv: v => v, villkor: "≥", agg: "max", std: 300, snabb: [100, 200, 300, 400], bitar: 16, steg: 1 },
};
// NYTT 21/11 kvall: rutfargerna forstoras i canvasen (varje ruta = flera pixlar, utan utjamning) innan de blir
// <image> - Safari m.fl. struntar i image-rendering:pixelated pa SVG-bilder och suddar ut rutorna nar man zoomar.
const GAMMAL_MAX_MS = 600;   // 13/12: så länge får den gamla fältbilden ligga kvar medan den nya avkodas
// tar bort den gamla fältbilden (#kProbGammal) när de nya bilderna är avkodade - då syns ingen tom ruta emellan
function gammalBort(urls) {
  const h = $("kProbGammal"); if (!h || !h.firstChild) return;
  const bort = () => requestAnimationFrame(() => { h.textContent = ""; });
  if (!urls.length) { h.textContent = ""; return; }
  Promise.all(urls.map(u => { const im = new Image(); im.src = u; return im.decode ? im.decode().catch(() => {}) : Promise.resolve(); })).then(bort, bort);
}
function skarpaRutor(cv) {
  const f = Math.max(1, Math.min(8, Math.floor(2400 / Math.max(cv.width, cv.height)))); if (f === 1) return cv.toDataURL();
  const c2 = document.createElement("canvas"); c2.width = cv.width * f; c2.height = cv.height * f;
  const g = c2.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(cv, 0, 0, c2.width, c2.height); return c2.toDataURL();
}
function oktas(v) { return Math.min(8, (v > 1.5 ? v / 100 : v) * 8); }
// Olinjar skala for 1 byte (Jakobs forslag 16/11): fint steg dar trosklarna finns, grovt dar det inte spelar roll.
// [fran, till, steg] -> lista med alla tillatna varden. Koden ar platsen i listan.
function trappSkala(delar) { const ut = []; for (const [a, b, s] of delar) for (let v = a; v <= b + 1e-9; v += s) ut.push(Math.round(v)); return ut; }
// Kompakt lagring: varde i visningsenhet -> heltal. Hogsta koden betyder "saknas".
const SAKN = { 8: 255, 16: 65535 };
const nyKod = (pa, n) => pa.bitar === 8 ? new Uint8Array(n).fill(255) : new Uint16Array(n).fill(65535);
function koda(pa, ut, i, raa) {
  if (!isFinite(raa) && pa.saknasSom === undefined) return;   // fyllnadsvarde -> saknas (koden ar redan "saknas")
  const v = isFinite(raa) ? pa.konv(raa) : pa.saknasSom;
  if (pa.tabell) {   // narmast LAGRE varde i tabellen (binarsokning) – da blir "<" troskel exakt for trosklar som ligger i tabellen
    const T = pa.tabell; let lo = 0, hi = T.length - 1;
    if (v >= T[hi]) { ut[i] = hi; return; } if (v <= T[0]) { ut[i] = 0; return; }
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= v) lo = m; else hi = m; }
    ut[i] = lo; return;
  }
  const k = Math.round((v + (pa.off || 0)) / pa.steg); ut[i] = Math.max(0, Math.min(SAKN[pa.bitar] - 1, k));   // 10/12: off
}
// Sannolikhetsklasser (%) och farger
const PKLASS = [[5, "#fde68a"], [10, "#fbbf24"], [30, "#f97316"], [50, "#dc2626"], [70, "#9f1239"], [90, "#581c87"]];
// NYTT 19/11: "Visa" = sannolikhet, eller sjalva vardet (medel / hogsta / lagsta av medlemmarna, eller en medlem).
// Vardet ar per medlem samma som anvands for sannolikheten: hogsta (byvind), summa (nederbord) eller lagsta
// (sikt, molnbas) i perioden. Fargklasser per parameter i visningsenheten; for sikt/bas ar LAGRE varre.
// 19/11 em: byvind och nederbord fick lagre klasser (blatt) - en dag med svag vind blev kartan annars tom i vardelaget.
const VKLASS = {
  by:   [10, 15, 20, 25, 32, 35, 45, 50],
  vind10: [5, 10, 15, 20, 25, 30, 40],   // 19/12 kväll
  pw: [5, 10, 15, 20, 25, 30, 40],       // 19/12 kväll
  nb:   [0.1, 0.5, 1, 5, 10, 20, 40],
  regn: [0.1, 0.5, 1, 5, 10, 20, 40],
  ptRegn: [1], ptBland: [1], ptSno: [1], ptUnder: [1], ptKod: [0, 1, 2, 3, 4, 5, 6, 7],
  sikt: [10000, 5000, 3000, 1500, 800, 300],
  bas:  [1500, 1000, 500, 300, 200, 100],
  t0: [5, 2, 0, -5, -10, -20],
  sst: [0, 2, 4, 6, 8, 10, 12, 15],
  lag: [1, 3, 5, 7], medel: [1, 3, 5, 7], hog: [1, 3, 5, 7], tot: [1, 3, 5, 7],
  dimma: [10, 30, 50, 70, 90],
  noll: [5000, 3000, 2000, 1000, 500],
  sno: [0.1, 0.5, 1, 2, 5, 10],
  t2: [5, 2, 0, -5, -10, -20],
  // 9/12: de nya fälten ur ensemblefilen (tryckytorna läggs till i plParam)
  cape: [50, 100, 300, 500, 1000, 2000], cin: [10, 25, 50, 100, 200], gsk: [1000, 500, 300, 200, 100, 50], pw: [5, 10, 15, 20, 25, 30],
  psurf: [1010, 1000, 990, 980, 960, 940], shf: [-50, 0, 50, 100, 200, 400], taux: [-0.5, -0.1, 0.1, 0.5, 1], tauy: [-0.5, -0.1, 0.1, 0.5, 1], z0: [0.01, 0.05, 0.1, 0.5, 1, 2], z0h: [0.001, 0.005, 0.01, 0.05, 0.1],
  zs: [100, 200, 500, 1000, 1500], tml: [5, 2, 0, -5, -10, -20], tice2: [0, -2, -5, -10, -20], mfukt2: [10, 20, 30, 40, 50], wsn1: [1, 5, 10, 25, 50, 100], rsn1: [100, 200, 300, 400],
  tmarkB: [5, 2, 0, -2, -5, -10], tmark2B: [5, 2, 0, -2, -5, -10], mfuktB: [10, 20, 30, 40, 50], mfukt2B: [10, 20, 30, 40, 50], wsnB: [1, 5, 10, 25, 50, 100], rsnB: [100, 200, 300, 400], swd: [10, 50, 100, 200, 400, 800, 1600], swn: [10, 50, 100, 200, 400, 800, 1600], lwd: [200, 500, 1000, 2000, 4000, 8000],
  snodj: [1, 5, 10, 20, 50, 100], swe: [1, 5, 10, 25, 50, 100], sic: [10, 30, 50, 70, 90], tice: [0, -2, -5, -10, -20], tmark: [5, 2, 0, -2, -5, -10], tmark2: [5, 2, 0, -2, -5, -10], mfukt: [10, 20, 30, 40, 50],
};
// 9/12: tryckytorna i ensemblefilen (300, 500, 700, 850, 925, 1000 hPa = index 0-5): temperatur, vind, fukt,
// vertikalvind, turbulens (TKE) och höjd. Läggs in i PPARAM med nycklar som t850, vind500, z300 ...
const ENS_PL = [300, 500, 700, 850, 925, 1000];
(function plParam() {
  const tStd = { 300: -45, 500: -25, 700: -10, 850: 0, 925: 2, 1000: 5 }, zStd = { 300: 9000, 500: 5500, 700: 2950, 850: 1450, 925: 750, 1000: 100 };
  const vStd = { 300: 100, 500: 60, 700: 45, 850: 40, 925: 35, 1000: 30 };
  const wTab = Array.from({ length: 201 }, (_, i) => +((i - 100) * 0.05).toFixed(2));   // -5 ... +5 m/s i 0,05
  ENS_PL.forEach((p, niv) => {
    const g = "Tryckytor";
    PPARAM["t" + p] = { grupp: g, namn: "Temperatur " + p + " hPa", var: "air_temperature_pl", niv, enhet: "°C", konv: v => v - 273.15, villkor: "<", agg: "min", std: tStd[p], snabb: [tStd[p] + 5, tStd[p], tStd[p] - 5, tStd[p] - 10], bitar: 8, tabell: trappSkala([[-90, 40, 1]]) };
    VKLASS["t" + p] = [10, 5, 0, -5, -10, -20].map(x => x + tStd[p]);
    PPARAM["vind" + p] = { grupp: g, namn: "Vind " + p + " hPa", var: "x_wind_pl", vind: ["x_wind_pl", "y_wind_pl"], niv, enhet: "kt", konv: v => v * KT, villkor: "≥", agg: "max", std: vStd[p], snabb: [20, 30, 40, 60, 100], bitar: 8, steg: 1 };
    VKLASS["vind" + p] = [10, 20, 30, 40, 60, 80, 100, 130];
    PPARAM["rh" + p] = { grupp: g, namn: "Relativ fukt " + p + " hPa", var: "relative_humidity_pl", niv, enhet: "%", konv: v => Math.min(100, v > 1.5 ? v : v * 100), villkor: "≥", agg: "max", std: 90, snabb: [70, 80, 90, 95], bitar: 8, steg: 1 };
    VKLASS["rh" + p] = [50, 70, 80, 90, 95];
    PPARAM["w" + p] = { grupp: g, namn: "Vertikalvind " + p + " hPa (uppåt +)", var: "upward_air_velocity_pl", niv, enhet: "m/s", konv: v => v, villkor: "≥", agg: "max", std: 0.5, snabb: [0.1, 0.25, 0.5, 1, 2], bitar: 8, tabell: wTab };
    VKLASS["w" + p] = [0.1, 0.25, 0.5, 1, 2];
    PPARAM["tke" + p] = { grupp: g, namn: "Turbulens (TKE) " + p + " hPa – bara medlem 0", baraM0: true, var: "turbulent_kinetic_energy_pl", niv, enhet: "m²/s²", konv: v => v, villkor: "≥", agg: "max", std: 1, snabb: [0.25, 0.5, 1, 2, 4], bitar: 8, steg: 0.05 };
    VKLASS["tke" + p] = [0.25, 0.5, 1, 2, 4];
    PPARAM["z" + p] = { grupp: g, namn: "Höjd " + p + " hPa", var: "geopotential_pl", niv, enhet: "m", konv: v => v / 9.80665, villkor: "<", agg: "min", std: zStd[p], snabb: [zStd[p] - 100, zStd[p]], bitar: 16, steg: 1 };
    VKLASS["z" + p] = [80, 40, 0, -40, -80, -120].map(x => x + zStd[p]);
  });
})();
// 2:a dimensionen i en ensemblefråga (nivå), tom för fält utan den
const pniv = pa => pa.utanNiva ? "" : "[" + (pa.niv || 0) + "]";
// 9/12 (Jakob): medlem 0 saknas i ensemblefilen -> hämtas ur det-filen (sikt, molnbas, CAPE ...)
const m0Det = v => v === "sikt" || v === "bas" || !!(PPARAM[v] && PPARAM[v].m0Det);
// 30/11 (Jakob): valbara fargskalor for molnbas - galler Sannolikhet (vardelagen), Karta m0 och Observationer.
// Granserna ar OVRE grans for klassen i ft; etiketterna i hft (hundratal fot) som i stationsplottarna. Valet sparas (mt:basSkala).
const BAS_GR = [200, 400, 600, 800, 1000, 1500, 2000, 3000, 4000, 5000, 8000, 10000, 13000, 15000, 20000, 25000, 30000, 45000, 60000, Infinity];
const BAS_UPPE = ["#fde68a", "#d9f99d", "#86efac", "#22c55e", "#2dd4bf", "#67e8f9", "#38bdf8", "#3b82f6", "#1d4ed8", "#818cf8", "#c7d2fe"];   // 40 hft och uppat
const BAS_SKALOR = {
  lila: { namn: "Fin, lila längst ner", f: ["#2e1065", "#581c87", "#7e22ce", "#a21caf", "#db2777", "#dc2626", "#ea580c", "#f59e0b", "#facc15", ...BAS_UPPE] },
  brun: { namn: "Fin, brun längst ner", f: ["#3b1a08", "#5c2a0d", "#7c3a12", "#9a4a1a", "#b8652e", "#dc2626", "#ea580c", "#f59e0b", "#facc15", ...BAS_UPPE] },
  // 30/11 (Jakob): brunt under 400 ft, röda 400-1000 ft, tydligt färgbyte (gult) när 1000 ft passeras
  flyg: { namn: "Flyg: brun < 400, röd < 1000 ft", gr: [200, 400, 500, 700, 1000, 1500, 2000, 3000, 5000, 10000, Infinity],
    f: ["#3b1a08", "#8b4513", "#7f1d1d", "#dc2626", "#f87171", "#facc15", "#d9f99d", "#86efac", "#22c55e", "#38bdf8", "#c7d2fe"] },
  grov: { namn: "Grov (6 steg)", gr: [200, 500, 1000, 1500, 3000, Infinity], f: ["#a21caf", "#dc2626", "#f97316", "#facc15", "#86efac", "#16a34a"] },
};
const basSkalaNamn = () => { const k = typeof lasa === "function" ? lasa("mt:basSkala") : null; return BAS_SKALOR[k] ? k : "lila"; };
const basSkala = () => { const s = BAS_SKALOR[basSkalaNamn()]; return { gr: s.gr || BAS_GR, f: s.f }; };
const basKlass = ft => { if (!isFinite(ft)) return -1; const { gr } = basSkala(); for (let i = 0; i < gr.length; i++) if (ft < gr[i]) return i; return gr.length - 1; };
const basFarg = ft => { const k = basKlass(ft); return k < 0 ? null : basSkala().f[k]; };
const basEtiketter = () => { const { gr } = basSkala(); return gr.map((g, i) => { const a = i ? gr[i - 1] / 100 : 0; return isFinite(g) ? a + "–" + g / 100 : "> " + a; }); };
// Forklaring (fargrutor + valbar skala) - lagger in i behallaren f; nar = vad som ska ritas om nar skalan byts
function basForklaring(f, nar, msl) {   // msl = visa valet över mark/över havet (1/12)
  const sk = basSkala(), et = basEtiketter(), rub = document.createElement("span"); rub.textContent = "Molnbas (hft):"; rub.style.fontWeight = "700"; f.append(rub);
  sk.f.forEach((c, i) => { const sp = document.createElement("span"), r = document.createElement("i"); r.className = "pruta"; r.style.background = c; sp.append(r, et[i]); f.append(sp); });
  const sel = document.createElement("select"); sel.className = "skalaVal"; sel.title = "Välj färgskala för molnbas (gäller alla flikar)"; sel.style.marginLeft = "6px";
  for (const [k, s] of Object.entries(BAS_SKALOR)) sel.add(new Option(s.namn, k)); sel.value = basSkalaNamn();
  sel.addEventListener("change", () => { lagra("mt:basSkala", sel.value); if (typeof m0BasSkala === "function") m0BasSkala(); if (nar) nar(); });
  f.append(sel);
  // 1/12 (Jakob): molnbas över marken (modellens) eller över havet (MSL = bas + modellens markhöjd, terrang.js)
  if (msl && typeof basMsl !== "undefined") {
    const m = document.createElement("select"); m.title = "Molnbas över modellens mark (AGL) eller över havet (MSL = bas + modellens markhöjd). Gäller värdelägena och MBR0, inte sannolikheten."; m.style.marginLeft = "6px";
    m.add(new Option("över marken", "nej")); m.add(new Option("över havet (MSL)", "ja")); m.value = basMsl ? "ja" : "nej";
    m.addEventListener("change", async () => { basMsl = m.value === "ja"; lagra("mt:basMsl", m.value); if (basMsl) await terrLadda(); if (nar) nar(); });
    f.append(m);
  }
}
const VFARG_ALLA = ["#dbeafe", "#93c5fd", "#fde68a", "#fbbf24", "#f97316", "#dc2626", "#9f1239", "#581c87"];
// 22/11: nederbord (och regn) i gront - ljust = lite, morkt = mycket, allra mest lila. Anvands aven av Karta m0.
const PAL_NB = ["#dcfce7", "#bbf7d0", "#86efac", "#22c55e", "#15803d", "#14532d", "#a21caf"];
// 22/11 kvall: snofall likadant men i blatt (ljust = lite, morkt = mycket, mest = lila)
const PAL_SNO = ["#e0f2fe", "#bae6fd", "#7dd3fc", "#38bdf8", "#0284c7", "#1e3a8a", "#a21caf"];
const VPAL = { nb: PAL_NB, regn: PAL_NB, sno: PAL_SNO };
// 10/12 kväll: finns parametern i den förhämtade översikten? Härledda (regn) kräver alla sina delar.
const svHarV = (idx, v) => !!idx && (PPARAM[v].harled ? PPARAM[v].harled.every(x => idx.v.includes(x)) : idx.v.includes(PPARAM[v].kalla || v));
// 7/12 (Jakob "Kör"): Favoriter, Nederbörd MBR0 - samma mm-klasser, men färgen efter medlem 0:s nederbördstyp i rutan.
// Typkod (precipitation_type): 0/1 regn/duggregn, 2 snöblandat, 3 snö (6 graupel, 7 hagel räknas som snö), 4/5 underkylt.
// Över flera timmar: den typ som gav mest av mängden. Knappen "Typfärg" i raden slår av/på (mt:favNbTyp).
const NB_TYPPAL = {
  sno:   ["#eef2ff", "#c7d2fe", "#a5b4fc", "#818cf8", "#4f46e5", "#312e81", "#1e1b4b"],
  bland: ["#fae8ff", "#f5d0fe", "#f0abfc", "#e879f9", "#c026d3", "#86198f", "#4a044e"],
  under: ["#ffedd5", "#fed7aa", "#fdba74", "#fb923c", "#ea580c", "#dc2626", "#7f1d1d"],
};
const NB_TYPNAMN = { regn: "regn", sno: "snö", bland: "snöblandat", under: "underkylt" };
const nbTypKlass = k => k === 0 || k === 1 ? "regn" : k === 2 ? "bland" : k === 3 || k === 6 || k === 7 ? "sno" : k === 4 || k === 5 ? "under" : null;
const favNbTypPa = () => lasa("mt:favNbTyp") !== "av";
// typkarta (medlem m) för ett område och perioden: 0 = ingen/okänd, 1 regn, 2 snö, 3 snöblandat, 4 underkylt
// 11/12: medlem m:s typkod för ett fint område (2,5 km) ur en grövre sparad typ (5 km) - närmaste grova ruta
async function nbTypGrov(o, t, m) {
  for (const vv of ["ptKod", "ptyp"]) {
    const e = P.index.find(x => x.dtg === o.dtg && x.v === vv && x.s > 1 && x.tider.includes(t) && x.y0 <= o.y0 && x.y1 >= o.y1 && x.x0 <= o.x0 && x.x1 >= o.x1); if (!e) continue;
    const S = e.s, r = v => Math.round(v / S) * S, yc0 = e.y0 + r(o.y0 - e.y0), yc1 = e.y0 + r(o.y1 - e.y0), xc0 = e.x0 + r(o.x0 - e.x0), xc1 = e.x0 + r(o.x1 - e.x0);
    const oc = { ...o, v: vv, s: S, y0: yc0, y1: yc1, x0: xc0, x1: xc1, ny: (yc1 - yc0) / S + 1, nx: (xc1 - xc0) / S + 1 };
    const dc = await timData(oc, t); if (!dc) continue;
    const n = o.ny * o.nx, nc = oc.ny * oc.nx, ut = new dc.constructor((m + 1) * n);
    for (let y = 0; y < o.ny; y++) { const yy = Math.min(oc.ny - 1, Math.max(0, Math.round((o.y0 + y * o.s - yc0) / S)));
      for (let x = 0; x < o.nx; x++) { const xx = Math.min(oc.nx - 1, Math.max(0, Math.round((o.x0 + x * o.s - xc0) / S))); ut[m * n + y * o.nx + x] = dc[m * nc + yy * oc.nx + xx]; } }
    return ut;
  }
  return null;
}
async function nbTypGrid(o, lista, m) {
  // 8/12 (Jakob "ja"): saknas medlem 0:s typ i körningen (det-körningen var inte klar vid förhämtningen) tas typen
  // från förra körningens medlem 0 (ENS_LAGG_H h äldre, samma giltighetstid). Typen sparas bara för medlem 0
  // (bara_m0 i forhamta.py). Märks med .ers så att kartan säger det. Gamla filer rensas av svM0Rensa.
  let ers = false, ot = o, dt = 0;
  if (m === 0) { try { const idx = await svIndex(); if (idx && idx.dtg === o.dtg && (idx.m0_saknas || []).includes("ptyp")) {
    ers = true; dt = ENS_LAGG_H; ot = { ...o, dtg: dtgText(new Date(dtgDatum(o.dtg).getTime() - ENS_LAGG_H * 3600e3)) };
    const sk = saknadeTimmar({ ...ot, v: "ptKod" }, lista.map(t => t + dt)); if (sk.length) await svFas({ ...ot, v: "ptKod" }, sk); } } catch (e) {} }
  const n = o.ny * o.nx, vikt = new Float32Array(n * 5); let fanns = false;
  for (const t of lista) {
    let d = null; for (const vv of ["ptKod", "ptyp"]) { d = await timData({ ...ot, v: vv }, t + dt); if (d) break; }
    // 11/12 (Jakob felrapport 2: "ingen snö i 2,5 km-området"): typen finns bara förhämtad i 5 km - detaljrutan (2,5 km)
    // tar då typen från närmaste 5 km-ruta i översikten (förut: ingen typ alls -> allt ritades som regn)
    if (!d && ot.s === 1) d = await nbTypGrov(ot, t + dt, m);
    if (!d) continue; fanns = true;
    const a1 = await timData({ ...o, v: "nb" }, t), a0 = t > 0 ? await timData({ ...o, v: "nb" }, t - 1) : null, ms = SAKN[16];
    for (let p = 0; p < n; p++) { const k = nbTypKlass(d[m * n + p]); if (!k) continue;
      let w = 1; if (a1 && a0 && a1[m * n + p] !== ms && a0[m * n + p] !== ms) w = Math.max(0.001, a1[m * n + p] - a0[m * n + p]);
      vikt[p * 5 + { regn: 1, sno: 2, bland: 3, under: 4 }[k]] += w; }
  }
  if (!fanns) return null;
  const ut = new Uint8Array(n); for (let p = 0; p < n; p++) { let b = 0, bv = 0; for (let k = 1; k < 5; k++) if (vikt[p * 5 + k] > bv) { bv = vikt[p * 5 + k]; b = k; } ut[p] = b; }
  ut.ers = ers; return ut;
}
// laddar medlem 0:s typ för perioden i bakgrunden (förhämtat, samma filer som Typkarta MBR0) och ritar om
async function favTypLadda(lista) {
  const nyck = P.dtg + ":" + lista.join(","); if (P.typLaddat === nyck || P.typLaddar) return; P.typLaddar = true;
  try { const o = { ...berakna(), v: "ptKod", dtg: P.dtg, tyst: true }, sakn = saknadeTimmar(o, lista); if (sakn.length) await svFas(o, sakn); P.typLaddat = nyck; } catch (e) {}   // 31/12 (rapport 50): tyst - annars stod "Hämtar ... +4 h" kvar fast allt var klart
  P.typLaddar = false; if (lage === "p" && fav) probVisa();
}
// 1/12 (Jakob): valbar byvindsskala. "Flyg" = ofargat under 25 kt, tydliga granser vid 32 kt (orange -> magenta)
// och 40 kt (magenta -> morkt violett). Valet sparas (mt:bySkala) och galler vardelagen i Sannolikhet och Favoriter.
const BY_SKALOR = {
  flyg: { namn: "Flyg: från 25 kt, gräns 32 och 40", gr: [25, 28, 32, 36, 40, 45, 50], f: ["#fde68a", "#f59e0b", "#f0abfc", "#c026d3", "#3730a3", "#1e1b4b", "#000000"] },
  fin:  { namn: "Fin, från 10 kt", gr: [10, 15, 20, 25, 32, 35, 45, 50], f: VFARG_ALLA },
  // 8/12 (Jakob): ofärgat under 20 kt, grått 20-32 (mörknar), rött 32-45 (mörknar), lila från 45
  gra:  { namn: "Grå–röd–lila: från 20, gräns 32 och 45", gr: [20, 24, 28, 32, 36, 40, 45, 50, 55],
          f: ["#e5e7eb", "#c4c8cf", "#9ca3af", "#fca5a5", "#ef4444", "#b91c1c", "#d8b4fe", "#a855f7", "#6b21a8"] },
  // 10/12 kväll (Jakob): m/s efter Beaufort från frisk bris, grått först. Gränserna lagras i kt (fältet är i kt).
  ms:   { namn: "m/s (Beaufort): från frisk bris, kuling 13,9, storm 24,5", ms: [8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7],
          bf: ["frisk bris", "hård bris", "styv kuling", "hård kuling", "halv storm", "storm", "svår storm", "orkan"],
          f: ["#d1d5db", "#9ca3af", "#fde047", "#f59e0b", "#ef4444", "#b91c1c", "#a855f7", "#4c1d95"] },
};
BY_SKALOR.ms.gr = BY_SKALOR.ms.ms.map(x => x * 1.943844);
// m/s-text för ett byvindsvärde i kt när m/s-skalan är vald ("" annars)
function byMsText(kt) { const s = BY_SKALOR[bySkalaNamn()]; if (!s.ms || !isFinite(kt)) return ""; const m = kt / 1.943844; let n = "under frisk bris";
  s.ms.forEach((g, i) => { if (m >= g) n = s.bf[i]; }); return (m.toFixed(1)).replace(".", ",") + " m/s, " + n; }
const bySkalaNamn = () => { const k = typeof lasa === "function" ? lasa("mt:bySkala") : null; return BY_SKALOR[k] ? k : "flyg"; };
function bySkalaSatt() { const s = BY_SKALOR[bySkalaNamn()]; VKLASS.by = s.gr; VPAL.by = s.f; }
bySkalaSatt();
function byForklaringVal(f, nar) {
  const sel = document.createElement("select"); sel.className = "skalaVal"; sel.title = "Välj färgskala för byvind (gäller Sannolikhet och Favoriter)"; sel.style.marginLeft = "6px";
  for (const [k, s] of Object.entries(BY_SKALOR)) sel.add(new Option(s.namn, k)); sel.value = bySkalaNamn();
  sel.addEventListener("change", () => { lagra("mt:bySkala", sel.value); bySkalaSatt(); if (nar) nar(); });
  f.append(sel);
}
// 6/12 (Jakob): valbar siktskala. "Flyg" = som förut (färg under 10 km). "Stor" = skillnader även i större värden
// (blå/turkos 7-60 km, gul-orange-röd under 5 km). Valet sparas (mt:siktSkala), Byt skala i kartlegenden.
const SIKT_SKALOR = {
  flyg: { namn: "Flyg: under 10 km", gr: [10000, 5000, 3000, 1500, 800, 300], f: ["#fde68a", "#fbbf24", "#f97316", "#dc2626", "#9f1239", "#581c87"] },
  stor: { namn: "Stor: 1–60 km", gr: [60000, 40000, 30000, 20000, 15000, 10000, 7000, 5000, 3000, 1500], f: ["#e0f2fe", "#bae6fd", "#7dd3fc", "#38bdf8", "#0ea5e9", "#a7f3d0", "#fde68a", "#fbbf24", "#f97316", "#b91c1c"] },
};
const siktSkalaNamn = () => { const k = typeof lasa === "function" ? lasa("mt:siktSkala") : null; return SIKT_SKALOR[k] ? k : "flyg"; };
function siktSkalaSatt() { const s = SIKT_SKALOR[siktSkalaNamn()]; VKLASS.sikt = s.gr; VPAL.sikt = s.f; }
siktSkalaSatt();
function siktForklaringVal(f, nar) {
  const sel = document.createElement("select"); sel.className = "skalaVal"; sel.title = "Välj färgskala för sikt"; sel.style.marginLeft = "6px";
  for (const [k, s] of Object.entries(SIKT_SKALOR)) sel.add(new Option(s.namn, k)); sel.value = siktSkalaNamn();
  sel.addEventListener("change", () => { lagra("mt:siktSkala", sel.value); siktSkalaSatt(); if (nar) nar(); });
  f.append(sel);
}
const vfarg = v => { if (v === "bas") return basSkala().f; if (v === "ptKod") return ["#86efac", "#16a34a", "#a855f7", "#2563eb", "#fb923c", "#dc2626", "#06b6d4", "#111827"]; /* 2/12: nederbördstypens färger */ const p = VPAL[v] || VFARG_ALLA; return p.slice(Math.max(0, p.length - VKLASS[v].length)); };   // farger for parameterns klasser (de morkaste sist)
const visaLage = () => ($("pVisa") && $("pVisa").value) || "sannolikhet";
// NYTT 20/11 kvall: vilka medlemmar som raknas - alla 30, de 15 nya (0-14 = senaste korningen) eller de 15 gamla
// (15-29 = korningen 3 h tidigare). Galler kartan, tipsrutan, meteogrammet och riskpanelen.
const MEDL_URVAL = { alla: [...Array(30).keys()], nya: [...Array(15).keys()], gamla: [...Array(15).keys()].map(m => m + 15) };
const medlemmar = () => MEDL_URVAL[($("pMedl") && $("pMedl").value) || "alla"] || MEDL_URVAL.alla;
const iUrval = m => { const u = ($("pMedl") && $("pMedl").value) || "alla"; return u === "alla" || (u === "nya" ? m < 15 : m >= 15); };
// "medlem 7 i 12Z" - medlem m i den eftersläpande filen dtg: 0-14 = dtg, 15-29 = dtg - 3 h (medlem m-15)
// 20/11 sen kvall: utan klockslag (det forvaxlades med giltighetstiden) - bara medlem och vilken korning
function medlemText(m, dtg) { return "medlem " + m + (m >= 15 ? " (förra körningen)" : " (senaste körningen)"); }
// Varde i punkten p for vald visning, eller NaN
function visaVarde(agg, n, p, visa) {
  if (/^m\d+$/.test(visa)) return agg[+visa.slice(1) * n + p];
  if (visa === "m0rang") {   // NYTT 24/11: medlem 0:s rang bland de andra valda medlemmarna, 0-100 % (lika = halv)
    const v0 = agg[p]; if (!isFinite(v0)) return NaN; let u = 0, l = 0, c = 0;
    for (let m = 1; m < ENS_MEDL; m++) { if (!iUrval(m)) continue; const w = agg[m * n + p]; if (!isFinite(w)) continue; c++; if (w < v0) u++; else if (w === v0) l++; }
    return c ? (u + l / 2) / c * 100 : NaN; }
  let s = 0, c = 0, mx = -Infinity, mn = Infinity;
  for (let m = 0; m < ENS_MEDL; m++) { if (!iUrval(m)) continue; const w = agg[m * n + p]; if (!isFinite(w)) continue; s += w; c++; if (w > mx) mx = w; if (w < mn) mn = w; }
  if (!c) return NaN;
  return visa === "medel" ? s / c : visa === "max" ? mx : mn;
}
// Fargindex 0-5 for ett varde, -1 = ingen farg
function vardeKlass(v, w) {
  if (v === "bas") return basKlass(w);   // 30/11: valbar molnbasskala
  const K = VKLASS[v], lagreVarre = PPARAM[v].villkor === "<"; let k = -1;
  if (!isFinite(w)) return -1;
  for (let i = 0; i < K.length; i++) if (lagreVarre ? w < K[i] : w >= K[i]) k = i;
  return k;
}
const VISA_NAMN = { sannolikhet: "Sannolikhet", medel: "Medel av medlemmarna", max: "Högsta medlem", min: "Lägsta medlem", m0rang: "Medlem 0:s rang i ensemblen" };
// NYTT 24/11: farger for medlem 0:s rang - blatt = medlem 0 lagre an de flesta, rott = hogre; mitten (40-60 %) ofargad
const M0RANG = [[0, "#1e3a8a", "< 10 % (lägst)"], [10, "#3b82f6", "10–25 %"], [25, "#bfdbfe", "25–40 %"], [40, null, "40–60 % (mitt i)"], [60, "#fecaca", "60–75 %"], [75, "#f87171", "75–90 %"], [90, "#991b1b", "≥ 90 % (högst)"]];
const m0rangFarg = w => { let f = null; for (const k of M0RANG) if (w >= k[0]) f = k[1]; return f; };
const visaNamn = vs => VISA_NAMN[vs] || "Medlem " + vs.slice(1);

// ---------- Databas (IndexedDB) med reserv i minnet ----------
const DB = (() => {
  const minne = new Map(); let dbp = null;
  const oppna = () => dbp || (dbp = new Promise((ok, fel) => {
    try {
      try { for (const g of ["modelltittaren", "modelltittaren-kod"]) indexedDB.deleteDatabase(g); } catch (e) {}   // aldre lagringsformat
      const r = indexedDB.open("modelltittaren-kod2", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("ens");
      r.onsuccess = () => ok(r.result); r.onerror = () => fel(r.error);
    } catch (e) { fel(e); }
  }));
  const tx = (mode, f) => oppna().then(db => new Promise((ok, fel) => {
    const t = db.transaction("ens", mode), req = f(t.objectStore("ens"));
    t.oncomplete = () => ok(req ? req.result : undefined); t.onerror = () => fel(t.error); t.onabort = () => fel(t.error);
  }));
  return {
    get: k => tx("readonly", s => s.get(k)).catch(() => minne.get(k)),
    put: (k, v) => tx("readwrite", s => s.put(v, k)).catch(() => { minne.set(k, v); }),
    del: k => tx("readwrite", s => s.delete(k)).catch(() => { minne.delete(k); })
  };
})();

// ---------- Tillstand ----------
let visaOmr = lasa("mt:visaOmr") !== "nej";   // ramar runt hamtade omraden
let visaIso = lasa("mt:visaIso") === "ja";
let visaM0Linje = lasa("mt:m0Linje") === "ja";   // 20/11 kvall: medlem 0:s troskellinje over sannolikhetsfaltet      // isolinjer (NYTT 19/11), av som standard
// Isolinjer: sannolikhet 30/70 %; vardelage: fasta nivaer per parameter + troskeln. Olika utseende per niva.
// 20/11 kvall: isolinjer i sannolikhetslaget valjs fritt bland 10-90 % (av/pa-knappar, sparas i mt:isoProb)
const ISO_PROB_ALLA = [10, 20, 30, 40, 50, 60, 70, 80, 90];
function isoProbVal() { try { const a = JSON.parse(lasa("mt:isoProb") || "null"); if (Array.isArray(a)) return a.filter(x => ISO_PROB_ALLA.includes(x)).sort((a, b) => a - b); } catch (e) {} return [30, 70]; }
function isoProbNivaer() {
  const val = isoProbVal();
  return val.map((x, i) => ({ v: x / 100, namn: x + " %", ...ISO_STIL[isoStilIndex(i, val.length)] }));
}
function ritaIsoProbKnappar() {
  const c = $("pIsoProb"); if (!c) return; c.textContent = ""; const val = isoProbVal();
  for (const x of ISO_PROB_ALLA) { const b = document.createElement("button"); b.textContent = x; b.setAttribute("aria-pressed", String(val.includes(x)));
    b.addEventListener("click", () => { const nu = isoProbVal(), i = nu.indexOf(x); if (i >= 0) nu.splice(i, 1); else nu.push(x); lagra("mt:isoProb", JSON.stringify(nu));
      if (nu.length && !visaIso) { visaIso = true; lagra("mt:visaIso", "ja"); $("visaIso").setAttribute("aria-pressed", "true"); }
      ritaIsoProbKnappar(); probVisa(); });
    c.append(b); }
  $("pIsoProbFalt").hidden = visaLage() !== "sannolikhet";
}
// 19/11 kvall (Jakob): fasta isolinjer aven for sikt (3/2/1 km) och molnbas (1200/400 ft). Grovre linje = varre.
const ISO_VARDE = { by: [{ v: 32, streck: "6 3", bredd: 1.9 }, { v: 45, streck: "", bredd: 2.6 }],
  sikt: [{ v: 3000, streck: "6 3", bredd: 1.5 }, { v: 2000, streck: "3 2", bredd: 2 }, { v: 1000, streck: "", bredd: 2.6 }],
  bas: [{ v: 1200, streck: "6 3", bredd: 1.9 }, { v: 400, streck: "", bredd: 2.6 }] };
const ISO_SAKNAS = { bas: 1e6 };   // 1/12: tom molnbas = inga moln -> raknas som mycket hog bas i linjerna
// 1/12 (Jakob): dar ett finare omrade (t.ex. Detalj 2,5 km) finns ritas det grovare INTE alls - annars syns grova
// rutor genom de finare rutor som ar ofargade (under 5 %) och storlekarna blandas. Ruta (x, y) i o ar tackt om
// dess mittpunkt ligger inom nagot av omradena i fin (lista av o).
const tacktAvFinare = (o, x, y, fin) => { if (!fin || !fin.length) return false; const X = o.x0 + x * o.s, Y = o.y0 + y * o.s;
  return fin.some(q => X >= q.x0 - q.s / 2 && X <= q.x0 + (q.nx - 1) * q.s + q.s / 2 && Y >= q.y0 - q.s / 2 && Y <= q.y0 + (q.ny - 1) * q.s + q.s / 2); };
const isoFinare = (vis, r, ok) => vis.filter(q => q !== r && q.o.s < r.o.s && (!ok || ok(q))).map(q => q.o);   // 1/12
const ISO_FARG = "#111827", ISO_TROSK = { streck: "1.5 3", bredd: 2.2 };
// Marching squares: linjesegment dar falt (ny x nx, rad 0 = sodra) passerar niva. Kartkoordinater via o.
// 1/12: saknas = varde for tomma rutor (molnbas: ingen bas = molnfritt = hogt), annars hoppas de over och linjen klipps
// 1/12: utom = finare omraden (o) som ritar egna linjer - rutor helt inne i dem hoppas over (annars dubbla linjer)
function isoSegment(f, o, niva, saknas, utom) {
  let d = "";
  const inne = (ix, iy) => { if (!utom || !utom.length) return false; const x1 = o.x0 + ix * o.s, x2 = x1 + o.s, y1 = o.y0 + iy * o.s, y2 = y1 + o.s;
    return utom.some(q => x1 >= q.x0 && x2 <= q.x0 + (q.nx - 1) * q.s && y1 >= q.y0 && y2 <= q.y0 + (q.ny - 1) * q.s); };
  const X = ix => o.x0 + ix * o.s, Y = iy => KY - 1 - (o.y0 + iy * o.s);
  const ip = (a, b) => (niva - a) / (b - a);
  for (let y = 0; y < o.ny - 1; y++) for (let x = 0; x < o.nx - 1; x++) {
    if (inne(x, y)) continue;
    let a = f[y * o.nx + x], b = f[y * o.nx + x + 1], c = f[(y + 1) * o.nx + x + 1], e = f[(y + 1) * o.nx + x];
    if (saknas !== undefined) { if (!isFinite(a)) a = saknas; if (!isFinite(b)) b = saknas; if (!isFinite(c)) c = saknas; if (!isFinite(e)) e = saknas; }
    if (!isFinite(a) || !isFinite(b) || !isFinite(c) || !isFinite(e)) continue;
    const k = (a >= niva ? 1 : 0) | (b >= niva ? 2 : 0) | (c >= niva ? 4 : 0) | (e >= niva ? 8 : 0);
    if (k === 0 || k === 15) continue;
    // kantpunkter: s = sodra (a-b), o = ostra (b-c), n = norra (e-c), v = vastra (a-e)
    const P_ = {
      s: () => [X(x + ip(a, b)), Y(y)], o: () => [X(x + 1), Y(y + ip(b, c))],
      n: () => [X(x + ip(e, c)), Y(y + 1)], v: () => [X(x), Y(y + ip(a, e))] };
    const par = { 1: ["s", "v"], 2: ["s", "o"], 3: ["v", "o"], 4: ["o", "n"], 5: ["s", "o", "n", "v"], 6: ["s", "n"], 7: ["v", "n"],
      8: ["v", "n"], 9: ["s", "n"], 10: ["s", "v", "o", "n"], 11: ["o", "n"], 12: ["v", "o"], 13: ["s", "o"], 14: ["s", "v"] }[k];
    for (let i = 0; i < par.length; i += 2) { const p1 = P_[par[i]](), p2 = P_[par[i + 1]]();
      d += "M" + p1[0].toFixed(2) + " " + p1[1].toFixed(2) + "L" + p2[0].toFixed(2) + " " + p2[1].toFixed(2); }
  }
  // 6/12: kedja ihop rutornas småbitar till sammanhängande linjer - annars får varje bit egna runda ändar, och Safari
  // ritar dem som prickar längs linjen (vector-effect: non-scaling-stroke). Ger också mjukare linjer och mindre SVG.
  return d ? isoKedjor(d).map(k => "M" + k.map(p => p[0] + " " + p[1]).join("L")).join("") : d;
}
const P = { senast: null, ny: false, finns: new Set(), dtg: null, tid: [], omr: null, data: new Map(), index: [], upptagen: false, varden: null };
// index: [{ dtg, v, s, y0, y1, x0, x1, tider: [t...] }] – vilka omraden och timmar som finns sparade

// ---------- Lagring: de tva senaste korningarna, tak for disk och arbetsminne ----------
// Disk (IndexedDB): bara de SPARA_KORNINGAR senaste korningarna som har data (oavsett alder -
// vid avbrott raderas alltsa inget). Over taket tas det minst nyligen anvanda omradet bort.
// Taket = det lagsta av LAGER_MAX_MB och LAGER_ANDEL av det webblasaren tillater (annars LAGER_STD_MB).
// Arbetsminne: hogst MINNE_MAX_MB; det som slapps ligger kvar pa disken och lases in igen vid behov.
const SPARA_KORNINGAR = 4;   // 8/12: 2 -> 4 (timfilerna: medlem 15-29 återanvänds från filen 3 h äldre)
const LAGER_STD_MB = 500, LAGER_MAX_MB = 2048, LAGER_ANDEL = 0.2, MINNE_MAX_MB = 300;
let lagerTak = LAGER_STD_MB * 1048576;
async function bestamLagerTak() {
  try { const u = await navigator.storage.estimate(); if (u && u.quota > 0) lagerTak = Math.min(LAGER_MAX_MB * 1048576, u.quota * LAGER_ANDEL); } catch (e) {}
}
const storlekE = e => e.tider.length * ENS_MEDL * ((e.y1 - e.y0) / e.s + 1) * ((e.x1 - e.x0) / e.s + 1) * PPARAM[e.v].bitar / 8;
const lagerSumma = () => P.index.reduce((s, e) => s + storlekE(e), 0);
function taBortE(e) {
  for (const t of e.tider) { const k = nyckelE(e, t); DB.del(k); minneTaBort(k); }
  P.index = P.index.filter(x => x !== e);
}
// skydd = omradet som hamtas just nu (tas aldrig bort)
async function stadaLager(skydd) {
  const dtgs = [...new Set(P.index.map(e => e.dtg))].sort().reverse();
  const behall = new Set(dtgs.slice(0, SPARA_KORNINGAR)); if (P.dtg) behall.add(P.dtg);
  let andrat = false;
  for (const e of [...P.index]) if (!behall.has(e.dtg) && e !== skydd) { taBortE(e); andrat = true; }
  let sum = lagerSumma();
  while (sum > lagerTak) {
    const kand = P.index.filter(e => e !== skydd).sort((a, b) => (a.anv || 0) - (b.anv || 0));
    if (!kand.length) break;
    sum -= storlekE(kand[0]); taBortE(kand[0]); andrat = true;
  }
  if (andrat) await DB.put("index", P.index);
  visaLager();
}
function visaLager() {
  const el = $("pLager"); if (!el) return;
  const mb = lagerSumma() / 1048576;
  el.textContent = "Sparat i webbläsaren: " + (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + " av " + Math.round(lagerTak / 1048576) +
    " MB. De två senaste körningarna sparas; blir det fullt tas det minst använda området bort först.";
}
// Arbetsminnet (P.data): senast anvant sist i ordningen, aldst slapps forst
let minneByte = 0;
function minneTaBort(k) { const a = P.data.get(k); if (a) { P.data.delete(k); minneByte -= a.byteLength; } }
function minneSatt(k, arr) {
  minneTaBort(k); P.data.set(k, arr); minneByte += arr.byteLength;
  for (const [k2, a2] of P.data) {
    if (minneByte <= MINNE_MAX_MB * 1048576) break;
    if (k2 === k) continue;
    P.data.delete(k2); minneByte -= a2.byteLength;
  }
}
function minneHamta(k) { const a = P.data.get(k); if (a) { P.data.delete(k); P.data.set(k, a); } return a; }

// 10/12 (Jakob "Kör", konstigt snöfall): nederbörd och snöfall lagras i 0,01 mm (förut 0,1 mm - summan ack(slut) -
// ack(start) kunde bli fel med 0,1 mm och gav rutmönster vid små mängder). Sparat i gamla upplösningen tas bort en gång.
const STEG_VER = 3, STEG_V = new Set(["nb", "sno", "u10", "v10"]);   // 3: vindkomponenter med förskjutning
// förhämtade 16-bitarsfiler: indexets upplösning (vsteg, saknas = 0,1) -> PPARAM:s
function svOmkoda(idx, v, d) {
  const pa = PPARAM[v]; if (!pa || pa.bitar !== 16 || !d) return d;
  const fr = (idx && idx.vsteg && idx.vsteg[v]) || 0.1, f = fr / pa.steg; if (Math.abs(f - 1) < 1e-9) return d;
  const u = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) u[i] = d[i] === 65535 ? 65535 : Math.min(65534, Math.round(d[i] * f)); return u;
}
// 10/12: start (tA) och slut (tB) för en summa på olika upplösning - slutet i förhämtningens förlängning (10 km, varje
// värde fyller 2x2 rutor), starten i 5 km -> starten tas i samma punkter som förlängningen (övre vänstra rutan i
// blocket), annars blir skillnaden brus mellan upplösningarna. o = rutnätet (y0, x0, s, ny, nx).
function svLikna(o, tB, tA, dA, dtg) {
  const I = typeof SVIDX !== "undefined" ? SVIDX : null, L = I && I.lang;
  if (!dA || !L || (dtg && I.dtg !== dtg) || !L.tider.includes(tB) || L.tider.includes(tA) || !(L.s > o.s) || L.s % o.s) return dA;
  // 11/12 (Jakob felrapport 4: lodräta ränder i detaljrutan vid +37): justera bara när sluttimmens data verkligen kom ur
  // förlängningen (10 km utsmetad). Detaljrutan (2,5 km) och annat som hämtats från met.no har riktiga värden i varje ruta.
  { const ev = typeof P !== "undefined" && P.index ? P.index.find(x => innehaller(x, o) && x.tider.includes(tB) && (!o.v || x.v === o.v)) : null;
    if (!ev || (ev.lang ? !ev.lang.includes(tB) : ev.s < 2)) return dA; }   // äldre sparade (utan lang) i 5/10 km: som förut
  const n = o.ny * o.nx, nm = Math.round(dA.length / n), a2 = new dA.constructor(dA.length);
  const yr = new Int32Array(o.ny), xr = new Int32Array(o.nx);
  for (let y = 0; y < o.ny; y++) { const gy = o.y0 + y * o.s, ry = I.y0 + Math.floor((gy - I.y0) / L.s) * L.s; yr[y] = Math.max(0, Math.round((ry - o.y0) / o.s)); }
  for (let x = 0; x < o.nx; x++) { const gx = o.x0 + x * o.s, rx = I.x0 + Math.floor((gx - I.x0) / L.s) * L.s; xr[x] = Math.max(0, Math.round((rx - o.x0) / o.s)); }
  for (let m = 0; m < nm; m++) for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) a2[(m * o.ny + y) * o.nx + x] = dA[(m * o.ny + yr[y]) * o.nx + xr[x]];
  return a2;
}
async function laddaIndex() {
  P.index = (await DB.get("index")) || [];
  if ((await DB.get("sstver")) !== 1) { for (const e of P.index.filter(x => x.v === "sst")) taBortE(e); await DB.put("index", P.index); await DB.put("sstver", 1); }   // 10/12: sst i 0,1 °C
  if ((await DB.get("stegver")) !== STEG_VER) { for (const e of P.index.filter(x => STEG_V.has(x.v))) taBortE(e); await DB.put("index", P.index); await DB.put("stegver", STEG_VER); }
  await bestamLagerTak();
  await stadaLager(null);
}
const nyckelE = (e, t) => [e.dtg, e.v, e.s, e.y0, e.y1, e.x0, e.x1, t].join(":");
// 20/11 kvall: ett hamtat omrade med FINARE upplosning (t.ex. 5 km nar man ber om 10 km) duger ocksa - det
// som redan finns visas, och inget hamtas i onodan. Kraver att rutnaten ligger i fas (alltid med snappningen).
const innehaller = (e, o) => e.dtg === o.dtg && e.v === o.v && e.s <= o.s && o.s % e.s === 0 && (o.y0 - e.y0) % e.s === 0 && (o.x0 - e.x0) % e.s === 0 &&
  e.y0 <= o.y0 && e.y1 >= o.y1 && e.x0 <= o.x0 && e.x1 >= o.x1;

// ---------- Omrade ----------
// Omradet lasas till ett fast rutnat (index delbara med steget), sa att ett mindre omrade
// inuti ett hamtat alltid traffar samma punkter och kan visas utan ny hamtning.
// NYTT 20/11: "Sverige" = den forhamtade Sverigerutan (GitHub, se forhamta.py SV) - samma rektangel for alla
// 20/11: utokad till hela Ostersjon (soderut till ca 54° N, Finska viken). Rutan tas fran GitHubs index.json
// nar den finns (gamla korningar har den mindre rutan), annars SV_RUTA.
const SV_RUTA = { y0: 0, y1: 856, x0: 280, x1: 800 };   // 20/11 sen kvall: x0 312 -> 280 (ca 80 km vasterut, Skagen/Skagerrak)   // 20/11 kvall: till MEPS sydkant (~51° N), hela Finland, Baltikum
function svRektangel(s, B) { B = B || (SVIDX && SVIDX.y0 !== undefined ? SVIDX : SV_RUTA);
  return { y0: B.y0, y1: B.y0 + Math.floor((B.y1 - B.y0) / s) * s, x0: B.x0, x1: B.x0 + Math.floor((B.x1 - B.x0) / s) * s }; }
function berakna() {
  if (P.omradeOverride) return { ...P.omradeOverride, v: P.vOverride || $("pParam").value };   // 8/12: frimärkenas tryck hämtas för frimärkenas område
  const lat = parseFloat($("lat").value.replace(",", ".")), lon = parseFloat($("lon").value.replace(",", "."));
  if ($("pStorlek").value === "sv") {
    const s = Math.max(2, +$("pUppl").value), r = svRektangel(s);
    return { v: P.vOverride || $("pParam").value, s, ...r, ny: (r.y1 - r.y0) / s + 1, nx: (r.x1 - r.x0) / s + 1, lat: isFinite(lat) ? lat : 62, lon: isFinite(lon) ? lon : 16 };
  }
  if (!isFinite(lat) || !isFinite(lon)) return null;
  const f = rutaF(lat, lon), s = +$("pUppl").value, halv = +$("pStorlek").value / 2 / 2.5;
  const fyll = (c, max) => { let a = Math.floor(Math.max(0, c - halv) / s) * s, b = a + Math.ceil(2 * halv / s) * s;
    while (b > max) b -= s; if (b - a < 2 * halv - s) a = Math.max(0, b - Math.ceil(2 * halv / s) * s); return [a, b]; };
  const [y0, y1] = fyll(f.fy, LCC.ny - 1), [x0, x1] = fyll(f.fx, LCC.nx - 1);
  if (y1 < y0 || x1 < x0) return null;
  return { v: P.vOverride || $("pParam").value, s, y0, y1, x0, x1, ny: (y1 - y0) / s + 1, nx: (x1 - x0) / s + 1, lat, lon };
}
// 1/12 (Jakob): i Favoriter med Detalj galler pStorlek/pUppl detaljrutan. medOversikt kor fn med oversiktens
// instaellningar (de sparade i P.detaljSpar), sa att oversikten utanfor detaljen ocksa far nya timmar.
function medOversikt(fn) {
  if (!(fav && P.detalj && P.detaljSpar)) return fn();
  const st = $("pStorlek").value, up = $("pUppl").value; $("pStorlek").value = P.detaljSpar.pStorlek; $("pUppl").value = P.detaljSpar.pUppl;
  let r; try { r = fn(); } catch (e) { $("pStorlek").value = st; $("pUppl").value = up; throw e; }
  if (r && typeof r.then === "function") return r.finally(() => { $("pStorlek").value = st; $("pUppl").value = up; });
  $("pStorlek").value = st; $("pUppl").value = up; return r;
}
// 1/12: ny period i Favoriter med Detalj - detaljrutan hamtar sina nya timmar i 2,5 km (fran met.no, som nar man
// tryckte Detalj), kombinationer (Snodrev m.fl.) hamtar aven oversikten (10 km). Vanliga falt: oversikten laddas av svAuto.
let favPerSenast = "";
async function favDetaljPeriod() {
  if (!fav || !P.detalj || P.upptagen) return;
  const k = [P.dtg, $("pParam").value, $("pKombo").value, $("pFran").value, $("pTill").value, $("pDt").value, P.detalj.lat, P.detalj.lon].join(":");
  if (k === favPerSenast) return; favPerSenast = k;
  P.fragar = false;
  if (typeof komboAktiv === "function" && komboAktiv()) {
    await medOversikt(() => komboHamta(false));
    if (!P.fragar) await komboHamta(false);
  } else {
    svAutoSenast = ""; await svAuto();   // oversikten (forhamtad) for de nya timmarna
    const o0 = berakna(); if (!o0 || !P.dtg) return;
    if (saknadeTimmar({ ...o0, dtg: P.dtg }, periodTimmar().lista).length) await favDetaljHamta();
    else await probVisa();
  }
}
function ritaOmrade() {
  const g = $("kOmr"); g.textContent = ""; if (lage !== "p") return;
  const o = berakna(); if (!o) return;
  const r = (e, stil) => g.appendChild(el("rect", { x: e.x0 - e.s / 2, y: KY - 1 - e.y1 - e.s / 2, width: e.x1 - e.x0 + e.s, height: e.y1 - e.y0 + e.s,
    fill: "none", "vector-effect": "non-scaling-stroke", style: stil }));
  // 30/11 (Jakob "Kör"): inga gröna ytor längre - det som finns i cachen/översikten laddas automatiskt (svAuto)
  // sparade omraden for samma parameter och korning (tunt, prickat)
  // 1/12 (Jakob): i Favoriter inga ramar - detaljen (2,5 km) ligger bara ovanpa oversikten, som syns runtom
  if (!fav) {
    for (const e of P.index) if (P.dtg && e.dtg === P.dtg && e.v === o.v) r(e, "stroke:var(--dim);stroke-width:1;stroke-dasharray:2 3");
    r(o, "stroke:var(--acc);stroke-width:2;stroke-dasharray:6 4");
  }
  $("pOmrade").textContent = Math.round((o.y1 - o.y0) * 2.5 + o.s * 2.5) + " × " + Math.round((o.x1 - o.x0) * 2.5 + o.s * 2.5) + " km, " + o.ny * o.nx + " punkter (var " + (o.s * 2.5).toLocaleString("sv-SE") + " km), mitt " + o.lat.toFixed(2) + "N " + o.lon.toFixed(2) + "E";
}

// Zooma kartan sa att omradet syns med lite marginal (bara om det ar litet i bild eller utanfor)
// 11/12 (felrapport 9): bara när OMRÅDET är nytt - inte vid varje hämtning när man stegar i tiden (då hoppade kartan ut
// till hela Sverige om man zoomat in på en del som inte innehöll Sveriges mitt). Hela Sverige: ingen automatisk zoom alls.
function zoomaTillOmrade(o) {
  if ($("pStorlek").value === "sv" || fav) return;   // 11/12 kväll: FÖRE nyckeln - annars "förbrukades" området i Favoriter och Ensemble zoomade inte in
  const nyck = [o.y0, o.x0, o.y1, o.x1, o.s].join(","); if (nyck === zoomaTillOmrade.senast) return; zoomaTillOmrade.senast = nyck;
  const w = (o.x1 - o.x0 + o.s) * 1.8, h = (o.y1 - o.y0 + o.s) * 1.8, cx = (o.x0 + o.x1) / 2, cy = KY - 1 - (o.y0 + o.y1) / 2;
  const asp = typeof kartAspekt === "function" ? kartAspekt() : KY / KX, bredd = Math.max(w, h / asp), utanfor = cx < vb.x || cx > vb.x + vb.w || cy < vb.y || cy > vb.y + vb.h;
  if (utanfor || bredd < vb.w * 0.5) satVb(cx - bredd / 2, cy - bredd * asp / 2, bredd);
}

// ---------- Korning ----------
// Senaste kompletta ensemblekorning (letar bakat var 3:e timme, slutar vid den senast kanda).
// 8/12: tim = true -> letar varje timme (timfilen, P.senastT); 00/03/... läses då ur subset-filen som vanligt.
async function sokEnsKorning(tim) {
  // 13/12: thredds svarar inte -> ingen sökning (den tog ca 3 min och skrev över statusraden); senast kända eller den förhämtade
  if (await threddsNere()) { const k0 = tim && P.senastT && (!P.senast || dtgDatum(P.senastT) > dtgDatum(P.senast)) ? P.senastT : P.senast; if (k0) return k0; const sv = await svIndex(); return sv && sv.dtg ? sv.dtg : null; }
  const d = new Date(); d.setUTCMinutes(0, 0, 0); if (!tim) d.setUTCHours(d.getUTCHours() - d.getUTCHours() % 3);
  const steg = tim ? 1 : 3, kand = () => tim && P.senastT && (!P.senast || dtgDatum(P.senastT) > dtgDatum(P.senast)) ? P.senastT : P.senast;
  let kontakt = false;
  for (let i = 0; i <= 18 / steg; i++) {
    const dtg = dtgText(new Date(d.getTime() - i * steg * 3600e3)), k = kand();
    if (arTrasig(dtg, "ens")) continue;   // 5/12: svarar inte just nu -> närmast äldre
    if (k && !arTrasig(k, "ens") && dtgDatum(dtg) <= dtgDatum(k)) return k;
    status("Letar senaste ensemblekörning " + dtg + (arTim(dtg) ? " (timfil)" : "") + " …");
    if (await ensFinns(dtg)) { P.ny = !!k && dtgDatum(dtg) > dtgDatum(k);
      if (arTim(dtg)) P.senastT = dtg; else { P.senast = dtg; lagra("mt:ensSenast", dtg); } nyKorningInfo(); return dtg; }
    if (P.svar.st !== 0) kontakt = true;
    else if (!kontakt && i >= (tim ? 3 : 1)) break;   // tva forsok utan nagon kontakt alls -> servern nas inte, sluta leta (8/12: timfil: fyra - en fil som inte finns an svarar utan CORS = "ingen kontakt")
  }
  const k = kand();
  if (!k && !kontakt) throw new Error(varforEj(""));
  return arTrasig(k, "ens") ? null : k;
}
// Finns korningen komplett pa servern? Svaret sparas under besoket.
const ENS_KOLL_S = 12;
async function ensFinns(dtg) {
  if (P.finns.has(dtg)) return true;
  // 20/11 kvall: max 12 s - en korning som haller pa att skrivas kan fa thredds att tanka i over 100 s
  // (det kostade 1 min 50 s fore en hamtning 20/11 16:11). Inget svar = raknas som "finns inte an".
  const r = await hamta(BAS + ENS_FIL(dtg) + ".ascii?time", false, false, ENS_KOLL_S);
  const m = r.st === 200 ? r.txt.match(/\ntime\[(\d+)\]/) : null;
  P.svar = { st: r.st, n: m ? +m[1] : 0 };   // for felmeddelandet
  if (m && +m[1] >= ENS_TIDER) { P.finns.add(dtg); return true; }
  return false;
}
// Varfor en korning inte kunde anvandas, i klartext
function varforEj(dtg) {
  const s = P.svar || { st: 0, n: 0 };
  if (s.st === 0) return "Ingen kontakt med thredds.met.no (nätet, eller servern svarar inte just nu). Försök igen om en stund.";
  if (s.st === 200) return "Körningen " + dtg + " är inte klar än (" + s.n + " av " + ENS_TIDER + " timmar finns). Välj en tidigare körning eller vänta.";
  if (s.st === 404) return "Körningen " + dtg + " finns inte på servern (inte publicerad än, eller redan borttagen).";
  return "Körningen " + dtg + " gick inte att läsa (svar " + s.st + ").";
}
// Byter aktiv korning och behaller samma KLOCKSLAG for Fran/Till (inte samma prognostimme).
function bytKorning(nyDtg) {
  if (!nyDtg || nyDtg === P.dtg) { P.dtg = nyDtg || P.dtg; fyllTider(); return; }
  const gam = P.dtg, flytt = gam ? (dtgDatum(gam) - dtgDatum(nyDtg)) / 3600e3 : 0, kl = v => Math.max(0, Math.min(ENS_TIDER - 1, v + flytt));
  const a = +$("pFran").value + 0, b = +$("pTill").value + 0;
  P.dtg = nyDtg; fyllTider(); $("pFran").value = kl(a); $("pTill").value = kl(b);
}
// Korningslistan: "senaste" plus korningarna det senaste dygnet (var 3:e timme).
// 8/12: "färskast" = timfilen (varje timme) när parametern finns där, och timkörningarna det senaste dygnet.
function korningsListaP() {
  const sel = $("pKorningVal"), val = sel.value || lasa("mt:pKorningVal") || "senaste";
  const d = new Date(); d.setUTCMinutes(0, 0, 0);
  sel.innerHTML = ""; sel.add(new Option("senaste", "senaste"));
  for (let i = 0; i <= 24; i++) { const s = dtgText(new Date(d.getTime() - i * 3600e3)); sel.add(new Option(s + (arTim(s) ? " · timfil" : ""), s)); }
  sel.title = "MEPS kör 5 medlemmar varje timme. En timkörning (· timfil) har byvind, nederbörd, snöfall, total molnmängd, dimma, " +
    "temperatur, fukt och tryck nya; sikt, molnbas, molnskikt, nederbördstyp m.m. kommer från närmast äldre körning 00, 03 … 21Z.";
  sel.value = val === "tim" ? "senaste" : val; if (!sel.value) sel.value = "senaste";
}
// Vilken korning ska anvandas nu? (hamtar listan over korningar fran servern vid behov)
async function aktivKorning() {
  const val = $("pKorningVal").value;
  // 6/12 (Jakob: Favoriter snurrar när thredds.met.no inte svarar): i Favoriter räcker den förhämtade körningen - fråga inte
  // thredds om den finns (det väntade i minuter och blockerade inläsningen av översikten)
  if (fav && SVIDX && SVIDX.dtg && (val === "senaste" || val === "tim" || val === SVIDX.dtg)) { if (P.dtg !== SVIDX.dtg) bytKorning(SVIDX.dtg); return SVIDX.dtg; }
  // 13/12: thredds svarar inte -> den förhämtade översiktens körning direkt, också i Ensemble-fliken (ingen sökning)
  if ((val === "senaste" || val === "tim") && await threddsNere()) { const sv = await svIndex(); if (sv && sv.dtg) { if (P.dtg !== sv.dtg) bytKorning(sv.dtg); return sv.dtg; } }
  if (val === "senaste" || val === "tim") { const s = await sokEnsKorning(true);
    // 5/12 (Jakob: Favoriter "står och tuggar"): sökningen tar en stund - har körningen valts om under tiden (Favoriter sätter
    // den förhämtade körningen) ska svaret inte skriva över valet. Förut kunde en nyare körning än den förhämtade vinna, och
    // Favoriter väntade då för evigt på en översikt som inte finns för den körningen.
    const nu = $("pKorningVal").value; if (nu !== val) { if (nu !== "senaste" && nu !== "tim") { if (P.dtg !== nu) bytKorning(nu); return nu; } return P.dtg; }
    if (s) bytKorning(s); return s; }
  if (!await ensFinns(val)) throw new Error(varforEj(val));
  bytKorning(val); return val;
}
function tidText(t) {
  if (!P.dtg) return "+" + t;
  const d = new Date(dtgDatum(P.dtg).getTime() + t * 3600e3);
  return VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + "Z";   // 20/11 kvall: utan ledtid nar korningen ar kand
}
function fyllTider() {
  const f = $("pFran"), t = $("pTill"), fv = f.value, tv = t.value;
  f.innerHTML = ""; t.innerHTML = "";
  for (let i = 0; i < ENS_TIDER; i++) { f.add(new Option(tidText(i), i)); t.add(new Option(tidText(i), i)); }
  f.value = fv || "0"; t.value = tv || f.value;   // 21/11 natt: standard = en timme (perioden dras ut i tidslinjen)
  const k = $("pKorning"); k.textContent = P.dtg ? P.dtg + " (30 medlemmar, +0 till +" + (ENS_TIDER - 1) + " h) " : "–";
  if (P.dtg && arTim(P.dtg)) k.insertAdjacentHTML("beforeend", '<span class="dim" title="MEPS kör 5 medlemmar i timmen. Byvind, nederbörd, snöfall, moln totalt, dimma, temperatur, fukt och tryck är från den här timmen; övriga fält från ' + treTim(P.dtg) + '.">– timkörning' + (timOk() ? "" : ", fältet från " + treTim(P.dtg).slice(9, 12)) + ' </span>');
  if (P.dtg && !["senaste", "tim"].includes($("pKorningVal").value)) k.insertAdjacentHTML("beforeend", '<span class="vald">– vald körning</span>');
  else if (P.dtg && P.ny) k.insertAdjacentHTML("beforeend", '<span class="ny">– NY KÖRNING</span>');
}

// ---------- Hamta ----------
function saknadeTimmar(o, lista) {
  return lista.filter(t => !P.index.some(e => innehaller(e, { ...o, dtg: P.dtg }) && e.tider.includes(t)));
}
// Timmarna som anvands for perioden. Tidsupplosning 3 eller 6 h: bara timmar delbara med steget
// (00, 03, 06 ... UTC relativt korningen). Nederbord (summa) behover bara start och slut.
// 21/11 natt: vad "Hamta falt" hamtar - vald period, eller fler timmar framat fran periodens start (valet pHamtVal).
// Automatisk hamtning (nar man stegar/drar) hamtar bara det som behovs for perioden.
function hamtLista(auto) {
  const per = periodTimmar().lista, v = $("pHamtVal") ? $("pHamtVal").value : "per";
  if (auto || v === "per" || P.listaOverride) return per;
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  const pa = PPARAM[$("pParam").value], dt = +$("pDt").value || 1;
  const fran = v === "alla" ? 0 : a, till = v === "alla" ? ENS_TIDER - 1 : Math.min(ENS_TIDER - 1, Math.max(b, a + +v));
  const ut = new Set(per); for (let t = pa.agg === "summa" ? Math.max(0, fran - 1) : fran; t <= till; t++) if (pa.agg === "summa" || t % dt === 0 || t === till) ut.add(t);
  return [...ut].sort((x, y) => x - y);
}
function periodTimmar() {
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  if (P.listaOverride) return { a, b, fran: a, lista: P.listaOverride, dt: +$("pDt").value };   // 21/11: kombinationer (kombo.js)
  const pa = PPARAM[$("pParam").value], dt = +$("pDt").value;
  // 3/12: i Favoriter finns +39..+60 bara var 3:e timme (förhämtad förlängning i 10 km)
  const favNu = (() => { try { return fav; } catch (e) { return false; } })();
  const LG = favNu ? svLang() : null, L = LG ? LG.L : Infinity, m3 = LG ? LG.m : 0, ok3 = t => t <= L || r3(t, m3) === 0;
  let fran = pa.agg === "summa" && a > 0 ? a - 1 : a;   // nederbord: summan = ack(b) - ack(a-1)
  if (pa.agg === "summa" && !ok3(fran)) fran = Math.max(0, Math.max(L, fran - r3(fran, m3)));   // efter +36: närmaste tid före (11/12: sista timvärdet om det ligger närmare)
  // 11/12 (Jakob felrapport 4 och Bild 1 10/12): sluttiden i luckan mellan sista timvärdet och första förlängningstiden
  // flyttades BAKÅT - förbi starten (t.ex. +37 -> +35 med start +36). Då saknades starten och hela summan sedan
  // körningens start ritades (31 mm "på en timme", ränder av skurbanden). Nu flyttas sluttiden FRAMÅT till närmaste
  // förlängningstid (+37 -> +38, summan +36..+38) - och bakåt bara om den framåt inte finns.
  if (pa.agg === "summa" && !ok3(b)) { const upp = b + (3 - r3(b, m3)) % 3, sist = LG && LG.sist ? LG.sist : Infinity;
    b = upp <= sist ? upp : b - r3(b, m3); }
  if (pa.agg === "summa" && fran >= b && b > 0) fran = Math.max(0, ok3(b - 1) ? b - 1 : Math.max(L, b - 1 - r3(b - 1, m3)));   // aldrig start efter slut
  let lista;
  if (pa.agg === "summa") lista = fran < b ? [fran, b] : [b];
  else { lista = []; for (let t = a; t <= b; t++) if ((t % dt === 0 || t > L) && ok3(t)) lista.push(t); if (!lista.length) lista = [a]; }
  return { a, b, fran, lista, dt };
}
// NYTT 19/11 kvall - FASTA BLOCK (delad cache i mellanservern):
//  * Omradet som hamtas "snapps" ut till jamna rutor om ENS_SNAPP gitterpunkter (i vald upplosning). Tva kolleger som
//    klickar nara varandra (inom ca 20 km vid 2,5 km) staller da exakt samma fraga -> Cloudflare svarar ur cachen.
//    Lite overhamtning (hogst ENS_SNAPP-1 punkter per sida), men aldrig fler anrop an forut.
//  * Tiden hamtas i fasta block +0-12, +12-24, +24-36 ... (13 timmar, var 3:e/6:e timme om det ar valt).
//    Nederbord behover bara start och slut och hamtas timme for timme.
//  * Medlemmarna hamtas i tva halvor: 0-14 och 15-29. Finns forra korningens data sparad (15-29 = 0-14 dar,
//    3 h forskjutet) hoppas andra halvan over.

// ===================================================================
//  REGISTRET - "snabbt i mellanserverns cache" (NYTT 19/11 natt)
//  Mellanservern bokfor varje lyckad hamtning fran thredds (D1 cachereg). Sidan laser listan och:
//   * visar omradena som gronstreckade rutor pa kartan (knappen Snabba),
//   * hamtar ALLA cachade omraden som overlappar ditt (exakt samma fraga -> svaret ur cachen, ingen thredds),
//     syr ihop dem till ditt omrade om de tacker det, annars visas de och knappen "Hamta resten" tar
//     hela ditt omrade fran thredds i ett anrop.
//  Medlem 15-29 kan ocksa komma ur forra korningens cachade medlem 0-14 (3 h forskjutet).
// ===================================================================
let REG = { t: 0, nyckel: "", rader: [] }, visaSnabb = true, visaRest = false;   // 30/11: alltid (knappen Snabba borttagen)
async function hamtaRegister(tvinga) {
  if (!P.dtg) return [];
  const dtgF = dtgText(new Date(dtgDatum(P.dtg).getTime() - ENS_LAGG_H * 3600e3)), nyckel = P.dtg + "," + dtgF;
  if (!tvinga && REG.nyckel === nyckel && Date.now() - REG.t < 60e3) return REG.rader;
  // 21/11: max 10 s - svarar registret inte hoppar vi over snabbfasen i stallet for att vanta
  try { const c = new AbortController(), tm = setTimeout(() => c.abort(), 10000);
    const r = await fetch(REG_URL + "?dtg=" + nyckel, { cache: "no-store", signal: c.signal }); clearTimeout(tm); if (r.ok) REG = { t: Date.now(), nyckel, rader: await r.json() }; } catch (e) {}
  return REG.rader;
}
// cachade omraden for vald parameter/upplosning i korningen dtg (en rad per anrop)
function regOmr(dtg, v, sGrid) { const pa_ = PPARAM[v]; if (pa_.niv !== undefined || pa_.utanNiva || pa_.vind) return [];   // 9/12: nivå-/vindfält känns inte igen i registret
  const va = pa_.var; return REG.rader.filter(r => r.typ === "omr" && r.dtg === dtg && r.var === va && r.s === sGrid && /\.dods$/.test(r.fil)); }
const regDelar = new Map();   // fraga -> Promise<{rad, data: Map(t -> Float32Array [m][y][x] for m0..m1)}>
function hamtaRegRad(r) {
  const k = r.fil + r.fraga; if (regDelar.has(k)) return regDelar.get(k);
  const pr = (async () => {
    const nt = Math.floor((r.t1 - r.t0) / r.st) + 1, nm = r.m1 - r.m0 + 1, ny = (r.y1 - r.y0) / r.s + 1, nx = (r.x1 - r.x0) / r.s + 1, n = ny * nx;
    // 21/11: cachade bitar far max 20 s och byter aldrig vag - svarar de inte hamtas omradet som vanligt i stallet
    const res = await hamta(BAS + r.fil + r.fraga, false, true, 20);
    const v = res.st === 200 && res.buf ? lasDods(res.buf, nt * nm * n) : null; if (!v) return null;
    const data = new Map(); for (let k2 = 0; k2 < nt; k2++) data.set(r.t0 + k2 * r.st, v.subarray(k2 * nm * n, (k2 + 1) * nm * n));
    return { rad: r, data, cache: res.cache, kb: res.buf.byteLength / 1024 };
  })();
  regDelar.set(k, pr); pr.then(x => { if (!x) regDelar.delete(k); });
  return pr;
}
const overlappar = (a, b) => a.y0 <= b.y1 && b.y0 <= a.y1 && a.x0 <= b.x1 && b.x0 <= a.x1;
// Snabbfasen: returnerar { antal, tackt (0-1), kb } - antal cachade bitar som lades in
// 22/11: nedrakning medan cachen kollas - registret far max 10 s och varje cachad bit max 20 s, sa vi vet ett tak
function snabbTick() {
  // 23/11: nar taket passerats star det inte "0 s kvar" (sag ut som att sidan hangt sig) utan hur lange det dragit over
  const kvar = Math.ceil((P.snabbSlut - Date.now()) / 1000);
  status("Kollar om området redan finns i mellanserverns cache" + (P.snabbN ? " – bit " + Math.min(P.snabbI, P.snabbN) + " av " + P.snabbN : " – registret") +
    (kvar > 0 ? " · högst " + kvar + " s kvar …" : " · tar längre tid än beräknat (" + (-kvar) + " s över) – mellanservern svarar långsamt, väntar …"));
}
async function snabbFas(o, oH, sakn, pa) {
  if (!visaSnabb || VAG !== "mellan" || !sakn.length) return { antal: 0, tackt: 0, kb: 0, traff: 0 };
  P.snabbN = 0; P.snabbI = 0; P.snabbSlut = Date.now() + 10000; snabbTick();
  const tick = setInterval(snabbTick, 1000);
  try { return await snabbFasInre(o, oH, sakn, pa); } finally { clearInterval(tick); P.snabbN = 0; }
}
async function snabbFasInre(o, oH, sakn, pa) {
  const ut = { antal: 0, tackt: 0, kb: 0, traff: 0 };
  await hamtaRegister(true);
  const dtgF = dtgText(new Date(dtgDatum(o.dtg).getTime() - ENS_LAGG_H * 3600e3)), ms = SAKN[pa.bitar];
  const nya = regOmr(o.dtg, o.v, o.s), gamla = regOmr(dtgF, o.v, o.s);
  // en "bit" = ett rektangel+tidsblock i nya korningen (medlemshalvorna slas ihop)
  const bitar = new Map();
  for (const r of nya) { if (!overlappar(r, oH) || !sakn.some(t => t >= r.t0 && t <= r.t1 && (t - r.t0) % r.st === 0)) continue;
    const k = [r.y0, r.y1, r.x0, r.x1, r.t0, r.t1, r.st].join(":"); if (!bitar.has(k)) bitar.set(k, []); bitar.get(k).push(r); }
  P.snabbN = bitar.size; P.snabbSlut = Date.now() + bitar.size * 20000;
  for (const [, rader] of bitar) {
    P.snabbI++; P.snabbSlut = Math.min(P.snabbSlut, Date.now() + (P.snabbN - P.snabbI + 1) * 20000);
    const b = rader[0], e0 = { dtg: o.dtg, v: o.v, s: o.s, y0: b.y0, y1: b.y1, x0: b.x0, x1: b.x1 };
    const ny = (b.y1 - b.y0) / b.s + 1, nx = (b.x1 - b.x0) / b.s + 1, n = ny * nx;
    if ((b.t1 - b.t0 + 1) * ENS_MEDL * n * ENS_BYTE[ensFormat] / 1048576 > ENS_GRANS_MB) continue;   // for stor bit
    const tider = []; for (let t = b.t0; t <= b.t1; t += b.st) if (!P.index.some(x => innehaller(x, { ...e0, ny, nx }) && x.tider.includes(t))) tider.push(t);
    if (!tider.length) continue;
    const delar = (await Promise.all(rader.map(hamtaRegRad))).filter(Boolean);
    // medlem m vid timme t: ur nya korningens rad, annars forra korningens medlem m-15 vid t+3 (samma rektangel)
    const kodat = new Map(); let komplett = true;
    for (const t of tider) {
      const arr = nyKod(pa, ENS_MEDL * n); kodat.set(t, arr);
      for (let m = 0; m < ENS_MEDL && komplett; m++) {
        let kalla = null, mi = 0;
        for (const d of delar) if (m >= d.rad.m0 && m <= d.rad.m1 && d.data.has(t)) { kalla = d.data.get(t); mi = m - d.rad.m0; break; }
        if (!kalla && m >= ENS_NYA) {
          const lokal = await timData({ ...e0, dtg: dtgF, ny, nx }, t + ENS_LAGG_H);
          if (lokal) { arr.set(lokal.subarray((m - ENS_NYA) * n, (m - ENS_NYA + 1) * n), m * n); continue; }
          const g = gamla.find(r => r.y0 === b.y0 && r.y1 === b.y1 && r.x0 === b.x0 && r.x1 === b.x1 && m - ENS_NYA >= r.m0 && m - ENS_NYA <= r.m1 && t + ENS_LAGG_H >= r.t0 && t + ENS_LAGG_H <= r.t1 && (t + ENS_LAGG_H - r.t0) % r.st === 0);
          const gd = g ? await hamtaRegRad(g) : null;
          if (gd && gd.data.has(t + ENS_LAGG_H)) { kalla = gd.data.get(t + ENS_LAGG_H); mi = m - ENS_NYA - g.m0; }
        }
        if (!kalla) { komplett = false; break; }
        for (let i = 0; i < n; i++) koda(pa, arr, m * n + i, kalla[mi * n + i]);
      }
      if (!komplett) break;
    }
    if (!komplett) continue;
    // medlem 0:s sikt/molnbas saknas i ensemblefilen -> samma det-fraga som den forsta hamtningen stallde (ligger i cachen)
    if (m0Det(o.v)) {
      let tom = true; for (const [, arr] of kodat) { for (let i = 0; i < n; i++) if (arr[i] !== ms) { tom = false; break; } if (!tom) break; }
      if (tom) try {
        const fr = enc(pa.var + "[" + b.t0 + ":" + b.st + ":" + b.t1 + "][0][" + b.y0 + ":" + b.s + ":" + b.y1 + "][" + b.x0 + ":" + b.s + ":" + b.x1 + "]");
        const nt = Math.floor((b.t1 - b.t0) / b.st) + 1, res = await hamta(BAS + DET_FIL(o.dtg) + ".dods?" + fr, false, true);
        const v = res.st === 200 && res.buf ? lasDods(res.buf, nt * n) : null;
        if (v) { ut.kb += res.buf.byteLength / 1024; for (const [t, arr] of kodat) { const k = (t - b.t0) / b.st; for (let i = 0; i < n; i++) koda(pa, arr, i, v[k * n + i]); } }
      } catch (x) {}
    }
    for (const d of delar) { ut.kb += d.kb; if (d.cache === "HIT") ut.traff++; }
    let e = P.index.find(x => x.dtg === o.dtg && x.v === o.v && x.s === o.s && x.y0 === b.y0 && x.y1 === b.y1 && x.x0 === b.x0 && x.x1 === b.x1);
    if (!e) { e = { ...e0, tider: [], lang: [] }; P.index.push(e); }   // 11/12: från met.no - riktiga värden varje timme
    for (const [t, arr] of kodat) { await DB.put(nyckelE(e, t), arr); minneSatt(nyckelE(e, t), arr); if (!e.tider.includes(t)) e.tider.push(t); }
    e.anv = Date.now(); ut.antal++;
  }
  if (!ut.antal) return ut;
  // sy ihop till ditt (snappade) omrade for de timmar dar bitarna tacker allt
  const n = oH.ny * oH.nx; let fyllda = 0, mojliga = 0;
  let eH = P.index.find(x => x.dtg === o.dtg && x.v === o.v && x.s === o.s && x.y0 === oH.y0 && x.y1 === oH.y1 && x.x0 === oH.x0 && x.x1 === oH.x1);
  for (const t of sakn) {
    const arr = nyKod(pa, ENS_MEDL * n), fylld = new Uint8Array(n);
    for (const e of P.index) {
      if (e.dtg !== o.dtg || e.v !== o.v || e.s !== o.s || !e.tider.includes(t) || !overlappar(e, oH) || e === eH) continue;
      const eny = (e.y1 - e.y0) / e.s + 1, enx = (e.x1 - e.x0) / e.s + 1, d = await timData({ ...e, ny: eny, nx: enx }, t); if (!d) continue;
      const ya = Math.max(e.y0, oH.y0), yb = Math.min(e.y1, oH.y1), xa = Math.max(e.x0, oH.x0), xb = Math.min(e.x1, oH.x1);
      for (let y = ya; y <= yb; y += o.s) for (let x = xa; x <= xb; x += o.s) {
        const iH = ((y - oH.y0) / o.s) * oH.nx + (x - oH.x0) / o.s, iE = ((y - e.y0) / e.s) * enx + (x - e.x0) / e.s;
        if (fylld[iH]) continue; fylld[iH] = 1;
        for (let m = 0; m < ENS_MEDL; m++) arr[m * n + iH] = d[m * eny * enx + iE];
      }
    }
    let c = 0; for (let i = 0; i < n; i++) c += fylld[i]; fyllda += c; mojliga += n;
    if (c === n) { if (!eH) { eH = { dtg: o.dtg, v: o.v, s: o.s, y0: oH.y0, y1: oH.y1, x0: oH.x0, x1: oH.x1, tider: [], lang: [] }; P.index.push(eH); }
      await DB.put(nyckelE(eH, t), arr); minneSatt(nyckelE(eH, t), arr); if (!eH.tider.includes(t)) eH.tider.push(t); }
  }
  ut.tackt = mojliga ? fyllda / mojliga : 0;
  await DB.put("index", P.index);
  return ut;
}

// ===================================================================
//  SVERIGEOVERSIKTEN fran GitHub (NYTT 20/11): forhamtat/ens/index.json + <DTG>/<v>_<t>.bin.gz
//  Byvind, sikt och molnbas, 5 km, +0..+36, alla 30 medlemmar, samma kodning som sidan. Ligger ditt
//  omrade inom Sverigerutan (och upplosningen ar 5, 10 eller 20 km) tas timmarna harifran - ingen thredds.
//  Hela Sverigerutan laggs in, sa kartan visar hela landet.
// ===================================================================
let SVIDX = null, SVT = 0;
// NYTT 23/11: oversikten laggs ocksa i Cloudflare R2 (via mellanservern /r2/ens/...) med ett dygns korningar (idx.korningar).
// R2 forst (ingen GitHub Pages-trafik), GitHub som reserv - och alltid GitHub med installningen "Av".
const SV_R2 = "https://modelltittaren.metvyer.workers.dev/r2/ens/";
const svR2ok = () => !(typeof VAG_LAGE !== "undefined" && VAG_LAGE === "av");
async function svIndex() {
  if (SVIDX !== null && Date.now() - SVT < 300e3) return SVIDX;
  let r2 = null, gh = null;
  if (svR2ok()) try { const r = await fetch(SV_R2 + "index.json", { cache: "no-store" }); if (r.ok) { r2 = await r.json(); r2.bas = SV_R2; } } catch (e) {}
  // 11/12 kväll: översikten publiceras inte längre på GitHub Pages (520 MB per publicering) - bara R2. Med inställningen "Av"
  // (ingen mellanserver) finns därför ingen förhämtad översikt; fälten hämtas då från met.no som för andra områden.
  // nyast vinner (R2 och GitHub skrivs i samma korning, men en av dem kan ligga efter)
  SVIDX = r2 && (!gh || r2.dtg >= gh.dtg) ? r2 : gh || false;
  if (SVIDX && r2 && SVIDX !== r2) SVIDX.korningar = r2.korningar;   // aldre korningar finns bara i R2
  SVT = Date.now(); nyKorningInfo(); return SVIDX;
}
// index for en aldre korning (bara R2)
const SVKOR = {};
async function svIndexKor(dtg) {
  if (SVKOR[dtg] !== undefined) return SVKOR[dtg];
  try { const r = await fetch(SV_R2 + dtg + "/index.json"); SVKOR[dtg] = r.ok ? { ...(await r.json()), bas: SV_R2 } : null; } catch (e) { SVKOR[dtg] = null; }
  return SVKOR[dtg];
}
// NYTT 21/11: skylt nar en ny korning finns hos met.no men den forhamtade oversikten pa GitHub annu ar fran forra.
// Da hamtas nya korningens falt fran met.no (segare), och just medan korningen skrivs kan thredds hanga en stund.
function nyKorningInfo() {
  const e = $("nyKorning"); if (!e || fav) return;   // 7/12: Favoriter har egen rad (favNyRad)
  const ny = nyastKand(), gh = SVIDX && SVIDX.dtg;
  if (!ny || !gh || dtgDatum(ny) <= dtgDatum(gh)) { e.hidden = true; return; }
  e.hidden = false;
  e.textContent = "Ny körning " + ny.slice(9, 12) + " har kommit hos met.no. Den förhämtade översikten (Favoriter, snabba Sverigefält) är från " + gh.slice(9, 12) +
    " och uppdateras nu på GitHub – det brukar ta 10–45 min. Under tiden hämtas nya körningens fält från met.no och kan gå segare; just när en körning skrivs kan thredds dessutom hänga en stund (sidan försöker då igen). Du kan välja körning " + gh.slice(9, 12) + " under Körning för att få det förhämtade direkt.";
}
function nyastKand() { return P.senastT && (!P.senast || dtgDatum(P.senastT) > dtgDatum(P.senast)) ? P.senastT : P.senast; }
setInterval(() => { const ny = nyastKand(); if (SVIDX && ny && dtgDatum(ny) > dtgDatum(SVIDX.dtg)) { SVT = 0; svIndex(); } }, 120e3);   // titta efter ny GitHub-korning
async function svFil(dtg, v, t, bas, m0) {
  // 8/12: filerna cachas ett dygn i webbläsaren - ?m0= skiljer filen före och efter att medlem 0 fyllts i
  try { let r = await fetch((bas || "forhamtat/ens/") + dtg + "/" + v + "_" + t + ".bin.gz" + (m0 ? "?m0=" + m0 : ""));

    if (!r.ok) return null;
    const gz = await r.arrayBuffer(), ds = new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"));
    const d = new Uint8Array(await new Response(ds).arrayBuffer()); d.gzKb = gz.byteLength / 1024; return d; } catch (e) { return null; }
}
// 23/11: varje parameter kan ha egen upplosning i oversikten (vinterfalten i 10 km: idx.vs = { sno: 4, ... })
const svS = (idx, v) => (idx && idx.vs && idx.vs[v]) || (idx && idx.s) || 2;
async function svFas(o, sakn) {
  let idx = await svIndex();
  if (idx && idx.dtg !== o.dtg && (idx.korningar || []).includes(o.dtg)) idx = await svIndexKor(o.dtg);   // 23/11: aldre korning ur R2
  const KV = PPARAM[o.v].kalla || o.v, IND = PPARAM[o.v].ind;   // 2/12: nederbördstypen ligger i en gemensam fil (ptyp)
  const HL = PPARAM[o.v].harled, KS = HL ? HL[0] : KV;   // 10/12 kväll: härledd parameter - rutnätet från första delen
  if (!idx || idx.dtg !== o.dtg || !svHarV(idx, o.v) || o.s % svS(idx, KS)) return { antal: 0 };
  const S = svS(idx, KS), b16 = PPARAM[o.v].bitar === 16;   // 16 bitar (nederbord/snofall): tva byte per varde, little-endian
  const r = svRektangel(o.s, idx);
  // 20/11 kvall: som snabbfasen - overlappar omradet rutan bara delvis tas den delen harifran (andelen = tackt)
  if (o.y1 < r.y0 || o.y0 > r.y1 || o.x1 < r.x0 || o.x0 > r.x1) return { antal: 0 };
  const delvis = o.y0 < r.y0 || o.y1 > r.y1 || o.x0 < r.x0 || o.x1 > r.x1;
  const tackt = ((Math.min(o.y1, r.y1) - Math.max(o.y0, r.y0)) / o.s + 1) * ((Math.min(o.x1, r.x1) - Math.max(o.x0, r.x0)) / o.s + 1) / (o.ny * o.nx);
  const e0 = P.index.find(x => x.dtg === o.dtg && x.v === o.v && x.s === o.s && x.y0 === r.y0 && x.y1 === r.y1 && x.x0 === r.x0 && x.x1 === r.x1);
  const tider = sakn.filter(t => idx.tider.includes(t) && !(e0 && e0.tider.includes(t))); if (!tider.length) return { antal: 0, delvis, tackt };
  const k = o.s / S, NY = Math.floor((idx.y1 - idx.y0) / S) + 1, NX = Math.floor((idx.x1 - idx.x0) / S) + 1, ny = (r.y1 - r.y0) / o.s + 1, nx = (r.x1 - r.x0) / o.s + 1;
  let e = P.index.find(x => x.dtg === o.dtg && x.v === o.v && x.s === o.s && x.y0 === r.y0 && x.y1 === r.y1 && x.x0 === r.x0 && x.x1 === r.x1);
  if (!e) { e = { dtg: o.dtg, v: o.v, s: o.s, ...r, tider: [] }; P.index.push(e); }
  if ((idx.m0_saknas || []).includes(KV)) e.m0s = true; else if (e.m0s === undefined) e.m0s = false;   // 8/12: hämtad medan medlem 0 saknades?
  let antal = 0, kb = 0; const lad = [];
  for (const t of tider) {
    if (!o.tyst) status("Hämtar den förhämtade översikten från GitHub: +" + t + " h …");   // 13/12: påfyllningen i bakgrunden rör inte statusraden
    // 3/12: förlängningen (+39..+60) ligger i egen upplösning (idx.lang.s, 10 km) - annan rutstorlek för de timmarna
    const lang = idx.lang && idx.lang.tider.includes(t), St = lang ? idx.lang.s : S; if (o.s % St && St % o.s) continue;   // 10 km-timmar i 5 km-vy: varje värde fyller 2x2 rutor
    const kt = o.s / St, NYt = Math.floor((idx.y1 - idx.y0) / St) + 1, NXt = Math.floor((idx.x1 - idx.x0) / St) + 1;
    let d0;
    if (HL) {   // 10/12 kväll: regn = nb − sno (båda omkodade till sidans steg, saknas om någon saknas)
      const a = await svFil(o.dtg, HL[0], t, idx.bas, ""), b = await svFil(o.dtg, HL[1], t, idx.bas, ""); if (!a || !b) continue;
      const A = svOmkoda(idx, HL[0], new Uint16Array(a.buffer, 0, a.byteLength >> 1)), B = svOmkoda(idx, HL[1], new Uint16Array(b.buffer, 0, b.byteLength >> 1)); if (A.length !== B.length) continue;
      const u = new Uint16Array(A.length); for (let j = 0; j < u.length; j++) u[j] = A[j] === 65535 || B[j] === 65535 ? 65535 : Math.max(0, A[j] - B[j]);
      d0 = new Uint8Array(u.buffer); d0.gzKb = (a.gzKb || 0) + (b.gzKb || 0); d0.klar = true;
    } else d0 = await svFil(o.dtg, KV, t, idx.bas, ["sikt", "bas", "ptyp"].includes(KV) ? ((idx.m0_saknas || []).includes(KV) ? "s" : "k") : "");
    if (!d0) continue;
    if (lang) { e.lang = e.lang || []; if (!e.lang.includes(t)) e.lang.push(t); }   // 11/12: timmen kom ur förlängningen (10 km, utsmetad)
    if (IND) { const kb_ = d0.gzKb, u = new Uint8Array(d0.length); for (let j = 0; j < d0.length; j++) u[j] = IND.includes(d0[j]) ? 1 : 0; d0 = u; d0.gzKb = kb_; }
    const d = b16 ? (d0.klar ? new Uint16Array(d0.buffer, 0, d0.byteLength >> 1) : svOmkoda(idx, KV, new Uint16Array(d0.buffer, 0, Math.floor(d0.byteLength / 2)))) : d0; if (d.length < ENS_MEDL * NYt * NXt) continue;
    kb += d0.gzKb || 0;
    let arr = d;
    if (kt !== 1) { arr = b16 ? new Uint16Array(ENS_MEDL * ny * nx) : new Uint8Array(ENS_MEDL * ny * nx);
      for (let m = 0; m < ENS_MEDL; m++) for (let y = 0; y < ny; y++) { const yi = Math.min(NYt - 1, Math.floor(y * kt)); for (let x = 0; x < nx; x++) arr[(m * ny + y) * nx + x] = d[(m * NYt + yi) * NXt + Math.min(NXt - 1, Math.floor(x * kt))]; } }
    else arr = d.subarray(0, ENS_MEDL * NYt * NXt);
    lad.push([t, arr]);
  }
  // 25/11 kvall (Jakob: "MBR0 sikt/molnbas - inga varden i fargskalan"): medlem 0 saknar sikt/molnbas i ensemblefilen,
  // och forhamtningens reserv ur det-filen svarar 404 (det-filen ar inte klar nar ensemblen forhamtas). Fyll har:
  // medlem 0 ur det-filen (samma korning) och medlem 15 (= forra korningens medlem 0) ur forra det-filen vid t+3.
  if (m0Det(o.v) && lad.length) try { kb += await svFyllM0(o, r, lad, b16 ? 65535 : 255); } catch (x) {}
  for (const [t, arr] of lad) { await DB.put(nyckelE(e, t), arr); minneSatt(nyckelE(e, t), arr); if (!e.tider.includes(t)) e.tider.push(t); antal++; }
  e.anv = Date.now(); await DB.put("index", P.index); await stadaLager(e);
  return { antal, kb, delvis, tackt };
}
async function svFyllM0(o, r, lad, ms) {
  const pa = PPARAM[o.v], ny = (r.y1 - r.y0) / o.s + 1, nx = (r.x1 - r.x0) / o.s + 1, n = ny * nx, kb0 = { kb: 0 };
  const tom = (arr, m) => { for (let i = m * n, e = i + n; i < e; i++) if (arr[i] !== ms) return false; return true; };
  const dtgF = dtgText(new Date(dtgDatum(o.dtg).getTime() - ENS_LAGG_H * 3600e3));
  const fyll = async (m, dtg, dt) => {
    const beh = lad.filter(([, arr]) => tom(arr, m)); if (!beh.length) return;
    const ts = beh.map(([t]) => t + dt), t0 = Math.min(...ts), t1 = Math.max(...ts), nt = t1 - t0 + 1;
    status("Hämtar medlem " + m + ":s " + pa.namn.split(",")[0].toLowerCase() + " ur det-körningen …");
    const fr = enc(pa.var + "[" + t0 + ":1:" + t1 + "][0][" + r.y0 + ":" + o.s + ":" + r.y1 + "][" + r.x0 + ":" + o.s + ":" + r.x1 + "]");
    const res = await hamta(BAS + DET_FIL(dtg) + ".dods?" + fr, false, true, 20); if (res.st !== 200 || !res.buf) return;   // 6/12: max 20 s (thredds kan hänga)
    const v = lasDods(res.buf, nt * n); if (!v) return; kb0.kb += res.buf.byteLength / 1024;
    for (const [t, arr] of beh) { const k = t + dt - t0; for (let i = 0; i < n; i++) koda(pa, arr, m * n + i, v[k * n + i]); }
  };
  // 6/12: högst 25 s totalt - svarar inte thredds visas översikten ändå (medlem 0 saknas då för sikt/molnbas)
  const KL = ensKalla(o.dtg, o.v), kF = dtgText(new Date(dtgDatum(KL.kor).getTime() - ENS_LAGG_H * 3600e3));   // 9/12: timkörning -> 3-timmarskörningens det
  await Promise.race([(async () => { await fyll(0, KL.kor, KL.off); await fyll(ENS_NYA, kF, KL.off + ENS_LAGG_H); })(), new Promise(r => setTimeout(r, 25000))]);
  return kb0.kb;
}
// NYTT 20/11: autoladdning fran Sverigeoversikten (GitHub) nar kartan ar tom for vald period - inget fran met.no.
// Provas en gang per kombination (korning, parameter, omrade, upplosning, period).
let svAutoSenast = "", svAutoPagar = false;
let svAutoStart = 0, svAutoIgen = false;
async function svAuto() {
  if (lage !== "p" || P.upptagen) return;
  if (svAutoPagar && Date.now() - svAutoStart < 45e3) { svAutoIgen = true; return; }   // 6/12: kom ihåg att köra igen när den pågående är klar   // 6/12: en hängande körning blockerar högst 45 s
  svAutoPagar = true; svAutoStart = Date.now();
  try {
    // nytt fonster/inkognito: ingen korning kand an -> leta senaste (ett litet anrop), sa Sverigeoversikten kan visas direkt
    if (!P.dtg && fav) { const i0 = await svIndex(); if (i0 && i0.dtg) bytKorning(i0.dtg); }   // 6/12: Favoriter frågar aldrig thredds om körningen
    if (!P.dtg && $("pKorningVal").value === "senaste") { try { await aktivKorning(); } catch (e) { return; } }
    if (!P.dtg) return;
    // 1/12: Favoriter med Detalj - oversikten (forhamtad) far ocksa de nya timmarna, inte bara detaljrutan
    if (fav && P.detalj && P.detaljSpar) { const oO = medOversikt(berakna), idx0 = await svIndex();
      if (oO && idx0 && svHarV(idx0, oO.v) && (idx0.dtg === P.dtg || (idx0.korningar || []).includes(P.dtg))) { const oo = { ...oO, dtg: P.dtg }, sk = saknadeTimmar(oo, periodTimmar().lista);
        if (sk.length) { const r = await medOversikt(() => svFas(oo, sk)); if (r && r.antal) { await probVisa(); ritaOmrade(); } } } }
    const o0 = berakna(); if (!o0) return;
    const o = { ...o0, dtg: P.dtg }, { lista } = periodTimmar(), nyckel = [o.dtg, o.v, o.s, o.y0, o.y1, o.x0, o.x1, lista.join(",")].join(":");
    if (nyckel === svAutoSenast) return; svAutoSenast = nyckel;
    let sakn = saknadeTimmar(o, lista); if (!sakn.length) return;
    let ut = "";
    // 1) Sverigeoversikten (GitHub)
    const idx = await svIndex();
    // 10/12 kväll (Jakob: "Laddar nederbörd ... (körning 15Z)" stod still): en ny förhämtad körning (16Z) kom medan
    // Favoriter var öppen. Då hoppades översikten över (krävde idx.dtg === P.dtg) och Favoriter hämtar aldrig från
    // met.no - inget hände. Nu: äldre körning läses ur R2 (idx.korningar, svFas tar rätt index) och Favoriter byter
    // till den nyare förhämtade i bakgrunden (som när man går in i fliken).
    if (fav && idx && idx.dtg && dtgDatum(idx.dtg) > dtgDatum(P.dtg) && FAVNY.direkt !== P.dtg) favBytBakgrund(idx);
    const svHar = idx && (idx.dtg === P.dtg || (idx.korningar || []).includes(P.dtg));
    if (svHar && svHarV(idx, o.v)) { const r = await svFas(o, sakn);   // 3/12: kalla (ptyp) för nederbördstyperna
      if (r.antal) { ut = "Hämtat från den förhämtade översikten (GitHub) – " + r.antal + " timmar, " + Math.round(r.kb || 0) + " kB"; sakn = saknadeTimmar(o, lista); } }
    // 2) 30/11 (Jakob "Kör"): omraden som andra redan hamtat (mellanserverns cache) - samma parameter, korning och
    //    upplosning, overlappar ditt omrade, under storleksgransen (snabbFas) - utan att fraga, inget fran met.no
    if (sakn.length && VAG === "mellan" && !PPARAM[o.v].harled) {   // 10/12 kväll: härledd (regn) finns inte hos met.no
      const snapp = (a, b, max) => { const g = ENS_SNAPP * o.s, maxA = Math.floor(max / o.s) * o.s; let lo = Math.floor(a / g) * g, hi = Math.ceil((b + o.s) / g) * g - o.s; if (hi > maxA) hi = maxA; return [lo, hi]; };
      const [hy0, hy1] = snapp(o.y0, o.y1, LCC.ny - 1), [hx0, hx1] = snapp(o.x0, o.x1, LCC.nx - 1);
      const oH = { ...o, y0: hy0, y1: hy1, x0: hx0, x1: hx1, ny: (hy1 - hy0) / o.s + 1, nx: (hx1 - hx0) / o.s + 1 };
      const st0 = $("pStatus").textContent, kl0 = $("pStatus").className;
      // 6/12: max 15 s - frågar mellanservern, som i sin tur kan vänta på ett thredds som inte svarar
      const sf = await Promise.race([snabbFas(o, oH, sakn, PPARAM[o.v]), new Promise(r => setTimeout(() => r({ antal: 0, kb: 0 }), 15000))]);
      if (!sf.antal) { $("pStatus").textContent = st0; $("pStatus").className = kl0; }   // inget i cachen -> lämna statusraden som den var
      if (sf.antal) { ut += (ut ? " + " : "Hämtat ") + "ur mellanserverns cache (andra har redan hämtat det) – " + sf.antal + " områden, " + (sf.kb / 1024).toFixed(1) + " MB"; sakn = saknadeTimmar(o, lista); }
    }
    if (!ut && fav && FAVNY.direkt === P.dtg && sakn.length) { svAutoPagar = false; setTimeout(() => probHamta(true), 0); return; }   // 7/12: "Hämta direkt" - hämta timmarna man bläddrar till
    if (ut) { await probVisa(); ritaOmrade();
      // 4/12 (Jakob): i Favoriter finns ingen Hämta fält-knapp - säg vilka timmar som saknas och varför, med länk till Sannolikhet
      if (fav && sakn.length && P.detalj) { status(ut + ". Detaljrutan (2,5 km) saknar " + sakn.map(t => "+" + t).join(", ") + " – tryck Detalj och klicka på kartan igen för att hämta de timmarna.", ""); }
      else if (fav && sakn.length) { const fin_ = idx && idx.tider ? idx.tider : [], mx = fin_.length ? Math.max(...fin_) : 36, sena = sakn.filter(t => t > mx), glapp = sakn.filter(t => t <= mx && !fin_.includes(t));
        const tx = (L) => L.map(t => "+" + t).join(", ");
        status(ut + ". Saknas i den förhämtade översikten: " + (glapp.length ? tx(glapp) + (idx && idx.lang ? " (efter +" + (Math.min(...idx.lang.tider) - 3) + " finns bara var 3:e timme: " + tx(idx.lang.tider.slice(0, 4)) + " …)" : "") : "") + (sena.length ? (glapp.length ? "; " : "") + tx(sena) + " (förhämtat finns till +" + mx + ")" : "") +
          (!glapp.length && !sena.length ? tx(sakn) + " (förhämtas fortfarande – fylls i av sig själv)" : "") + ". ", "");
        if (glapp.length || sena.length) { const l = document.createElement("a"); l.href = "#"; l.textContent = "Hämta i fliken Ensemble"; l.addEventListener("click", ev => { ev.preventDefault(); bytLage("p"); }); $("pStatus").appendChild(l); }
        else setTimeout(() => { svAutoSenast = ""; SVT = 0; svAuto(); }, 120e3); }
      else status(ut + ", inget från met.no." + (sakn.length ? " Det täcker inte allt – tryck Hämta fält för resten." : ""), ""); }
  } catch (e) {} finally { svAutoPagar = false; if (svAutoIgen) { svAutoIgen = false; setTimeout(svAuto, 0); } else fyllStart(); }
}
// ===================================================================
//  13/12 (Jakob "Kör"): PÅFYLLNING I FAVORITER - när ett förhämtat fält visas hämtas parameterns ÖVRIGA förhämtade
//  tidssteg i bakgrunden, närmast den visade timmen först, så att stegningen i tid går direkt. Allt kommer ur vårt
//  eget lager (R2) - inget från met.no. Mätt 13/12 (45 tidssteg): byvind/sikt ca 60 MB, molnbas 36 MB,
//  nederbörd/snöfall ca 115 MB var, vinterfälten 12-20 MB. Därför:
//   - telefon (grov pekare, kort skärm) och "spara data": bara FYLL_MOBIL_H timmar åt varje håll
//   - pausar när fliken inte syns (annars hämtas allt om för varje ny timkörning i en glömd flik)
//   - avbryts när parameter, körning eller område byts (ny nyckel) och när man lämnar Favoriter
//   - inte för kombinationer (Snödrev m.fl.) och inte medan medlem 0 saknas i filerna (då behövs thredds)
//  Lagret i webbläsaren städas som förut (stadaLager, lagerTak), arbetsminnet har sitt tak (MINNE_MAX_MB).
// ===================================================================
const FYLL_SAMTIDIGT = 3;      // filer som hämtas samtidigt
const FYLL_MOBIL_H = 3;        // telefon: timmar åt varje håll från den visade
const FYLL_VANTA_MS = 700;     // ms efter att fältet visats innan påfyllningen börjar (låt kartan ritas klart först)
const FYLL = { nr: 0, nyckel: "", alla: 0, klara: 0, pagar: false, mobil: false };
// 13/12 em (Jakob: "Laddas hela sikt och molnbas? Verkar inte så"): påfyllningen startades bara från svAuto, men
// Favoritknapparna hämtar det visade fältet själva och svAuto går då ur direkt (P.upptagen) - ibland kom påfyllningen
// därför inte igång förrän man stegat en gång, och raden visade förra parameterns "Alla ... är hämtade".
// Nu bevakas det som visas: fyllStart är billig (jämför en nyckel) och gör inget när inget ändrats.
const FYLL_BEVAKA_MS = 1200;
setInterval(() => { try { if (fav && lage === "p" && !document.hidden) fyllStart(); } catch (e) {} }, FYLL_BEVAKA_MS);
const fyllMobil = () => { try { return (matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600) || !!(navigator.connection && navigator.connection.saveData); } catch (e) { return false; } };
function fyllRad() {
  const e = $("favFyll"); if (!e) return;
  if (!fav || !FYLL.alla) { e.hidden = true; return; }
  e.hidden = false;
  e.textContent = FYLL.pagar ? "Fyller på tidssteg i bakgrunden: " + FYLL.klara + " av " + FYLL.alla + (FYLL.mobil ? " (telefon: ±" + FYLL_MOBIL_H + " h)" : "") + " …"
    : FYLL.klara >= FYLL.alla ? (FYLL.mobil ? "Tidsstegen ±" + FYLL_MOBIL_H + " h är hämtade – stegningen går direkt där." : "Alla förhämtade tidssteg är hämtade – stegningen i tid går direkt.") : "";
  if (!e.textContent) e.hidden = true;
}
function fyllStopp() { FYLL.nr++; FYLL.pagar = false; FYLL.nyckel = ""; FYLL.alla = 0; fyllRad(); }
async function fyllStart() {
  try {
    if (!fav || lage !== "p" || !P.dtg || P.listaOverride || (typeof komboAktiv === "function" && komboAktiv()) || P.detalj) { if (FYLL.pagar || FYLL.alla) fyllStopp(); return; }
    const o0 = berakna(); if (!o0) return;
    const mob0 = fyllMobil();   // telefon: fönstret ±FYLL_MOBIL_H följer med när man stegar (timmen ingår i nyckeln)
    const o = { ...o0, dtg: P.dtg, tyst: true }, nyckel = [o.dtg, o.v, o.s, o.y0, o.y1, o.x0, o.x1].join(":") + (mob0 ? ":" + $("pTill").value : "");
    if (nyckel === FYLL.nyckel) return;                       // pågår redan eller är klar för just detta
    // 13/12 em: något annat visas nu - stoppa den gamla påfyllningen och raden direkt (inte först när den nya kommit igång)
    if (FYLL.nyckel || FYLL.alla) { FYLL.nr++; FYLL.pagar = false; FYLL.nyckel = ""; FYLL.alla = 0; fyllRad(); }
    if (P.upptagen) return;                                   // det visade fältet hämtas just nu - bevakningen nedan kommer tillbaka
    let idx = await svIndex(); if (!idx) return;
    if (idx.dtg !== o.dtg) { if (!(idx.korningar || []).includes(o.dtg)) return; idx = await svIndexKor(o.dtg); if (!idx) return; }
    const KV = PPARAM[o.v].kalla || o.v;
    if (!svHarV(idx, o.v) || (m0Det(o.v) && (idx.m0_saknas || []).includes(KV))) { if (FYLL.pagar || FYLL.alla) fyllStopp(); return; }
    if (saknadeTimmar(o, periodTimmar().lista).length) return;   // det som visas är inte hämtat än - svAuto kommer tillbaka hit
    const nu = () => +$("pTill").value, mobil = fyllMobil();
    const ko = saknadeTimmar(o, idx.tider.filter(t => !mobil || Math.abs(t - nu()) <= FYLL_MOBIL_H));
    const nr = ++FYLL.nr; FYLL.nyckel = nyckel; FYLL.mobil = mobil; FYLL.alla = ko.length; FYLL.klara = 0; FYLL.pagar = ko.length > 0;
    if (!ko.length) { FYLL.alla = idx.tider.length; FYLL.klara = FYLL.alla; fyllRad(); return; }
    fyllRad();
    await new Promise(r => setTimeout(r, FYLL_VANTA_MS));
    const giltig = () => nr === FYLL.nr && fav && lage === "p" && P.dtg === o.dtg;
    const arbetare = async () => {
      while (ko.length && giltig()) {
        if (document.hidden) { await new Promise(r => setTimeout(r, 2000)); continue; }   // fliken syns inte - vänta
        const n0 = nu(); ko.sort((a, b) => Math.abs(a - n0) - Math.abs(b - n0));          // närmast den visade timmen först
        const t = ko.shift();
        try { if (saknadeTimmar(o, [t]).length) await svFas(o, [t]); } catch (e) {}
        if (!giltig()) return;
        FYLL.klara++; fyllRad();
      }
    };
    await Promise.all(Array.from({ length: FYLL_SAMTIDIGT }, arbetare));
    if (nr === FYLL.nr) { FYLL.pagar = false; fyllRad(); }
  } catch (e) { FYLL.pagar = false; }
}
// ===================================================================
//  SIFFROR PA KARTAN (NYTT 20/11 kvall, inspiration: NinJo-bilden "Inspiration falt" i Drive)
//  Lage 0 = av, 1 = siffror ovanpa fargerna, 2 = bara siffror. Inzoomat star vardet i varje rutpunkt; langre ut
//  delas faltet i block och blockets extremvarde (max, eller min for "<"-parametrar) skrivs ut - sa syns
//  topparna alltid. Galler sannolikhetsfaltet (lage p) och kartfaltet for medlem 0 (tid-hojd).
// ===================================================================
let siffLage = +(lasa("mt:siffror") || 0) || 0;
const SIFF_NAMN = ["Siffror: av", "Siffror: på", "Bara siffror"], SIFF_PX = 24;
function sattSiffKnapp() { const k = $("siffror"); if (!k) return; k.textContent = SIFF_NAMN[siffLage]; k.setAttribute("aria-pressed", String(siffLage > 0)); $("karta").classList.toggle("baraSiffror", siffLage === 2); }
function ritaSiffror() {
  const g = $("kSiff"); if (!g) return; g.textContent = ""; if (!siffLage) return;
  let kallor = [];
  if (lage === "p") kallor = P.siffKalla || [];
  else if (lage === "m0" && typeof M0F !== "undefined" && M0F.o && M0F.data) kallor = [{ o: M0F.o, d: typeof m0Visdata === "function" ? m0Visdata() : M0F.data, proc: false, lagre: !!M0P[M0F.v].lagre, enh: M0P[M0F.v].enh }];
  const rekt = $("karta").getBoundingClientRect(); if (!rekt.width) return;
  const ppu = rekt.width / vb.w, fs = 10.5 / ppu; let antal = 0;
  const fmt = (v, k) => k.proc ? String(Math.round(v * 100)) : (k.enh === "ft" || k.enh === "m" || Math.abs(v) >= 10) ? String(Math.round(v)) : v.toFixed(1).replace(".", ",");
  for (const k of kallor) {
    const o = k.o, d = k.d; if (!o || !d) continue;
    const steg = Math.max(1, Math.ceil(SIFF_PX / (o.s * ppu)));
    const yMin = Math.max(0, Math.floor((KY - 1 - (vb.y + vb.h) - o.y0) / o.s)), yMax = Math.min(o.ny - 1, Math.ceil((KY - 1 - vb.y - o.y0) / o.s));
    const xMin = Math.max(0, Math.floor((vb.x - o.x0) / o.s)), xMax = Math.min(o.nx - 1, Math.ceil((vb.x + vb.w - o.x0) / o.s));
    const by0 = Math.floor(yMin / steg) * steg, bx0 = Math.floor(xMin / steg) * steg;
    for (let by = by0; by <= yMax; by += steg) for (let bx = bx0; bx <= xMax; bx += steg) {
      let bi = -1, bv = NaN;
      for (let y = by; y < Math.min(o.ny, by + steg); y++) for (let x = bx; x < Math.min(o.nx, bx + steg); x++) {
        const v = d[y * o.nx + x]; if (!isFinite(v)) continue;
        if (k.fin && k.fin.length && tacktAvFinare(o, x, y, k.fin)) continue;   // 1/12
        if (bi < 0 || (k.lagre ? v < bv : v > bv)) { bi = y * o.nx + x; bv = v; } }
      if (bi < 0 || (k.proc && bv < 0.05)) continue;
      const y = Math.floor(bi / o.nx), x = bi % o.nx;
      g.appendChild(el("text", { x: o.x0 + x * o.s, y: KY - 1 - (o.y0 + y * o.s), "font-size": fs * (steg > 1 ? 1.1 : 1), "font-weight": steg > 1 ? 700 : 500, "text-anchor": "middle", "dominant-baseline": "central",
        fill: "#111827", stroke: "#ffffff", "stroke-width": fs / 3.5, "paint-order": "stroke", "pointer-events": "none" }, fmt(bv, k)));
      if (++antal > 4000) return;
    }
  }
}
const ENS_SNAPP = 8, ENS_TBLOCK = 12;
async function probHamta(auto, utanSnabb) {
  auto = auto === true; utanSnabb = utanSnabb === true;
  if (P.upptagen) return;
  const o0 = berakna(); if (!o0) { status("Klicka på kartan eller ange lat/lon för områdets mitt.", "fel"); return; }
  { const pv = PPARAM[P.vOverride || $("pParam").value]; if (pv && pv.harled) { status(pv.namn.split(",")[0] + " räknas bara ur det förhämtade (inte i Detalj eller direkt från met.no) – välj Total.", "fel"); P.fragar = true; return; } }
  P.fragar = false; P.upptagen = true; stoppad = false; $("pHamta").disabled = true; $("pStopp").disabled = false;
  const t0 = performance.now(); let kb = 0; const tider = []; let cacheTraff = 0, anrop = 0;
  let resDtg = null, reservIgen = false;   // 5/12: reservkörning
  try {
    if (!await aktivKorning()) throw new Error("Hittade ingen komplett ensemblekörning de senaste 18 timmarna. Senaste försöket: " + varforEj(""));
    const o = { ...o0, dtg: P.dtg }; ritaOmrade(); if (!auto) zoomaTillOmrade(o); resDtg = P.dtg;
    const pa = PPARAM[o.v], lista = hamtLista(auto); let sakn = saknadeTimmar(o, lista);
    // snappat hamtomrade
    const snapp = (a, b, max) => { const g = ENS_SNAPP * o.s, maxA = Math.floor(max / o.s) * o.s;
      let lo = Math.floor(a / g) * g, hi = Math.ceil((b + o.s) / g) * g - o.s; if (hi > maxA) hi = maxA; return [lo, hi]; };
    const [hy0, hy1] = snapp(o.y0, o.y1, LCC.ny - 1), [hx0, hx1] = snapp(o.x0, o.x1, LCC.nx - 1);
    const oH = { ...o, y0: hy0, y1: hy1, x0: hx0, x1: hx1, ny: (hy1 - hy0) / o.s + 1, nx: (hx1 - hx0) / o.s + 1 }, n = oH.ny * oH.nx;
    // Sverigeoversikten fran GitHub (forhamtad) - forst av allt
    if (sakn.length) {   // 23/11: aven summa-falt (nederbord/snofall finns i oversikten vintertid)
      const sv = await svFas(o, sakn);
      if (sv.antal) { sakn = saknadeTimmar(o, lista); kb += sv.kb; await probVisa(); ritaOmrade();
        if (!sakn.length) { status("Klart: från den förhämtade översikten (GitHub, " + sv.antal + " timmar, " + (sv.kb / 1024).toFixed(1) + " MB, " + ((performance.now() - t0) / 1000).toFixed(0) + " s) – ingen hämtning från met.no."); return; } }
      // 20/11 kvall: delvis utanfor rutan -> visa det som finns och fraga (som snabbfasen). Galler aven om
      // rutan redan var laddad (autoladdningen) - forsta trycket fragar, Hamta resten gar till met.no.
      if (sv.delvis && !utanSnabb && !P.vOverride && SVIDX && sakn.every(t => SVIDX.tider.includes(t))) {   // 22/11: inte under kombinationshamtning visaRest = true; $("pRest").hidden = false;
        status("Visar den förhämtade översikten (GitHub) – den täcker " + Math.round(sv.tackt * 100) + " % av ditt område. Flytta eller krympa ramen inom det som visas, eller tryck Hämta resten för hela ditt område från met.no.", "");
        P.fragar = true; return; }
    }
    // snabbfasen: cachade omraden fran mellanservern (registret)
    if (!utanSnabb && sakn.length) {
      const sf = await snabbFas(o, oH, sakn, pa);
      // 22/11: tacker cachen nastan inget (0 %) eller hamtar vi en kombination (Favoriternas vinterknappar) - fraga inte, hamta vidare
      if (sf.antal && (P.vOverride || sf.tackt < 0.02)) { sakn = saknadeTimmar(o, lista); kb += sf.kb; }
      else if (sf.antal) {
        sakn = saknadeTimmar(o, lista); visaRest = sakn.length > 0; $("pRest").hidden = !visaRest;
        kb += sf.kb; await probVisa(); ritaOmrade();
        if (!sakn.length) { status("Klart: allt fanns i mellanserverns cache (" + sf.antal + " områden, " + (sf.kb / 1024).toFixed(1) + " MB, " + ((performance.now() - t0) / 1000).toFixed(0) + " s) – ingen hämtning från met.no."); return; }
        status("Visar snabbhämtade områden ur mellanserverns cache (" + sf.antal + " st) – de täcker " + Math.round(sf.tackt * 100) + " % av ditt område. Flytta eller krympa ramen inom det som visas, eller tryck Hämta resten för hela ditt område från met.no.", "");
        P.fragar = true; return;
      }
    }
    visaRest = false; $("pRest").hidden = true;
    // tidsblock
    const dt = +$("pDt").value || 1, block = new Map();
    for (const t of sakn) {
      if (pa.agg === "summa" || pa.enTimme) { block.set("t" + t, [t, t, 1]); continue; }   // 8/12: enTimme = bara den timmen (frimärkenas tryck)
      // block b = timmarna 12b..12b+12 (13 timmar - slutet delas med nasta block, sa att standardperioden +0..+12 ryms i ett)
      const st = t % dt === 0 ? dt : 1; let b = Math.floor(t / ENS_TBLOCK);
      if (t % ENS_TBLOCK === 0 && b > 0 && block.has((b - 1) + ":" + st)) b--;
      let a = b * ENS_TBLOCK; while (a % st) a++;
      let z = Math.min(b * ENS_TBLOCK + ENS_TBLOCK, ENS_TIDER - 1); while (z % st) z--;
      block.set(b + ":" + st, [a, z, st]);
    }
    const grupper = [...block.values()].sort((x, y) => x[0] - y[0]);
    const tim = g => { const u = []; for (let t = g[0]; t <= g[1]; t += g[2]) u.push(t); return u; };
    const antT = grupper.reduce((s_, g) => s_ + tim(g).length, 0);
    const antV = antT * ENS_MEDL * n, mb = antV * ENS_BYTE[ensFormat] / 1048576;
    if (antV > ENS_MAX_VARDEN) { status("För stort: " + Math.round(antV / 1e6) + " miljoner värden får inte plats i webbläsaren. Välj glesare upplösning, mindre område, kortare period eller var 3:e timme.", "fel"); P.fragar = true; return; }
    // Sparrar mot mycket stora uttag (skyddar met.no, mellanservern och webblasaren)
    if (o.s === 1 && Math.max(o.nx, o.ny) * 2.5 > MAX_KM_25 + 2.5) { status("2,5 km går bara för områden upp till " + MAX_KM_25 + " × " + MAX_KM_25 + " km. Välj 5 km eller ett mindre område.", "fel"); P.fragar = true; return; }
    if (mb > ENS_GRANS_MB) { status("För stort uttag: ca " + Math.round(mb) + " MB (gräns " + ENS_GRANS_MB + " MB per hämtning). Välj glesare upplösning, mindre område, kortare period eller var 3:e timme.", "fel"); P.fragar = true; return; }
    if (auto && mb > AUTO_MAX_MB) { status("Stort uttag (ca " + Math.round(mb) + " MB) hämtas inte automatiskt – tryck Hämta fält.", ""); P.fragar = true; return; }
    // forra korningen (3 h aldre) for medlem 15-29
    const dtgF = dtgText(new Date(dtgDatum(o.dtg).getTime() - ENS_LAGG_H * 3600e3)), oF = { ...oH, dtg: dtgF }, ms = SAKN[pa.bitar];
    const gamlaTimme = async t => {   // forra korningens data for timme t+3, eller null (saknas / medlem 0 tom)
      if (t + ENS_LAGG_H > ENS_TIDER - 1) return null; const d = await timData(oF, t + ENS_LAGG_H); if (!d) return null;
      for (let i = 0; i < n; i++) if (d[i] !== ms) return d; return null;
    };
    let e = P.index.find(x => x.dtg === o.dtg && x.v === o.v && x.s === o.s && x.y0 === oH.y0 && x.y1 === oH.y1 && x.x0 === oH.x0 && x.x1 === oH.x1);
    if (!e && grupper.length) { e = { dtg: o.dtg, v: o.v, s: o.s, y0: oH.y0, y1: oH.y1, x0: oH.x0, x1: oH.x1, tider: [], lang: [] }; P.index.push(e); }
    let ateranvant = 0, detM0 = false;
    // ett anrop (eventuellt i rad-band) for timmarna i g och medlemmarna ma..mb, avkodat in i ut[k]
    const KL = ensKalla(o.dtg, o.v);   // 9/12: timkörning + fält som saknas i timfilen -> 3-timmarskörningen, tid + off
    const hamtaDel = async (g, ma, mb_, ut) => {
      if (pa.baraM0) { if (ma > 0) return; mb_ = 0; }   // 9/12: bara medlem 0 har värden - hämta inte 29 tomma
      const [g0, g1_, st] = g, nm = mb_ - ma + 1;
      let g1 = g1_; while (g1 + KL.off > ENS_TIDER - 1 && g1 >= g0) g1 -= st; if (g1 < g0) return;   // sista timmarna finns inte i källan
      const nt = (g1 - g0) / st + 1;
      const radPerBand = Math.max(1, Math.floor(ENS_MAX_MB_ANROP[ensFormat] * 1048576 / (nt * nm * oH.nx * ENS_BYTE[ensFormat])));
      for (let r0 = 0; r0 < oH.ny; r0 += radPerBand) {
        const r1 = Math.min(oH.ny - 1, r0 + radPerBand - 1), nb = r1 - r0 + 1;
        const behov = nt * nm * nb * oH.nx, t1 = performance.now();
        // 9/12: en fråga per variabel (vind = x och y -> fart)
        const hamtaVn = async vn => {
        const fraga = enc(vn + "[" + (g0 + KL.off) + ":" + st + ":" + (g1 + KL.off) + "]" + pniv(pa) + "[" + ma + ":" + mb_ + "][" + (oH.y0 + r0 * o.s) + ":" + o.s + ":" + (oH.y0 + r1 * o.s) + "][" + oH.x0 + ":" + o.s + ":" + oH.x1 + "]");
        let v = null; anrop++;
        // 1/12: ett avklippt svar kan ha fastnat i mellanserverns cache (sag 1/12: 164 kB i st f 50 MB, HIT) -
        // da fragas EN gang till forbi cachen (mtfornya, bara via mellanservern) innan formatet byts eller felet visas
        const fornya = () => VAG === "mellan" ? "&mtfornya=" + Date.now() : "";
        if (ensFormat === "bin") {
          for (let f = 0; f < 2 && !v; f++) {
            const res = await hamta(BAS + KL.ens + ".dods?" + fraga + (f ? fornya() : ""), false, true);
            if (res.st === 200 && res.buf) { v = lasDods(res.buf, behov); kb += res.buf.byteLength / 1024; if (res.cache === "HIT") cacheTraff++; }
            if (!v && f === 0 && res.st === 200) status("Svaret var ofullständigt – hämtar på nytt förbi cachen …"); else if (!v) break;
          }
          if (!v) { ensFormat = "txt"; status("Binärt format fungerade inte – hämtar som text i stället …"); }
        }
        for (let f = 0; f < 2 && !v; f++) {
          const res = await hamta(BAS + KL.ens + ".ascii?" + fraga + (f ? fornya() : ""));
          if (res.st !== 200) throw new Error("Hämtningen av +" + g0 + " till +" + g1 + " h misslyckades (svar " + res.st + "). Tryck Hämta fält igen för att fortsätta.");
          kb += res.txt.length / 1024; v = tolka(res.txt)[vn];
          if (!v || v.length < behov) { v = null; if (f === 0) status("Svaret var ofullständigt – hämtar på nytt förbi cachen …"); else throw new Error("Oväntat svar från servern (för få värden)."); }
        }
        return v; };
        let v;
        if (pa.vind) { const vx = await hamtaVn(pa.vind[0]), vy = await hamtaVn(pa.vind[1]); v = new Float32Array(behov); for (let i = 0; i < behov; i++) v[i] = Math.hypot(vx[i], vy[i]); }
        else v = await hamtaVn(pa.var);
        tider.push(((performance.now() - t1) / 1000).toFixed(0));
        for (let k = 0; k < nt; k++) for (let m = 0; m < nm; m++) for (let y = 0; y < nb; y++) {
          const fr = ((k * nm + m) * nb + y) * oH.nx, till = ((ma + m) * oH.ny + r0 + y) * oH.nx;
          for (let x = 0; x < oH.nx; x++) koda(pa, ut[k], till + x, v[fr + x]);
        }
      }
    };
    const totDelar = grupper.length;
    for (let gi = 0; gi < grupper.length; gi++) {
      const g = grupper[gi], [g0, g1, st] = g, nt = (g1 - g0) / st + 1;
      const gamla = []; for (let k = 0; k < nt; k++) gamla.push(await gamlaTimme(g0 + k * st));
      const nGamla = gamla.filter(Boolean).length;
      visaPForlopp(gi, totDelar, g0, g1, nt, nGamla === nt ? ENS_NYA : ENS_MEDL);
      const ut = []; for (let k = 0; k < nt; k++) ut.push(nyKod(pa, ENS_MEDL * n));
      await hamtaDel(g, 0, ENS_NYA - 1, ut);
      // medlem 15-29: kopiera dar forra korningen finns, hamta resten (sammanhangande delar av blocket)
      for (let k = 0; k < nt; k++) if (gamla[k]) { for (let m = ENS_NYA; m < ENS_MEDL; m++) ut[k].set(gamla[k].subarray((m - ENS_NYA) * n, (m - ENS_NYA + 1) * n), m * n); ateranvant++; }
      for (let k = 0; k < nt; ) { if (gamla[k]) { k++; continue; } let k2 = k; while (k2 + 1 < nt && !gamla[k2 + 1]) k2++;
        if (nGamla === 0) { await hamtaDel(g, ENS_NYA, ENS_MEDL - 1, ut); break; }
        const del = [], sub = [g0 + k * st, g0 + k2 * st, st]; for (let q = k; q <= k2; q++) del.push(nyKod(pa, ENS_MEDL * n));
        await hamtaDel(sub, ENS_NYA, ENS_MEDL - 1, del);
        for (let q = k; q <= k2; q++) ut[q].set(del[q - k].subarray(ENS_NYA * n), ENS_NYA * n);
        k = k2 + 1; }
      // medlem 0:s sikt/molnbas ur det-filen (saknas i ensemblefilen)
      if (m0Det(o.v)) {
        let tom = true;
        for (let k = 0; k < nt && tom; k++) for (let i = 0; i < n; i++) if (ut[k][i] !== ms) { tom = false; break; }
        if (tom) try {
          let g1d = g1; while (g1d + KL.off > ENS_TIDER - 1 && g1d >= g0) g1d -= st; const ntd = (g1d - g0) / st + 1;   // det-filen har +66, men håll samma tider
          const fr = enc(pa.var + "[" + (g0 + KL.off) + ":" + st + ":" + (g1d + KL.off) + "][0][" + oH.y0 + ":" + o.s + ":" + oH.y1 + "][" + oH.x0 + ":" + o.s + ":" + oH.x1 + "]");
          const res = ntd > 0 ? await hamta(BAS + KL.det + ".dods?" + fr, false, true) : { st: 0 };
          const v = res.st === 200 && res.buf ? lasDods(res.buf, ntd * n) : null;
          if (v) { kb += res.buf.byteLength / 1024; detM0 = true; for (let k = 0; k < ntd; k++) for (let i = 0; i < n; i++) koda(pa, ut[k], i, v[k * n + i]); }
        } catch (x) { if (stoppad) throw x; }
      }
      for (let k = 0; k < nt; k++) {
        const t = g0 + k * st, arr = ut[k];
        await DB.put(nyckelE(e, t), arr); minneSatt(nyckelE(e, t), arr); e.anv = Date.now();
        if (!e.tider.includes(t)) e.tider.push(t);
      }
      await DB.put("index", P.index);
      await stadaLager(e);
      await probVisa();
    }
    const tot = ((performance.now() - t0) / 1000).toFixed(0);
    status(reservText("p", P.dtg) + (tider.length ? "Klart: " + tot + " s, " + anrop + " anrop (" + tider.join(", ") + " s), " + (kb / 1024).toFixed(1) + " MB " + (ensFormat === "bin" ? "binärt" : "text") + "." +
      (cacheTraff ? " " + cacheTraff + " av " + anrop + " anrop fanns redan i mellanserverns cache (någon annan hade hämtat samma)." : "") +
      (ateranvant ? " För " + ateranvant + " timmar togs medlem 15–29 från körningen " + dtgF + " (redan sparad)." : "") +
      (detM0 ? " Medlem 0:s " + pa.namn.split(",")[0].toLowerCase() + " togs ur det-filen (saknas i ensemblefilen)." : "") : "Klart: allt fanns redan sparat (" + tot + " s)."));
  } catch (err) {
    // 5/12: senaste valt och inget kom alls från körningen (fel eller tidsgräns) -> närmast äldre ensemblekörning direkt
    if (resDtg && $("pKorningVal").value === "senaste" && !stoppad && err.message !== "stoppad" && kb === 0 && cacheTraff === 0 && !arTrasig(resDtg, "ens")) {
      reservNotera("p", resDtg, () => { if (lage === "p" && !P.upptagen && $("pKorningVal").value === "senaste") probHamta(true); });
      status("Ensemblekörningen " + kortDtg(resDtg) + " svarar inte (" + err.message + ") – tar närmast äldre …", ""); reservIgen = true;
    } else {
    status(stoppad || err.message === "stoppad" ? "Stoppad – det som hunnit hämtas visas." : err.message, stoppad ? "" : "fel");
    if (!stoppad) P.fragar = true;   // felmeddelandet ska synas tills nagot andras
    }
  } finally {
    P.upptagen = false; P.autoVantar = false; $("pHamta").disabled = false; $("pStopp").disabled = true; $("pForlopp").hidden = true; ritaOmrade(); await probVisa();
    setTimeout(async () => { await hamtaRegister(true); ritaOmrade(); }, 4000);   // det nyss hamtade blir gront
    if (P.autoIgen) { P.autoIgen = false; autoHamta(); }
    if (reservIgen) setTimeout(() => probHamta(auto, utanSnabb), 0);
  }
}
// Laser forsta arrayen i ett DAP2-binarsvar (.dods): DDS-text, "Data:\n", sedan XDR:
// tva 32-bitars langder och darefter flyttalen (32 bitar, storsta byte forst). Kartvektorerna efter hoppas over.
// Returnerar Float32Array (NaN = fyllnadsvarde) eller null om svaret inte ser ut som vantat.
function lasDods(buf, behov) {
  const b = new Uint8Array(buf), mark = [10, 68, 97, 116, 97, 58, 10];   // "\nData:\n"
  let p = -1;
  for (let i = 0; i + 7 <= Math.min(b.length, 200000); i++) { let ok = true; for (let k = 0; k < 7; k++) if (b[i + k] !== mark[k]) { ok = false; break; } if (ok) { p = i + 7; break; } }
  if (p < 0 || p + 8 > b.length) return null;
  const dds = new TextDecoder().decode(b.subarray(0, p));
  if (!/Float32\s+\w+\[/.test(dds)) return null;   // vi forvantar oss 32-bitars flyttal
  const dv = new DataView(buf), n = dv.getUint32(p, false);
  if (n !== dv.getUint32(p + 4, false) || n < behov || p + 8 + n * 4 > b.length) return null;
  const ut = new Float32Array(n);
  for (let i = 0, q = p + 8; i < n; i++, q += 4) { const v = dv.getFloat32(q, false); ut[i] = Math.abs(v) > 9e35 ? NaN : v; }
  return ut;
}
function visaPForlopp(i, n, g0, g1, antal, nm) {
  nm = nm || ENS_MEDL;
  $("pForlopp").hidden = false; const st = $("pStapel"); st.textContent = "";
  for (let k = 0; k < n; k++) { const d = document.createElement("div"); if (k < i) d.className = "klar"; else if (k === i) d.className = "aktiv"; st.append(d); }
  // 14/12 (felrapport 13, Jakob "Kör 3"): statusraden stod kvar på "Kollar … registret · högst 10 s kvar" medan sidan i
  // själva verket väntade på met.no (förloppet syns inte i Favoriter). Nu säger den vad som pågår.
  status("Hämtar från met.no (thredds): anrop " + (i + 1) + " av " + n + ", +" + g0 + (g1 !== g0 ? " till +" + g1 : "") + " h … Kan ta en stund när met.no är långsamt.");
  $("pForloppText").textContent = "Anrop " + (i + 1) + " av " + n + ": +" + g0 + " till +" + g1 + " h (" + antal * nm + " kartfält" + (nm < ENS_MEDL ? ", " + nm + " av " + ENS_MEDL + " medlemmar – resten från förra körningen" : "") + ")";
}

// ---------- Berakna och visa ----------
// Hamtar timme t for omradet o ur ett sparat (eventuellt storre) omrade. Returnerar Float32Array [medlem][y][x] eller null.
async function timData(o, t) {
  const e = P.index.find(x => innehaller(x, o) && x.tider.includes(t)); if (!e) return null;
  const k = nyckelE(e, t); let arr = minneHamta(k);
  if (!arr) { arr = await DB.get(k); if (!arr) return null; minneSatt(k, arr); }
  e.anv = Date.now();
  // 1/12: samma kanter racker inte - aven upplosningen maste vara densamma (Snodrev i 10 km fick 5 km-byvinden
  // oforandrad och last den som 10 km -> byvinden hamnade pa fel punkter och sannolikheten blev fel)
  if (e.y0 === o.y0 && e.x0 === o.x0 && e.y1 === o.y1 && e.x1 === o.x1 && (o.s || e.s) === e.s) return arr;
  const eny = (e.y1 - e.y0) / e.s + 1, enx = (e.x1 - e.x0) / e.s + 1, dy = (o.y0 - e.y0) / e.s, dx = (o.x0 - e.x0) / e.s;
  const kk = (o.s || e.s) / e.s;   // 22/11: finare sparat rutnat (t.ex. 5 km) an fragat (10 km) - ta var k:e ruta (forut antogs k = 1)
  const ut = new arr.constructor(ENS_MEDL * o.ny * o.nx);
  for (let m = 0; m < ENS_MEDL; m++) for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++)
    ut[(m * o.ny + y) * o.nx + x] = arr[(m * eny + y * kk + dy) * enx + x * kk + dx];
  return ut;
}
// Beraknar sannolikheten for ett sparat omrade e (pa dess eget rutnat). null om nagon timme saknas.
async function beraknaOmrade(e, pa, a, b, fran, trosk, lista) {
  const o = { ...e, ny: (e.y1 - e.y0) / e.s + 1, nx: (e.x1 - e.x0) / e.s + 1 }, n = o.ny * o.nx;
  const agg = new Float32Array(ENS_MEDL * n).fill(pa.agg === "max" ? -Infinity : pa.agg === "min" ? Infinity : NaN);
  if (pa.agg === "summa") {
    if (!e.tider.includes(b) || (fran < b && !e.tider.includes(fran))) return null;
    const ab = await timData(o, b); let aa = fran < b ? await timData(o, fran) : null; if (!ab) return null;
    const ms = SAKN[pa.bitar];
    aa = svLikna(o, b, fran, aa, e.dtg);   // 10/12: start och slut i samma punkter över gränsen 5/10 km
    for (let i = 0; i < agg.length; i++) { if (ab[i] === ms || (aa && aa[i] === ms)) continue;
      agg[i] = Math.max(0, ab[i] - (aa ? aa[i] : 0)) * pa.steg; }   // ackumulerat: slut minus start
  } else {
    for (const t of lista) if (!e.tider.includes(t)) return null;
    for (const t of lista) {
      const d = await timData(o, t); if (!d) return null;
      const ms = SAKN[pa.bitar];
      const T = pa.tabell;
      for (let i = 0; i < agg.length; i++) { const k = d[i]; if (k === ms) continue; const w = T ? T[k] : k * pa.steg;
        if (pa.agg === "max" ? w > agg[i] : w < agg[i]) agg[i] = w; }
    }
  }
  // NYTT 19/11 kvall: medlem helt utan data i omradet och perioden (t.ex. medlem 0 for sikt och molnbas -
  // met.no levererar dem forst i nasta fil) raknas inte. Kravet att minst 80 % av de ovriga har data gor att
  // en molnfri period (molnbas saknas for nastan alla) inte tolkas som "data saknas".
  const harData = []; for (let m = 0; m < ENS_MEDL; m++) { let h = false; for (let p = 0; p < n; p++) if (isFinite(agg[m * n + p])) { h = true; break; } harData.push(h); }
  const antHar = harData.filter(Boolean).length, utan = antHar >= 0.8 * (ENS_MEDL - 1) ? harData.map((h, m) => h ? -1 : m).filter(m => m >= 0) : [];
  const ute = new Set(utan); for (let m = 0; m < ENS_MEDL; m++) if (!iUrval(m)) ute.add(m);   // 20/11 kvall: medlemsurval
  const nAnv = ENS_MEDL - ute.size;
  const prob = new Float32Array(n), ok = w => pa.villkor === "≥" ? w >= trosk : w < trosk;
  for (let p = 0; p < n; p++) { let c = 0; for (let m = 0; m < ENS_MEDL; m++) { if (ute.has(m)) continue; const w = agg[m * n + p]; if (isFinite(w) && ok(w)) c++; } prob[p] = c / nAnv; }
  return { o, agg, prob, utan, nAnv };
}
// Visar ALLA sparade omraden for vald parameter och korning som har hela perioden.
// Grovt rutnat ritas forst, finare ovanpa. Ramen visar vad som hamtas vid nasta Hamta fält.
// ---------- Tidslinje under kartan ----------
// En ruta per timme (+0 till +61). Farg = hamtad for omradet och parametern, ram = vald period,
// tjock vanstergrans = nytt dygn (00 UTC). Klick flyttar perioden sa att den borjar dar.
// NYTT 20/11 kvall: vald tid/period tydligt pa kartan (alltid, aven innan nagot ar hamtat)
function ritaKartTid() {
  const e = $("kartTid"); if (!e) return;
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  if (!isFinite(a) || !P.dtg) { e.textContent = ""; return; }
  const v = $("pParam").value, pa = PPARAM[v], visa = visaLage(), d = t => new Date(dtgDatum(P.dtg).getTime() + t * 3600e3);
  const da = d(a), db = d(b), samma = da.getUTCDate() === db.getUTCDate();
  let huvud = a === b ? tidText(a) : tidText(a) + " – " + (samma ? p2(db.getUTCHours()) + "Z" : tidText(b));
  // 5/12 (Jakob): summa = ackumulerat från periodens START (timmen före Från) till slutet - skriv så (06–06, inte 07–06)
  if (pa.agg === "summa" && !P.listaOverride) { const pt = periodTimmar(), L = pt.lista; if (L.length > 1) { const s0 = d(L[0]), s1 = d(L[L.length - 1]);
    huvud = tidText(L[0]) + " – " + (s0.getUTCDate() === s1.getUTCDate() ? p2(s1.getUTCHours()) + "Z" : tidText(L[L.length - 1])); } }
  const vad = pa.namn.split(",")[0].split(" (")[0] + (typeof favNbFilter === "function" && favNbFilter() ? " – snö + snöblandat (medlem 0:s typ)" : "") + (visa === "sannolikhet" ? " " + pa.villkor + " " + $("pTrosk").value + " " + pa.enhet + (a === b ? "" : pa.agg === "summa" ? ", summa" : ", någon gång") : ", " + visaNamn(visa).toLowerCase());
  const K = typeof komboAktiv === "function" ? komboAktiv() : null;   // 30/11: kombinerad (Snödrev m.fl.) - visa den, inte parametern under
  const vadK = K ? (K.smhi && fav && P.smhiM0 ? K.namn + ": MBR0 (medlem 0) – högsta nivå (gul, orange, röd) enligt SMHI:s trösklar" :
    K.klasser && fav && P.smhiM0 ? K.namn + ": MBR0 (medlem 0) – värsta klass (mycket lätt – extrem)" : K.namn + ": " + K.text(komboA(), komboB())) : vad;   // 10/12
  // 10/12 kväll (Jakob): medlem 0 körs bara var 3:e timme - i en timkörning (t.ex. 17Z) är medlem 0 från 15Z, skriv det
  const m0Vis = visaLage() === "m0" || (visaLage() === "sannolikhet" && !K && linjeAktiv()) || (typeof komboM0Lage === "function" && komboM0Lage());
  const m0Fran = m0Vis && arTim(P.dtg) ? " (medlem 0 från " + treTim(P.dtg).slice(9, 12) + ")" : "";
  e.textContent = huvud; const sm = document.createElement("small"); sm.textContent = vadK + " · körning " + P.dtg.slice(9, 12) + m0Fran; e.appendChild(sm);
  // 7/12: Favoriter - visar äldre körning medan en nyare laddas (orange om körningen är över 12 h gammal)
  if (fav) { const gam = Date.now() - dtgDatum(P.dtg).getTime() > 12 * 3600e3; sm.classList.toggle("favGammal", gam || !!FAVNY.laddar);
    if (FAVNY.laddar) sm.append(" · nyare " + FAVNY.laddar.slice(9, 12) + " laddas …"); else if (FAVNY.direkt === P.dtg) sm.append(" (direkt från met.no)"); }
}
// 5/12 (Jakob "Kör"): SUMMA-SNABBVAL för nederbörd och snö (agg "summa") under tidslinjen. En summa = ack(slut) - ack(start),
// så 24 h kostar lika lite som 1 h. Fönstret slutar vid periodens slut (Till); ◀ ▶ flyttar hela fönstret (Steg 1 h).
// Dygn 06–06 = klimatdygnet (nästa dygn vid nytt tryck, Steg = periodens längd). Från nu = summan börjar nu.
function sumRita() {
  const r = $("sumRad"); if (!r) return; const pa = PPARAM[$("pParam").value];
  r.hidden = !(lage === "p" && pa && pa.agg === "summa" && P.dtg && !(typeof komboAktiv === "function" && komboAktiv()));
  if (r.hidden) return;
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a]; const L = b - a + 1, bas = dtgDatum(P.dtg).getTime();
  const slut = new Date(bas + b * 3600e3), dygn = L === 24 && slut.getUTCHours() === 6;
  for (const k of r.querySelectorAll("button")) k.setAttribute("aria-pressed", String(k.dataset.h === "dygn" ? dygn : k.dataset.h === "nu" ? false : +k.dataset.h === L && !dygn));
  // det som faktiskt räknas (efter +36 i Favoriter bara var 3:e timme - start/slut flyttas dit)
  const pt = periodTimmar(), b2 = pt.lista[pt.lista.length - 1], fr = pt.lista.length > 1 ? pt.lista[0] : a - 1;
  const st = new Date(bas + fr * 3600e3), sl = new Date(bas + b2 * 3600e3), f = d => VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + "Z";
  $("sumInfo").textContent = L > 1 ? "summa " + f(st) + " – " + f(sl) + " (" + (b2 - fr) + " h)" : "";
}
function sumVal(h) {
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  const bas = dtgDatum(P.dtg).getTime(), nu = Math.max(0, Math.round((Date.now() - bas) / 3600e3)), max = fav && SVIDX && SVIDX.tider ? Math.max(...SVIDX.tider) : ENS_TIDER - 1;
  if (h === "dygn") {   // dygnet som perioden börjar i (eller nästa dygn om ett dygn redan är valt)
    const tim = s => new Date(bas + s * 3600e3).getUTCHours(), arDygn = b - a + 1 === 24 && tim(b) === 6;
    let s;
    if (arDygn) s = b;
    else { s = a - 1; while (s > 0 && tim(s) !== 6) s--; if (tim(s) !== 6) { s = Math.max(0, a - 1); while (tim(s) !== 6) s++; } }
    if (s + 24 > max) { $("sumInfo").textContent = "nästa dygn går utanför " + (fav ? "det förhämtade (+" + max + " h)" : "körningen"); return; }
    a = s + 1; b = s + 24; $("pSteg").value = "per";
  } else if (h === "nu") { a = Math.min(nu + 1, max); if (b < a) b = Math.min(max, a + 5); }
  else { const L = +h; if (a === b && L > 1) b = Math.min(max, a + L - 1); a = Math.max(L > 1 ? 1 : 0, b - L + 1); if (L > 1 && b - a + 1 < L) b = Math.min(max, a + L - 1); if ($("pSteg").value === "per") $("pSteg").value = "1"; }
  // efter +36 i Favoriter: slut och start (a-1) på 3-timmarstider, så att längden blir den valda
  if (fav && svLang()) { const { L: G, m } = svLang(); if (b > G && r3(b, m)) b -= r3(b, m); if (a - 1 > G && r3(a - 1, m)) a -= r3(a - 1, m); }
  if (b < a) b = a;
  $("pFran").value = a; $("pTill").value = b; probVisa(); autoHamta();
}
function ritaTidslinje() {
  ritaKartTid(); sumRita();
  const el = $("tidslinje"), et = $("tidsEtiketter"); if (!el) return;
  const o = berakna(); let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  // vald tid/period skriven ovanfor markeringen
  const tv = $("tidsVald");
  if (tv) { tv.textContent = ""; if (P.dtg) { const sp = document.createElement("span"); sp.style.left = ((a + b + 1) / 2 / ENS_TIDER * 100) + "%";
    // 10/12 kväll (Jakob): sluttiden får veckodag när den är en annan dag än starten ("Fre 10Z – Lör 15Z")
    const slutT = (t0, t1) => { const d0 = new Date(dtgDatum(P.dtg).getTime() + t0 * 3600e3), d1 = new Date(dtgDatum(P.dtg).getTime() + t1 * 3600e3);
      return d0.getUTCDate() === d1.getUTCDate() ? p2(d1.getUTCHours()) + "Z" : VECKODAG[d1.getUTCDay()] + " " + p2(d1.getUTCHours()) + "Z"; };
    sp.textContent = a === b ? tidText(a) : tidText(a) + " – " + slutT(a, b);
    { const pa_ = PPARAM[$("pParam").value]; if (pa_ && pa_.agg === "summa" && !P.listaOverride) { const L = periodTimmar().lista; if (L.length > 1) sp.textContent = tidText(L[0]) + " – " + slutT(L[0], L[L.length - 1]); } }
    tv.appendChild(sp); requestAnimationFrame(() => { const r = sp.getBoundingClientRect(), R = tv.getBoundingClientRect(); if (r.left < R.left) sp.style.transform = "translateX(" + (-50 + (R.left - r.left) / r.width * 100) + "%)"; else if (r.right > R.right) sp.style.transform = "translateX(" + (-50 - (r.right - R.right) / r.width * 100) + "%)"; }); } }
  const har = new Set();
  if (o && P.dtg) for (const e of P.index) if (innehaller(e, { ...o, dtg: P.dtg })) e.tider.forEach(t => har.add(t));
  const bas = P.dtg ? dtgDatum(P.dtg).getTime() : null;
  el.textContent = ""; et.textContent = "";
  for (let t = 0; t < ENS_TIDER; t++) {
    const sp = document.createElement("span"); sp.dataset.t = t; sp.title = tidText(t) + (har.has(t) ? " – hämtad" : " – ej hämtad");
    if (har.has(t)) sp.classList.add("har");
    if (t >= a && t <= b) sp.classList.add("per");
    if (t === a) sp.classList.add("ka"); if (t === b) sp.classList.add("kb");   /* 21/11 natt: handtag */
    if (bas !== null) {
      const d = new Date(bas + t * 3600e3);
      if (t > 0 && d.getUTCHours() === 0) sp.classList.add("dygn");
      // forsta etiketten bara om nasta dygnsgrans ar en bit bort (annars krockar texterna)
      if ((t === 0 && d.getUTCHours() <= 16) || (t > 0 && d.getUTCHours() === 0)) {
        const l = document.createElement("span"); l.style.left = (t / ENS_TIDER * 100) + "%";
        l.textContent = VECKODAG[d.getUTCDay()] + (t === 0 ? " " + p2(d.getUTCHours()) + "Z" : ""); et.append(l);
      } else if (d.getUTCHours() === 12 && t > 3) {   // 20/11 kvall: "12" mitt pa dygnet
        const l = document.createElement("span"); l.className = "tim"; l.style.left = (t / ENS_TIDER * 100) + "%"; l.textContent = "12Z"; et.append(l);
      }
    }
    el.append(sp);
  }
}
// 21/11 natt (Jakob): perioden valjs i tidslinjen. Klick pa en timme = bara den timmen. Dra = perioden dras ut
// fran timmen man borjade pa (at bada hall). Tar man i periodens kant (handtagen) flyttas bara den kanten.
let tlDrag = null;
function tidslinjeTimme(ev) {
  const el = $("tidslinje"), r = el.getBoundingClientRect();
  return Math.max(0, Math.min(ENS_TIDER - 1, Math.floor((ev.clientX - r.left) / r.width * ENS_TIDER)));
}
// 3/12: i Favoriter finns timmarna efter +36 bara var 3:e timme (förlängningen) - snäpp dit
function favSnapp(t, r) {
  const LG = fav ? svLang() : null; if (!LG) return t; const { L, m } = LG, q = r3(t, m); if (t <= L || q === 0) return t;
  return r > 0 ? t + (3 - q) : r < 0 ? t - q : (q === 1 ? t - 1 : t + 1);
}
function tidslinjeSatt(a, b, klar) {
  if (b < a) [a, b] = [b, a]; a = favSnapp(a, 0); b = favSnapp(b, 0); if (+$("pFran").value === a && +$("pTill").value === b && !klar) return;
  $("pFran").value = a; $("pTill").value = b;
  if (klar) { probVisa(); autoHamta(); } else { ritaTidslinje(); }
}
function tidslinjeNer(ev) {
  if (ev.button !== undefined && ev.button !== 0) return;
  const t = tidslinjeTimme(ev); let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  // ankaret = den ande som ligger still
  let ankare;
  if (a !== b && t === a) ankare = b; else if (a !== b && t === b) ankare = a; else ankare = t;
  tlDrag = { ankare, start: t, flyttad: false };
  $("tidslinje").setPointerCapture && $("tidslinje").setPointerCapture(ev.pointerId);
  if (ankare === t) tidslinjeSatt(t, t, false);
  ev.preventDefault();
}
function tidslinjeDra(ev) { if (!tlDrag) return; const t = tidslinjeTimme(ev); if (t !== tlDrag.start) tlDrag.flyttad = true; tidslinjeSatt(tlDrag.ankare, t, false); }
function tidslinjeUpp(ev) { if (!tlDrag) return; const t = tidslinjeTimme(ev); const d = tlDrag; tlDrag = null; tidslinjeSatt(d.ankare, d.flyttad || d.ankare !== d.start ? t : d.start, true); }

// NYTT 22/11: skylt i kartan nar faltet ar inlast men inget nar troskeln/farggransen (annars ser kartan ut som om inget hamtats)
function kartTomSkylt(text) { const e = $("kartTom"); if (!e) return; e.textContent = text || ""; e.hidden = !text; }
const tomVarde = (w, pa) => (pa.enhet === "m" || pa.enhet === "ft" ? Math.round(w) : Math.round(w * 10) / 10).toLocaleString("sv-SE") + " " + pa.enhet;
// 8/12 (Jakob: "nederbördstypfältet finns men är tomt"): data som hämtades ur översikten medan medlem 0 saknades
// (sikt, molnbas, nederbördstyp - det-körningen inte klar) ligger kvar i webbläsaren även när förhämtningen fyllt i
// medlem 0 i efterhand. Kastas här så att filerna hämtas om. Äldre sparade data (utan märkning) kastas en gång.
let svM0Kollad = 0;
async function svM0Rensa() {
  if (Date.now() - svM0Kollad < 60e3) return false; svM0Kollad = Date.now();
  let idx; try { idx = await svIndex(); } catch (e) { return false; } if (!idx || !idx.dtg) return false;
  const sakn = new Set(idx.m0_saknas || []), M0 = new Set(["sikt", "bas", "ptyp"]); let b = false;
  for (const e of [...P.index]) { if (e.dtg !== idx.dtg) continue; const kv = (PPARAM[e.v] && PPARAM[e.v].kalla) || e.v; if (!M0.has(kv) || sakn.has(kv)) continue;
    const r = svRektangel(e.s, idx), fran = e.y0 === r.y0 && e.y1 === r.y1 && e.x0 === r.x0 && e.x1 === r.x1;
    if (e.m0s === true || (e.m0s === undefined && fran && lasa("mt:m0rens") !== idx.dtg)) { taBortE(e); b = true; } }
  lagra("mt:m0rens", idx.dtg);
  if (b) { await DB.put("index", P.index); P.typLaddat = null; svAutoSenast = ""; }
  return b;
}
async function probVisa() {
  if (typeof m0LinjeKnapp === "function") m0LinjeKnapp();
  svM0Rensa().then(b => { if (b) probVisa(); }).catch(() => {});
  const g = $("kProb"); ritaPForklaring(); ritaTidslinje(); kartTomSkylt(""); if ($("kartBland")) $("kartBland").hidden = true;
  if (typeof favOvrPa === "function" && favOvrPa()) { g.textContent = ""; P.varden = null; $("pSam").textContent = ""; favOvrTid(); return; }   // 10/12 kväll: Övriga fält
  if (typeof favOvsPa === "function" && favOvsPa()) { g.textContent = ""; P.varden = null; $("pSam").textContent = ""; ovsTid(); return; }   // 31/12: Översikt
  // meteogrammet foljer med: annan parameter/korning -> hamta om, annars rita om (period, troskel)
  if (P.meteo) { if (P.meteo.v !== (P.meteoV || $("pParam").value) || P.meteo.dtg !== P.dtg) visaMeteogram(); else ritaMeteogram(); }
  // 13/12 (Jakob: första gången ett tidssteg visas blinkar kartan till): lagret tömdes och den nya bilden lades in
  // direkt - men en bild webbläsaren aldrig sett avkodas först efter någon bildruta, och under tiden var lagret tomt.
  // Nu flyttas det gamla till #kProbGammal (under det nya) och tas bort först när den nya bilden är avkodad
  // (gammalBort nedan), senast efter GAMMAL_MAX_MS.
  const rensa = () => {
    let h = $("kProbGammal"); if (!h) { h = el("g", { id: "kProbGammal", style: "pointer-events:none" }); g.parentNode.insertBefore(h, g); }
    if (g.firstChild && !h.firstChild) while (g.firstChild) h.appendChild(g.firstChild); else g.textContent = "";   // väntar redan en gammal bild behålls den (den är avkodad)
    clearTimeout(P.gammalTim); P.gammalTim = setTimeout(() => { h.textContent = ""; }, GAMMAL_MAX_MS);
    P.varden = null; $("pSam").textContent = ""; };
  const nyaBilder = [];
  if (lage !== "p" || !P.dtg) { rensa(); if (lage === "p") svAuto(); return; }
  if (typeof komboAktiv === "function" && komboAktiv()) return komboVisa(g, rensa);   // 21/11: kombinerad sannolikhet
  const v = $("pParam").value, pa = PPARAM[v], { a, b, fran, lista, dt } = periodTimmar();
  const pTxt = () => tidText(pa.agg === "summa" ? fran : a) + " – " + tidText(b);   // 11/12: summan gäller fran..b (kan ha flyttats vid +36/+38)
  // 5/12 (Jakob): tom ruta (man håller på att skriva ett nytt värde) släckte kartan - använd senaste giltiga värdet tills ett tal står där
  let trosk = parseFloat($("pTrosk").value.replace(",", "."));
  if (isFinite(trosk)) P.sistaTrosk = { v, t: trosk }; else if (P.sistaTrosk && P.sistaTrosk.v === v) trosk = P.sistaTrosk.t; else { rensa(); return; }
  const kand = P.index.filter(e => e.dtg === P.dtg && e.v === v).sort((x, y) => y.s - x.s);
  const vis = []; let pmax = 0;
  for (const e of kand) { const r = await beraknaOmrade(e, pa, a, b, fran, trosk, lista); if (r) vis.push(r); }
  P.senVis = { v, vis, a, b, fran, lista, dtg: P.dtg };   // 8/12: frimärkskartorna använder samma beräkning
  // 25/11 kvall: medlem 0 (och 15 = forra korningens 0) saknar sikt/molnbas i redan sparade omraden -> fyll ur det-filerna
  // en gang per korning/parameter/period och rita om (galler aven det som sparades i webblasaren fore rattningen)
  if (m0Det(v) && vis.length && !P.upptagen) { const u = new Set(vis.flatMap(r => r.utan || []));
    // 30/11: forsok igen efter 5 min om det-korningen inte var klar (forut: ett forsok, sedan tomt for alltid)
    const nyck = P.dtg + ":" + v + ":" + lista.join(","); P.m0Lagat = P.m0Lagat instanceof Map ? P.m0Lagat : new Map();
    if ((u.has(0) || u.has(ENS_NYA)) && !(Date.now() - (P.m0Lagat.get(nyck) || 0) < 300e3)) { P.m0Lagat.set(nyck, Date.now()); let lagat = 0;
      try { for (const e of kand) { const lad = []; for (const t of lista) if (e.tider.includes(t)) { const k = nyckelE(e, t); let arr = minneHamta(k) || await DB.get(k); if (arr) lad.push([t, arr, k]); }
          if (!lad.length) continue; const kb = await svFyllM0(e, e, lad, SAKN[pa.bitar] !== undefined ? SAKN[pa.bitar] : 255);
          if (!kb) continue;   // 30/11: inget kom (det-korningen inte klar) -> rakna inte som kompletterat
          for (const [, arr, k] of lad) { await DB.put(k, arr); minneSatt(k, arr); lagat++; } } } catch (x) {}
      if (lagat) { status("Medlem 0 för " + pa.namn.split(",")[0].toLowerCase() + " kompletterad ur det-körningen.", ""); return probVisa(); }
      // 30/11 (Jakob: "fastnat"): statusraden stod kvar på "Hämtar medlem 0 ..." när det-körningen inte var klar
      status("Medlem 0:s " + pa.namn.split(",")[0].toLowerCase() + " finns inte i det-körningen hos met.no än – försöker igen om 5 min" + (u.has(ENS_NYA) ? "." : " (visar förra körningens medlem 0 så länge)."), "");
      P.m0Saknas = nyck; clearTimeout(P.m0Tim); P.m0Tim = setTimeout(() => { if (lage === "p") probVisa(); }, 301e3); } }
  // 30/11 (Jakob): saknas medlem 0:s sikt/molnbas (det-korningen inte klar) men forra korningens medlem 0 (= medlem 15)
  // finns -> visa den i MBR0-laget och i MBR0-linjen, med rod varning om att olika korningar jamfors
  let m0Ers = false;
  if (m0Det(v) && vis.length) { const u = new Set(vis.flatMap(r => r.utan || [])); m0Ers = u.has(0) && !u.has(ENS_NYA); }
  const m0Idx = m0Ers ? ENS_NYA : 0;
  { const kb_ = $("kartBland"), vl = visaLage(), anv = vl === "m0" || (linjeAktiv() && vl === "sannolikhet");
    if (kb_) { kb_.hidden = !(m0Ers && anv); if (m0Ers && anv) { const hh = P.dtg.slice(9, 12), ff = dtgText(new Date(dtgDatum(P.dtg).getTime() - ENS_LAGG_H * 3600e3)).slice(9, 12);
      kb_.textContent = "Olika körningar! MBR0 (" + pa.namn.split(",")[0].toLowerCase() + ") är från " + ff + "-körningen, " + ENS_LAGG_H + " h äldre – ensemblen är " + hh + ". Det-körningen " + hh + " är inte klar hos met.no än; byts automatiskt när den finns."; } } }
  // 20/11 kvall: har bara medlem 0 varden (ovriga saknas) -> visa medlem 0 i stallet for sannolikhet
  if (!probVisa.inre) P.m0Auto = false;
  if (vis.length && visaLage() === "sannolikhet") { const u = new Set(vis.flatMap(r => r.utan || [])); if (u.size >= ENS_MEDL - 1 && !u.has(0)) {
    $("pVisa").value = "m0"; P.m0Auto = true; probVisa.inre = true; try { return await probVisa(); } finally { probVisa.inre = false; } } }
  // Under automatisk hamtning vid stegning visas den gamla bilden tills den nya perioden finns.
  if (!vis.length && (P.upptagen || P.autoVantar)) return;
  rensa();
  // Varje omrade ritas som EN bild (en pixel per punkt) i stallet for tusentals rutor –
  // annars blir kartan seg att zooma och dra med stora omraden.
  const rgb = PKLASS.map(([gr, c]) => [gr, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  const vrgb = vfarg($("pParam").value).map(c => [0, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  let visa = visaLage(); if (visa === "m0" && m0Ers) visa = "m" + m0Idx;   // 30/11: forra korningens medlem 0
  // 7/12: typfärg för nederbörd MBR0 i Favoriter
  const nbFilt = v === "nb" && /^m\d+$/.test(visa) && favNbFilter();   // 10/12 kväll: MBR0 snö + snöblandat
  const typPa = fav && v === "nb" && /^m\d+$/.test(visa) && (favNbTypPa() || nbFilt), typRgb = {};
  if (typPa) { for (const [k, pal] of Object.entries(NB_TYPPAL)) typRgb[k] = pal.map(c => [0, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
    const tl = lista.filter(t => t >= Math.max(1, fran)); let saknas = false;
    for (const r of vis) { r.typ = await nbTypGrid(r.o, tl.length ? tl : lista, +visa.slice(1)); if (!r.typ) saknas = true; }
    if (saknas) favTypLadda(tl.length ? tl : lista);
    // 8/12 (Jakob): tala om när typen inte finns (allt färgas då som regn) eller kommer från en äldre körning
    const kb = $("kartBland"), hh = P.dtg.slice(9, 12), ff = dtgText(new Date(dtgDatum(P.dtg).getTime() - ENS_LAGG_H * 3600e3)).slice(9, 12);
    if (kb) { if (saknas) { kb.hidden = false; kb.textContent = "Nederbördstypen " + (P.typLaddar ? "hämtas" : "saknas") + " för " + hh + "-körningen – nederbörden färgas tills vidare som regn (grönt)."; }
      else if (vis.some(r => r.typ && r.typ.ers)) { kb.hidden = false; kb.textContent = "Olika körningar! Nederbördstypen är från " + ff + "-körningens medlem 0 (" + ENS_LAGG_H + " h äldre) – " + hh + "-körningens typ finns inte än. Mängden är från " + hh + ". Byts automatiskt när den finns."; } } }
  let vext = null, ritade = 0;   // varde-lage: extremvardet i bilden (for sammanfattningen); ritade = antal fargade rutor
  for (const r of vis) {
    const { o, prob } = r, n = o.ny * o.nx;
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny;
    const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    if (visa !== "sannolikhet") r.val = new Float32Array(n);
    const fin = isoFinare(vis, r);   // 1/12
    const mslNu = v === "bas" && typeof basMsl !== "undefined" && basMsl && typeof terrH === "function" && TERR.h && visa !== "sannolikhet" && visa !== "m0rang";
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
      const p = prob[y * o.nx + x]; if (p > pmax) pmax = p;
      const tackt = fin.length && tacktAvFinare(o, x, y, fin);   // 2/12: ritas anda - masken nedan klipper bort exakt det finare omradet (annars rand utan varden vid kanten)
      let f;
      if (visa === "sannolikhet") { const pr = p * 100; if (pr < rgb[0][0]) continue; f = rgb[0]; for (const k of rgb) if (pr >= k[0]) f = k; }
      else {
        let w = visaVarde(r.agg, n, y * o.nx + x, visa);
        if (mslNu && isFinite(w)) { const th = terrH(o.x0 + x * o.s, o.y0 + y * o.s); w = isFinite(th) ? w + th * 3.28084 : NaN; }   // 1/12: molnbas över havet
        r.val[y * o.nx + x] = tackt ? NaN : w;
        if (visa === "m0rang") { if (!isFinite(w)) continue; const fc = m0rangFarg(w); if (!fc) continue; f = [0, parseInt(fc.slice(1, 3), 16), parseInt(fc.slice(3, 5), 16), parseInt(fc.slice(5, 7), 16)]; }
        else {
        if (isFinite(w) && (vext === null || (pa.villkor === "<" ? w < vext : w > vext))) vext = w;
        const k = vardeKlass(v, w); if (k < 0) continue; f = vrgb[k];
        if (nbFilt) { const ty = r.typ ? r.typ[y * o.nx + x] : 0; if (ty !== 2 && ty !== 3) { r.val[y * o.nx + x] = NaN; continue; } }
        if (typPa && r.typ && favNbTypPa()) { const ty = r.typ[y * o.nx + x]; if (ty === 2) f = typRgb.sno[k]; else if (ty === 3) f = typRgb.bland[k]; else if (ty === 4) f = typRgb.under[k]; } }
      }
      const i = ((o.ny - 1 - y) * o.nx + x) * 4;   // bildens rad 0 = norra kanten
      px[i] = f[1]; px[i + 1] = f[2]; px[i + 2] = f[3]; px[i + 3] = 255; ritade++;
    }
    cx.putImageData(img, 0, 0);
    const bild = el("image", { href: skarpaRutor(cv), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s,
      preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges" });
    if (fin.length) {   // 2/12: grova rutor syns bara utanfor de finare omradenas yttre kanter
      // 11/12 (Jakob: "olika zoom ger att kartan blir trasig"): SVG-masken ritades inte alls vid vissa zoomnivåer i Chrome
      // (översikten försvann, bara detaljrutan syntes). Nu clip-path: yttre rektangel medsols, de finare rutorna motsols (hål).
      const id = "finKlipp" + (++probVisa.maskNr || (probVisa.maskNr = 1)), cp = el("clipPath", { id, clipPathUnits: "userSpaceOnUse" });
      const rekt = (x, y, w, h, mot) => mot ? `M${x} ${y}v${h}h${w}v${-h}z` : `M${x} ${y}h${w}v${h}h${-w}z`;
      let dd = rekt(o.x0 - o.s / 2, KY - 1 - o.y1 - o.s / 2, o.nx * o.s, o.ny * o.s, false);
      for (const q of fin) dd += rekt(q.x0 - q.s / 2, KY - 1 - (q.y0 + (q.ny - 1) * q.s) - q.s / 2, q.nx * q.s, q.ny * q.s, true);
      cp.appendChild(el("path", { d: dd, "clip-rule": "nonzero" }));
      g.appendChild(cp); bild.setAttribute("clip-path", "url(#" + id + ")");
    }
    g.appendChild(bild); nyaBilder.push(bild.getAttribute("href"));
  }
  gammalBort(ritade ? nyaBilder : []);   // 13/12: gamla bilden bort när den nya är avkodad (inget ritat -> bort direkt)
  if (vis.length && !ritade) {
    // extremvardet i nagon medlem (hela perioden) - visar hur langt fran troskeln faltet ligger
    let ext = null; const lag = pa.villkor === "<";
    for (const r of vis) for (const w of r.agg) if (isFinite(w) && (ext === null || (lag ? w < ext : w > ext))) ext = w;
    const pn = pa.namn.split(",")[0].toLowerCase();
    kartTomSkylt(visa === "sannolikhet"
      ? "Fältet är inläst – ingen ruta når " + PKLASS[0][0] + " % för " + pn + " " + pa.villkor + " " + trosk.toLocaleString("sv-SE") + " " + pa.enhet + ". Högsta sannolikhet " + Math.round(pmax * 100) + " %" +
        (ext !== null ? ", " + (lag ? "lägsta" : "högsta") + " " + pn + " i någon medlem " + tomVarde(ext, pa) : "") + ". Prova en " + (lag ? "högre" : "lägre") + " tröskel."
      : vext === null && (v === "sikt" || v === "bas") && /m0/.test(visa)
        ? "Medlem 0 saknar " + pn + " i ensemblefilen – den hämtas ur det-körningen " + P.dtg.slice(9, 12) + ", som inte är klar hos met.no än (kommer oftast 2–3 h efter körningstiden). Sidan försöker igen var 5:e minut. Välj Sannolikhet eller förra körningen så länge."
        : "Fältet är inläst – inga värden i färgskalan för " + pn + "." + (vext !== null ? " " + (lag ? "Lägsta" : "Högsta") + ": " + tomVarde(vext, pa) + "." : ""));
  }
  // NYTT 20/11 kvall: medlem 0:s linje for troskeln ovanpa sannolikheten (bla) - ligger den langt fran de roda
  // omradena skiljer sig medlem 0 fran ensemblen
  const lt = linjeTrosk(trosk);   // 25/11: i Favoriter egen linjetroskel (foljer annars troskeln)
  if (linjeAktiv() && visa === "sannolikhet" && isFinite(lt)) for (const r of vis) {
    const n = r.o.ny * r.o.nx, f0 = r.agg.subarray(m0Idx * n, (m0Idx + 1) * n); if (!f0.some(isFinite)) continue;   // 30/11: m0Idx
    const d = isoSegment(f0, r.o, lt, ISO_SAKNAS[v], isoFinare(vis, r, q => { const nq = q.o.ny * q.o.nx; return q.agg.subarray(m0Idx * nq, (m0Idx + 1) * nq).some(isFinite); })); if (!d) continue;
    g.appendChild(el("path", { d, fill: "none", stroke: "#ffffff", "stroke-width": 5, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.8 }));
    g.appendChild(el("path", { d, fill: "none", stroke: "#1d4ed8", "stroke-width": 2.6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" }));
    isoEtiketter(g, d, "m0");
  }
  // NYTT 20/11 kvall: kalla for siffrorna pa kartan (sannolikhet i %, annars vardet)
  P.siffKalla = vis.map(r => ({ o: r.o, fin: isoFinare(vis, r), d: visa === "sannolikhet" ? r.prob : r.val, proc: visa === "sannolikhet", lagre: visa !== "sannolikhet" && visa !== "m0rang" && pa.villkor === "<", enh: visa === "sannolikhet" || visa === "m0rang" ? "%" : pa.enhet }));
  setTimeout(ritaSiffror, 0);
  // isolinjer ovanpa fargerna
  if (visaIso) for (const r of vis) {
    const nivaer = visa === "sannolikhet" ? isoProbNivaer().map(n => ({ ...n, f: r.prob }))
      : [...isoNivaerVarde(v).map(n => ({ ...n, f: r.val })), ...(!fav && isFinite(trosk) && !isoValen(v).includes(trosk) ? [{ v: trosk, ...ISO_TROSK, f: r.val }] : [])];   /* 5/12: i Favoriter syns inte rutan Egen linje - bara knapparna styr */
    for (const n of nivaer) {
      // sikt/bas: lagre ar varre -> linjen ar densamma, nivan ar bara ett varde
      const d = isoSegment(n.f, r.o, n.v, n.f === r.prob ? undefined : ISO_SAKNAS[v], isoFinare(vis, r, q => n.f === r.prob ? !!q.prob : !!q.val)); if (!d) continue;
      // NYTT 20/11: tydligare - ljus kant under linjen, sedan linjen, sedan vardet utskrivet pa linjen
      g.appendChild(el("path", { d, fill: "none", stroke: c_isoKant(), "stroke-width": n.bredd + 2.6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.85 }));
      g.appendChild(el("path", { d, fill: "none", stroke: c_iso(), "stroke-width": n.bredd + 0.4, "stroke-dasharray": n.streck, "vector-effect": "non-scaling-stroke", "stroke-linecap": n.streck ? "butt" : "round" }));
      isoEtiketter(g, d, n.namn ? n.namn.replace(" %", "") : String(n.v).replace(".", ","));
    }
  }
  P.varden = vis.length ? { vis: vis.slice().reverse(), pa, visa } : null;   // finast forst for hovring
  const o0 = berakna(), aktuell = o0 && vis.some(r => innehaller(r.o, { ...o0, dtg: P.dtg }));
  // 25/11 kvall (Jakob: "MBR0 byvind tom fore 03Z"): fanns bara en mindre ruta (Detalj har) for timmen laddades inte
  // oversikten - kartan visade bara detaljrutan. Nu laddas den forhamtade oversikten aven da (svAuto gor inget om den saknas).
  if ((vis.length && !aktuell) || (fav && P.detalj && vis.length && !vis.some(r => r.o.s >= 2))) svAuto();   // 1/12: + oversikten saknas i detaljlaget
  if (!vis.length) { svAuto();
    if (fav) { const mx = SVIDX && SVIDX.tider ? Math.max(...SVIDX.tider) : 36; status(b > mx ? "Förhämtat finns till +" + mx + " h – välj en tidigare period (eller använd fliken Ensemble)." : "Laddar " + PPARAM[$("pParam").value].namn.split(",")[0].split(" (")[0].toLowerCase() + " för " + tidText(+$("pFran").value) + " från den förhämtade översikten (körning " + P.dtg.slice(9, 12) + ") …", ""); return; }
    if (!P.upptagen && !P.fragar) status(kand.length ? "Perioden är inte hämtad – tryck Hämta fält." : "Inget hämtat för " + pa.namn.split(",")[0].toLowerCase() + " i den här körningen – tryck Hämta fält.", ""); return; }
  const utan = [...new Set(vis.flatMap(r => r.utan || []))].sort((x, y) => x - y);
  if (P.m0Auto) setTimeout(() => { const e = $("pStatus"); if (e && !/bara medlem 0/.test(e.textContent)) e.textContent += " Parametern har bara värden för medlem 0 – visar medlem 0."; }, 0);
  const utanText = utan.length ? " " + (utan.length === 1 ? "Medlem " + utan[0] + " saknar" : "Medlemmarna " + utan.join(", ") + " saknar") + " " + pa.namn.split(",")[0].toLowerCase() + " i datat och räknas inte (" + (ENS_MEDL - utan.length) + " medlemmar)." : "";
  if (/^m\d+$/.test(visa) && utan.includes(+visa.slice(1))) {
    // 30/11: texten stammer med att medlem 0 fylls ur det-korningen (sedan 25/11)
    const vantar = (+visa.slice(1) === 0 || +visa.slice(1) === ENS_NYA) && (pa === PPARAM.bas || pa === PPARAM.sikt);
    $("pSam").textContent = "Medlem " + visa.slice(1) + " saknar " + pa.namn.split(",")[0].toLowerCase() + " i ensemblefilen" + (vantar ? " – den fylls i från det-körningen " + P.dtg.slice(9, 12) + " när den är klar hos met.no (oftast 2–3 h efter körningstiden). Sidan försöker igen var 5:e minut." : " för den här körningen – kartan blir tom.");
    return;
  }
  if (visa === "m0rang") {
    const aggT = { max: "högsta", min: "lägsta", summa: "summa" }[pa.agg];
    $("pSam").textContent = "Medlem 0:s rang: " + pa.namn.split(",")[0].toLowerCase() + ", " + aggT + " i perioden " + pTxt() +
      ". 50 % = mitt i ensemblen, 0 % = lägst av alla, 100 % = högst. Blått: medlem 0 lägre än de flesta, rött: högre; 40–60 % lämnas ofärgat." + utanText;
    return;
  }
  if (visa !== "sannolikhet") {
    const aggT = { max: "högsta", min: "lägsta", summa: "summa" }[pa.agg];
    $("pSam").textContent = visaNamn(visa) + ": " + pa.namn.split(",")[0].toLowerCase() + ", " + aggT + " i perioden " + pTxt() +
      (pa.agg !== "summa" && dt > 1 && b > a ? " (var " + dt + ":e timme)" : "") + ". " + (pa.villkor === "<" ? "Lägsta" : "Högsta") + " värde i bilden: " +
      (vext === null ? "–" : (pa.enhet === "m" || pa.enhet === "ft" ? Math.round(vext) : vext.toFixed(1)).toLocaleString("sv-SE") + " " + pa.enhet) + "." + (aktuell ? "" : " Ramen är inte hämtad med vald upplösning – tryck Hämta fält.") + utanText;
    return;
  }
  $("pSam").textContent = pa.namn + " " + pa.villkor + " " + trosk.toLocaleString("sv-SE") + " " + pa.enhet + (pa.agg === "summa" ? "" : " någon gång") + " " + pTxt() + (pa.agg !== "summa" && dt > 1 && b > a ? " (var " + dt + ":e timme)" : "") +
    ". Högsta sannolikhet: " + Math.round(pmax * 100) + " %." + (aktuell ? "" : " Ramen (ditt valda område) är inte hämtad med vald upplösning – tryck Hämta fält.") + utanText;
}

const c_iso = () => (matchMedia("(prefers-color-scheme: dark)").matches ? "#f3f4f6" : ISO_FARG);
const c_isoKant = () => (matchMedia("(prefers-color-scheme: dark)").matches ? "#111827" : "#ffffff");
// NYTT 20/11: vardet skrivet pa isolinjen, glest (minst en sjattedels kartbredd mellan etiketterna).
// Textstorleken foljer kartans zoom (skalaIsoEtiketter anropas fran satVb i index.html).
const isoFs = () => (typeof vb !== "undefined" ? vb.w : 949) / 62;   // 22/11: mindre (var /45)
// 1/12 (Jakob): farre etiketter. Segmenten kedjas ihop till sammanhangande linjer; korta linjer (sma omraden)
// far ingen etikett, ovriga en i mitten och fler forst om linjen ar mycket lang (en per ISO_ETI_STEG vyvidder).
const ISO_ETI_MIN = 0.35, ISO_ETI_STEG = 0.8;   // andel av kartvyns bredd
// 6/12: mittpunkter på alla delsträckor i en (kedjad) isolinje - för etikettplacering
function isoMittpunkter(d) { const ut = []; for (const del of d.split("M")) { const pk = [...del.matchAll(/([-\d.]+) ([-\d.]+)/g)].map(m => [+m[1], +m[2]]);
  for (let i = 1; i < pk.length; i++) ut.push([(pk[i - 1][0] + pk[i][0]) / 2, (pk[i - 1][1] + pk[i][1]) / 2]); } return ut; }
function isoKedjor(d) {
  // tar både lösa bitar (M a L b) och redan kedjade linjer (M a L b L c ...)
  const seg = []; for (const del of d.split("M")) { const pk = [...del.matchAll(/([-\d.]+) ([-\d.]+)/g)].map(m => (+m[1]) + " " + (+m[2])); for (let i = 1; i < pk.length; i++) seg.push([pk[i - 1], pk[i]]); }
  const vid = new Map(); seg.forEach(([a, b], i) => { for (const k of [a, b]) { if (!vid.has(k)) vid.set(k, []); vid.get(k).push(i); } });
  const anv = new Uint8Array(seg.length), pt = k => k.split(" ").map(Number), kedjor = [];
  for (let i = 0; i < seg.length; i++) { if (anv[i]) continue; anv[i] = 1;
    const ut = [seg[i][1]], in_ = [seg[i][0]];
    for (const lista of [ut, in_]) for (;;) { const k = lista[lista.length - 1], n = (vid.get(k) || []).find(j => !anv[j]); if (n === undefined) break;
      anv[n] = 1; lista.push(seg[n][0] === k ? seg[n][1] : seg[n][0]); }
    kedjor.push([...in_.reverse(), ...ut].map(pt)); }
  return kedjor;
}
function isoEtiketter(g, d, text) {
  const W = typeof vb !== "undefined" ? vb.w : 949, avst = W / 3.5, satta = [];
  for (const k of isoKedjor(d)) {
    let L = 0; const cum = [0]; for (let i = 1; i < k.length; i++) { L += Math.hypot(k[i][0] - k[i - 1][0], k[i][1] - k[i - 1][1]); cum.push(L); }
    if (L < W * ISO_ETI_MIN) continue;
    const n = Math.max(1, Math.floor(L / (W * ISO_ETI_STEG)));
    for (let e = 0; e < n && satta.length < 12; e++) { const mal = L * (e + 0.5) / n; let i = cum.findIndex(c => c >= mal); if (i < 0) i = k.length - 1;
      const [x, y] = k[i]; if (satta.some(([a, b]) => Math.hypot(a - x, b - y) < avst)) continue; satta.push([x, y]);
      g.appendChild(el("text", { x, y, class: "isoEtikett", "font-size": isoFs(), "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "central",
        fill: c_iso(), stroke: c_isoKant(), "stroke-width": isoFs() / 4, "paint-order": "stroke" }, text)); }
  }
}
function skalaIsoEtiketter() { const fs = isoFs(); document.querySelectorAll(".isoEtikett").forEach(t => { t.setAttribute("font-size", fs); t.setAttribute("stroke-width", fs / 4); }); }
// liten linjebild for forklaringen
function isoForkl(f, streck, bredd, text) {
  const sp = document.createElement("span"), sv = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  sv.setAttribute("width", 26); sv.setAttribute("height", 10); sv.style.verticalAlign = "middle"; sv.style.marginRight = "4px";
  const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
  for (const [k, w] of Object.entries({ x1: 1, x2: 25, y1: 5, y2: 5, stroke: c_iso(), "stroke-width": bredd, "stroke-dasharray": streck })) l.setAttribute(k, w);
  sv.append(l); sp.append(sv, text); f.append(sp);
}
function ritaIsoForkl(f) {
  if (!visaIso) return;
  const v = $("pParam").value, pa = PPARAM[v], tr = parseFloat($("pTrosk").value.replace(",", "."));
  if (visaLage() === "sannolikhet") for (const n of isoProbNivaer()) isoForkl(f, n.streck, n.bredd, "isolinje " + n.namn);
  else { for (const n of isoNivaerVarde(v)) isoForkl(f, n.streck, n.bredd, n.v.toLocaleString("sv-SE") + " " + pa.enhet);
    if (!fav && isFinite(tr) && !isoValen(v).includes(tr)) isoForkl(f, ISO_TROSK.streck, ISO_TROSK.bredd, "egen " + tr.toLocaleString("sv-SE") + " " + pa.enhet); }
}
function ritaPForklaring() {
  const f = $("pForkl"); f.textContent = "";
  if (typeof komboM0Lage === "function" && komboM0Lage()) {   // 10/12: MBR0 för SMHI-varning eller nedisning
    for (const k of komboKlassLista(komboM0Lage())) { if (!k) continue; const sp = document.createElement("span"), r = document.createElement("i"); r.className = "pruta"; r.style.background = k.farg; sp.append(r, "MBR0 " + k.namn); f.append(sp); }
    return; }
  ritaIsoForkl(f);
  if (linjeAktiv() && visaLage() === "sannolikhet" && !(typeof komboAktiv === "function" && komboAktiv())) { const sp = document.createElement("span"), pa = PPARAM[$("pParam").value] || {};
    const tr = parseFloat($("pTrosk").value.replace(",", ".")), lt = linjeTrosk(tr), per = +$("pFran").value !== +$("pTill").value;
    const txt = (fav ? "MBR0 " : "medlem 0 ") + (isFinite(lt) ? (pa.villkor || "") + " " + lt.toLocaleString("sv-SE") + " " + (pa.enhet || "") : "vid tröskeln") +
      (per ? (pa.agg === "summa" ? " (summa över perioden)" : " (någon gång under perioden)") : "");
    sp.innerHTML = '<svg width="26" height="10" style="vertical-align:middle;margin-right:4px"><line x1="1" x2="25" y1="5" y2="5" stroke="#1d4ed8" stroke-width="2.6"/></svg>'; sp.append(txt); f.append(sp); }
  if (visaLage() === "m0rang") {
    for (const [, c, t] of M0RANG) { const sp = document.createElement("span"), r = document.createElement("i"); r.className = "pruta";
      r.style.background = c || "transparent"; if (!c) r.style.border = "1px solid #9ca3af"; sp.append(r, t); f.append(sp); }
    return;
  }
  if (visaLage() !== "sannolikhet") {
    if ($("pParam").value === "bas") { basForklaring(f, () => probVisa(), true); return; }
    const v = $("pParam").value, pa = PPARAM[v], K = VKLASS[v], lv = pa.villkor === "<";
    const km = v === "sikt", ft = w => km ? (w / 1000).toLocaleString("sv-SE") : w.toLocaleString("sv-SE"), enh = km ? "km" : pa.enhet;   // 6/12: sikt i km
    if (pa.kat) { K.forEach((g, i) => { const sp = document.createElement("span"), r = document.createElement("i"); r.className = "pruta"; r.style.background = vfarg(v)[i]; sp.append(r, pa.kat[i]); f.append(sp); }); return; }
    // 7/12: typfärg (Favoriter, nederbörd MBR0) - fyra rutor per klass: regn, snö, snöblandat, underkylt
    const typF = v === "nb" && fav && /m\d/.test(visaLage()) && favNbTypPa();
    if (typF) { const h = document.createElement("span"); h.className = "nbTypRub"; h.textContent = "regn · snö · snöbl. · underk."; f.append(h);
      K.forEach((g, i) => { const n = K[i + 1], sp = document.createElement("span");
        for (const c of [vfarg("nb")[i], NB_TYPPAL.sno[i], NB_TYPPAL.bland[i], NB_TYPPAL.under[i]]) { const r = document.createElement("i"); r.className = "pruta"; r.style.background = c; r.style.marginRight = "1px"; sp.append(r); }
        sp.append(" " + (n !== undefined ? ft(g) + "–" + ft(n) : "≥ " + ft(g)) + " " + enh); f.append(sp); });
      return; }
    { const bs = v === "by" ? BY_SKALOR[bySkalaNamn()] : null;   // 10/12 kväll: m/s-skalan - gränser i m/s med Beaufortnamn
      if (bs && bs.ms) { bs.ms.forEach((g, i) => { const sp = document.createElement("span"), r = document.createElement("i"); r.className = "pruta"; r.style.background = vfarg(v)[i];
          sp.append(r, "≥ " + String(g).replace(".", ",") + " m/s " + bs.bf[i]); f.append(sp); });
        byForklaringVal(f, () => probVisa()); return; } }
    K.forEach((g, i) => { const n = K[i + 1], sp = document.createElement("span"), r = document.createElement("i");
      r.className = "pruta"; r.style.background = vfarg(v)[i];
      sp.append(r, lv ? (n !== undefined ? ft(n) + "–" + ft(g) : "< " + ft(g)) + " " + enh : (n !== undefined ? ft(g) + "–" + ft(n) : "≥ " + ft(g)) + " " + enh); f.append(sp); });
    if (v === "by") byForklaringVal(f, () => probVisa());
    if (v === "sikt") siktForklaringVal(f, () => probVisa());
    return;
  }
  PKLASS.forEach(([g, c], i) => { const n = PKLASS[i + 1], sp = document.createElement("span"), r = document.createElement("i");
    r.className = "pruta"; r.style.background = c; sp.append(r, n ? g + "–" + n[0] + " %" : "≥ " + g + " %"); f.append(sp); });
}
const MMM_FARG = { min: "#2563eb", max: "#dc2626" };
function mmmHtml(mn, md, mx, rund, enhet) {
  return '<span style="color:' + MMM_FARG.min + '">min ' + rund(mn) + '</span> · <b>median ' + rund(md) + '</b> · <span style="color:' + MMM_FARG.max + '">max ' + rund(mx) + "</span> " + enhet;
}
function median(a) { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; }
function probTips(e) {
  const V = P.varden; if (!V) { $("kTips").hidden = true; return; }
  if (V.kombo) return komboTips(e);
  const p = kartPunkt(e), fy = KY - 1 - p.y;
  for (const r of V.vis) {
    const o = r.o, y = Math.round((fy - o.y0) / o.s), x = Math.round((p.x - o.x0) / o.s);
    if (y < 0 || y >= o.ny || x < 0 || x >= o.nx) continue;
    const i = y * o.nx + x, n = o.ny * o.nx, med = [], mm = [];
    for (let m = 0; m < ENS_MEDL; m++) { if (!iUrval(m)) continue; const w = r.agg[m * n + i]; if (isFinite(w)) { med.push(w); mm.push(m); } }
    const ll = franRuta(o.x0 + x * o.s, o.y0 + y * o.s), plats = "\n" + ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E (rutnät " + (o.s * 2.5).toLocaleString("sv-SE") + " km)";
    if (!med.length) { visaKTips((V.pa.kat ? "Ingen nederbörd hos någon medlem" : "Ingen medlem har värde här (t.ex. inget moln)") + plats, e.clientX + 14, e.clientY + 14); return; }
    const rund = v => V.pa.kat ? V.pa.kat[Math.round(v)] || String(v) : V.pa.enhet === "m" || V.pa.enhet === "ft" ? Math.round(v / 10) * 10 : v.toFixed(1);   // 2/12: kategori (nederbördstyp) som text
    const aggNamn = { max: "högsta", min: "lägsta", summa: "summa" }[V.pa.agg];
    const vRad = V.visa === "m0rang" && r.val ? "Medlem 0:s rang: " + (isFinite(r.val[i]) ? Math.round(r.val[i]) + " % (" + (r.val[i] < 40 ? "lägre än de flesta" : r.val[i] > 60 ? "högre än de flesta" : "mitt i") + ")" : "inget värde") + "\n"
      : V.visa !== "sannolikhet" && r.val ? visaNamn(V.visa) + ": " + (isFinite(r.val[i]) ? rund(r.val[i]) + " " + V.pa.enhet + (V.pa === PPARAM.by && byMsText(r.val[i]) ? " (" + byMsText(r.val[i]) + ")" : "") : "inget värde") + "\n" : "";
    // 20/11 kvall: min (bla), median (fet), max (rod) + vilken korning/medlem som ger min och max
    const iMax = med.indexOf(Math.max(...med)), iMin = med.indexOf(Math.min(...med)), urv = medlemmar().length;
    const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    visaKTips(esc(vRad) + "Sannolikhet " + Math.round(r.prob[i] * 100) + " % (" + Math.round(r.prob[i] * (r.nAnv || urv)) + " av " + (r.nAnv || urv) + ")\n" +
      esc(V.pa.namn.split(",")[0]) + ", " + aggNamn + " i perioden per medlem:\n" + mmmHtml(med[iMin], median(med), med[iMax], rund, V.pa.enhet) +
      "\n<span class=\"dim\">max " + medlemText(mm[iMax], P.dtg) + " · min " + medlemText(mm[iMin], P.dtg) + "</span>" +
      (med.length < urv ? "\n(" + (urv - med.length) + " medlemmar utan värde)" : "") + esc(plats), e.clientX + 14, e.clientY + 14, true);
    return;
  }
  $("kTips").hidden = true;
}

// ---------- Meteogram for en punkt (NYTT 19/11) ----------
// Knappen "Meteogram har": hela korningen (+0..+61) for vald parameter i vald punkt, alla 30 medlemmar.
// En liten fraga (30 x 62 varden) -> sparas i minnet och via mellanserverns cache. Ritar per timme en lada
// (bred 25-75 %, smal 10-90 % av medlemmarna), median, streck min-max, medlem 0 som linje, troskeln och vald period skuggad.
// Nederbord visas ackumulerad fran +0.
const METEO_TAK = { by: null, nb: null, sikt: 10000, bas: 5000, lag: 8, medel: 8, hog: 8, tot: 8, dimma: 100, noll: 10000 };   // y-axelns tak (m / ft) for sikt och bas
const meteoCache = new Map();
async function meteoHamta(dtg, v, iy, ix) {
  const k = [dtg, v, iy, ix].join(":"); if (meteoCache.has(k)) return meteoCache.get(k);
  const pa = PPARAM[v], KL = ensKalla(dtg, v), nT = ENS_TIDER - KL.off;   // 9/12: timkörning -> fält ur 3-timmarskörningen, tid + off
  const nmH = pa.baraM0 ? 1 : ENS_MEDL;   // 9/12: bara medlem 0 hämtas när de andra saknas
  const hVn = async vn => { const fraga = enc(vn + "[" + KL.off + ":1:" + (ENS_TIDER - 1) + "]" + pniv(pa) + "[0:" + (nmH - 1) + "][" + iy + "][" + ix + "]");
    const res = await hamta(BAS + KL.ens + ".ascii?" + fraga); if (res.st !== 200) throw new Error("Servern svarade " + res.st);
    const r_ = tolka(res.txt)[vn]; if (!r_ || r_.length < nT * nmH) throw new Error("Oväntat svar");
    if (nmH === ENS_MEDL) return r_; const u = new Array(nT * ENS_MEDL).fill(NaN); for (let t = 0; t < nT; t++) u[t * ENS_MEDL] = r_[t]; return u; };
  let raa;
  if (pa.vind) { const a_ = await hVn(pa.vind[0]), b_ = await hVn(pa.vind[1]); raa = Array.from(a_, (x, i) => Math.hypot(x, b_[i])); }   // 9/12: vind på tryckyta
  else if (pa.harled) { const a_ = await hVn(PPARAM[pa.harled[0]].var), b_ = await hVn(PPARAM[pa.harled[1]].var); raa = Array.from(a_, (x, i) => isFinite(x) && isFinite(b_[i]) ? Math.max(0, x - b_[i]) : NaN); }   // 10/12 kväll: regn
  else if (pa.td) { const T = await meteoHamta(dtg, pa.td[0], iy, ix), R = await meteoHamta(dtg, pa.td[1], iy, ix);   // 17/12: daggpunkt per medlem (°C)
    const d = new Float32Array(ENS_TIDER * ENS_MEDL).fill(NaN); for (let i = 0; i < d.length; i++) d[i] = daggpunkt(T[i], R[i]); meteoCache.set(k, d); return d; }
  else raa = await hVn(pa.var);
  const d = new Float32Array(ENS_TIDER * ENS_MEDL).fill(NaN);   // [t][m], i visningsenhet (sista off timmarna saknas i en timkörnings 3-timmarskälla)
  for (let i = 0; i < nT * ENS_MEDL; i++) d[i] = isFinite(raa[i]) ? pa.konv(raa[i]) : pa.saknasSom !== undefined ? pa.saknasSom : NaN;
  // NYTT 19/11 kvall: medlem 0 saknar sikt/molnbas i ensemblefilen -> ur det-filen (samma korning)
  if (m0Det(v) && !Array.from({ length: nT }, (_, t) => d[t * ENS_MEDL]).some(isFinite)) try {
    const r2 = await hamta(BAS + KL.det + ".ascii?" + enc(pa.var + "[" + KL.off + ":1:" + (ENS_TIDER - 1) + "][0][" + iy + "][" + ix + "]"));
    const w = r2.st === 200 ? tolka(r2.txt)[pa.var] : null;
    if (w && w.length >= nT) for (let t = 0; t < nT; t++) d[t * ENS_MEDL] = isFinite(w[t]) ? pa.konv(w[t]) : NaN;
  } catch (x) {}
  meteoCache.set(k, d); return d;
}
function kvantil(s, q) { if (!s.length) return NaN; const p = (s.length - 1) * q, a = Math.floor(p), b = Math.ceil(p); return s[a] + (s[b] - s[a]) * (p - a); }
async function visaMeteogram() {
  const lat = parseFloat($("lat").value.replace(",", ".")), lon = parseFloat($("lon").value.replace(",", "."));
  const r = isFinite(lat) && isFinite(lon) ? ruta(lat, lon) : null, info = $("pMeteoInfo");
  if (!r) { info.textContent = "Välj en punkt inom MEPS-området först (klicka i kartan)."; return; }
  if (!P.dtg) { info.textContent = "Ingen körning vald än."; return; }
  const v = P.meteoV || $("pParam").value, pa = PPARAM[v], dtg = P.dtg;   // 9/12: meteogrammets egen parameter (P.meteoV)
  // 22/11: samma meteogram hamtas redan - starta inte ett till (probVisa anropas manga ganger medan falt laddas)
  const nyckel = [dtg, v, r.iy, r.ix].join(":"); if (P.meteoLaddar === nyckel) return; P.meteoLaddar = nyckel;
  // 22/11: annan parameter/korning - slack det gamla meteogrammet och visa att det nya laddas (orange)
  const R = $("pMeteoRuta"), pnamn = pa.namn.split(",")[0].toLowerCase();
  if (P.meteo && !R.hidden) { R.classList.add("meteoLaddar"); R.dataset.laddar = "Laddar meteogram för " + pnamn + " …"; }
  info.textContent = "Laddar meteogram för " + pnamn + " …"; info.className = "stVant"; $("pMeteo").disabled = true;
  let d; const t0 = performance.now();
  try { d = await meteoHamta(dtg, v, r.iy, r.ix); }
  catch (e) { if (P.meteoLaddar !== nyckel) return; info.textContent = "Meteogrammet gick inte att hämta (" + e.message + ")."; info.className = "fel"; $("pMeteo").disabled = false; R.classList.remove("meteoLaddar"); P.meteoLaddar = null; return; }
  if (P.meteoLaddar !== nyckel) return;   // en nyare hamtning (annan parameter) har startat - den ritar
  P.meteoLaddar = null; R.classList.remove("meteoLaddar");
  $("pMeteo").disabled = false;
  info.textContent = "Klart på " + ((performance.now() - t0) / 1000).toFixed(1) + " s."; info.className = "stOk";
  if (!P.meteo || P.meteo.dtg !== dtg) { P.meteoStart = 0; P.meteoSlut = null; }   // ny korning -> ackumuleringen borjar om fran +0
  if (!P.meteo && typeof extraNollstall === "function") extraNollstall();   // 8/12 (Jakob): nytt meteogram börjar med bara MEPS
  P.meteo = { dtg, v, iy: r.iy, ix: r.ix, d, lat, lon };
  ritaMeteogram();
  // 22/11: syns inte meteogrammet (expanderat under allt, eller liten skarm) - skrolla dit nar det ar klart
  { const R = $("pMeteoRuta"), q = R.getBoundingClientRect(); if (q.top > innerHeight - 80 || q.bottom < 60) R.scrollIntoView({ behavior: "smooth", block: "start" }); }
  // NYTT 20/11 kvall: vindriktning varje timme (byvind) och METAR-observationer (flygplatser) - ritas nar de kommit
  const M1 = P.meteo;
  if (typeof extraHamta === "function") extraHamta(M1);   // 21/11 kvall: AIFS / MET Nordic / nowcast om de ar pa
  if (v === "by") try { M1.u = await meteoHamta(dtg, "u10", r.iy, r.ix); M1.w = await meteoHamta(dtg, "v10", r.iy, r.ix); if (P.meteo === M1) ritaMeteogram(); } catch (e) {}
  // 22/11: METAR-status bredvid knappen (varfor METAR inte syns), som for de andra kallorna
  const mInfo = t => { const e = $("pMeteoMetarInfo"); if (e && P.meteo === M1) e.textContent = t ? "METAR: " + t : ""; };
  if (!["by", "sikt", "bas", "t2", "td"].includes(v)) mInfo("finns inte för " + PPARAM[v].namn.toLowerCase().split(",")[0]);
  else if (typeof narmasteICAO === "function") try {
    const icao = narmasteICAO(lat, lon), tim = Math.min(72, Math.ceil((Date.now() - dtgDatum(dtg).getTime()) / 3600e3) + 1);
    if (!icao) mInfo("ingen flygplats med METAR inom " + METAR_AVST + " km från punkten");
    else if (tim <= 0) mInfo("körningen har inte börjat än – inga observationer");
    else { mInfo("hämtas från " + icao + " …"); const obs = await hamtaMetar(icao, tim);
      if (P.meteo === M1) { if (obs && obs.length) { M1.icao = icao; M1.obs = obs; mInfo(icao + ", " + obs.length + " obs"); ritaMeteogram(); } else mInfo(obs ? "inga observationer från " + icao + " under körningens tid" : "kunde inte hämtas från " + icao); } }
  } catch (e) { mInfo("kunde inte hämtas (" + (e.message || e) + ")"); }
}
// NYTT 19/11 em: nederbord i meteogrammet kan visas som
//   ack = ackumulerat fran en starttimme (dra startlinjen, klicka pa tidsaxeln, dubbelklick = +0)
//   h1  = per timme (timmen som slutar vid tidpunkten)
//   h3/h6 = per 3 resp. 6 h i fasta block som slutar 00/03/06... resp. 00/06/12/18 UTC (TAF-/prognosperioder)
// Allt raknas ur samma hamtade data (precipitation_amount_acc), inget nytt hamtas.
const NB_LAGE_NAMN = { ack: "Ackumulerat från start", h1: "Per timme", h3: "Per 3 h (00, 03, 06 … UTC)", h6: "Per 6 h (00, 06, 12, 18 UTC)" };
let nbLage = NB_LAGE_NAMN[lasa("mt:meteoNb")] ? lasa("mt:meteoNb") : "ack";
let meteoGeo = null;   // senaste ritningens matt (for att dra startlinjen)
// NYTT 24/11 (Jakob): vilken medlem ar extrem - siffror vid min/max i varje stapel (knappen) + kurvorna vid hovring
(function meteoExtKnapp() {
  const b = $("pMeteoExt"); if (!b) return; b.setAttribute("aria-pressed", String(lasa("mt:meteoExt") === "pa"));
  b.addEventListener("click", () => { const pa = lasa("mt:meteoExt") !== "pa"; lagra("mt:meteoExt", pa ? "pa" : "av"); b.setAttribute("aria-pressed", String(pa)); if (P.meteo) ritaMeteogram(); });
})();
(function metarKnapp() {
  const b = $("pMeteoMetar"); if (!b) return; b.setAttribute("aria-pressed", String(lasa("mt:meteoMetar") !== "av"));
  b.addEventListener("click", () => { const pa = lasa("mt:meteoMetar") === "av"; lagra("mt:meteoMetar", pa ? "pa" : "av"); b.setAttribute("aria-pressed", String(pa)); if (P.meteo) ritaMeteogram(); });
})();
function meteoAxelFlytta() { const ax = $("meteoAxel"), sk = document.querySelector(".meteoskroll"); if (ax && sk) ax.setAttribute("transform", "translate(" + sk.scrollLeft + ",0)"); }
// 21/11: Expandera - meteogrammet flyttas under allt annat, hela sidans bredd (och tillbaka)
function meteoExpandera() {
  const r = $("pMeteoRuta"), stor = !r.classList.contains("meteoStor"), k = $("pMeteoStor");
  if (stor) $("meteoNedre").appendChild(r); else document.querySelector("#vyP .meteo").appendChild(r);
  r.classList.toggle("meteoStor", stor); k.textContent = stor ? "⤡ Tillbaka" : "⤢ Expandera"; lagra("mt:meteoStor", stor ? "ja" : "nej");
  if (stor) r.scrollIntoView({ behavior: "smooth", block: "nearest" });
  ritaMeteogram();
}
function ritaMeteogram() {
  const M0 = P.meteo, ruta_ = $("pMeteoRuta"); if (!M0) { ruta_.hidden = true; return; }
  const css = getComputedStyle(document.documentElement), c = n => css.getPropertyValue(n).trim();
  const pa = PPARAM[M0.v], nb = pa.agg === "summa", nt = ENS_TIDER, nm = ENS_MEDL;
  $("pMeteoNbRad").hidden = !nb;
  const lage = nb ? nbLage : null;
  // 8/12 (Jakob "Kör"): med IFS/AIFS på blir tidsaxeln upp till 15 dygn - MEPS-delen som förut, därefter smalare timmar
  const mepsPa = P.meteoMeps !== false;
  let NT = nt;
  if (typeof EXTRA_PA !== "undefined" && M0.extra) { let mx = 0; const b0 = dtgDatum(M0.dtg).getTime();
    for (const k of Object.keys(EXTRA_KALLOR).filter(q => EXTRA_KALLOR[q].lang)) { const d = EXTRA_PA[k] && M0.extra[k]; if (d && d.tider) for (const t of d.tider) mx = Math.max(mx, t); }   // 13/12: + GFS
    if (mx) NT = Math.max(nt, Math.min(nt + 420, Math.floor((mx - b0) / 3600e3) + 1)); }
  // 13/12 (Jakob): ackumuleringens start får ligga efter MEPS slut när en längre modell (IFS/AIFS/GFS) visas - MEPS tar då slut där MEPS slutar
  const start = Math.min((lage === "ack" ? NT : nt) - 2, Math.max(0, P.meteoStart || 0));
  // 8/12 (Jakob): slutspak - dras från höger, tiden efter räknas inte (inte i staplarna, inte i y-skalan)
  const slut = Math.max(lage === "ack" ? start + 1 : 1, Math.min(NT - 1, P.meteoSlut === null || P.meteoSlut === undefined ? NT - 1 : P.meteoSlut));
  const raa = (t, m) => { if (!iUrval(m)) return NaN; const w = M0.d[t * nm + m]; return isFinite(w) ? w : NaN; };   // 20/11 kvall: medlemsurval
  const bas = dtgDatum(M0.dtg).getTime(), timUTC = t => new Date(bas + t * 3600e3).getUTCHours();
  // Staplar: kolumnerna t0..t1 och ett varde per medlem
  const poster = [];
  if (!nb) for (let t = 0; t < nt; t++) poster.push({ t0: t, t1: t, v: Float32Array.from({ length: nm }, (_, m) => raa(t, m)) });
  else if (lage === "ack") { for (let t = start; t < nt; t++) poster.push({ t0: t, t1: t, v: Float32Array.from({ length: nm }, (_, m) => Math.max(0, raa(t, m) - raa(start, m))) }); }
  else {
    const N = lage === "h1" ? 1 : lage === "h3" ? 3 : 6;
    for (let t = N; t < nt; t++) if (N === 1 || timUTC(t) % N === 0)
      poster.push({ t0: t - N + 1, t1: t, v: Float32Array.from({ length: nm }, (_, m) => Math.max(0, raa(t, m) - raa(t - N, m))) });
  }
  for (let i = poster.length - 1; i >= 0; i--) if (poster[i].t1 > slut) poster.splice(i, 1);
  if (!mepsPa) poster.length = 0;   // 8/12: knappen MEPS av
  const tak = METEO_TAK[M0.v];
  let ymax = 0, ymin = 0; for (const p of poster) for (const w of p.v) if (isFinite(w)) { ymax = Math.max(ymax, tak ? Math.min(w, tak) : w); ymin = Math.min(ymin, w); }
  // 21/11 kvall: andra modeller (AIFS, MET Nordic, nowcast) - extra.js - tas med i skalan
  const EX = typeof extraSerier === "function" ? extraSerier(M0, nb ? lage : null, start, bas, Math.min(slut + 1, NT)) : [];
  for (const w of typeof extraVarden === "function" ? extraVarden(EX) : []) if (isFinite(w)) { ymax = Math.max(ymax, tak ? Math.min(w, tak) : w); ymin = Math.min(ymin, w); }
  const trosk = parseFloat($("pTrosk").value.replace(",", "."));
  const visaTrosk = isFinite(trosk) && !nb && M0.v === $("pParam").value;   // 9/12: tröskeln gäller kartans parameter
  if (visaTrosk) { ymax = Math.max(ymax, trosk); ymin = Math.min(ymin, trosk); }
  // jamna steg pa y-axeln (1, 2, 2,5 eller 5 x 10^n). NYTT 20/11: negativa varden (temperatur) -> axeln borjar under 0
  const spann = (tak || Math.max(1, ymax * 1.05)) - ymin * 1.05;
  const steg = (() => { const r = spann / 5, e = 10 ** Math.floor(Math.log10(r)); for (const f of [1, 2, 2.5, 5, 10]) if (f * e >= r) return f * e; })();
  ymax = Math.ceil((tak || Math.max(1, ymax * 1.05)) / steg) * steg; ymin = Math.floor(ymin * 1.05 / steg) * steg;
  const nSteg = Math.round((ymax - ymin) / steg);
  const visaMetar = lasa("mt:meteoMetar") !== "av";   /* 21/11 kvall: knappen METAR (pa som standard) */
  const harObsVind = visaMetar && M0.v === "by" && M0.obs && M0.obs.some(o => isFinite(o.dd));
  const harVind = M0.v === "by" && M0.u && M0.w, KOL = 14, VM = 46, H = 210, TOPP = 10, UNDER = 34 + (harVind ? 22 : 0) + (harObsVind ? 16 : 0), B = nt * KOL + (NT - nt) * KOL / 4, W = VM + B + 8;
  // 8/12: x för timmens vänsterkant (efter MEPS slut: en fjärdedel så breda timmar) och timmens mitt
  const K2 = KOL / 4, xh = h => h <= nt ? VM + h * KOL : VM + nt * KOL + (h - nt) * K2, xm = h => h < nt ? VM + (h + 0.5) * KOL : xh(h) + K2 / 2;
  const xinv = px => { const q = px - VM; return q < nt * KOL ? Math.floor(q / KOL) : nt + Math.floor((q - nt * KOL) / K2); };
  meteoGeo = { KOL, VM, nt: NT, ntM: nt, TOPP, H, xinv, xh, xm, ack: lage === "ack" };
  const y = w => TOPP + H - (Math.max(ymin, Math.min(w, ymax)) - ymin) / (ymax - ymin) * H;
  const svg = $("pMeteoSvg"); svg.textContent = ""; svg.setAttribute("width", W); svg.setAttribute("height", TOPP + H + UNDER);
  const g = (n, a, t) => svg.appendChild(el(n, a, t));
  // vald period
  let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
  g("rect", { x: VM + a * KOL, y: TOPP, width: (b - a + 1) * KOL, height: H, fill: "#1f6feb", opacity: 0.08 });
  // ackumulerat: gratt fore starten
  if (lage === "ack" && start > 0) g("rect", { x: VM, y: TOPP, width: xh(start) - VM, height: H, fill: c("--dim"), opacity: 0.15 });
  if (slut < NT - 1) g("rect", { x: xh(slut + 1), y: TOPP, width: xh(NT) - xh(slut + 1), height: H, fill: c("--dim"), opacity: 0.15 });   // 8/12: efter slutet
  // y-axel med 5 steg
  for (let i = 0; i <= nSteg; i++) { const w = ymin + steg * i, yy = y(w);
    g("line", { x1: VM, x2: VM + B, y1: yy, y2: yy, stroke: c("--line"), "stroke-width": 0.7 });
    g("text", { x: VM - 4, y: yy + 3, "font-size": 9.5, "text-anchor": "end", fill: c("--dim") }, (pa.enhet === "m" || pa.enhet === "ft" ? Math.round(w) : +w.toFixed(1)).toLocaleString("sv-SE")); }
  g("text", { x: 4, y: TOPP + 8, "font-size": 9.5, fill: c("--dim") }, pa.enhet);
  // 21/11: fast y-axel - en kopia av skalan som foljer med nar man skrollar i sidled (laggs overst nar ritningen ar klar)
  { const ax = el("g", { id: "meteoAxel" });
    ax.appendChild(el("rect", { x: 0, y: 0, width: VM - 1, height: TOPP + H + 4, fill: c("--panel") || "#fff", opacity: 0.94 }));
    for (let i = 0; i <= nSteg; i++) { const w = ymin + steg * i; ax.appendChild(el("text", { x: VM - 4, y: y(w) + 3, "font-size": 9.5, "text-anchor": "end", fill: c("--dim") }, (pa.enhet === "m" || pa.enhet === "ft" ? Math.round(w) : +w.toFixed(1)).toLocaleString("sv-SE"))); }
    ax.appendChild(el("text", { x: 4, y: TOPP + 8, "font-size": 9.5, fill: c("--dim") }, pa.enhet));
    ax.appendChild(el("line", { x1: VM - 1, x2: VM - 1, y1: TOPP, y2: TOPP + H, stroke: c("--line") }));
    setTimeout(() => { svg.appendChild(ax); meteoAxelFlytta(); }, 0); }
  // tidsaxel: dygnsgranser och var 6:e timme
  for (let t = 0; t < NT; t++) { const dd = new Date(bas + t * 3600e3), h = dd.getUTCHours(), x = xh(t), lang = t >= nt;
    if (h === 0 && t > 0) g("line", { x1: x, x2: x, y1: TOPP, y2: TOPP + H + 4, stroke: c("--dim"), "stroke-width": 0.8 });
    if (lang ? h % 12 === 0 && h !== 0 : h % 6 === 0) g("text", { x: lang ? x : x + KOL / 2, y: TOPP + H + 13, "font-size": 9.5, "text-anchor": "middle", fill: c("--dim") }, p2(h));
    if (h === 0 || t === 0) g("text", { x: x + 2, y: TOPP + H + 27, "font-size": 9.5, fill: c("--fg") }, VECKODAG[dd.getUTCDay()] + " " + dd.getUTCDate() + "/" + (dd.getUTCMonth() + 1)); }
  // ladorna (en per stapel; 3/6 h-staplar ar bredare)
  const lada = "#7aa7e0", visa = visaLage(), vm = /^m\d+$/.test(visa) ? +visa.slice(1) : null;
  const mitt = p => VM + (p.t0 + p.t1 + 1) / 2 * KOL, bredd = p => (p.t1 - p.t0 + 1) * KOL;
  const periodText = p => p.t0 === p.t1 && lage !== "h1" ? tidText(p.t1) : p2(timUTC(p.t0 - 1 < 0 ? 0 : p.t0 - 1)) + "–" + p2(timUTC(p.t1)) + "Z (+" + (p.t0 - 1) + " till +" + p.t1 + ")";
  const visaExt = lasa("mt:meteoExt") === "pa", extG = el("g", { style: "pointer-events:none" }), hovG = el("g", { style: "pointer-events:none" });
  let hovSenast = "";
  const meteoExtLinjer = (mx, mn) => {   // hela kurvan for max- och min-medlemmen i stapeln man hovrar
    const k = mx + ":" + mn; if (k === hovSenast) return; hovSenast = k; hovG.textContent = "";
    for (const [m, farg] of [[mx, "#dc2626"], [mn, "#2563eb"]]) { if (m < 0) continue; let dd = "";
      for (const q of poster) { const w = q.v[m]; if (isFinite(w)) dd += (dd ? "L" : "M") + mitt(q) + " " + y(w); }
      if (dd) { hovG.appendChild(el("path", { d: dd, fill: "none", stroke: farg, "stroke-width": 1.6, "stroke-dasharray": "3 2", opacity: 0.9 }));
        const sista = poster.filter(q => isFinite(q.v[m])).pop();
        if (sista) hovG.appendChild(el("text", { x: mitt(sista) + 4, y: y(sista.v[m]) + 3, "font-size": 9, "font-weight": 700, fill: farg }, "m" + m)); } }
  };
  for (const p of poster) {
    const s = Array.from(p.v).filter(isFinite).sort((u, w) => u - w); if (!s.length) continue;
    const x = mitt(p), bb = bredd(p), q10 = kvantil(s, 0.1), q25 = kvantil(s, 0.25), q50 = kvantil(s, 0.5), q75 = kvantil(s, 0.75), q90 = kvantil(s, 0.9);
    g("line", { x1: x, x2: x, y1: y(s[0]), y2: y(s[s.length - 1]), stroke: lada, "stroke-width": 1 });
    // smal lada 10-90 %, bred lada 25-75 % ovanpa
    g("rect", { x: x - bb * 0.18, y: y(q90), width: bb * 0.36, height: Math.max(1, y(q10) - y(q90)), fill: "#a9c6ec" });
    g("rect", { x: x - bb * 0.38, y: y(q75), width: bb * 0.76, height: Math.max(1, y(q25) - y(q75)), fill: lada });
    g("line", { x1: x - bb * 0.38, x2: x + bb * 0.38, y1: y(q50), y2: y(q50), stroke: "#1b3a6b", "stroke-width": 1.6 });
    // 20/11 kvall: egen tipsruta med farger (min bla, median fet, max rod) och vilken korning/medlem som ger min och max
    let mMin = -1, mMax = -1; for (let m = 0; m < nm; m++) { const w = p.v[m]; if (!isFinite(w)) continue; if (mMin < 0 || w < p.v[mMin]) mMin = m; if (mMax < 0 || w > p.v[mMax]) mMax = m; }
    const f1 = w => w.toFixed(1).replace(".", ",");
    const html = periodText(p) + "\n" + mmmHtml(s[0], q50, s[s.length - 1], f1, pa.enhet) + "\n<span class=\"dim\">10 % " + f1(q10) + " · 25 % " + f1(q25) + " · 75 % " + f1(q75) + " · 90 % " + f1(q90) + "</span>" +
      "\n<span class=\"dim\">max " + medlemText(mMax, M0.dtg) + " · min " + medlemText(mMin, M0.dtg) + "</span>" +
      (visaTrosk ? "\n" + s.filter(w => pa.villkor === "≥" ? w >= trosk : w < trosk).length + " av " + s.length + " " + pa.villkor + " " + trosk + " " + pa.enhet : "") +
      (nb ? "\n" + s.filter(w => w >= 0.1).length + " av " + s.length + " medlemmar ≥ 0,1 mm" : "");
    if (visaExt && mMax >= 0 && mMin >= 0 && mMax !== mMin) {   // 24/11: medlemsnummer vid extremerna
      extG.appendChild(el("text", { x, y: y(s[s.length - 1]) - 3, "font-size": 8, "font-weight": 700, "text-anchor": "middle", fill: "#b91c1c" }, String(mMax)));
      extG.appendChild(el("text", { x, y: y(s[0]) + 9, "font-size": 8, "font-weight": 700, "text-anchor": "middle", fill: "#1d4ed8" }, String(mMin))); }
    const hit = el("rect", { x: VM + p.t0 * KOL, y: TOPP, width: bb, height: H, fill: "transparent" });
    hit.addEventListener("mousemove", ev => { visaKTips(html, ev.clientX + 14, ev.clientY + 14, true); meteoExtLinjer(mMax, mMin); });
    hit.addEventListener("mouseleave", () => { $("kTips").hidden = true; meteoExtLinjer(-1, -1); });
    svg.appendChild(hit);
  }
  // linjer: medlem 0 (rod) och ev. vald medlem (svart)
  const linje = (m, farg, br, streck) => { let dd = ""; for (const p of poster) { const w = p.v[m]; if (isFinite(w)) dd += (dd ? "L" : "M") + mitt(p) + " " + y(w); }
    if (dd) g("path", { d: dd, fill: "none", stroke: farg, "stroke-width": br, "stroke-dasharray": streck || "" }); };
  linje(0, "#d62828", 1.6);
  if (vm !== null && vm !== 0) linje(vm, c("--fg"), 1.4, "4 2");
  svg.appendChild(extG); svg.appendChild(hovG);
  if (NT > nt) { const xs = xh(nt); g("line", { x1: xs, x2: xs, y1: TOPP, y2: TOPP + H, stroke: "#64748b", "stroke-width": 1, "stroke-dasharray": "2 2" });
    g("text", { x: xs + 3, y: TOPP + 10, "font-size": 9, fill: "#64748b" }, "MEPS slut – timmarna smalare efter"); }
  if (EX.length) extraRita(svg, EX, xm, y, h => { const d = new Date(bas + h * 3600e3); return p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + "Z"; });
  if (visaTrosk) { g("line", { x1: VM, x2: VM + B, y1: y(trosk), y2: y(trosk), stroke: "#f97316", "stroke-width": 1.4, "stroke-dasharray": "6 3" });
    g("text", { x: VM + B - 2, y: y(trosk) - 3, "font-size": 9.5, "text-anchor": "end", fill: "#c2410c" }, "tröskel " + trosk.toLocaleString("sv-SE") + " " + pa.enhet); }
  // NYTT 20/11 kvall: METAR-observationer (svarta prickar) for passerade timmar, narmaste flygplats
  let obsAntal = 0;
  if (visaMetar && M0.obs && !nb) for (const o of M0.obs) {
    const h = (o.t - bas) / 3600e3; if (h < -0.5 || h > nt - 0.5) continue;
    let w = NaN, ihalig = false, txt = "";
    if (M0.v === "by") { if (isFinite(o.gg)) w = o.gg; else if (isFinite(o.ff)) { w = o.ff; ihalig = true; txt = " (ingen by – medelvind)"; } }
    else if (M0.v === "sikt") w = isFinite(o.sikt) ? Math.min(o.sikt >= 9999 ? 10000 : o.sikt, 10000) : NaN;
    else if (M0.v === "bas") { const l = o.lager.filter(x => x.kat >= 2).map(x => x.ft); if (o.vv !== null) l.push(o.vv); w = l.length ? Math.min(...l) : o.inga || o.lager.length ? (tak || 5000) : NaN; if (!l.length && isFinite(w)) txt = " (inga moln SCT+)"; }
    else if (M0.v === "t2") w = o.tc;
    else if (M0.v === "td") w = o.td;   // 17/12: METAR-daggpunkt
    if (!isFinite(w)) continue; obsAntal++;
    const cx_ = VM + (h + 0.5) * KOL, pt = el("circle", { cx: cx_, cy: y(w), r: 3.2, fill: ihalig ? "none" : "#111", stroke: "#111", "stroke-width": 1.4 });
    const ti = el("title"); ti.textContent = "METAR " + M0.icao + " " + p2(new Date(o.t).getUTCHours()) + ":" + p2(new Date(o.t).getUTCMinutes()) + "Z: " + (pa.enhet === "m" || pa.enhet === "ft" ? Math.round(w) : w) + " " + pa.enhet + txt + "\n" + o.raw;
    pt.appendChild(ti); svg.appendChild(pt);
  }
  // NYTT 20/11 kvall: vindriktning varje timme (byvind) - ensemblens medelriktning ur u/v 10 m, pilen blekare ju
  // mer medlemmarna ar oense (langden av medelvektorn av enhetsvektorerna)
  if (harVind) {
    const yv = TOPP + H + 34 + 10, lon = isFinite(M0.lon) ? M0.lon : 15, th = LCC.n * (lon - 15) * LCC.rad, cs = Math.cos(th), sn = Math.sin(th);
    g("text", { x: 4, y: yv + 4, "font-size": 9.5, fill: c("--dim") }, "riktn.");
    for (let t = 0; t < nt; t++) {
      let sx = 0, sy = 0, k = 0;
      for (let m = 0; m < nm; m++) { if (!iUrval(m)) continue; const u = M0.u[t * nm + m], w = M0.w[t * nm + m]; if (!isFinite(u) || !isFinite(w)) continue;
        const ue = u * cs + w * sn, ve = -u * sn + w * cs, f = Math.hypot(ue, ve); if (f < 0.1) continue; sx += ue / f; sy += ve / f; k++; }
      if (!k) continue;
      const R = Math.hypot(sx, sy) / k, rikt = (Math.atan2(-sx, -sy) * 180 / Math.PI + 360) % 360;   // varifran vinden blaser
      const x = VM + t * KOL + KOL / 2, gp = el("g", { transform: "translate(" + x + " " + yv + ") rotate(" + (rikt + 180) + ")", opacity: Math.max(0.2, R) });
      gp.appendChild(el("line", { x1: 0, y1: 5, x2: 0, y2: -5, stroke: c("--fg"), "stroke-width": 1.3 }));
      gp.appendChild(el("path", { d: "M -2.8 -2 L 0 -6 L 2.8 -2 Z", fill: c("--fg") }));
      const ti = el("title"); ti.textContent = tidText(t) + ": vind från " + String(Math.round(rikt)).padStart(3, "0") + "° (ensemblens medelriktning, 10 m), samstämmighet " + Math.round(R * 100) + " %"; gp.appendChild(ti);
      svg.appendChild(gp);
    }
  }
  // 20/11 kvall: observerad vindriktning ur METAR (rod pil, raden under modellens), for passerade timmar
  if (harObsVind) {
    const yo = TOPP + H + 34 + (harVind ? 22 : 0) + 6;
    g("text", { x: 4, y: yo + 4, "font-size": 9.5, fill: "#b91c1c" }, "METAR");
    for (const o of M0.obs) {
      if (!isFinite(o.dd)) continue; const h = (o.t - bas) / 3600e3; if (h < -0.5 || h > nt - 0.5) continue;
      const x = VM + (h + 0.5) * KOL, gp = el("g", { transform: "translate(" + x + " " + yo + ") rotate(" + (o.dd + 180) + ")" });
      gp.appendChild(el("line", { x1: 0, y1: 5, x2: 0, y2: -5, stroke: "#b91c1c", "stroke-width": 1.5 }));
      gp.appendChild(el("path", { d: "M -2.8 -2 L 0 -6 L 2.8 -2 Z", fill: "#b91c1c" }));
      const ti = el("title"); ti.textContent = "METAR " + M0.icao + " " + p2(new Date(o.t).getUTCHours()) + ":" + p2(new Date(o.t).getUTCMinutes()) + "Z: vind från " + String(o.dd).padStart(3, "0") + "° " + o.ff + (isFinite(o.gg) ? "G" + o.gg : "") + " kt"; gp.appendChild(ti);
      svg.appendChild(gp);
    }
  }
  // startlinjen for ackumulering (dras med mus/finger; handtaget har touch-action: none)
  if (lage === "ack") {
    const xs = xm(start);
    g("line", { x1: xs, x2: xs, y1: TOPP, y2: TOPP + H, stroke: "#0f766e", "stroke-width": 2 });
    const hand = el("g", { class: "meteohandtag", "data-handtag": "1" });
    hand.appendChild(el("rect", { x: xs - 9, y: TOPP, width: 18, height: 18, rx: 4, fill: "#0f766e" }));
    hand.appendChild(el("text", { x: xs, y: TOPP + 13, "font-size": 11, "text-anchor": "middle", fill: "#fff" }, "⇔"));
    const ti = el("title"); ti.textContent = "Dra för att välja var ackumuleringen börjar (dubbelklick = +0)"; hand.appendChild(ti);
    svg.appendChild(hand);
    g("text", { x: xs + 12, y: TOPP + 13, "font-size": 10, fill: "#0f766e" }, "start " + tidText(start));
  }
  // 8/12 (Jakob): slutspaken (alla parametrar)
  { const xe = xm(slut);
    g("line", { x1: xe, x2: xe, y1: TOPP, y2: TOPP + H, stroke: "#7c2d12", "stroke-width": 2, "stroke-dasharray": slut < NT - 1 ? "" : "3 3", opacity: slut < NT - 1 ? 1 : 0.5 });
    const hand = el("g", { class: "meteohandtag", "data-handtag": "s" });
    hand.appendChild(el("rect", { x: xe - 9, y: TOPP + H - 18, width: 18, height: 18, rx: 4, fill: "#7c2d12" }));
    hand.appendChild(el("text", { x: xe, y: TOPP + H - 5, "font-size": 11, "text-anchor": "middle", fill: "#fff" }, "⇔"));
    const ti = el("title"); ti.textContent = "Dra för att välja var meteogrammet slutar – tiden efter räknas inte med (dubbelklick = hela körningen)"; hand.appendChild(ti);
    svg.appendChild(hand);
    if (slut < NT - 1) g("text", { x: xe - 12, y: TOPP + H - 5, "font-size": 10, "text-anchor": "end", fill: "#7c2d12" }, "slut " + tidText(slut)); }
  const lageText = !nb ? "" : lage === "ack" ? " (ackumulerad från " + tidText(start) + (slut < NT - 1 ? " till " + tidText(slut) : "") + ")" : lage === "h1" ? " (per timme)" : lage === "h3" ? " (per 3 h)" : " (per 6 h)";
  $("pMeteoTitel").textContent = "Meteogram " + pa.namn.split(",")[0].toLowerCase() + lageText + " – " + (typeof platsNamn === "function" && /\(/.test(platsNamn(M0.lat, M0.lon)) ? platsNamn(M0.lat, M0.lon) + ", " : "") + M0.lat.toFixed(2) + "N " + M0.lon.toFixed(2) + "E, körning " + M0.dtg;
  $("pMeteoForkl").textContent = "Bred låda = 25–75 % av medlemmarna, smal låda = 10–90 %, mörkt streck = median, tunt streck = min–max. Röd linje = medlem 0" +
    (vm !== null && vm !== 0 ? ", svart streckad = medlem " + vm : "") + (visaTrosk ? ", orange = tröskel" : "") + ". Blå skuggning = vald period. Håll musen över en stapel för värden – då ritas även kurvorna för den medlem som är högst (röd streckad) och lägst (blå streckad) där." +
    (lasa("mt:meteoExt") === "pa" ? " Siffrorna = medlemsnummer för högst (röd) och lägst (blå) i varje stapel; 15–29 = förra körningen." : "") +
    (lage === "ack" ? " Grön linje = start för ackumuleringen: dra i handtaget eller klicka på tidsaxeln, dubbelklicka för +0." : "") +
    (lage === "h3" || lage === "h6" ? " Varje stapel = summan i blocket (fasta UTC-block, ofullständigt första block hoppas över)." : "") +
    (METEO_TAK[M0.v] ? " Skalan slutar vid " + METEO_TAK[M0.v].toLocaleString("sv-SE") + " " + pa.enhet + "." : "") +
    (obsAntal ? " Svarta prickar = METAR " + M0.icao + (M0.v === "by" ? " (ihålig = medelvind, ingen by rapporterad)" : M0.v === "bas" ? " (lägsta SCT/BKN/OVC/VV)" : "") + "." : "") +
    (harVind ? " Pilarna = vindriktning 10 m (ensemblens medel), blekare = medlemmarna oense." : "") + (harObsVind ? " Röda pilar = observerad vindriktning (METAR)." : "") +
    (typeof extraForkl === "function" ? extraForkl(EX) : "") +
    (medlemmar().length < ENS_MEDL ? " Bara " + ($("pMedl").value === "nya" ? "de 15 nya medlemmarna (0–14)" : "de 15 gamla medlemmarna (15–29, förra körningen)") + "." : "");
  ruta_.hidden = false;
  { const ps = $("pMeteoParam"); if (ps && ps.value !== M0.v) ps.value = M0.v; }
  if (typeof meteoPanelerRita === "function") meteoPanelerRita();
}
// Dra startlinjen (eller klicka pa tidsaxeln under diagrammet) - lyssnarna sitter pa svg-elementet, som finns kvar mellan ritningarna
function meteoDragInit() {
  const svg = $("pMeteoSvg"); let drar = false;
  const timme = e => { const G = meteoGeo, r = svg.getBoundingClientRect(); return Math.min(G.nt - 1, Math.max(0, G.xinv ? G.xinv(e.clientX - r.left) : Math.floor((e.clientX - r.left - G.VM) / G.KOL))); };
  const ack = () => P.meteo && PPARAM[P.meteo.v].agg === "summa" && nbLage === "ack";
  const satt = t => { t = Math.min((meteoGeo.ack ? meteoGeo.nt : meteoGeo.ntM || meteoGeo.nt) - 2, t); if (t !== (P.meteoStart || 0)) { P.meteoStart = t; ritaMeteogram(); } };
  // 8/12: slutspaken - aldrig före starten (ack) / före +1
  const sattSlut = t => { const G = meteoGeo, min = ack() ? (P.meteoStart || 0) + 1 : 1, v = Math.max(min, Math.min(G.nt - 1, t)), ny = v >= G.nt - 1 ? null : v;
    if (ny !== (P.meteoSlut === undefined ? null : P.meteoSlut)) { P.meteoSlut = ny; ritaMeteogram(); } };
  svg.addEventListener("pointerdown", e => {
    if (!P.meteo || !meteoGeo) return;
    const r = svg.getBoundingClientRect(), yy = e.clientY - r.top, G = meteoGeo;
    const h = e.target.closest && e.target.closest("[data-handtag]"), paAxel = yy > G.TOPP + G.H;
    if (h && h.dataset.handtag === "s") drar = "s";
    else if (ack() && (h || paAxel)) drar = "a";
    else return;
    try { svg.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault(); if (drar === "s") sattSlut(timme(e)); else satt(timme(e));
  });
  svg.addEventListener("pointermove", e => { if (drar) { e.preventDefault(); if (drar === "s") sattSlut(timme(e)); else satt(timme(e)); } });
  const slut = () => { drar = false; };
  svg.addEventListener("pointerup", slut); svg.addEventListener("pointercancel", slut);
  svg.addEventListener("dblclick", e => { if (!P.meteo) return; const h = e.target.closest && e.target.closest("[data-handtag]");
    if (h && h.dataset.handtag === "s") { P.meteoSlut = null; ritaMeteogram(); } else if (ack()) satt(0); });
}

// Automatisk hamtning nar man stegar: vantar 0,5 s efter sista klicket, hamtar bara det som saknas.
// Pagar redan en hamtning tas nasta steg nar den ar klar.
let autoTimer = null;
function autoHamta() {
  if (fav) { if (P.detalj) { clearTimeout(autoTimer); autoTimer = setTimeout(favDetaljPeriod, 500); } return; }   // Favoriter hamtar bara for Detalj (1/12)
  if (!$("pAuto").checked) return;
  clearTimeout(autoTimer); P.autoVantar = true;
  autoTimer = setTimeout(() => {
    if (P.upptagen) { P.autoIgen = true; return; }
    if (typeof komboAktiv === "function" && komboAktiv()) { P.autoVantar = false; komboHamta(true); return; }
    const o0 = berakna(); if (!o0 || !P.dtg) { P.autoVantar = false; probVisa(); return; }
    if (!saknadeTimmar({ ...o0, dtg: P.dtg }, periodTimmar().lista).length) { P.autoVantar = false; probVisa(); return; }
    probHamta(true);
  }, 500);
}

// Den troskel som ett inskrivet varde i praktiken motsvarar, givet hur vardena lagras:
// "≥" med jamna steg: uppat till narmaste steg (31,6 kt -> 32 kt).
// "<" med tabell (avrundat nedat vid lagring): uppat till narmaste tabellvarde (1 450 m -> 1 500 m).
function effektivTrosk(pa, t) {
  if (pa.tabell) { const T = pa.tabell; for (const v of T) if (v >= t - 1e-9) return v; return T[T.length - 1]; }
  return Math.round(Math.ceil(t / pa.steg - 1e-9) * pa.steg * 1000) / 1000;
}
function stegText(pa, v) {
  if (!pa.tabell) return pa.steg.toLocaleString("sv-SE") + " " + pa.enhet;
  const T = pa.tabell, i = T.indexOf(v), d = i > 0 ? T[i] - T[i - 1] : T[1] - T[0];
  return d.toLocaleString("sv-SE") + " " + pa.enhet + " här";
}

// ---------- Kontroller ----------
// NYTT 20/11 kvall: i VARDELAGET (Visa = medel/max/min/enskild medlem) ar snabbvalen av/pa-knappar for isolinjer -
// alla, ingen, en eller nagra. Valen sparas per parameter (mt:isoVal:<param>). Egen troskel ger alltid en extra linje.
// I sannolikhetslaget valjer snabbvalen troskeln som forut.
function isoValen(v) {
  try { const a = JSON.parse(lasa("mt:isoVal:" + v) || "null"); if (Array.isArray(a)) return a.filter(x => PPARAM[v].snabb.includes(x)); } catch (e) {}
  return (ISO_VARDE[v] || []).map(n => n.v).filter(x => PPARAM[v].snabb.includes(x));
}
// 22/11: tunnare overst (den gamla "2 2"/3 blev parlor med rundade andar) - grovsta nu hel 2,7
const ISO_STIL = [{ streck: "6 3", bredd: 1.5 }, { streck: "3 2", bredd: 1.8 }, { streck: "", bredd: 2.1 }, { streck: "10 3 2 3", bredd: 2.2 }, { streck: "8 3", bredd: 2.4 }, { streck: "", bredd: 2.7 }];
// stil for linje i av n: 2 linjer -> den hogsta far mittenstilen (som nar det finns tre)
const isoStilIndex = (i, n) => Math.min(ISO_STIL.length - 1, Math.round(i * (n === 2 ? 3 : ISO_STIL.length - 1) / Math.max(1, n - 1)));
// Valda isolinjer med stil: lindrigast forst (tunn, streckad), varst sist (tjock, hel)
function isoNivaerVarde(v) {
  const pa = PPARAM[v], val = isoValen(v).slice().sort((a, b) => pa.villkor === "<" ? b - a : a - b);
  return val.map((x, i) => ({ v: x, ...ISO_STIL[isoStilIndex(i, val.length)] }));
}
function sattParam(behallTrosk) {
  if ($("pIsoProbFalt")) $("pIsoProbFalt").hidden = visaLage() !== "sannolikhet";   // 1/12 kväll: Favoriter byter pVisa utan change-händelse - knapparna kom inte tillbaka
  const v = $("pParam").value, pa = PPARAM[v], vardelage = visaLage() !== "sannolikhet";
  $("pEnhet").textContent = pa.enhet; $("pTroskEtikett").textContent = vardelage ? "Egen linje (" + pa.villkor + ")" : "Tröskel (" + pa.villkor + ")";
  if (!behallTrosk) $("pTrosk").value = pa.std;
  const c = $("pChips"); c.textContent = "";
  // 5/12 (Jakob): i Favoriter syns knapparna bara i värdeläget (MBR0) - som isolinjeval
  { const f = $("pChipsFalt"); if (f) f.classList.toggle("favIso", fav && vardelage); const et = $("pChipsEtikett"); if (et) et.textContent = vardelage ? "Isolinjer" : "Snabbval"; }
  c.title = vardelage ? "Isolinjer: tänd eller släck varje värde (alla, ingen, en eller några)" : "Välj tröskel";
  const val = isoValen(v);
  for (const x of pa.snabb) { const b = document.createElement("button"); b.textContent = x.toLocaleString("sv-SE");
    b.setAttribute("aria-pressed", String(vardelage ? val.includes(x) : +$("pTrosk").value === x));
    b.addEventListener("click", () => {
      if (vardelage) {
        const nu = isoValen(v), i = nu.indexOf(x); if (i >= 0) nu.splice(i, 1); else nu.push(x); lagra("mt:isoVal:" + v, JSON.stringify(nu));
        if (nu.length && !visaIso) { visaIso = true; lagra("mt:visaIso", "ja"); $("visaIso").setAttribute("aria-pressed", "true"); }
      } else { $("pTrosk").value = x; lagra("mt:pTrosk:" + v, String(x)); }
      sattParam(true); probVisa(); });
    c.append(b); }
}
function probOmradeAndrat() { P.fragar = false; ritaOmrade(); probVisa().then(() => { if (!P.varden && !P.upptagen) status("Tryck Hämta fält för att hämta området.", ""); }); }
// NYTT 20/11 kvall: FAVORITER. Samma karta och data som sannolikhetsvyn (lage "p"), men last till den forhamtade
// Sverigerutan (5 km, GitHub-korningen) med fardiga knappar. Inget hamtas fran met.no i den har fliken.
// Sannolikhetsvyns egna val sparas nar man gar in och aterstalls nar man gar ut.
const FAV_KNAPPAR = { by: [27, 32, 40, 45], sikt: [5000, 3000, 2000, 1000], bas: [1200, 1000, 500, 400, 300, 200, 100], nb: [0.5, 1, 2, 5] };   // 1/12: +40 kt, +1000/100 ft   // 25/11: nederbord (summa i perioden)
let fav = false, favSpar = null;
// 5/12 kväll (Jakob): varje rad visar bara [MBR0] [Ensemble]. Ensemble ritar direkt sannolikheten för senast valda
// tröskel (annars FAV_STD) och fäller ut tröskelrutan + små förvalsknappar. Bara den valda parameterns rad är utfälld.
const FAV_STD = { by: 32, sikt: 3000, bas: 500, nb: 1 };
const favEnsTrosk = v => { const x = parseFloat(lasa("mt:favEns:" + v)); return isFinite(x) ? x : FAV_STD[v]; };
const FAV_FALT = ["pKorningVal", "pParam", "pVisa", "pTrosk", "pStorlek", "pUppl", "pDt", "pFran", "pTill", "pSteg", "pKombo", "pKomboA", "pKomboB"];
// 21/11: vintergruppen - kombinerad sannolikhet, hamtas fran met.no nar man trycker (inte forhamtat)
const FAV_VINTER = [["snofok", "Snödrev"], ["ishalka", "Ishalka"], ["rimfrost", "Rimfrost/frost"]];
function favVinter(k, B) {   // 11/12: B = vald nivå/klass (SMHI, nedisning) - förut nollställdes den till standard
  if (typeof favOvrAv === "function") favOvrAv();
  // 22/11: Favoriter galler hela Sverige - kombinationerna hamtas fran met.no (3 falt x 30 medlemmar), sa i 10 km
  // (5 km for hela Sverige blir for stort, ca 400 MB for en halv dag). Perioden = den valda i tidslinjen.
  // 10/12: SMHI-varningar ur förhämtade fält behåller upplösningen (grövsta förhämtade delen räcker), annars 10 km
  { const delar = KOMBO[k] ? KOMBO[k].delar : [], allt = KOMBO[k] && KOMBO[k].smhi && SVIDX && delar.every(p => (SVIDX.v || []).includes(p));
    const min = allt ? Math.max(2, ...delar.map(p => (SVIDX.vs && SVIDX.vs[p]) || 2)) : 4;
    if (!P.detalj && +$("pUppl").value < min) { $("pUppl").value = String(min); $("pUppl").dispatchEvent(new Event("change")); } }
  if (P.detalj) favDetaljAv();   // 25/11: ny favorit avslutar detaljlaget
  komboVal(k, undefined, B); favMarkera();   // 11/12 (Jakob felrapport 5): utan B blev alla klasser "måttlig"
  // 23/11: i Favoriter galler samma grans som ovriga favoriter (forhamtat till +36) - langre fram: fliken Ensemble
  { const mx = SVIDX && SVIDX.tider ? Math.max(...SVIDX.tider) : 36; let a = +$("pFran").value, b = +$("pTill").value; if (b < a) [a, b] = [b, a];
    if (b > mx) { status((KOMBO[k] ? KOMBO[k].namn : k) + ": Favoriter går till +" + mx + " h – välj en tidigare period (längre fram: fliken Ensemble).", "fel"); P.fragar = true; return; } }
  // 23/11: vinterfalten forhamtas 15/10-31/3 - utanfor sasongen hamtas de fran met.no (och det sags)
  if (!P.detalj && SVIDX && SVIDX.dtg && KOMBO[k] && !KOMBO[k].delar.every(p => (SVIDX.v || []).includes(p)))
    $("favDetaljInfo").textContent = k === "nedis" ? "Havsytans temperatur förhämtas inte – den hämtas från met.no (en timme, ligger fast hela prognosen)." : "Vinterfälten förhämtas bara 15 okt–31 mars – nu hämtas de från met.no (tar en stund).";
  // 22/11: P.komboTom i stallet for !P.varden, och vanta tills en pagaende hamtning (bytet till 10 km startar en) ar klar
  // - annars gjorde forsta trycket ingenting.
  // 23/11: tydlig status under vantan, och sager till om vantan tar slut (forut stod "behover ... hamtas ..." kvar)
  ritaOmrade(); P.komboTom = true; P.komboVantar = true; const namn = KOMBO[k] ? KOMBO[k].namn : k;
  status(namn + " – förbereder …");
  probVisa().then(async () => { let i = 0;
    for (; i < 240 && P.upptagen; i++) { if (i % 2 === 0) status(namn + " – väntar på pågående hämtning (" + Math.round(i / 2) + " s) …"); await new Promise(r => setTimeout(r, 500)); }
    if ($("pKombo").value !== k) { P.komboVantar = false; return; }
    if (P.upptagen) { P.komboVantar = false; status(namn + " hämtades inte – en annan hämtning pågår fortfarande efter 2 min. Tryck " + namn + " igen när den är klar (eller Stopp).", "fel"); P.fragar = true; return; }
    if (P.detalj) { P.komboVantar = false; await favDetaljHamta(); return; }   // 23/11: detaljlaget hamtar alltid for detaljrutan
    await probVisa(); P.komboVantar = false; if (P.komboTom) komboHamta(false); else status("Klart: " + namn + " – allt fanns redan sparat."); });
}
function favKnappar() {
  const vb_ = $("favVinter"); vb_.textContent = "";
  for (const [k, n] of FAV_VINTER) { const b = document.createElement("button"); b.className = "sek liten"; b.dataset.k = k; b.textContent = n;
    setTimeout(() => { if (typeof KOMBO !== "undefined" && KOMBO[k]) b.title = KOMBO[k].text(KOMBO[k].A ? KOMBO[k].A.std : 0, KOMBO[k].B.std) + " – förhämtat 15 okt–31 mars (10 km), annars från met.no när du trycker"; }, 0); b.addEventListener("click", () => favVinter(k)); vb_.appendChild(b); }
  // 2/12: nederbördstyp - fyra knappar (sannolikhet för typen någon gång i perioden) + MEPS-typkartan i MBR0
  // 8/12 (Jakob): typraden borta - "Typkarta" ligger på nederbördsraden (knapparna per typ behövs inte)
  { const pt = $("favPtyp"); if (pt && pt.parentNode) pt.parentNode.hidden = true; }
  const pt = null; if (pt) { pt.textContent = "";
    for (const [v, t] of [["ptRegn", "Regn"], ["ptBland", "Snöblandat"], ["ptSno", "Snö"], ["ptUnder", "Underkylt"]]) {
      // 3/12: nederbördstypen finns bara för medlem 0 (det-körningen) -> knapparna visar MBR0, ingen sannolikhet
      const b = document.createElement("button"); b.className = "sek liten"; b.dataset.m0 = v; b.textContent = t + " MBR0";
      b.title = "Medlem 0 (MBR0): var det blir " + PPARAM[v].namn.split(": ")[1] + " någon gång i perioden. MEPS nederbördstyp finns bara i det-körningen, inte för ensemblens övriga medlemmar – därför ingen sannolikhet."; b.addEventListener("click", () => favM0(v)); pt.appendChild(b); }
    const k = document.createElement("button"); k.className = "sek liten"; k.dataset.m0 = "ptKod"; k.textContent = "Typkarta MBR0"; k.title = "Medlem 0:s nederbördstyp här i kartan (regn, snöblandat, snö, underkylt …). Över flera timmar visas den allvarligaste typen (underkylt före snö före regn).";
    k.addEventListener("click", () => favM0("ptKod"));
    pt.appendChild(k); }
  favSmhiKnappar(); favNedisKnappar();
  for (const [v, id] of [["by", "favBy"], ["sikt", "favSikt"], ["bas", "favBas"], ["nb", "favNb"]]) {
    const box = $(id); if (!box) continue; box.textContent = "";
    // 25/11 (Jakob): MBR0 forst - medlem 000:s varden som farg (forhamtat, laddas direkt)
    const m = document.createElement("button"); m.className = "sek liten"; m.dataset.m0 = v; m.textContent = "MBR0";
    m.title = "Medlem 000 (det-körningen): " + PPARAM[v].namn.split(",")[0].toLowerCase() + " som färg" + (PPARAM[v].agg === "summa" ? ", summa över perioden" : "");
    if (v === "nb") box.appendChild(favNbValLista());   // 10/12 kväll: Total / Regn / Snö / Snö + snöblandat
    m.addEventListener("click", () => favM0(favNbP(v, "m0"))); box.appendChild(m);
    if (v === "nb") { const tf = document.createElement("button"); tf.className = "sek liten favTyp"; tf.id = "favNbTyp"; tf.title = "Färga MBR0-nederbörden efter typ (regn, snö, snöblandat, underkylt) – samma mm-gränser";
      const satt = () => { tf.textContent = "Typfärg: " + (favNbTypPa() ? "på" : "av"); tf.setAttribute("aria-pressed", String(favNbTypPa())); }; satt();
      tf.addEventListener("click", () => { lagra("mt:favNbTyp", favNbTypPa() ? "av" : "pa"); satt(); probVisa(); }); box.appendChild(tf);
      const tk = document.createElement("button"); tk.className = "sek liten"; tk.dataset.m0 = "ptKod"; tk.textContent = "Typkarta";
      tk.title = "Medlem 0:s nederbördstyp i kartan (regn, snöblandat, snö, underkylt …). Över flera timmar visas den allvarligaste typen (underkylt före snö före regn). MEPS typ finns bara för medlem 0.";
      tk.addEventListener("click", () => favM0("ptKod")); box.appendChild(tk); }
    const en_ = document.createElement("button"); en_.className = "sek liten"; en_.dataset.ens = v; en_.textContent = "Ensemble";
    en_.title = "Ensemblens sannolikhet för " + PPARAM[v].namn.split(",")[0].toLowerCase() + " – visar senast valda tröskel och fäller ut fler trösklar";
    en_.addEventListener("click", () => favVal(favNbP(v, "ens"), favEnsTrosk(v))); box.appendChild(en_);
    const ut = document.createElement("span"); ut.className = "favEns"; ut.dataset.ensut = v; ut.hidden = true;
    const eg = document.createElement("input"); eg.className = "koord favEgen"; eg.dataset.egen = v; eg.inputMode = "decimal";
    eg.style.width = "4.5em"; eg.title = "Tröskel för " + PPARAM[v].namn.split(",")[0].toLowerCase() + " (" + PPARAM[v].enhet + ") – skriv ett värde och tryck Enter";
    const gor = () => { const g = parseFloat(eg.value.replace(",", ".")); if (isFinite(g) && !(PPARAM[v].villkor === "<" && g <= 0) && g !== parseFloat($("pTrosk").value.replace(",", "."))) favVal(favNbP(v, "ens"), g); };
    eg.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); gor(); eg.blur(); } });
    eg.addEventListener("change", gor);
    const enh = document.createElement("span"); enh.className = "enhet"; enh.textContent = PPARAM[v].enhet; ut.append(eg, enh);
    for (const g of FAV_KNAPPAR[v]) { const b = document.createElement("button"); b.className = "sek liten favChip"; b.dataset.v = v; b.dataset.g = g;
      b.textContent = g.toLocaleString("sv-SE"); b.title = g.toLocaleString("sv-SE") + " " + PPARAM[v].enhet; b.addEventListener("click", () => favVal(favNbP(v, "ens"), g)); ut.appendChild(b); }
    box.appendChild(ut);
  }
}
// 10/12 (Jakob "Kör"): SMHI-varning i Favoriter - typ, [MBR0] [Ensemble] och nivå (gul/orange/röd)
const FAV_SMHI = [["by", "smhiBy", "Byvind"], ["sno", "smhiSno", "Snöfall"], ["snv", "smhiSnv", "Snöfall + vind"], ["regn", "smhiRegn", "Regn"], ["skyf", "smhiSkyf", "Skyfall"]];
const favSmhiTyp = () => { const t = lasa("mt:favSmhiTyp"); return FAV_SMHI.some(x => x[0] === t) ? t : "sno"; };
const favSmhiNiva = () => Math.min(3, Math.max(1, +(lasa("mt:favSmhiNiva") || 1) || 1));
function favSmhiKnappar() {
  const box = $("favSmhi"); if (!box) return;
  if (typeof VT_NIVA === "undefined") { setTimeout(favSmhiKnappar, 150); return; }   // smhitrosk.js laddas efter denna fil
  box.textContent = "";
  const sel = document.createElement("select"); sel.id = "favSmhiTyp"; sel.title = "Vilken av SMHI:s varningstyper";
  for (const [t, , n] of FAV_SMHI) sel.add(new Option(n, t)); sel.value = favSmhiTyp();
  sel.addEventListener("change", () => { lagra("mt:favSmhiTyp", sel.value); const k = $("pKombo").value; if (k && KOMBO[k] && KOMBO[k].smhi) favSmhi(P.smhiM0 ? "m0" : "ens"); else favMarkera(); });
  const m = document.createElement("button"); m.className = "sek liten"; m.dataset.smhi = "m0"; m.textContent = "MBR0";
  m.title = "Medlem 0 (det-körningen): högsta SMHI-nivå (gul, orange, röd) någon gång i perioden, tröskel efter rutans län";
  m.addEventListener("click", () => favSmhi("m0"));
  const e = document.createElement("button"); e.className = "sek liten"; e.dataset.smhi = "ens"; e.textContent = "Ensemble";
  e.title = "Ensemblens sannolikhet att vald SMHI-nivå nås någon gång i perioden";
  e.addEventListener("click", () => favSmhi("ens"));
  const niv = document.createElement("span"); niv.className = "favSmhiNiv favEns"; niv.hidden = true;
  VT_NIVA.forEach((n, i) => { const b = document.createElement("button"); b.className = "sek liten favChip"; b.dataset.smhiniva = String(i + 1);
    b.textContent = n[0].toUpperCase() + n.slice(1); b.style.borderLeft = "4px solid " + VT_NIVAFARG[i];
    b.addEventListener("click", () => { lagra("mt:favSmhiNiva", String(i + 1)); favSmhi("ens"); }); niv.appendChild(b); });
  box.append(sel, m, e, niv);
}
function favSmhi(lage) {
  const t = favSmhiTyp(), k = FAV_SMHI.find(x => x[0] === t)[1];
  P.smhiM0 = lage === "m0";
  if (typeof komboVal === "function") komboVal(k, undefined, P.smhiM0 ? 1 : favSmhiNiva());
  P.smhiM0 = lage === "m0";   // komboVal nollställer inte, men sätt igen för säkerhets skull
  favVinter(k, P.smhiM0 ? 1 : favSmhiNiva());
}
// 10/12 (Jakob "Kör"): Fartygsnedisning (Overland) i Favoriter - [MBR0] [Ensemble], klass och ⓘ
const favNedisKlass = () => Math.min(5, Math.max(1, +(lasa("mt:favNedisKl5") || 3) || 3));   // 10/12: 5 klasser (mycket lätt ny), nytt namn så gamla val inte pekar fel
function favNedisKnappar() {
  const box = $("favNedis"); if (!box) return;
  if (typeof KOMBO === "undefined" || !KOMBO.nedis) { setTimeout(favNedisKnappar, 150); return; }   // kombo.js laddas efter denna fil
  box.textContent = "";
  const m = document.createElement("button"); m.className = "sek liten"; m.dataset.nedis = "m0"; m.textContent = "MBR0";
  m.title = "Medlem 0 (det-körningen): värsta nedisningsklass någon gång i perioden (lätt, måttlig, kraftig, extrem)"; m.addEventListener("click", () => favNedis("m0"));
  const e = document.createElement("button"); e.className = "sek liten"; e.dataset.nedis = "ens"; e.textContent = "Ensemble";
  e.title = "Ensemblens sannolikhet att vald klass (eller värre) nås någon gång i perioden"; e.addEventListener("click", () => favNedis("ens"));
  const kl = document.createElement("span"); kl.className = "favNedisKl"; kl.hidden = true;
  KOMBO.nedis.klasser.forEach((k, i) => { const b = document.createElement("button"); b.className = "sek liten favChip"; b.dataset.nedisklass = String(i + 1);
    b.textContent = k.namn[0].toUpperCase() + k.namn.slice(1); b.title = k.namn + " eller värre (PPR > " + String(k.ppr).replace(".", ",") + ", " + k.cm + " cm/h)"; b.style.borderLeft = "4px solid " + k.farg;
    b.addEventListener("click", () => { lagra("mt:favNedisKl5", String(i + 1)); favNedis("ens"); }); kl.appendChild(b); });
  const inf = document.createElement("button"); inf.className = "sek liten"; inf.textContent = "ⓘ"; inf.title = "Formeln och antagandena";
  // 14/12 (felrapport 10, Jakob "Kör"): ⓘ tänder/släcker förklaringen (förut bara "öppna och rulla dit"). Knappen visar läget.
  inf.setAttribute("aria-pressed", "false");
  inf.addEventListener("click", () => { const d = $("pKomboInfo"); if (!d) return;
    if ($("pKombo").value !== "nedis") { favNedis("m0"); d.open = true; } else d.open = !d.open;
    if (d.open) setTimeout(() => d.scrollIntoView({ block: "nearest", behavior: "smooth" }), 50); });
  { const d = $("pKomboInfo"), syn = () => inf.setAttribute("aria-pressed", String(!!(d && d.open && !d.hidden)));
    if (d) { d.addEventListener("toggle", syn); new MutationObserver(syn).observe(d, { attributes: true, attributeFilter: ["hidden", "open"] }); syn(); } }
  box.append(m, e, kl, inf);
}
function favNedis(lage) {
  P.smhiM0 = lage === "m0";
  komboVal("nedis", undefined, P.smhiM0 ? 1 : favNedisKlass());
  P.smhiM0 = lage === "m0";
  favVinter("nedis", P.smhiM0 ? 1 : favNedisKlass());
}
// 10/12 kväll (Jakob "Kör"): nederbördsraden får typval. Ensemble: total = nb, regn = nb − sno (härledd), snö = sno,
// snö + snöblandat = sno (snöblandat går inte att skilja ut i ensemblen). MBR0: samma, men snö + snöblandat = total
// nederbörd där medlem 0:s typ (mest av mängden i perioden) är snö eller snöblandat.
const FAV_NBVAL = [["tot", "Total"], ["regn", "Regn"], ["sno", "Snö"], ["snobl", "Snö + snöblandat"]];
const favNbVal = () => { const x = lasa("mt:favNbVal"); return FAV_NBVAL.some(f => f[0] === x) ? x : "tot"; };
function favNbP(v, lage) {   // vilken parameter radens knappar väljer
  if (v !== "nb") return v;
  const x = favNbVal(); return x === "regn" ? "regn" : x === "sno" ? "sno" : x === "snobl" ? (lage === "m0" ? "nb" : "sno") : "nb";
}
const favRadV = pv => pv === "regn" || pv === "sno" ? "nb" : pv;   // regn/snö hör till nederbördsraden
const favNbFilter = () => fav && favNbVal() === "snobl" && $("pParam").value === "nb" && /^m\d+$/.test(visaLage());
function favNbValLista() {
  const s = document.createElement("select"); s.id = "favNbVal";
  s.title = "Typ av nederbörd. Ensemble: regn = nederbörd − snöfall, snö = snöfall (fast nederbörd). Snöblandat kan inte skiljas ut i ensemblen – där är Snö + snöblandat = snöfallet. MBR0 Snö + snöblandat = all nederbörd där medlem 0:s typ är snö eller snöblandat.";
  for (const [k, n] of FAV_NBVAL) s.add(new Option(n, k)); s.value = favNbVal();
  s.addEventListener("change", () => { lagra("mt:favNbVal", s.value);
    const pv = $("pParam").value, kb = $("pKombo") && $("pKombo").value;
    if (!kb && favRadV(pv) === "nb") { if (visaLage() === "m0") favM0(favNbP("nb", "m0")); else if (visaLage() === "sannolikhet") favVal(favNbP("nb", "ens"), parseFloat($("pTrosk").value.replace(",", ".")) || favEnsTrosk("nb")); else probVisa(); } });
  return s;
}
function favMarkera() {   // 22/11: bara EN knapp blå - vinterknappen när en kombination är vald, annars tröskelknappen
  const ovs = typeof favOvsPa === "function" && favOvsPa();   // 31/12 (Jakob): Översikt - inga andra rader markerade
  const ovr = (typeof favOvrPa === "function" && favOvrPa()) || ovs;   // 10/12 kväll: Övriga fält - inga andra rader valda
  const kb = $("pKombo") ? $("pKombo").value : "";
  // 10/12 kväll (Jakob): MBR0 vald - raden Medlemmar/Visa behövs inte (döljs med CSS body.favM0)
  document.body.classList.toggle("favM0", !!fav && !ovr && ((!kb && /^m\d+$/.test(visaLage())) || (!!kb && !!P.smhiM0)));
  const sann = $("pVisa").value === "sannolikhet" && !ovr;
  const fv = favRadV($("pParam").value);   // 10/12 kväll: regn/snö = nederbördsraden
  document.querySelectorAll("#favPanel button[data-v]").forEach(b => b.setAttribute("aria-pressed", String(!kb && sann && b.dataset.v === fv && +b.dataset.g === parseFloat($("pTrosk").value.replace(",", ".")))));
  { const tr = parseFloat($("pTrosk").value.replace(",", ".")), oppen = !kb && sann ? fv : "";   // 5/12: bara vald parameters rad utfälld
    document.querySelectorAll("#favPanel [data-ensut]").forEach(u => { u.hidden = u.dataset.ensut !== oppen; });
    document.querySelectorAll("#favPanel button[data-ens]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.ens === oppen)));
    document.querySelectorAll("#favPanel input[data-egen]").forEach(i => { const v = i.dataset.egen, vald = v === oppen && isFinite(tr);
      if (document.activeElement !== i) i.value = vald ? tr.toLocaleString("sv-SE") : ""; i.classList.toggle("favEgenVald", vald && !FAV_KNAPPAR[v].includes(tr)); }); }
  document.querySelectorAll("#favPanel button[data-m0]").forEach(b => b.setAttribute("aria-pressed", String(!kb && !ovr && $("pVisa").value === "m0" && (b.dataset.m0 === "nb" ? fv === "nb" : b.dataset.m0 === $("pParam").value))));
  { const nv = $("favNbVal"); if (nv && document.activeElement !== nv) nv.value = favNbVal(); }
  favLinjeRad();
  // 5/12 kväll (Jakob): MBR0-linjen som egen rad under trösklarna i den utfällda ensemble-raden, och vald parameters rad
  // markerad (ljus bakgrund) medan övriga rader tonas ner
  { const lr = $("favLinjeRad"), oppen = !kb && sann ? fv : "", ut = oppen && document.querySelector('#favPanel [data-ensut="' + oppen + '"]');
    if (lr) { if (ut) { if (lr.parentNode !== ut.parentNode.parentNode || lr.previousElementSibling !== ut.parentNode) ut.parentNode.after(lr); lr.classList.add("favLinjeUnder"); }
      else lr.classList.remove("favLinjeUnder"); }
    { const tf = $("favNbTyp"); if (tf) tf.hidden = !(!kb && $("pParam").value === "nb" && visaLage() === "m0"); }   // 7/12
    const pv = fv, radId = ovs ? "favOvs" : typeof favOvrPa === "function" && favOvrPa() ? "favOvr" : kb ? (/^smhi/.test(kb) ? "favSmhi" : kb === "nedis" ? "favNedis" : "favVinter") : { by: "favBy", sikt: "favSikt", bas: "favBas", nb: "favNb" }[pv] || (/^pt/.test(pv) ? "favNb" : "");
    document.querySelectorAll("#favPanel .favrad").forEach(r => { const akt = !!radId && !!r.querySelector("#" + radId); r.classList.toggle("favAktiv", akt); r.classList.toggle("favTona", !!radId && !akt && r.id !== "favLinjeRad" && !r.querySelector("#favDetalj")); }); }
  document.querySelectorAll("#favVinter button").forEach(b => b.setAttribute("aria-pressed", String(!!kb && b.dataset.k === kb)));
  if (typeof VT_TYP !== "undefined") { const sm = /^smhi/.test(kb || ""), m0 = sm && !!P.smhiM0;   // 10/12: SMHI-raden
    document.querySelectorAll("#favSmhi button[data-smhi]").forEach(b => b.setAttribute("aria-pressed", String(sm && (b.dataset.smhi === "m0") === m0)));
    const ut = document.querySelector("#favSmhi .favSmhiNiv"); if (ut) ut.hidden = !(sm && !m0);
    const T = VT_TYP[favSmhiTyp()], nv = favSmhiNiva();
    document.querySelectorAll("#favSmhi button[data-smhiniva]").forEach(b => { const l = +b.dataset.smhiniva; b.hidden = !T.niv[1][l - 1]; b.setAttribute("aria-pressed", String(sm && !m0 && l === nv)); });
    const s = $("favSmhiTyp"); if (s && document.activeElement !== s) s.value = favSmhiTyp(); }
  { const ne = kb === "nedis", m0 = ne && !!P.smhiM0, nk = favNedisKlass();   // 10/12: nedisningsraden
    document.querySelectorAll("#favNedis button[data-nedis]").forEach(b => b.setAttribute("aria-pressed", String(ne && (b.dataset.nedis === "m0") === m0)));
    const ut = document.querySelector("#favNedis .favNedisKl"); if (ut) ut.hidden = !(ne && !m0);
    document.querySelectorAll("#favNedis button[data-nedisklass]").forEach(b => b.setAttribute("aria-pressed", String(ne && !m0 && +b.dataset.nedisklass === nk))); }
}
function favVal(v, g) {
  if (typeof favOvrAv === "function") favOvrAv();   // 10/12 kväll: vanlig favorit avslutar Övriga fält
  if (typeof komboVal === "function" && $("pKombo").value) komboVal("");   // 21/11: vanlig favorit = ingen kombination
  const sel = $("pParam"); if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event("change")); }
  // 25/11 (Jakob): nytt falt avslutar detaljlaget - vill man ha detalj for det nya faltet trycker man Detalj igen
  // (forut hamtades det nya faltet automatiskt for samma detaljruta, vilket tog tid och var ovantat)
  const varDetalj = !!P.detalj; if (varDetalj) favDetaljAv();
  $("pVisa").value = "sannolikhet"; P.linjeTrosk = g;   // 25/11: MBR0-linjen foljer den valda troskeln (kan andras i rutan Linje)
  $("pTrosk").value = g; lagra("mt:pTrosk:" + v, String(g)); lagra("mt:favEns:" + v, String(g)); lagra("mt:favVal", v + ":" + g); sattParam(true); favMarkera(); ritaOmrade(); probVisa();
  if (varDetalj) status("Detalj avslutad – tryck Detalj och klicka på kartan för detalj i 2,5 km för " + PPARAM[v].namn.split(",")[0].toLowerCase() + ".", "");
}
// 25/11 (Jakob): MBR0-knappen - medlem 000:s varden for faltet som farg
function favM0(v) {
  if (typeof favOvrAv === "function") favOvrAv();
  if (typeof komboVal === "function" && $("pKombo").value) komboVal("");
  const sel = $("pParam"); if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event("change")); }
  const varDetalj = !!P.detalj; if (varDetalj) favDetaljAv();
  $("pVisa").value = "m0"; lagra("mt:favVal", v + ":m0"); sattParam(true); favMarkera(); ritaOmrade(); probVisa();
  if (varDetalj) status("Detalj avslutad – tryck Detalj och klicka på kartan för detalj i 2,5 km.", "");
}
// MBR0-linjen i Favoriter: tand som standard, foljer vald troskel, egen troskel i rutan
let favLinjePa = lasa("mt:favLinje") !== "nej";
// 31/12 (rapport 51): i MBR0-läget (färgerna ÄR medlem 0) är m0-linjen överflödig - knappen göms och linjen ritas inte
const linjeAktiv = () => visaLage() === "m0" ? false : fav ? favLinjePa : visaM0Linje;
const m0LinjeKnapp = () => { const k = $("m0Linje"); if (k) { k.setAttribute("aria-pressed", String(linjeAktiv())); k.classList.toggle("m0Gomd", visaLage() === "m0"); } };
const linjeTrosk = trosk => fav && isFinite(P.linjeTrosk) ? P.linjeTrosk : trosk;
function favLinjeRad() {
  const b = $("favLinje"), i = $("favLinjeTr"), e = $("favLinjeEnh"); if (!b) return;
  const v = $("pParam").value, pa = PPARAM[v], sann = $("pVisa").value === "sannolikhet" && !($("pKombo") && $("pKombo").value) && !(typeof favOvrPa === "function" && favOvrPa());
  $("favLinjeRad").hidden = !sann;
  b.setAttribute("aria-pressed", String(favLinjePa)); m0LinjeKnapp();
  if (document.activeElement !== i) i.value = isFinite(P.linjeTrosk) ? String(P.linjeTrosk).replace(".", ",") : "";
  e.textContent = pa ? pa.enhet : "";
}
// 7/12 (Jakob "Kör"): Favoriter visar DIREKT senast visade körning ur webbläsarens lager (ingen väntan), hämtar sedan
// den senaste FÄRDIGA förhämtade körningen från servern i bakgrunden och byter in den (samma giltighetstid). Har met.no
// en ännu nyare körning som inte är förhämtad frågar en rad ovanför kartan om den ska hämtas direkt (segare).
const FAVNY = { laddar: null, direkt: null, kontroll: 0 };
function favSkyltText(idx) {
  const sk = $("favSkylt"), kl = idx.skapad ? new Date(idx.skapad) : null;
  sk.innerHTML = "<b>Förhämtat – laddas direkt, inget hämtas från met.no.</b> Byvind, sikt, molnbas" + ((idx.v || []).includes("nb") ? " och nederbörd" : "") + " ur MEPS-ensemblen (30 medlemmar), 5 km" + ((idx.v || []).includes("sno") ? ", vinterfälten (snöfall 5 km, yt-/2 m-temperatur och fukt 10 km)" : "") + ", +0 till +" + Math.max(...idx.tider) + (idx.lang ? " (efter +" + (Math.min(...idx.lang.tider) - 3) + " var 3:e timme i 10 km)" : "") +
    " h, för Sverige, Östersjön, Finland och Baltikum. Körning " + idx.dtg + (kl && !isNaN(kl) ? " (klar " + kl.getUTCHours().toString().padStart(2, "0") + ":" + kl.getUTCMinutes().toString().padStart(2, "0") + "Z)" : "") +
    ". MBR0 visar medlem 0:s värden, Ensemble sannolikheten – välj tröskel bland knapparna eller skriv en egen i rutan (Enter). Klicka på kartan för meteogram i en punkt.";
}
// ställ in Favoriter för en körning (idx kan saknas när det lokalt sparade visas före serverns index)
function favStall(dtg, idx) {
  const sparS = (lasa("mt:favS") || "").split("|"), s_ = idx ? idx.s : +sparS[0] || 2, maxT = idx ? Math.max(...idx.tider) : +sparS[1] || 60;
  $("pStorlek").value = "sv"; $("pUppl").value = String(s_); $("pVisa").value = "sannolikhet"; $("pDt").value = "1";
  if (![...$("pKorningVal").options].some(o => o.value === dtg)) $("pKorningVal").add(new Option(dtg + " (förhämtad)", dtg));   // 6/12: listan kan vara tom om thredds inte svarar
  $("pKorningVal").value = dtg;
  bytKorning(dtg);
  // 20/11 kvall: i Favoriter ar Fran = Till (en timme) varje gang man gar in - aktuell timme, steg 1 h
  const nu = Math.max(0, Math.min(maxT, Math.round((Date.now() - dtgDatum(dtg).getTime()) / 3600e3)));
  $("pFran").value = nu; $("pTill").value = nu; $("pSteg").value = "1";
  const [v, g] = (lasa("mt:favVal") || "by:27").split(":");
  if (!PPARAM[v] || (idx && !svHarV(idx, v))) favVal("by", 27); else if (g === "m0") favM0(v); else favVal(v, +g);
  if (idx) { lagra("mt:favDtg", dtg); lagra("mt:favS", idx.s + "|" + maxT); }
  ritaOmrade(); probVisa();
}
async function favIn() {
  favSpar = {}; for (const id of FAV_FALT) favSpar[id] = $(id).value;
  const sist = lasa("mt:favDtg"), harSist = sist && Date.now() - dtgDatum(sist).getTime() < 48 * 3600e3 && P.index.some(e => e.dtg === sist);
  if (harSist) favStall(sist, null);   // 1) det lokalt sparade direkt
  const idx = await svIndex();
  if (!idx || !idx.dtg) { if (!harSist) $("favSkylt").textContent = "Den förhämtade översikten finns inte just nu – använd fliken Ensemble."; return; }
  favSkyltText(idx);
  if (!harSist || !fav) favStall(idx.dtg, idx);
  else if (dtgDatum(idx.dtg) > dtgDatum(P.dtg)) favBytBakgrund(idx);   // 2) senaste förhämtade i bakgrunden
  else { lagra("mt:favS", idx.s + "|" + Math.max(...idx.tider)); }
  favKollaThredds();   // 3) nyare hos met.no?
}
// hämta den nya förhämtade körningen för det som visas, byt sedan in den (bytKorning behåller giltighetstiden)
async function favBytBakgrund(idx) {
  if (FAVNY.laddar === idx.dtg) return; FAVNY.laddar = idx.dtg; ritaKartTid();
  try {
    const flytt = (dtgDatum(P.dtg) - dtgDatum(idx.dtg)) / 3600e3, o = { ...berakna(), dtg: idx.dtg };
    const lista = periodTimmar().lista.map(t => t + flytt).filter(t => t >= 0), sakn = saknadeTimmar(o, lista);
    if (sakn.length && svHarV(idx, o.v)) await svFas(o, sakn);
  } catch (e) {}
  if (!fav) { FAVNY.laddar = null; return; }
  FAVNY.laddar = null; favStall2(idx);
}
function favStall2(idx) {
  if (![...$("pKorningVal").options].some(o => o.value === idx.dtg)) $("pKorningVal").add(new Option(idx.dtg + " (förhämtad)", idx.dtg));
  $("pKorningVal").value = idx.dtg; bytKorning(idx.dtg); lagra("mt:favDtg", idx.dtg); lagra("mt:favS", idx.s + "|" + Math.max(...idx.tider));
  favSkyltText(idx); probVisa(); const e = $("kartTid"); if (e) { e.classList.remove("favBlink"); void e.offsetWidth; e.classList.add("favBlink"); }
}
// finns en nyare körning hos met.no än den förhämtade? Fråga högst var 10:e minut, svar inom 12 s per körning.
async function favKollaThredds(tvinga) {
  if (!fav || !SVIDX || (!tvinga && Date.now() - FAVNY.kontroll < 600e3)) return; FAVNY.kontroll = Date.now();
  const bas = dtgDatum(SVIDX.dtg).getTime(), d = new Date(); d.setUTCMinutes(0, 0, 0);   // 9/12: timkörningar - kolla varje timme
  let ny = null; for (let t = d.getTime(); t > bas; t -= 3600e3) { const c = dtgText(new Date(t)); try { if (await ensFinns(c)) { ny = c; break; } } catch (e) {} }
  favNyRad(ny);
}
function favNyRad(ny) {
  const e = $("nyKorning"); if (!e || !fav) return;
  if (!ny || ny === P.dtg || ny === FAVNY.direkt || lasa("mt:favVanta") === ny || !SVIDX || dtgDatum(ny) <= dtgDatum(SVIDX.dtg)) { e.hidden = true; return; }
  const lag = SVIDX.skapad ? new Date(SVIDX.skapad).getTime() - dtgDatum(SVIDX.dtg).getTime() : 4 * 3600e3, kl = new Date(dtgDatum(ny).getTime() + Math.max(2 * 3600e3, Math.min(8 * 3600e3, lag)));
  e.hidden = false; e.textContent = "";
  const t = document.createElement("span"); t.innerHTML = "<b>Körning " + ny.slice(9, 12) + " finns hos met.no men är inte förhämtad än</b> (väntas klar ca " + String(kl.getUTCHours()).padStart(2, "0") + ":" + String(kl.getUTCMinutes()).padStart(2, "0") + "Z). Kartan visar " + P.dtg.slice(9, 12) + ". ";
  const ja = document.createElement("button"); ja.className = "sek liten"; ja.textContent = "Hämta direkt"; ja.title = "Hämtar nya körningen från met.no för det du tittar på – att bläddra i tiden kan gå segt tills timmarna är hämtade";
  const nej = document.createElement("button"); nej.className = "sek liten"; nej.textContent = "Nej, vänta"; nej.title = "Byter av sig själv när förhämtningen är klar";
  ja.addEventListener("click", () => { FAVNY.direkt = ny; e.textContent = "Hämtar körning " + ny.slice(9, 12) + " direkt från met.no – att bläddra i tiden kan gå segt tills timmarna är hämtade.";
    if (![...$("pKorningVal").options].some(o => o.value === ny)) $("pKorningVal").add(new Option(ny, ny)); $("pKorningVal").value = ny; bytKorning(ny); probHamta(true); });
  nej.addEventListener("click", () => { lagra("mt:favVanta", ny); e.hidden = true; });
  e.append(t, ja, " ", nej);
}
// var 10:e minut i Favoriter: ny förhämtad körning -> byt i bakgrunden; nyare hos met.no -> raden ovan
setInterval(async () => { if (!fav || document.hidden) return; SVT = 0; const idx = await svIndex(); if (!idx || !idx.dtg || !P.dtg) return;
  if (FAVNY.direkt && idx.dtg === FAVNY.direkt) FAVNY.direkt = null;   // den direkthämtade körningen är nu förhämtad
  if (dtgDatum(idx.dtg) > dtgDatum(P.dtg)) favBytBakgrund(idx); else favSkyltText(idx);
  favKollaThredds(); }, 600e3);
// ===================================================================
// 23/11: DETALJ HAR (Favoriter). Knappen -> nasta klick pa kartan valjer mitten. Valt falt (eller vald
// vinterkombination) hamtas fran met.no for 400 x 400 km i 2,5 km (161 x 161 rutor = ungefar lika mycket som
// hela Sverige i 10 km). Detaljrutan ritas ovanpa oversikten (finast overst). "Hela Sverige" = tillbaka till
// den forhamtade rutan, det hamtade ligger kvar. 25/11: byter man favorit avslutas detaljlaget (tryck Detalj igen).
// ===================================================================
const DETALJ_KM = 400, DETALJ_UPPL = "1";
let favDetaljVantar = false;
function favDetaljKnappar() {
  const b = $("favDetalj"); if (!b) return;   // 1/12: knappen Hela Sverige borttagen (Jakob)
  b.setAttribute("aria-pressed", String(favDetaljVantar));
  $("karta").classList.toggle("valjDetalj", favDetaljVantar);
  const st = $("favDetaljStang"); if (st) st.hidden = !(P.detalj || (typeof FOVR !== "undefined" && FOVR.detalj));   // 11/12 felrapport 3
  $("favDetaljInfo").textContent = favDetaljVantar ? "Klicka på kartan där du vill ha detalj …" :
    P.detalj ? "400 × 400 km i 2,5 km runt " + P.detalj.lat.toFixed(2) + "N " + P.detalj.lon.toFixed(2) + "E" : "";
}
function favDetaljKlick(e) {
  if (!fav || !favDetaljVantar) return false;
  const p = kartPunkt(e), ll = franRuta(p.x, KY - 1 - p.y);
  favDetaljVantar = false;
  if (typeof favOvrPa === "function" && favOvrPa()) { favDetaljKnappar(); return favOvrDetalj(ll.lat, ll.lon); }   // 10/12 kväll: Övriga fält
  if (!P.detalj) P.detaljSpar = { pStorlek: $("pStorlek").value, pUppl: $("pUppl").value };
  P.detalj = { lat: ll.lat, lon: ll.lon };
  $("lat").value = ll.lat.toFixed(4); $("lon").value = ll.lon.toFixed(4); $("punkt").value = "egen";
  $("pStorlek").value = String(DETALJ_KM); $("pUppl").value = DETALJ_UPPL;
  favDetaljKnappar(); ritaMarkorer(); ritaOmrade(); favDetaljHamta();
  return true;
}
async function favDetaljHamta() {
  if (!P.detalj) return;
  if (P.upptagen) { status("Detalj: en hämtning pågår – vänta tills den är klar och tryck igen.", "fel"); return; }
  P.fragar = false; ritaOmrade();
  if (typeof komboAktiv === "function" && komboAktiv()) { await komboHamta(false); return; }
  // vOverride = samma falt: da fragar cache-/oversiktsfaserna inte "Hamta resten" (knappen finns inte i Favoriter) utan hamtar vidare
  P.vOverride = $("pParam").value;
  try { await probHamta(false); } finally { P.vOverride = null; await probVisa(); }
}
function favDetaljAv() {
  favDetaljVantar = false;
  if (P.detalj && P.detaljSpar) { $("pStorlek").value = P.detaljSpar.pStorlek; $("pUppl").value = P.detaljSpar.pUppl; }
  P.detalj = null; P.detaljSpar = null; favDetaljKnappar();
}
// 10/12 kväll (Jakob): Stopp i Favoriter, vid Status - syns medan något hämtas/väntar. Avbryter pågående anrop,
// Övriga fält-hämtningen och kombinationernas väntan; ny favorit eller ny tid hämtar igen.
function favStoppa() {
  stoppad = true; if (avbryt) avbryt.abort();
  P.komboVantar = false; P.autoVantar = false; svAutoPagar = false; svAutoSenast = "";
  if (typeof M0F !== "undefined") { M0F.hamtar++; M0F.laddar = ""; if (typeof m0KartTid === "function") m0KartTid(); }
  setTimeout(() => { status("Stoppat – välj en favorit eller tid igen för att hämta.", ""); P.fragar = true; }, 300);
}
(function favStoppInit() {
  const b = $("favStopp"); if (!b) return; b.addEventListener("click", favStoppa);
  setInterval(() => { const st = $("pStatus"), pa = typeof fav !== "undefined" && fav && lage === "p" &&
      (P.upptagen || P.komboVantar || (st && /stVant/.test(st.className)) || (typeof favOvrPa === "function" && favOvrPa() && M0F.laddar));
    if (b.hidden === !!pa) b.hidden = !pa; }, 400);
})();
(function favLinjeInit() {
  const b = $("favLinje"), i = $("favLinjeTr"); if (!b) return;
  b.addEventListener("click", () => { favLinjePa = !favLinjePa; lagra("mt:favLinje", favLinjePa ? "ja" : "nej"); favLinjeRad(); probVisa(); });
  i.addEventListener("change", () => { const x = parseFloat(i.value.replace(",", ".")); P.linjeTrosk = isFinite(x) ? x : parseFloat($("pTrosk").value.replace(",", "."));
    if (!favLinjePa) { favLinjePa = true; lagra("mt:favLinje", "ja"); } favLinjeRad(); probVisa(); });
})();
(function favDetaljInit() {
  const b = $("favDetalj"); if (!b) return;
  b.addEventListener("click", () => { favDetaljVantar = !favDetaljVantar; favDetaljKnappar();
    if (favDetaljVantar) status("Klicka på kartan där du vill ha detalj (400 × 400 km i 2,5 km).", ""); });
  // 11/12 (felrapport 3): stäng detaljrutan och gå tillbaka till översikten
  const s = $("favDetaljStang"); if (s) s.addEventListener("click", () => {
    if (typeof FOVR !== "undefined" && FOVR.detalj) { FOVR.detalj = null; if (typeof M0F !== "undefined") M0F.det = null; favDetaljKnappar(); favOvrTid(true); status("Detalj avslutad.", ""); return; }
    if (!P.detalj) { favDetaljKnappar(); return; }
    favDetaljAv(); ritaMarkorer(); ritaOmrade(); probVisa(); status("Detalj avslutad – översikten visas.", ""); });
})();
function favUt() {
  if (!favSpar) return;
  try { favUtInre(); } catch (e) { favSpar = null; }
}
function favUtInre() {
  favDetaljAv(); FAVNY.laddar = null; { const e = $("nyKorning"); if (e) e.hidden = true; }   // 7/12
  $("pKorningVal").value = favSpar.pKorningVal; const kv = $("pKorningVal").value; bytKorning(kv === "senaste" ? P.senast : kv);
  for (const id of FAV_FALT) if (favSpar[id] !== undefined) $(id).value = favSpar[id];   // efter korningsbytet (som annars flyttar perioden)
  favSpar = null; sattParam(true); if (typeof komboSynka === "function") komboSynka();
  lagra("mt:pKombo", $("pKombo").value);   // 23/11: det som galler i Sannolikhet sparas (inte Favoriternas val)
}
// 11/12 kväll (Jakob "gör 1-7"): LATA MODULER - de här flikarnas skript (ca 390 kB av sidans 2 MB) laddas först när
// fliken öppnas. Flikknappens klick kopplas här (modulens egen koppling tar över när den är laddad). Efter laddningen
// anropas modulens ...Lage(nytt) som bytLage annars gör. Versionerna (?v=) byts HÄR, inte i index.html.
const LATA = {
  fjall: { knapp: "flikFjall", lage: "fjallLage", filer: ["fjallvind.js?v=20261217-0930"] },
  klim: { knapp: "flikKlim", lage: "klimLage", filer: ["klimat.js?v=20261216-2150"] },
  lyft: { knapp: "flikLyft", lage: "lyftLage", filer: ["lyft.js?v=20261213-2300"] },   // 13/12: storskaligt lyft (Konvektion)
  tsn: { knapp: "flikTS", lage: "tsLage", filer: ["tafsnitt.js?v=20261231-1120"] },
  ljus: { knapp: "flikLjus", lage: "ljusLage", filer: ["lib/astronomy.min.js?v=2.1.19", "ljus.js?v=20261203-1430"] },
  brand: { knapp: "flikBrand", lage: "brandLage", egenStart: true, filer: ["brand.js?v=20261124-1450"] },
  snitt: { knapp: "flikSnitt", lage: "snittLage", filer: ["snitt.js?v=20261219-1905"] }   // 19/12: Snitt (vertikalsnitt)
};
function lataLadda(l) {
  const L = LATA[l]; if (!L) return Promise.resolve(true);
  if (!L.lofte) L.lofte = (async () => {
    for (const f of L.filer) await new Promise((ok, fel) => { const s = document.createElement("script"); s.src = f; s.onload = ok; s.onerror = () => fel(new Error(f)); document.head.appendChild(s); });
    L.klar = true; return true;
  })().catch(e => { L.lofte = null; if (typeof status === "function") status("Kunde inte ladda flikens skript (" + e.message + ") – kontrollera nätet och försök igen.", "fel"); return false; });
  return L.lofte;
}
for (const [l, L] of Object.entries(LATA)) { const b = $(L.knapp); if (b) b.addEventListener("click", () => { if (!L.klar) bytLage(l); }); }
function bytLage(nytt) {
  if (LATA[nytt] && !LATA[nytt].klar) lataLadda(nytt).then(ok => { const L = LATA[nytt];   // fliken visas tom ett ögonblick tills skriptet kommit
    if (ok && lage === nytt && !fav) { if (!L.egenStart && typeof window[L.lage] === "function") window[L.lage](nytt); ritaMarkorer(); } });
  if (nytt !== (fav ? "f" : lage) && typeof visaTestskylt === "function") visaTestskylt();   // testskylt vid flikbyte (19/11 kvall)
  const varFav = fav; fav = nytt === "f"; if (fav) nytt = "p";
  if (varFav && !fav) { if (typeof favOvrAv === "function") favOvrAv(); favUt(); }   // 10/12 kväll: kontrollerna tillbaka till MBR0-fliken
  lage = nytt; document.body.classList.toggle("p", nytt === "p"); document.body.classList.toggle("fav", fav); document.body.classList.toggle("taf", nytt === "taf"); document.body.classList.toggle("m0", nytt === "m0"); document.body.classList.toggle("exp", nytt === "exp"); document.body.classList.toggle("sat", nytt === "sat"); document.body.classList.toggle("rad", nytt === "rad"); document.body.classList.toggle("obs", nytt === "sat" || nytt === "rad");
  $("flikTH").setAttribute("aria-selected", String(nytt === "th")); $("flikP").setAttribute("aria-selected", String(nytt === "p" && !fav)); $("flikF").setAttribute("aria-selected", String(fav));
  $("flikTAF").setAttribute("aria-selected", String(nytt === "taf")); $("flikSat").setAttribute("aria-selected", String(nytt === "sat")); $("flikRad").setAttribute("aria-selected", String(nytt === "rad")); $("vyObs").hidden = nytt !== "sat" && nytt !== "rad"; $("flikM0").setAttribute("aria-selected", String(nytt === "m0"));
  $("vyTH").hidden = nytt !== "th"; $("vyP").hidden = nytt !== "p"; $("vyTAF").hidden = nytt !== "taf"; $("vyM0").hidden = nytt !== "m0";
  $("underrubrik").textContent = nytt === "exp" ? (typeof KONV_PA !== "undefined" && KONV_PA ? "Konvektion · graupel i hela kolumnen (MEPS medlem 0, 2,5 km)" : "Experiment · TAF-förslag och lågväder") : nytt === "sat" ? "Satellit · MTG (EUMETSAT), var 10:e minut" : nytt === "rad" ? "Radar · SMHI eller met.no, var 5:e minut (met.no med prognos)" : nytt === "m0" ? "MBR0 · kartfält ur AROME 2,5 km (MEPS medlem 0 = SMHI:s MEPS MBR000), fält i färg + linjer" : nytt === "taf" ? "TAF-bevakning · grön/gul/röd per timme, METAR och larm" : fav ? "Favoriter · förhämtad ensemble, laddas direkt" : nytt === "p" ? "Ensemble · sannolikhet ur MEPS-ensemblen 2,5 km (30 medlemmar)" : "Profil · tid-höjd-snitt och skew-T, AROME 2,5 km (MEPS medlem 0)";
  if (nytt === "taf" && typeof tafIn === "function") setTimeout(tafIn, 0);
  if (typeof obsLage === "function") setTimeout(() => obsLage(nytt), 0);   // 21/11 kvall
  if (typeof expLage === "function") setTimeout(() => expLage(nytt), 0);   // 22/11: Experiment
  if (typeof lagLage === "function") setTimeout(lagLage, 0);   // 2/12: Experiment Lågväder
  if (typeof brandLage === "function") setTimeout(() => brandLage(nytt), 0);   // 24/11: Brandrisk
  if (typeof ledLage === "function") setTimeout(() => ledLage(nytt), 0);   // 24/11: Ledskikt
  if (typeof snittLage === "function") setTimeout(() => snittLage(nytt), 0);   // 19/12: Snitt
  if (typeof obvLage === "function") setTimeout(() => obvLage(nytt), 0);   // 30/11: Observationer
  if (typeof klimLage === "function") setTimeout(() => klimLage(nytt), 0);
  if (typeof lyftLage === "function") setTimeout(() => lyftLage(nytt), 0);   // 13/12: Lyft
  if (typeof fjallLage === "function") setTimeout(() => fjallLage(nytt), 0);   // 2/12: Fjällvind
  if (typeof rymdLage === "function") setTimeout(() => rymdLage(nytt), 0);   // 3/12: Rymdväder
  if (typeof ljusLage === "function") setTimeout(() => ljusLage(nytt), 0);   // 1/12: Ljus   // 30/11: Klimat
  if (typeof fallLage === "function") setTimeout(() => fallLage(nytt), 0);   // 24/11: Spara vaderfall
  if (typeof tsLage === "function") setTimeout(() => tsLage(nytt), 0);   // 5/12: TAF-snitt (Labb)
  if (typeof pfLage === "function") setTimeout(pfLage, 0);
  if ($("tafGrKarta")) { $("tafGrKarta").hidden = nytt !== "taf"; if (nytt === "taf" && typeof tafGrKarta === "function") setTimeout(tafGrKarta, 0); }   // 7/12   // 6/12: Profil - förhämtat MBR0-fält på kartan
  if (typeof m0Rita === "function") { if (nytt === "m0") setTimeout(m0In, 0); else $("kM0").textContent = ""; }
  if (typeof satVb === "function" && typeof vb !== "undefined" && vb) setTimeout(() => satVb(vb.x, vb.y, vb.w), 0);   // 21/11: kartans granser byts (Europa i TAF)
  lagra("mt:lageVy", fav ? "f" : nytt); $("kTips").hidden = true;
  if (fav && !varFav) favIn();
  setTimeout(ritaSiffror, 50);
  ritaMarkorer(); ritaOmrade(); probVisa();
  if (nytt === "p") { hamtaRegister().then(ritaOmrade); svIndex().then(() => { ritaOmrade(); probVisa(); }); }
}
(async function startaP() {
  const sel = $("pParam");
  // 9/12: fälten med grupp hamnar under egna rubriker (hämtas vid behov, inte förhämtade)
  const ogr = {};
  for (const k in PPARAM) if (!PPARAM[k].dold) { const o = new Option(PPARAM[k].namn, k); if (PPARAM[k].gomd) o.hidden = true;   // 3/12: gomd = finns men syns inte i listan (Favoriter använder den)
    const gr = PPARAM[k].grupp; if (!gr) { sel.add(o); continue; }
    if (!ogr[gr]) { ogr[gr] = document.createElement("optgroup"); ogr[gr].label = gr + " (hämtas vid behov)"; sel.appendChild(ogr[gr]); } ogr[gr].appendChild(o); }
  sel.value = lasa("mt:pParam") || "by"; if (!sel.value) sel.value = "by";
  // 9/12 (Jakob): de många fälten (strålning, CAPE, isbildning ...) finns bara för medlem 0 - en genväg till fliken MBR0
  { const og = document.createElement("optgroup"); og.label = "Fler fält"; og.appendChild(new Option("Fler fält (bara medlem 0: strålning, CAPE, isbildning …) → MBR0", "__mbr0")); sel.appendChild(og);
    let forra = sel.value; sel.addEventListener("focus", () => { forra = sel.value; });
    sel.addEventListener("change", e => { if (sel.value !== "__mbr0") { forra = sel.value; return; }
      e.stopImmediatePropagation(); sel.value = forra; const f = $("flikM0"); if (f) f.click(); }); }
  // Visa: sannolikhet / medel / hogsta / lagsta / enskild medlem
  const vs = $("pVisa");
  for (const k of ["sannolikhet", "medel", "max", "min", "m0rang"]) vs.add(new Option(VISA_NAMN[k], k));
  // NYTT 19/11 kvall: 0-14 ar nya i korningen, 15-29 ar samma som 0-14 i korningen 3 h tidigare
  const og = document.createElement("optgroup"); og.label = "Nya medlemmar (senaste 3 h)";
  for (let m = 0; m < ENS_NYA; m++) og.appendChild(new Option("Medlem " + m + (m === 0 ? " (kontroll)" : ""), "m" + m));
  const og2 = document.createElement("optgroup"); og2.label = "Från förra körningen (3 h äldre)";
  for (let m = ENS_NYA; m < ENS_MEDL; m++) og2.appendChild(new Option("Medlem " + m + " (= " + (m - ENS_NYA) + " i förra)", "m" + m));
  vs.append(og, og2);
  vs.value = lasa("mt:pVisa") || "sannolikhet"; if (!vs.value) vs.value = "sannolikhet";
  // 20/11 kvall: medlemsurval
  $("pMedl").value = lasa("mt:pMedl") || "alla"; if (!$("pMedl").value) $("pMedl").value = "alla";
  $("pMedl").addEventListener("change", () => { lagra("mt:pMedl", $("pMedl").value); probVisa(); if (P.meteo) ritaMeteogram(); if (typeof M !== "undefined" && M && M.stat && typeof rita === "function") rita(); });
  // 19/11 em: troskeln ar alltid installbar - i vardelaget styr den troskel-isolinjen (och meteogrammet)
  const troskAv = () => { $("pTrosk").disabled = false; };
  troskAv();
  vs.addEventListener("change", () => { lagra("mt:pVisa", vs.value); troskAv(); sattParam(true); ritaIsoProbKnappar(); probVisa(); if (P.meteo) ritaMeteogram(); });
  ritaIsoProbKnappar();
  $("pMeteo").addEventListener("click", () => { P.meteoV = null; visaMeteogram(); });
  // 13/12 (Jakob "Kör 1"): knappen Meteogram i Profil - till Ensemble med Profils punkt (Lat/Lon är gemensamma) och öppna meteogrammet
  if ($("thMeteo")) $("thMeteo").addEventListener("click", async () => {
    bytLage("p"); P.meteoV = null; const info = $("pMeteoInfo"); if (info) { info.textContent = "Väntar på ensemblens körning …"; info.className = "stVant"; }
    for (let i = 0; i < 80 && !P.dtg; i++) await new Promise(r => setTimeout(r, 250));
    if (lage === "p") visaMeteogram(); });
  // NYTT 19/11 em: nederbordslage i meteogrammet + dragbar startlinje
  const nbs = $("pMeteoNb");
  for (const k in NB_LAGE_NAMN) nbs.add(new Option(NB_LAGE_NAMN[k], k));
  nbs.value = nbLage;
  nbs.addEventListener("change", () => { nbLage = nbs.value; lagra("mt:meteoNb", nbLage); if (P.meteo) ritaMeteogram(); });
  meteoDragInit();
  document.querySelector(".meteoskroll").addEventListener("scroll", meteoAxelFlytta);
  $("pMeteoStor").addEventListener("click", meteoExpandera);
  if (lasa("mt:meteoStor") === "ja") setTimeout(meteoExpandera, 0);
  $("pMeteoStang").addEventListener("click", () => { P.meteo = null; $("pMeteoRuta").hidden = true; $("pMeteoInfo").textContent = ""; });
  sattParam(); const st = lasa("mt:pTrosk:" + sel.value); if (st) { $("pTrosk").value = st; sattParam(true); }
  $("pStorlek").value = lasa("mt:pStorlek") || "150"; $("pUppl").value = lasa("mt:pUppl") || "2";
  P.senast = lasa("mt:ensSenast"); if (P.senast && Date.now() - dtgDatum(P.senast).getTime() > 864e5) P.senast = null;
  korningsListaP();
  const kv = $("pKorningVal").value; P.dtg = kv === "senaste" ? P.senast : kv;
  $("pKorningVal").addEventListener("change", async () => {
    lagra("mt:pKorningVal", $("pKorningVal").value); P.fragar = false;
    const kv = $("pKorningVal").value;
    if (kv !== "senaste") bytKorning(kv);
    else if (P.senast) bytKorning(P.senast);
    else { P.dtg = null; fyllTider(); }   // ingen kand senaste korning an - visa inte en gammal vald
    ritaOmrade(); await probVisa();
    // 19/11 em: vald korning som inte ar hamtad -> hamtas direkt om automatisk hamtning ar pa
    if (!P.varden && !P.upptagen) { status("Körningen " + (P.dtg || kv) + " är inte hämtad här än – tryck Hämta fält.", ""); autoHamta(); }
  });
  fyllTider();
  sel.addEventListener("change", () => { P.fragar = false; P.meteoV = null; lagra("mt:pParam", sel.value); const st = lasa("mt:pTrosk:" + sel.value); $("pTrosk").value = st || PPARAM[sel.value].std; sattParam(true); ritaOmrade(); probVisa(); });
  $("pTrosk").addEventListener("input", () => { lagra("mt:pTrosk:" + sel.value, $("pTrosk").value); sattParam(true); probVisa(); });
  // Nar man ar klar (Enter eller lamnar rutan) andras troskeln till det varde den i praktiken blir.
  $("pTrosk").addEventListener("change", () => {
    const pa = PPARAM[sel.value], t = parseFloat($("pTrosk").value.replace(",", ".")); if (!isFinite(t)) return;
    const e = effektivTrosk(pa, t);
    if (Math.abs(e - t) > 1e-9) { $("pTrosk").value = e; lagra("mt:pTrosk:" + sel.value, String(e)); sattParam(true); probVisa();
      status("Tröskeln blev " + e.toLocaleString("sv-SE") + " " + pa.enhet + " – värdena sparas i steg om " + stegText(pa, e) + ", så " + t.toLocaleString("sv-SE") + " ger samma resultat som " + e.toLocaleString("sv-SE") + ".", ""); }
  });
  // Fran efter Till -> Till flyttas till samma timme. Till fore Fran -> Fran flyttas till samma timme.
  // 1/12: i Favoriter med Detalj hamtas aven de nya timmarna (oversikt + detaljruta), se favDetaljPeriod
  $("pFran").addEventListener("change", () => { if (+$("pFran").value > +$("pTill").value) $("pTill").value = $("pFran").value; probVisa(); if (fav && P.detalj) autoHamta(); });
  $("pTill").addEventListener("change", () => { if (+$("pTill").value < +$("pFran").value) $("pFran").value = $("pTill").value; probVisa(); if (fav && P.detalj) autoHamta(); });
  $("pEnTimme").addEventListener("click", () => { $("pTill").value = $("pFran").value; probVisa(); autoHamta(); });   // en enda timme
  // 19/11 em (Jakob): standard 1 h per steg - da hamtas bara den nya timmen. Ny nyckel sa att gamla "per" inte ligger kvar.
  $("pSteg").value = lasa("mt:pSteg2") || "1"; $("pDt").value = lasa("mt:pDt") || "1";
  $("pSteg").addEventListener("change", () => lagra("mt:pSteg2", $("pSteg").value));
  $("pDt").addEventListener("change", () => { lagra("mt:pDt", $("pDt").value); probVisa(); });
  // Perioden flyttas med sin langd: +0 till +12 -> +12 till +24 (slutet blir nasta start).
  // En enda timme (Fran = Till) flyttas en timme i taget och forblir en enda timme.
  // Steg: "per" = periodens langd, annars valt antal timmar.
  const flytta = r => { const a = Math.min(+$("pFran").value, +$("pTill").value), L = Math.abs(+$("pTill").value - +$("pFran").value),
    sv = $("pSteg").value, steg = sv === "per" ? Math.max(1, L) : +sv;
    // 5/12: summa (nederbörd/snö) efter +36 i Favoriter - flytta slutet till nästa 3-timmarstid och behåll längden
    if (PPARAM[$("pParam").value].agg === "summa" && fav && svLang() && L > 0) { const { L: G, m } = svLang(); let nb = a + L + r * steg;
      if (nb > G && r3(nb, m)) nb = r > 0 ? nb + 3 - r3(nb, m) : nb - r3(nb, m); let nf = nb - L; if (nf - 1 > G && r3(nf - 1, m)) nf -= r3(nf - 1, m);
      if (nf < 0 || nb > ENS_TIDER - 1) return; $("pFran").value = nf; $("pTill").value = nb; probVisa(); autoHamta(); return; }
    const na = favSnapp(a + r * steg, r);
    if (na < 0 || na + L > ENS_TIDER - 1) return; $("pFran").value = na; $("pTill").value = na + L; probVisa(); autoHamta(); };
  $("pAuto").checked = lasa("mt:pAuto") !== "nej";
  $("pAuto").addEventListener("change", () => lagra("mt:pAuto", $("pAuto").checked ? "ja" : "nej"));
  $("pBak").addEventListener("click", () => flytta(-1)); $("pFram").addEventListener("click", () => flytta(1));
  // Tidslinjen och stegknapparna under kartan, piltangenterna (inte nar man skriver i ett falt)
  $("tBak").addEventListener("click", () => flytta(-1)); $("tFram").addEventListener("click", () => flytta(1));
  for (const k of $("sumRad") ? $("sumRad").querySelectorAll("button") : []) k.addEventListener("click", () => { if (P.dtg) sumVal(k.dataset.h); });   // 5/12: summa-snabbval
  $("tidslinje").addEventListener("pointerdown", tidslinjeNer);
  $("tidslinje").addEventListener("pointermove", tidslinjeDra);
  $("tidslinje").addEventListener("pointerup", tidslinjeUpp);
  $("tidslinje").addEventListener("pointercancel", () => { if (tlDrag) { tlDrag = null; probVisa(); } });
  $("tidslinje").title = "Klicka på en timme = bara den timmen. Dra = dra ut en period. Ta i kanterna för att ändra perioden.";
  // 21/11 natt: troskel och snabbval under kartan (samma falt, flyttade - all kod fungerar som forut)
  { const rad = $("troskRad"); for (const id of ["pTrosk", "pChips", "pIsoProb"]) { const f = $(id) && $(id).closest(".falt"); if (rad && f) rad.appendChild(f); } }
  // Hamta: vald period eller fler timmar framat (sparas)
  $("pHamtVal").value = lasa("mt:pHamtVal") || "per"; if (!$("pHamtVal").value) $("pHamtVal").value = "per";
  $("pHamtVal").addEventListener("change", () => lagra("mt:pHamtVal", $("pHamtVal").value));
  // steg 1 h (fältet Steg ar dolt)
  $("pSteg").value = "1";
  document.addEventListener("keydown", ev => {
    if (lage !== "p" || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    // 11/12 (felrapport 8): upp/ner byter inte heller val efter att man valt - listan släpper fokus när valet gjorts (se change nedan)
    // 11/12 (felrapport 8): vänster/höger i en (stängd) rullista stegar tiden i stället för att byta val i listan
    if (tag === "SELECT" && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) { ev.preventDefault(); document.activeElement.blur(); flytta(ev.key === "ArrowLeft" ? -1 : 1); return; }
    if (["INPUT", "SELECT", "TEXTAREA"].includes(tag)) return;
    if (ev.key === "ArrowLeft") { ev.preventDefault(); flytta(-1); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); flytta(1); }
  });
  document.addEventListener("change", ev => { if (lage === "p" && ev.target.tagName === "SELECT") setTimeout(() => { if (document.activeElement === ev.target) ev.target.blur(); }, 0); });
  // 2,5 km bara upp till MAX_KM_25: valen som inte gar ihop gras ut (och ett omojligt sparat val rattas)
  const sparrUppl = () => {
    const fin = $("pUppl").value === "1", stor = $("pStorlek").value === "sv" || +$("pStorlek").value > MAX_KM_25;
    for (const op of $("pStorlek").options) op.disabled = fin && +op.value > MAX_KM_25;
    $("pUppl").querySelector('option[value="1"]').disabled = stor;
    if (fin && stor) { $("pUppl").value = "2"; lagra("mt:pUppl", "2"); }
  };
  sparrUppl();
  ["pStorlek", "pUppl"].forEach(id => $(id).addEventListener("change", () => { sparrUppl(); lagra("mt:" + id, $(id).value); probOmradeAndrat(); }));
  ["lat", "lon", "klistra"].forEach(id => $(id).addEventListener("input", () => { if (lage === "p") probOmradeAndrat(); }));
  $("punkt").addEventListener("change", () => { if (lage === "p") probOmradeAndrat(); });
  $("pHamta").addEventListener("click", () => (typeof komboAktiv === "function" && komboAktiv()) ? komboHamta(false) : probHamta());
  $("visaIso").setAttribute("aria-pressed", String(visaIso));
  $("visaIso").addEventListener("click", e => { visaIso = !visaIso; lagra("mt:visaIso", visaIso ? "ja" : "nej"); e.currentTarget.setAttribute("aria-pressed", String(visaIso)); probVisa(); });
  // NYTT 19/11 natt: snabba omraden (registret) + Hamta resten
  $("pRest").addEventListener("click", () => probHamta(false, true));
  $("pStopp").addEventListener("click", () => { stoppad = true; if (avbryt) avbryt.abort(); status("Stoppar …"); });
  $("flikTH").addEventListener("click", () => bytLage("th")); $("flikP").addEventListener("click", () => bytLage("p")); $("flikF").addEventListener("click", () => bytLage("f")); $("flikTAF").addEventListener("click", () => bytLage("taf")); $("flikM0").addEventListener("click", () => bytLage("m0")); $("flikSat").addEventListener("click", () => bytLage("sat")); $("flikExp").addEventListener("click", () => bytLage("exp")); $("flikRad").addEventListener("click", () => bytLage("rad"));
  favKnappar(); $("pTrosk").addEventListener("input", favMarkera);
  $("m0Linje").setAttribute("aria-pressed", String(visaM0Linje));
  // 5/12 (Jakob: "MBR0-linjen går inte att släcka i Favoriter"): knappen över kartan styrde bara Sannolikhets linje -
  // i Favoriter styr den nu Favoriters linje (samma som knappen i favoritpanelen)
  $("m0Linje").addEventListener("click", () => {
    if (fav) { favLinjePa = !favLinjePa; lagra("mt:favLinje", favLinjePa ? "ja" : "nej"); favLinjeRad(); }
    else { visaM0Linje = !visaM0Linje; lagra("mt:m0Linje", visaM0Linje ? "ja" : "nej"); }
    m0LinjeKnapp(); probVisa(); });
  sattSiffKnapp(); $("siffror").addEventListener("click", () => { siffLage = (siffLage + 1) % 3; lagra("mt:siffror", String(siffLage)); sattSiffKnapp(); ritaSiffror(); });
  try { await laddaIndex(); } catch (e) {}
  // 20/11 kvall: nya besokare (inget sparat val) borjar i Favoriter
  const forst = lasa("mt:lageVy");
  if (forst === "p") bytLage("p"); else if (forst === "taf") bytLage("taf"); else if (forst === "m0") bytLage("m0"); else if (forst === "sat" || forst === "rad" || forst === "exp" || forst === "brand" || forst === "led" || forst === "fall" || forst === "obsv" || forst === "klim" || forst === "ljus" || forst === "fjall" || forst === "rymd" || forst === "lyft") bytLage(forst); else if (forst === "f" || !forst) bytLage("f");
})();

// ===================================================================
//  FRIMÄRKSKARTOR (8/12, Jakob): alla 30 medlemmar som små kartor för vald parameter och period, med isobarer
//  var 5 hPa (medlemmens eget lufttryck vid havsytan, slutet av perioden). Trycket hämtas en gång per timme och
//  område (30 fält) på samma sätt som andra fält (P.vOverride) och sparas som vanligt.
// ===================================================================
const FRIM_ISO = 5;
// ===================================================================
// FRIMÄRKEN (Ensemble): 30 kartor, en rad per körning (nyaste överst), isobarer var 5 hPa.
// 9/12 (Jakob "Bygg allt i ett svep"): stega i tid (◀ ▶ / piltangenter), zooma/panorera alla 30 samtidigt (hjul, nyp,
// dra, dubbelklick = hela), och val när trycket inte finns hämtat: 1 hämta (segare), 2 körning som har tryck, 3 utan.
// Trycket (qff, alla 30 medlemmar, 10 km) förhämtas sedan 9/12 i Sverigeöversikten.
// ===================================================================
const FRIM = { seq: 0, t: null, dtg: null, vb: null, vb0: null, pek: new Map(), lage: +(lasa("mt:frimTryck") || 1) };
async function ensFrimVisa() {
  const d = $("brisFrim"), rut = $("brisFrimRut"), rub = $("brisFrimRub"); if (!d) return;
  if (typeof FRI !== "undefined") FRI.oppen = true; d.hidden = false; rut.innerHTML = "";
  const S = P.senVis; if (!S || !S.vis || !S.vis.length || S.dtg !== P.dtg) { rub.textContent = "Inget fält att visa – hämta ett fält först (Hämta fält)."; frimKontroll(false); return; }
  const r = S.vis.reduce((x, y) => (y.o.nx * y.o.ny > x.o.nx * x.o.ny ? y : x));
  Object.assign(FRIM, { S, r, o: r.o, v: S.v, pa: PPARAM[S.v], t: null, dtg: P.dtg, oppen: true });
  FRIM.vb0 = [r.o.x0 - r.o.s / 2, KY - 1 - r.o.y1 - r.o.s / 2, r.o.nx * r.o.s, r.o.ny * r.o.s]; FRIM.vb = FRIM.vb0.slice();
  frimKontroll(true); frimZoomInit(); await frimRita();
}
// kontrollraden i modalens huvud (bara för Ensemble - Bris-frimärkena döljer den)
function frimKontroll(visa) {
  let k = $("frimKontroll");
  if (!k) { k = document.createElement("div"); k.id = "frimKontroll"; k.className = "frimKontroll";
    k.innerHTML = "<button class='sek liten' id='frimFore' title='Timmen före (←)'>◀</button><span id='frimTid' class='frimTid'>–</span>" +
      "<button class='sek liten' id='frimEfter' title='Timmen efter (→)'>▶</button><button class='sek liten' id='frimPer' title='Tillbaka till perioden (högsta/lägsta/summa i perioden)'>Perioden</button>" +
      "<button class='sek liten' id='frimHel' title='Visa hela området (dubbelklick i en karta gör samma)'>⤢ Hela</button>" +
      "<label class='dim' title='Vad som visas när lufttrycket för de senaste fälten inte finns hämtat (förhämtat eller tidigare hämtat)'>Saknas trycket: <select id='frimLage'>" +
      "<option value='1'>1 hämta det (segare)</option><option value='2'>2 körning som har tryck</option><option value='3'>3 utan tryck</option></select></label>";
    const h = $("brisFrim").querySelector(".frimHuvud"); h.insertBefore(k, $("brisFrimStang"));
    $("frimFore").addEventListener("click", () => frimSteg(-1)); $("frimEfter").addEventListener("click", () => frimSteg(1));
    $("frimPer").addEventListener("click", () => { FRIM.t = null; FRIM.dtg = P.dtg; frimRita(); });
    $("frimHel").addEventListener("click", () => { FRIM.vb = FRIM.vb0.slice(); frimVb(); });
    $("frimLage").addEventListener("change", e => { FRIM.lage = +e.target.value; lagra("mt:frimTryck", e.target.value); FRIM.dtg = P.dtg; frimRita(); });
    document.addEventListener("keydown", e => { if (!FRIM.oppen || $("brisFrim").hidden || !$("frimKontroll") || $("frimKontroll").hidden) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); frimSteg(-1); } else if (e.key === "ArrowRight") { e.preventDefault(); frimSteg(1); } });
  }
  k.hidden = !visa; if (visa) $("frimLage").value = String(FRIM.lage);
}
function frimSteg(r) {
  if (!FRIM.S) return;
  const ofs = Math.round((dtgDatum(P.dtg) - dtgDatum(FRIM.dtg)) / 3600e3);   // FRIM.dtg kan vara en äldre körning (läge 2)
  let t = FRIM.t === null ? FRIM.S.b + ofs : FRIM.t;   // första steget utgår från periodens slut
  const st = (x) => (x >= 36 ? 3 : 1);
  t = r > 0 ? t + st(t) : t - st(t - 1); { const LG = svLang(); if (LG && FRIM.dtg === SVIDX.dtg && t > LG.L && r3(t, LG.m)) t = r > 0 ? t + 3 - r3(t, LG.m) : t - r3(t, LG.m); }
  t = Math.max(0, Math.min(ENS_TIDER - 1, t)); FRIM.t = t; frimRita();
}
// fältets koder vid timme t (och t-1 för summor) för körningen dtg: minnet -> förhämtat -> met.no (bara aktuell körning)
async function frimKoder(dtg, v, o, t, hamtaFran) {
  const oo = { ...o, v, dtg }, pa = PPARAM[v], beh = pa.agg === "summa" && t > 0 ? [t - 1, t] : [t];
  const las = async () => { const u = []; for (const x of beh) { const d = await timData(oo, x); if (!d) return null; u.push(d); } return u; };
  let u = await las(); if (u) return u;
  try { await svFas(oo, beh); } catch (e) {} u = await las(); if (u || !hamtaFran || dtg !== P.dtg) return u;
  for (let i = 0; i < 60 && P.upptagen; i++) await new Promise(q => setTimeout(q, 500));
  P.omradeOverride = { s: o.s, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, nx: o.nx, ny: o.ny, lat: 62, lon: 16 };
  P.vOverride = v; P.listaOverride = beh;
  try { await probHamta(true, true); } catch (e) {} finally { P.vOverride = null; P.listaOverride = null; P.omradeOverride = null; }
  return await las();
}
// isobarernas område: samma som frimärkena, men högst var 4:e ruta (10 km räcker gott för isobarer)
function frimTryckO(o) {
  const s2 = Math.max(o.s, 4), fl = (x, mx) => Math.min(Math.floor(mx / s2) * s2, x);
  const x0 = Math.floor(o.x0 / s2) * s2, y0 = Math.floor(o.y0 / s2) * s2, x1 = fl(Math.ceil(o.x1 / s2) * s2, LCC.nx - 1), y1 = fl(Math.ceil(o.y1 / s2) * s2, LCC.ny - 1);
  return { s: s2, x0, x1, y0, y1, nx: (x1 - x0) / s2 + 1, ny: (y1 - y0) / s2 + 1 };
}
async function frimTryck(dtg, T, o, hamtaFran) {
  const oq = frimTryckO(o), yta = e => Math.max(0, Math.min(e.x1, oq.x1) - Math.max(e.x0, oq.x0)) * Math.max(0, Math.min(e.y1, oq.y1) - Math.max(e.y0, oq.y0));
  const hitta = () => P.index.filter(e => e.dtg === dtg && e.v === "qff" && e.tider.includes(T) && yta(e) >= 0.8 * (oq.x1 - oq.x0) * (oq.y1 - oq.y0)).sort((x, y) => yta(y) - yta(x))[0];
  const las = async () => { const e = hitta(); if (!e) return null; const o2 = { ...e, ny: (e.y1 - e.y0) / e.s + 1, nx: (e.x1 - e.x0) / e.s + 1 }, d = await timData(o2, T); return d ? { o: o2, d } : null; };
  let u = await las(); if (u) return u;
  try { await svFas({ ...oq, v: "qff", dtg }, [T]); } catch (e) {} u = await las(); if (u || !hamtaFran || dtg !== P.dtg) return u;
  for (let i = 0; i < 60 && P.upptagen; i++) await new Promise(q => setTimeout(q, 500));
  P.omradeOverride = { ...oq, lat: 62, lon: 16 }; P.vOverride = "qff"; P.listaOverride = [T];
  try { await probHamta(true, true); } catch (e) {} finally { P.vOverride = null; P.listaOverride = null; P.omradeOverride = null; }
  return await las();
}
async function frimRita() {
  const seq = ++FRIM.seq, rut = $("brisFrimRut"), rub = $("brisFrimRub"), { S, r, o, v, pa } = FRIM, n = o.nx * o.ny;
  if (!S) return;
  const timvy = FRIM.t !== null;
  // läge 2: trycket saknas för aktuell körning -> den förhämtade körningen (har trycket) vid samma giltighetstid
  let dtg = FRIM.dtg || P.dtg, t = FRIM.t;
  const giltig = () => dtgDatum(dtg).getTime() / 3600e3 + (timvy ? t : S.b);
  rub.textContent = "Hämtar " + (timvy ? pa.namn.split(",")[0].toLowerCase() + " och " : "") + "lufttrycket …";
  let tryck = FRIM.lage === 3 ? null : await frimTryck(dtg, timvy ? t : S.b, o, FRIM.lage === 1);
  if (seq !== FRIM.seq) return;
  let byte = "";
  if (!tryck && FRIM.lage === 2 && SVIDX && SVIDX.dtg && SVIDX.dtg !== dtg && (SVIDX.v || []).includes("qff")) {
    const G = giltig(), d2 = SVIDX.dtg, t2 = Math.round(G - dtgDatum(d2).getTime() / 3600e3);
    if (t2 >= 0 && t2 < ENS_TIDER) { const tr2 = await frimTryck(d2, t2, o, false); if (seq !== FRIM.seq) return;
      if (tr2) { byte = "körning " + d2.slice(9, 12) + " (har tryck) i stället för " + dtg.slice(9, 12); tryck = tr2; dtg = d2; t = t2; FRIM.dtg = d2; FRIM.t = t2; } } }
  const timvy2 = FRIM.t !== null;
  // fältet: perioden (P.senVis) eller timmen t
  let falt = null;
  if (!timvy2) falt = r.agg;
  else {
    const u = await frimKoder(dtg, v, o, t, FRIM.lage !== 2 || dtg === P.dtg); if (seq !== FRIM.seq) return;
    if (u) { const ms = SAKN[pa.bitar], T_ = pa.tabell; falt = new Float32Array(ENS_MEDL * n).fill(NaN);
      for (let i = 0; i < falt.length; i++) { const k1 = u[u.length - 1][i]; if (k1 === ms) continue;
        if (u.length === 2) { const k0 = u[0][i]; if (k0 === ms) continue; falt[i] = Math.max(0, k1 - k0) * pa.steg; }
        else falt[i] = T_ ? T_[k1] : k1 * pa.steg; } }
  }
  if (seq !== FRIM.seq) return;
  const tidS = timvy2 ? tidTextD(dtg, t) : (S.a === S.b ? tidText(S.b) : tidText(S.a) + " – " + tidText(S.b));
  $("frimTid").textContent = tidS + (timvy2 ? " (+" + t + " h)" : " (perioden)");
  if (!falt) { rut.innerHTML = "<div class='frimFel'>" + pa.namn.split(",")[0] + " för " + tidS + " finns inte hämtat" + (FRIM.lage === 2 ? " i körningen med tryck" : "") + ".</div>"; rub.textContent = "MEPS-ensemblen · " + tidS; return; }
  // kustlinjer (samma som Bris-frimärkena)
  if (!$("frimKustDef")) { const kk = ["kKust", "kKustEU"].flatMap(id => [...($(id) ? $(id).querySelectorAll("path") : [])]).filter(q => q.getAttribute("d"));
    const ns = "http://www.w3.org/2000/svg", sv = document.createElementNS(ns, "svg"); sv.setAttribute("width", 0); sv.setAttribute("height", 0); sv.style.position = "absolute";
    const g = document.createElementNS(ns, "g"); g.id = "frimKustDef";
    for (const q of kk) { const pp = document.createElementNS(ns, "path"); pp.setAttribute("d", q.getAttribute("d")); pp.setAttribute("style", "fill:none;stroke:#64748b;stroke-width:0.8px;vector-effect:non-scaling-stroke"); g.appendChild(pp); }
    const df = document.createElementNS(ns, "defs"); df.appendChild(g); sv.appendChild(df); document.body.appendChild(sv); }
  const farg = vfarg(v).map(c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  let html = "";
  // en rad per körning (MEPS kör 5 medlemmar per timme), nyaste överst, märkt med ledtid vid giltighetstiden
  const L = ensKalla(dtg, v).kor, ordn = Array.from({ length: ENS_MEDL }, (_, m) => ({ m, kor: medlemKortid(m, L) })).sort((x, y) => y.kor - x.kor || x.m - y.m);
  const h0 = dtgDatum(dtg).getTime() / 3600e3, tT = h0 + (timvy2 ? t : S.b), tA = h0 + (timvy2 ? t : S.a);
  const ledT = k => tA === tT ? "+" + (tT - k) + " h" : "+" + (tA - k) + "–" + (tT - k) + " h";
  const vbS = FRIM.vb.join(" "), ix0 = o.x0 - o.s / 2, iy0 = KY - 1 - o.y1 - o.s / 2;
  for (let oi = 0; oi < ENS_MEDL; oi++) {
    const m = ordn[oi].m, kh = p2(new Date(ordn[oi].kor * 3600e3).getUTCHours()) + "Z";
    if (oi % 5 === 0) html += "<div class='frimRad'>Körd " + kh + " · ledtid " + ledT(ordn[oi].kor) + "</div>";
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny; const g = cv.getContext("2d"), im = g.createImageData(o.nx, o.ny);
    let mx = -Infinity, mn = Infinity, har = false;
    for (let iy = 0; iy < o.ny; iy++) for (let ix = 0; ix < o.nx; ix++) { const w = falt[m * n + iy * o.nx + ix]; if (!isFinite(w)) continue; har = true; if (w > mx) mx = w; if (w < mn) mn = w;
      const k = vardeKlass(v, w); if (k < 0) continue; const q = ((o.ny - 1 - iy) * o.nx + ix) * 4, c = farg[k]; im.data[q] = c[0]; im.data[q + 1] = c[1]; im.data[q + 2] = c[2]; im.data[q + 3] = 230; }
    g.putImageData(im, 0, 0);
    let iso = "";
    if (tryck) { const oq = tryck.o, nq = oq.nx * oq.ny, f0 = new Float32Array(nq); const ms = SAKN[16];
      for (let j = 0; j < nq; j++) { const c = tryck.d[m * nq + j]; f0[j] = c === ms ? NaN : c * 0.1; }
      const f = typeof qffJamna === "function" ? qffJamna(f0, oq) : f0; let a1 = Infinity, b1 = -Infinity; for (const w of f) if (isFinite(w)) { if (w < a1) a1 = w; if (w > b1) b1 = w; }
      for (let w = Math.ceil(a1 / FRIM_ISO) * FRIM_ISO; w <= b1; w += FRIM_ISO) { const dd = isoSegment(f, oq, w); if (!dd) continue;
        iso += "<path d='" + dd + "' fill='none' stroke='" + (w < 1000 ? "#b91c1c" : "#1e293b") + "' stroke-width='" + (w % 20 === 0 ? 1.5 : 0.8) + "' vector-effect='non-scaling-stroke'/>"; } }
    const ext = !har ? "ingen data" : pa.villkor === "<" ? "min " + fmtV(mn, pa) : "max " + fmtV(mx, pa);
    html += "<figure class='frim' title='Medlem " + m + ", körd " + kh + ", ledtid " + ledT(ordn[oi].kor) + "'><svg viewBox='" + vbS + "' preserveAspectRatio='xMidYMid meet'><image href='" + skarpaRutor(cv) + "' x='" + ix0 + "' y='" + iy0 + "' width='" + (o.nx * o.s) + "' height='" + (o.ny * o.s) + "' preserveAspectRatio='none'/>" +
      "<use href='#frimKustDef'/>" + iso + "</svg><figcaption><b>" + (m === 0 ? "m0 ★" : "m" + m) + "</b> " + ledT(ordn[oi].kor) + " <span class='dim'>" + ext + "</span></figcaption></figure>";
  }
  if (seq !== FRIM.seq) return;
  rut.innerHTML = html; rut.classList.add("frim5");
  const vad = timvy2 ? (pa.agg === "summa" ? "summa senaste timmen" : "vid " + tidS) : (pa.agg === "summa" ? "summa" : pa.agg === "max" ? "högsta" : "lägsta") + " i perioden " + tidS;
  rub.textContent = "MEPS-ensemblen " + dtg.slice(9, 12) + (arTim(dtg) ? " (timkörning)" : "") + " · " + pa.namn.split(",")[0] + " (" + vad + ") · " +
    (tryck ? "isobarer var " + FRIM_ISO + " hPa vid " + (timvy2 ? tidS : tidText(S.b)) + " (röda under 1000 hPa)" : FRIM.lage === 3 ? "utan tryck (val 3)" : "lufttrycket finns inte – inga isobarer") +
    (byte ? " · " + byte : "") + " · en rad per körning, nyaste överst";
}
function tidTextD(dtg, t) { const d = new Date(dtgDatum(dtg).getTime() + t * 3600e3); return VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + "Z"; }
// ---- zoom/panorering: samma viewBox i alla 30 kartor ----
function frimVb() { const s = FRIM.vb.join(" "); for (const sv of $("brisFrimRut").querySelectorAll(".frim svg")) sv.setAttribute("viewBox", s); }
function frimPunkt(sv, cx, cy) {   // skärmpunkt -> kartkoordinat i svg:n (preserveAspectRatio meet)
  const R = sv.getBoundingClientRect(), [x, y, w, h] = FRIM.vb, k = Math.max(w / R.width, h / R.height);
  return [x + (cx - R.left - (R.width - w / k) / 2) * k, y + (cy - R.top - (R.height - h / k) / 2) * k, k];
}
function frimZooma(sv, cx, cy, f) {
  const [px, py] = frimPunkt(sv, cx, cy), [x, y, w, h] = FRIM.vb, w0 = FRIM.vb0[2];
  const nw = Math.max(w0 / 40, Math.min(w0, w * f)), g = nw / w;
  FRIM.vb = nw >= w0 ? FRIM.vb0.slice() : [px - (px - x) * g, py - (py - y) * g, nw, h * g]; frimVb();
}
function frimZoomInit() {
  const rut = $("brisFrimRut"); if (rut.dataset.zoom) return; rut.dataset.zoom = "1";
  const svAv = e => e.target.closest && e.target.closest(".frim svg");
  rut.addEventListener("wheel", e => { const sv = svAv(e); if (!sv || !$("frimKontroll") || $("frimKontroll").hidden) return; e.preventDefault(); frimZooma(sv, e.clientX, e.clientY, Math.exp(e.deltaY * 0.0015)); }, { passive: false });
  rut.addEventListener("dblclick", e => { if (!svAv(e) || $("frimKontroll").hidden) return; FRIM.vb = FRIM.vb0.slice(); frimVb(); });
  rut.addEventListener("pointerdown", e => { const sv = svAv(e); if (!sv || $("frimKontroll").hidden) return; sv.setPointerCapture(e.pointerId); FRIM.pek.set(e.pointerId, { x: e.clientX, y: e.clientY, sv }); });
  rut.addEventListener("pointermove", e => { const p = FRIM.pek.get(e.pointerId); if (!p) return;
    if (FRIM.pek.size === 1) { const k = frimPunkt(p.sv, e.clientX, e.clientY)[2]; FRIM.vb[0] -= (e.clientX - p.x) * k; FRIM.vb[1] -= (e.clientY - p.y) * k; frimVb(); }
    else if (FRIM.pek.size === 2) { const [a, b] = [...FRIM.pek.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY;
      const [c, d] = [...FRIM.pek.values()], d1 = Math.hypot(c.x - d.x, c.y - d.y); if (d0 > 10 && d1 > 10) frimZooma(p.sv, (c.x + d.x) / 2, (c.y + d.y) / 2, d0 / d1); return; }
    p.x = e.clientX; p.y = e.clientY; });
  const slut = e => FRIM.pek.delete(e.pointerId); rut.addEventListener("pointerup", slut); rut.addEventListener("pointercancel", slut);
}
// 9/12: timme (sedan 1970) då ensemblefilens index m kördes. Index i (0-14) = medlem i:s senaste körning sett från L,
// 15+i = samma medlem 3 h tidigare. Rotation: 00/03/... medlem 0,1,2,9,12 · 01/04/... 3,4,7,10,13 · 02/05/... 5,6,8,11,14.
const ENS_KLASS = [0, 0, 0, 1, 1, 2, 2, 1, 2, 0, 1, 2, 0, 1, 2];
function medlemKortid(m, L) {
  const hh = Math.round(dtgDatum(L).getTime() / 3600e3), i = m % ENS_NYA, k = hh - (((hh - ENS_KLASS[i]) % 3) + 3) % 3;
  return m >= ENS_NYA ? k - ENS_LAGG_H : k;
}
const fmtV = (w, pa) => (pa.enhet === "m" && w >= 1000 ? (w / 1000).toFixed(w < 10000 ? 1 : 0).replace(".", ",") + " km" : (Math.abs(w) < 10 && pa.steg && pa.steg < 1 ? w.toFixed(1).replace(".", ",") : Math.round(w)) + " " + pa.enhet);
(function ensFrimInit() { const b = $("pFrim"); if (b) b.addEventListener("click", ensFrimVisa);
  const m = $("brisFrim"); if (m && m.parentNode !== document.body) document.body.appendChild(m); })();   // modalen ska synas i alla flikar
