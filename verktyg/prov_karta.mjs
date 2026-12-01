// Prov utan nät (1/12): kartlogik i sannolikhet.js och index.html som rättats 1/12.
//  - isoSegment: tom molnbas (saknas) ska inte klippa linjen; finare område (utom) ska inte ge dubbla linjer
//  - tacktAvFinare: grova rutor under ett finare område ritas inte
//  - isoKedjor: segmenten kedjas till hela linjer (etiketterna räknas per linje)
//  - dapForvantat: förväntat antal värden ur en OPeNDAP-fråga (skyddet mot avklippta svar)
// Körs: node verktyg/prov_karta.mjs (prov.yml vid varje push).
import fs from "node:fs";
const las = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const SJS = las("sannolikhet.js"), HTML = las("index.html");
const fun = (kod, namn) => { const i = kod.indexOf("function " + namn + "("); if (i < 0) throw new Error("hittar inte " + namn);
  const j = kod.indexOf("\n}\n", i); return kod.slice(i, j + 2); };
const kon = (kod, namn) => { const i = kod.indexOf("const " + namn + " ="); if (i < 0) throw new Error("hittar inte " + namn);
  const blk = kod.slice(i, kod.indexOf("\n", i)).includes("=> {"), j = kod.indexOf(blk ? "};\n" : ";\n", i); return kod.slice(i, j + (blk ? 2 : 1)); };
const KY = 1000;
globalThis.KY = KY;
const isoSegment = eval("(" + fun(SJS, "isoSegment") + ")");
const isoKedjor = eval("(" + fun(SJS, "isoKedjor") + ")");
const tacktAvFinare = eval("(" + kon(SJS, "tacktAvFinare").replace(/^const tacktAvFinare =\s*/, "").replace(/;$/, "") + ")");
const dapForvantat = eval("(" + fun(HTML, "dapForvantat") + ")");

let fel = 0, prov = 0;
const ok = (namn, villkor, info = "") => { prov++; if (villkor) console.log("ok ", namn); else { fel++; console.log("FEL", namn, info); } };
const antalSeg = d => (d.match(/M/g) || []).length;

// 1) Molnbas 10x10, lågt (100 ft) i en ring, molnfritt (NaN) i mitten och utanför ringen. Tröskel 1200 ft.
{
  const o = { x0: 0, y0: 0, s: 1, nx: 10, ny: 10 }, f = new Float32Array(100).fill(NaN);
  for (let y = 2; y <= 7; y++) for (let x = 2; x <= 7; x++) f[y * 10 + x] = (y === 2 || y === 7 || x === 2 || x === 7) ? 100 : NaN;
  const utan = isoSegment(f, o, 1200), med = isoSegment(f, o, 1200, 1e6);
  const k = isoKedjor(med), oppna = k.filter(c => Math.hypot(c[0][0] - c.at(-1)[0], c[0][1] - c.at(-1)[1]) > 1e-6).length;
  ok("molnbas: tomt = molnfritt ger bara slutna linjer (inga avhuggna)", antalSeg(utan) === 0 && antalSeg(med) > 0 && oppna === 0, `utan ${antalSeg(utan)} seg, med ${antalSeg(med)}, öppna ${oppna} av ${k.length}`);
}
// 2) Grovt (s=2) och finare (s=1) område på samma fält: inga grova segment inne i det finare
{
  const fy = (X, Y) => Math.hypot(X - 20, Y - 20);   // cirkel runt (20,20)
  const grov = { x0: 0, y0: 0, s: 2, nx: 21, ny: 21 }, fin = { x0: 10, y0: 10, s: 1, nx: 21, ny: 21 };
  const fG = new Float32Array(441); for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) fG[y * 21 + x] = fy(x * 2, y * 2);
  const d = isoSegment(fG, grov, 8, undefined, [fin]), inne = [...d.matchAll(/M([-\d.]+) ([-\d.]+)/g)].filter(m => { const X = +m[1], Y = KY - 1 - +m[2]; return X > 11 && X < 29 && Y > 11 && Y < 29; }).length;
  const alla = isoSegment(fG, grov, 8);
  ok("utom: inga grova linjesegment inne i det finare området", inne === 0 && antalSeg(alla) > 0, `inne ${inne}`);
  ok("tacktAvFinare: mitten täckt, kanten fri", tacktAvFinare(grov, 10, 10, [fin]) && !tacktAvFinare(grov, 0, 0, [fin]) && !tacktAvFinare(grov, 3, 10, [fin]));
}
// 3) dapForvantat
{
  const u = "https://x/m.ncml.dods?wind_speed_of_gust%5B0:3:12%5D%5B0%5D%5B0:29%5D%5B0:2:855%5D%5B280:2:800%5D&mtfornya=123&mtdold=1";
  const f = dapForvantat(u);
  ok("dapForvantat: steg, enskilt index, mt-parametrar bort", f.wind_speed_of_gust === 5 * 1 * 30 * 428 * 261, JSON.stringify(f));
  const g = dapForvantat("https://x/a.ascii?x_wind_ml%5B0:1:3%5D%5B30:64%5D%5B10%5D%5B20%5D,y_wind_ml%5B0:1:3%5D%5B30:64%5D%5B10%5D%5B20%5D");
  ok("dapForvantat: två variabler, a:b utan steg", g.x_wind_ml === 140 && g.y_wind_ml === 140, JSON.stringify(g));
  ok("dapForvantat: fråga utan index kontrolleras inte", Object.keys(dapForvantat("https://x/a.ascii?time")).length === 0);
}
console.log(fel ? fel + " av " + prov + " prov FEL" : "Alla " + prov + " prov ok");
process.exit(fel ? 1 : 0);
