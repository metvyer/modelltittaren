// ===================================================================
//  KLIMAT (NYTT 30/11, Jakob "Kör") - fliken Klimat: statistik ur SMHI:s stationsobservationer, hela historiken
// ===================================================================
// Arkivet byggs av GitHub (klimat.yml / verktyg/klimat.py) och ligger i Cloudflare R2 (klimat/<station>/p<param>.bin.gz,
// Int16 per timme). Saknas en station bestaller sidan den (/klimat/bestall) - klar efter nagon minut, sedan sparad for alltid
// (uppdateras manadsvis). Sidan hamtar bara de parametrar fragan behover och raknar sjalv (600 000 timmar tar nagra ms).
// Fraga: arstid (datum ± dygn), timmar, ar, villkor (vind, riktning, T - Td ...) -> fordelning for en storhet (t.ex. lagsta
// molnbas): antal fall, sannolikhet under/over troskel, percentiler, lagsta fallen med datum.
const KL_URL = "https://modelltittaren.metvyer.workers.dev", KL_SMHI = "https://opendata-download-metobs.smhi.se/api/version/1.0";
const KL_KT = 1.943844, KL_FT = 3.28084;
// storheter: namn, enhet, SMHI-parametrar som behovs, varde(i) ur de inlasta serierna (null = saknas)
const KL_STOR = {
  bas: { n: "Lägsta molnbas", e: "ft", p: [36, 28], f: (D, i) => { const a = D[36] ? D[36](i) : NaN; const b = isFinite(a) ? a : D[28] ? D[28](i) : NaN; return isFinite(b) ? b * KL_FT : NaN; } },
  vis: { n: "Sikt", e: "m", p: [12], f: (D, i) => D[12](i) },
  ff: { n: "Medelvind", e: "kt", p: [4], f: (D, i) => D[4](i) * KL_KT },
  fx: { n: "Byvind", e: "kt", p: [21], f: (D, i) => D[21](i) * KL_KT },
  dd: { n: "Vindriktning", e: "°", p: [3], f: (D, i) => D[3](i) },
  T: { n: "Temperatur", e: "°C", p: [1], f: (D, i) => D[1](i) },
  Td: { n: "Daggpunkt", e: "°C", p: [39], f: (D, i) => D[39](i) },
  spr: { n: "T − Td", e: "°C", p: [1, 39], f: (D, i) => D[1](i) - D[39](i) },
  N: { n: "Total molnmängd", e: "/8", p: [16], f: (D, i) => D[16](i) / 12.5 },
  p: { n: "Tryck (havsnivå)", e: "hPa", p: [9], f: (D, i) => D[9](i) },
  rr: { n: "Nederbörd 1 h", e: "mm", p: [7], f: (D, i) => D[7](i) },
};
let KL = (() => { let o = {}; try { o = JSON.parse(lasa("mt:klim") || "{}"); } catch (e) {}
  return { st: o.st || "97530", dagar: o.dagar ?? 15, h0: o.h0 ?? 0, h1: o.h1 ?? 23, ar0: o.ar0 || "", ar1: o.ar1 || "", mal: o.mal || "bas", malOp: o.malOp || "<", malV: o.malV ?? 500,
    villkor: Array.isArray(o.villkor) ? o.villkor : [{ s: "ff", op: "mellan", a: 15, b: 25 }], datum: "", idx: null, smhi: [], meta: null, serie: {}, laddar: false, bestallTimer: 0 }; })();
const klSpara = () => lagra("mt:klim", JSON.stringify({ st: KL.st, dagar: KL.dagar, h0: KL.h0, h1: KL.h1, ar0: KL.ar0, ar1: KL.ar1, mal: KL.mal, malOp: KL.malOp, malV: KL.malV, villkor: KL.villkor }));
const klTal = (x, d) => isFinite(x) ? x.toFixed(d || 0).replace(".", ",").replace("-", "−") : "–";
const klStatus = t => { const e = $("klStInfo"); if (e) e.textContent = t; };
const klDatumText = t => { const d = new Date(t); return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()) + " " + p2(d.getUTCHours()) + "Z"; };

// ---------------- stationer: arkivets lista + SMHI:s lista (for kartan och sokning) ----------------
async function klIndex() {
  try { const r = await fetch(KL_URL + "/r2/klimat/index.json", { cache: "no-store" }); KL.idx = r.ok ? await r.json() : { stationer: [] }; } catch (e) { KL.idx = { stationer: [] }; }
  if (!KL.smhi.length) try { const r = await fetch(KL_SMHI + "/parameter/1.json"); const j = await r.json();
    KL.smhi = (j.station || []).filter(s => isFinite(s.latitude)).map(s => ({ id: String(s.key), namn: s.name, lat: s.latitude, lon: s.longitude, aktiv: !!s.active, fran: s.from, till: s.to })); } catch (e) {}
  klStationLista(); klRitaKarta();
}
// SMHI:s titel ser ut som "Lufttemperatur - Uppsala Flygplats: Välj tidsutsnitt" - plocka ut stationsnamnet
const klNamn = (id, n) => { const s = KL.smhi.find(x => x.id === String(id)); if (s) return s.namn; return String(n || id).replace(/^.*? - /, "").replace(/:.*$/, ""); };
const klIArkiv = id => KL.idx && KL.idx.stationer.find(s => s.id === id);
function klStationLista() {
  const sel = $("klStation"); if (!sel) return; sel.textContent = "";
  const g1 = document.createElement("optgroup"); g1.label = "I arkivet";
  for (const s of (KL.idx ? KL.idx.stationer : [])) g1.appendChild(new Option(klNamn(s.id, s.namn) + " (" + s.id + ", från " + new Date(s.fran).getUTCFullYear() + ")", s.id));
  const g2 = document.createElement("optgroup"); g2.label = "Övriga aktiva SMHI-stationer (hämtas vid val)";
  for (const s of KL.smhi.filter(s => s.aktiv && !klIArkiv(s.id)).sort((a, b) => a.namn.localeCompare(b.namn, "sv"))) g2.appendChild(new Option(s.namn + " (" + s.id + ")", s.id));
  sel.append(g1, g2); sel.value = KL.st; if (sel.selectedIndex < 0 && KL.st) { sel.add(new Option("Station " + KL.st, KL.st)); sel.value = KL.st; }
}
function klRitaKarta() {
  const g = $("kKlim"); if (!g) return; g.textContent = ""; if (lage !== "klim") return;
  const px = vb.w / Math.max(1, $("karta").clientWidth);
  for (const s of KL.smhi) { if (!s.aktiv || klIArkiv(s.id)) continue; const p = tillKarta(s.lat, s.lon);
    g.appendChild(el("circle", { cx: p.x, cy: p.y, r: 2.4 * px, fill: "#94a3b8", stroke: "#475569", "stroke-width": 0.5 * px })); }
  for (const s of (KL.idx ? KL.idx.stationer : [])) { const p = tillKarta(s.lat, s.lon), v = s.id === KL.st;
    g.appendChild(el("circle", { cx: p.x, cy: p.y, r: (v ? 7 : 5) * px, fill: "#16a34a", stroke: v ? "#7c3aed" : "#14532d", "stroke-width": (v ? 2.5 : 1) * px })); }
  const v = KL.smhi.find(s => s.id === KL.st); if (v && !klIArkiv(v.id)) { const p = tillKarta(v.lat, v.lon); g.appendChild(el("circle", { cx: p.x, cy: p.y, r: 7 * px, fill: "none", stroke: "#7c3aed", "stroke-width": 2.5 * px })); }
}
function klNarmast(e, maxPx) {
  const p = kartPunkt(e), px = vb.w / Math.max(1, $("karta").clientWidth); let b = null, bd = (maxPx || 14) * px;
  const alla = (KL.idx ? KL.idx.stationer : []).concat(KL.smhi.filter(s => s.aktiv));
  for (const s of alla) { const q = tillKarta(s.lat, s.lon), d = Math.hypot(q.x - p.x, q.y - p.y) - (klIArkiv(s.id) ? 4 * px : 0); if (d < bd) { bd = d; b = s; } } return b;
}
function klKartKlick(e) { const s = klNarmast(e, 18); if (s) { KL.st = s.id; klSpara(); $("klStation").value = s.id; klValjStation(); } }
function klTips(e) { const s = klNarmast(e, 12); if (!s) { $("kTips").hidden = true; return true; } const a = klIArkiv(s.id);
  visaKTips(klNamn(s.id, s.namn) + " (" + s.id + ")\n" + (a ? "I arkivet: " + new Date(a.fran).getUTCFullYear() + "–" + new Date(a.till).getUTCFullYear() + ", " + a.par.length + " parametrar" : "Inte i arkivet än – klicka för att hämta"), e.clientX + 14, e.clientY + 14); return true; }

// ---------------- en station: meta + serier (bara de som behovs) ----------------
async function klValjStation() {
  KL.meta = null; KL.serie = {}; $("klResultat").textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = ""; klRitaKarta();
  const a = klIArkiv(KL.st); $("klBestall").hidden = !!a;
  if (!a) { const s = KL.smhi.find(x => x.id === KL.st); klStatus((s ? s.namn : "Stationen") + " finns inte i arkivet än. Tryck \"Hämta till arkivet\" – GitHub hämtar hela historiken från SMHI (1–3 min), sedan sparas den för alla."); return; }
  try { const r = await fetch(KL_URL + "/r2/klimat/" + KL.st + "/meta.json"); KL.meta = await r.json(); } catch (e) { klStatus("Kunde inte läsa arkivet (" + e.message + ")."); return; }
  const m = KL.meta, ar0 = new Date(m.t0).getUTCFullYear(), ar1 = new Date(m.t0 + (m.n - 1) * 3600e3).getUTCFullYear();
  const pn = { 1: "T", 39: "Td", 3: "vindriktning", 4: "vind", 21: "by", 12: "sikt", 13: "väder", 16: "molnmängd", 36: "molnbas", 28: "molnlager", 9: "tryck", 7: "nederbörd" };
  klStatus(klNamn(m.id, m.namn) + " · " + ar0 + "–" + ar1 + " · " + Object.entries(m.par).filter(([k]) => pn[k]).map(([k, x]) => pn[k] + " från " + new Date(x.fran).getUTCFullYear()).join(", ") + " · byggd " + (m.byggd || "").slice(0, 10));
  if (!$("klAr0").value) $("klAr0").placeholder = ar0; if (!$("klAr1").value) $("klAr1").placeholder = ar1;
}
async function klSerie(p) {
  if (KL.serie[p]) return KL.serie[p]; const info = KL.meta && KL.meta.par[String(p)]; if (!info) return null;
  const r = await fetch(KL_URL + "/r2/klimat/" + KL.st + "/p" + p + ".bin.gz"); if (!r.ok) return null;
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const a = new Int16Array(buf), sk = info.skala, fs = info.forskj;
  KL.serie[p] = i => { const x = a[i]; return x === -32768 || x === undefined ? NaN : x * sk + fs; };
  return KL.serie[p];
}
// 30/11 (Jakob): synligt att något händer medan GitHub hämtar - rörlig stapel + sekunder
function klForlopp(pa, t0) {
  const f = $("klForlopp"); if (!f) return; clearInterval(KL.forloppTimer); f.hidden = !pa; if (!pa) return;
  const txt = $("klForloppText"), upd = () => { const s_ = Math.round((Date.now() - t0) / 1000); txt.textContent = "Hämtar från SMHI via GitHub … " + Math.floor(s_ / 60) + ":" + p2(s_ % 60) + " (brukar ta 1–2 min)"; };
  upd(); KL.forloppTimer = setInterval(upd, 1000); }
async function klBestall() {
  const b = $("klBestall"); b.disabled = true;
  try { const r = await fetch(KL_URL + "/klimat/bestall?st=" + KL.st); const j = await r.json();
    if (j.fel) { klStatus("Beställningen gick inte: " + j.fel); b.disabled = false; return; }
    if (j.status === "finns") { await klIndex(); klValjStation(); b.disabled = false; return; }
    klStatus("Beställd " + (j.tid || "").slice(11, 16) + "Z – GitHub hämtar hela historiken från SMHI (brukar ta 1–2 min) …");
    const t0 = Date.now(), st = KL.st; clearInterval(KL.bestallTimer); klForlopp(true, t0);
    KL.bestallTimer = setInterval(async () => {
      if (KL.st !== st || Date.now() - t0 > 15 * 60e3) { clearInterval(KL.bestallTimer); klForlopp(false); b.disabled = false; if (KL.st === st) klStatus("Det tog för lång tid – försök igen om en stund."); return; }
      try { const r2 = await fetch(KL_URL + "/r2/klimat/" + st + "/meta.json", { cache: "no-store" }); if (r2.ok) { clearInterval(KL.bestallTimer); klForlopp(false); b.disabled = false; await klIndex(); await klValjStation(); klStatus($("klStInfo").textContent + " · Klar – tryck Räkna."); } } catch (e) {} }, 10e3);
  } catch (e) { klStatus("Beställningen gick inte (" + e.message + ")."); b.disabled = false; }
}

// ---------------- villkoren ----------------
function klVillkorRita() {
  const box = $("klVillkor"); box.textContent = "";
  KL.villkor.forEach((v, k) => {
    const rad = document.createElement("div"); rad.className = "pkontroller"; rad.style.margin = "2px 0";
    const s = document.createElement("select"); for (const [x, o] of Object.entries(KL_STOR)) s.add(new Option(o.n + " (" + o.e + ")", x)); s.value = v.s;
    const op = document.createElement("select"); for (const [x, t] of [[">=", "minst"], ["<=", "högst"], ["mellan", "mellan"]]) op.add(new Option(t, x)); op.value = v.op;
    const a = document.createElement("input"), b = document.createElement("input"), och = document.createElement("span"), bort = document.createElement("button");
    a.className = b.className = "koord"; a.style.width = b.style.width = "5em"; a.inputMode = b.inputMode = "decimal"; a.value = v.a; b.value = v.b ?? ""; och.textContent = "och"; b.hidden = och.hidden = v.op !== "mellan";
    bort.className = "sek liten"; bort.textContent = "✕"; bort.title = "Ta bort villkoret";
    const upd = () => { v.s = s.value; v.op = op.value; v.a = a.value; v.b = b.value; b.hidden = och.hidden = v.op !== "mellan"; klSpara(); };
    s.addEventListener("change", upd); op.addEventListener("change", upd); a.addEventListener("input", upd); b.addEventListener("input", upd);
    bort.addEventListener("click", () => { KL.villkor.splice(k, 1); klSpara(); klVillkorRita(); });
    rad.append(s, op, a, och, b, bort); box.appendChild(rad); });
}
const klNum = x => parseFloat(String(x).replace(",", ".").replace("−", "-"));
function klUppfyller(v, x) {
  if (!isFinite(x)) return false; const a = klNum(v.a), b = klNum(v.b);
  if (v.op === ">=") return x >= a; if (v.op === "<=") return x <= a;
  if (v.s === "dd" && a > b) return x >= a || x <= b;   // sektor over norr (t.ex. 330-30)
  return x >= Math.min(a, b) && x <= Math.max(a, b);
}
// "Fyll från senaste observationen": stationens senaste timme (Observationer/mellanservern /obs)
async function klFranNu() {
  let d = typeof OBV !== "undefined" && OBV.data ? OBV.data : null;
  if (!d) try { d = await (await fetch(KL_URL + "/obs")).json(); } catch (e) {}
  const s = d && (d.st || []).find(x => String(x.id) === KL.st);
  if (!s) { klStatus("Ingen aktuell observation från stationen (den finns inte bland SMHI:s timvärden just nu)."); return; }
  const v = s.v, ff = v[4] * KL_KT, nu = new Date(), V = [];
  if (isFinite(ff)) V.push({ s: "ff", op: "mellan", a: Math.max(0, Math.round(ff - 4)), b: Math.round(ff + 4) });
  if (isFinite(v[3]) && ff >= 3) V.push({ s: "dd", op: "mellan", a: Math.round((v[3] + 330) % 360), b: Math.round((v[3] + 30) % 360) });
  if (isFinite(v[1]) && isFinite(v[39])) { const sp = v[1] - v[39]; V.push({ s: "spr", op: "mellan", a: Math.max(0, Math.round((sp - 1) * 10) / 10), b: Math.round((sp + 1) * 10) / 10 }); }
  KL.villkor = V; $("klDatum").value = nu.toISOString().slice(0, 10); const h = nu.getUTCHours(); KL.h0 = (h + 21) % 24; KL.h1 = (h + 3) % 24; $("klH0").value = KL.h0; $("klH1").value = KL.h1;
  klSpara(); klVillkorRita();
  klStatus("Villkoren satta från " + s.n + " " + new Date(d.t).toISOString().slice(11, 16) + "Z: vind " + klTal(ff) + " kt" + (isFinite(v[3]) ? " från " + Math.round(v[3]) + "°" : "") + ", T − Td " + klTal(v[1] - v[39], 1) + " °C. Ändra gärna och tryck Räkna.");
}

// ---------------- rakna ----------------
async function klRakna() {
  if (!KL.meta) { const b = $("klBestall");
    if (b && !b.hidden) { klStatus("Stationen finns inte i arkivet än – tryck \"Hämta till arkivet\" först (tar ca 1–2 min), sedan Räkna."); b.classList.remove("klPuls"); void b.offsetWidth; b.classList.add("klPuls"); }
    else klStatus("Välj en station som finns i arkivet först."); return; }
  const M = KL_STOR[KL.mal], beh = new Set(M.p); for (const v of KL.villkor) for (const p of KL_STOR[v.s].p) beh.add(p);
  klStatus("Läser " + beh.size + " parametrar …");
  const D = {}; for (const p of beh) { const f = await klSerie(p); if (f) D[p] = f; }
  const saknas = M.p.every(p => !D[p]); if (saknas) { klStatus(klNamn(KL.meta.id, KL.meta.namn) + " har inte " + M.n.toLowerCase() + "."); return; }
  for (const v of KL.villkor) if (KL_STOR[v.s].p.some(p => !D[p]) && !(v.s === "bas")) { klStatus(klNamn(KL.meta.id, KL.meta.namn) + " saknar " + KL_STOR[v.s].n.toLowerCase() + " – ta bort det villkoret."); return; }
  const fx = (s, i) => { try { return KL_STOR[s].f(D, i); } catch (e) { return NaN; } };
  const m = KL.meta, dat = $("klDatum").value ? new Date($("klDatum").value + "T12:00:00Z") : new Date(), dag = 86400e3;
  const mittDag = (Date.UTC(2001, dat.getUTCMonth(), dat.getUTCDate()) - Date.UTC(2001, 0, 1)) / dag, dd = +KL.dagar || 0;
  const h0 = +KL.h0, h1 = +KL.h1, ar0 = +KL.ar0 || 0, ar1 = +KL.ar1 || 9999, troskel = klNum(KL.malV), under = KL.malOp === "<";
  const varden = [], dagMin = new Map(); let n = 0, traff = 0; const dagar = new Set(), dagarTraff = new Set(), arSet = new Set();
  const t00 = performance.now();
  for (let i0 = 0; i0 < m.n; i0 += 24) {
    const t = m.t0 + i0 * 3600e3, d = new Date(t), ar = d.getUTCFullYear(); if (ar < ar0 || ar > ar1) continue;
    const doy = (Date.UTC(2001, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2001, 0, 1)) / dag; let avst = Math.abs(doy - mittDag); avst = Math.min(avst, 365 - avst);
    if (avst > dd + 1) continue;
    for (let i = i0; i < Math.min(m.n, i0 + 24); i++) {
      const tt = m.t0 + i * 3600e3, h = Math.floor(tt / 3600e3) % 24, dk = Math.floor(tt / dag);
      if (h0 <= h1 ? (h < h0 || h > h1) : (h < h0 && h > h1)) continue;
      const di = new Date(tt), dy = (Date.UTC(2001, di.getUTCMonth(), di.getUTCDate()) - Date.UTC(2001, 0, 1)) / dag; let a2 = Math.abs(dy - mittDag); a2 = Math.min(a2, 365 - a2); if (a2 > dd) continue;
      const x = fx(KL.mal, i); if (!isFinite(x)) continue;
      let ok = true; for (const v of KL.villkor) if (!klUppfyller(v, fx(v.s, i))) { ok = false; break; } if (!ok) continue;
      n++; varden.push(x); dagar.add(dk); arSet.add(di.getUTCFullYear());
      const hit = under ? x < troskel : x >= troskel; if (hit) { traff++; dagarTraff.add(dk); }
      const q = dagMin.get(dk); if (!q || (under ? x < q[0] : x > q[0])) dagMin.set(dk, [x, tt]);
    }
  }
  const ms = Math.round(performance.now() - t00);
  klVisa({ M, n, traff, varden, dagar: dagar.size, dagarTraff: dagarTraff.size, ar: [...arSet].sort((a, b) => a - b), dagMin, troskel, under, ms });
}
function klVisa(R) {
  const box = $("klResultat"), M = R.M, e = M.e; box.textContent = ""; $("klHist").textContent = ""; $("klLista").textContent = "";
  const villT = KL.villkor.map(v => KL_STOR[v.s].n.toLowerCase() + " " + (v.op === "mellan" ? klTal(klNum(v.a)) + "–" + klTal(klNum(v.b)) : (v.op === ">=" ? "≥ " : "≤ ") + klTal(klNum(v.a))) + " " + KL_STOR[v.s].e).join(", ");
  const dat = $("klDatum").value || "i dag", h = +KL.h0 === 0 && +KL.h1 === 23 ? "alla timmar" : "kl " + p2(+KL.h0) + "–" + p2(+KL.h1) + "Z";
  const rub = document.createElement("p"); rub.style.margin = "6px 0"; rub.innerHTML = "";
  rub.append(klNamn(KL.meta.id, KL.meta.namn) + " · " + dat + " ± " + KL.dagar + " dygn · " + h + (R.ar.length ? " · " + R.ar[0] + "–" + R.ar[R.ar.length - 1] + " (" + R.ar.length + " år)" : "") + (villT ? " · när " + villT : ""));
  box.appendChild(rub);
  if (!R.n) { box.append("Inga timmar uppfyller villkoren (och har " + M.n.toLowerCase() + "). Vidga villkoren eller årstiden."); return; }
  const v = R.varden.sort((a, b) => a - b), pc = q => v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))], d = M.e === "ft" || M.e === "m" ? 0 : 1;
  const tab = document.createElement("table"); tab.className = "obvstat";
  const rad = (a, b) => { const tr = document.createElement("tr"), t1 = document.createElement("th"), t2 = document.createElement("td"); t1.textContent = a; t2.textContent = b; tr.append(t1, t2); tab.appendChild(tr); };
  rad("Underlag", R.n + " timmar på " + R.dagar + " dygn" + (R.n < 200 ? " – LITET UNDERLAG" : ""));
  rad((R.under ? "Under " : "Minst ") + klTal(R.troskel) + " " + e, klTal(100 * R.traff / R.n, 1) + " % av timmarna (" + R.traff + ") · " + klTal(100 * R.dagarTraff / R.dagar, 1) + " % av dygnen (" + R.dagarTraff + ")");
  rad("Lägsta / högsta", klTal(v[0], d) + " / " + klTal(v[v.length - 1], d) + " " + e);
  rad("Percentiler", "1 %: " + klTal(pc(0.01), d) + " · 5 %: " + klTal(pc(0.05), d) + " · 10 %: " + klTal(pc(0.1), d) + " · median: " + klTal(pc(0.5), d) + " · 90 %: " + klTal(pc(0.9), d) + " " + e);
  box.appendChild(tab);
  if (R.traff === 0) { const p = document.createElement("p"); p.style.margin = "4px 0"; p.style.fontWeight = "700";
    p.textContent = "Har aldrig hänt i underlaget (" + R.n + " timmar). " + (R.n >= 500 ? "Går det dit är det ovanligt för läget." : "Underlaget är dock litet."); box.appendChild(p); }
  // fordelning
  const sv = $("klHist"); let kanter;
  if (M.e === "ft") kanter = [0, 200, 300, 500, 800, 1000, 1500, 2000, 3000, 5000, 1e9]; else if (KL.mal === "vis") kanter = [0, 800, 1500, 3000, 5000, 8000, 10000, 1e9];
  else { const sp = Math.max(1e-6, v[v.length - 1] - v[0]), st = [0.5, 1, 2, 5, 10, 20, 50].find(q => sp / q <= 14) || 100; kanter = []; for (let x = Math.floor(v[0] / st) * st; x <= v[v.length - 1] + st * 0.001; x += st) kanter.push(+x.toFixed(6)); kanter.push(kanter[kanter.length - 1] + st); }
  const nb = kanter.length - 1, c = new Array(nb).fill(0); for (const x of v) { let k = kanter.findIndex((a, j) => j < nb && x >= a && x < kanter[j + 1]); if (k < 0) k = nb - 1; c[k]++; }
  const W = 380, H = 150, xL = 34, xR = W - 6, yT = 8, yB = H - 32, bw = (xR - xL) / nb, ymax = Math.max(1, ...c) / R.n * 100, Y = q => yB - q / ymax * (yB - yT);
  sv.setAttribute("viewBox", "0 0 " + W + " " + H); sv.style.width = "100%"; const dim = ledFarg("--dim"), fg = ledFarg("--fg");
  for (const q of [0, ymax / 2, ymax]) sv.appendChild(el("text", { x: xL - 4, y: Y(q) + 3, "font-size": 9, "text-anchor": "end", fill: dim }, Math.round(q) + " %"));
  c.forEach((k, j) => { const q = 100 * k / R.n, a = kanter[j], b = kanter[j + 1], x0 = xL + j * bw, hit = R.under ? b <= R.troskel : a >= R.troskel;
    const r = el("rect", { x: x0 + 1, y: Y(q), width: bw - 2, height: yB - Y(q), fill: hit ? "#dc2626" : "#60a5fa" }); const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
    t.textContent = klTal(a, d) + (b < 1e8 ? "–" + klTal(b, d) : "+") + " " + e + ": " + k + " timmar (" + klTal(q, 1) + " %)"; r.appendChild(t); sv.appendChild(r);
    sv.appendChild(el("text", { x: x0 + bw / 2, y: yB + 11, "font-size": 8.5, "text-anchor": "middle", fill: dim }, b < 1e8 ? (M.e === "ft" ? String(a) : klTal(a, d)) : "≥" + klTal(a, d))); });
  sv.appendChild(el("line", { x1: xL, x2: xR, y1: yB, y2: yB, stroke: fg, "stroke-width": 0.8 }));
  sv.appendChild(el("text", { x: (xL + xR) / 2, y: yB + 25, "font-size": 9.5, "text-anchor": "middle", fill: dim }, M.n + " (" + e + ") · andel av timmarna · rött = " + (R.under ? "under" : "minst") + " tröskeln"));
  // lagsta (eller hogsta) fallen, ett per dygn
  const L = [...R.dagMin.values()].sort((a, b) => R.under ? a[0] - b[0] : b[0] - a[0]).slice(0, 12), ut = $("klLista");
  const h4 = document.createElement("b"); h4.textContent = (R.under ? "Lägsta" : "Högsta") + " fallen (ett per dygn):"; ut.appendChild(h4);
  const ul = document.createElement("div"); ul.style.fontSize = "12px"; ul.style.columns = "2"; for (const [x, t] of L) { const r = document.createElement("div"); r.textContent = klDatumText(t) + "  " + klTal(x, d) + " " + e; ul.appendChild(r); } ut.appendChild(ul);
  const not = document.createElement("p"); not.className = "karttips"; not.style.margin = "4px 0";
  not.textContent = "Räknat på " + R.ms + " ms. Timmar inom samma väderläge hänger ihop - räkna hellre i dygn än i timmar. Mätsätten har bytts (manuellt → automat/ceilometer) - välj gärna bara senare år. Väljer man \"bara 2000 och senare\" blir jämförelsen rättvisare för molnbas och sikt.";
  ut.appendChild(not); klStatus("Klart.");
}

// ---------------- flik ----------------
function klimLage(nytt) {
  const pa = nytt === "klim", v = $("vyKlim"); if (!v) return; v.hidden = !pa; $("flikKlim").setAttribute("aria-selected", String(pa)); document.body.classList.toggle("klim", pa);
  if (!pa) { const g = $("kKlim"); if (g) g.textContent = ""; return; }
  $("underrubrik").textContent = "Klimat · statistik ur SMHI:s stationsobservationer (hela historiken)";
  if (!KL.idx) klIndex().then(klValjStation); else { klRitaKarta(); if (!KL.meta) klValjStation(); }
}
(function klimInit() {
  if (!$("flikKlim")) return;
  const fyll = (id, k) => { const e = $(id); e.value = KL[k]; e.addEventListener("input", () => { KL[k] = e.value; klSpara(); }); };
  fyll("klDagar", "dagar"); fyll("klH0", "h0"); fyll("klH1", "h1"); fyll("klAr0", "ar0"); fyll("klAr1", "ar1"); fyll("klMalV", "malV");
  const ms = $("klMal"); for (const [x, o] of Object.entries(KL_STOR)) if (x !== "dd") ms.add(new Option(o.n, x)); ms.value = KL.mal;
  const enh = () => { $("klMalEnh").textContent = KL_STOR[KL.mal].e; }; enh();
  ms.addEventListener("change", () => { KL.mal = ms.value; const std = { bas: 500, vis: 1500, ff: 25, fx: 35, T: 0, Td: 0, spr: 1, N: 7, p: 1000, rr: 1 }; KL.malV = std[KL.mal] ?? 0; $("klMalV").value = KL.malV; KL.malOp = ["bas", "vis", "T", "spr", "p"].includes(KL.mal) ? "<" : ">="; $("klMalOp").value = KL.malOp; enh(); klSpara(); });
  $("klMalOp").value = KL.malOp; $("klMalOp").addEventListener("change", e => { KL.malOp = e.target.value; klSpara(); });
  $("klDatum").value = new Date().toISOString().slice(0, 10);
  $("klStation").addEventListener("change", e => { KL.st = e.target.value; klSpara(); klValjStation(); });
  $("klBestall").addEventListener("click", klBestall); $("klRakna").addEventListener("click", () => klRakna().catch(e => klStatus("Fel: " + e.message)));
  $("klLagg").addEventListener("click", () => { KL.villkor.push({ s: "ff", op: ">=", a: 20, b: "" }); klSpara(); klVillkorRita(); });
  $("klNu").addEventListener("click", klFranNu);
  klVillkorRita();
  $("flikKlim").addEventListener("click", () => bytLage("klim"));
  new MutationObserver(() => { if (lage === "klim") klRitaKarta(); }).observe($("karta"), { attributes: true, attributeFilter: ["viewBox"] });
  if (typeof lage !== "undefined" && lage === "klim") klimLage("klim");
})();
