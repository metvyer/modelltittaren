// bris.js - 1/12 kvall: BRIS (MET Norways AI-ensemble) i fliken Sannolikhet, valet "Modell". Global BRI (BR = Brandrisk).
// 50 medlemmar, 6 h-steg till ca +258 h. Marktryck: medel som isobarer, spridning (std mellan medlemmarna) som färg.
// Nederbörd 6 h: sannolikhet över en gräns eller medel, som färg.
// PÅ BESTÄLLNING (Jakob 1/12 21:19): inget hämtas förrän någon trycker Hämta tryck / nederbörd / båda. Mellanservern
// (/bris/bestall) startar GitHub (bris.yml, verktyg/bris.py), som lägger varje tid i R2 bris/ så fort den är klar.
// Sidan frågar efter index var 20:e s medan det pågår och visar det som hunnit komma. Sparade körningar (högst 4) kan väljas.
// Data: MET Norway, CC BY 4.0. Bris är märkt "staging" hos met.no - namn och fält kan ändras utan förvarning.
// 2/12 (Jakob): samma panel även för ECMWF AIFS ENS och IFS ENS (00Z) via dynamical.org - BRI.ens väljer, R2 <ens>/
const BRIS_MS = "https://modelltittaren.metvyer.workers.dev/", brisR2 = () => BRIS_MS + "r2/" + BRI.ens + "/";
const BRIS_ENS = { bris: { namn: "Bris", lang: "Bris (MET Norway, AI, 50 medlemmar)", kalla: "Data: MET Norway (Bris, märkt \"staging\"), CC BY 4.0.",
    om: "MET Norways AI-modell (checkpoint <i>calm-coriolis</i>, körs med bris-inference), 2,5 km över Norden inbäddad i en grövre global modell, 6 h steg till 10 dygn. " +
      "<b>Alla 50 medlemmar startar från exakt samma analys</b> – inga störda begynnelsevärden. Spridningen kommer bara från slumpen inne i modellen och växer långsamt: över Skandinavien ca 0,4 hPa vid +24 h och 1 hPa vid +72 h, mot flera hPa i AIFS/IFS. " +
      "Bris är alltså <b>för säker de första 2–3 dygnen</b> – smal spridning där betyder inte att prognosen är säker. Från ca dag 5 växer spridningen snabbt (ca 8 hPa vid +192 h). Kluster med Bris dag 2–3 säger därför lite, och i \"alla modeller\" bidrar Bris då med 50 nästan likadana medlemmar." },
  aifs: { namn: "AIFS ENS", lang: "AIFS ENS (ECMWF, AI, 51 medlemmar, 00/06/12/18Z)", kalla: "Data: ECMWF AIFS ENS forecast data processed by dynamical.org from ECMWF Open Data, CC BY 4.0.",
    om: "ECMWF:s AI-ensemble: 50 störda medlemmar + kontroll, 4 körningar per dygn, 6 h steg till 15 dygn. Startar från samma störda begynnelsevärden som IFS ENS (dataassimilationsensemble + singulärvektorer), så spridningen finns redan från början. " +
      "Öppna data i 0,25° (ca 20 km) omräknat till kartan – grövre än Bris, så lokala detaljer jämnas ut. Hämtas från dynamical.org (ideell förening som paketerar ECMWF:s öppna data)." },
  ifs: { namn: "IFS ENS", lang: "IFS ENS (ECMWF, fysikmodell, 51 medlemmar, bara 00Z)", kalla: "Data: ECMWF IFS ENS forecast data processed by dynamical.org from ECMWF Open Data, CC BY 4.0.",
    om: "ECMWF:s fysikbaserade ensemble: 50 störda medlemmar + kontroll med störda begynnelsevärden och stokastisk fysik – referensen som AI-modellerna jämförs mot. " +
      "Via dynamical.org finns bara 00Z-körningen, och den kommer ca ett dygn efter (så IFS är oftast äldre än AIFS). 0,25° omräknat till kartan." } };
const BRIS_SPRID = [[1, "#fef9c3"], [2, "#fde68a"], [3, "#fbbf24"], [4, "#f97316"], [6, "#dc2626"], [8, "#9d174d"], [12, "#581c87"]];   // hPa
const BRIS_NBP = [[5, "#dbeafe"], [10, "#bfdbfe"], [20, "#93c5fd"], [30, "#60a5fa"], [50, "#2563eb"], [70, "#1d4ed8"], [90, "#312e81"]];   // %
const BRIS_NBM = [[0.2, "#ecfccb"], [0.5, "#bef264"], [1, "#4ade80"], [2, "#16a34a"], [5, "#0ea5e9"], [10, "#2563eb"], [20, "#7c3aed"]];   // mm/6 h
const BRIS_FARG = { sprid: "Spridning tryck", nbp: "Nederbörd – sannolikhet", nbm: "Nederbörd – medel", av: "Ingen färg" };
let BRI = { ens: BRIS_ENS[lasa("mt:brisEns")] ? lasa("mt:brisEns") : "bris", modell: lasa("mt:pModell") === "bris" ? "bris" : "meps", idx: null, dtg: null, i: null, falt: new Map(), status: null,
  medel: lasa("mt:brisMedel") !== "nej", farg: BRIS_FARG[lasa("mt:brisFarg")] ? lasa("mt:brisFarg") : "sprid", gr: +(lasa("mt:brisGr") || 1) || 1,
  steg: [2, 4, 5].includes(+lasa("mt:brisSteg")) ? +lasa("mt:brisSteg") : 4, et: [], nyckel: "", poll: null };
const brisPa = () => typeof lage !== "undefined" && lage === "p" && !(typeof fav !== "undefined" && fav) && BRI.modell === "bris";
const brisK = () => BRI.idx && BRI.dtg ? BRI.idx.korningar[BRI.dtg] : null;
const brisDtgTxt = d => !d ? "senaste" : (+d.slice(6, 8)) + "/" + (+d.slice(4, 6)) + " " + d.slice(9, 11) + "Z";

async function brisLasIndex() {
  BRI.idx = null;
  try { const r = await fetch(brisR2() + "index.json?t=" + Math.floor(Date.now() / 15e3), { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (r.ok) { const g = await r.json(); BRI.idx = g.korningar ? g : { korningar: {} }; } else if (r.status === 404) BRI.idx = { korningar: {} }; } catch (e) {}
  if (!BRI.idx) BRI.idx = { korningar: {} };
  try { const r = await fetch(BRIS_MS + "bris/status", { cache: "no-store", signal: AbortSignal.timeout(25000) }); if (r.ok) BRI.status = await r.json(); } catch (e) {}
}
async function brisFil(K, dtg, typ, i) {
  const k = BRI.ens + ":" + dtg + ":" + typ + ":" + i; if (BRI.falt.has(k)) return BRI.falt.get(k);
  const r = await fetch(brisR2() + dtg + "/" + typ + "_" + i + ".bin.gz", { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(typ + "-fil saknas (" + r.status + ")");
  let buf = await r.arrayBuffer();
  if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = K.ny * K.nx; let ut;
  if (typ === "p") { const u = new Uint16Array(buf, 0, 2 * n), m = new Float32Array(n), s = new Float32Array(n);
    for (let j = 0; j < n; j++) { m[j] = u[j] === 65535 ? NaN : u[j] * K.medelSteg; s[j] = u[n + j] === 65535 ? NaN : u[n + j] * K.spridSteg; } ut = { m, s }; }
  else { const u = new Uint16Array(buf, 0, n), m = new Float32Array(n); for (let j = 0; j < n; j++) m[j] = u[j] === 65535 ? NaN : u[j] * (K.nbSteg || 0.01);
    ut = { m, antal: K.nbGr.map((g, q) => new Uint8Array(buf, 2 * n + q * n, n)) }; }
  BRI.falt.set(k, ut); if (BRI.falt.size > 40) BRI.falt.delete(BRI.falt.keys().next().value); return ut;
}
const brisO = K => ({ x0: K.x0, y0: K.y0, s: K.s, nx: K.nx, ny: K.ny, y1: K.y0 + (K.ny - 1) * K.s });
function brisTidTxt(K, t) {
  const d = new Date(t), h = Math.round((t - K.ref) / 3600e3);
  return ["sön", "mån", "tis", "ons", "tor", "fre", "lör"][d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1) + " " + p2(d.getUTCHours()) + "Z (+" + h + " h)";
}
const brisHar = (K, typ, i) => !!(K && K[typ] && K[typ].klara && K[typ].klara.includes(i));
// pågående beställning för vald körning (senaste 45 min) som inte är klar
function brisPagar() {
  const K = brisK(), b = BRI.status && BRI.status.bestallningar || [], nu = Date.now(), e = BRI.ens;
  const nyast = Object.keys(BRI.idx && BRI.idx.korningar || {}).sort().pop() || "";
  const passar = x => e === "bris" ? x.dtg === BRI.dtg : (x.dtg === e + ":" + (BRI.dtg || "senaste") || (x.dtg === e + ":senaste" && (!BRI.dtg || BRI.dtg === nyast)));
  return b.filter(x => x.status === 204 && passar(x) && nu - Date.parse(x.tid) < 45 * 60e3).some(x => {
    const nt = K ? K.tider.length : 44, pK = K ? (K.p.klara || []).length : 0, nK = K ? (K.nb.klara || []).length : 0;
    return (x.vad !== "nb" && pK < nt) || (x.vad !== "p" && nK < nt - 1); });
}

// ---------- panelen ----------
function brisLage() {
  const pa = brisPa(); document.body.classList.toggle("bris", pa);
  const bp = $("brisPanel"); if (bp) bp.hidden = !pa; const kt = $("kartTidBris"); if (kt) kt.hidden = !pa;
  if (!pa) { const g = $("kBris"); if (g) g.textContent = ""; BRI.nyckel = ""; clearTimeout(BRI.poll); BRI.poll = null; return; }
  const u = $("underrubrik"); if (u) u.textContent = "Sannolikhet · " + BRIS_ENS[BRI.ens].lang + " – marktryck och nederbörd på beställning";
  brisUppdatera(true);
}
async function brisUppdatera(forsta) {
  if (forsta) $("brisHamtInfo").textContent = "Läser vad som finns sparat …";
  await brisLasIndex(); if (!brisPa()) return;
  const kor = Object.keys(BRI.idx.korningar).sort().reverse(), sen = BRI.ens === "bris" ? BRI.status && BRI.status.senaste : null;
  const val = [...kor]; if (sen && !val.includes(sen)) val.unshift(sen); if (BRI.ens !== "bris") val.unshift("");
  if (BRI.dtg === null || !val.includes(BRI.dtg)) BRI.dtg = kor[0] || sen || (BRI.ens !== "bris" ? "" : null);
  if (BRI.dtg === "" && BRI.vantar === BRI.ens && kor.length) { BRI.dtg = kor[0]; BRI.vantar = null; BRI.i = null; }   // beställd "senaste" har kommit
  const sk = $("brisKor"); sk.textContent = "";
  for (const d of val) { if (d === "") { sk.add(new Option("Senaste hos ECMWF/dynamical.org – beställ med knapparna", "")); continue; }
    const K = BRI.idx.korningar[d], nt = K ? K.tider.length : 44, pk = K ? K.p.klara.length : 0, nk = K ? K.nb.klara.length : 0;
    const txt = brisDtgTxt(d) + (d === sen ? " (senaste)" : "") + " – " + (!K || (!pk && !nk) ? "inget hämtat" : "tryck " + (pk >= nt ? "✓" : pk + "/" + nt) + ", nederbörd " + (nk >= nt - 1 ? "✓" : nk + "/" + (nt - 1)));
    sk.add(new Option(txt, d)); }
  if (!val.length) sk.add(new Option("ingen körning (met.no svarar inte?)", ""));
  sk.value = BRI.dtg || "";
  $("brisKalla").textContent = BRIS_ENS[BRI.ens].kalla; $("brisOmText").innerHTML = BRIS_ENS[BRI.ens].om; $("brisOmRub").textContent = "Om " + BRIS_ENS[BRI.ens].namn;
  if (KLU.pa) await klLasIndex();
  brisFyllTider(); brisHamtRad(); klPanel(); brisRita();
  clearTimeout(BRI.poll); BRI.poll = brisPagar() ? setTimeout(() => { if (brisPa()) brisUppdatera(false); }, 20000) : null;
}
function brisFyllTider() {
  const K = brisK(), sel = $("brisTid"); sel.textContent = "";
  if (!K) { sel.add(new Option("– inget hämtat –", "")); BRI.i = null; return; }
  const nu = Date.now(), finns = i => brisHar(K, "p", i) || brisHar(K, "nb", i);
  for (const [i, t] of K.tider.entries()) { const o = new Option(brisTidTxt(K, t) + (finns(i) ? "" : " – ej hämtad"), String(i)); o.disabled = !finns(i); sel.add(o); }
  if (BRI.i === null || BRI.i >= K.tider.length || !finns(BRI.i)) { let i = K.tider.findIndex((t, j) => t >= nu - 3 * 3600e3 && finns(j)); if (i < 0) i = K.tider.findIndex((t, j) => finns(j)); BRI.i = i < 0 ? null : i; }
  sel.value = BRI.i === null ? "" : String(BRI.i);
}
function brisHamtRad() {
  const K = brisK(), info = $("brisHamtInfo"), sen = BRI.ens === "bris" && BRI.status ? BRI.status.senaste : null;
  const nt = K ? K.tider.length : 44, pk = K ? K.p.klara.length : 0, nk = K ? K.nb.klara.length : 0;
  const ingen = BRI.ens === "bris" && !BRI.dtg;
  $("brisHamtP").disabled = ingen || pk >= nt; $("brisHamtNb").disabled = ingen || nk >= nt - 1; $("brisHamtB").disabled = ingen || (pk >= nt && nk >= nt - 1);
  let t = "";
  if (!BRI.dtg && BRI.ens !== "bris") t = brisPagar() ? "⏳ Beställt – senaste körningen hämtas (tar några minuter). Den dyker upp i listan Körning när de första tiderna är klara." : "Tryck Hämta tryck, Hämta nederbörd eller Hämta båda – den senaste kompletta " + BRIS_ENS[BRI.ens].namn + "-körningen hämtas (" + (BRI.ens === "ifs" ? "bara 00Z, kommer ofta först dagen efter" : "var 6:e timme") + "). Går fort: oftast några minuter.";
  else if (!BRI.dtg) t = "Ingen Bris-körning hittades.";
  else if (brisPagar()) t = "⏳ Hämtar " + BRIS_ENS[BRI.ens].namn + " " + brisDtgTxt(BRI.dtg) + " – det tar en stund (" + (BRI.ens === "bris" ? "ca 15 min för trycket, lika länge för nederbörden" : "oftast några minuter") + "). Klart hittills: tryck " + pk + "/" + nt + ", nederbörd " + nk + "/" + (nt - 1) + ". Du kan titta på de tider som är klara.";
  else if (!pk && !nk) t = "Inget hämtat för den här körningen. Tryck Hämta tryck, Hämta nederbörd eller Hämta båda (tryck först).";
  else t = "Sparat: tryck " + pk + "/" + nt + ", nederbörd " + nk + "/" + (nt - 1) + "." + (sen && sen !== BRI.dtg ? " Nyare körning finns: " + brisDtgTxt(sen) + " (välj den i Körning)." : "");
  info.textContent = t; info.classList.toggle("pagar", brisPagar());
  $("brisInfo").textContent = K ? "Körning " + brisDtgTxt(BRI.dtg) + " · " + K.medl + " medlemmar · " + (K.s * 2.5) + " km · " + K.tider.length + " tider (6 h)" + (BRI.idx.skapad ? " · senast uppdaterad " + BRI.idx.skapad.slice(11, 16) + "Z" : "") : (BRI.dtg ? "Körning " + brisDtgTxt(BRI.dtg) + " · inget hämtat" : "–");
}
async function brisBestall(vad) {
  if (!BRI.dtg && BRI.ens === "bris") return; const info = $("brisHamtInfo"); if (!BRI.dtg) BRI.vantar = BRI.ens;
  info.textContent = "Beställer …";
  try { const r = await fetch(BRIS_MS + "bris/bestall?vad=" + vad + "&modell=" + BRI.ens + (BRI.dtg ? "&dtg=" + BRI.dtg : ""), { cache: "no-store", signal: AbortSignal.timeout(30000) }), j = await r.json();
    if (j.fel) { info.textContent = "Kunde inte beställa: " + j.fel; return; }
    info.textContent = j.status === "pagar" ? "Hämtningen pågår redan – " + brisDtgTxt(String(j.dtg).replace(/^[a-z]+:/, "").replace("senaste", "")) + "." : "Beställt – GitHub startar om 1–2 minuter. Tiderna dyker upp här efter hand.";
  } catch (e) { info.textContent = "Kunde inte beställa: " + e.message; return; }
  setTimeout(() => brisUppdatera(false), 4000);
}
// ---------- KLUSTER (2/12, Jakob "Kör"): 2-5 troliga utvecklingar för Skandinavien, verktyg/kluster.py ----------
const KLU_SET = { alla: "Alla modeller tillsammans", bris: "Bara Bris", aifs: "Bara AIFS ENS", ifs: "Bara IFS ENS" };
const KLU_F = { 1: "dag 2–3", 2: "dag 4–5", 3: "dag 6–8", 4: "dag 9–12" };
let KLU = { pa: lasa("mt:klPa") === "ja", idx: null, set: KLU_SET[lasa("mt:klSet")] ? lasa("mt:klSet") : "alla", f: +(lasa("mt:klF") || 2) || 2, t: 0, val: 0, bin: new Map() };
const kluNamn = m => ({ bris: "Bris", aifs: "AIFS", ifs: "IFS" })[m] || m;
async function klLasIndex() {
  try { const r = await fetch(BRIS_MS + "r2/kluster/index.json?t=" + Math.floor(Date.now() / 15e3), { cache: "no-store", signal: AbortSignal.timeout(20000) }); KLU.idx = r.ok ? await r.json() : null; } catch (e) { KLU.idx = null; }
}
const klFonster = () => { const st = KLU.idx && KLU.idx.set[KLU.set]; return st ? st.fonster.find(f => f.nr === KLU.f) || null : null; };
async function klBin(F) {
  const k = KLU.set + "_" + F.nr + ":" + (KLU.idx.skapad || ""); if (KLU.bin.has(k)) return KLU.bin.get(k);
  const r = await fetch(BRIS_MS + "r2/kluster/" + KLU.set + "_" + F.nr + ".bin.gz?t=" + encodeURIComponent(KLU.idx.skapad || ""), { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error("klusterfil saknas (" + r.status + ")");
  let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const G = KLU.idx.rutnat, n = G.nx * G.ny, nt = F.tider.length, per = nt * n * 3, ut = [];
  for (let c = 0; c < F.kluster.length; c++) { const o = c * per; ut.push({ P: new Uint16Array(buf.slice(o, o + nt * n * 2)), F: new Uint8Array(buf, o + nt * n * 2, nt * n) }); }
  KLU.bin.set(k, ut); if (KLU.bin.size > 12) KLU.bin.delete(KLU.bin.keys().next().value); return ut;
}
// 2/12: kortrader för alla set samtidigt. Klick i en annan rad byter set och väljer fönster/tid närmast samma giltiga tid.
function klNara(st, T) {   // fönster + tidsindex i setet st närmast giltig tid T (inom 9 h)
  let bast = null;
  for (const F of st.fonster) for (const [i, t] of F.tider.entries()) { const d = Math.abs(t - T); if (d <= 9 * 3600e3 && (!bast || d < bast.d)) bast = { F, i, d }; }
  return bast;
}
function klPanel() {
  const ruta = $("brisKlKort"), info = $("brisKlInfo"); if (!ruta) return;
  $("brisKlPa").setAttribute("aria-pressed", String(KLU.pa)); $("brisKlVal").hidden = !KLU.pa;
  if (!KLU.pa) { ruta.innerHTML = ""; info.textContent = "Kluster grupperar medlemmarna efter hur lika deras marktryck är över Skandinavien under ett tidsfönster. Räknas om efter varje tryckhämtning."; return; }
  const I = KLU.idx; if (!I) { ruta.innerHTML = ""; info.textContent = "Inga kluster räknade än – hämta tryck för någon modell (eller tryck Räkna om)."; return; }
  const sv = $("brisKlSet"); sv.textContent = ""; for (const k in KLU_SET) if (I.set[k]) sv.add(new Option(KLU_SET[k], k));
  if (!I.set[KLU.set]) KLU.set = Object.keys(I.set)[0]; sv.value = KLU.set;
  const st = I.set[KLU.set], fv = $("brisKlF"); fv.textContent = "";
  for (const F of st.fonster) fv.add(new Option(KLU_F[F.nr] + " (+" + F.fran + "–" + F.till + " h)", String(F.nr)));
  if (!st.fonster.some(F => F.nr === KLU.f)) KLU.f = st.fonster.length ? st.fonster[0].nr : 1; fv.value = String(KLU.f);
  const F = klFonster(); if (!F) { ruta.innerHTML = ""; info.textContent = "Inget fönster att visa."; return; }
  if (KLU.val >= F.kluster.length) KLU.val = 0; if (KLU.t >= F.tider.length) KLU.t = 0;
  const tv = $("brisKlT"); tv.textContent = ""; const K0 = { ref: st.ref }; for (const [i, t] of F.tider.entries()) tv.add(new Option(brisTidTxt(K0, t), String(i))); tv.value = String(KLU.t);
  const bok = "ABCDE", T = F.tider[KLU.t], sil = x => x.toFixed(2).replace(".", ",");
  let h = "";
  for (const s in KLU_SET) {
    const S = I.set[s]; if (!S) continue;
    const egen = s === KLU.set, n = egen ? { F, i: KLU.t, d: 0 } : klNara(S, T);
    h += "<div class='klRad" + (egen ? " vald" : "") + "'><div class='klRadNamn'><b>" + (s === "alla" ? "Alla" : kluNamn(s)) + "</b>";
    if (!n) { h += "<br><span class='dim'>ingen tid nära</span></div></div>"; continue; }
    h += "<br><span class='dim'>" + KLU_F[n.F.nr] + (n.d ? " · " + (n.F.tider[n.i] > T ? "+" : "−") + Math.round(n.d / 3600e3) + " h" : "") + " · silh. " + sil(n.F.silhuett) + "</span></div>";
    h += n.F.k === 1 ? "<button class='klKort" + (egen ? " vald" : "") + "' data-s='" + s + "' data-f='" + n.F.nr + "' data-i='" + n.i + "' data-j='0'><b>En huvudutveckling</b><br><span class='dim'>inga tydliga grupper</span></button>" :
      n.F.kluster.map((c, j) => "<button class='klKort" + (egen && j === KLU.val ? " vald" : "") + "' data-s='" + s + "' data-f='" + n.F.nr + "' data-i='" + n.i + "' data-j='" + j + "'><b>" + bok[j] + " · " + Math.round(c.andel * 100) + " %</b> <span class='dim'>(" + c.n + ")</span>" +
        (s === "alla" ? "<br>" + Object.entries(c.per_modell).map(([m, k]) => kluNamn(m) + " " + k).join(", ") : "") + "</button>").join("");
    h += "</div>";
  }
  ruta.innerHTML = h;
  ruta.querySelectorAll(".klKort[data-s]").forEach(b => b.addEventListener("click", () => {
    KLU.set = b.dataset.s; KLU.f = +b.dataset.f; KLU.t = +b.dataset.i; KLU.val = +b.dataset.j; lagra("mt:klSet", KLU.set); lagra("mt:klF", String(KLU.f)); klPanel(); brisRita(); if (FRI.oppen) friVisa(); }));
  const kor = Object.entries(I.korningar).filter(([m]) => F.modeller.includes(m)).map(([m, d]) => kluNamn(m) + " " + brisDtgTxt(d)).join(", ");
  const kk = F.kluster[KLU.val] || F.kluster[0];
  info.textContent = KLU_SET[KLU.set] + ", " + KLU_F[F.nr] + " (+" + F.fran + "–" + F.till + " h" + (KLU.set === "alla" ? " från nyaste körningen" : "") + "), " + F.tider.length + " tider, " + F.medl + " medlemmar, " + F.eof + " EOF, silhuett " + sil(F.silhuett) +
    " (över ca 0,25 = tydliga grupper). Kartan: " + (F.k === 1 ? "medlemmen närmast mitten" : "kluster " + bok[KLU.val] + ", " + kluNamn(kk.rep[0]) + " medlem " + kk.rep[1] + " (närmast klustrets mitt)") + ". Körningar: " + kor + ". Räknat " + (I.skapad || "").slice(11, 16) + "Z. Färg = andel av klustrets medlemmar med minst 1 mm/6 h (om nederbörd hämtats)." +
    (F.modeller.includes("bris") && F.nr === 1 ? " Obs: Bris har nästan ingen spridning dag 2–3 (alla medlemmar startar lika), så Bris-kluster i det fönstret säger lite." : "");
}

// 2/12: frimärkskartor – alla medlemmar små bredvid varandra (marktryck, 4 hPa). Filerna <modell>/<dtg>/s_<i>.bin.gz skrivs av kluster.py.
let FRI = { oppen: false, bin: new Map() };
async function friFil(m, dtg, i) {
  const k = m + dtg + ":" + i; if (FRI.bin.has(k)) return FRI.bin.get(k);
  const r = await fetch(BRIS_MS + "r2/" + m + "/" + dtg + "/s_" + i + ".bin.gz", { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(kluNamn(m) + ": frimärken saknas (" + r.status + ")");
  let buf = await r.arrayBuffer(); if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const u = new Uint16Array(buf); FRI.bin.set(k, u); if (FRI.bin.size > 8) FRI.bin.delete(FRI.bin.keys().next().value); return u;
}
function friStang() { FRI.oppen = false; const d = $("brisFrim"); if (d) d.hidden = true; }
async function friVisa() {
  const d = $("brisFrim"), rut = $("brisFrimRut"), rub = $("brisFrimRub"); FRI.oppen = true; d.hidden = false; rut.innerHTML = ""; rub.textContent = "Hämtar …";
  if (!KLU.idx) await klLasIndex(); const I = KLU.idx;
  if (!I || !I.frimarken) { rub.textContent = "Inga frimärken än – de skapas när klustren räknas (tryck Räkna om eller hämta tryck)."; return; }
  // Vad ska visas: i klusterläge setets modeller vid klustertiden, annars vald ensemble vid vald tid.
  let mods, T, grupp = null, F = null;
  if (KLU.pa && klFonster()) { F = klFonster(); T = F.tider[KLU.t]; mods = F.modeller; grupp = {}; F.kluster.forEach((c, j) => { for (const [m, l] of Object.entries(c.vilka || {})) for (const q of l) grupp[m + q] = j; }); }
  else { const K = brisK(); if (!K || BRI.i === null) { rub.textContent = "Välj en hämtad tid först."; return; } T = K.tider[BRI.i]; mods = [BRI.ens];
    const fm = I.frimarken[BRI.ens]; if (!fm || fm.dtg !== BRI.dtg) { rub.textContent = "Frimärken finns bara för den körning som senast klustrades" + (fm ? " (" + BRIS_ENS[BRI.ens].namn + " " + brisDtgTxt(fm.dtg) + ")" : "") + "."; return; } }
  const G = I.rutnat, o = { x0: G.x0, y0: G.y0, s: G.s, nx: G.nx, ny: G.ny, y1: G.y0 + (G.ny - 1) * G.s }, n = G.nx * G.ny, bok = "ABCDE", farg = ["#7c3aed", "#0891b2", "#d97706", "#16a34a", "#db2777"];
  const vbx = (o.x0 - o.s / 2) + " " + (KY - 1 - o.y1 - o.s / 2) + " " + (o.nx * o.s) + " " + (o.ny * o.s);
  if (!$("frimKustDef")) { const k = $("kKust"), d = [...(k ? k.querySelectorAll("path") : [])];   // egen kopia med inline-stil (CSS #karta … når inte <use>-klonerna)
    const ns = "http://www.w3.org/2000/svg", sv = document.createElementNS(ns, "svg"); sv.setAttribute("width", 0); sv.setAttribute("height", 0); sv.style.position = "absolute";
    const g = document.createElementNS(ns, "g"); g.id = "frimKustDef";
    for (const q of d) { const p = document.createElementNS(ns, "path"); p.setAttribute("d", q.getAttribute("d")); p.setAttribute("style", "fill:none;stroke:" + (q.classList.contains("ograns") ? "#cbd5e1" : "#94a3b8") + ";stroke-width:1px"); p.setAttribute("vector-effect", "non-scaling-stroke"); g.appendChild(p); }
    const df = document.createElementNS(ns, "defs"); df.appendChild(g); sv.appendChild(df); document.body.appendChild(sv); }
  const lista = [];
  for (const m of mods) {
    const fm = I.frimarken[m]; if (!fm) continue; const i = fm.tider.indexOf(T);
    if (i < 0 || !fm.i.includes(i)) { lista.push({ fel: kluNamn(m) + ": ingen hämtad tid " + brisTidTxt({ ref: fm.ref }, T) }); continue; }
    let u; try { u = await friFil(m, fm.dtg, i); } catch (e) { lista.push({ fel: e.message }); continue; }
    const nm = Math.floor(u.length / n);
    for (let q = 0; q < nm; q++) lista.push({ m, q, j: grupp ? grupp[m + q] : null, ref: fm.ref, u: u.subarray(q * n, (q + 1) * n) });
  }
  if (!FRI.oppen) return;
  lista.sort((a, b) => (a.fel ? -1 : 0) - (b.fel ? -1 : 0) || (a.j ?? 9) - (b.j ?? 9) || (a.m || "").localeCompare(b.m || "") || a.q - b.q);
  const steg = 4, rep = new Set(F ? F.kluster.map(c => c.rep[0] + c.rep[1]) : []);
  let html = "";
  for (const x of lista) {
    if (x.fel) { html += "<div class='frimFel'>" + x.fel + "</div>"; continue; }
    const f0 = new Float32Array(n); for (let j = 0; j < n; j++) f0[j] = x.u[j] === 65535 ? NaN : x.u[j] * 0.1;
    const f = typeof qffJamna === "function" ? qffJamna(f0, o) : f0; let mn = Infinity, mx = -Infinity; for (const w of f) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
    let p = ""; for (let v = Math.ceil(mn / steg) * steg; v <= mx; v += steg) { const dd = isoSegment(f, o, v); if (dd) p += "<path d='" + dd + "' fill='none' stroke='" + (v < 1000 ? "#b91c1c" : "#1e293b") + "' stroke-width='" + (v % 20 === 0 ? 1.6 : 0.9) + "' vector-effect='non-scaling-stroke'/>"; }
    const fa = x.j !== null && x.j !== undefined ? farg[x.j] : "#cbd5e1";
    html += "<figure class='frim' style='border-color:" + fa + "'><svg viewBox='" + vbx + "' preserveAspectRatio='xMidYMid meet'><use href='#frimKustDef'/>" + p + "</svg><figcaption>" +
      (x.j !== null && x.j !== undefined ? "<b style='color:" + fa + "'>" + bok[x.j] + "</b> " : "") + kluNamn(x.m) + " " + x.q + (rep.has(x.m + x.q) ? " ★" : "") + " <span class='dim'>min " + Math.round(mn) + "</span></figcaption></figure>";
  }
  rut.innerHTML = html;
  const antal = lista.filter(x => !x.fel).length;
  rub.textContent = antal + " medlemmar · " + mods.map(kluNamn).join(" + ") + " · " + brisTidTxt({ ref: (I.frimarken[mods[0]] || {}).ref || T }, T) + " · isobarer var 4 hPa (röda under 1000)" +
    (grupp ? " · ram = kluster, ★ = klustrets representant" : "");
}
async function klRita(g) {
  const F = klFonster(); if (!F) { g.textContent = ""; return; }
  let d; try { d = await klBin(F); } catch (e) { $("brisStatus").textContent = "Kluster: " + e.message; return; }
  const G = KLU.idx.rutnat, o = { x0: G.x0, y0: G.y0, s: G.s, nx: G.nx, ny: G.ny, y1: G.y0 + (G.ny - 1) * G.s }, n = G.nx * G.ny, c = d[KLU.val] || d[0], t = KLU.t;
  g.textContent = ""; BRI.et = []; BRI.nyckel = "";
  const m = new Float32Array(n), fr = c.F.subarray(t * n, (t + 1) * n); let harNb = false;
  for (let j = 0; j < n; j++) { const v = c.P[t * n + j]; m[j] = v === 65535 ? NaN : v * 0.1; if (fr[j] !== 255) harNb = true; }
  if (harNb) {
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny; const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    const rgb = BRIS_NBP.map(([v, f]) => [v, parseInt(f.slice(1, 3), 16), parseInt(f.slice(3, 5), 16), parseInt(f.slice(5, 7), 16)]);
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) { const w = fr[y * o.nx + x]; if (w === 255 || w < rgb[0][0]) continue; let f = rgb[0]; for (const k of rgb) if (w >= k[0]) f = k;
      const q = ((o.ny - 1 - y) * o.nx + x) * 4; px[q] = f[1]; px[q + 1] = f[2]; px[q + 2] = f[3]; px[q + 3] = 150; }
    cx.putImageData(img, 0, 0);
    g.appendChild(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none" }));
  }
  g.appendChild(el("rect", { x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, fill: "none", stroke: "#7c3aed", "stroke-width": 1.5, "stroke-dasharray": "6 4", "vector-effect": "non-scaling-stroke" }));
  const f = typeof qffJamna === "function" ? qffJamna(m, o) : m; let mn = Infinity, mx = -Infinity; for (const w of f) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
  for (let v = Math.ceil(mn / BRI.steg) * BRI.steg; v <= mx; v += BRI.steg) { const dd = isoSegment(f, o, v); if (!dd) continue;
    g.appendChild(el("path", { d: dd, fill: "none", stroke: "#1e293b", "stroke-width": v % 20 === 0 ? 1.8 : 1.1, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round" })); BRI.et.push({ d: dd, text: String(v) }); }
  brisEtiketter();
  const fs = vb.w / 30;
  for (const h of (typeof qffCentra === "function" ? qffCentra(f, o) : [])) { const X = o.x0 + h.x * o.s, Y = KY - 1 - (o.y0 + h.y * o.s), fa = h.typ === "H" ? "#1d4ed8" : "#b91c1c";
    g.appendChild(el("text", { x: X, y: Y, class: "brisHL", "font-size": fs, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 7, "paint-order": "stroke" }, h.typ));
    g.appendChild(el("text", { x: X, y: Y + fs * 0.78, class: "brisHLv", "font-size": fs * 0.4, "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 14, "paint-order": "stroke" }, String(Math.round(h.v)))); }
  const st = KLU.idx.set[KLU.set], kk = F.kluster[KLU.val] || F.kluster[0], bok = "ABCDE";
  $("kartTidBris").textContent = (F.k === 1 ? "Huvudutveckling" : "Kluster " + bok[KLU.val] + " " + Math.round(kk.andel * 100) + " %") + " · " + KLU_SET[KLU.set].replace("Bara ", "").toLowerCase() + " · " + brisTidTxt({ ref: st.ref }, F.tider[t]);
  $("brisStatus").textContent = "Kluster " + KLU_F[F.nr] + ": " + kluNamn(kk.rep[0]) + " medlem " + kk.rep[1] + " (närmast klustrets mitt)";
}

async function brisRita() {
  const g = $("kBris"); if (!g || !brisPa()) return;
  if (KLU.pa) { brisSkala(); return klRita(g); }
  const K = brisK(), dtg = BRI.dtg, i = BRI.i;
  brisSkala();
  if (!K || i === null) { g.textContent = ""; BRI.nyckel = ""; $("kartTidBris").textContent = "Bris – inget hämtat"; $("brisStatus").textContent = "–"; return; }
  const vilP = BRI.medel || BRI.farg === "sprid", vilN = BRI.farg === "nbp" || BRI.farg === "nbm";
  const harP = brisHar(K, "p", i), harN = brisHar(K, "nb", i);
  const nyck = dtg + ":" + i + ":" + BRI.medel + BRI.farg + BRI.gr + BRI.steg + ":" + harP + harN;
  if (BRI.nyckel === nyck && g.childNodes.length) return;
  $("brisStatus").textContent = "Hämtar " + brisTidTxt(K, K.tider[i]) + " …";
  let dp = null, dn = null;
  try { [dp, dn] = await Promise.all([vilP && harP ? brisFil(K, dtg, "p", i) : null, vilN && harN ? brisFil(K, dtg, "n", i) : null]); }
  catch (e) { $("brisStatus").textContent = "Kunde inte hämta: " + e.message; return; }
  if (!brisPa() || BRI.i !== i || BRI.dtg !== dtg) return;
  BRI.nyckel = nyck; g.textContent = ""; BRI.et = [];
  const o = brisO(K), saknas = [];
  let lista = null, varde = null;
  if (BRI.farg === "sprid") { if (dp) { lista = BRIS_SPRID; varde = j => dp.s[j]; } else saknas.push("tryck"); }
  else if (BRI.farg === "nbp") { if (dn) { const q = Math.max(0, K.nbGr.indexOf(BRI.gr)), a = dn.antal[q]; lista = BRIS_NBP; varde = j => a[j] === 255 ? NaN : a[j] / K.medl * 100; } else saknas.push(i === 0 ? "nederbörd (finns från +6 h)" : "nederbörd"); }
  else if (BRI.farg === "nbm") { if (dn) { lista = BRIS_NBM; varde = j => dn.m[j]; } else saknas.push(i === 0 ? "nederbörd (finns från +6 h)" : "nederbörd"); }
  if (lista) {
    const cv = document.createElement("canvas"); cv.width = o.nx; cv.height = o.ny; const cx = cv.getContext("2d"), img = cx.createImageData(o.nx, o.ny), px = img.data;
    const rgb = lista.map(([v, c]) => [v, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
    for (let y = 0; y < o.ny; y++) for (let x = 0; x < o.nx; x++) {
      const w = varde(y * o.nx + x); if (!(w >= rgb[0][0])) continue; let f = rgb[0]; for (const k of rgb) if (w >= k[0]) f = k;
      const q = ((o.ny - 1 - y) * o.nx + x) * 4; px[q] = f[1]; px[q + 1] = f[2]; px[q + 2] = f[3]; px[q + 3] = 160;
    }
    cx.putImageData(img, 0, 0);
    g.appendChild(el("image", { href: cv.toDataURL(), x: o.x0 - o.s / 2, y: KY - 1 - o.y1 - o.s / 2, width: o.nx * o.s, height: o.ny * o.s, preserveAspectRatio: "none" }));
  }
  if (BRI.medel && dp) {
    if (!dp.j && typeof qffJamna === "function") { dp.j = qffJamna(dp.m, o); dp.c = typeof qffCentra === "function" ? qffCentra(dp.j, o) : []; }
    const f = dp.j || dp.m; let mn = Infinity, mx = -Infinity; for (const w of f) if (isFinite(w)) { if (w < mn) mn = w; if (w > mx) mx = w; }
    for (let v = Math.ceil(mn / BRI.steg) * BRI.steg; v <= mx; v += BRI.steg) {
      const dd = isoSegment(f, o, v); if (!dd) continue; const tjock = v % 20 === 0;
      g.appendChild(el("path", { d: dd, fill: "none", stroke: "#1e293b", "stroke-width": tjock ? 1.8 : 1.1, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", opacity: 0.9 }));
      if (tjock || BRI.steg >= 4) BRI.et.push({ d: dd, text: String(v) });
    }
    brisEtiketter();
    const fs = vb.w / 30;
    for (const c of dp.c || []) { const X = o.x0 + c.x * o.s, Y = KY - 1 - (o.y0 + c.y * o.s), fa = c.typ === "H" ? "#1d4ed8" : "#b91c1c";
      g.appendChild(el("text", { x: X, y: Y, class: "brisHL", "font-size": fs, "font-weight": 800, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 7, "paint-order": "stroke" }, c.typ));
      g.appendChild(el("text", { x: X, y: Y + fs * 0.78, class: "brisHLv", "font-size": fs * 0.4, "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "central", fill: fa, stroke: "#fff", "stroke-width": fs / 14, "paint-order": "stroke" }, String(Math.round(c.v)))); }
  } else if (BRI.medel && !dp) saknas.push("tryck");
  const vad = [BRI.medel && dp ? "isobarer" : "", lista ? BRIS_FARG[BRI.farg].toLowerCase() + (BRI.farg === "nbp" ? " ≥ " + String(BRI.gr).replace(".", ",") + " mm/6 h" : "") : ""].filter(Boolean).join(" + ");
  $("kartTidBris").textContent = BRIS_ENS[BRI.ens].namn + " " + brisTidTxt(K, K.tider[i]) + (vad ? " · " + vad : "");
  let x = ""; if (dp) { let smx = 0; for (const w of dp.s) if (w > smx) smx = w; x = " · största spridning " + smx.toFixed(1).replace(".", ",") + " hPa"; }
  $("brisStatus").textContent = brisTidTxt(K, K.tider[i]) + x + (saknas.length ? " · ej hämtat för den här tiden: " + [...new Set(saknas)].join(", ") : "");
}
function brisSkala() {
  const f = BRI.farg, l = f === "sprid" ? BRIS_SPRID : f === "nbp" ? BRIS_NBP : f === "nbm" ? BRIS_NBM : null, e = f === "sprid" ? "hPa" : f === "nbp" ? "%" : "mm/6 h";
  $("brisGrFalt").hidden = f !== "nbp";
  $("brisSkala").innerHTML = l ? l.map(([v, c], k) => '<span' + (k >= 4 ? ' class="mork"' : "") + ' style="background:' + c + '">' + String(v).replace(".", ",") + (k === l.length - 1 ? "+" : "–" + String(l[k + 1][0]).replace(".", ",")) + "</span>").join("") + " " + e +
    (f === "sprid" ? " – spridning (standardavvikelse mellan medlemmarna), under 1 hPa ofärgat" : f === "nbp" ? " av medlemmarna har minst " + String(BRI.gr).replace(".", ",") + " mm på 6 h" : " – medlemmarnas medel, 6 h fram till tiden") : "";
}
function brisEtiketter() {
  const g = $("kBris"); if (!g || !BRI.et.length || typeof isoKantEtiketter !== "function") return;
  g.querySelectorAll(".brisEt").forEach(t => t.remove()); isoKantEtiketter(g, BRI.et, "#1e293b", "brisEt");
}
function brisTips(e) {
  const K = brisK(), i = BRI.i; if (!K || i === null) return false;
  const p = kartPunkt(e), fy = KY - 1 - p.y, x = Math.round((p.x - K.x0) / K.s), y = Math.round((fy - K.y0) / K.s);
  if (x < 0 || y < 0 || x >= K.nx || y >= K.ny) { $("kTips").hidden = true; return true; }
  const j = y * K.nx + x, dp = BRI.falt.get(BRI.ens + ":" + BRI.dtg + ":p:" + i), dn = BRI.falt.get(BRI.ens + ":" + BRI.dtg + ":n:" + i), r = [];
  const t = v => v.toFixed(1).replace(".", ",");
  if (dp && isFinite(dp.m[j])) r.push("Marktryck medel " + t(dp.m[j]) + " hPa, spridning ±" + t(dp.s[j]) + " hPa (" + K.medl + " medlemmar)");
  if (dn && isFinite(dn.m[j])) r.push("Nederbörd 6 h: medel " + t(dn.m[j]) + " mm · " + K.nbGr.map((g, q) => "≥" + String(g).replace(".", ",") + ": " + Math.round(dn.antal[q][j] / K.medl * 100) + " %").join(", "));
  if (!r.length) { $("kTips").hidden = true; return true; }
  visaKTips("<b>" + BRIS_ENS[BRI.ens].namn + "</b> " + brisTidTxt(K, K.tider[i]) + "<br>" + r.join("<br>"), e.clientX + 14, e.clientY + 14, true);
  return true;
}
function brisStega(d) {
  const K = brisK(); if (!K || BRI.i === null) return;
  let i = BRI.i; do { i += d; } while (i >= 0 && i < K.tider.length && !(brisHar(K, "p", i) || brisHar(K, "nb", i)));
  if (i < 0 || i >= K.tider.length) return; BRI.i = i; $("brisTid").value = String(i); brisRita(); if (FRI.oppen && !KLU.pa) friVisa();
}

(function brisStart() {
  const m = $("pModell"); if (!m) return;
  m.value = BRI.modell;
  m.addEventListener("change", () => { BRI.modell = m.value; lagra("mt:pModell", BRI.modell); brisLage(); if (!brisPa() && typeof probVisa === "function") probVisa(); });
  const ev = $("brisEns"); for (const k in BRIS_ENS) ev.add(new Option(BRIS_ENS[k].lang, k)); ev.value = BRI.ens;
  ev.addEventListener("change", () => { BRI.ens = ev.value; const u = $("underrubrik"); if (u) u.textContent = "Sannolikhet · " + BRIS_ENS[BRI.ens].lang + " – marktryck och nederbörd på beställning"; lagra("mt:brisEns", BRI.ens); BRI.dtg = null; BRI.i = null; BRI.nyckel = ""; BRI.idx = null; brisUppdatera(true); });
  $("brisKor").addEventListener("change", () => { BRI.dtg = $("brisKor").value || (BRI.ens === "bris" ? null : ""); BRI.i = null; BRI.nyckel = ""; brisFyllTider(); brisHamtRad(); brisRita();
    clearTimeout(BRI.poll); BRI.poll = brisPagar() ? setTimeout(() => brisUppdatera(false), 20000) : null; });
  $("brisTid").addEventListener("change", () => { BRI.i = $("brisTid").value === "" ? null : +$("brisTid").value; brisRita(); if (FRI.oppen && !KLU.pa) friVisa(); });
  $("brisBak").addEventListener("click", () => brisStega(-1));
  $("brisFram").addEventListener("click", () => brisStega(1));
  $("brisHamtP").addEventListener("click", () => brisBestall("p"));
  $("brisHamtNb").addEventListener("click", () => brisBestall("nb"));
  $("brisHamtB").addEventListener("click", () => brisBestall("bada"));
  const b = $("brisMedel"); b.setAttribute("aria-pressed", String(BRI.medel));
  b.addEventListener("click", () => { BRI.medel = !BRI.medel; lagra("mt:brisMedel", BRI.medel ? "ja" : "nej"); b.setAttribute("aria-pressed", String(BRI.medel)); brisRita(); });
  const fa = $("brisFarg"); for (const k in BRIS_FARG) fa.add(new Option(BRIS_FARG[k], k)); fa.value = BRI.farg;
  fa.addEventListener("change", () => { BRI.farg = fa.value; lagra("mt:brisFarg", BRI.farg); brisRita(); });
  const gr = $("brisGr"); for (const v of [0.5, 1, 2, 5, 10, 20]) gr.add(new Option("≥ " + String(v).replace(".", ",") + " mm/6 h", String(v))); gr.value = String(BRI.gr); if (!gr.value) { gr.value = "1"; BRI.gr = 1; }
  gr.addEventListener("change", () => { BRI.gr = +gr.value; lagra("mt:brisGr", gr.value); brisRita(); });
  $("brisKlPa").addEventListener("click", async () => { KLU.pa = !KLU.pa; lagra("mt:klPa", KLU.pa ? "ja" : "nej"); if (KLU.pa) await klLasIndex(); klPanel(); BRI.nyckel = ""; brisRita(); });
  $("brisKlSet").addEventListener("change", () => { KLU.set = $("brisKlSet").value; lagra("mt:klSet", KLU.set); KLU.val = 0; klPanel(); brisRita(); });
  $("brisKlF").addEventListener("change", () => { KLU.f = +$("brisKlF").value; lagra("mt:klF", String(KLU.f)); KLU.val = 0; KLU.t = 0; klPanel(); brisRita(); });
  $("brisKlT").addEventListener("change", () => { KLU.t = +$("brisKlT").value; klPanel(); brisRita(); if (FRI.oppen) friVisa(); });
  const klSteg = d => { const F = klFonster(); if (!F) return; KLU.t = Math.max(0, Math.min(F.tider.length - 1, KLU.t + d)); klPanel(); brisRita(); if (FRI.oppen) friVisa(); };
  $("brisKlBak").addEventListener("click", () => klSteg(-1)); $("brisKlFram").addEventListener("click", () => klSteg(1));
  $("brisKlOm").addEventListener("click", async () => { const info = $("brisKlInfo"); info.textContent = "Beställer omräkning …";
    try { const r = await fetch(BRIS_MS + "bris/bestall?vad=p&modell=kluster", { cache: "no-store", signal: AbortSignal.timeout(30000) }), j = await r.json();
      info.textContent = j.fel ? "Kunde inte: " + j.fel : "Omräkning beställd – klar om några minuter (ladda om panelen med Visa kluster av/på)."; } catch (e) { info.textContent = "Kunde inte: " + e.message; } });
  $("brisFrimKnapp").addEventListener("click", () => friVisa());
  $("brisFrimStang").addEventListener("click", friStang);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && FRI.oppen) friStang(); });
  const st = $("brisSteg"); st.value = String(BRI.steg); st.addEventListener("change", () => { BRI.steg = +st.value; lagra("mt:brisSteg", String(BRI.steg)); brisRita(); });
  let senast = ""; new MutationObserver(() => { const k = String(brisPa()); if (k !== senast) { senast = k; brisLage(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  const svg = $("karta"); if (svg) new MutationObserver(() => { if (!brisPa()) return; clearTimeout(BRI.etT); BRI.etT = setTimeout(() => {
    brisEtiketter(); const fs = vb.w / 30; document.querySelectorAll(".brisHL").forEach(t => { t.setAttribute("font-size", fs); t.setAttribute("stroke-width", fs / 7); });
    document.querySelectorAll(".brisHLv").forEach(t => { const h = t.previousSibling; if (h) t.setAttribute("y", +h.getAttribute("y") + fs * 0.78); t.setAttribute("font-size", fs * 0.4); t.setAttribute("stroke-width", fs / 14); }); }, 80); }).observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
  setTimeout(brisLage, 0);
})();
