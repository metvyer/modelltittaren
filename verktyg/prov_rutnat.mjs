// Prov (1/12): utplockning av rutnät i sidans timData (sannolikhet.js) - ett fråga på grövre rutnät än det sparade
// ska ge EXAKT samma värden som det sparade fältet på de gemensamma punkterna, för varje medlem.
// Felet 1/12: samma kanter men grövre upplösning gav det fina fältet oförändrat -> Snödrev/Ishalka/Rimfrost fel.
// Körs utan nät: node verktyg/prov_rutnat.mjs (GitHub: prov.yml vid varje push som ändrar .js).
import fs from "node:fs";

const kod = fs.readFileSync(new URL("../sannolikhet.js", import.meta.url), "utf8");
const ta = (start) => {   // plocka ut en definition från början till första rad som bara är "}" (funktion) eller ";" (const)
  const i = kod.indexOf(start); if (i < 0) throw new Error("hittar inte " + start);
  if (start.startsWith("async function")) { const j = kod.indexOf("\n}\n", i); return kod.slice(i, j + 2); }
  const j = kod.indexOf(";\n", i); return kod.slice(i, j + 1);
};
const ENS_MEDL = 30, P = { index: [] }, lager = new Map();
const minneHamta = () => null, minneSatt = () => {}, DB = { get: async k => lager.get(k) };
const nyckelE = eval("(" + ta("const nyckelE =").replace(/^const nyckelE =\s*/, "").replace(/;$/, "") + ")");
const innehaller = eval("(" + ta("const innehaller =").replace(/^const innehaller =\s*/, "").replace(/;$/, "") + ")");
const timData = eval("(" + ta("async function timData(") + ")");

// Syntetiskt fält: värdet kodar medlem + global punkt, så fel punkt eller fel medlem syns direkt
const varde = (m, Y, X) => (m * 7919 + Y * 131 + X * 17) % 251;
function spara(v, s, y0, y1, x0, x1, t) {
  const e = { dtg: "D", v, s, y0, y1, x0, x1, tider: [t] }, ny = (y1 - y0) / s + 1, nx = (x1 - x0) / s + 1, a = new Uint8Array(ENS_MEDL * ny * nx);
  for (let m = 0; m < ENS_MEDL; m++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) a[(m * ny + y) * nx + x] = varde(m, y0 + y * s, x0 + x * s);
  P.index.push(e); lager.set(nyckelE(e, t), a); return e;
}
let fel = 0, prov = 0;
async function kolla(namn, v, o) {
  const ny = (o.y1 - o.y0) / o.s + 1, nx = (o.x1 - o.x0) / o.s + 1;
  const d = await timData({ dtg: "D", v, ...o, ny, nx }, 0); prov++;
  if (!d) { console.log("FEL", namn, "- inget svar"); fel++; return; }
  if (d.length !== ENS_MEDL * ny * nx) { console.log("FEL", namn, "- längd", d.length, "väntat", ENS_MEDL * ny * nx); fel++; return; }
  let olika = 0;
  for (let m = 0; m < ENS_MEDL; m++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++)
    if (d[(m * ny + y) * nx + x] !== varde(m, o.y0 + y * o.s, o.x0 + x * o.s)) olika++;
  if (olika) { console.log("FEL", namn, "-", olika, "värden på fel punkt/medlem"); fel++; } else console.log("ok ", namn);
}
// sparat 5 km (s=2) som översikten, 2,5 km-detalj (s=1), 10 km (s=4)
spara("by", 2, 0, 80, 40, 120, 0);
spara("sno", 1, 20, 60, 60, 100, 0);
spara("t2", 4, 0, 80, 40, 120, 0);
await kolla("5 km sparat, samma ruta i 10 km (felet 1/12)", "by", { s: 4, y0: 0, y1: 80, x0: 40, x1: 120 });
await kolla("5 km sparat, samma ruta i 5 km", "by", { s: 2, y0: 0, y1: 80, x0: 40, x1: 120 });
await kolla("5 km sparat, del i 10 km", "by", { s: 4, y0: 8, y1: 48, x0: 48, x1: 96 });
await kolla("5 km sparat, del i 5 km", "by", { s: 2, y0: 10, y1: 30, x0: 50, x1: 70 });
await kolla("2,5 km sparat, samma ruta i 10 km", "sno", { s: 4, y0: 20, y1: 60, x0: 60, x1: 100 });
await kolla("2,5 km sparat, del i 5 km", "sno", { s: 2, y0: 22, y1: 40, x0: 62, x1: 80 });
await kolla("10 km sparat, samma ruta", "t2", { s: 4, y0: 0, y1: 80, x0: 40, x1: 120 });
console.log(fel ? fel + " av " + prov + " prov FEL" : "Alla " + prov + " prov ok");
process.exit(fel ? 1 : 0);
