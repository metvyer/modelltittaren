// Modelltittaren - FLIKEN "KARTA m0" (NYTT 21/11, ersätter knappen Kartfält m0 i tid-höjd)
// Kartfält ur det-körningen (MEPS medlem 0, samma som tid-höjd) för en vald timme över hela den förhämtade rutan
// (Sverige, Östersjön, Finland, Baltikum), var 5:e km. Ett fält i FÄRG och (valfritt) ett annat som ISOLINJER ovanpå.
// Fälten kommer ur mätprov T (21/11: alla fält i det-filen) - det som är rimligt att visa som karta, i grupper.
// Ett anrop per fält och timme (binärt .dods, ca 100 000 punkter); svaren sparas i minnet och delas via mellanserverns cache.
//
// Fältbeskrivning: var = variabel (eller [x, y] för vindstyrka, ["T", "RH"] för daggpunkt), niv = index i 2:a
// dimensionen (null = ingen sådan dimension, "p850" = tryckyta 850 hPa), diff = ackumulerat -> per timme,
// konv = till visningsenhet, klass = färggränser, lagre = lägre är "värre" (sikt, molnbas), pal = färgskala, iso = linjeavstånd.

const PAL_SEK = ["#dbeafe", "#93c5fd", "#fde68a", "#fbbf24", "#f97316", "#dc2626", "#9f1239", "#581c87"];
const PAL_TEMP = ["#312e81", "#1d4ed8", "#3b82f6", "#93c5fd", "#e0f2fe", "#fef3c7", "#fdba74", "#f97316", "#dc2626", "#7f1d1d"];
// 2/12: nederbördstyp (MEPS precipitation_type) - samma färger i MBR0, Favoriter och Sannolikhet
const PTYP_NAMN = ["duggregn", "regn", "snöblandat", "snö", "underkylt duggregn", "underkylt regn", "graupel/iskorn", "hagel"];
const PTYP_FARG = ["#86efac", "#16a34a", "#a855f7", "#2563eb", "#fb923c", "#dc2626", "#06b6d4", "#111827"];
const PAL_MOLN = ["#f1f5f9", "#cbd5e1", "#94a3b8", "#64748b", "#475569", "#334155"];
const K_ = v => v - 273.15;
// 22/11 kvall: LINJER I m0. "Linjer ovanpå" kan vara "=" (samma som fältet). Standardlinjerna tänds/släcks per värde
// (knappar under valet, sparas per parameter mt:m0Iso:<v>), en färg, tjocklek/streck svag -> kraftig som i Sannolikhet.
// Upp till två egna tröskellinjer (mt:m0Tr:<v>) i magenta. Parametrar med isoSteg (tryck, 500 hPa) har automatiska linjer.
const m0Lv = () => M0F.v2 === "=" ? M0F.v : M0F.v2;
// 23/11: de tva egna linjerna i var sin farg (magenta, turkos) - samma farg i rutan, pa kartan och i forklaringen
const M0_TR_FARGER = ["#c026d3", "#0e9aa7"];
const m0TrFarg = (lv, nv) => { const s = String(lasa("mt:m0Tr:" + lv) || "").split(";").map(x => parseFloat(x.replace(",", "."))); const i = s.indexOf(nv); return M0_TR_FARGER[i === 1 ? 1 : 0]; };
const m0IsoKand = v => { const pa = M0P[v]; if (!pa || pa.isoSteg) return [];
  const k = pa.isoVal || (pa.klass.length <= 12 ? pa.klass : []); return [...new Set([...(pa.iso || []), ...k])].sort((a, b) => a - b); };
const m0IsoVal = v => { try { const a = JSON.parse(lasa("mt:m0Iso:" + v)); if (Array.isArray(a)) return a; } catch (e) {} return (M0P[v] && M0P[v].iso) || []; };
const m0TrVal = v => String(lasa("mt:m0Tr:" + v) || "").split(";").map(x => parseFloat(x.replace(",", "."))).filter(isFinite).slice(0, 2);
// 22/11: tata temperaturklasser, 1 grad fran -20 till +20 (blatt under noll, gult-rott over) - farger interpolerade
const TEMP_1 = Array.from({ length: 41 }, (_, i) => i - 20);
const PAL_TEMP1 = (() => {
  // 22/11 kvall: tydligare kring noll - egna farger for -6..+6 (blatt -> turkos -> ljusgront vid 0 -> gront -> gult),
  // interpolerat utanfor (morkblatt/lila under -6, orange -> morkrott over +6)
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const blanda = (stopp, t) => { const x = Math.max(0, Math.min(1, t)) * (stopp.length - 1), i = Math.min(stopp.length - 2, Math.floor(x)), f = x - i, a = hex(stopp[i]), b = hex(stopp[i + 1]);
    return "#" + a.map((c, j) => Math.round(c + (b[j] - c) * f).toString(16).padStart(2, "0")).join(""); };
  const NARA = { "-6": "#1d4ed8", "-5": "#2563eb", "-4": "#3b82f6", "-3": "#0ea5e9", "-2": "#38bdf8", "-1": "#7dd3fc",
    "0": "#a7f3d0", "1": "#6ee7b7", "2": "#bef264", "3": "#fde047", "4": "#facc15", "5": "#fbbf24", "6": "#f59e0b" };
  const kall = ["#4a044e", "#6b21a8", "#4338ca", "#1e40af"], varm = ["#fb923c", "#f97316", "#ea580c", "#dc2626", "#b91c1c", "#7f1d1d"];
  return TEMP_1.map(k => NARA[k] || (k < 0 ? blanda(kall, (k + 20) / 13) : blanda(varm, (k - 7) / 13)));
})();
const M0P = {
  // Nederbörd och moln
  nb:     { g: "Nederbörd och moln", namn: "Nederbörd", var: "precipitation_amount_acc", enh: "mm/h", klass: [0.1, 0.3, 1, 2, 4, 8], diff: true, pal: typeof PAL_NB !== "undefined" ? PAL_NB : undefined, konv: v => v, iso: [0.1, 1, 4] },
  regn:   { g: "Nederbörd och moln", namn: "Regn", var: "integral_of_rainfall_amount_wrt_time", enh: "mm/h", klass: [0.1, 0.3, 1, 2, 4, 8], diff: true, pal: typeof PAL_NB !== "undefined" ? PAL_NB : undefined, konv: v => v, iso: [0.1, 1] },
  // 2/12 (Jakob "Kör"): MEPS egen nederbördstyp (precipitation_type). Koderna tolkade mot dagens observationer och 2 m-temperaturen:
  // 0 duggregn, 1 regn, 2 snöblandat, 3 snö, 4 underkylt duggregn, 5 underkylt regn, 6 graupel/iskorn, 7 hagel. Ingen nederbörd = saknas.
  ptyp:   { g: "Nederbörd och moln", namn: "Nederbördstyp (MEPS)", var: "precipitation_type", enh: "", klass: [0, 1, 2, 3, 4, 5, 6, 7],
            pal: PTYP_FARG, etik: PTYP_NAMN, konv: v => (isFinite(v) && v >= 0 && v < 20 ? Math.round(v) : NaN), iso: [], isoVal: [] },
  sno:    { g: "Nederbörd och moln", namn: "Snöfall (snö + graupel + hagel, vatten)", var: "snowfall_amount_acc", enh: "mm/h", klass: [0.1, 0.3, 0.5, 1, 2, 4], diff: true, pal: typeof PAL_SNO !== "undefined" ? PAL_SNO : undefined, konv: v => v, iso: [0.1, 1] },
  graupel:{ g: "Nederbörd och moln", namn: "Graupel", var: "integral_of_graupelfall_amount_wrt_time", enh: "mm/h", klass: [0.05, 0.1, 0.3, 1], diff: true, konv: v => v, iso: [0.1] },
  tot:    { g: "Nederbörd och moln", namn: "Total molnmängd", var: "cloud_area_fraction", enh: "/8", klass: [1, 3, 5, 7, 8], pal: PAL_MOLN, konv: v => Math.min(8, (v > 1.5 ? v / 100 : v) * 8), iso: [4, 7] },
  lag:    { g: "Nederbörd och moln", namn: "Låga moln", var: "low_type_cloud_area_fraction", enh: "/8", klass: [1, 3, 5, 7, 8], pal: PAL_MOLN, konv: v => Math.min(8, (v > 1.5 ? v / 100 : v) * 8), iso: [5] },
  medel:  { g: "Nederbörd och moln", namn: "Medelhöga moln", var: "medium_type_cloud_area_fraction", enh: "/8", klass: [1, 3, 5, 7, 8], pal: PAL_MOLN, konv: v => Math.min(8, (v > 1.5 ? v / 100 : v) * 8), iso: [5] },
  hog:    { g: "Nederbörd och moln", namn: "Höga moln", var: "high_type_cloud_area_fraction", enh: "/8", klass: [1, 3, 5, 7, 8], pal: PAL_MOLN, konv: v => Math.min(8, (v > 1.5 ? v / 100 : v) * 8), iso: [5] },
  konvm:  { g: "Instabilitet och konvektion", namn: "Konvektiva moln", var: "convective_cloud_area_fraction", enh: "%", klass: [10, 30, 50, 70, 90], konv: v => v > 1.5 ? v : v * 100, iso: [50] },
  bas:    { g: "Nederbörd och moln", namn: "Molnbas", var: "cloud_base_altitude", enh: "ft", klass: [1500, 1000, 500, 300, 200], lagre: true, konv: v => v * FOT, iso: [500, 1000] },
  topp:   { g: "Nederbörd och moln", namn: "Molntopp", var: "cloud_top_altitude", enh: "ft", klass: [5000, 10000, 15000, 20000, 25000, 30000], konv: v => v * FOT, iso: [10000, 20000] },
  dimma:  { g: "Nederbörd och moln", namn: "Dimma (modellens dimandel)", var: "fog_area_fraction", enh: "%", klass: [10, 30, 50, 70, 90], konv: v => v > 1.5 ? v : v * 100, iso: [50] },
  sikt:   { g: "Nederbörd och moln", namn: "Sikt", var: "visibility_in_air", enh: "m", klass: [5000, 3000, 1500, 800, 400, 200], lagre: true, konv: v => v, iso: [1500, 5000] },
  hagel:  { g: "Instabilitet och konvektion", namn: "Hagel (diagnos)", var: "hail_diagnostic", enh: "%", klass: [5, 10, 30, 50], konv: v => v > 1.5 ? v : v * 100, iso: [10] },
  blixt:  { g: "Instabilitet och konvektion", namn: "Blixtindex", var: "lightning_index", enh: "", klass: [0.1, 0.5, 1, 2, 5], konv: v => v, iso: [1] },
  pw:     { g: "Nederbörd och moln", namn: "Utfällbart vatten", var: "lwe_thickness_of_atmosphere_mass_content_of_water_vapor", enh: "mm", klass: [5, 10, 15, 20, 25, 30, 40], konv: v => v < 1 ? v * 1000 : v, iso: [10, 20, 30] },
  // 26/11 (Jakob): FLYGISBILDNING, hogsta vardet i kolumnen - egen berakning enligt Makkonens istillvaxtmodell
  isb:    { g: "Nederbörd och moln", namn: "Isbildning, högsta i kolumnen (BETA – testas, egen beräkning)", var: "isb", typ: "isb", enh: "cm/h", klass: [0.15, 0.6, 2.5, 7.5],
            pal: ["#2563eb", "#22c55e", "#facc15", "#dc2626"], konv: v => v, iso: [0.6, 2.5], hela: true },
  // 30/11 (Jakob): nivan (FL, tryckhojd) dar den egna isbildningen ar kraftigast - visas bara dar isbildningen ar minst spar
  isbFL:  { g: "Nederbörd och moln", namn: "Isbildning, nivå för det högsta värdet (FL, BETA)", var: "isb", typ: "isb", enh: "FL", klass: [0, 20, 40, 60, 80, 100, 150],
            pal: ["#92400e", "#d97706", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#db2777"], konv: v => v, iso: [100], hela: true },
  // Vind
  vind:   { g: "Vind", namn: "Medelvind 10 m", var: "wind_speed", enh: "kt", klass: [10, 15, 20, 25, 30, 40], konv: v => v * KT, iso: [15, 25, 34], isoVal: [10, 15, 20, 25, 27, 30, 34, 40] },
  by:     { g: "Vind", namn: "Byvind", var: "wind_speed_of_gust", enh: "kt", klass: [20, 25, 32, 40, 50, 64], konv: v => v * KT, iso: [25, 32, 45], isoVal: [20, 25, 27, 32, 40, 45, 50, 64] },
  v850:   { g: "Vind", namn: "Vind 850 hPa", var: ["x_wind_pl", "y_wind_pl"], niv: "p850", enh: "kt", klass: [10, 20, 30, 40, 50, 60], konv: v => v * KT, iso: [30, 50] },
  v500:   { g: "Vind", namn: "Vind 500 hPa", var: ["x_wind_pl", "y_wind_pl"], niv: "p500", enh: "kt", klass: [20, 40, 60, 80, 100], konv: v => v * KT, iso: [50, 80] },
  v300:   { g: "Vind", namn: "Vind 300 hPa (jetström)", var: ["x_wind_pl", "y_wind_pl"], niv: "p300", enh: "kt", klass: [40, 60, 80, 100, 120, 150], konv: v => v * KT, iso: [80, 120] },
  jet:    { g: "Vind", namn: "Max vind i pelaren", var: ["x_wind_at_maximum_wind_speed_level", "y_wind_at_maximum_wind_speed_level"], enh: "kt", klass: [40, 60, 80, 100, 120, 150], konv: v => v * KT, iso: [80, 120] },
  jetniv: { g: "Vind", namn: "Höjd för max vind", var: "atmosphere_level_of_max_wind_speed", enh: "ft", klass: [10000, 20000, 25000, 30000, 35000, 40000], konv: v => v * FOT, iso: [30000] },
  // Temperatur och fukt
  t2:     { g: "Temperatur och fukt", namn: "Temperatur 2 m", var: "air_temperature_2m", enh: "°C", klass: TEMP_1, pal: PAL_TEMP1, tat: 5, isoVal: [-20, -15, -10, -5, -2, 0, 2, 5, 10, 15, 20], konv: K_, iso: [-10, -5, 0, 5, 10, 15, 20] },
  t0:     { g: "Temperatur och fukt", namn: "Yttemperatur 0 m", var: "air_temperature_0m", enh: "°C", klass: TEMP_1, pal: PAL_TEMP1, tat: 5, isoVal: [-20, -15, -10, -5, -2, 0, 2, 5, 10, 15, 20], konv: K_, iso: [-5, 0, 5] },
  tmax:   { g: "Temperatur och fukt", namn: "Högsta temperatur senaste timmen", var: "air_temperature_max", enh: "°C", klass: [-20, -10, -5, -2, 0, 2, 5, 10, 15, 20], pal: PAL_TEMP, konv: K_, iso: [0, 10, 20] },
  tmin:   { g: "Temperatur och fukt", namn: "Lägsta temperatur senaste timmen", var: "air_temperature_min", enh: "°C", klass: [-20, -10, -5, -2, 0, 2, 5, 10, 15, 20], pal: PAL_TEMP, konv: K_, iso: [-10, 0] },
  td:     { g: "Temperatur och fukt", namn: "Daggpunkt 2 m", var: ["air_temperature_2m", "relative_humidity_2m"], typ: "dagg", enh: "°C", klass: TEMP_1, pal: PAL_TEMP1, tat: 5, isoVal: [-20, -15, -10, -5, -2, 0, 2, 5, 10, 15, 20], konv: v => v, iso: [-5, 0, 5, 10] },
  spread: { g: "Temperatur och fukt", namn: "Yttemp minus daggpunkt (rimfrost < 0)", var: ["air_temperature_0m", "air_temperature_2m", "relative_humidity_2m"], typ: "rimfrost", enh: "°C", klass: [-3, -2, -1, -0.5, 0], lagre: true, konv: v => v, iso: [0] },
  rh:     { g: "Temperatur och fukt", namn: "Relativ fukt 2 m", var: "relative_humidity_2m", enh: "%", klass: [50, 70, 80, 90, 95, 98], konv: v => Math.min(100, v > 1.5 ? v : v * 100), iso: [90] },
  t850:   { g: "Temperatur och fukt", namn: "Temperatur 850 hPa", var: "air_temperature_pl", niv: "p850", enh: "°C", klass: [-20, -15, -10, -5, -2, 0, 2, 5, 10, 15], pal: PAL_TEMP, konv: K_, iso: [-10, -5, 0, 5] },
  t500:   { g: "Temperatur och fukt", namn: "Temperatur 500 hPa", var: "air_temperature_pl", niv: "p500", enh: "°C", klass: [-45, -40, -35, -30, -25, -20, -15, -10, -5, 0], pal: PAL_TEMP, konv: K_, iso: [-40, -30, -20] },
  noll:   { g: "Temperatur och fukt", namn: "0-gradersnivå", var: "altitude_of_0_degree_isotherm", enh: "ft", klass: [5000, 3000, 2000, 1000, 500], lagre: true, konv: v => v * FOT, iso: [1000, 2000, 5000] },
  wbz:    { g: "Temperatur och fukt", namn: "Våttemperaturens 0-nivå", var: "altitude_of_isoTprimW_equal_0", enh: "ft", klass: [5000, 3000, 2000, 1000, 500], lagre: true, konv: v => v * FOT, iso: [1000, 2000] },
  // Tryck och höjd
  mslp:   { g: "Tryck och höjd", namn: "Lufttryck vid havsytan", var: "air_pressure_at_sea_level", enh: "hPa", klass: [970, 980, 990, 1000, 1010, 1020, 1030, 1040], konv: v => v / 100, isoSteg: 4 },
  z500:   { g: "Tryck och höjd", namn: "Höjd 500 hPa", var: "geopotential_pl", niv: "p500", enh: "dam", klass: [500, 512, 524, 536, 548, 560, 572, 584], konv: v => v / 98.0665, isoSteg: 6 },
  trop:   { g: "Tryck och höjd", namn: "Tropopaus (tryck)", var: "tropopause_air_pressure", enh: "hPa", klass: [150, 200, 250, 300, 350], lagre: true, konv: v => v / 100, iso: [200, 250, 300] },
  pbl:    { g: "Tryck och höjd", namn: "Gränsskiktets höjd", var: "atmosphere_boundary_layer_thickness", enh: "m", klass: [100, 250, 500, 1000, 1500, 2000], konv: v => v, iso: [500, 1000] },
  // Instabilitet
  cape:   { g: "Instabilitet och konvektion", namn: "CAPE", var: "specific_convective_available_potential_energy", enh: "J/kg", klass: [50, 100, 250, 500, 1000, 2000], konv: v => v, iso: [100, 500, 1000] },
  cin:    { g: "Instabilitet och konvektion", namn: "CIN", var: "atmosphere_convective_inhibition", enh: "J/kg", klass: [10, 25, 50, 100, 200], konv: v => Math.abs(v), iso: [50] },
  lcl:    { g: "Instabilitet och konvektion", namn: "Kondensationsnivå (LCL)", var: "lifting_condensation_level", enh: "ft", klass: [5000, 3000, 2000, 1000, 500], lagre: true, konv: v => v * FOT, iso: [1000, 3000] },
  lfc:    { g: "Instabilitet och konvektion", namn: "Fri konvektionsnivå (LFC)", var: "atmosphere_level_of_free_convection", enh: "ft", klass: [10000, 6000, 3000, 1500], lagre: true, konv: v => v * FOT, iso: [3000] },
  lnb:    { g: "Instabilitet och konvektion", namn: "Neutral flytkraft (LNB, ungefär molntopp)", var: "atmosphere_level_of_neutral_buoyancy", enh: "ft", klass: [10000, 15000, 20000, 25000, 30000, 35000], konv: v => v * FOT, iso: [20000, 30000] },
  // Isbildning och turbulens
  isTopp: { g: "Isbildning och turbulens", namn: "Isbildning, övre gräns", var: "atmosphere_level_of_icing_top", enh: "ft", klass: [2000, 5000, 10000, 15000, 20000], konv: v => v * FOT, iso: [10000] },
  isBott: { g: "Isbildning och turbulens", namn: "Isbildning, undre gräns", var: "atmosphere_level_of_icing_bottom", enh: "ft", klass: [500, 1000, 2000, 5000, 10000], konv: v => v * FOT, iso: [2000] },
  isMax:  { g: "Isbildning och turbulens", namn: "Nivå för kraftigast isbildning", var: "atmosphere_level_of_max_icing", enh: "ft", klass: [1000, 2000, 5000, 10000, 15000], konv: v => v * FOT, iso: [5000] },
  cat:    { g: "Isbildning och turbulens", namn: "CAT-index (max i pelaren)", var: "max_cat_index", enh: "", klass: [0.5, 1, 2, 3, 5], konv: v => v, iso: [1, 3] },
  catNiv: { g: "Isbildning och turbulens", namn: "Nivå för max CAT", var: "level_of_max_CAT_index", enh: "ft", klass: [15000, 20000, 25000, 30000, 35000, 40000], konv: v => v * FOT, iso: [30000] },
  // Mark, hav och snö
  sst:    { g: "Mark, hav och snö", namn: "Havsytans temperatur", var: "SFX_SST", niv: 0, enh: "°C", klass: [-1, 0, 2, 4, 6, 8, 10, 12, 15, 20], pal: PAL_TEMP, konv: K_, iso: [0, 5, 10] },
  sjo:    { g: "Mark, hav och snö", namn: "Temperatur i sjöar", var: "SFX_TS_WATER", niv: null, enh: "°C", klass: [-1, 0, 2, 4, 6, 8, 10, 12, 15, 20], pal: PAL_TEMP, konv: K_, iso: [0, 4] },
  is:     { g: "Mark, hav och snö", namn: "Havsis (andel)", var: "SFX_SIC", niv: 0, enh: "%", klass: [10, 30, 50, 70, 90], pal: PAL_MOLN, konv: v => v > 1.5 ? v : v * 100, iso: [50] },
  sjois:  { g: "Mark, hav och snö", namn: "Istjocklek i sjöar", var: "SFX_H_ICE", niv: null, enh: "cm", klass: [1, 5, 10, 20, 40], pal: PAL_MOLN, konv: v => v * 100, iso: [10] },
  snodj:  { g: "Mark, hav och snö", namn: "Snötäcke (vattenvärde)", var: "liquid_water_content_of_surface_snow", enh: "mm", klass: [1, 5, 10, 25, 50, 100, 200], konv: v => v, iso: [5, 50] },
  vag:    { g: "Mark, hav och snö", namn: "Vägbanans vattenförråd (modell)", var: "SFX_WS_ROAD", niv: null, enh: "", klass: [0.01, 0.1, 0.3, 1], konv: v => v, iso: [0.1] },
  // Strålning
  sol:    { g: "Strålning", namn: "Solinstrålning vid marken", var: "surface_downwelling_shortwave_flux_in_air", enh: "W/m²", klass: [50, 100, 200, 300, 400, 600], konv: v => v, iso: [200] },
  lw:     { g: "Strålning", namn: "Långvågig instrålning vid marken", var: "surface_downwelling_longwave_flux_in_air", enh: "W/m²", klass: [200, 240, 270, 300, 330, 360], konv: v => v, iso: [270] },
  olr:    { g: "Strålning", namn: "Utgående långvågig (som IR-satellit: lågt = höga kalla moln)", var: "toa_outgoing_longwave_flux", enh: "W/m²", klass: [240, 220, 200, 180, 160, 140], lagre: true, pal: PAL_MOLN.concat(["#1e293b"]), konv: v => v, iso: [180] },
};
const M0_S = 2;   // var 2:a ruta (5 km)
let M0F = { v: M0P[lasa("mt:m0Param")] ? lasa("mt:m0Param") : "nb", v2: M0P[lasa("mt:m0Linje")] || lasa("mt:m0Linje") === "=" ? lasa("mt:m0Linje") : "", t: null, data: null, data2: null, o: null,
            nyckel: "", nyckel2: "", hamtar: 0, dtg: null, nt: 0, t0: null, tryck: null };
const m0Cache = new Map();
// 30/11: molnbas foljer den valbara skalan (basSkala i sannolikhet.js) - nedre granser stigande, inte "lagre"
function m0BasSkala() { if (typeof basSkala !== "function") return; const sk = basSkala(), pa = M0P.bas;
  pa.klass = [0, ...sk.gr.slice(0, -1)]; pa.pal = sk.f; pa.lagre = false; }
m0BasSkala();
const m0Farger = v => { const p = M0P[v].pal || PAL_SEK; return p.slice(Math.max(0, p.length - M0P[v].klass.length)); };

function m0Omrade() {   // hela den forhamtade rutan (samma som Favoriter), var 5 km; annars mitten av modellomradet
  const B = typeof SVIDX !== "undefined" && SVIDX && SVIDX.y0 !== undefined ? SVIDX : { y0: 0, y1: 856, x0: 280, x1: 800 };
  const s = M0_S, y1 = B.y0 + Math.floor((B.y1 - B.y0) / s) * s, x1 = B.x0 + Math.floor((B.x1 - B.x0) / s) * s;
  return { y0: B.y0, y1, x0: B.x0, x1, s, ny: (y1 - B.y0) / s + 1, nx: (x1 - B.x0) / s + 1 };
}
// 22/11: tid och parameter uppe till vanster i kartan (som i Sannolikhet)
function m0KartTid() {
  if (typeof m0AckVisa === "function") setTimeout(m0AckVisa, 0);
  const e = $("kartTidM0"); if (!e) return; e.textContent = "";
  if (!M0F.t0) return;
  const d = new Date(M0F.t0 + M0F.t * 3600e3); e.textContent = VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCHours()) + "Z (+" + M0F.t + ")";
  const sm = document.createElement("small"), P1 = M0P[M0F.v], P2 = M0F.v2 && M0P[m0Lv()];
  sm.textContent = (P1 ? P1.namn + (P1.diff && M0_ACK > 1 ? ", " + M0_ACK + " h" : "") : "") + (P2 ? " · linjer: " + P2.namn : "") + " · MEPS MBR0" + (M0F.dtg ? " · körning " + String(M0F.dtg).slice(9, 12) : "");
  e.appendChild(sm);
  // 7/12 (Jakob: "panelen ändrar inget"): syns i kartrutan när ett nytt fält hämtas från met.no (inget förhämtat här)
  if (M0F.laddar) { const h = document.createElement("small"); h.className = "m0Laddar"; h.textContent = M0F.laddar; e.appendChild(h); }
}
function m0TidText(t) { if (!M0F.t0) return "+" + t; const d = new Date(M0F.t0 + t * 3600e3); return VECKODAG[d.getUTCDay()] + " " + p2(d.getUTCDate()) + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z (+" + t + ")"; }
const m0Status = t => { $("m0Status").textContent = t || ""; };

// Senaste kompletta det-korningen (samma sok som tid-hojd) + tryckytornas varden (en gang)
async function m0Korning() {
  if (M0F.dtg && Date.now() - (M0F.koll || 0) < 10 * 60e3) return true;
  m0Status("Letar senaste körningen …");
  const vald = $("korning") && $("korning").value !== "senaste" ? $("korning").value : null;
  let k = null;
  if (vald) { const n = await antalTider(vald); if (n) k = { dtg: vald, nt: n }; }
  if (!k) k = await sokKorning();
  if (!k) { m0Status("Hittade ingen komplett körning."); return false; }
  if (k.dtg !== M0F.dtg) { const gT0 = M0F.t0, gT = M0F.t;
    M0F.dtg = k.dtg; M0F.nt = k.nt; M0F.t0 = dtgDatum(k.dtg).getTime(); M0F.data = M0F.data2 = null; M0F.nyckel = M0F.nyckel2 = ""; M0F.tryck = null;
    if (gT0 && gT !== null) M0F.t = Math.max(0, Math.min(M0F.nt - 1, Math.round((gT0 + gT * 3600e3 - M0F.t0) / 3600e3))); }   // 5/12: samma giltiga tid vid körningsbyte
  M0F.koll = Date.now();
  if (!M0F.tryck) { try { const r = await hamta(BAS + FIL(M0F.dtg) + ".ascii?pressure"); if (r.st === 200) { const d = tolka(r.txt); M0F.tryck = d.pressure || null; } } catch (e) {} }
  if (M0F.t === null) M0F.t = Math.max(0, Math.min(M0F.nt - 1, Math.round((Date.now() - M0F.t0) / 3600e3)));
  return true;
}
function m0NivIndex(pa) {
  if (pa.niv === null) return null;
  if (typeof pa.niv === "string" && pa.niv[0] === "p") {   // tryckyta: index ur korningens tryckvarden (hPa eller Pa)
    const mal = +pa.niv.slice(1), T = M0F.tryck; if (!T) return -1;
    let b = -1, bd = Infinity; T.forEach((p, i) => { const h = p > 2000 ? p / 100 : p, d = Math.abs(h - mal); if (d < bd) { bd = d; b = i; } }); return bd < 5 ? b : -1;
  }
  return pa.niv === undefined ? 0 : pa.niv;
}
// 5/12 (Jakob "Kör"): ACKUMULERAT 3/6/12/24 h för nederbörd, regn, snö och graupel - bara två fält (början och slutet).
// Skalorna byts till summa-klasser, enheten blir mm/Nh. Vid t < N räknas från +0.
let M0_ACK = [1, 3, 6, 12, 24].includes(+lasa("mt:m0Ack")) ? +lasa("mt:m0Ack") : 1;
const M0_ACKKLASS = { 3: [0.2, 0.5, 1, 2, 5, 10], 6: [0.5, 1, 2, 5, 10, 20], 12: [0.5, 1, 2, 5, 10, 20, 40], 24: [1, 2, 5, 10, 20, 40, 60] };
function m0AckSatt() {
  for (const k in M0P) { const pa = M0P[k]; if (!pa.diff || pa.auto) continue; if (!pa.klass0) { pa.klass0 = pa.klass; pa.iso0 = pa.iso; }
    pa.klass = M0_ACK === 1 ? pa.klass0 : k === "graupel" ? pa.klass0.map(x => +(x * Math.sqrt(M0_ACK)).toFixed(2)) : M0_ACKKLASS[M0_ACK];
    pa.iso = M0_ACK === 1 ? pa.iso0 : [pa.klass[1], pa.klass[3]].filter(x => x !== undefined);
    pa.enh = M0_ACK === 1 ? "mm/h" : "mm/" + M0_ACK + "h"; }
}
m0AckSatt();
// Ett falt for en timme: Float32Array i visningsenheten
// 30/11: hela modellomradet var 5 km (for falt med hela: true, t.ex. isbildningen)
function m0Hela() { const s = M0_S, y1 = Math.floor((KY - 1) / s) * s, x1 = Math.floor((KX - 1) / s) * s; return { y0: 0, y1, x0: 0, x1, s, ny: y1 / s + 1, nx: x1 / s + 1 }; }
async function m0Falt(v, t, oo) {   // 10/12 kväll: oo = eget område (Favoriters Detalj här)
  const pa = M0P[v], o = pa.hela ? m0Hela() : oo || m0Omrade(), nyckel = [M0F.dtg, v + (pa.diff && M0_ACK > 1 ? "@" + M0_ACK : ""), t, o.y0, o.y1, o.x0, o.x1].join(":");
  if (m0Cache.has(nyckel)) return { d: m0Cache.get(nyckel), o, nyckel };
  const ni = m0NivIndex(pa); if (ni === -1) throw new Error("tryckytan finns inte");
  const rum = (ni === null ? "" : "[" + ni + "]") + "[" + o.y0 + ":" + o.s + ":" + o.y1 + "][" + o.x0 + ":" + o.s + ":" + o.x1 + "]", n = o.ny * o.nx;
  const hamtaVar = async (vn, ta, tb, st = 1) => {   // binart (.dods), annars text. st = steg (5/12: ackumulerat = bara ta och tb)
    if (tb <= ta) st = 1; else if ((tb - ta) % st) st = 1;
    const fraga = enc(vn + "[" + ta + ":" + st + ":" + tb + "]" + rum);
    let res = await hamta(BAS + FIL(M0F.dtg) + ".dods?" + fraga, true, true), raa = null;
    if (res.st === 200 && res.buf && typeof lasDods === "function") raa = lasDods(res.buf, n * ((tb - ta) / st + 1));
    if (!raa) { res = await hamta(BAS + FIL(M0F.dtg) + ".ascii?" + fraga); if (res.st !== 200) throw new Error("svar " + res.st); raa = tolka(res.txt)[vn]; }
    if (!raa || raa.length < n) throw new Error("oväntat svar"); return raa;
  };
  const d = new Float32Array(n);
  if (pa.typ === "isb") {   // ett hamtpass ger bade isbildningen och nivan - bada sparas
    const fl = new Float32Array(n); await m0Isbildning(o, t, d, fl);
    const nk = v2 => [M0F.dtg, v2, t, o.y0, o.y1, o.x0, o.x1].join(":"); m0Cache.set(nk("isb"), d); m0Cache.set(nk("isbFL"), fl);
    return { d: v === "isbFL" ? fl : d, o, nyckel }; }
  if (pa.diff) {   // ackumulerat -> mangd senaste timmen
    const ta = Math.max(0, t - M0_ACK), raa = await hamtaVar(pa.var, ta, t, Math.max(1, t - ta)), sist = raa.length - n;
    for (let i = 0; i < n; i++) { const a = raa[i], b = raa[sist + i]; d[i] = t === 0 ? 0 : isFinite(a) && isFinite(b) ? Math.max(0, pa.konv(b - a)) : NaN; }
  } else if (Array.isArray(pa.var)) {
    const L = []; for (const vn of pa.var) L.push(await hamtaVar(vn, t, t));
    for (let i = 0; i < n; i++) {
      if (pa.typ === "dagg") d[i] = daggpunkt(L[0][i] - 273.15, L[1][i] > 1.5 ? L[1][i] : L[1][i] * 100);
      else if (pa.typ === "rimfrost") d[i] = (L[0][i] - 273.15) - daggpunkt(L[1][i] - 273.15, L[2][i] > 1.5 ? L[2][i] : L[2][i] * 100);
      else d[i] = isFinite(L[0][i]) && isFinite(L[1][i]) ? pa.konv(Math.hypot(L[0][i], L[1][i])) : NaN;
    }
  } else { const raa = await hamtaVar(pa.var, t, t); for (let i = 0; i < n; i++) d[i] = isFinite(raa[i]) ? pa.konv(raa[i]) : NaN; }
  m0Cache.set(nyckel, d); if (m0Cache.size > 60) m0Cache.delete(m0Cache.keys().next().value);
  return { d, o, nyckel };
}

// ---------------------------------------------------------------------------------------------------------
// ISBILDNING (NYTT 26/11) - egen tolkning av samma princip som AROME-isbildningen (Makkonens modell), for jamforelse.
// Per modellniva (ca 400 hPa och nedat) dar -40 < T < 0 °C och det finns molnvatten:
//   w   = molnvatten (kg/m3) = blandningsforhallande * luftens densitet
//   v   = 92 m/s (relativ hastighet luft-flygplan, fast), D = 0,15 m (standardcylinder), isdensitet 400 kg/m3
//   MVD = droppdiameter ur w med antaget droppantal N = 30 per cm3 (15/12, var 100) (ANTAGANDE - SMHI:s empiriska samband ar okant)
//   a1  = kollisionseffektivitet enligt Finstad m.fl. (1988) ur Stokes tal K och Langmuirs phi
//   a2  = 1;  a3 = ur varmebalansen vid 0 °C-yta (Makkonen 2000): fryser allt -> 1, annars andelen som hinner frysa
//   istillvaxt (cm/h) = a1*a2*a3*w*v / (pi * rho_is)   (jamn tillvaxt runt cylindern)
// Kartan visar hogsta vardet i kolumnen. Hamtas var 10 km (fyra 5 km-rutor far samma varde) for att halla nere mangden.
// 15/12 (Jakob "kör"): droppantal 30/cm3 (var 100) - jämfört privat med tre referensbilder (30/11 12Z, 2/12 18Z, 15/12 06Z):
// med 100 blev vi ungefär en klass för svaga (deras måttliga = vår lätta). Regnvatten provat - ger ingen skillnad (regn under 0 °C
// är sällsynt) och skulle kosta ett fält till hos thredds, så det tas inte med.
const ISB = { v: 92, D: 0.15, rhoIs: 400, N: 30e6, ptopp: 400e2, s: 2, spar: 0.15 };   // 30/11: spar fran 0,15 cm/h (var 0,05)
const isbFL = p => (1 - Math.pow(p / 101325, 0.190284)) * 145366.45 / 100;   // tryckhojd (standardatmosfar) -> flygniva
function isbHastighet(T, p, q) {   // T (K), p (Pa), q molnvatten (kg/kg) -> cm/h
  if (!(q > 1e-6) || !(T < 273.15) || T < 233.15) return 0;
  const rho = p / (287.05 * T), w = q * rho, v = ISB.v, D = ISB.D;   // w kg/m3
  const d = Math.cbrt(6 * w / (Math.PI * 1000 * ISB.N));                // droppdiameter (m)
  const mu = 1.458e-6 * Math.pow(T, 1.5) / (T + 110.4);                 // luftens viskositet (Sutherland)
  const K = 1000 * d * d * v / (9 * mu * D), Re = rho * v * d / mu, phi = Re * Re / K;
  if (!(K > 0.17)) return 0;                                            // sma droppar foljer stromningen runt cylindern
  const A = 1.066 * Math.pow(K, -0.00616) * Math.exp(-1.103 * Math.pow(K, -0.688)), B = 3.641 * Math.pow(K, -0.498) * Math.exp(-1.497 * Math.pow(K, -0.694));
  const C = 0.00637 * Math.pow(Math.max(phi - 100, 0), 0.381), a1 = Math.max(0, Math.min(1, A - 0.028 - C * (B - 0.0454)));
  const F = a1 * w * v;                                                 // vatteninflode kg/m2/s
  if (!(F > 0)) return 0;
  // varmebalans (Makkonen 2000) med ytan vid 0 °C: fryser allt om varmen kan foras bort, annars vatten rinner av
  const ReD = rho * v * D / mu, h = 0.032 * Math.pow(ReD, 0.85) * 0.024 / D, Tc = T - 273.15, cp = 1005;
  const esw = t => 6.112 * Math.exp(17.62 * t / (243.12 + t)) * 100;  // Pa over vatten
  const Qv = h * 0.79 * v * v / (2 * cp);                               // friktionsuppvarmning
  const Qc = h * (0 - Tc), Qe = h * 0.622 * 2.501e6 * (esw(0) - esw(Tc)) / (cp * p), Ql = F * 4218 * (0 - Tc), Qs = 4 * 5.67e-8 * Math.pow(273.15, 3) * (0 - Tc);
  const a3 = Math.max(0, Math.min(1, (Qc + Qe + Ql + Qs - Qv) / (F * 3.337e5)));
  return a1 * a3 * w * v / (Math.PI * ISB.rhoIs) * 100 * 3600;
}
async function m0Isbildning(o, t, d, fl) {
  const ab = await expAB(), s = o.s * ISB.s, nyC = Math.floor((o.y1 - o.y0) / s) + 1, nxC = Math.floor((o.x1 - o.x0) / s) + 1, nC = nyC * nxC;
  let kTop = 0; for (let k = 0; k < ab.ap.length; k++) if (ab.ap[k] + ab.b[k] * 101325 >= ISB.ptopp) { kTop = Math.max(0, k - 1); break; }
  const yx = "[" + o.y0 + ":" + s + ":" + (o.y0 + (nyC - 1) * s) + "][" + o.x0 + ":" + s + ":" + (o.x0 + (nxC - 1) * s) + "]";
  // nivaerna i tre bitar parallellt (thredds ar langsamt pa stora 3D-utsnitt)
  const bitar = [], kSist = EXP_NIV - 1, steg = Math.ceil((kSist - kTop + 1) / 3); for (let a = kTop; a <= kSist; a += steg) bitar.push([a, Math.min(kSist, a + steg - 1)]);
  let klara = 0; m0Status("Isbildning: hämtar temperatur och molnvatten på modellnivåerna (0/" + bitar.length + ") …");
  const hamtaBit = async ([a, b]) => { const rum = "[" + t + ":1:" + t + "][" + a + ":1:" + b + "]" + yx, nn = (b - a + 1) * nC;
    const [T, q] = await Promise.all([expVar("air_temperature_ml", rum, nn), expVar("mass_fraction_of_cloud_condensed_water_in_air_ml", rum, nn)]);
    m0Status("Isbildning: hämtar temperatur och molnvatten på modellnivåerna (" + (++klara) + "/" + bitar.length + ") …"); return { a, b, T, q }; };
  const [ps, ...B] = await Promise.all([expVar("surface_air_pressure", "[" + t + ":1:" + t + "][0]" + yx, nC), ...bitar.map(hamtaBit)]);
  const mx = new Float32Array(nC), mf = new Float32Array(nC).fill(NaN);
  for (const bit of B) for (let k = bit.a; k <= bit.b; k++) { const j0 = (k - bit.a) * nC;
    for (let i = 0; i < nC; i++) { const pk = ab.ap[k] + ab.b[k] * ps[i], r = isbHastighet(bit.T[j0 + i], pk, bit.q[j0 + i]); if (r > mx[i]) { mx[i] = r; mf[i] = isbFL(pk); } } }
  for (let i = 0; i < nC; i++) if (!(mx[i] >= ISB.spar)) mf[i] = NaN;
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const cy = Math.min(nyC - 1, Math.round(y / ISB.s)), cx = Math.min(nxC - 1, Math.round(x / ISB.s)), j = cy * nxC + cx; d[y * o.nx + x] = mx[j]; if (fl) fl[y * o.nx + x] = mf[j]; }
  let hogst = 0; for (const r of mx) if (r > hogst) hogst = r;
  m0Status("Isbildning (BETA) klar (hela modellområdet, nivå " + kTop + "–64, var 10 km, spår från 0,15 cm/h): högst " + hogst.toFixed(1).replace(".", ",") + " cm/h. Egen beräkning (Makkonen) – antaget droppantal 30/cm³, kan avvika från SMHI.");
}

async function m0Uppdatera() {
  const fo = typeof favOvrPa === "function" && favOvrPa();   // 10/12 kväll: Övriga fält i Favoriter
  if (lage !== "m0" && !fo) return;
  $("m0Param").value = M0F.v; $("m0Linjer").value = M0F.v2;
  // 31/12 (rapport 52): rubriken byter fält direkt och visar att något händer medan körningen letas (kan ta 10+ s)
  M0F.laddar = "letar körning …"; m0KartTid();
  if (!await m0Korning()) { M0F.laddar = ""; m0KartTid(); return; }
  if (fo && /^Letar körning/.test(($("pStatus") || {}).textContent || "")) status("");   // sokKorning:s text ska inte stå kvar
  if (fo && FOVR.giltig && M0F.t0) M0F.t = Math.round((FOVR.giltig - M0F.t0) / 3600e3);   // Favoriters tid (Till)
  M0F.t = Math.max(0, Math.min(M0F.nt - 1, M0F.t)); $("m0Tid").textContent = m0TidText(M0F.t); m0KartTid(); $("m0Reglage").max = M0F.nt - 1; $("m0Reglage").value = M0F.t;
  $("m0Korn").textContent = reservText("m0", M0F.dtg) + M0F.dtg + " (MEPS medlem 0, det-körningen)";
  m0Forklaring();
  const t = M0F.t, hamtnr = ++M0F.hamtar;
  m0Status("Hämtar " + M0P[M0F.v].namn.toLowerCase() + (M0F.v2 && M0F.v2 !== "=" ? " och " + M0P[M0F.v2].namn.toLowerCase() : "") + " …");
  M0F.laddar = "hämtar " + M0P[M0F.v].namn.split(" (")[0].toLowerCase() + " från met.no …"; m0KartTid();
  const segt = setTimeout(() => { if (hamtnr === M0F.hamtar && M0F.laddar) { M0F.laddar = "met.no (thredds) svarar långsamt – väntar …"; m0KartTid(); } }, 12000);
  const klar = () => { clearTimeout(segt); if (hamtnr === M0F.hamtar) { M0F.laddar = ""; m0KartTid(); } };
  try {
    const a = await m0Falt(M0F.v, t); if (hamtnr !== M0F.hamtar) return; M0F.okDtg = M0F.dtg;
    M0F.data = a.d; M0F.o = a.o; M0F.nyckel = a.nyckel; m0Rita();
    if (M0F.v2 === "=") { M0F.data2 = M0F.data; M0F.nyckel2 = M0F.nyckel; }
    else if (M0F.v2) { const b = await m0Falt(M0F.v2, t); if (hamtnr !== M0F.hamtar) return; M0F.data2 = b.d; M0F.nyckel2 = b.nyckel; } else M0F.data2 = null;
    M0F.det = null;   // 10/12 kväll: Detalj här i Favoriter - samma fält i 2,5 km ovanpå
    if (fo && FOVR.detalj && !M0P[M0F.v].hela) { m0Rita(); M0F.laddar = "hämtar detaljen (2,5 km) …"; m0KartTid();
      const a2 = await m0Falt(M0F.v, t, FOVR.detalj); if (hamtnr !== M0F.hamtar) return;
      const d2 = M0F.v2 === "=" ? a2.d : M0F.v2 ? (await m0Falt(M0F.v2, t, FOVR.detalj)).d : null; if (hamtnr !== M0F.hamtar) return;
      M0F.det = { o: a2.o, d: a2.d, d2 }; }
    m0Rita(); m0Status(""); klar();
    // nasta timme i forvag (sa att stegning gar fort)
    if (t + 1 < M0F.nt) setTimeout(() => { if (hamtnr === M0F.hamtar) { m0Falt(M0F.v, t + 1).catch(() => {}); if (M0F.v2 && M0F.v2 !== "=") m0Falt(M0F.v2, t + 1).catch(() => {}); } }, 300);
  } catch (e) { klar(); if (hamtnr !== M0F.hamtar) return;
    // 5/12: reservkörning - senaste valt och inget fält har kommit från den här körningen -> närmast äldre
    const sen = !$("korning") || $("korning").value === "senaste";
    if (sen && M0F.okDtg !== M0F.dtg && M0F.dtg && !arTrasig(M0F.dtg)) { const d = M0F.dtg;
      reservNotera("m0", d, () => { if (lage === "m0") { M0F.koll = 0; m0Uppdatera(); } });
      try { if (lasa("mt:senast") === d) localStorage.removeItem("mt:senast"); } catch (e2) {}
      m0Status("Körningen " + kortDtg(d) + " svarar inte (" + e.message + ") – tar närmast äldre …"); M0F.koll = 0; setTimeout(m0Uppdatera, 0); return; }
    m0Status("Kunde inte hämta (" + e.message + ")."); }
}
// 1/12: molnbas över havet (MSL) = bas + modellens markhöjd (terrang.js), om valt i förklaringen
function m0Visdata() {
  const d = M0F.data, o = M0F.o; if (!d || !o || M0F.v !== "bas" || typeof basMsl === "undefined" || !basMsl || !TERR.h) return d;
  if (M0F.mslAv === d) return M0F.msl;
  const u = new Float32Array(d.length);
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const i = y * o.nx + x, th = terrH(o.x0 + x * o.s, o.y0 + y * o.s); u[i] = isFinite(d[i]) && isFinite(th) ? d[i] + th * 3.28084 : NaN; }
  M0F.mslAv = d; M0F.msl = u; return u;
}
// 10/12 kväll: ett lager (färg + linjer) - översikten och Favoriters detaljruta ritas likadant
function m0RitaLager(g, o, d, data2, utom, alfa = 210) {
  const pa = M0P[M0F.v], K = pa.klass, F = m0Farger(M0F.v).map(c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny;
  const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data, stigande = K[K.length - 1] > K[0];
  for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
    const w = d[y * o.nx + x]; if (!isFinite(w)) continue; let k = -1;
    for (let i = 0; i < K.length; i++) if (pa.lagre ? w < K[i] : w >= K[i]) k = i;
    if (k < 0) { if ((pa.pal === PAL_TEMP || pa.pal === PAL_TEMP1) && w < K[0]) k = 0; else continue; }
    const i = ((o.ny - 1 - y) * o.nx + x) * 4; px[i] = F[k][0]; px[i + 1] = F[k][1]; px[i + 2] = F[k][2]; px[i + 3] = alfa;
  }
  cx.putImageData(img, 0, 0);
  g.appendChild(el("image", { href: skarpaRutor(cv), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s,
    preserveAspectRatio: "none", style: "image-rendering:pixelated;image-rendering:crisp-edges" }));
  // isolinjer fran det andra faltet
  if (M0F.v2 && data2) {
    const lv = m0Lv(), p2_ = M0P[lv], f2 = data2, oo = { ...o, ny: o.ny, nx: o.nx };
    let nivaer;
    if (p2_.isoSteg) { let mn = Infinity, mx = -Infinity; for (const w of f2) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
      nivaer = []; for (let v = Math.ceil(mn / p2_.isoSteg) * p2_.isoSteg; v <= mx; v += p2_.isoSteg) nivaer.push(v); }
    else nivaer = m0IsoVal(lv).slice().sort((a, b) => a - b);
    const tr = m0TrVal(lv);
    nivaer.forEach((nv, i) => {
      if (tr.includes(nv)) return;   // ritas som egen linje nedan
      const dd = isoSegment(f2, oo, nv, ISO_SAKNAS[lv], utom); if (!dd) return;
      const st = p2_.isoSteg ? { streck: "", bredd: 1.4 } : ISO_STIL[isoStilIndex(i, nivaer.length)];
      g.appendChild(el("path", { d: dd, fill: "none", stroke: c_isoKant(), "stroke-width": st.bredd + 2.6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.85 }));
      g.appendChild(el("path", { d: dd, fill: "none", stroke: c_iso(), "stroke-width": st.bredd + 0.2, "stroke-dasharray": st.streck, "vector-effect": "non-scaling-stroke", "stroke-linecap": st.streck ? "butt" : "round" }));
      isoEtiketter(g, dd, String(nv).replace(".", ","));
    });
    for (const nv of tr) {   // egna troskellinjer - linje 1 magenta, linje 2 turkos (23/11), tjockare
      const dd = isoSegment(f2, oo, nv, ISO_SAKNAS[lv], utom); if (!dd) continue;
      g.appendChild(el("path", { d: dd, fill: "none", stroke: "#ffffff", "stroke-width": 6, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.9 }));
      g.appendChild(el("path", { d: dd, fill: "none", stroke: m0TrFarg(lv, nv), "stroke-width": 3, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" }));
      isoEtiketter(g, dd, String(nv).replace(".", ","));
    }
  }
}
function m0Rita() {
  if (typeof VV !== "undefined" && VV.pa && VV.par === "jmf" && typeof vvRita === "function") setTimeout(vvRita, 0);   // 23/11: VViS − modell foljer faltet
  const g = $("kM0"); g.textContent = ""; const o = M0F.o, d = m0Visdata(); if ((lage !== "m0" && !(typeof favOvrPa === "function" && favOvrPa())) || !o || !d) return;
  { const p0 = M0P[M0F.v]; if (p0.auto && typeof m0AutoKlass === "function") { const nk = m0AutoKlass(d); if (nk.join() !== p0.klass.join()) { p0.klass = nk; setTimeout(m0Forklaring, 0); } } }   // 9/12: alla fält - automatisk skala
  const det = M0F.det && (typeof favOvrPa === "function" && favOvrPa()) ? M0F.det : null;
  m0RitaLager(g, o, d, M0F.data2, det ? [det.o] : null);
  if (det) { m0RitaLager(g, det.o, det.d, det.d2, null, 255);
    g.appendChild(el("rect", { x: det.o.x0 - 0.5, y: KY - 1 - det.o.y1 - 0.5, width: det.o.nx, height: det.o.ny, fill: "none", stroke: "#111827", "stroke-width": 1.5, "stroke-dasharray": "6 3", "vector-effect": "non-scaling-stroke" })); }
  g.appendChild(el("rect", { x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, fill: "none", stroke: "var(--dim)", "stroke-width": 1, "stroke-dasharray": "4 3", "vector-effect": "non-scaling-stroke" }));
  if (typeof ritaSiffror === "function") setTimeout(ritaSiffror, 0);
}
function m0Forklaring() {
  const f = $("m0Forkl"), pa = M0P[M0F.v], fa = m0Farger(M0F.v); f.textContent = "";
  if (M0F.v === "bas" && typeof basForklaring === "function") basForklaring(f, () => { m0Rita(); m0Forklaring(); }, true);
  else if (pa.etik) pa.klass.forEach((k, i) => { const sp = document.createElement("span"), ii = document.createElement("i"); ii.style.background = fa[i]; sp.append(ii, pa.etik[i]); f.appendChild(sp); });
  else
  pa.klass.forEach((k, i) => { const sp = document.createElement("span"), ii = document.createElement("i"); ii.style.background = fa[i];
    sp.append(ii, pa.tat && k % pa.tat ? "" : (pa.lagre ? "< " : "≥ ") + k.toLocaleString("sv-SE") + (pa.enh ? " " + pa.enh : "")); if (pa.tat) sp.className = "tat"; f.appendChild(sp); });
  if (M0F.v2) { const lv = m0Lv(), P2 = M0P[lv], sp = document.createElement("span"); sp.textContent = "Linjer: " + P2.namn.toLowerCase() + (P2.enh ? " (" + P2.enh + ")" : ""); f.appendChild(sp);
    const prov = (farg, bredd, streck, text) => { const s2 = document.createElement("span"), sv = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      sv.setAttribute("width", 26); sv.setAttribute("height", 10); sv.style.verticalAlign = "middle"; sv.style.marginRight = "4px";
      const l = document.createElementNS("http://www.w3.org/2000/svg", "line"); for (const [k, w] of Object.entries({ x1: 1, x2: 25, y1: 5, y2: 5, stroke: farg, "stroke-width": bredd })) l.setAttribute(k, w);
      if (streck) l.setAttribute("stroke-dasharray", streck); sv.append(l); s2.append(sv, text); f.appendChild(s2); };
    // 23/11: de tanda standardlinjerna syns ocksa i forklaringen (samma streck/tjocklek som pa kartan)
    const tr = m0TrVal(lv);
    if (!P2.isoSteg) { const niv = m0IsoVal(lv).slice().sort((a, b) => a - b);
      niv.forEach((nv, i) => { if (tr.includes(nv)) return; const st = ISO_STIL[isoStilIndex(i, niv.length)];
        prov(c_iso(), st.bredd + 0.2, st.streck, String(nv).replace(".", ",") + (P2.enh ? " " + P2.enh : "")); }); }
    for (const nv of tr) prov(m0TrFarg(lv, nv), 3, "", "egen " + String(nv).replace(".", ",") + (P2.enh ? " " + P2.enh : "")); }
  m0IsoRad();
}
// knapparna for standardlinjerna och rutorna for egna linjer (under "Linjer ovanpa")
function m0IsoRad() {
  const rad = $("m0IsoRad"), ch = $("m0IsoChips"); if (!rad || !ch) return;
  const lv = M0F.v2 ? m0Lv() : ""; rad.hidden = !lv; if (!lv) return;
  const pa = M0P[lv], kand = m0IsoKand(lv), val = m0IsoVal(lv); ch.textContent = "";
  if (!kand.length) { const sp = document.createElement("span"); sp.className = "dim"; sp.textContent = pa.isoSteg ? "var " + pa.isoSteg + " " + pa.enh + " (automatiskt)" : "–"; ch.appendChild(sp); }
  for (const x of kand) { const b = document.createElement("button"); b.className = "sek liten"; b.textContent = String(x).replace(".", ",");
    b.setAttribute("aria-pressed", String(val.includes(x)));
    b.addEventListener("click", () => { const nu = m0IsoVal(lv), i = nu.indexOf(x); if (i >= 0) nu.splice(i, 1); else nu.push(x);
      lagra("mt:m0Iso:" + lv, JSON.stringify(nu)); m0IsoRad(); m0Rita(); m0Forklaring(); });
    ch.appendChild(b); }
  const tr = m0TrVal(lv); $("m0Tr1").value = tr[0] !== undefined ? String(tr[0]).replace(".", ",") : ""; $("m0Tr2").value = tr[1] !== undefined ? String(tr[1]).replace(".", ",") : "";
  $("m0TrEnh").textContent = pa.enh || "";
  m0TrRutor();
}
// 23/11: rutan for egen linje 1/2 far samma farg som linjen pa kartan (ram + text)
function m0TrRutor() { ["m0Tr1", "m0Tr2"].forEach((id, i) => { const r = $(id); if (!r) return; r.style.borderColor = M0_TR_FARGER[i];
  r.style.borderWidth = "2px"; r.style.color = M0_TR_FARGER[i]; r.style.fontWeight = "600"; }); }
function m0Tips(e) {
  const o = M0F.o, d = M0F.data; if (!o || !d) return false;
  const p = kartPunkt(e), fy = KY - 1 - p.y, y = Math.round((fy - o.y0) / o.s), x = Math.round((p.x - o.x0) / o.s);
  if (y < 0 || y >= o.ny || x < 0 || x >= o.nx) return false;
  const fmt = (w, pa) => isFinite(w) && pa.etik ? pa.etik[w] || String(w) : isFinite(w) ? (pa.enh === "ft" || pa.enh === "m" || pa.enh === "FL" || Math.abs(w) >= 100 ? Math.round(w) : w.toFixed(1).replace(".", ",")) + (pa.enh ? " " + pa.enh : "") : "–";
  const i = y * o.nx + x, pa = M0P[M0F.v];
  let t = pa.namn + ": " + (isFinite(d[i]) ? fmt(d[i], pa) : M0F.v === "bas" ? "inga moln" : M0F.v === "ptyp" ? "ingen nederbörd" : "–");
  if (M0F.v === "bas" && isFinite(d[i]) && typeof terrH === "function") { const th = terrH(o.x0 + x * o.s, o.y0 + y * o.s); if (isFinite(th)) t += " över marken = " + Math.round(d[i] + th * 3.28084) + " ft över havet (modellens mark " + th + " m)"; }   // 1/12
  if (M0F.v === "isb") { const f = m0Cache.get([M0F.dtg, "isbFL", M0F.t, o.y0, o.y1, o.x0, o.x1].join(":")); if (f && isFinite(f[i])) t += " på FL" + p3(Math.round(f[i] / 5) * 5); }
  if (M0F.v2 && M0F.v2 !== "=" && M0F.data2) t += "\n" + M0P[M0F.v2].namn + ": " + fmt(M0F.data2[i], M0P[M0F.v2]);
  const ll = franRuta(o.x0 + x * o.s, o.y0 + y * o.s);
  visaKTips(t + "\nMedlem 0, " + m0TidText(M0F.t) + "\n" + ll.lat.toFixed(2) + "N " + ll.lon.toFixed(2) + "E", e.clientX + 14, e.clientY + 14);
  return true;
}
function m0Stega(d) { if (M0F.t === null) return; M0F.t = Math.max(0, Math.min(M0F.nt - 1, M0F.t + d)); m0Uppdatera(); }
function m0In() { m0Uppdatera(); }

function m0AckVisa() { const e = $("m0AckFalt"); if (!e) return; const pa = M0P[M0F.v], pb = M0P[M0F.v2]; e.hidden = !((pa && pa.diff) || (pb && pb.diff));
  const i = $("m0AckInfo"); if (i) i.textContent = M0_ACK > 1 && M0F.t0 && M0F.t !== null ? "summa " + p2(new Date(M0F.t0 + Math.max(0, M0F.t - M0_ACK) * 3600e3).getUTCHours()) + "–" + p2(new Date(M0F.t0 + M0F.t * 3600e3).getUTCHours()) + "Z" + (M0F.t < M0_ACK ? " (från +0)" : "") : ""; }
(function m0Init() {
  const fyll = (sel, medIngen) => { if (medIngen) sel.add(new Option("– inga linjer –", ""));
    const grp = {}; for (const k in M0P) { const g = M0P[k].g; if (!grp[g]) { grp[g] = document.createElement("optgroup"); grp[g].label = g; sel.appendChild(grp[g]); }
      grp[g].appendChild(new Option(M0P[k].namn + (M0P[k].enh ? " (" + M0P[k].enh + ")" : ""), k)); } };
  fyll($("m0Param"), false); fyll($("m0Linjer"), true);
  // 22/11 kvall. 31/12 (rapport 56): .add(opt, 1) pekar på ett alternativ INNE i en optgroup - Safari 17 kastar då
  // NotFoundError och resten av m0Init (bl.a. fältvalets lyssnare) kördes aldrig. Lägg in direkt efter "– inga linjer –".
  { const s0 = $("m0Linjer"), f0 = s0.options[0]; s0.insertBefore(new Option("= samma som fältet", "="), f0 ? f0.nextSibling : s0.firstChild); }
  { let tm = 0; const tr = () => { clearTimeout(tm); tm = setTimeout(() => { const lv = m0Lv(); if (!lv) return;
      const v = [$("m0Tr1").value, $("m0Tr2").value].map(x => x.trim().replace(",", ".")).filter(x => x !== "" && isFinite(parseFloat(x)));
      lagra("mt:m0Tr:" + lv, v.join(";")); m0Rita(); m0Forklaring(); }, 400); };
    $("m0Tr1").addEventListener("input", tr); $("m0Tr2").addEventListener("input", tr); }
  $("m0Param").value = M0F.v; $("m0Linjer").value = M0F.v2;
  $("m0Param").addEventListener("change", () => { M0F.v = $("m0Param").value; lagra("mt:m0Param", M0F.v); try { m0AckVisa(); } catch (e) {} m0Uppdatera(); });
  M0F.lyssnar = true;   // 31/12 (rapport 55): felrapporten visar om fältvalet har sin lyssnare
  if ($("m0Ack")) { $("m0Ack").value = String(M0_ACK); $("m0Ack").addEventListener("change", () => { M0_ACK = +$("m0Ack").value; lagra("mt:m0Ack", String(M0_ACK)); m0AckSatt(); M0F.data = M0F.data2 = null; if (typeof m0Forklaring === "function") m0Forklaring(); m0Uppdatera(); }); m0AckVisa(); }
  $("m0Linjer").addEventListener("change", () => { setTimeout(m0AckVisa, 0); M0F.v2 = $("m0Linjer").value; lagra("mt:m0Linje", M0F.v2); m0Uppdatera(); });
  $("m0Bak").addEventListener("click", () => m0Stega(-1)); $("m0Fram").addEventListener("click", () => m0Stega(1));
  $("m0Nu").addEventListener("click", () => { if (M0F.t0) { M0F.t = Math.round((Date.now() - M0F.t0) / 3600e3); m0Stega(0); } });
  let tim = 0; $("m0Reglage").addEventListener("input", () => { M0F.t = +$("m0Reglage").value; $("m0Tid").textContent = m0TidText(M0F.t); m0KartTid(); clearTimeout(tim); tim = setTimeout(m0Uppdatera, 250); });
  document.addEventListener("keydown", ev => {
    if (lage !== "m0" || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || ""; if (["INPUT", "SELECT", "TEXTAREA"].includes(tag)) return;
    if (ev.key === "ArrowLeft") { ev.preventDefault(); m0Stega(-1); } else if (ev.key === "ArrowRight") { ev.preventDefault(); m0Stega(1); }
  });
  if (lage === "m0") m0Uppdatera();
})();
