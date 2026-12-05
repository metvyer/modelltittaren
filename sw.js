// Modelltittaren - service worker (PWA steg 1-2: hemskarm + snabbstart), 5/12 2026.
//
// Vad den gor:
//  - Sidan (index.html) hamtas ALLTID fran natet forst, sa nya versioner syns direkt. Svarar natet inte inom
//    SIDA_TIMEOUT_MS visas den senast sparade sidan i stallet (och den nya sparas nar den val kommer).
//  - Skript med versionsnummer (t.ex. sannolikhet.js?v=20261204-2200) sparas i telefonen och tas darifran.
//    Nytt versionsnummer = ny adress = hamtas pa nytt; den gamla versionen av samma fil kastas.
//  - Sallan andrade filer (kartor, flygplatser, banor, geo, terrang, lib, ikoner) visas ur telefonen direkt
//    och uppdateras i bakgrunden till nasta gang.
//  - ALLT ANNAT ror den inte: prognosdata (forhamtat/, ut/, taf/), mellanservern, thredds, SMHI m.fl.
//    gar precis som forut direkt mot natet.
//
// Avstangning: satt SW_PA = false och publicera. Da avregistrerar sig service workern och tommer sitt lager
// hos alla anvandare nasta gang de oppnar sidan (webblasaren kollar sw.js vid varje sidladdning).

const SW_PA = true;
const VERSION = "20261205-0930";              // byt for att tomma lagret hos alla
const CACHE = "mt-skal-" + VERSION;
const SIDA_TIMEOUT_MS = 4000;
const SALLAN = /^(karta(_europa|_afrika)?\.json|banor(_europa)?\.json|flygplatser(_europa)?\.json|omraden_fm\.json|manifest\.json|ikon[-.a-z0-9]*|geo\/[^?]+|terrang\/[^?]+|lib\/[^?]+)$/;

const BAS = new URL(self.registration.scope);
const SIDA = new URL("./", BAS).href;          // sidan sparas under en nyckel oavsett ?-parametrar (Dela-lankar)

self.addEventListener("install", e => {
  self.skipWaiting();
  if (!SW_PA) return;
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "manifest.json", "ikon.svg", "ikon-192.png", "ikon-512.png"])).catch(() => {}));
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("mt-") && (k !== CACHE || !SW_PA)) await caches.delete(k);
    if (!SW_PA) { await self.registration.unregister(); return; }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  if (!SW_PA) return;
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== BAS.origin || !u.pathname.startsWith(BAS.pathname)) return;
  const rel = u.pathname.slice(BAS.pathname.length);
  if (r.mode === "navigate") { if (rel === "" || rel === "index.html") e.respondWith(sidaNatForst(r)); return; }
  if (u.searchParams.has("v") && /\.js$/.test(rel)) { e.respondWith(sparatForst(r, u)); return; }
  if (!u.search && SALLAN.test(rel)) { e.respondWith(sparatUppdatera(r, e)); return; }
});

const bra = s => s && s.ok && s.type === "basic";

// Sidan: natet forst, sparad sida om natet ar segt eller nere.
async function sidaNatForst(r) {
  const c = await caches.open(CACHE);
  const nat = fetch(r).then(async s => { if (bra(s)) await c.put(SIDA, s.clone()); return s; });
  const sparad = await c.match(SIDA);
  if (!sparad) return nat;
  const vanta = new Promise(ok => setTimeout(() => ok(null), SIDA_TIMEOUT_MS));
  try { return (await Promise.race([nat, vanta])) || sparad; } catch (x) { return sparad; }
}

// Versionsmarkta skript: andras aldrig under samma adress -> ta det sparade.
async function sparatForst(r, u) {
  const c = await caches.open(CACHE);
  const t = await c.match(r);
  if (t) return t;
  const s = await fetch(r);
  if (bra(s)) {
    await c.put(r, s.clone());
    for (const k of await c.keys()) { const ku = new URL(k.url); if (ku.pathname === u.pathname && k.url !== r.url) await c.delete(k); }
  }
  return s;
}

// Sallan andrade filer: visa sparat direkt, hamta nytt i bakgrunden till nasta gang.
async function sparatUppdatera(r, e) {
  const c = await caches.open(CACHE);
  const t = await c.match(r);
  const nat = fetch(r).then(async s => { if (bra(s)) await c.put(r, s.clone()); return s; });
  if (t) { e.waitUntil(nat.catch(() => {})); return t; }
  return nat;
}
