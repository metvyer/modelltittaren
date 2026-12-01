// Prov utan nät (1/12): TAF-flikens tidslinje (taf.js: tafTolka, tafTimmar, tafKat) - grön/gul/röd per timme.
// Fall 1/12: ESDF BECMG 0112/0113 + BECMG 0113/0115 visade rött till 15Z (läget före andra BECMG togs 1 ms för tidigt).
import fs from "node:fs";
const K = fs.readFileSync(new URL("../taf.js", import.meta.url), "utf8");
const fun = n => { const i = K.indexOf("function " + n + "("); if (i < 0) throw new Error(n); return K.slice(i, K.indexOf("\n}\n", i) + 2); };
const TAFS = { gr: { gulSikt: 3000, gulBas: 500, rodSikt: 1000, rodBas: 200 } };
const tafTid = eval("(" + fun("tafTid") + ")"), tafVader = eval("(" + fun("tafVader") + ")");
const tafTolka = eval("(" + fun("tafTolka") + ")"), tafTimmar = eval("(" + fun("tafTimmar") + ")"), tafKat = eval("(" + fun("tafKat") + ")");
let fel = 0;
const fall = (namn, taf, vantat) => {
  const T = tafTolka(taf), k = tafTimmar(T).map(h => "GYR"[tafKat(h.sikt, h.bas)]).join("");
  if (k === vantat) console.log("ok ", namn, k); else { fel++; console.log("FEL", namn, "fick", k, "väntat", vantat); }
};
// TAF:ens dag = idag, så tafTid räknar rätt månad
const d = String(new Date().getUTCDate()).padStart(2, "0");
fall("ESDF två BECMG i följd (1/12)", `TAF AMD ESDF ${d}1210Z ${d}12/${d}21 21010KT 0500 FG VV001 BECMG ${d}12/${d}13 3000 BR OVC003 BECMG ${d}13/${d}15 8000 NSW OVC005 PROB40 ${d}14/${d}21 9999 OVC008`, "RYYGGGGGG");
fall("TEMPO sämre", `TAF ESSA ${d}0500Z ${d}06/${d}12 20010KT 9999 BKN012 TEMPO ${d}08/${d}10 2000 BR BKN004`, "GGYYGG");
fall("FM byter helt", `TAF ESGG ${d}0500Z ${d}06/${d}10 20010KT 0800 FG VV002 FM${d}0800 22012KT 9999 BKN015`, "RRGG");
console.log(fel ? fel + " prov FEL" : "Alla prov ok"); process.exit(fel ? 1 : 0);
