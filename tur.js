// tur.js - 19/12 (Jakob): "VISA RUNT" - en guidad tur genom fliken som är öppen (alla flikar, nyckel = flikknappens id). Mörkar sidan, lyser upp en del i taget och
// förklarar den i ett kort (Tillbaka / Nästa, eller Spela = bläddrar själv). Första fliken: Favoriter.
// Fler flikar läggs till i TURER (sel = CSS-väljare för det som lyses upp, null = kort mitt på skärmen).
// Gemensamma steg
const T_KARTA = (txt) => ({ sel: "#karta", rub: "Kartan", txt: txt || "Dra för att flytta, scrolla eller nyp för att zooma. Tangenten 0 = hela området." });
const T_LAGER = { sel: "#kmLager", rub: "Sök, lager och verktyg", txt: "Sök en plats i rutan bredvid. <b>Lager</b> lägger till t.ex. flygplatser, varningar, geodata, kameror, vägväder, blixtar och isobarer – 📌 nålar fast ett lager som egen knapp. <b>Verktyg</b>: rita, mät och bildspel." };
const T_FEL = { sel: "#frKnapp", rub: "Något som inte stämmer?", txt: "Rapportera fel eller skriv en kommentar – det går direkt till JIn. Turen startar du igen med 🧭 Visa runt." };
const TURER = {
  flikF: { namn: "Favoriter", steg: [
    { sel: null, rub: "Favoriter – så funkar sidan", txt: "Här finns det mest använda ur MEPS-ensemblen (30 medlemmar), förhämtat så att det laddas direkt. Turen visar en sak i taget – tryck Nästa, eller Spela så bläddrar den själv." },
    { sel: "#favBy", rub: "Byvind", txt: "Välj vad kartan ska visa: <b>MBR0</b> = huvudkörningen (medlem 0), <b>Ensemble</b> = sannolikheten att byn når tröskeln, <b>Bästa medlem</b> = den medlem som stämt bäst med observationerna i ett område du ritar. Siffrorna (27, 32, 40, 45 kt) är trösklarna." },
    { sel: "#favLinjeRad", rub: "MBR0-linjen", txt: "En blå linje där huvudkörningen når tröskeln, ovanpå ensemblens sannolikhet. Ligger linjen långt från de röda områdena skiljer sig huvudkörningen från ensemblen. Skriv ett eget värde i rutan för att flytta linjen." },
    { sel: "#favSikt", rub: "Sikt och molnbas", txt: "Samma tre val för sikt och molnbas (raden under). Här gäller <b>under</b> tröskeln – sannolikheten för låg sikt eller lågt molntak." },
    { sel: "#favNb", rub: "Nederbörd", txt: "Summan över perioden du valt i tidslinjen. Välj typ (total, regn, snö). <b>Typkarta</b> visar huvudkörningens nederbördstyp. Timnederbörd är brusig – dra gärna ut perioden till 3–12 h." },
    { sel: "#favVinter", rub: "Vinter", txt: "Kombinerade sannolikheter för snödrev, ishalka och rimfrost/frost – räknat per medlem och timme. Förhämtat under vintersäsongen." },
    { sel: "#favSmhi", rub: "SMHI-varning", txt: "SMHI:s tröskelvärden för vädervarningar, länsvis. MBR0 = huvudkörningens högsta nivå, Ensemble = sannolikheten att vald nivå nås." },
    { sel: "#favNedis", rub: "Fartygsnedisning", txt: "Nedisning av sjöstänk på fartyg ur vind, lufttemperatur och havstemperatur. ⓘ förklarar beräkningen." },
    { sel: "#favOvr", rub: "Övriga fält", txt: "Alla fält ur huvudkörningen – ett i färg och ett som linjer ovanpå. De är inte förhämtade och hämtas från met.no när du väljer dem." },
    { sel: "#favDetalj", rub: "Detalj här", txt: "Tryck och klicka sedan på kartan: valt fält hämtas i full upplösning (2,5 km) för 400 × 400 km runt punkten. Tar 15–60 s." },
    T_KARTA("Dra för att flytta, scrolla eller nyp för att zooma. <b>Klicka</b> på en plats för meteogram där. Färgskalan står i rutan uppe till vänster."),
    { sel: "#tidslinje", rub: "Tidslinjen", txt: "Klicka på en timme för bara den timmen. <b>Dra</b> för en period – då visas det värsta under perioden. ◀ ▶ stegar." },
    { sel: "#troskRad", rub: "Isolinjer", txt: "Tänd eller släck sannolikhetens linjer (10–90 %). Tunn streckad = lägst, tjock = högst." },
    { sel: "#pMedl", rub: "Medlemmar", txt: "Alla 30, eller bara de 15 nyaste respektive de 15 från förra körningen. Skiljer de sig mycket har modellen hoppat mellan körningarna." },
    { sel: "#pVisa", rub: "Visa", txt: "Sannolikhet över tröskeln – eller själva värdet: medel, högsta eller lägsta av medlemmarna, eller en enskild medlem." },
    { sel: "#pMeteo", rub: "Meteogram och frimärken", txt: "<b>Meteogram här</b> = hela körningen i vald punkt. <b>Frimärken</b> = alla 30 medlemmar som små kartor bredvid varandra." },
    T_LAGER, T_FEL ] },
  flikTH: { namn: "Profil", steg: [
    { sel: null, rub: "Profil – så funkar sidan", txt: "Tid-höjd-snitt och skew-T i en punkt ur MEPS huvudkörning (2,5 km). Moln, vind, temperatur och isbildning timme för timme upp till vald höjd." },
    { sel: "#punkt", rub: "Välj punkt", txt: "Välj en flygplats i listan, skriv lat/lon – eller klicka på kartan. Förhämtade platser laddas på någon sekund." },
    { sel: "#topp", rub: "Topp och körning", txt: "Hur högt diagrammet går (FL30–FL450). <b>Körning</b>: senaste = den förhämtade (snabbast); en äldre eller nyare körning hämtas från met.no." },
    { sel: "#hamta", rub: "Hämta", txt: "Hämtar det som saknas. <b>Bara skew-T</b> hämtar bara temperatur, fukt och vind på alla nivåer, ett dygn i taget. <b>Beställ punkter</b> = upp till 8 platser hämtas en efter en i bakgrunden." },
    { sel: "#thMeteo", rub: "Meteogram", txt: "Ensemblens meteogram för samma punkt – öppnas i fliken Ensemble (alla 30 medlemmar, med IFS och fler modeller)." },
    { sel: "#lMoln", rub: "Vad diagrammet visar", txt: "<b>Moln</b> eller <b>Vind</b> som grund. Knapparna bredvid tänder modellnivåer, hovringsrutan, isotermer (0, −10, −20 °C), METAR/TAF, riskpanelen (ensemblens sannolikheter per timme) och isbildning." },
    { sel: "#skroll", rub: "Tid-höjd-diagrammet", txt: "Tiden går åt höger, höjden uppåt. <b>Klicka på en timme</b> så öppnas skew-T för den timmen. Håll pekaren över för värden." },
    T_KARTA("<b>Klicka</b> för att hämta en punkt. Gröna prickar = förhämtade punkter: klicket flyttas dit om den ligger nära (inställningen <i>Flytta klick</i> under Lager). <b>Fri punkt</b> eller Skift-klick = exakt där du klickar."),
    { sel: "#kmLager", rub: "Förhämtat och vc-linjer", txt: "Under <b>Lager</b>: <b>Förhämtat</b> visar punkterna som laddas direkt. <b>⋯ vc-linjer</b> visar linjerna där met.no sparar hela profilen – nära en sådan linje hämtas en exakt punkt på några sekunder." },
    { sel: "#pfVal", rub: "Fält på kartan", txt: "Lägg ett förhämtat fält (byvind, sikt, molnbas, nederbörd …) under kartan. Tiden följer timmen du valt i diagrammet." },
    { sel: "#skfKnapp", rub: "Skew-T följer musen", txt: "I skew-T-rutan: <b>🖱 Följer musen</b> visar närmaste förhämtade punkt eller vc-punkt där pekaren står (samma timme). Klick låser. Tid-höjd gråas ut – <b>📈 Tid-höjd här</b> laddar punkten." },
    T_FEL ] },
  flikP: { namn: "Ensemble", steg: [
    { sel: null, rub: "Ensemble – så funkar sidan", txt: "Sannolikheter ur MEPS-ensemblen (30 medlemmar, 2,5 km): hur stor andel av medlemmarna som når en tröskel. Favoriter är ett snabbval av samma sak." },
    { sel: "#pModell", rub: "Modell och körning", txt: "<b>MEPS</b> (+0–61 h) eller <b>Bris / AIFS / IFS</b> för tryck och nederbörd 10–15 dygn. Under väljer du körning – en timkörning har bara en del fält nya." },
    { sel: "#pParam", rub: "Parameter", txt: "Byvind, nederbörd, sikt, molnbas, låga moln m.m." },
    { sel: "#pKombo", rub: "Kombinera", txt: "Flera villkor samtidigt per medlem och timme, t.ex. ishalka, snödrev eller SMHI:s varningströsklar." },
    { sel: "#troskRad", rub: "Tröskel", txt: "Skriv en tröskel eller välj ett snabbval. Isolinjerna (10–90 %) tänds och släcks till höger." },
    { sel: "#pMedl", rub: "Medlemmar och Visa", txt: "Alla 30 eller de 15 nyaste/äldsta. <b>Visa</b>: sannolikhet – eller medel, högsta, lägsta eller en enskild medlem." },
    { sel: "#pHamta", rub: "Hämta fält", txt: "Om fältet inte är förhämtat: välj storlek och upplösning och hämta från met.no. Listan bredvid väljer hur många timmar som hämtas på en gång." },
    { sel: "#tidslinje", rub: "Tidslinjen", txt: "Klicka på en timme, eller dra ut en period – då visas sannolikheten att det händer någon gång under perioden." },
    T_KARTA("<b>Klicka</b> för att välja punkt. Siffror och isolinjer tänds med knapparna ovanför kartan."),
    { sel: "#pMeteo", rub: "Meteogram och frimärken", txt: "<b>Meteogram här</b> = alla medlemmar i punkten hela körningen. <b>Frimärken</b> = alla 30 medlemmar som små kartor." },
    T_FEL ] },
  flikSat: { namn: "Satellit", steg: [
    { sel: null, rub: "Satellit – så funkar sidan", txt: "Bilder från MTG (EUMETSAT) var 10:e minut, och polära satelliter. Bilderna läggs på kartan och kan loopas." },
    { sel: "#obsKalla", rub: "Bild", txt: "Välj bildtyp: Geocolour, IR, vattenånga, RGB-recept (dimma, moln, aska …) m.m." },
    { sel: "#obsLangd", rub: "Loopens längd", txt: "Senaste bilden eller 1–6 timmar bakåt. Hastighet och paus i slutet väljs bredvid." },
    { sel: "#obsBlixt", rub: "Blixtar och auto-uppdatering", txt: "<b>Blixtar</b> från MTG:s blixtkamera ovanpå bilden. <b>Auto-uppdatera</b> hämtar nya bilder av sig själv." },
    { sel: "#obsSpela", rub: "Spela och stega", txt: "▶ spelar loopen (mellanslag), ◀ ▶| stegar (piltangenterna). Dra i reglaget eller hoppa till senaste bilden." },
    { sel: "#globPa", rub: "Hela klotet och egen RGB", txt: "<b>Hela klotet</b> = hela jordskivan. <b>Egen RGB</b> = blanda FCI-kanalerna själv med spakar." },
    { sel: "#polPanel", rub: "Polära passager", txt: "När NOAA- och Suomi-satelliterna passerar över vald plats – deras bilder har högre upplösning." },
    T_KARTA(), T_FEL ] },
  flikRad: { namn: "Radar", steg: [
    { sel: null, rub: "Radar – så funkar sidan", txt: "Radarbilder var 5:e minut från SMHI (Sverige) eller met.no (Norden, med prognos framåt)." },
    { sel: "#obsKalla", rub: "Radar", txt: "<b>SMHI</b> eller <b>met.no</b> – met.no har även en kort prognos framåt." },
    { sel: "#obsLangd", rub: "Loopens längd", txt: "Senaste bilden eller 1–6 timmar bakåt." },
    { sel: "#obsModNb", rub: "Jämför med modellen", txt: "<b>MBR0 nederbörd</b> lägger huvudkörningens nederbörd för samma timme under radarn. <b>Blixtar</b> lägger MTG:s blixtar ovanpå." },
    { sel: "#obsUnder", rub: "Satellit under", txt: "Lägg en satellitbild (IR, Geocolour, VIS) under radarn." },
    { sel: "#obsSpela", rub: "Spela och stega", txt: "▶ spelar loopen (mellanslag), pilarna stegar. <b>Auto-uppdatera</b> följer med nya bilder." },
    { sel: "#obsForkl", rub: "Färgskalan", txt: "Radarreflektivitet – förklaringen till färgerna." },
    T_KARTA(), T_FEL ] },
  flikExp: { namn: "Experiment", steg: [
    { sel: null, rub: "Experiment – så funkar sidan", txt: "Försök som inte är klara: automatiska TAF-förslag och en lågväderkarta. Inte för operativt bruk." },
    { sel: "#expValTaf", rub: "TAF-förslag eller Lågväder", txt: "Växla mellan de två experimenten." },
    { sel: "#tfRuta", rub: "Löpande TAF-förslag", txt: "Sidan skriver ett TAF-förslag automatiskt och kollar det var halvtimme mot observationerna. Här syns senaste förslaget och vad som ändrats." },
    { sel: "#teDatum", rub: "Historik", txt: "Välj dag för att se tidigare förslag och kollar. <b>Visa kollar utan ändring</b> tar med alla halvtimmeskollar." },
    T_FEL ] },
  flikKonv: { namn: "Graupel", steg: [
    { sel: null, rub: "Graupel – så funkar sidan", txt: "Graupel i hela kolumnen ur MEPS huvudkörning (2,5 km, 65 nivåer) – var laddning och blixt kan uppstå." },
    { sel: "#expStorlek", rub: "Område", txt: "Klicka på kartan och välj hur stort område runt punkten som hämtas." },
    { sel: "#expReglage", rub: "Tid", txt: "Dra eller stega en timme i taget (piltangenterna)." },
    { sel: "#expRuta", rub: "Två kartor bredvid varandra", txt: "Välj fält i varje karta: integrerad graupel, max graupel, laddningszonen, uppvind × graupel m.m." },
    { sel: "#expInfo", rub: "Mer om fälten", txt: "Förklaring av fälten, hur blixt uppstår och referenser." },
    T_FEL ] },
  flikLyft: { namn: "Lyft", steg: [
    { sel: null, rub: "Lyft – så funkar sidan", txt: "Var den storskaliga strömningen driver luften uppåt (Trenberths form av omegaekvationen): termalvinden som för med sig cyklonal virvling." },
    { sel: "#lyM_ifs", rub: "Modell", txt: "<b>IFS</b> = Europa, +144 h (600 hPa). <b>MEPS</b> = Norden, +66 h (500 hPa). <b>Uppdatera</b> letar efter nyare körning." },
    { sel: "#lyReglage", rub: "Tid", txt: "Steg om 3 h. <b>Nu</b> hoppar till steget närmast nu." },
    { sel: "#lyForkl", rub: "Färgerna", txt: "Rött = lyft, blått = sjunkning. Höjdkurvorna ligger ovanpå." },
    { sel: "#lyAndra", rub: "Den andra modellen", txt: "Jämförelse med den andra modellens bild för samma tid." },
    T_KARTA(), T_FEL ] },
  flikBrand: { namn: "Brandrisk", steg: [
    { sel: null, rub: "Brandrisk – så funkar sidan", txt: "SMHI:s brandriskprognos (Sverige) 7 dygn och EFFIS (Europa)." },
    { sel: "#brFalt", rub: "Fält och dag", txt: "Skogsbrandsrisk (FWI-klass), FWI-värde, gräsbrandsrisk m.m. Välj dag bredvid." },
    { sel: "#brForkl", rub: "Klasserna", txt: "1 Mycket liten till 5E Extremt stor." },
    T_KARTA("<b>Klicka</b> på en plats för brandrisken timme för timme där."),
    { sel: "#brInfo", rub: "Källa", txt: "Om prognosen och var den kommer ifrån." },
    T_FEL ] },
  flikLed: { namn: "Ledskikt", steg: [
    { sel: null, rub: "Ledskikt – så funkar sidan", txt: "Radiovågornas brytning ur MEPS (2,5 km, 65 nivåer): var radar och radio kan få extra lång räckvidd eller radarhål." },
    T_KARTA("<b>Klicka</b> där du vill titta (lila kors) – profilen hämtas. Nära en vc-linje går det på några sekunder."),
    { sel: "#ledKarta", rub: "Karta över ledskikt", txt: "Ur förhämtningen (10 km, var 3:e timme): lägsta fångade frekvens, ledskiktens topp m.m. Följer vald timme." },
    { sel: "#strKnapp", rub: "Strålgång och avdunstningsskikt", txt: "<b>Strålgång</b> = strålar från en antenn genom ledskikten. <b>Avdunstningsskikt</b> = det tunna skiktet närmast havet (egen ytskiktsmodell)." },
    { sel: "#ledTot", rub: "Total eller uppdelad", txt: "Hela gradienten dN/dz, eller uppdelad i temperaturens och fuktens bidrag. Toppen på diagrammet väljs bredvid." },
    { sel: "#ledReglage", rub: "Tid", txt: "Dra eller stega en timme i taget – profilen följer med." },
    { sel: "#ledSkew", rub: "Skew-T och kurvor", txt: "Profilen som skew-T med ledskikten som lila band, eller dN/dz och M som kurvor bredvid." },
    { sel: "#ledRiK", rub: "Turbulens", txt: "Skikt med Richardsontal under 0,25 snedstreckade i tid-höjd." },
    { sel: "#ledInfo", rub: "Om ledskikt", txt: "Hur det räknas och vad man ska se upp med." },
    T_FEL ] },
  flikSnitt: { namn: "Snitt", steg: [
    { sel: null, rub: "Snitt – så funkar sidan", txt: "Vertikalsnitt ur MEPS (2,5 km): sträckan på x-axeln, höjden på y-axeln. Moln, fuktighet, temperatur eller vind som färg, 0 °C-linjen och vindflaggor." },
    { sel: "#snLageVc", rub: "vc-linje eller egen rutt", txt: "<b>vc-linje</b> = met.no:s färdiga snitt (lila på kartan) – hela körningen på någon sekund. <b>Egen rutt</b> = klicka start, via-punkter och mål. Delar som följer en lila linje hämtas snabbt, resten ur modellytan (10–30 s)." },
    T_KARTA("Lila linjer = vc. Peka på en för namnet, klicka för att välja. I Egen rutt läggs en punkt till per klick (A, 1, 2 … B)."),
    { sel: "#snTidResa", rub: "Under resan eller samtidigt", txt: "<b>Under resan</b>: varje punkt visas vid den tid du passerar den – ange avresa och ankomst. <b>Samtidigt</b>: hela sträckan vid ett klockslag, bläddra med reglaget eller piltangenterna." },
    { sel: "#snFalt", rub: "Färg, topp och isbildning", txt: "Välj vad färgen visar och hur högt snittet går. <b>Isbildningsrisk</b> = tumregel (moln, hög fuktighet, 0 till −15 °C)." },
    { sel: "#snSvg", rub: "Snittet", txt: "Håll pekaren över för värden – platsen visas på kartan. Lila remsa under axeln = hämtat ur vc. Under resan står klockslagen under axeln." },
    T_FEL ] },
  flikObsv: { namn: "Obs", steg: [
    { sel: null, rub: "Observationer – så funkar sidan", txt: "Stationer från SMHI och grannländerna (timvärden) och METAR, som stationsplottar eller färgade värden." },
    { sel: "#obvVisa", rub: "Visa", txt: "Stationsplottar, eller ett värde i taget: temperatur, daggpunkt, spridning, vind, sikt …" },
    { sel: "#obvSmhi", rub: "Källor och plottar", txt: "<b>Synop</b> (runda) och <b>METAR</b> (fyrkanter). Välj hur vädret visas och om trycket och isobarer ska med." },
    { sel: "#obvBak", rub: "Tid", txt: "Stega bakåt i arkivet (48 h). <b>Auto</b> hämtar nytt var 10:e minut när Senaste visas." },
    { sel: "#havIs", rub: "Hav och bränder", txt: "SMHI:s iskarta, havsytetemperatur (satellit) och bränder senaste dygnet (MTG)." },
    { sel: "#obvStat", rub: "Statistik", txt: "Fördelning av vald storhet för det som syns i kartan eller en landsdel – VViS kan räknas med." },
    { sel: "#pfVal", rub: "Modellfält under", txt: "Lägg ett förhämtat MBR0-fält under observationerna och jämför. <b>Obs − modell</b> visar skillnaden." },
    T_KARTA(), T_FEL ] },
  flikFjall: { namn: "Fjällvind", steg: [
    { sel: null, rub: "Fjällvind – så funkar sidan", txt: "MEPS 2,5 km över fjällkedjan i nio rutor: ytfält och tvärsnitt med isentroper och lägesanalys (fallvind, hydrauliskt hopp)." },
    { sel: "#fjRutaVal", rub: "Område och tid", txt: "Välj område och tryck Hämta. Välj tid, eller stega ±1 och ±3 h." },
    { sel: "#fjLager", rub: "Kartan", txt: "Byvind, medelvind, temperatur, nederbörd … Vindpilar och isobarer kan läggas ovanpå." },
    { sel: "#fjLinjeTyp", rub: "Tvärsnitt", txt: "Snittet längs allmänna vinden eller vinkelrätt mot fjällkedjan – eller <b>Rita egen linje</b> (klicka A och B på kartan)." },
    { sel: "#fjLaraD", rub: "Läs mer", txt: "Skiktning, fallvind, hydrauliskt hopp och kritiskt skikt förklarat." },
    T_FEL ] },
  flikRymd: { namn: "Rymdväder", steg: [
    { sel: null, rub: "Rymdväder – så funkar sidan", txt: "Solen, solvinden, Kp, magnetometrar, norrsken och larm från NOAA, NASA, FMI och SGU. Uppdateras var 5:e minut." },
    { sel: "#rmInnehall", rub: "Läget just nu", txt: "Sammanfattning överst, med kort för norrsken och magnetometrar." },
    { sel: "#rmS-skalor", rub: "NOAA-skalorna", txt: "G (geomagnetiska stormar), S (strålning) och R (radiostörningar) – prognos tre dygn." },
    { sel: "#rmS-vind", rub: "Solvinden och CME", txt: "Solvinden vid L1 (ca en timme före jorden) och utbrott på väg mot jorden." },
    { sel: "#rmS-kp", rub: "Kp och Hp30", txt: "Geomagnetisk aktivitet – senaste dygnen och prognos." },
    { sel: "#rmS-mag", rub: "Magnetometrar", txt: "Mätningar i Finland och Sverige (Abisko, Lycksele, Uppsala)." },
    { sel: "#rmS-oval", rub: "Norrskensovalen", txt: "Var norrsken kan synas just nu – om det är mörkt och klart." },
    { sel: "#rmS-icao", rub: "Luftfarten", txt: "ICAO:s rymdvädersmeddelanden, HF-radio och GNSS." },
    T_FEL ] },
  flikLjus: { namn: "Ljus", steg: [
    { sel: null, rub: "Ljus – så funkar sidan", txt: "Sol, måne, skymning och uppskattad belysning på marken – moln och snö ur MEPS kan räknas in." },
    { sel: "#ljDatum", rub: "Tid", txt: "Välj datum och klockslag (UTC), eller stega med knapparna. <b>Nu</b> = just nu." },
    T_KARTA("Kartan visar belysningen. <b>Klicka</b> för tabell och kurva i en punkt."),
    { sel: "#ljMoln", rub: "Tillval", txt: "<b>Moln</b> och <b>Snö</b> ur MEPS, <b>Strålning</b>, <b>Terrängskugga</b> och <b>Black Marble</b> (ljus från städer och vägar)." },
    { sel: "#ljHojd", rub: "Höjd över marken", txt: "T.ex. mast eller fjälltopp – horisonten sänks och solen går upp tidigare." },
    { sel: "#ljTabell", rub: "Punkten", txt: "Sol- och månuppgång, skymningar och belysningen timme för timme." },
    T_FEL ] },
  flikKlim: { namn: "TAF-kontroll", steg: [
    { sel: null, rub: "TAF-kontroll – så funkar sidan", txt: "Vad flygplatserna och stationerna har observerat under liknande förhållanden – hela historiken." },
    { sel: "#klLageTaf", rub: "Vad vill du göra?", txt: "<b>TAF-kontroll</b> = hur vanlig varje grupp är. <b>Fördelning</b> = en storhet under villkor. <b>Förlopp</b> = när något inträffar (t.ex. när dimman lättar). <b>Extremer</b> = högsta och lägsta." },
    T_KARTA("<b>Klicka</b> på en flygplats – gällande TAF hämtas och kontrolleras."),
    { sel: "#klDagar", rub: "Årstid och år", txt: "± antal dygn runt dagens datum, eller <b>Hela året</b>. Begränsa åren om du vill." },
    { sel: "#klTafText", rub: "Egen TAF", txt: "Klistra in en TAF (eller hämta) och tryck <b>Kolla TAF</b>." },
    { sel: "#klTafVindRad", rub: "Vind", txt: "Räkna bara fall med liknande vind – TAF:ens eller en egen." },
    T_FEL ] },
  flikTS: { namn: "TAF-snitt", steg: [
    { sel: null, rub: "TAF-snitt – så funkar sidan", txt: "En TAF ritad som tid-höjd-bild i stil med PP-mallen. Modellen fyller i skikt, 0°-linjen och isbildning." },
    { sel: "#tsIcao", rub: "Hämta eller skriv", txt: "Skriv ICAO-kod och <b>Hämta TAF</b>, låt sidan <b>skriva ett utkast</b>, eller <b>beställ</b> en TAF." },
    { sel: "#tsTaf", rub: "TAF-texten", txt: "Klistra in eller ändra – tryck <b>Rita</b>." },
    { sel: "#tsLagg", rub: "Lägg till och ändra", txt: "Lägg till moln, CB, snö, regn, is, turbulens, åska … och flytta dem i bilden." },
    { sel: "#tsTidKnapp", rub: "Visning", txt: "Tidsaxeln, temperaturjustering mot obs, vindlinjer, mörker, månsken, underkylt skikt och byteslinjer." },
    { sel: "#tsPng", rub: "Spara", txt: "Som PNG eller PowerPoint i mallens storlek." },
    T_FEL ] },
  flikFall: { namn: "Väderfall", steg: [
    { sel: "#fallLista", rub: "Sparade väderfall", txt: "Intressanta fall som samlats ihop för att kunna tittas på igen. Under uppbyggnad." },
    T_FEL ] },
  flikTAF: { namn: "TAF-bevakning", steg: [
    { sel: null, rub: "TAF-bevakning – så funkar sidan", txt: "Grön, gul och röd per timme för valda flygplatser: TAF:en mot gränserna, och METAR mot TAF:en – med larm." },
    { sel: "#tafGulBas", rub: "Gränser", txt: "Molnbas och sikt för gul och röd. <b>Sidvind</b> ger en extra rad per flygplats mot bästa banan." },
    { sel: "#tafLjud", rub: "Larm", txt: "<b>Ljud</b>, <b>Ruta</b> mitt i bild eller <b>Avisering</b> när METAR är sämre än TAF:en eller en ny AMD kommer." },
    { sel: "#tafNy", rub: "Flygplatser", txt: "Skriv ICAO och <b>Lägg till</b> – eller klicka på kartan. <b>Bara med TAF</b> släcker de som saknar giltig TAF." },
    { sel: "#tafOrdning", rub: "Ordning och storlek", txt: "Sortera tabellen och ändra storleken." },
    { sel: "#bildSpara", rub: "Bild", txt: "Spara karta, tabell eller båda som PNG." },
    T_KARTA(), T_FEL ] },
};
const TUR = { id: null, i: 0, spela: null, rot: null };
const TUR_SPELA_S = 8;

function turStart(id) {
  const t = TURER[id]; if (!t) return;
  TUR.id = id; TUR.i = 0; TUR.sistaD = 1; turBygg(); turVisa();
  try { localStorage.setItem("mt:tur:" + id, "sett"); } catch (e) {}
  const k = $("turKnapp"); if (k) k.classList.remove("turNy");
}
function turSlut() {
  if (TUR.spela) clearTimeout(TUR.spela); TUR.spela = null;
  if (TUR.rot) TUR.rot.remove(); TUR.rot = null; TUR.id = null;
  removeEventListener("keydown", turTangent, true); removeEventListener("resize", turLage); removeEventListener("scroll", turLage, true);
}
function turBygg() {
  if (TUR.rot) return;
  const r = document.createElement("div"); r.id = "turRot";
  r.innerHTML = '<div id="turHal"></div><div id="turKort" role="dialog" aria-live="polite"><div id="turRub"></div><div id="turTxt"></div>' +
    '<div id="turTid"><i></i></div><div id="turKnappar"><span id="turNr"></span><button id="turSpela" class="sek liten">▶ Spela</button>' +
    '<button id="turBak" class="sek liten">‹ Tillbaka</button><button id="turFram" class="liten">Nästa ›</button></div><button id="turStang" aria-label="Avsluta turen" title="Avsluta (Esc)">✕</button></div>';
  document.body.appendChild(r); TUR.rot = r;
  r.querySelector("#turFram").onclick = () => turGa(1);
  r.querySelector("#turBak").onclick = () => turGa(-1);
  r.querySelector("#turStang").onclick = turSlut;
  r.querySelector("#turSpela").onclick = () => { if (TUR.spela) turPaus(); else { TUR.spela = 1; turVisa(); } };
  r.addEventListener("click", e => { if (e.target === r) turGa(1); });   // klick på den mörka ytan = nästa
  addEventListener("keydown", turTangent, true); addEventListener("resize", turLage); addEventListener("scroll", turLage, true);
}
function turTangent(e) {
  if (!TUR.id) return;
  if (e.key === "Escape") { turSlut(); e.preventDefault(); }
  else if (e.key === "ArrowRight" || e.key === "Enter") { turGa(1); e.preventDefault(); }
  else if (e.key === "ArrowLeft") { turGa(-1); e.preventDefault(); }
}
function turPaus() { if (TUR.spela) clearTimeout(TUR.spela); TUR.spela = null; turVisa(true); }
function turGa(d) {
  const n = TURER[TUR.id].steg.length, ny = TUR.i + d;
  if (ny >= n) { turSlut(); return; } if (ny < 0) return;
  TUR.i = ny; TUR.sistaD = d; turVisa();
}
// Synliga mål: hoppar över steg vars del inte syns just nu (t.ex. dold rad)
function turMal(s) { if (!s.sel) return null; const e = document.querySelector(s.sel); if (!e) return null; const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2 ? e : null; }
function turVisa(behallTid) {
  const t = TURER[TUR.id]; if (!t) return;
  let s = t.steg[TUR.i], mal = turMal(s);
  if (s.sel && !mal) { const d = TUR.sistaD || 1; if (TUR.i + d >= 0 && TUR.i + d < t.steg.length) { TUR.i += d; return turVisa(); } }
  const r = TUR.rot;
  r.querySelector("#turRub").textContent = s.rub;
  r.querySelector("#turTxt").innerHTML = s.txt;   // fast text ur TURER (ingen data utifrån)
  r.querySelector("#turNr").textContent = (TUR.i + 1) + " / " + t.steg.length;
  r.querySelector("#turBak").disabled = TUR.i === 0;
  r.querySelector("#turFram").textContent = TUR.i === t.steg.length - 1 ? "Klart ✓" : "Nästa ›";
  r.querySelector("#turSpela").textContent = TUR.spela ? "❚❚ Paus" : "▶ Spela";
  if (mal) mal.scrollIntoView({ block: innerWidth < 700 ? "start" : "center", inline: "nearest", behavior: "smooth" });
  setTimeout(turLage, mal ? 380 : 0); turLage();
  // Spela: tidsstapel och nästa steg efter TUR_SPELA_S sekunder
  const st = r.querySelector("#turTid i"); st.style.transition = "none"; st.style.width = "0%";
  if (TUR.spela) { clearTimeout(TUR.spela); void st.offsetWidth; st.style.transition = "width " + TUR_SPELA_S + "s linear"; st.style.width = "100%";
    TUR.spela = setTimeout(() => { if (TUR.i >= t.steg.length - 1) { TUR.spela = null; turVisa(); } else turGa(1); }, TUR_SPELA_S * 1000); }
  r.querySelector("#turTid").hidden = !TUR.spela;
}
function turLage() {
  if (!TUR.rot || !TUR.id) return;
  const s = TURER[TUR.id].steg[TUR.i], mal = turMal(s), hal = TUR.rot.querySelector("#turHal"), k = TUR.rot.querySelector("#turKort");
  const W = innerWidth, H = innerHeight, smal = W < 700, M = 6;
  if (!mal) { hal.style.cssText = "left:50%;top:50%;width:0;height:0"; k.style.cssText = "left:50%;top:50%;transform:translate(-50%,-50%)"; return; }
  const b = mal.getBoundingClientRect(), x = Math.max(4, b.left - M), y = Math.max(4, b.top - M), w = Math.min(W - 8, b.right + M) - x, h = Math.min(H - 8, b.bottom + M) - y;
  hal.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + w + "px;height:" + h + "px";
  if (smal) { k.style.cssText = "left:8px;right:8px;bottom:8px"; return; }   // mobil: kortet nederst
  const kw = Math.min(380, W - 16), kh = k.offsetHeight || 180;
  let kx = Math.min(W - kw - 8, Math.max(8, x)), ky;
  if (y + h + 12 + kh < H) ky = y + h + 12;                    // under
  else if (y - 12 - kh > 0) ky = y - 12 - kh;                 // över
  else if (x + w + 12 + kw < W) { kx = x + w + 12; ky = Math.max(8, Math.min(H - kh - 8, y)); }   // höger
  else if (x - 12 - kw > 0) { kx = x - 12 - kw; ky = Math.max(8, Math.min(H - kh - 8, y)); }      // vänster
  else ky = H - kh - 8;                                       // stort mål (kartan): kortet nederst inuti
  k.style.cssText = "left:" + kx + "px;top:" + ky + "px;width:" + kw + "px";
}
// Knappen 🧭 Visa runt (blinkar svagt i en flik tills man tagit dess tur en gång)
(function turInit() {
  const st = document.createElement("style");
  st.textContent = "#turRot{position:fixed;inset:0;z-index:10000}" +
    "#turHal{position:fixed;border-radius:8px;box-shadow:0 0 0 200vmax rgba(15,23,42,.58);outline:3px solid #fbbf24;transition:all .35s ease;pointer-events:none}" +
    "#turKort{position:fixed;background:#fff;color:#0f172a;border-radius:12px;padding:14px 16px 12px;box-shadow:0 10px 30px rgba(0,0,0,.35);max-width:380px;font-size:15px;line-height:1.45;transition:left .35s,top .35s}" +
    "@media(max-width:699px){#turKort{max-width:none}}" +
    "#turRub{font-weight:700;font-size:17px;margin:0 26px 6px 0}#turTxt b{color:#1d4ed8}" +
    "#turKnappar{display:flex;gap:6px;align-items:center;margin-top:12px;flex-wrap:wrap}#turNr{flex:1;color:#64748b;font-size:13px}" +
    "#turKnappar button{min-height:36px}#turStang{position:absolute;right:8px;top:8px;border:0;background:none;font-size:18px;color:#64748b;cursor:pointer;min-width:36px;min-height:36px}" +
    "#turTid{height:3px;background:#e2e8f0;border-radius:2px;margin-top:10px;overflow:hidden}#turTid i{display:block;height:100%;width:0;background:#f59e0b}" +
    "#turKnapp.turNy{animation:turPuls 2s ease-in-out 4}@keyframes turPuls{50%{box-shadow:0 0 0 5px rgba(251,191,36,.6)}}" +
    "@media (prefers-reduced-motion:reduce){#turHal,#turKort{transition:none}#turKnapp.turNy{animation:none}}";
  document.head.appendChild(st);
  // 19/12 (Jakob): en knapp för alla flikar, bredvid Rapportera fel - turen gäller fliken som är öppen
  const fr = $("frKnapp"); if (!fr) return;
  const b = document.createElement("button"); b.id = "turKnapp"; b.className = fr.className; b.textContent = "🧭 Visa runt";
  b.title = "En kort guidad tur: vad du kan göra i den här fliken";
  const flik = () => { const t = document.querySelector('[role=tab][aria-selected="true"]'); return t && TURER[t.id] ? t.id : null; };
  const markera = () => { const f = flik(); b.hidden = !f; let sett = true; try { sett = localStorage.getItem("mt:tur:" + f) === "sett"; } catch (e) {} b.classList.toggle("turNy", !!f && !sett); };
  b.onclick = () => { const f = flik(); if (f) turStart(f); };
  fr.before(b); markera();
  new MutationObserver(markera).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
})();
